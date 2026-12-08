import type { Leg } from "@/lib/routing/google";
import { haversineKm } from "@/lib/routing/point-key";
import type { Place } from "@/lib/trips/types";

export interface Stop {
  id: string;
  label: string;
  town: string | null;
  lat: number;
  lng: number;
  visitMin: number;
  companyId: string | null;
  /** Its programme has lunch: the day gets no Lunch of its own. */
  lunchIncluded?: boolean;
}

export interface ScheduledItem {
  day: string;
  kind: "visit" | "drive" | "meal" | "overnight";
  startMin: number | null;
  endMin: number | null;
  title: string;
  stopId?: string;
  leg?: Leg;
  /** Final drive starting from a stop other than the planned last one: its leg is an estimate to replace. */
  fromStopId?: string;
  place?: Place;
}

export interface ScheduleInput {
  days: string[];
  start: Place;
  end: Place;
  stops: Stop[];
  /** legs[i] goes from point i to point i+1 of [start, ...stops, end]. */
  legs: Leg[];
  /** Minutes from each stop to the end point (from the duration matrix); defaults to the final leg's time. */
  toEndMin?: number[];
  dayStartMin?: number;
  latestVisitEndMin?: number;
  /** When the first day's driving begins (after a pickup); defaults to dayStartMin. */
  firstDayStartMin?: number;
  /** The latest time to be home on the last day; defaults to 23:00. */
  lastDayHomeByMin?: number;
  /** False when the trip's last day is not among `days` (it holds a flight or event): no drive to the end place. Default true. */
  endsTrip?: boolean;
}

const LUNCH_FROM = 690; // 11:30
const LUNCH_UNTIL = 900; // 15:00
const LUNCH_MIN = 60;
const LATEST_FINAL_ARRIVAL = 1260; // 21:00: later than this, sleep first and drive in the morning
const LAST_DAY_HOME_BY = 1380; // 23:00 by default: the trip's last day must still get everyone home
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
  const endsTrip = input.endsTrip ?? true;
  const latestVisitEnd = input.latestVisitEndMin ?? 1080;

  const items: ScheduledItem[] = [];
  let d = 0;
  let t = input.firstDayStartMin ?? dayStart;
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

  const finalLeg = legs[stops.length];
  const toEnd = (i: number) => input.toEndMin?.[i] ?? (finalLeg ? finalLeg.durationS / 60 : 0);
  const unscheduled: Stop[] = [];
  let lastStopIndex = -1;

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i];
    const leg = legs[i];
    let arrive = t + leg.durationS / 60;
    let visitStart = roundUp15(arrive);
    const lunchFirst = !lunch && !s.lunchIncluded && visitStart >= LUNCH_FROM && visitStart <= LUNCH_UNTIL;

    if (visitStart + (lunchFirst ? LUNCH_MIN : 0) + s.visitMin > latestVisitEnd) {
      if (d + 1 >= days.length) {
        unscheduled.push(...stops.slice(i));
        break;
      }
      closeDay();
      arrive = t + leg.durationS / 60;
      visitStart = roundUp15(arrive);
    }

    const lunchNow = !lunch && !s.lunchIncluded && visitStart >= LUNCH_FROM && visitStart <= LUNCH_UNTIL;
    const visitEnd = visitStart + (lunchNow ? LUNCH_MIN : 0) + s.visitMin;
    if (endsTrip && d === days.length - 1 && visitEnd + toEnd(i) > (input.lastDayHomeByMin ?? LAST_DAY_HOME_BY)) {
      unscheduled.push(...stops.slice(i));
      break;
    }

    drive(leg, pos, s, arrive);
    if (s.lunchIncluded) lunch = true;
    else if (!lunch && visitStart >= LUNCH_FROM && visitStart <= LUNCH_UNTIL) {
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
    lastStopIndex = i;
  }

  if (finalLeg && endsTrip) {
    // When the last stops were dropped, the planned final leg starts from the
    // wrong place: estimate from where the trip really ends up and flag it.
    const fromPlannedLast = lastStopIndex === stops.length - 1;
    const home: Leg = fromPlannedLast
      ? finalLeg
      : {
          distanceM: Math.round(haversineKm(pos, end) * 1350),
          durationS: Math.round((lastStopIndex >= 0 ? toEnd(lastStopIndex) : finalLeg.durationS / 60) * 60),
          roadNames: [],
          polyline: "",
          isEstimate: true,
        };
    if (t + home.durationS / 60 > LATEST_FINAL_ARRIVAL && d + 1 < days.length) closeDay();
    const before = items.length;
    drive(home, pos, end, t + home.durationS / 60);
    if (!fromPlannedLast && lastStopIndex >= 0 && items.length > before) items[items.length - 1].fromStopId = stops[lastStopIndex].id;
  }
  return { items, unscheduled };
}
