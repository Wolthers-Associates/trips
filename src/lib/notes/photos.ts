import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export const PHOTO_BUCKET = "visit-note-photos";

/** Removes photo objects from Storage. Throws if Storage says no, so callers stop before touching rows. */
export async function removePhotoObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await createAdminClient().storage.from(PHOTO_BUCKET).remove(paths);
  if (error) throw new Error(`Photo removal failed: ${error.message}`);
}
