"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { changeTripDaysAction, type TripEdge } from "@/app/trips/[key]/day-actions";
import { formatShortDate } from "@/lib/trips/format";
import type { PlanItem } from "@/lib/trips/types";
import ConfirmDialog from "./ConfirmDialog";

const BUTTON =
  "grid h-[18px] w-[18px] flex-none place-items-center rounded border border-cal-field-line text-[13px] font-normal leading-none text-cal-ink-3 hover:bg-cal-chip hover:text-cal-ink disabled:opacity-50 [@media(hover:none)]:h-7 [@media(hover:none)]:w-7";

/** What taking `day` off would remove: everything on it but the drives, which are worked out again. */
export function plansOnDay(items: PlanItem[], day: string): PlanItem[] {
  return items.filter((i) => (i.day === day || i.endDay === day) && i.kind !== "drive");
}

export function removeQuestion(day: string, plans: PlanItem[]): string {
  const names = plans.map((p) => p.title).join(", ");
  return `Take ${formatShortDate(day)} off the trip? ${plans.length === 1 ? "Its plan goes" : `Its ${plans.length} plans go`} too: ${names}.`;
}

// Staff only, in the day names: − and + before the first day and after the last, the + always on the
// outside. + adds the day before (or after); − takes that day off, asking first when something is on it.
export default function TripDayButtons({
  tripKey,
  edge,
  day,
  items,
  canRemove,
  onError,
}: {
  tripKey: string;
  edge: TripEdge;
  day: string;
  items: PlanItem[];
  /** False on a one-day trip. */
  canRemove: boolean;
  onError: (message: string | null) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState<PlanItem[] | null>(null);
  const date = formatShortDate(day);

  const change = (by: 1 | -1) =>
    start(async () => {
      onError(null);
      const result = await changeTripDaysAction(tripKey, edge, by);
      if (!result.ok) onError(result.error);
      router.refresh();
    });
  const remove = () => {
    const plans = plansOnDay(items, day);
    if (plans.length > 0) setAsking(plans);
    else change(-1);
  };

  const add = (
    <button type="button" disabled={pending} onClick={() => change(1)} className={BUTTON} aria-label={`Add a day ${edge === "start" ? "before" : "after"} ${date}`} title={`Add a day ${edge === "start" ? "before" : "after"}`}>
      +
    </button>
  );
  const minus = (
    <button type="button" disabled={pending || !canRemove} onClick={remove} className={BUTTON} aria-label={`Take ${date} off the trip`} title={canRemove ? `Take ${date} off the trip` : "A trip keeps at least one day"}>
      −
    </button>
  );

  return (
    <span data-day-buttons={edge} className="flex flex-none items-center gap-1">
      {edge === "start" ? (
        <>
          {add}
          {minus}
        </>
      ) : (
        <>
          {minus}
          {add}
        </>
      )}
      {asking &&
        createPortal(
          <ConfirmDialog
            text={removeQuestion(day, asking)}
            confirmLabel="Take day off"
            onCancel={() => setAsking(null)}
            onConfirm={() => {
              setAsking(null);
              change(-1);
            }}
          />,
          document.body,
        )}
    </span>
  );
}
