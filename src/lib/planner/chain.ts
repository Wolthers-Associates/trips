import type { Place, PlanItem } from "@/lib/trips/types";
import type { LatLng } from "@/lib/routing/google";
import { itemsOnDay } from "@/lib/trips/segments";
import { arriveByMin, boardedEarlier, entryPlace, exitPlace, leavesOnBoard, placedBlocks } from "./drives";

export { joins } from "./drives";

/** The last day a row is on: a flight's or train's landing day, an event's last day, else its day. */
const lastDayOf = (i: PlanItem) => (i.endDay && i.endDay > i.day ? i.endDay : i.day);

const dayBefore = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10);
};

/** Where a day's first drive comes from and where its last drive goes (spec 7.6, 7.4). */
export function dayEnds(
  groupItems: PlanItem[],
  day: string,
  trip: { startPlace: Place | null; endPlace: Place | null },
): { morningFrom: Place | null; eveningTo: Place | null } {
  const blocks = placedBlocks(itemsOnDay(groupItems, day));
  const first = blocks[0];
  const last = blocks.at(-1);

  // Rule 1: where the first drive comes from. None into a pickup, nor when the
  // day opens on board a leg that took off earlier (spec 7.4).
  let morningFrom: Place | null = null;
  if (first?.kind !== "start" && !(first && boardedEarlier(first))) {
    // The last earlier day with a place. A row running over several days is on
    // each of them: a leg counts on its landing day, where its To is (spec 7.4).
    const yesterday = dayBefore(day);
    const lastDay = groupItems
      .filter((i) => i.day < day && (i.place || i.toPlace) && i.kind !== "drive")
      .map((i) => (lastDayOf(i) < day ? lastDayOf(i) : yesterday))
      .sort()
      .pop();
    const onLast = lastDay ? itemsOnDay(groupItems, lastDay) : [];
    const hotel = onLast.find((i) => i.kind === "overnight" && i.place);
    const before = placedBlocks(onLast).pop();
    morningFrom = hotel?.place ?? (before && before.kind !== "finish" ? exitPlace(before) : null) ?? trip.startPlace;
  }

  // Rule 3: where the last drive goes. None while later days have blocks
  // (a leg or event running on counts), nor when the day ends on board.
  if (last && leavesOnBoard(last)) return { morningFrom, eveningTo: null };
  // A night in a hotel: the day's last drive goes there (Daniel, 2026-12-08), not to the trip's end, and not
  // after a drop-off, where the trip ends.
  const hotel = nightHotel(groupItems, day);
  if (hotel) return { morningFrom, eveningTo: !last || last.kind === "finish" ? null : hotel.place };
  const later = groupItems.some((i) => lastDayOf(i) > day && i.kind !== "drive" && i.kind !== "overnight");
  const hasFinish = groupItems.some((i) => i.kind === "finish");
  const eveningTo =
    !last || last.kind === "finish" || later || hasFinish ? null : (trip.endPlace ?? trip.startPlace);

  return { morningFrom, eveningTo };
}

/**
 * The hotel (or farm house) the group sleeps in after `day`, when one is chosen: a Google place, or a supplier's
 * farm. Plan route's own nights sit at the day's last stop, with no hotel yet: those don't count.
 */
export function nightHotel(groupItems: PlanItem[], day: string): PlanItem | undefined {
  return itemsOnDay(groupItems, day).find((i) => i.kind === "overnight" && i.place && (i.place.placeId || i.companyId));
}

/**
 * The town a hotel night after `day` is in: the town of the day's last place, where a flight or train lands
 * when the day ends with one (its To, not where it left from).
 */
export function nightTown(groupItems: PlanItem[], day: string): string | null {
  return itemsOnDay(groupItems, day).map(exitPlace).filter((p) => p?.town).pop()?.town ?? null;
}

/**
 * The last stop of the day, when `drive` is the day's evening drive back to the trip's end (or start): the one
 * a drop-off there would take away. Null for any other drive.
 */
