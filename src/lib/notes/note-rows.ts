import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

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
