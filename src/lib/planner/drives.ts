import type { Leg } from "@/lib/routing/google";
import { legKey } from "@/lib/routing/point-key";
import type { Place, PlanItem } from "@/lib/trips/types";

// Sort convention: a drive's `sort` is the index, in placedBlocks(day), of the
// block it drives into. The morning drive is 0, the drive from block i-1 to
// block i is i, and the evening drive is the number of blocks.

/** Whether a drive runs from block a to block b: never out of a finish, never into a start. */
export const joins = (a: PlanItem, b: PlanItem): boolean => a.kind !== "finish" && b.kind !== "start";

export type DriveDraft = Omit<PlanItem, "id">;

const MIN_DRIVE_M = 2000;
const townOf = (p: Place) => p.town ?? p.label;

function drive(base: PlanItem, startMin: number, leg: Leg, title: string, sort: number): DriveDraft {
  return {
    groupId: base.groupId,
    day: base.day,
    kind: "drive",
    startMin: Math.round(startMin),
    endMin: Math.round(startMin + leg.durationS / 60),
    title,
    subtitle: null,
    companyId: null,
    place: null,
    locationPrecision: null,
    status: null,
    statusNote: null,
    notes: null,
    hostContactId: null,
    hostName: null,
    hostRole: null,
    distanceM: leg.distanceM,
    durationS: leg.durationS,
    roadNames: leg.roadNames,
    polyline: leg.polyline || null,
    isEstimate: leg.isEstimate,
    sort,
  };
}

/** The legs layoutDrives will ask for, so callers can fetch them first. */
export function neededLegs(dayItems: PlanItem[], morningFrom: Place | null, eveningTo: Place | null): [Place, Place][] {
  const stops = placedBlocks(dayItems);
  const pairs: [Place, Place][] = [];
  if (morningFrom && stops[0]) pairs.push([morningFrom, stops[0].place!]);
  for (let i = 1; i < stops.length; i++) {
    if (joins(stops[i - 1], stops[i])) pairs.push([stops[i - 1].place!, stops[i].place!]);
  }
  if (eveningTo && stops.length) pairs.push([stops[stops.length - 1].place!, eveningTo]);
  return pairs;
}

/** Non-drive, non-overnight blocks with a place and a start, in time order. */
export function placedBlocks(dayItems: PlanItem[]): PlanItem[] {
  return dayItems
    .filter((i) => i.kind !== "drive" && i.kind !== "overnight" && i.place && i.startMin != null)
    .sort((a, b) => a.startMin! - b.startMin!);
}

// Rebuilds a day's drives around its fixed visits and meals: a morning drive
// arriving for the first stop, one between each pair of stops (leaving when
// the earlier one ends), and the drive to the trip's end on the last day.
export function layoutDrives(
  dayItems: PlanItem[],
  morningFrom: Place | null,
  eveningTo: Place | null,
  legs: Map<string, Leg>,
): DriveDraft[] {
  const stops = placedBlocks(dayItems);
  const drives: DriveDraft[] = [];
  if (!stops.length) return drives;
  const legFor = (a: Place, b: Place) => legs.get(legKey(a, b));

  if (morningFrom) {
    const leg = legFor(morningFrom, stops[0].place!);
    if (leg && leg.distanceM >= MIN_DRIVE_M) {
      drives.push(drive(stops[0], stops[0].startMin! - leg.durationS / 60, leg, `Depart ${townOf(morningFrom)}`, 0));
    }
  }
  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1];
    const next = stops[i];
    if (!joins(prev, next)) continue;
    const leg = legFor(prev.place!, next.place!);
    if (leg && leg.distanceM >= MIN_DRIVE_M) {
      drives.push(drive(next, prev.endMin ?? prev.startMin!, leg, `Depart for ${townOf(next.place!)}`, i));
    }
  }
  if (eveningTo) {
    const last = stops[stops.length - 1];
    const leg = legFor(last.place!, eveningTo);
    if (leg && leg.distanceM >= MIN_DRIVE_M) {
      drives.push(drive(last, last.endMin ?? last.startMin!, leg, `Depart for ${townOf(eveningTo)}`, stops.length));
    }
  }
  return drives;
}
