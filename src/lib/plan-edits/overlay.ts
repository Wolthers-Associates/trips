import { hotelName } from "@/lib/places/short-name";
import { BLOCK_MINUTES, blockTitle, LATEST_START_MIN, LUNCH_BLOCK_MIN, type BlockAt, type BlockPlace } from "@/lib/trips/blocks";
import { mealName, retitleMeal } from "@/lib/trips/meals";
import type { LocationPrecision, Place, PlanItem, TripView } from "@/lib/trips/types";
import type { SavedEdit } from "./outbox";

// The plan with the edits this device is still saving already in it. Drives stay as they were until the server has
// worked them out again.

const VISIT_MIN = 120;
const placeOf = (p: BlockPlace): Place => ({ label: p.name, lat: p.lat, lng: p.lng, town: p.town, placeId: p.placeId });

function blank(trip: TripView, p: Partial<PlanItem> & Pick<PlanItem, "id" | "day" | "kind" | "title">): PlanItem {
  return {
    groupId: trip.groups[0]?.id ?? "", startMin: null, endMin: null, subtitle: null, companyId: null, place: null, locationPrecision: null, status: null,
    statusNote: null, notes: null, distanceM: null, durationS: null, roadNames: [], polyline: null, isEstimate: false, sort: 0, hostContactId: null,
    hostName: null, hostRole: null, toPlace: null, endDay: null, bookingRef: null, arriveBy: null, zone: null, toZone: null, ...p,
  };
}

/** About where a new block goes: the server adds the drive before it. */
function slot(items: PlanItem[], at: BlockAt, length: number): { day: string; startMin: number; endMin: number } | null {
  let day: string, startMin: number;
  if ("afterItemId" in at) {
    const prev = items.find((i) => i.id === at.afterItemId);
    if (!prev) return null;
    day = prev.endDay ?? prev.day;
    startMin = Math.min(LATEST_START_MIN, (prev.endMin ?? prev.startMin ?? 540) + 30);
  } else {
    day = at.day;
    startMin = Math.min(LATEST_START_MIN, Math.max(0, Math.round(at.startMin / 15) * 15));
  }
  return { day, startMin, endMin: Math.min(1439, startMin + length) };
}

