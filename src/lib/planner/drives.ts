import type { Leg } from "@/lib/routing/google";
import { legKey } from "@/lib/routing/point-key";
import { shortPlaceName } from "@/lib/places/short-name";
import { isLegKind, type LegKind, type Place, type PlanItem } from "@/lib/trips/types";

// Sort convention: a drive's `sort` is the index, in placedBlocks(day), of the
// block it drives into. The morning drive is 0, the drive from block i-1 to
// block i is i, and the evening drive is the number of blocks.

// A day's items come from itemsOnDay (segments.ts): a flight or train over
// midnight shows up as a piece. On a leaving ("first") piece you are on board
// until midnight, on a landing ("last") piece from midnight; a middle piece is
// a whole day on board (spec 7.4). An event's pieces keep their daily hours,
// so they join up like any block.
/** The day ends on board this leg. */
export const leavesOnBoard = (b: PlanItem): boolean => isLegKind(b.kind) && (b.piece === "first" || b.piece === "middle");
/** The day starts on board this leg, which took off on an earlier day. */
export const boardedEarlier = (b: PlanItem): boolean => isLegKind(b.kind) && (b.piece === "last" || b.piece === "middle");

/**
 * Whether a drive runs from block a to block b: never out of a finish, never into a start, and never out of a
 * leg that's still in the air or into one that took off on an earlier day (spec 7.4).
 */
export const joins = (a: PlanItem, b: PlanItem): boolean =>
  a.kind !== "finish" && b.kind !== "start" && !leavesOnBoard(a) && !boardedEarlier(b);

/** Where you must be when a block starts (spec 7.4). */
export const entryPlace = (b: PlanItem): Place | null => b.place;
/** Where you are when a block ends: a flight's or train's To, else its place (spec 7.4). */
export const exitPlace = (b: PlanItem): Place | null => b.toPlace ?? b.place;

/** How early to be at the airport or station (spec 7.4, fixed in v1). */
export const CHECK_IN_MIN: Record<LegKind, number> = { flight: 90, train: 15 };

/** When a drive into this block must arrive: its start, less check-in for a flight or train that leaves today. */
export function arriveByMin(b: PlanItem): number {
  const checkIn = isLegKind(b.kind) && !boardedEarlier(b) ? CHECK_IN_MIN[b.kind] : 0;
  return b.startMin! - checkIn;
}

export type DriveDraft = Omit<PlanItem, "id">;

const MIN_DRIVE_M = 2000;
const MIN_WALK_M = 100;

export type LegMode = "drive" | "walk";
/** A leg is walked when the block it arrives at says so (spec 7.5); a flight is always driven to. */
const modeInto = (b: PlanItem): LegMode => (b.arriveBy === "walk" && b.kind !== "flight" ? "walk" : "drive");
/** Key of a leg in the map layoutDrives reads: mode first, so a walk and a drive between the same places differ. */
export const modeLegKey = (mode: LegMode, a: Place, b: Place) => `${mode}:${legKey(a, b)}`;
const townOf = (p: Place) => p.town ?? p.label;
const shortName = (p: Place) => shortPlaceName({ name: p.label, lat: p.lat, lng: p.lng, town: p.town });

// A drive into a flight or train says where it goes: "Depart for ZRH (check-in)", "Depart for Zürich HB".
function titleInto(b: PlanItem, otherwise: string): string {
  if (b.kind === "flight") return `Depart for ${shortName(b.place!)} (check-in)`;
  if (b.kind === "train") return `Depart for ${shortName(b.place!)}`;
  return otherwise;
}

function drive(base: PlanItem, startMin: number, leg: Leg, title: string, sort: number, walk = false): DriveDraft {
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
    roadNames: walk ? [] : leg.roadNames,
    polyline: leg.polyline || null,
    isEstimate: leg.isEstimate,
    sort,
  };
}

/** The legs layoutDrives will ask for, so callers can fetch them first. */
export function neededLegs(dayItems: PlanItem[], morningFrom: Place | null, eveningTo: Place | null): [Place, Place, LegMode][] {
  const stops = placedBlocks(dayItems);
  const pairs: [Place, Place, LegMode][] = [];
  if (morningFrom && stops[0]) pairs.push([morningFrom, entryPlace(stops[0])!, modeInto(stops[0])]);
  for (let i = 1; i < stops.length; i++) {
    if (joins(stops[i - 1], stops[i])) pairs.push([exitPlace(stops[i - 1])!, entryPlace(stops[i])!, modeInto(stops[i])]);
  }
  if (eveningTo && stops.length) pairs.push([exitPlace(stops[stops.length - 1])!, eveningTo, "drive"]);
  return pairs;
}

