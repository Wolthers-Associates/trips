import type { Leg } from "@/lib/routing/google";
import type { Place } from "@/lib/trips/types";

export interface Stop {
  id: string;
  label: string;
  town: string | null;
  lat: number;
  lng: number;
  visitMin: number;
  companyId: string | null;
}

export interface ScheduledItem {
  day: string;
  kind: "visit" | "drive" | "meal" | "overnight";
  startMin: number | null;
  endMin: number | null;
  title: string;
  stopId?: string;
  leg?: Leg;
  place?: Place;
}

export interface ScheduleInput {
  days: string[];
  start: Place;
  end: Place;
  stops: Stop[];
  /** legs[i] goes from point i to point i+1 of [start, ...stops, end]. */
  legs: Leg[];
  dayStartMin?: number;
  latestVisitEndMin?: number;
}

const LUNCH_FROM = 690; // 11:30
const LUNCH_UNTIL = 900; // 15:00
const LUNCH_MIN = 60;
const LATEST_FINAL_ARRIVAL = 1260; // 21:00
const MIN_DRIVE_M = 2000;

type Position = { label: string; town?: string | null; lat: number; lng: number };

const roundUp15 = (min: number) => Math.ceil(min / 15) * 15;
const townOf = (p: Position) => p.town ?? p.label;
const asPlace = (p: Position, label = townOf(p)): Place => ({ label, lat: p.lat, lng: p.lng, town: p.town ?? null });

// Walks the ordered stops through the trip's days: drive, lunch when a visit
// starts between 11:30 and 15:00, visit, and an overnight wherever a day has
// to close because the next visit would end after 18:00. Stops that don't
// fit in the remaining days come back in `unscheduled`.
export function buildSchedule(input: ScheduleInput): { items: ScheduledItem[]; unscheduled: Stop[] } {
  const { days, start, end, stops, legs } = input;
  const dayStart = input.dayStartMin ?? 420;
  const latestVisitEnd = input.latestVisitEndMin ?? 1080;

  const items: ScheduledItem[] = [];
  let d = 0;
  let t = dayStart;
  let pos: Position = start;
  let lunch = false;
  let firstDriveOfDay = true;

  const closeDay = () => {
    items.push({ day: days[d], kind: "overnight", startMin: null, endMin: null, title: `Overnight · ${townOf(pos)}`, place: asPlace(pos) });
    d++;
    t = dayStart;
    lunch = false;
    firstDriveOfDay = true;
  };

  const drive = (leg: Leg, from: Position, to: Position, arrive: number) => {
    if (leg.distanceM >= MIN_DRIVE_M) {
      items.push({
        day: days[d],
        kind: "drive",
        startMin: Math.round(t),
        endMin: Math.round(arrive),
        title: firstDriveOfDay ? `Depart ${townOf(from)}` : `Depart for ${townOf(to)}`,
        leg,
      });
    }
    firstDriveOfDay = false;
  };

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    const leg = legs[i];
    let arrive = t + leg.durationS / 60;
    let visitStart = roundUp15(arrive);
    const lunchFirst = !lunch && visitStart >= LUNCH_FROM && visitStart <= LUNCH_UNTIL;

    if (visitStart + (lunchFirst ? LUNCH_MIN : 0) + s.visitMin > latestVisitEnd) {
      if (d + 1 >= days.length) {
        items.push({ day: days[d], kind: "overnight", startMin: null, endMin: null, title: `Overnight · ${townOf(pos)}`, place: asPlace(pos) });
        return { items, unscheduled: stops.slice(i) };
      }
      closeDay();
      arrive = t + leg.durationS / 60;
      visitStart = roundUp15(arrive);
    }

    drive(leg, pos, s, arrive);
    if (!lunch && visitStart >= LUNCH_FROM && visitStart <= LUNCH_UNTIL) {
      items.push({ day: days[d], kind: "meal", startMin: visitStart, endMin: visitStart + LUNCH_MIN, title: "Lunch", place: asPlace(s) });
      visitStart += LUNCH_MIN;
      lunch = true;
    }
    items.push({
      day: days[d],
      kind: "visit",
      startMin: visitStart,
      endMin: visitStart + s.visitMin,
      title: s.label,
      stopId: s.id,
      place: asPlace(s, s.label),
    });
    t = visitStart + s.visitMin;
    pos = s;
  }

  const finalLeg = legs[stops.length];
  if (finalLeg) {
    if (t + finalLeg.durationS / 60 > LATEST_FINAL_ARRIVAL && d + 1 < days.length) closeDay();
    drive(finalLeg, pos, end, t + finalLeg.durationS / 60);
  }
  return { items, unscheduled: [] };
}
