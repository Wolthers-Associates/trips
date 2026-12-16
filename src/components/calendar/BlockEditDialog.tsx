"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePlan } from "@/lib/plan-edits/outbox";
import { formatClock, formatShortDate } from "@/lib/trips/format";
import type { PlanItem } from "@/lib/trips/types";
import SelectionPanel from "./SelectionPanel";

const toClock = (min: number | null) => (min == null ? "" : formatClock(min));
function toMin(value: string): number | undefined {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

// The label is grey; the value inside it is ink, so it never reads as a placeholder.
const field = "mt-0.5 w-full rounded-md border border-cal-field-line bg-cal-card px-2 py-1.5 text-base text-cal-ink sm:text-xs [@media(hover:none)]:min-h-11";
// Bigger on a phone, where the panel is a drawer you hold in one hand.
const label = "block text-sm text-cal-ink-3 sm:text-[11px]";

const KIND_HEADING: Record<string, string> = { start: "Edit pick-up", stop: "Edit stop", finish: "Edit drop-off" };

export default function BlockEditDialog({ tripKey, item, days, onChangePlace, onClose }: { tripKey: string; item: PlanItem; days: string[]; onChangePlace: () => void; onClose: () => void }) {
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
      const result = await savePlan(tripKey, "updateBlock", [item.id, { title, day, startMin, endMin, notes: notes.trim() || null }], `Change ${item.title}`);
      if (!result.ok) return setError(result.error);
      if (!result.queued) router.refresh();
      onClose();
    });
  }

  return (
    <SelectionPanel
      label={`Edit ${item.title}`}
      onClose={onClose}
      actions={
        <>
          {error && <p className="mb-2 text-sm text-cal-error-ink sm:text-xs">{error}</p>}
          <button disabled={pending} onClick={save} className="w-full rounded-md bg-brand py-1.5 text-sm font-semibold text-white disabled:opacity-60 sm:text-xs [@media(hover:none)]:min-h-11">
            Save
          </button>
        </>
      }
    >
      <div className="flex items-start">
        {/* What it is, not its name: the name is in the Title field just below, and a long one took half the drawer. */}
        <p className="text-base font-semibold leading-snug sm:text-sm">{KIND_HEADING[item.kind] ?? "Edit"}</p>
        <button onClick={onClose} className="ml-auto flex-none text-sm text-cal-ink-3 sm:text-xs [@media(hover:none)]:min-h-11">Close</button>
      </div>
      <label className={`mt-3 ${label}`}>Title
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
      </label>
      <div className="mt-2 flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm sm:text-xs">{item.place?.label ?? "No place"}</p>
        <button onClick={onChangePlace} className="flex-none text-sm text-accent hover:underline sm:text-xs [@media(hover:none)]:min-h-11">Change place…</button>
      </div>
      <label className={`mt-2 ${label}`}>Day
        <select value={day} onChange={(e) => setDay(e.target.value)} className={field}>
          {days.map((d) => <option key={d} value={d}>{formatShortDate(d)}</option>)}
        </select>
      </label>
      <div className="mt-2 flex gap-2">
        <label className={`flex-1 ${label}`}>Starts
          <input type="time" value={starts} onChange={(e) => changeStarts(e.target.value)} className={field} />
        </label>
        <label className={`flex-1 ${label}`}>Ends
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
      <label className={`mt-2 ${label}`}>Notes
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Staff only" rows={3} className={field} />
      </label>
    </SelectionPanel>
  );
}
