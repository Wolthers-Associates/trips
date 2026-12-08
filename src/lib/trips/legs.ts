import { utcMinutes } from "./leg-time";
import type { BlockPlace } from "./blocks";
import type { LegKind } from "./types";

// Pure input shapes and checks for flights, trains and events. Client-safe: no server imports.

export type LegInput = {
  kind: LegKind;
  from: BlockPlace;
  to: BlockPlace;
  leaves: { day: string; min: number };
  lands: { day: string; min: number };
  bookingRef: string | null;
};

export type EventInput = {
  title: string;
  organiser: string | null;
  venue: BlockPlace | null;
  firstDay: string;
  lastDay: string;
  fromMin: number;
  toMin: number;
};

type TripDates = { startDate: string; endDate: string };

const OUTSIDE = "Pick days within the trip.";
const LANDS_BEFORE = "Lands before it leaves: check the days and times.";
const BAD_TIME = "Pick a time from 00:00 to 23:59.";
const MAX_TEXT = 200;
const within = (day: string, trip: TripDates) => day >= trip.startDate && day <= trip.endDate;
/** A whole minute of the day, 00:00 to 23:59. */
const isClock = (min: number) => Number.isInteger(min) && min >= 0 && min <= 1439;
const isPositioned = (p: BlockPlace) => Number.isFinite(p.lat) && Number.isFinite(p.lng);

/** Every day from `day` to `endDay` inclusive (just `day` when there is no end day). */
export function daysOf(day: string, endDay: string | null | undefined): string[] {
  if (!endDay || endDay <= day) return [day];
  const out: string[] = [];
  const [y, m, d] = day.split("-").map(Number);
  for (let t = Date.UTC(y, m - 1, d); ; t += 86_400_000) {
    const next = new Date(t).toISOString().slice(0, 10);
    if (next > endDay) break;
    out.push(next);
  }
  return out;
}

export function checkLeg(input: LegInput, zones: { from: string; to: string }, trip: TripDates): string | null {
  if (!isClock(input.leaves.min) || !isClock(input.lands.min)) return BAD_TIME;
  if (!isPositioned(input.from) || !isPositioned(input.to)) return "Pick the places again.";
  if ((input.bookingRef?.trim().length ?? 0) > MAX_TEXT) return `Keep the booking reference to ${MAX_TEXT} characters.`;
  if (!within(input.leaves.day, trip) || !within(input.lands.day, trip)) return OUTSIDE;
  // By the clocks on the tickets: a landing that reads earlier than the leaving (HEL 08:00 → ARN 07:55, or a
  // date line crossed backwards) would draw before the leg itself, so v1 refuses it, even when UTC is in order.
  const { leaves, lands } = input;
  if (lands.day < leaves.day || (lands.day === leaves.day && lands.min < leaves.min)) return LANDS_BEFORE;
  const left = utcMinutes(leaves.day, leaves.min, zones.from);
  const landed = utcMinutes(lands.day, lands.min, zones.to);
  if (landed <= left) return LANDS_BEFORE;
  return null;
}

export function checkEvent(input: EventInput, trip: TripDates): string | null {
  const title = input.title.trim();
  if (!title) return "Give the event a name.";
  if (title.length > MAX_TEXT) return `Keep the name to ${MAX_TEXT} characters.`;
  if (!isClock(input.fromMin) || !isClock(input.toMin)) return BAD_TIME;
  if (input.venue && !isPositioned(input.venue)) return "Pick the venue again.";
  if (input.lastDay < input.firstDay) return "The last day can't be before the first.";
  if (!within(input.firstDay, trip) || !within(input.lastDay, trip)) return OUTSIDE;
  if (input.toMin <= input.fromMin) return "Ends before it starts.";
  return null;
}
