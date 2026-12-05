"use server";

import { getViewer } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { canDeleteNote, canEditNote, canWriteOnTrip, readerFor } from "@/lib/notes/access";
import { cleanDoc, docText, EMPTY_DOC } from "@/lib/notes/doc";
import { templateById } from "@/lib/notes/templates";
import { PHOTO_BUCKET, removePhotoObjects } from "@/lib/notes/photos";
import { attempt, revalidateTrip, type ActionResult } from "./action-helpers";

const MAX_CHARS = 20_000;
const MAX_DOC_JSON = 200_000;

async function requireReader() {
  const reader = await readerFor(await getViewer());
  if (!reader) throw new Error("SIGN_IN_FOR_NOTES");
  return reader;
}

export async function saveVisitNoteAction(
  itemId: string,
  input: { noteId?: string; content: unknown; shareWithHost: boolean; template?: string | null; expectPhotos?: boolean },
): Promise<ActionResult<{ noteId: string }>> {
  return attempt(async () => {
    const reader = await requireReader();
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

    const doc = cleanDoc(input.content) ?? EMPTY_DOC;
    const text = docText(doc);
    // docText skips empty blocks, so the stored document is capped too.
    if (text.trim().length > MAX_CHARS || JSON.stringify(doc).length > MAX_DOC_JSON) throw new Error("NOTE_TOO_LONG");
    const share = input.shareWithHost === true;

    if (input.noteId) {
      const { data: note, error } = await admin
        .from("company_visit_notes")
        .select("id, trip_id, plan_item_id, author_profile_id, author_email, template")
        .eq("id", input.noteId)
        .maybeSingle();
      if (error) throw new Error(`Note read failed: ${error.message}`);
      if (!note || note.plan_item_id !== itemId) throw new Error("NOTE_NOT_FOUND");
      if (!canEditNote(reader, note)) throw new Error("NOT_NOTE_AUTHOR");
      if (text.trim() === "") {
        const { data: photos, error: photoError } = await admin.from("company_visit_note_photos").select("id").eq("note_id", note.id);
        if (photoError) throw new Error(`Photos read failed: ${photoError.message}`);
        if (!photos || photos.length === 0) throw new Error("EMPTY_NOTE");
      }
      // A note first saved for its photos has no template yet; the first one picked is kept. A set one never changes.
      const template = note.template == null && typeof input.template === "string" && templateById(input.template) ? { template: input.template } : {};
      const { error: updateError } = await admin
        .from("company_visit_notes")
        .update({ content: doc, body_text: text, share_with_host: share, updated_at: new Date().toISOString(), ...template })
        .eq("id", note.id);
      if (updateError) throw new Error(`Note update failed: ${updateError.message}`);
      await revalidateTrip(item.trip_id);
      return { noteId: note.id };
    }

    if (text.trim() === "" && !input.expectPhotos) throw new Error("EMPTY_NOTE");
    const { data: created, error: insertError } = await admin
      .from("company_visit_notes")
      .insert({
        company_id: item.company_id,
        trip_id: item.trip_id,
        plan_item_id: item.id,
        visit_day: item.day,
        visit_title: item.title,
        content: doc,
        body_text: text,
        template: typeof input.template === "string" && templateById(input.template) ? input.template : null,
        share_with_host: share,
        author_profile_id: reader.kind === "staff" ? reader.profileId : null,
        author_email: reader.kind === "client" ? reader.email : null,
        author_name: reader.name,
      })
      .select("id")
      .single();
    if (insertError || !created) throw new Error(`Note insert failed: ${insertError?.message ?? "no row"}`);
    await revalidateTrip(item.trip_id);
    return { noteId: created.id as string };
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
    // Storage first: if it fails the row stays, so no photo is orphaned.
    await removePhotoObjects((photos ?? []).map((p) => p.storage_path as string));

    const { error: deleteError } = await admin.from("company_visit_notes").delete().eq("id", note.id);
    if (deleteError) throw new Error(`Note delete failed: ${deleteError.message}`);
    if (note.trip_id) await revalidateTrip(note.trip_id);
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
    if (note.trip_id) await revalidateTrip(note.trip_id);
  });
}

const MAX_PHOTOS = 10;
const MAX_SIDE = 10_000;

export async function photoUploadsAction(
  noteId: string,
  photos: { width: number; height: number }[],
): Promise<ActionResult<{ photoId: string; path: string; token: string }[]>> {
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

    const out: { photoId: string; path: string; token: string }[] = [];
    try {
      for (const p of prepared) {
        const { data, error: signError } = await admin.storage.from(PHOTO_BUCKET).createSignedUploadUrl(p.path);
        if (signError || !data) throw new Error(`Upload URL failed: ${signError?.message ?? "no data"}`);
        out.push({ photoId: p.photoId, path: p.path, token: data.token });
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
    if (note.trip_id) await revalidateTrip(note.trip_id);
  });
}
