"use server";

import { requireStaff } from "@/lib/auth/viewer";
import { replanFor } from "@/lib/planner/replan-scope";
import { BLOCK_MINUTES, LUNCH_BLOCK_MIN, blockTitle, type BlockAt, type BlockPatch, type BlockPlace } from "@/lib/trips/blocks";
import { formatClock } from "@/lib/trips/format";
import { mealName } from "@/lib/trips/meals";
import { daysOf } from "@/lib/trips/legs";
import { timeZoneAt } from "@/lib/trips/time-zone";
import { timeToMin } from "@/lib/trips/load";
import { isPlaceKind, type PlaceKind } from "@/lib/trips/types";
import { itemsOnDay } from "@/lib/trips/segments";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadTripView } from "@/lib/trips/load";
import { blocksOfGroup } from "@/lib/planner/membership";
import { exitPlace, placedBlocks } from "@/lib/planner/drives";
import { dayEnds } from "@/lib/planner/chain";
import { searchPlacesText, type TextHit, type TransportKind } from "@/lib/places/text-search";
import { shortPlaceName } from "@/lib/places/short-name";
import { mergeAirportHits, nearbyAirports, searchAirports } from "@/lib/places/airports";
import type { LatLng } from "@/lib/routing/google";
import { attempt, mirrorTripEnds, resolveAt, revalidateTrip, touchPlan, tripForKey, type ActionResult } from "./action-helpers";

export async function addBlockAction(key: string, kind: PlaceKind, place: BlockPlace, at: BlockAt): Promise<ActionResult<{ id: string; title: string }>> {
  return attempt(async () => {
    await requireStaff();
    if (!isPlaceKind(kind)) throw new Error("BAD_BLOCK");
    const { tripId } = await tripForKey(key);
    const when = await resolveAt(tripId, at, place, BLOCK_MINUTES[kind]);
    // Short: GRU for the airport, Tivoli Mofarrej for the hotel. The full name stays as the place.
    const title = blockTitle(kind, shortPlaceName(place));
    const { data, error } = await createAdminClient()
      .from("trip_plan_items")
      .insert({
        trip_id: tripId, group_id: when.groupId, day: when.day, kind,
        starts_at: formatClock(when.start), ends_at: formatClock(when.end), title,
        place_name: place.name, place_id: place.placeId, town: place.town, lat: place.lat, lng: place.lng,
        location_precision: "place", sort: 0,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Could not add the block");
    // Mirror first: a day after a finish with no hotel starts from the trip's start.
    if (kind !== "stop") await mirrorTripEnds(tripId, when.groupId);
    await replanFor(tripId, when.groupId, [kind], [when.day]);
    await touchPlan(tripId);
    await revalidateTrip(tripId);
    return { id: data.id as string, title };
  });
}

// No place, so no drive changes: nothing to replan. Breakfast, lunch or dinner by when it starts.
export async function addMealAction(key: string, day: string, startMin: number): Promise<ActionResult<{ id: string }>> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const when = await resolveAt(tripId, { day, startMin }, null, LUNCH_BLOCK_MIN);
    const { data, error } = await createAdminClient()
      .from("trip_plan_items")
      .insert({
        trip_id: tripId, group_id: when.groupId, day: when.day, kind: "meal", title: mealName(when.start),
        starts_at: formatClock(when.start), ends_at: formatClock(when.end), sort: 0,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Could not add the meal");
    await touchPlan(tripId);
    await revalidateTrip(tripId);
    return { id: data.id as string };
  });
}

export async function updateBlockAction(itemId: string, patch: BlockPatch): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: row } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, group_id, day, kind, starts_at, ends_at, title, place_name, town, lat, lng")
      .eq("id", itemId)
      .single();
    if (!row) throw new Error("ITEM_NOT_FOUND");
    if (!isPlaceKind(row.kind)) throw new Error("BAD_BLOCK");
    const kind = row.kind;
    const oldDay: string = row.day;

    const day = patch.day ?? row.day;
    const { data: dates } = await admin.from("trips").select("start_date, end_date").eq("id", row.trip_id).single();
    if (!dates || day < dates.start_date || day > dates.end_date) throw new Error("DAY_OUT_OF_RANGE");

    const oldStart = timeToMin(row.starts_at) ?? 0;
    const oldEnd = timeToMin(row.ends_at) ?? oldStart + BLOCK_MINUTES[kind];
    const start = patch.startMin ?? oldStart;
    const end = patch.endMin ?? (patch.startMin != null ? Math.min(1439, start + (oldEnd - oldStart)) : oldEnd);
    if (end <= start) throw new Error("BAD_TIMES");

    const update: Record<string, unknown> = { day, starts_at: formatClock(start), ends_at: formatClock(end), updated_at: new Date().toISOString() };
    const typed = patch.title?.trim();
    let title: string = typed || row.title;
    if (patch.place) {
      // A title nobody typed follows the place: the long name it had before short names, or the short one.
      const oldName: string = row.place_name ?? "";
      const oldShort = typeof row.lat === "number" && typeof row.lng === "number" ? shortPlaceName({ name: oldName, lat: row.lat, lng: row.lng, town: row.town }) : oldName;
      const wasDefault = row.title === blockTitle(kind, oldName) || row.title === blockTitle(kind, oldShort);
      if (!typed && wasDefault) title = blockTitle(kind, shortPlaceName(patch.place));
      Object.assign(update, {
        place_name: patch.place.name, place_id: patch.place.placeId, town: patch.place.town,
        lat: patch.place.lat, lng: patch.place.lng, location_precision: "place",
      });
    }
    update.title = title;
    if (patch.notes !== undefined) update.notes = patch.notes?.trim() || null;

    const { error } = await admin.from("trip_plan_items").update(update).eq("id", itemId);
    if (error) throw new Error(error.message);
    if (kind !== "stop") await mirrorTripEnds(row.trip_id, row.group_id);
    await replanFor(row.trip_id, row.group_id, [kind], [oldDay, day]);
    await touchPlan(row.trip_id);
    await revalidateTrip(row.trip_id);
  });
}

