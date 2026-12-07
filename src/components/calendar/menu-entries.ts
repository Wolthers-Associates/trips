import { isPlaceKind, type PlanItem } from "@/lib/trips/types";

export type MenuAction =
  | "add-start"
  | "add-stop"
  | "add-visit"
  | "add-lunch"
  | "add-finish"
  | "hotel-night"
  | "edit-visit"
  | "edit-block"
  | "next"
  | "delete"
  | "change-restaurant"
  | "open-maps"
  | "end-here"
  | "change-hotel"
  | "remove-hotel";

export type Entry = { action: MenuAction; label: string };

// An empty part of a day.
// A trip starts once and finishes once: Start here and Finish here go once the plan has one (move or edit that
// block instead).
export function slotEntries(items: PlanItem[] = []): Entry[] {
  const has = (kind: PlanItem["kind"]) => items.some((i) => i.kind === kind);
  const entries: (Entry | false)[] = [
    !has("start") && { action: "add-start", label: "Start here (pick up)…" },
    { action: "add-stop", label: "Add a stop (hotel, town or address)…" },
    { action: "add-visit", label: "Add a company visit…" },
    { action: "add-lunch", label: "Lunch here" },
    !has("finish") && { action: "add-finish", label: "Finish here (drop off)…" },
    { action: "hotel-night", label: "Hotel for this night…" },
  ];
  return entries.filter((e): e is Entry => e !== false);
}

const NEXT: Entry = { action: "next", label: "Add next destination…" };
const DELETE: Entry = { action: "delete", label: "Delete" };

// A block on the grid, by what it is.
export function blockEntries(item: PlanItem, opts: { canMap: boolean; endsAt?: string }): Entry[] {
  if (item.kind === "drive") {
    // A drive is worked out from the blocks around it. The drive home at the end of the trip goes once the trip
    // ends at the last stop instead.
    const entries: Entry[] = opts.canMap ? [{ action: "open-maps", label: "Open in Google Maps" }] : [];
    if (opts.endsAt) entries.push({ action: "end-here", label: `Delete (end the trip at ${opts.endsAt})` });
    return entries;
  }
  if (item.kind === "meal") return [{ action: "change-restaurant", label: "Change restaurant…" }, DELETE];
  if (item.kind === "visit") return [{ action: "edit-visit", label: "Edit…" }, NEXT, DELETE];
  if (item.kind === "finish") return [{ action: "edit-block", label: "Edit…" }, DELETE];
  if (isPlaceKind(item.kind)) return [{ action: "edit-block", label: "Edit…" }, NEXT, DELETE];
  return [];
}

// The hotel row under a day.
export function nightEntries(overnight: PlanItem | undefined): Entry[] {
  return overnight
    ? [{ action: "change-hotel", label: "Change hotel…" }, { action: "remove-hotel", label: "Remove" }]
    : [{ action: "hotel-night", label: "Hotel for this night…" }];
}