export function applyEdit(trip: TripView, edit: SavedEdit): PlanItem[] {
  const items = trip.items;
  const change = (id: string, f: (i: PlanItem) => Partial<PlanItem>) => items.map((i) => (i.id === id ? { ...i, ...f(i) } : i));
  // The plan has it already (the edit got there, its answer didn't).
  const add = (id: string | undefined, make: () => PlanItem | null) => {
    if (!id || items.some((i) => i.id === id)) return items;
    const made = make();
    return made ? [...items, made] : items;
  };
  const night = (groupId: string, day: string, id: string | undefined, title: string, place: Place | null) => [
    ...items.filter((i) => !(i.kind === "overnight" && i.day === day && i.groupId === groupId)),
    blank(trip, { id: id ?? `night-${edit.id}`, groupId, day, kind: "overnight", title, place, sort: 99 }),
  ];

  switch (edit.name) {
    case "deleteItem":
      return items.filter((i) => i.id !== edit.args[0]);
    case "moveItem": {
      const [id, day, startMin] = edit.args;
      return change(id, (i) => ({
        day,
        startMin,
        endMin: i.endMin == null || i.startMin == null ? i.endMin : Math.min(1439, startMin + i.endMin - i.startMin),
        title: i.kind === "meal" ? retitleMeal(i.title, startMin) : i.title,
      }));
    }
    case "setVisitTimes":
      return change(edit.args[0], () => ({ startMin: edit.args[1], endMin: edit.args[2] }));
    case "setVisitProgramme":
      return change(edit.args[0], () => ({ programme: edit.args[1] }));
    case "setVisitStatus":
      return change(edit.args[0], () => ({ status: edit.args[1], statusNote: edit.args[2] }));
    case "setMealPlace": {
      const [id, hit] = edit.args;
      return change(id, (i) => ({ title: `${mealName(i.startMin ?? 720)} · ${hit.name}`, place: { label: hit.name, lat: hit.lat, lng: hit.lng, placeId: hit.placeId } }));
    }
    case "updateBlock": {
      const [id, patch] = edit.args;
      return change(id, (i) => ({
        ...(patch.title?.trim() ? { title: patch.title.trim() } : {}),
        ...(patch.day ? { day: patch.day } : {}),
        ...(patch.startMin != null ? { startMin: patch.startMin } : {}),
        ...(patch.endMin != null ? { endMin: patch.endMin } : {}),
        ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
        ...(patch.place ? { place: placeOf(patch.place), title: i.place && i.title.includes(i.place.label) ? i.title.replace(i.place.label, patch.place.name) : (patch.title ?? i.title) } : {}),
      }));
    }
    case "setOvernight": {
      const [, groupId, day, hit, id] = edit.args;
      return night(groupId, day, id, `Overnight · ${hotelName(hit.name, hit.town ?? null)}`, { label: hit.name, lat: hit.lat, lng: hit.lng, town: hit.town, placeId: hit.placeId });
    }
    case "setFarmNight":
      return night(edit.args[1], edit.args[2], edit.args[4], `Overnight · ${edit.title ?? "Farm house"}`, null);
    case "addMeal": {
      const [, day, start, id] = edit.args;
      const at = slot(items, { day, startMin: start }, LUNCH_BLOCK_MIN)!;
      return add(id, () => blank(trip, { id: id!, kind: "meal", title: mealName(at.startMin), ...at }));
    }
    case "addBlock": {
      const [, kind, place, where, id] = edit.args;
      const at = slot(items, where, BLOCK_MINUTES[kind]);
      return add(id, () => at && blank(trip, { id: id!, kind, title: edit.title ?? blockTitle(kind, place.name), place: placeOf(place), locationPrecision: "place" as LocationPrecision, ...at }));
    }
    case "addStopBy": {
      const [, place, where, mode, id] = edit.args;
      const at = slot(items, where, BLOCK_MINUTES.stop);
      return add(id, () => at && blank(trip, { id: id!, kind: "stop", title: edit.title ?? place.name, place: placeOf(place), arriveBy: mode === "walk" ? "walk" : null, ...at }));
    }
    case "addVisit": {
      const [, companyId, where, id] = edit.args;
      const at = slot(items, where, VISIT_MIN);
      return add(id, () => at && blank(trip, { id: id!, kind: "visit", title: edit.title ?? "New visit", companyId, status: "proposed", ...at }));
    }
    case "addEvent":
    case "updateEvent": {
      const e = edit.args[1];
      const fields = { title: e.title, subtitle: e.organiser, place: e.venue ? placeOf(e.venue) : null, day: e.firstDay, endDay: e.lastDay === e.firstDay ? null : e.lastDay, startMin: e.fromMin, endMin: e.toMin };
      return edit.name === "updateEvent" ? change(edit.args[0], () => fields) : add(edit.args[2], () => blank(trip, { id: edit.args[2]!, kind: "event", ...fields }));
    }
    case "addLeg":
    case "updateLeg": {
      const l = edit.args[1];
      const word = l.kind === "flight" ? "Flight" : "Train";
      const fields = {
        kind: l.kind, title: `${word} ${l.from.name} → ${l.to.name}`, place: placeOf(l.from), toPlace: placeOf(l.to), day: l.leaves.day, endDay: l.lands.day === l.leaves.day ? null : l.lands.day,
        startMin: l.leaves.min, endMin: l.lands.min, bookingRef: l.bookingRef,
      };
      return edit.name === "updateLeg" ? change(edit.args[0], () => fields) : add(edit.args[2], () => blank(trip, { id: edit.args[2]!, ...fields }));
    }
    case "setArriveBy":
      return change(edit.args[0], () => ({ arriveBy: edit.args[1] }));
  }
}

/** A failed edit isn't drawn: the plan shows what is really saved, and the notice says what isn't. */
export function withEdits(trip: TripView, edits: SavedEdit[]): TripView {
  const mine = edits.filter((e) => e.tripKey === trip.key && e.state !== "failed");
  if (mine.length === 0) return trip;
  return mine.reduce((t, e) => ({ ...t, items: applyEdit(t, e) }), trip);
}
