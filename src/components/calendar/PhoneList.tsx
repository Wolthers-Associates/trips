"use client";

import { driveDetail, legDayText, statusLabel } from "@/lib/trips/describe";
import { formatClock, formatShortDate } from "@/lib/trips/format";
import { itemsOnDay } from "@/lib/trips/segments";
import { isLegKind, type PlanItem } from "@/lib/trips/types";
import { useLongPress } from "./useLongPress";
import type { TripNow } from "./usePhone";

export type ItemHandler = (item: PlanItem, at: { x: number; y: number }) => void;

// The plan as a list, the phone calendar's third view: each day under its date, one row a block, in time order,
// the hotel last. A tap does what a tap on the block does in the grid, a long press opens its menu.

const MARK: Partial<Record<PlanItem["kind"], string>> = {
  drive: "bg-cal-ink-3/50",
  meal: "bg-cal-meal-ink",
  flight: "bg-cal-flight-ink",
  train: "bg-cal-train-ink",
  event: "bg-cal-event-ink",
  overnight: "bg-cal-ink-3",
  start: "bg-cal-ink-2",
  stop: "bg-cal-ink-2",
  finish: "bg-cal-ink-2",
};

function secondLine(item: PlanItem): string {
  if (item.kind === "drive") return [driveDetail(item), item.roadNames.join(", ")].filter(Boolean).join(" · ");
  if (isLegKind(item.kind)) return legDayText(item).detail ?? "";
  if (item.kind === "overnight") return "Hotel";
  const town = item.place?.town && !item.title.includes(item.place.town) ? item.place.town : null;
  const status = item.kind === "visit" && item.status ? statusLabel(item.status) : null;
  return [town, status, item.hostName && `with ${item.hostName}`].filter(Boolean).join(" · ");
}

function Row({ item, past, onOpen, onMenu }: { item: PlanItem; past: boolean; onOpen?: ItemHandler; onMenu?: ItemHandler }) {
  const lp = useLongPress((at) => onMenu?.(item, at));
  const second = secondLine(item);
  const title = isLegKind(item.kind) ? legDayText(item).title : item.title.replace(/^Overnight · /, "");
  const body = (
    <>
      <span aria-hidden className={`mt-1 h-3 w-3 flex-none rounded-full ${item.status === "proposed" ? "border-2 border-accent" : item.status === "declined" ? "bg-cal-error-ink" : MARK[item.kind] ?? "bg-accent"}`} />
      <span className="min-w-0 flex-1">
        <span className={`block text-[15px] leading-snug ${item.kind === "drive" ? "text-cal-ink-2" : "font-semibold text-cal-ink"} ${item.status === "declined" ? "line-through" : ""}`}>{title}</span>
        {second && <span className="block text-[13px] leading-snug text-cal-ink-3">{second}</span>}
      </span>
      <span className="flex-none text-right text-[15px] leading-snug tabular-nums text-cal-ink">
        {item.kind === "overnight" ? "Night" : item.startMin != null ? formatClock(item.startMin) : "No time"}
        {item.endMin != null && item.kind !== "overnight" && <span className="block text-[13px] text-cal-ink-3">{formatClock(item.endMin)}</span>}
      </span>
    </>
  );
  const look = `flex w-full items-start gap-3 px-3.5 py-2.5 text-left ${past ? "opacity-55" : ""}`;
  if (!onOpen) return <div className={look}>{body}</div>;
  return (
    <button
      type="button"
      {...lp.handlers}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu?.(item, { x: e.clientX, y: e.clientY });
      }}
      onClick={(e) => {
        if (!lp.consumeClick()) onOpen(item, { x: e.clientX, y: e.clientY });
      }}
      className={`${look} min-h-14 select-none [-webkit-touch-callout:none] active:bg-cal-chip focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent`}
    >
      {body}
    </button>
  );
}

export default function PhoneList({ days, items, now, onOpen, onMenu }: { days: string[]; items: PlanItem[]; now: TripNow | null; onOpen?: ItemHandler; onMenu?: ItemHandler }) {
  return (
    <div data-phone-list="" className="pb-20 min-[601px]:hidden">
      {days.map((day) => {
        const order = (i: PlanItem) => (i.kind === "overnight" ? 2000 : (i.startMin ?? 1990));
        const rows = itemsOnDay(items, day).sort((a, b) => order(a) - order(b) || a.sort - b.sort);
        const isToday = now?.day === day;
        return (
          <section key={day} data-list-day={day} aria-label={formatShortDate(day)} className="scroll-mt-(--pin-days)">
            <h2 className={`sticky top-(--pin-days) z-10 border-b border-cal-line bg-cal-card px-3.5 pb-1.5 pt-3 text-[15px] font-semibold ${isToday ? "text-cal-now-ink" : "text-cal-ink"}`}>
              {formatShortDate(day)}
              {isToday && " · Today"}
            </h2>
            {rows.length === 0 && <p className="px-3.5 py-3 text-[15px] text-cal-ink-3">Nothing planned</p>}
            <ul className="m-0 list-none divide-y divide-cal-line p-0">
              {rows.map((i) => (
                <li key={i.id}>
                  <Row item={i} past={now != null && (day < now.day || (isToday && i.kind !== "overnight" && i.startMin != null && (i.endMin ?? i.startMin) <= now.min))} onOpen={onOpen} onMenu={onMenu} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
