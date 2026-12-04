import type { Place, PlanItem } from "@/lib/trips/types";
import { placedBlocks } from "./drives";

/** Whether a drive runs from block a to block b: never out of a finish, never into a start. */
export const joins = (a: PlanItem, b: PlanItem): boolean => a.kind !== "finish" && b.kind !== "start";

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
