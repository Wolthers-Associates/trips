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
const within = (day: string, trip: TripDates) => day >= trip.startDate && day <= trip.endDate;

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
  if (!within(input.leaves.day, trip) || !within(input.lands.day, trip)) return OUTSIDE;
  const left = utcMinutes(input.leaves.day, input.leaves.min, zones.from);
  const landed = utcMinutes(input.lands.day, input.lands.min, zones.to);
  if (landed <= left) return "Lands before it leaves: check the days and times.";
  return null;
}

export function checkEvent(input: EventInput, trip: TripDates): string | null {
  if (input.lastDay < input.firstDay) return "The last day can't be before the first.";
  if (!within(input.firstDay, trip) || !within(input.lastDay, trip)) return OUTSIDE;
  if (input.toMin <= input.fromMin) return "Ends before it starts.";
  return null;
}