/** Under half an hour to a meal: the itinerary leaves the drive out (Daniel, 2026-12-08). */
export const SHORT_MEAL_DRIVE_S = 30 * 60;

/**
 * The short drives to a meal among a day's items (every group's, unfiltered: a drive's `sort` is the index, in
 * its group's placedBlocks, of the block it drives into).
 */
export function shortMealDriveIds(dayItems: PlanItem[]): Set<string> {
  const ids = new Set<string>();
  for (const d of dayItems) {
    if (d.kind !== "drive" || d.durationS == null || d.durationS >= SHORT_MEAL_DRIVE_S) continue;
    if (placedBlocks(dayItems.filter((i) => i.groupId === d.groupId))[d.sort]?.kind === "meal") ids.add(d.id);
  }
  return ids;
}

/**
 * Non-drive, non-overnight blocks with a place and a start, in time order: visits, meals, stops, flights, trains
 * and events with a venue (an event without one is left out, like a meal without a place).
 */
export function placedBlocks(dayItems: PlanItem[]): PlanItem[] {
  return dayItems
    .filter((i) => i.kind !== "drive" && i.kind !== "overnight" && i.place && i.startMin != null)
    .sort((a, b) => a.startMin! - b.startMin!);
}

// Rebuilds a day's drives around its fixed visits and meals: a morning drive
// arriving for the first stop, one between each pair of stops (leaving when
// the earlier one ends), and the drive to the trip's end on the last day.
// A drive into a flight or train arrives in time for check-in (arriveByMin),
// and one after it leaves its To when it lands (spec 7.4).
export function layoutDrives(
  dayItems: PlanItem[],
  morningFrom: Place | null,
  eveningTo: Place | null,
  legs: Map<string, Leg>,
): DriveDraft[] {
  const stops = placedBlocks(dayItems);
  const drives: DriveDraft[] = [];
  if (!stops.length) return drives;
  const legFor = (a: Place, b: Place, mode: LegMode) => legs.get(modeLegKey(mode, a, b));
  const long = (leg: Leg | undefined, mode: LegMode): leg is Leg => !!leg && leg.distanceM >= (mode === "walk" ? MIN_WALK_M : MIN_DRIVE_M);
  // A walk arrives at the block's start; a drive into a flight or train allows for check-in (arriveByMin).
  const walkTitle = (b: PlanItem) => `Walk to ${townOf(b.place!)}`;

  if (morningFrom) {
    const first = stops[0];
    const mode = modeInto(first);
    const leg = legFor(morningFrom, entryPlace(first)!, mode);
    if (long(leg, mode)) {
      const title = mode === "walk" ? walkTitle(first) : titleInto(first, `Depart ${townOf(morningFrom)}`);
      drives.push(drive(first, arriveByMin(first) - leg.durationS / 60, leg, title, 0, mode === "walk"));
    }
  }
  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1];
    const next = stops[i];
    if (!joins(prev, next)) continue;
    const mode = modeInto(next);
    const leg = legFor(exitPlace(prev)!, entryPlace(next)!, mode);
    if (long(leg, mode)) {
      const title = mode === "walk" ? walkTitle(next) : titleInto(next, `Depart for ${townOf(next.place!)}`);
      // To a meal you leave so as to sit down when it starts, not when the visit before ends (Daniel, 2026-12-08).
      const left = prev.endMin ?? prev.startMin!;
      const depart = next.kind === "meal" ? Math.max(left, arriveByMin(next) - leg.durationS / 60) : left;
      drives.push(drive(next, depart, leg, title, i, mode === "walk"));
    }
  }
  if (eveningTo) {
    const last = stops[stops.length - 1];
    const leg = legFor(exitPlace(last)!, eveningTo, "drive");
    if (long(leg, "drive")) {
      drives.push(drive(last, last.endMin ?? last.startMin!, leg, `Depart for ${townOf(eveningTo)}`, stops.length));
    }
  }
  return drives;
}
