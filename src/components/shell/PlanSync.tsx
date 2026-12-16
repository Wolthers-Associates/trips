"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { discardFailed, flush, getServerState, getState, retryFailed, subscribe } from "@/lib/plan-edits/outbox";

/** Quicker saves than this say nothing: the calendar already shows them. */
const QUIET_MS = 1500;

export const useOutbox = () => useSyncExternalStore(subscribe, getState, getServerState);

/**
 * On every staff page: sends the plan edits still on this device as soon as it can, and says so while any are
 * waiting. A refused edit stays on screen, with what it was and why, until it is tried again or dropped.
 */
export default function PlanSync() {
  const { edits, offline, signIn } = useOutbox();
  const waiting = edits.filter((e) => e.state === "waiting");
  const failed = edits.filter((e) => e.state === "failed");
  const busy = waiting.length > 0;

  useEffect(() => {
    const go = () => void flush();
    const seen = () => document.visibilityState === "visible" && go();
    go();
    window.addEventListener("online", go);
    window.addEventListener("pageshow", go);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.removeEventListener("online", go);
      window.removeEventListener("pageshow", go);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) return setSlow(false);
    const t = setTimeout(() => setSlow(true), QUIET_MS);
    return () => clearTimeout(t);
  }, [busy]);

  const n = `${waiting.length} ${waiting.length === 1 ? "change" : "changes"}`;
  const note = !busy ? null : signIn ? `Sign in to save ${n}. ${waiting.length === 1 ? "It is" : "They are"} kept on this device.` : offline ? `No signal. ${n} saved on this device, sent when you're back.` : slow ? `Saving ${n}…` : null;
  if (!note && failed.length === 0) return null;

  return (
    <div
      data-plan-sync=""
      className="fixed bottom-[calc(var(--peek-h,0px)_+_1rem)] left-3 z-[34] w-[min(22rem,calc(100vw-6.5rem))] rounded-xl border border-cal-border bg-cal-card px-3 py-2 text-[13px] leading-snug text-cal-ink shadow-lg"
    >
      <div role="status">{note && <p>{note}</p>}</div>
      {failed.length > 0 && (
        <div role="alert" className={note ? "mt-2 border-t border-cal-line pt-2" : ""}>
          <p className="font-semibold text-cal-error-ink">Not saved</p>
          <ul className="m-0 list-none p-0">
            {failed.map((e) => (
              <li key={e.id}>
                {e.label}: {e.error}
              </li>
            ))}
          </ul>
          <div className="mt-1 flex gap-4">
            <button type="button" onClick={retryFailed} className="font-semibold text-accent [@media(hover:none)]:min-h-11">Try again</button>
            <button type="button" onClick={discardFailed} className="text-cal-ink-2 [@media(hover:none)]:min-h-11">Dismiss</button>
          </div>
        </div>
      )}
    </div>
  );
}
