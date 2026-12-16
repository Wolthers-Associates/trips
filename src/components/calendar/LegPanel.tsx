"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { newItemId, savePlan, type SaveResult } from "@/lib/plan-edits/outbox";
import type { BlockAt, BlockPlace } from "@/lib/trips/blocks";
import { formatShortDate } from "@/lib/trips/format";
import type { LegInput } from "@/lib/trips/legs";
import { isLegKind, type LegKind, type PlanItem } from "@/lib/trips/types";
import LegFields, { type LegDraft } from "./LegFields";
import PlaceField from "./PlaceField";
import SelectionPanel from "./SelectionPanel";
import { FAILED, mainButtonClass, toBlockPlace, toClock, toMin } from "./sheet-form";

type Mode = "drive" | LegKind | "walk";
const MODES: Mode[] = ["drive", "train", "flight", "walk"];
const MODE_LABEL: Record<Mode, string> = { drive: "Drive", train: "Train", flight: "Flight", walk: "Walk" };
const ADD_LABEL: Record<Mode, string> = { drive: "Add stop", train: "Add train", flight: "Add flight", walk: "Add stop" };

const draftOf = (leg: PlanItem): LegDraft => ({
  from: leg.place ? toBlockPlace(leg.place) : null,
  to: leg.toPlace ? toBlockPlace(leg.toPlace) : null,
  fromZone: leg.zone ?? null,
  toZone: leg.toZone ?? null,
  leavesDay: leg.day,
  leavesTime: toClock(leg.startMin),
  landsDay: leg.endDay ?? leg.day,
  landsTime: toClock(leg.endMin),
  bookingRef: leg.bookingRef ?? "",
});
const emptyDraft = (day: string): LegDraft => ({ from: null, to: null, fromZone: null, toZone: null, leavesDay: day, leavesTime: "", landsDay: day, landsTime: "", bookingRef: "" });

// The Add a leg sheet (spec 7.7): a flight or train with its own times, or a stop reached by car or on foot.
// Opened from an empty slot (`startMin`) or after a block (`afterItemId`); with `item`, it edits that flight
// or train. The server checks the times against each end's clock (tz-lookup stays off the client) and the sheet
// shows what it says.
export default function LegPanel({
  tripKey,
  days,
  day,
  startMin,
  afterItemId,
  afterTitle,
  item,
  onDone,
}: {
  tripKey: string;
  days: string[];
  day: string;
  startMin?: number;
  afterItemId?: string;
  afterTitle?: string;
  item?: PlanItem;
  onDone: () => void;
}) {
  const router = useRouter();
  const editing = item && isLegKind(item.kind) ? item : undefined;
  const [mode, setMode] = useState<Mode>(editing ? (editing.kind as LegKind) : "flight");
  const [draft, setDraft] = useState<LegDraft>(() => (editing ? draftOf(editing) : emptyDraft(day)));
  const [stopAt, setStopAt] = useState<BlockPlace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isLeg = mode === "flight" || mode === "train";
  const modes = editing ? MODES.filter((m) => m === "flight" || m === "train") : MODES;
  const heading = editing ? `Edit ${editing.kind}` : "Add a leg";
  const subtitle = editing ? editing.title : afterTitle ? `${formatShortDate(day)} · after ${afterTitle}` : formatShortDate(day);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onDone(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDone]);

  function send(work: () => Promise<SaveResult>) {
    start(async () => {
      setError(null);
      try {
        const result = await work();
        if (!result.ok) return setError(result.error);
        if (!result.queued) router.refresh();
        onDone();
      } catch {
        setError(FAILED);
      }
    });
  }

  function submit() {
    if (mode === "drive" || mode === "walk") {
      if (!stopAt) return setError("Pick where to go.");
      const at: BlockAt = afterItemId ? { afterItemId } : { day, startMin: startMin ?? 540 };
      const id = newItemId();
      return send(() => savePlan(tripKey, "addStopBy", [tripKey, stopAt, at, mode, id], `Add ${stopAt.name}`, { id }));
    }
    const { from, to } = draft;
    if (!from || !to) return setError("Pick where it leaves from and where it lands.");
    const leaves = toMin(draft.leavesTime);
    const lands = toMin(draft.landsTime);
    if (leaves === undefined || lands === undefined) return setError("Fill in both times.");
    const input: LegInput = {
      kind: mode,
      from,
      to,
      leaves: { day: draft.leavesDay, min: leaves },
      lands: { day: draft.landsDay, min: lands },
      bookingRef: draft.bookingRef.trim() || null,
    };
    const id = newItemId();
    const route = `${MODE_LABEL[mode].toLowerCase()} ${from.name} → ${to.name}`;
    send(() =>
      editing
        ? savePlan(tripKey, "updateLeg", [editing.id, input], `Change ${route}`)
        : savePlan(tripKey, "addLeg", [tripKey, input, id], `Add ${route}`, { id }),
    );
  }

  return (
    <SelectionPanel
      label={heading}
      onClose={onDone}
      actions={
        <>
          {error && <p className="mb-2 text-sm text-cal-error-ink sm:text-xs">{error}</p>}
          <button disabled={pending} onClick={submit} className={mainButtonClass}>
            {editing ? "Save" : ADD_LABEL[mode]}
          </button>
        </>
      }
    >
      <div className="flex items-start">
        <div className="min-w-0">
          <p className="text-base font-semibold leading-snug sm:text-sm">{heading}</p>
          <p className="truncate text-sm text-cal-ink-3 sm:text-[11px]">{subtitle}</p>
        </div>
        <button onClick={onDone} className="ml-auto flex-none pl-3 text-sm text-cal-ink-3 sm:text-xs [@media(hover:none)]:min-h-11">Close</button>
      </div>
      <div role="group" aria-label="How" className="mt-3 flex gap-1 rounded-lg bg-cal-chip p-1">
        {modes.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => { setMode(m); setError(null); }}
            className={`min-w-0 flex-1 rounded-md px-2 py-1 text-sm sm:text-xs [@media(hover:none)]:min-h-11 ${mode === m ? "bg-brand font-semibold text-white" : "text-cal-ink-2"}`}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      {isLeg ? (
        <LegFields
          tripKey={tripKey}
          kind={mode}
          days={days}
          draft={draft}
          afterItemId={afterItemId}
          onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
        />
      ) : (
        <PlaceField
          tripKey={tripKey}
          label="To"
          day={day}
          afterItemId={afterItemId}
          value={stopAt}
          placeholder="Hotel, town or address"
          onPick={setStopAt}
          onClear={() => setStopAt(null)}
        />
      )}
    </SelectionPanel>
  );
}