export async function deleteItemAction(itemId: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: row } = await admin.from("trip_plan_items").select("id, trip_id, group_id, day, end_day, kind").eq("id", itemId).single();
    if (!row) throw new Error("ITEM_NOT_FOUND");
    if (row.kind === "drive") throw new Error("DRIVE_IS_CALCULATED");
    const { error } = await admin.from("trip_plan_items").delete().eq("id", itemId);
    if (error) throw new Error(error.message);
    // No mirroring: the trip's start and finish stay as they were. A row over several days frees each of them.
    await replanFor(row.trip_id, row.group_id, [row.kind], daysOf(row.day, row.end_day));
    await touchPlan(row.trip_id);
    await revalidateTrip(row.trip_id);
  });
}

// Find any hotel, town, address, airport or station by name, biased to where the day is.
export async function searchPlacesTextAction(
  key: string,
  query: string,
  opts: { lodging: boolean; day: string; afterItemId?: string; kind?: TransportKind },
): Promise<ActionResult<TextHit[]>> {
  return attempt(async () => {
    await requireStaff();
    const text = query.trim();
    if (text.length < 3) return [];
    const bias = await whereTheDayIs(key, opts.day, opts.afterItemId);
    if (opts.kind !== "airport") return withZones(await searchPlacesText(text, { lodging: opts.lodging, bias, kind: opts.kind }));
    // An airport: our list of airports with flights finds it by code or town; Google's adds what it misses.
    const ours = searchAirports(text, bias);
    let google: TextHit[] = [];
    try {
      google = await searchPlacesText(text, { lodging: false, bias, kind: "airport" });
    } catch (e) {
      if (!ours.length) throw e;
    }
    return withZones(mergeAirportHits(ours, google).slice(0, 8));
  });
}

/** The airports with flights nearest where the day is (or where the block before ends), for an empty From or To. */
export async function nearbyAirportsAction(key: string, opts: { day: string; afterItemId?: string }): Promise<ActionResult<TextHit[]>> {
  return attempt(async () => {
    await requireStaff();
    const bias = await whereTheDayIs(key, opts.day, opts.afterItemId);
    return bias ? withZones(nearbyAirports(bias)) : [];
  });
}

// Each hit's clock, so a sheet can say "Leaves (Zürich time)" before anything is saved.
const withZones = (hits: TextHit[]): TextHit[] => hits.map((h) => ({ ...h, zone: timeZoneAt(h) }));

/** Where to look near: after a block, where it ends; else where the day ends (where a flight lands), or starts. */
async function whereTheDayIs(key: string, day: string, afterItemId?: string): Promise<LatLng | null> {
  const { tripId } = await tripForKey(key);
  const trip = await loadTripView(tripId, { kind: "public" });
  const mainGroup = trip.groups[0]?.id;
  const items = mainGroup ? blocksOfGroup(trip.items, mainGroup) : [];
  const last = placedBlocks(itemsOnDay(items, day)).at(-1);
  const after = afterItemId ? items.find((i) => i.id === afterItemId) : undefined;
  return (after ? exitPlace(after) : null) ?? (last ? exitPlace(last) : null) ?? dayEnds(items, day, trip).morningFrom ?? null;
}
