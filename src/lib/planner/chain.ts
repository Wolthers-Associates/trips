import type { Place, PlanItem } from "@/lib/trips/types";
import type { LatLng } from "@/lib/routing/google";
import { placedBlocks } from "./drives";

export { joins } from "./drives";

/** Where a day's first drive comes from and where its last drive goes (spec 7.6). */
export function dayEnds(
  groupItems: PlanItem[],
  day: string,
  trip: { startPlace: Place | null; endPlace: Place | null },
): { morningFrom: Place | null; eveningTo: Place | null } {
  const blocks = placedBlocks(groupItems.filter((i) => i.day === day));

  // Rule 1: where the first drive comes from.
  let morningFrom: Place | null = null;
  if (blocks[0]?.kind !== "start") {
    const earlier = groupItems.filter((i) => i.day < day && i.place && i.kind !== "drive");
    const lastDay = earlier.map((i) => i.day).sort().pop();
    const onLast = earlier.filter((i) => i.day === lastDay);
    const hotel = onLast.find((i) => i.kind === "overnight");
    const last = placedBlocks(onLast).pop();
    morningFrom = hotel?.place ?? (last && last.kind !== "finish" ? last.place : null) ?? trip.startPlace;
  }

  // Rule 3: where the last drive goes.
  const later = groupItems.some((i) => i.day > day && i.kind !== "drive" && i.kind !== "overnight");
  const hasFinish = groupItems.some((i) => i.kind === "finish");
  const eveningTo =
    !blocks.length || blocks.at(-1)!.kind === "finish" || later || hasFinish ? null : (trip.endPlace ?? trip.startPlace);

  return { morningFrom, eveningTo };
}

/**
 * The last stop of the day, when `drive` is the day's evening drive back to the trip's end (or start): the one
 * a drop-off there would take away. Null for any other drive.
 */
export function returnDriveFrom(groupItems: PlanItem[], drive: PlanItem, trip: { startPlace: Place | null; endPlace: Place | null }): PlanItem | null {
  if (drive.kind !== "drive") return null;
  const stops = placedBlocks(groupItems.filter((i) => i.day === drive.day));
  if (!stops.length || drive.sort !== stops.length) return null;
  if (!dayEnds(groupItems, drive.day, trip).eveningTo) return null;
  return stops[stops.length - 1];
}

const EARLY_START_MIN = 300;

/** Drive id to its warning: "{N} min short" or "early start" (spec 7.8). */
export function driveWarnings(groupItems: PlanItem[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const day of new Set(groupItems.map((i) => i.day))) {
    const dayItems = groupItems.filter((i) => i.day === day);
    const blocks = placedBlocks(dayItems);
    for (const d of dayItems) {
      if (d.kind !== "drive" || d.sort == null) continue;
      if (d.sort === 0) {
        if (d.startMin != null && d.startMin < EARLY_START_MIN) out.set(d.id, "early start");
      } else if (d.sort < blocks.length) {
        // The stored end is capped at 23:59 (replan.ts); the arrival isn't.
        const arrive = d.startMin != null && d.durationS != null ? d.startMin + Math.round(d.durationS / 60) : d.endMin;
        const short = arrive == null ? 0 : arrive - blocks[d.sort].startMin!;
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
  const blocks = placedBlocks(groupItems.filter((i) => i.day === drive.day));
  const n = blocks.length;
  const i = drive.sort;
  if (i == null || i < 0 || i > n || !n) return null;
  const { morningFrom, eveningTo } = dayEnds(groupItems, drive.day, trip);
  const from = i === 0 ? morningFrom : blocks[i - 1].place;
  const to = i === n ? eveningTo : blocks[i].place;
  return from && to ? { from, to } : null;
}

export const mapsUrl = (from: LatLng, to: LatLng): string =>
  `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=driving`;
