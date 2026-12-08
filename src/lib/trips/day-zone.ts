import { tripDays } from "./format";
import type { PlanItem, TripView } from "./types";

// Client-safe: no tz-lookup. The zones on items come from the server (load.ts).

/** The date (YYYY-MM-DD) on the clock in `timeZone`. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Where you are when a block ends: a leg's landing zone, else the block's own.
function exitZone(i: PlanItem): string | null {
  return i.toZone ?? i.zone ?? null;
}

/** The zone the trip is in on `day`: its first placed block, else where the last earlier day ended, else `fallback`. */
export function dayZone(groupItems: PlanItem[], day: string, fallback: string): string {
  const order = (a: PlanItem, b: PlanItem) => (a.startMin ?? 0) - (b.startMin ?? 0) || a.sort - b.sort;
  const first = groupItems.filter((i) => i.day === day && (i.zone ?? i.toZone)).sort(order)[0];
  if (first) return first.zone ?? first.toZone ?? fallback;
  const before = groupItems.filter((i) => i.day < day && exitZone(i));
  const lastDay = before.reduce<string | null>((m, i) => (m == null || i.day > m ? i.day : m), null);
  if (lastDay == null) return fallback;
  const last = before.filter((i) => i.day === lastDay).sort(order).at(-1);
  return (last && exitZone(last)) ?? fallback;
}

/** The trip day that is "today" on the clock where the trip is that day; the trip's own clock when none matches. */
export function tripToday(trip: Pick<TripView, "startDate" | "endDate" | "items">, fallbackZone: string, now = new Date()): string {
  const fallback = fallbackZone;
  for (const d of tripDays(trip.startDate, trip.endDate)) {
    if (todayIn(dayZone(trip.items, d, fallback), now) === d) return d;
  }
  return todayIn(fallback, now);
}
