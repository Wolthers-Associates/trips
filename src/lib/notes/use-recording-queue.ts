// Browser only. React's view of the recordings waiting on this phone (recording-queue.ts), and the uploader that
// sends them: when a Notes section or a note screen appears, when the browser comes back online, and every 30
// seconds while anything waits and the page is in view. One flush runs at a time per tab (flushQueue sees to it).
import { useCallback, useEffect, useState } from "react";
import { flushQueue, subscribeQueue, waitingParts, type WaitingPart } from "./recording-queue";

export const RETRY_MS = 30_000;
const NONE: WaitingPart[] = [];

const same = (a: WaitingPart[], b: WaitingPart[]) => a.length === b.length && a.every((p, i) => p.id === b[i].id && p.refused === b[i].refused);

/** This person's parts waiting on this phone (one visit's, or one note's), oldest first; read again on every change. */
export function useWaitingParts(owner: string | null, filter: { itemId?: string; noteId?: string }): WaitingPart[] {
  const { itemId, noteId } = filter;
  // What was read, and for whom: a list read for someone else (another person signed in) is never shown.
  const key = owner ? JSON.stringify([owner, itemId ?? null, noteId ?? null]) : null;
  const [read, setRead] = useState<{ key: string | null; parts: WaitingPart[] }>({ key: null, parts: NONE });
  useEffect(() => {
    if (!owner) return;
    let live = true;
    let ticket = 0;
    const load = () => {
      const mine = ++ticket;
      void waitingParts(owner, { itemId, noteId }).then((parts) => {
        // A read that answers late must not undo a newer one. An unchanged list keeps its identity (no render), and
        // so does an empty one: nothing waiting is the same for everyone.
        if (live && mine === ticket) setRead((prev) => ((prev.key === key || prev.parts.length === 0) && same(prev.parts, parts) ? prev : { key, parts }));
      });
    };
    load();
    const off = subscribeQueue(load);
    return () => {
      live = false;
      off();
    };
  }, [key, owner, itemId, noteId]);
  return key !== null && read.key === key ? read.parts : NONE;
}

/** Sends this person's waiting parts now and whenever there is a chance; `flush` is for Try again. */
export function useQueueFlusher(owner: string | null): { flush: () => void } {
  const waiting = useWaitingParts(owner, {});
  // A refused part never uploads: only the others are worth looking again for.
  const anyWaiting = waiting.some((p) => !p.refused);

  const flush = useCallback(() => {
    if (owner) void flushQueue(owner).catch(() => undefined);
  }, [owner]);

  useEffect(() => {
    flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
  }, [flush]);

  useEffect(() => {
    if (!anyWaiting) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") flush();
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [anyWaiting, flush]);

  return { flush };
}
