"use server";

import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEditNote, canWriteOnTrip, readerFor } from "@/lib/notes/access";
import { EMPTY_DOC } from "@/lib/notes/doc";
import { draftOwnerOf } from "@/lib/notes/draft-owner";
import { insertNoteRow } from "@/lib/notes/note-rows";
import { UUID_RE } from "@/lib/notes/ids";
import { audioExtension, baseAudioType, MAX_AUDIO_BYTES, MAX_PARTS, PART_MS } from "@/lib/notes/audio-format";
import { AUDIO_BUCKET, removeAudioObjects } from "@/lib/notes/recordings";
import { attempt, type ActionResult } from "./action-helpers";

export type PartMeta = {
  id: string;
  takeId: string;
  part: number;
  mimeType: string;
  durationMs: number;
  recordedAt: string;
  sizeBytes: number;
};

/**
 * A little over the 5 minutes a part is cut at, for the recorder's last chunk. A longer part (its stop came late: a
 * locked phone, a laptop asleep) is kept, at this length: its audio is a meeting nobody can record again.
 */
const MAX_DURATION_MS = PART_MS + 30_000;

async function requireReader() {
  const reader = await readerFor(await getViewer());
  if (!reader) throw new Error("SIGN_IN_FOR_NOTES");
  return reader;
}

function validPart(noteId: string, meta: PartMeta) {
  const base = typeof meta?.mimeType === "string" ? baseAudioType(meta.mimeType) : null;
  const recordedAt = typeof meta?.recordedAt === "string" ? new Date(meta.recordedAt) : null;
  const ok =
    UUID_RE.test(noteId) &&
    UUID_RE.test(String(meta?.id)) &&
    UUID_RE.test(String(meta?.takeId)) &&
    Number.isInteger(meta?.part) && meta.part >= 1 &&
    base !== null &&
    Number.isInteger(meta?.sizeBytes) && meta.sizeBytes >= 1 && meta.sizeBytes <= MAX_AUDIO_BYTES &&
    typeof meta?.durationMs === "number" && Number.isFinite(meta.durationMs) && meta.durationMs >= 0 &&
    recordedAt !== null && !Number.isNaN(recordedAt.getTime());
  if (!ok || !base || !recordedAt) throw new Error("BAD_RECORDING");
  return { base, recordedAt: recordedAt.toISOString(), durationMs: Math.min(MAX_DURATION_MS, Math.round(meta.durationMs)) };
}

/**
 * Where the browser uploads one part of a recording. The note is made if it isn't there yet (a meeting recorded
 * with no signal reaches the server before the note's text does); a part already known gets a fresh upload link.
 * `owner` is whose part it is on the phone (draftOwnerOf, as the page had it): a part goes up only while that
 * person is signed in, so a tab left open after someone else signed in can't upload it as their note.
 */
