// Client-safe. Where a note is written: its anchor. The phone keeps a note's copies, recordings and drafts under it,
// and sends it with every save, recording and live slice; the server works out what it means (place.ts).
// - A company visit: the visit's plan item id, as before meeting notes.
// - A day's meeting notes on a trip: "meeting:<trip id>:<day>", the day as YYYY-MM-DD.
import { UUID_RE } from "./ids";

export type Anchor =
  | { kind: "visit"; itemId: string }
  | { kind: "meeting"; tripId: string; day: string };

const MEETING = /^meeting:([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2})$/i;

/** The anchor of one day's meeting notes on a trip. */
export const meetingAnchor = (tripId: string, day: string): string =>
  `meeting:${tripId}:${day}`;

export const isMeetingAnchor = (anchor: string): boolean =>
  anchor.startsWith("meeting:");

/** A real calendar day, written YYYY-MM-DD. */
export function isDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** What an anchor names, or null for anything else. Any other text is a visit's id: the plan decides whether it has one. */
export function parseAnchor(anchor: unknown): Anchor | null {
  if (typeof anchor !== "string" || anchor === "" || anchor.length > 100)
    return null;
  if (!isMeetingAnchor(anchor)) return { kind: "visit", itemId: anchor };
  const m = MEETING.exec(anchor);
  if (!m || !UUID_RE.test(m[1]) || !isDay(m[2])) return null;
  return { kind: "meeting", tripId: m[1].toLowerCase(), day: m[2] };
}
