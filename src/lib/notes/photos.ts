import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export const PHOTO_BUCKET = "visit-note-photos";

/** The small copy the cards show, stored beside the photo: `{note_id}/{photo_id}.thumb.jpg`. */
export function thumbPathOf(path: string): string {
  return `${path.replace(/\.jpg$/, "")}.thumb.jpg`;
}

/**
 * Removes photos and their thumbnails from Storage, in one call. A thumbnail that was never stored is skipped by
 * Storage. Throws if Storage says no, so callers stop before touching rows.
 */
export async function removePhotoObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await createAdminClient().storage.from(PHOTO_BUCKET).remove(paths.flatMap((p) => [p, thumbPathOf(p)]));
  if (error) throw new Error(`Photo removal failed: ${error.message}`);
}

/** Signed view URLs (one hour) for photo paths, in one Storage call. Paths that fail to sign are left out. */
export async function signPhotoUrls(paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await createAdminClient().storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
  if (error) throw new Error(`Photo signing failed: ${error.message}`);
  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl && !entry.error) urls.set(entry.path, entry.signedUrl);
  }
  return urls;
}

/** The stored bytes of one photo. Throws if Storage says no or returns nothing. */
export async function downloadPhoto(path: string): Promise<Uint8Array> {
  const { data, error } = await createAdminClient().storage.from(PHOTO_BUCKET).download(path);
  if (error) throw new Error(`Photo download failed: ${error.message}`);
  if (!data) throw new Error("Photo download failed: no data");
  return new Uint8Array(await data.arrayBuffer());
}