export async function recordingUploadAction(
  itemId: string,
  noteId: string,
  meta: PartMeta,
  owner: string,
): Promise<ActionResult<{ path: string; token: string }>> {
  return attempt(async () => {
    const reader = await requireReader();
    if (typeof owner !== "string" || owner !== draftOwnerOf(reader)) throw new Error("NOT_THIS_PERSON");
    const { base, recordedAt, durationMs } = validPart(noteId, meta);
    const admin = createAdminClient();

    const { data: item, error: itemError } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, kind, company_id, day, title")
      .eq("id", itemId)
      .maybeSingle();
    if (itemError) throw new Error(`Item read failed: ${itemError.message}`);
    if (!item) throw new Error("ITEM_NOT_FOUND");
    if (item.kind !== "visit" || !item.company_id) throw new Error("NOT_A_COMPANY_VISIT");
    if (!canWriteOnTrip(reader, item.trip_id)) throw new Error("SIGN_IN_FOR_NOTES");

    const { data: note, error: noteError } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, plan_item_id, author_profile_id, author_email")
      .eq("id", noteId)
      .maybeSingle();
    if (noteError) throw new Error(`Note read failed: ${noteError.message}`);
    if (note) {
      if (note.plan_item_id !== itemId) throw new Error("NOTE_NOT_FOUND");
      if (!canEditNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");
    }

    const { data: known, error: knownError } = await admin.from("company_visit_note_recordings").select("id, note_id").eq("id", meta.id).maybeSingle();
    if (knownError) throw new Error(`Recording read failed: ${knownError.message}`);
    if (known && known.note_id !== noteId) throw new Error("NOTE_NOT_FOUND");
    if (note && !known) {
      const { data: existing, error: existingError } = await admin.from("company_visit_note_recordings").select("id").eq("note_id", noteId);
      if (existingError) throw new Error(`Recordings read failed: ${existingError.message}`);
      if ((existing ?? []).length >= MAX_PARTS) throw new Error("TOO_MANY_RECORDINGS");
    }

    // Every check is behind us: only now does a note get made.
    if (!note) {
      try {
        await insertNoteRow({ ...item, company_id: item.company_id }, reader, { id: noteId, content: EMPTY_DOC, text: "", template: null, share: false });
      } catch (e) {
        // Another upload (a second tab) may have made the note a moment ago: use it if it is this visit's and ours.
        const { data: made } = await admin
          .from("company_visit_notes")
          .select("id, trip_id, plan_item_id, author_profile_id, author_email")
          .eq("id", noteId)
          .maybeSingle();
        if (!made || made.plan_item_id !== itemId || !canEditNote(reader, made)) throw e;
      }
    }
    const path = `${noteId}/${meta.id}.${audioExtension(base)}`;
    if (!known) {
      const { error: insertError } = await admin.from("company_visit_note_recordings").insert({
        id: meta.id,
        note_id: noteId,
        take_id: meta.takeId,
        part: meta.part,
        storage_path: path,
        mime_type: base,
        duration_ms: durationMs,
        size_bytes: meta.sizeBytes,
        recorded_at: recordedAt,
        transcript_status: "pending",
      });
      if (insertError) {
        // The same part inserted a moment ago by another upload: reuse that row.
        const { data: made } = await admin.from("company_visit_note_recordings").select("id, note_id").eq("id", meta.id).maybeSingle();
        if (!made || made.note_id !== noteId) throw new Error(`Recording insert failed: ${insertError.message}`);
      }
    }

    const { data: signed, error: signError } = await admin.storage.from(AUDIO_BUCKET).createSignedUploadUrl(path, { upsert: true });
    if (signError || !signed) {
      // No orphan pending row for a part that has no upload link: take back what this call inserted.
      if (!known) {
        const { error: undoError } = await admin.from("company_visit_note_recordings").delete().eq("id", meta.id);
        if (undoError) console.error("Recording row could not be rolled back", undoError.message);
      }
      throw new Error(`Upload URL failed: ${signError?.message ?? "no data"}`);
    }
    return { path, token: signed.token };
  });
}

/** Removes one take (all its parts): the files first, then the rows. */
export async function deleteRecordingTakeAction(noteId: string, takeId: string): Promise<ActionResult> {
  return attempt(async () => {
    const reader = await requireReader();
    if (!UUID_RE.test(noteId) || !UUID_RE.test(takeId)) throw new Error("BAD_RECORDING");
    const admin = createAdminClient();
    const { data: note, error } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, author_profile_id, author_email")
      .eq("id", noteId)
      .maybeSingle();
    if (error) throw new Error(`Note read failed: ${error.message}`);
    if (!note) throw new Error("NOTE_NOT_FOUND");
    if (!canEditNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");

    const { data: parts, error: partsError } = await admin
      .from("company_visit_note_recordings")
      .select("storage_path")
      .eq("note_id", note.id)
      .eq("take_id", takeId);
    if (partsError) throw new Error(`Recordings read failed: ${partsError.message}`);
    // Storage first: if it fails the rows stay, so no file is orphaned.
    await removeAudioObjects((parts ?? []).map((p) => p.storage_path as string));
    const { error: deleteError } = await admin.from("company_visit_note_recordings").delete().eq("note_id", note.id).eq("take_id", takeId);
    if (deleteError) throw new Error(`Recording delete failed: ${deleteError.message}`);
  });
}
