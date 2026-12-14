import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { NoteReader } from "./access";
import type { NoteDoc } from "./types";

/** Shared by the note actions and the recording actions: the insert for a new note on a visit. Returns the note's id and the updated_at it was saved with. */
export async function insertNoteRow(
  item: { id: string; trip_id: string; company_id: string; day: string; title: string },
  reader: NoteReader,
  fields: { id?: string; content: NoteDoc; text: string; template: string | null; share: boolean },
): Promise<{ id: string; updatedAt: string }> {
  // Written, not left to the column default, so the one the device is told is the one stored.
  const updatedAt = new Date().toISOString();
  const { data: created, error } = await createAdminClient()
    .from("company_visit_notes")
    .insert({
      ...(fields.id ? { id: fields.id } : {}),
      company_id: item.company_id,
      trip_id: item.trip_id,
      plan_item_id: item.id,
      visit_day: item.day,
      visit_title: item.title,
      content: fields.content,
      body_text: fields.text,
      template: fields.template,
      share_with_host: fields.share,
      author_profile_id: reader.kind === "staff" ? reader.profileId : null,
      author_email: reader.kind === "client" ? reader.email : null,
      author_name: reader.name,
      updated_at: updatedAt,
    })
    .select("id")
    .single();
  if (error || !created) throw new Error(`Note insert failed: ${error?.message ?? "no row"}`);
  return { id: created.id as string, updatedAt };
}

/** Whether the note has any photo or recording. */
export async function noteHasMedia(noteId: string): Promise<boolean> {
  const admin = createAdminClient();
  for (const table of ["company_visit_note_photos", "company_visit_note_recordings"]) {
    const { data, error } = await admin.from(table).select("id").eq("note_id", noteId).limit(1);
    if (error) throw new Error(`Media read failed: ${error.message}`);
    if (data && data.length > 0) return true;
  }
  return false;
}
