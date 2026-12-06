// Browser only: sends a resized photo straight to Storage with a token the server issued.
import { createClient } from "@/lib/supabase/client";
import type { AudioBase } from "./audio-format";

export async function uploadNotePhoto(path: string, token: string, blob: Blob): Promise<void> {
  const { error } = await createClient().storage.from("visit-note-photos").uploadToSignedUrl(path, token, blob, { contentType: "image/jpeg" });
  if (error) throw new Error(error.message);
}

/**
 * A recording part, straight to the private audio bucket with a token the server issued. For a Blob body Storage
 * sends the Blob's own type (e.g. "audio/webm;codecs=opus"), not `contentType`, so the bytes go in a Blob of the base
 * type the bucket allows.
 */
export async function uploadNoteAudio(path: string, token: string, blob: Blob, contentType: AudioBase): Promise<void> {
  const body = new Blob([blob], { type: contentType });
  const { error } = await createClient().storage.from("visit-note-audio").uploadToSignedUrl(path, token, body, { contentType, upsert: true });
  if (error) throw new Error(error.message);
}
