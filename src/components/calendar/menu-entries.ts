import { placedBlocks } from "@/lib/planner/drives";
import { mealName } from "@/lib/trips/meals";
import { itemsOnDay } from "@/lib/trips/segments";
import { isLegKind, isPlaceKind, type PlanItem } from "@/lib/trips/types";

export type MenuAction =
  | "add-start"
  | "add-stop"
  | "add-visit"
  | "add-meal"
  | "add-finish"
  | "drop-off-after"
  | "hotel-night"
  | "edit-visit"
  | "edit-block"
  | "next"
  | "delete"
  | "change-restaurant"
  | "open-maps"
  | "end-here"
  | "change-hotel"
  | "remove-hotel"
  | "add-leg"
  | "add-event"
  | "edit-leg"
  | "edit-event"
  | "walk-instead"
  | "drive-instead";

export type Entry = { action: MenuAction; label: string };

// An empty part of a day, clicked at `startMin`.
// A trip starts once and finishes once: Start here and Finish here go once the plan has one (move or edit that
// block instead). The meal is named by the time: Breakfast here, Lunch here, Dinner here from 18:00.
export function slotEntries(items: PlanItem[] = [], startMin = 720): Entry[] {
  const has = (kind: PlanItem["kind"]) => items.some((i) => i.kind === kind);
  const entries: (Entry | false)[] = [
    !has("start") && { action: "add-start", label: "Start here (pick up)…" },
    { action: "add-stop", label: "Add a stop (hotel, town or address)…" },
    { action: "add-leg", label: "Add a leg (train, flight, walk)…" },
    { action: "add-visit", label: "Add a company visit…" },
    { action: "add-event", label: "Add an event…" },
    { action: "add-meal", label: `${mealName(startMin)} here` },
    // The drop-off follows the drive from the day's block before it (usePlanMenus): we drive them there.
    !has("finish") && { action: "add-finish", label: "Drive to the drop-off…" },
    { action: "hotel-night", label: "Hotel for this night…" },
  ];
  return entries.filter((e): e is Entry => e !== false);
}

/** The day's last placed block at or before `startMin`: a drop-off added there follows the drive from it. */
export function blockBefore(groupItems: PlanItem[], day: string, startMin: number): PlanItem | undefined {
  return placedBlocks(itemsOnDay(groupItems, day))
    .filter((i) => i.startMin! <= startMin)
    .at(-1);
}

const NEXT: Entry = { action: "next", label: "Add next destination…" };
const DELETE: Entry = { action: "delete", label: "Delete" };
const DROP_OFF: Entry = { action: "drop-off-after", label: "Drive to the drop-off…" };

// A block on the grid, by what it is. For a drive, `arrivesAt` is the block it runs into (none for the evening
// drive), and `endsAt` the last stop's name when it is the drive home at the end of the trip. `canDropOff`
// while the trip has no drop-off yet: one can follow this block, where the drive from it arrives.
export function blockEntries(item: PlanItem, opts: { canMap: boolean; endsAt?: string; arrivesAt?: PlanItem; canDropOff?: boolean }): Entry[] {
  const dropOff = opts.canDropOff ? [DROP_OFF] : [];
  if (item.kind === "drive") {
    // A drive is worked out from the blocks around it. The drive home at the end of the trip goes once the trip
    // ends at the last stop instead.
    const entries: Entry[] = opts.canMap ? [{ action: "open-maps", label: "Open in Google Maps" }] : [];
    // Walked or driven is set on the block it arrives at; a flight is always driven to (spec 7.5).
    const into = opts.arrivesAt;
    if (into?.arriveBy === "walk") entries.push({ action: "drive-instead", label: "Drive instead" });
    else if (into && into.kind !== "flight") entries.push({ action: "walk-instead", label: "Walk instead" });
    if (opts.endsAt) entries.push({ action: "end-here", label: `Delete (end the trip at ${opts.endsAt})` });
    return entries;
  }
  if (isLegKind(item.kind)) return [{ action: "edit-leg", label: "Edit…" }, NEXT, ...dropOff, DELETE];
  if (item.kind === "event") return [{ action: "edit-event", label: "Edit…" }, DELETE];
  if (item.kind === "meal") return [{ action: "change-restaurant", label: "Change restaurant…" }, ...dropOff, DELETE];
  if (item.kind === "visit") return [{ action: "edit-visit", label: "Edit…" }, NEXT, ...dropOff, DELETE];
  if (item.kind === "finish") return [{ action: "edit-block", label: "Edit…" }, DELETE];
  if (isPlaceKind(item.kind)) return [{ action: "edit-block", label: "Edit…" }, NEXT, ...dropOff, DELETE];
  return [];
}

// The hotel row under a day.
export function nightEntries(overnight: PlanItem | undefined): Entry[] {
  return overnight
    ? [{ action: "change-hotel", label: "Change hotel…" }, { action: "remove-hotel", label: "Remove" }]
    : [{ action: "hotel-night", label: "Hotel for this night…" }];
}
