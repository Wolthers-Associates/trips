// A place's regular opening hours, as Google gives them (Places API (New) regularOpeningHours.periods), in the
// place's local time. Day 0 is Sunday. A period with no close is open around the clock.
export interface HoursPoint {
  day: number;
  hour: number;
  minute: number;
}
export interface Period {
  open: HoursPoint;
  close?: HoursPoint | null;
}

const WEEK = 7 * 1440;
const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const at = (p: HoursPoint) => p.day * 1440 + p.hour * 60 + p.minute;

/** Each period as [from, to) in minutes of the week, `to` past `from` (a period over Saturday night runs on). */
function spans(periods: Period[]): [number, number][] {
  return periods.map((p) => {
    const from = at(p.open);
    if (!p.close) return [from, from + WEEK];
    const to = at(p.close);
    return [from, to > from ? to : to + WEEK];
  });
}

const covers = (s: [number, number][], t: number) => s.some(([from, to]) => (t >= from && t < to) || (t + WEEK >= from && t + WEEK < to));

/** Whether the place is usually open at `minute` on `weekday` (0 = Sunday); null when Google has no hours. */
export function openAt(periods: Period[] | null | undefined, weekday: number, minute: number): boolean | null {
  if (!periods?.length) return null;
  return covers(spans(periods), weekday * 1440 + minute);
}

/** Why a place is usually closed then: "Closed Sundays", or "Closed at 19:00 on Sundays". Null when open or unknown. */
export function closedNote(periods: Period[] | null | undefined, weekday: number, minute: number): string | null {
  if (openAt(periods, weekday, minute) !== false) return null;
  const s = spans(periods!);
  const dayStart = weekday * 1440;
  // Open for any of the day's minutes (in 15-minute steps)?
  let openThatDay = false;
  for (let m = 0; m < 1440 && !openThatDay; m += 15) openThatDay = covers(s, dayStart + m);
  const hh = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  return openThatDay ? `Closed at ${hh} on ${DAY_NAMES[weekday]}` : `Closed ${DAY_NAMES[weekday]}`;
}

/** The day of the week of a YYYY-MM-DD date, 0 = Sunday. */
export function weekdayOf(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Google's periods, kept only when well formed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parsePeriods(raw: any): Period[] | null {
  const ok = (p: any) => p && [p.day, p.hour, p.minute].every((n) => Number.isInteger(n)); // eslint-disable-line @typescript-eslint/no-explicit-any
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const periods = Array.isArray(raw?.periods) ? (raw.periods as any[]).filter((p) => ok(p.open) && (p.close == null || ok(p.close))) : [];
  return periods.length
    ? periods.map((p) => ({ open: { day: p.open.day, hour: p.open.hour, minute: p.open.minute }, close: p.close ? { day: p.close.day, hour: p.close.hour, minute: p.close.minute } : null }))
    : null;
}
