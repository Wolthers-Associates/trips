"use client";

import { useRef, type FormEvent, type ReactNode } from "react";
import { clearAllDrafts } from "@/lib/notes/draft-keys";

/** How long sign-out waits to learn whether recordings wait on this phone, before it goes anyway. */
const CHECK_MS = 2_000;

const warning = (n: number) =>
  n === 1
    ? "1 recording from this phone hasn't uploaded yet. It stays on this phone until you sign in again. Sign out anyway?"
    : `${n} recordings from this phone haven't uploaded yet. They stay on this phone until you sign in again. Sign out anyway?`;

/** Recordings waiting on this phone; 0 when it can't say in time, so sign-out never hangs on it. */
async function recordingsWaiting(): Promise<number> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Loaded only now, so the account menu on every page doesn't carry the recording queue.
    const count = import("@/lib/notes/recording-queue").then((q) => q.recordingsOnDevice());
    const late = new Promise<number>((resolve) => (timer = setTimeout(() => resolve(0), CHECK_MS)));
    return await Promise.race([count, late]);
  } catch {
    return 0;
  } finally {
    clearTimeout(timer);
  }
}

// Signs out with a POST. Every unsent note kept on this device goes first, before the request leaves, so the next
// person to sign in here never gets them. Recordings waiting to upload stay (a meeting can't be recorded again), so
// sign-out asks first when there are any: they are kept on this phone until their owner signs in again.
export default function SignOutForm({ children }: { children: ReactNode }) {
  const checking = useRef(false);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (checking.current) return;
    checking.current = true;
    const form = e.currentTarget;
    void (async () => {
      try {
        const waiting = await recordingsWaiting();
        let go = true;
        if (waiting > 0) {
          try {
            go = window.confirm(warning(waiting));
          } catch {
            // The question can't be shown: sign out, as before there was one.
          }
        }
        if (!go) return;
        clearAllDrafts();
        // Fire and forget, loaded only now: clean copies of notes go, dirty ones stay. It never delays sign-out.
        void import("@/lib/notes/note-store").then((m) => m.clearSavedNotes()).catch(() => undefined);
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
