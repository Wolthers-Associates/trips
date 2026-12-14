"use client";

import { useRef, type FormEvent, type ReactNode } from "react";
import { clearAllDrafts } from "@/lib/notes/draft-keys";

/** How long sign-out waits to learn what waits on this device, before it goes anyway. */
const CHECK_MS = 2_000;
/** How long sign-out waits for uploaded notes to be removed, before it goes anyway. */
const CLEAR_MS = 2_000;

const some = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** The question before signing out, or null when nothing waits. Recordings alone keep the words they always had. */
function question(notes: number, recordings: number): string | null {
  if (notes === 0 && recordings === 0) return null;
  if (notes === 0) {
    return recordings === 1
      ? "1 recording from this phone hasn't uploaded yet. It stays on this phone until you sign in again. Sign out anyway?"
      : `${recordings} recordings from this phone haven't uploaded yet. They stay on this phone until you sign in again. Sign out anyway?`;
  }
  if (recordings === 0) {
    return notes === 1
      ? "1 note from this device hasn't uploaded yet. It stays on this device until you sign in again. Sign out anyway?"
      : `${notes} notes from this device haven't uploaded yet. They stay on this device until you sign in again. Sign out anyway?`;
  }
  return `${some(notes, "note", "notes")} and ${some(recordings, "recording", "recordings")} from this device haven't uploaded yet. They stay on this device until you sign in again. Sign out anyway?`;
}

/** The work, or `fallback` when it fails or hasn't finished within `ms`: sign-out never hangs on the device. */
async function within<T>(work: () => Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const late = new Promise<T>((resolve) => (timer = setTimeout(() => resolve(fallback), ms)));
    return await Promise.race([work(), late]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

// Both loaded only now, so the account menu on every page doesn't carry the recording queue or the note store.
const recordingsWaiting = () => import("@/lib/notes/recording-queue").then((q) => q.recordingsOnDevice());
const notesWaiting = () => import("@/lib/notes/note-store").then((m) => m.notesOnDevice());
const clearUploadedNotes = () => import("@/lib/notes/note-store").then((m) => m.clearSavedNotes());

// Signs out with a POST. Copies of notes that have uploaded go first, before the request leaves. Notes and recordings
// that haven't uploaded stay on this device for their owner (typing or a meeting can't be had again), hidden from
// anyone else who signs in here, so sign-out asks first when there are any. Each step has a cap, so it never hangs.
export default function SignOutForm({ children }: { children: ReactNode }) {
  const checking = useRef(false);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (checking.current) return;
    checking.current = true;
    const form = e.currentTarget;
    void (async () => {
      try {
        const [notes, recordings] = await Promise.all([
          within(notesWaiting, CHECK_MS, 0),
          within(recordingsWaiting, CHECK_MS, 0),
        ]);
        const ask = question(notes, recordings);
        let go = true;
        if (ask) {
          try {
            go = window.confirm(ask);
          } catch {
            // The question can't be shown: sign out, as before there was one.
          }
        }
        if (!go) return;
        clearAllDrafts();
        await within(clearUploadedNotes, CLEAR_MS, undefined);
        form.submit();
      } finally {
        // Also before leaving: a page brought back with the Back button must sign out again.
        checking.current = false;
      }
    })();
  };
  return (
    <form method="post" action="/auth/signout" onSubmit={onSubmit}>
      {children}
    </form>
  );
}
