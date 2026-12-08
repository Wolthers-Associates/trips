"use client";

import { clockLabel } from "@/lib/trips/leg-time";
import type { BlockPlace } from "@/lib/trips/blocks";
import { formatShortDate } from "@/lib/trips/format";
import type { LegKind } from "@/lib/trips/types";
import PlaceField from "./PlaceField";
import { asPlace, fieldClass, labelClass } from "./sheet-form";

/** What the flight or train fields hold, as typed. */
export type LegDraft = {
  from: BlockPlace | null;
  to: BlockPlace | null;
  /** The clock each end is on, when known: from the search, or the saved leg. */
  fromZone: string | null;
  toZone: string | null;
  leavesDay: string;
  leavesTime: string;
  landsDay: string;
  landsTime: string;
  bookingRef: string;
};

/** "Leaves (Zürich time)", or "Leaves" before a place is picked. */
function timeLegend(word: string, place: BlockPlace | null, zone: string | null): string {
  const clock = place ? clockLabel(asPlace(place), zone) : "";
  return clock ? `${word} (${clock})` : word;
}

// A day and a time, side by side with the other end's: the legend names the clock they're on.
function DayTime({ word, legend, days, day, time, onDay, onTime }: { word: string; legend: string; days: string[]; day: string; time: string; onDay: (d: string) => void; onTime: (t: string) => void }) {
  return (
    <fieldset className="min-w-0 flex-1">
      <legend className={labelClass}>{legend}</legend>
      <label className="block">
        <span className="sr-only">{word} day</span>
        <select value={day} onChange={(e) => onDay(e.target.value)} className={fieldClass}>
          {days.map((d) => <option key={d} value={d}>{formatShortDate(d)}</option>)}
        </select>
      </label>
      <label className="mt-1 block">
        <span className="sr-only">{word} time</span>
        <input type="time" value={time} onChange={(e) => onTime(e.target.value)} className={fieldClass} />
      </label>
    </fieldset>
  );
}

// The Flight and Train tabs of the Add a leg sheet: From and To, Leaves and Lands, the booking code, and the note.
export default function LegFields({
  tripKey,
  kind,
  days,
  draft,
  afterItemId,
  onChange,
}: {
  tripKey: string;
  kind: LegKind;
  days: string[];
  draft: LegDraft;
  afterItemId?: string;
  onChange: (patch: Partial<LegDraft>) => void;
}) {
  const transport = kind === "flight" ? "airport" : "station";
  const word = kind === "flight" ? "Flight" : "Train";
  // Moving the day it leaves moves the day it lands with it, keeping the nights on board.
  function leavesOn(day: string) {
    const shift = days.indexOf(day) - days.indexOf(draft.leavesDay);
    const lands = days[Math.min(days.length - 1, Math.max(0, days.indexOf(draft.landsDay) + shift))] ?? day;
    onChange({ leavesDay: day, landsDay: lands });
  }
  return (
    <>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <PlaceField tripKey={tripKey} label="From" day={draft.leavesDay} afterItemId={afterItemId} kind={transport} value={draft.from} onPick={(from, fromZone) => onChange({ from, fromZone })} onClear={() => onChange({ from: null, fromZone: null })} />
        </div>
        <div className="min-w-0 flex-1">
          <PlaceField tripKey={tripKey} label="To" day={draft.landsDay} kind={transport} value={draft.to} onPick={(to, toZone) => onChange({ to, toZone })} onClear={() => onChange({ to: null, toZone: null })} />
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <DayTime word="Leaves" legend={timeLegend("Leaves", draft.from, draft.fromZone)} days={days} day={draft.leavesDay} time={draft.leavesTime} onDay={leavesOn} onTime={(leavesTime) => onChange({ leavesTime })} />
        <DayTime word="Lands" legend={timeLegend("Lands", draft.to, draft.toZone)} days={days} day={draft.landsDay} time={draft.landsTime} onDay={(landsDay) => onChange({ landsDay })} onTime={(landsTime) => onChange({ landsTime })} />
      </div>
      <label className={`mt-2 ${labelClass}`}>
        {word} number, booking code (optional)
        <input value={draft.bookingRef} onChange={(e) => onChange({ bookingRef: e.target.value })} autoComplete="off" className={fieldClass} />
      </label>
      <p className="mt-3 rounded-md bg-cal-visit px-3 py-2 text-sm text-cal-visit-ink sm:text-[11px]">
        The drives to the airport and from it are added for you, like any drive today. A train or flight keeps the times you enter.
      </p>
    </>
  );
}
