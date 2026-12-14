// Browser only. Deletes a note and everything of it on this device, in the order that lets nothing come back: its
// waiting recordings leave the device first, an upload already under way ends, and only then the server is asked.
// The writer and the reader both delete this way.
import { deleteVisitNoteAction } from "@/app/trips/[key]/note-actions";
import { dropStoredNote } from "@/lib/notes/note-store";
import { dropNoteParts, flushSettled, NOTE_GONE } from "@/lib/notes/recording-queue";
import { COPY } from "./NotePhotos";

export async function deleteNoteEverywhere({
  owner,
  noteId,
  serverHasIt,
}: {
  owner: string | null;
  noteId: string;
  /** The server is known to have the note (not only a planned id whose recordings may have made it). */
  serverHasIt: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (owner) await dropNoteParts(owner, noteId);
  await flushSettled();
  try {
    const res = await deleteVisitNoteAction(noteId);
    // A note that isn't there is done.
    if (!res.ok && res.error !== NOTE_GONE) return { ok: false, error: res.error };
  } catch {
    // No signal, so nothing was deleted just now. A note the server is known to have stays, with the reason; one
    // known only here is gone with its parts.
    if (serverHasIt) return { ok: false, error: COPY.offline };
  }
  if (owner) await dropStoredNote(owner, noteId);
  return { ok: true };
}
