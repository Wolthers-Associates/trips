"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateBlockAction } from "@/app/trips/[key]/block-actions";
import { formatClock, formatShortDate } from "@/lib/trips/format";
import type { PlanItem } from "@/lib/trips/types";

const toClock = (min: number | null) => (min == null ? "" : formatClock(min));
function toMin(value: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

// The label is grey; the value inside it is ink, so it never reads as a placeholder.
const field = "mt-0.5 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-xs text-cal-ink [@media(hover:none)]:min-h-11";

export default function BlockEditDialog({ item, days, onChangePlace, onClose }: { item: PlanItem; days: string[]; onChangePlace: () => void; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(item.title);
  const [day, setDay] = useState(item.day);
  const [starts, setStarts] = useState(toClock(item.startMin));
  const [ends, setEnds] = useState(toClock(item.endMin));
  // Until Ends is changed by hand, it follows Starts and the block keeps its length.
  const [endsByHand, setEndsByHand] = useState(false);
  const length = item.startMin != null && item.endMin != null ? item.endMin - item.startMin : null;
  const [notes, setNotes] = useState(item.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function changeStarts(value: string) {
    setStarts(value);
    const min = toMin(value);
    if (!endsByHand && min !== undefined && length != null) setEnds(formatClock(Math.min(1439, min + length)));
  }

  function save() {
    const startMin = toMin(starts);
    const endMin = toMin(ends);
    if (startMin === undefined || endMin === undefined) return setError("Fill in both times.");
    start(async () => {
      const result = await updateBlockAction(item.id, { title, day, startMin, endMin, notes: notes.trim() || null });
      if (!result.ok) return setError(result.error);
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 max-h-[calc(100dvh-5rem)] w-80 overflow-y-auto rounded-xl border border-cal-border bg-cal-card p-4 text-sm shadow-xl lg:bottom-10" role="dialog" aria-label={`Edit ${item.title}`}>
      <div className="flex items-start">
        <p className="font-semibold">Edit {item.title}</p>
        <button onClick={onClose} className="ml-auto text-xs text-cal-ink-3 [@media(hover:none)]:min-h-11">Close</button>
      </div>
      <label className="mt-3 block text-[11px] text-cal-ink-3">Title
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
      </label>
      <div className="mt-2 flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-xs">{item.place?.label ?? "No place"}</p>
        <button onClick={onChangePlace} className="flex-none text-xs text-accent hover:underline [@media(hover:none)]:min-h-11">Change place…</button>
      </div>
      <label className="mt-2 block text-[11px] text-cal-ink-3">Day
        <select value={day} onChange={(e) => setDay(e.target.value)} className={field}>
          {days.map((d) => <option key={d} value={d}>{formatShortDate(d)}</option>)}
        </select>
      </label>
      <div className="mt-2 flex gap-2">
        <label className="block flex-1 text-[11px] text-cal-ink-3">Starts
          <input type="time" value={starts} onChange={(e) => changeStarts(e.target.value)} className={field} />
        </label>
        <label className="block flex-1 text-[11px] text-cal-ink-3">Ends
          <input
            type="time"
            value={ends}
            onChange={(e) => {
              setEndsByHand(true);
              setEnds(e.target.value);
            }}
            className={field}
          />
        </label>
      </div>
      <label className="mt-2 block text-[11px] text-cal-ink-3">Notes
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Staff only" rows={3} className={field} />
      </label>
      {error && <p className="mt-2 text-xs text-cal-error-ink">{error}</p>}
      <button disabled={pending} onClick={save} className="mt-3 w-full rounded-md bg-brand py-1.5 text-xs font-semibold text-white disabled:opacity-60 [@media(hover:none)]:min-h-11">
        Save
      </button>
    </div>
  );
}
