import type { TripStage } from "./types";

// Trip dates are plain YYYY-MM-DD strings. Everything here works in UTC so a
// server in another timezone never moves a visit to the wrong day.
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function utcDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDuration(minutes: number): string {
  const total = Math.round(minutes);
  if (total < 60) return `${total} min`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, "0")}`;
}

export function formatKm(meters: number): string {
  return `${Math.round(meters / 1000).toLocaleString("en-US")} km`;
}

export function formatShortDate(day: string): string {
  const d = utcDate(day);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "Mon 14": the weekday and the day of the month, as a trip card's route shows a stop. */
export function formatWeekdayDay(day: string): string {
  const d = utcDate(day);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()}`;
}

/** The day a stop starts, "Mon 14", once for each stretch of nights in a row: "Sun 13 · Fri 18" for a town slept in twice. */
export function formatStayDays(days: string[]): string {
  const sorted = [...days].sort();
  return sorted
    .filter((day, i) => i === 0 || utcDate(day).getTime() - utcDate(sorted[i - 1]).getTime() !== 86_400_000)
    .map(formatWeekdayDay)
    .join(" · ");
}

/** What Plan route says about the days it left alone, e.g. "Wed 16 Sep has a flight or event, so Plan route left it as it is". */
export function skippedDaysNote(days: string[]): string {
  const names = days.map(formatShortDate);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  return days.length === 1
    ? `${list} has a flight or event, so Plan route left it as it is`
    : `${list} have a flight or event, so Plan route left them as they are`;
}

/** "Mon, 14 Dec" */
export function formatDayDate(day: string): string {
  const d = utcDate(day);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/**
 * A date range's two ends, each with its weekday apart so a trip card can set it small:
 * Sun "13" and Sat "19 Dec 2026"; one end for a single day. formatDateRange joins the dates.
 */
export function dateRangeParts(start: string, end: string, withYear = true): { weekday: string; date: string }[] {
  const a = utcDate(start);
  const b = utcDate(end);
  const year = (d: Date) => (withYear ? ` ${d.getUTCFullYear()}` : "");
  const dayMonth = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  const last = { weekday: WEEKDAYS[b.getUTCDay()], date: `${dayMonth(b)}${year(b)}` };
  if (start === end) return [last];
  let first: string;
  if (a.getUTCFullYear() !== b.getUTCFullYear()) first = `${dayMonth(a)}${year(a)}`;
  else if (a.getUTCMonth() !== b.getUTCMonth()) first = dayMonth(a);
  else first = `${a.getUTCDate()}`;
  return [{ weekday: WEEKDAYS[a.getUTCDay()], date: first }, last];
}

/** "1 – 5 Dec 2026", "28 Nov – 2 Dec 2026", "28 Dec 2026 – 3 Jan 2027"; without the year for the table. */
export function formatDateRange(start: string, end: string, withYear = true): string {
  return dateRangeParts(start, end, withYear)
    .map((p) => p.date)
    .join(" – ");
}

export function formatDayHeading(day: string, index: number): string {
  return `Day ${index + 1} · ${formatShortDate(day)}`;
}

export function formatClock(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatHours(startMin: number, endMin: number | null): string {
  return endMin == null ? formatClock(startMin) : `${formatClock(startMin)}–${formatClock(endMin)}`;
}

/** "Mon, 14 Dec · 09:00–11:00"; the start alone without an end, the day alone without a time. */
export function formatWhen(day: string, startMin: number | null, endMin: number | null): string {
  if (startMin == null) return formatDayDate(day);
  return `${formatDayDate(day)} · ${formatHours(startMin, endMin)}`;
}

/** "Tue 6 Jul · 14:00–16:30", as the note screen shows a visit; the start alone without an end, the day alone without a time. */
export function formatShortWhen(day: string, startMin: number | null, endMin: number | null): string {
  if (startMin == null) return formatShortDate(day);
  return `${formatShortDate(day)} · ${formatHours(startMin, endMin)}`;
}

export function tripDays(startDate: string, endDate: string): string[] {
  const days: string[] = [];
  const end = utcDate(endDate).getTime();
  for (let t = utcDate(startDate).getTime(); t <= end; t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** How a trip's stage reads, on the calendar and the dashboard. */
export const STAGE_LABEL: Record<TripStage, string> = {
  draft: "Draft",
  sent: "Sent to client",
  approved: "Approved",
  confirmed: "Confirmed",
};