export function returnDriveFrom(groupItems: PlanItem[], drive: PlanItem, trip: { startPlace: Place | null; endPlace: Place | null }): PlanItem | null {
  if (drive.kind !== "drive") return null;
  const stops = placedBlocks(itemsOnDay(groupItems, drive.day));
  if (!stops.length || drive.sort !== stops.length) return null;
  // The evening drive to a hotel isn't the drive home: no drop-off takes it away.
  if (nightHotel(groupItems, drive.day)) return null;
  if (!dayEnds(groupItems, drive.day, trip).eveningTo) return null;
  return stops[stops.length - 1];
}

const EARLY_START_MIN = 300;

/**
 * Drive id to its warning: "{N} min short" or "early start" (spec 7.8). Short is against the time the drive must
 * arrive by: check-in for a flight or train (spec 7.4).
 */
export function driveWarnings(groupItems: PlanItem[]): Map<string, string> {
  const out = new Map<string, string>();
  // Drives are one-day rows, so the days that hold a drive are all in this set.
  for (const day of new Set(groupItems.map((i) => i.day))) {
    const dayItems = itemsOnDay(groupItems, day);
    const blocks = placedBlocks(dayItems);
    for (const d of dayItems) {
      if (d.kind !== "drive" || d.sort == null) continue;
      if (d.sort === 0) {
        if (d.startMin != null && d.startMin < EARLY_START_MIN) out.set(d.id, "early start");
      } else if (d.sort < blocks.length) {
        // The stored end is capped at 23:59 (replan.ts); the arrival isn't.
        const arrive = d.startMin != null && d.durationS != null ? d.startMin + Math.round(d.durationS / 60) : d.endMin;
        const short = arrive == null ? 0 : arrive - arriveByMin(blocks[d.sort]);
        if (short > 0) out.set(d.id, `${short} min short`);
      }
    }
  }
  return out;
}

/** Where a drive goes from and to, by the sort convention in drives.ts. */
export function driveEnds(
  groupItems: PlanItem[],
  drive: PlanItem,
  trip: { startPlace: Place | null; endPlace: Place | null },
): { from: Place; to: Place } | null {
  const blocks = placedBlocks(itemsOnDay(groupItems, drive.day));
  const n = blocks.length;
  const i = drive.sort;
  if (i == null || i < 0 || i > n || !n) return null;
  const { morningFrom, eveningTo } = dayEnds(groupItems, drive.day, trip);
  const from = i === 0 ? morningFrom : exitPlace(blocks[i - 1]);
  const to = i === n ? eveningTo : entryPlace(blocks[i]);
  return from && to ? { from, to } : null;
}

export const mapsUrl = (from: LatLng, to: LatLng): string =>
  `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=driving`;

/**
 * Where the group is at `min` on `day`, to look for a meal near: where a drive under way or just done goes (the
 * restaurant after the drive to Guaxupé is in Guaxupé, not at the airport it left), else where the last block
 * before then ends, else where the day starts (breakfast at the hotel).
 */
export function placeAt(
  groupItems: PlanItem[],
  day: string,
  min: number,
  trip: { startPlace: Place | null; endPlace: Place | null },
): Place | null {
  const dayItems = itemsOnDay(groupItems, day);
  const last = placedBlocks(dayItems)
    .filter((b) => b.startMin! <= min)
    .pop();
  const drive = dayItems
    .filter((d) => d.kind === "drive" && d.startMin != null && d.startMin < min)
    .sort((a, b) => a.startMin! - b.startMin!)
    .pop();
  const lastEnd = last ? (last.endMin ?? last.startMin!) : -1;
  if (drive && drive.startMin! >= lastEnd) {
    const to = driveEnds(groupItems, drive, trip)?.to;
    if (to) return to;
  }
  if (last) return exitPlace(last);
  return dayEnds(groupItems, day, trip).morningFrom;
}
