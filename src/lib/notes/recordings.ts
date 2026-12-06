import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export const AUDIO_BUCKET = "visit-note-audio";

/** Removes recording files from Storage, in one call. Throws if Storage says no, so callers stop before touching rows. */
export async function removeAudioObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await createAdminClient().storage.from(AUDIO_BUCKET).remove(paths);
  if (error) throw new Error(`Audio removal failed: ${error.message}`);
}

/** Signed play URLs (one hour) for recording paths, in one Storage call. Paths that fail to sign are left out. */
export async function signAudioUrls(paths: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>();
  if (paths.length === 0) return urls;
  const { data, error } = await createAdminClient().storage.from(AUDIO_BUCKET).createSignedUrls(paths, 3600);
  if (error) throw new Error(`Audio signing failed: ${error.message}`);
  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl && !entry.error) urls.set(entry.path, entry.signedUrl);
  }
  return urls;
}

/** The stored bytes of one recording part. Throws if Storage says no or returns nothing. */
export async function downloadAudio(path: string): Promise<Uint8Array> {
  const { data, error } = await createAdminClient().storage.from(AUDIO_BUCKET).download(path);
  if (error) throw new Error(`Audio download failed: ${error.message}`);
  if (!data) throw new Error("Audio download failed: no data");
  return new Uint8Array(await data.arrayBuffer());
}
