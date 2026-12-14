"use server";

import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { canDeleteNote, canEditNote, readerFor } from "@/lib/notes/access";
import { cleanDoc, docText, EMPTY_DOC, sameDoc } from "@/lib/notes/doc";
import { draftOwnerOf } from "@/lib/notes/draft-owner";
import { templateById } from "@/lib/notes/templates";
import { UUID_RE } from "@/lib/notes/ids";
import { noteHasMedia } from "@/lib/notes/note-rows";
import { canWriteAt, insertNoteAt, isAt, knownCompany, meetingFields, placeFor, PLACE_COLUMNS } from "@/lib/notes/place";
import { removeAudioObjects } from "@/lib/notes/recordings";
import { PHOTO_BUCKET, removePhotoObjects, thumbPathOf } from "@/lib/notes/photos";
import { companyDisplayName } from "@/lib/companies/display";
import { cropOnIso, isAfterTomorrow, nextCrop } from "@/lib/crop-estimates/crop";
import { estimateSourceFor } from "@/lib/crop-estimates/source";
import { formatDateRange } from "@/lib/trips/format";
import { attempt, type ActionResult } from "./action-helpers";

const MAX_CHARS = 20_000;
const MAX_DOC_JSON = 200_000;

async function requireReader() {
  const reader = await readerFor(await getViewer());
  if (!reader) throw new Error("SIGN_IN_FOR_NOTES");
  return reader;
}

/**
 * Saves a note at its anchor (lib/notes/anchor.ts): a visit's plan item id, or a trip's day of meeting notes. For a
 * meeting note, shareWithHost is who reads it (on: everyone on the trip; off: Wolthers only), and `meeting` its title
 * and company.
 */
