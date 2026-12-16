"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { newItemId, savePlan } from "@/lib/plan-edits/outbox";
import type { BlockPlace } from "@/lib/trips/blocks";
import { formatShortDate } from "@/lib/trips/format";
import type { EventInput } from "@/lib/trips/legs";
import type { PlanItem } from "@/lib/trips/types";
import PlaceField from "./PlaceField";
import SelectionPanel from "./SelectionPanel";
import { FAILED, fieldClass, labelClass, mainButtonClass, toBlockPlace, toClock, toMin } from "./sheet-form";

// The Add an event sheet (spec 7.7): a fair or a conference over one or more days, with the same hours each day.
// With `item`, it edits that event.
export default function EventPanel({
  tripKey,
  days,
  day,
  startMin,
  item,
  onDone,
}: {
  tripKey: string;
  days: string[];
  day: string;
  startMin: number;
  item?: PlanItem;
  onDone: () => void;
}) {
  const router = useRouter();
  const editing = item?.kind === "event" ? item : undefined;
  const [title, setTitle] = useState(editing?.title ?? "");
  const [organiser, setOrganiser] = useState(editing?.subtitle ?? "");
  const [venue, setVenue] = useState<BlockPlace | null>(editing?.place ? toBlockPlace(editing.place) : null);
  const [firstDay, setFirstDay] = useState(editing?.day ?? day);
  const [lastDay, setLastDay] = useState(editing?.endDay ?? editing?.day ?? day);
  // Until Last day is changed by hand, it follows First day.
  const [lastByHand, setLastByHand] = useState(Boolean(editing?.endDay));
  const [from, setFrom] = useState(toClock(editing ? editing.startMin : startMin));
  const [to, setTo] = useState(toClock(editing?.endMin));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const heading = editing ? "Edit event" : "Add an event";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onDone(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDone]);

  function submit() {
    const name = title.trim();
    if (!name) return setError("Give the event a name.");
    const fromMin = toMin(from);
    const toMinutes = toMin(to);
    if (fromMin === undefined || toMinutes === undefined) return setError("Fill in both times.");
    const input: EventInput = { title: name, organiser: organiser.trim() || null, venue, firstDay, lastDay, fromMin, toMin: toMinutes };
    start(async () => {
      setError(null);
      try {
        const id = newItemId();
        const result = editing
          ? await savePlan(tripKey, "updateEvent", [editing.id, input], `Change ${name}`)
          : await savePlan(tripKey, "addEvent", [tripKey, input, id], `Add ${name}`, { id });
        if (!result.ok) return setError(result.error);
        if (!result.queued) router.refresh();
        onDone();
      } catch {
        setError(FAILED);
      }
    });
  }

  const daySelect = (label: string, value: string, onChange: (d: string) => void) => (
    <label className={`min-w-0 flex-1 ${labelClass}`}>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass}>
        {days.map((d) => <option key={d} value={d}>{formatShortDate(d)}</option>)}
      </select>
    </label>
  );

  return (
    <SelectionPanel
      label={heading}
      onClose={onDone}
      actions={
        <>
          {error && <p className="mb-2 text-sm text-cal-error-ink sm:text-xs">{error}</p>}
          <button disabled={pending} onClick={submit} className={mainButtonClass}>
            {editing ? "Save" : "Add event"}
          </button>
        </>
      }
    >
      <div className="flex items-start">
        <p className="text-base font-semibold leading-snug sm:text-sm">{heading}</p>
        <button onClick={onDone} className="ml-auto flex-none pl-3 text-sm text-cal-ink-3 sm:text-xs [@media(hover:none)]:min-h-11">Close</button>
      </div>
      <label className={`mt-3 ${labelClass}`}>
        Name
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className={fieldClass} />
      </label>
      <label className={`mt-2 ${labelClass}`}>
        Organiser (optional)
        <input value={organiser} onChange={(e) => setOrganiser(e.target.value)} className={fieldClass} />
      </label>
      <PlaceField
        tripKey={tripKey}
        label="Venue (optional)"
        day={firstDay}
        value={venue}
        placeholder="Venue, town or address"
        onPick={setVenue}
        onClear={() => setVenue(null)}
      />
      <div className="mt-2 flex gap-2">
        {daySelect("First day", firstDay, (d) => {
          setFirstDay(d);
          if (!lastByHand) setLastDay(d);
        })}
        {daySelect("Last day", lastDay, (d) => {
          setLastByHand(true);
          setLastDay(d);
        })}
      </div>
      <div className="mt-2 flex gap-2">
        <label className={`min-w-0 flex-1 ${labelClass}`}>
          From
          <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={fieldClass} />
        </label>
        <label className={`min-w-0 flex-1 ${labelClass}`}>
          To
          <input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={fieldClass} />
        </label>
      </div>
    </SelectionPanel>
  );
}
