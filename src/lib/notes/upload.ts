// Browser only: sends a resized photo straight to Storage with a token the server issued.
import { createClient } from "@/lib/supabase/client";

export async function uploadNotePhoto(path: string, token: string, blob: Blob): Promise<void> {
  const { error } = await createClient().storage.from("visit-note-photos").uploadToSignedUrl(path, token, blob, { contentType: "image/jpeg" });
  if (error) throw new Error(error.message);
}