export async function saveVisitNoteAction(
  anchor: string,
  input: {
    noteId?: string; newId?: string; content: unknown; shareWithHost: boolean;
    meeting?: { title: string; companyId: string | null } | null;
    template?: string | null; expectPhotos?: boolean;
    /** The note's updated_at this device last loaded or was given; omitted = don't check. */
    baseUpdatedAt?: string | null;
    /** Save over a note changed elsewhere. */
    keepMine?: boolean;
    /** The document of this device's last try whose answer never came: the row may already hold it. */
    unanswered?: unknown;
    /** Whose note this is on the device (draftOwnerOf when it was written). */
    owner?: string;
  },
): Promise<ActionResult<{ noteId: string; updatedAt: string }>> {
  return attempt(async () => {
    const reader = await requireReader();
    // A tab left open after someone else signed in on this phone would otherwise save the first person's note as
    // the second person. Same check as recordings: the note goes up only while its owner is the one signed in.
    if (typeof input.owner !== "string" || input.owner !== draftOwnerOf(reader)) throw new Error("NOT_THIS_PERSON");
    const admin = createAdminClient();

    const place = await placeFor(anchor);
    if (!canWriteAt(reader, place)) throw new Error("SIGN_IN_FOR_NOTES");
    // A meeting note's title and company, checked once: a company sys no longer has is dropped, never the note.
    const meeting = place.kind === "meeting" ? meetingFields(input.meeting) : null;
    if (meeting) meeting.companyId = await knownCompany(meeting.companyId);

    const doc = cleanDoc(input.content) ?? EMPTY_DOC;
    const text = docText(doc);
    // docText skips empty blocks, so the stored document is capped too.
    if (text.trim().length > MAX_CHARS || JSON.stringify(doc).length > MAX_DOC_JSON) throw new Error("NOTE_TOO_LONG");
    const share = input.shareWithHost === true;

    // A new note may bring the id the phone chose for it: recordings made without signal may have made the note already.
    if (input.newId !== undefined && !input.noteId && !UUID_RE.test(input.newId)) throw new Error("NOTE_NOT_FOUND");
    const targetId = input.noteId ?? input.newId;
    if (targetId) {
      const { data: note, error } = await admin
        .from("company_visit_notes")
        .select(`${PLACE_COLUMNS}, template, updated_at, content`)
        .eq("id", targetId)
        .maybeSingle();
      if (error) throw new Error(`Note read failed: ${error.message}`);
      if (note || input.noteId) {
        if (!note || !isAt(note, place)) throw new Error("NOTE_NOT_FOUND");
        if (!canEditNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");
        // As for a new note: no text is fine with a photo on its way, or a photo or recording already on it.
        if (text.trim() === "" && !input.expectPhotos && !(await noteHasMedia(note.id))) throw new Error("EMPTY_NOTE");
        // Another device saved since this one last loaded: say so before anything is written, unless the writer chose to keep theirs.
        // Compared as instants: the database writes "+00:00", the browser sends "Z" and milliseconds.
        if (typeof input.baseUpdatedAt === "string" && !input.keepMine) {
          const base = Date.parse(input.baseUpdatedAt);
          if (Number.isNaN(base) || Date.parse(note.updated_at as string) > base) {
            // Unless the row holds what this device sent: this save, or a try whose answer never reached it, moved
            // updated_at, so the old base is its own and no other device changed the note. By value, as jsonb keeps
            // no key order; the type and Share with host are not compared.
            const earlier = input.unanswered === undefined ? null : cleanDoc(input.unanswered);
            if (!sameDoc(note.content, doc) && !(earlier && sameDoc(note.content, earlier))) throw new Error("NOTE_CHANGED_ELSEWHERE");
          }
        }
        // A valid template given replaces the note's: the writer may switch it later. An unknown one leaves it as it was.
        const template = typeof input.template === "string" && templateById(input.template) ? { template: input.template } : {};
        const updatedAt = new Date().toISOString();
        // A meeting note's flag is who reads it; its share_with_host stays false.
        const who = meeting
          ? { audience: share ? "trip" : "staff", visit_title: meeting.title, company_id: meeting.companyId }
          : { share_with_host: share };
        const { error: updateError } = await admin
          .from("company_visit_notes")
          .update({ content: doc, body_text: text, updated_at: updatedAt, ...who, ...template })
          .eq("id", note.id);
        if (updateError) throw new Error(`Note update failed: ${updateError.message}`);
        return { noteId: note.id, updatedAt };
      }
    }

    if (text.trim() === "" && !input.expectPhotos) throw new Error("EMPTY_NOTE");
    const created = await insertNoteAt(place, reader, {
      id: input.newId,
      content: doc,
      text,
      template: typeof input.template === "string" && templateById(input.template) ? input.template : null,
      share,
      ...(meeting ? { meeting } : {}),
    });
    return { noteId: created.id, updatedAt: created.updatedAt };
  });
}

export async function deleteVisitNoteAction(noteId: string): Promise<ActionResult> {
  return attempt(async () => {
    const reader = await requireReader();
    const admin = createAdminClient();
    const { data: note, error } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, author_profile_id, author_email")
      .eq("id", noteId)
      .maybeSingle();
    if (error) throw new Error(`Note read failed: ${error.message}`);
    if (!note) throw new Error("NOTE_NOT_FOUND");
    if (!canDeleteNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");

    const { data: photos, error: photoError } = await admin.from("company_visit_note_photos").select("storage_path").eq("note_id", note.id);
    if (photoError) throw new Error(`Photos read failed: ${photoError.message}`);
    const { data: recordings, error: recordingError } = await admin.from("company_visit_note_recordings").select("storage_path").eq("note_id", note.id);
    if (recordingError) throw new Error(`Recordings read failed: ${recordingError.message}`);
    // Storage first: if it fails the row stays, so no photo or recording is orphaned.
    await removePhotoObjects((photos ?? []).map((p) => p.storage_path as string));
    await removeAudioObjects((recordings ?? []).map((r) => r.storage_path as string));

    const { error: deleteError } = await admin.from("company_visit_notes").delete().eq("id", note.id);
    if (deleteError) throw new Error(`Note delete failed: ${deleteError.message}`);
  });
}

export async function setTranscriptAction(photoId: string, text: string): Promise<ActionResult> {
  return attempt(async () => {
    const reader = await requireReader();
    const admin = createAdminClient();
    const { data: photo, error } = await admin.from("company_visit_note_photos").select("id, note_id").eq("id", photoId).maybeSingle();
    if (error) throw new Error(`Photo read failed: ${error.message}`);
    if (!photo) throw new Error("NOTE_NOT_FOUND");
    const { data: note, error: noteError } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, author_profile_id, author_email")
      .eq("id", photo.note_id)
      .maybeSingle();
    if (noteError) throw new Error(`Note read failed: ${noteError.message}`);
    if (!note) throw new Error("NOTE_NOT_FOUND");
    if (!canEditNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");

    const trimmed = text.trim();
    if (trimmed.length > MAX_CHARS) throw new Error("NOTE_TOO_LONG");
    const { error: updateError } = await admin
      .from("company_visit_note_photos")
      .update(trimmed === "" ? { transcript: null, transcript_status: "empty" } : { transcript: trimmed, transcript_status: "done" })
      .eq("id", photo.id);
    if (updateError) throw new Error(`Transcript update failed: ${updateError.message}`);
  });
}

const MAX_PHOTOS = 10;
const MAX_SIDE = 10_000;

/** Where the browser uploads one photo, and its thumbnail (null if that slot couldn't be signed: the card shows the photo). */
type UploadSlot = { photoId: string; path: string; token: string; thumb: { path: string; token: string } | null };

export async function photoUploadsAction(
  noteId: string,
  photos: { width: number; height: number }[],
): Promise<ActionResult<UploadSlot[]>> {
  return attempt(async () => {
    const reader = await requireReader();
    if (photos.length === 0) return [];
    const sizes = photos.map((p) => ({ width: Math.round(p.width), height: Math.round(p.height) }));
    if (sizes.some((s) => !Number.isFinite(s.width) || !Number.isFinite(s.height) || s.width < 1 || s.height < 1 || s.width > MAX_SIDE || s.height > MAX_SIDE)) {
      throw new Error("BAD_PHOTO_SIZE");
    }
    const admin = createAdminClient();
    const { data: note, error } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, author_profile_id, author_email")
      .eq("id", noteId)
      .maybeSingle();
    if (error) throw new Error(`Note read failed: ${error.message}`);
    if (!note) throw new Error("NOTE_NOT_FOUND");
    if (!canEditNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");

    const { data: existing, error: existingError } = await admin.from("company_visit_note_photos").select("id, sort").eq("note_id", note.id);
    if (existingError) throw new Error(`Photos read failed: ${existingError.message}`);
    const have = existing ?? [];
    if (have.length + sizes.length > MAX_PHOTOS) throw new Error("TOO_MANY_PHOTOS");
    const firstSort = have.reduce((max, p) => Math.max(max, (p.sort as number | null) ?? -1), -1) + 1;

    const prepared = sizes.map((s, i) => {
      const photoId = crypto.randomUUID();
      return { photoId, path: `${note.id}/${photoId}.jpg`, row: { id: photoId, note_id: note.id, storage_path: `${note.id}/${photoId}.jpg`, width: s.width, height: s.height, sort: firstSort + i, transcript_status: "pending" } };
    });
    const { error: insertError } = await admin.from("company_visit_note_photos").insert(prepared.map((p) => p.row));
    if (insertError) throw new Error(`Photo insert failed: ${insertError.message}`);

    const out: UploadSlot[] = [];
    try {
      for (const p of prepared) {
        const thumbPath = thumbPathOf(p.path);
        const [main, thumb] = await Promise.all([
          admin.storage.from(PHOTO_BUCKET).createSignedUploadUrl(p.path),
          admin.storage.from(PHOTO_BUCKET).createSignedUploadUrl(thumbPath),
        ]);
        if (main.error || !main.data) throw new Error(`Upload URL failed: ${main.error?.message ?? "no data"}`);
        // The thumbnail is a nicety: without its slot the photo still goes up.
        if (thumb.error || !thumb.data) console.error("Thumbnail upload URL failed", thumb.error?.message ?? "no data");
        out.push({
          photoId: p.photoId,
          path: p.path,
          token: main.data.token,
          thumb: thumb.error || !thumb.data ? null : { path: thumbPath, token: thumb.data.token },
        });
      }
    } catch (e) {
      // No orphan pending rows: take back what we just inserted.
      const { error: undoError } = await admin.from("company_visit_note_photos").delete().in("id", prepared.map((p) => p.photoId));
      if (undoError) console.error("Photo rows could not be rolled back", undoError.message);
      throw e;
    }
    return out;
  });
}

export async function deletePhotoAction(photoId: string): Promise<ActionResult> {
  return attempt(async () => {
    const reader = await requireReader();
    const admin = createAdminClient();
    const { data: photo, error } = await admin.from("company_visit_note_photos").select("id, note_id, storage_path").eq("id", photoId).maybeSingle();
    if (error) throw new Error(`Photo read failed: ${error.message}`);
    if (!photo) throw new Error("NOTE_NOT_FOUND");
    const { data: note, error: noteError } = await admin
      .from("company_visit_notes")
      .select("id, trip_id, author_profile_id, author_email")
      .eq("id", photo.note_id)
      .maybeSingle();
    if (noteError) throw new Error(`Note read failed: ${noteError.message}`);
    if (!note) throw new Error("NOTE_NOT_FOUND");
    if (!canEditNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");

    // Storage first: if it fails the row stays, so no photo is orphaned.
    await removePhotoObjects([photo.storage_path as string]);
    const { error: deleteError } = await admin.from("company_visit_note_photos").delete().eq("id", photo.id);
    if (deleteError) throw new Error(`Photo delete failed: ${deleteError.message}`);
  });
}

/** A figure as sys stores it (million 60-kg bags, numeric(7,3)): null, or above 0 and below 150 once rounded. */
function bags(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("BAD_FIGURES");
  const rounded = Math.round(value * 1000) / 1000;
  if (!(rounded > 0 && rounded < 150)) throw new Error("BAD_FIGURES");
  return rounded;
}

// Staff send a host's crop estimate, given on a visit, to sys's crop estimates, as sys's own "Add estimate" does.
// One estimate per note; once sent it is corrected in sys. Trips never creates an estimate source.
export async function addCropEstimateAction(
  noteId: string,
  input: { crop: string; arabica: number | null; conilon: number | null },
): Promise<ActionResult<{ addedAt: string }>> {
  // Named by the no-source message, the only one with {company}.
  let company = "This company";
  const result = await attempt(async () => {
    const viewer = await getViewer();
    if (viewer.kind !== "staff") throw new Error("STAFF_ONLY");
    const arabica = bags(input?.arabica);
    const conilon = bags(input?.conilon);
    if (arabica === null && conilon === null) throw new Error("NO_FIGURES");

    const admin = createAdminClient();
    const { data: note, error } = await admin
      .from("company_visit_notes")
      .select("id, company_id, plan_item_id, crop_estimate_id")
      .eq("id", noteId)
      .maybeSingle();
    if (error) throw new Error(`Note read failed: ${error.message}`);
    if (!note) throw new Error("NOTE_NOT_FOUND");
    if (note.crop_estimate_id) throw new Error("ALREADY_ADDED");
    if (!note.plan_item_id) throw new Error("NOT_A_COMPANY_VISIT");

    // The visit gives the day (given_on and the crops offered) and the trip.
    const { data: item, error: itemError } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, kind, company_id, day")
      .eq("id", note.plan_item_id)
      .maybeSingle();
    if (itemError) throw new Error(`Item read failed: ${itemError.message}`);
    if (!item || item.kind !== "visit" || !item.company_id) throw new Error("NOT_A_COMPANY_VISIT");
    // As sys's Add estimate: a given_on in the future would rank as the source's latest and hide real revisions.
    if (isAfterTomorrow(item.day, new Date())) throw new Error("FUTURE_VISIT");
    const visitCrop = cropOnIso(item.day);
    if (input?.crop !== visitCrop && input?.crop !== nextCrop(visitCrop)) throw new Error("BAD_CROP");

    const source = await estimateSourceFor(note.company_id);
    if (!source) {
      const { data: c, error: companyError } = await admin.from("companies").select("name, fantasy_name").eq("id", note.company_id).maybeSingle();
      if (companyError) throw new Error(`Company read failed: ${companyError.message}`);
      if (c) company = companyDisplayName(c.name, c.fantasy_name) || company;
      throw new Error("NO_ESTIMATE_SOURCE");
    }

    const { data: trip, error: tripError } = await admin.from("trips").select("access_code").eq("id", item.trip_id).maybeSingle();
    if (tripError) throw new Error(`Trip read failed: ${tripError.message}`);
    if (!trip) throw new Error("TRIP_NOT_FOUND");

    const { data: estimate, error: insertError } = await admin
      .from("bi_crop_estimates")
      .insert({
        crop: input.crop,
        source_id: source.id,
        arabica,
        conilon,
        given_on: item.day,
        origin: "call",
        // A one-day range prints as "14 Dec 2026".
        note: `Given on the visit of ${formatDateRange(item.day, item.day)}, trip ${trip.access_code}`,
        entered_by: viewer.profileId,
        in_stats: true,
      })
      .select("id, created_at")
      .single();
    if (insertError || !estimate) throw new Error(`Estimate insert failed: ${insertError?.message ?? "no row"}`);

    // Only a note with no estimate yet takes this one. Of two quick adds, the later finds it taken and takes back its own.
    const { data: linked, error: linkError } = await admin
      .from("company_visit_notes")
      .update({ crop_estimate_id: estimate.id })
      .eq("id", note.id)
      .is("crop_estimate_id", null)
      .select("id");
    if (linkError || !linked?.length) {
      const { error: undoError } = await admin.from("bi_crop_estimates").delete().eq("id", estimate.id);
      if (undoError) throw new Error(`Estimate ${estimate.id} has no note and couldn't be removed: ${undoError.message}`);
      if (linkError) throw new Error(`Note link failed: ${linkError.message}`);
      throw new Error("ALREADY_ADDED");
    }
    return { addedAt: (estimate.created_at as string | null | undefined) ?? new Date().toISOString() };
  });
  return result.ok ? result : { ok: false, error: result.error.replace("{company}", company) };
}
