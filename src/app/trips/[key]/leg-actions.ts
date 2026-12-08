"use server";

import { requireStaff } from "@/lib/auth/viewer";
import { replanFor } from "@/lib/planner/replan-scope";
import type { BlockAt, BlockPlace } from "@/lib/trips/blocks";
import { formatClock } from "@/lib/trips/format";
import { checkEvent, checkLeg, daysOf, type EventInput, type LegInput } from "@/lib/trips/legs";
import { timeZoneAt } from "@/lib/trips/time-zone";
import { isLegKind, type PlanItemKind } from "@/lib/trips/types";
import { shortPlaceName } from "@/lib/places/short-name";
import { ensureGroupId } from "@/lib/trips/groups";
import { createAdminClient } from "@/lib/supabase/admin";
import { addBlockAction } from "./block-actions";
import { attempt, revalidateTrip, touchPlan, tripForKey, type ActionResult } from "./action-helpers";

const placeColumns = (p: BlockPlace | null) => ({
  place_name: p?.name ?? null, place_id: p?.placeId ?? null, town: p?.town ?? null, lat: p?.lat ?? null, lng: p?.lng ?? null,
  location_precision: p ? "place" : null,
});

const toPlaceJson = (p: BlockPlace) => ({ label: p.name, lat: p.lat, lng: p.lng, town: p.town, placeId: p.placeId });

async function tripDates(tripId: string): Promise<{ startDate: string; endDate: string }> {
  const { data } = await createAdminClient().from("trips").select("start_date, end_date").eq("id", tripId).single();
  if (!data) throw new Error("TRIP_NOT_FOUND");
  return { startDate: data.start_date as string, endDate: data.end_date as string };
}

/** The checked row for a leg: what both add and update write. */
async function legRow(tripId: string, input: LegInput) {
  const message = checkLeg(input, { from: timeZoneAt(input.from), to: timeZoneAt(input.to) }, await tripDates(tripId));
  if (message) throw new Refused(message);
  const word = input.kind === "flight" ? "Flight" : "Train";
  return {
    kind: input.kind,
    day: input.leaves.day,
    starts_at: formatClock(input.leaves.min),
    end_day: input.lands.day === input.leaves.day ? null : input.lands.day,
    ends_at: formatClock(input.lands.min),
    title: `${word} ${shortPlaceName(input.from)} → ${shortPlaceName(input.to)}`,
    ...placeColumns(input.from),
    to_place: toPlaceJson(input.to),
    booking_ref: input.bookingRef?.trim() || null,
  };
}

async function eventRow(tripId: string, input: EventInput) {
  const message = checkEvent(input, await tripDates(tripId));
  if (message) throw new Refused(message);
  return {
    kind: "event",
    title: input.title.trim(),
    subtitle: input.organiser?.trim() || null,
    ...placeColumns(input.venue),
    day: input.firstDay,
    end_day: input.lastDay === input.firstDay ? null : input.lastDay,
    starts_at: formatClock(input.fromMin),
    ends_at: formatClock(input.toMin),
  };
}

// A failed check carries its own user-facing text, which attempt() would hide behind its generic one.
class Refused extends Error {}

async function checked<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  let refusal: string | null = null;
  const res = await attempt(async () => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Refused) refusal = e.message;
      throw e;
    }
  });
  return refusal ? { ok: false, error: refusal } : res;
}

async function insertRow(key: string, build: (tripId: string) => Promise<Record<string, unknown> & { day: string; end_day: string | null; kind: string }>) {
  await requireStaff();
  const { tripId } = await tripForKey(key);
  const row = await build(tripId);
  const groupId = await ensureGroupId(tripId);
  const { data, error } = await createAdminClient()
    .from("trip_plan_items")
    .insert({ trip_id: tripId, group_id: groupId, sort: 0, ...row })
    .select("id")
    .single();
  if (error || !data) throw new Error(error?.message ?? "Could not add it");
  await replanFor(tripId, groupId, [row.kind as PlanItemKind], daysOf(row.day, row.end_day));
  await touchPlan(tripId);
  await revalidateTrip(tripId);
  return { id: data.id as string };
}

async function updateRow(
  itemId: string,
  allowed: (kind: string) => boolean,
  build: (tripId: string) => Promise<Record<string, unknown> & { day: string; end_day: string | null; kind: string }>,
) {
  await requireStaff();
  const admin = createAdminClient();
  const { data: old } = await admin.from("trip_plan_items").select("id, trip_id, group_id, day, end_day, kind").eq("id", itemId).single();
  if (!old) throw new Error("ITEM_NOT_FOUND");
  if (!allowed(old.kind)) throw new Error("BAD_BLOCK");
  const row = await build(old.trip_id);
  const oldDays = daysOf(old.day, old.end_day);
  const { error } = await admin.from("trip_plan_items").update({ ...row, updated_at: new Date().toISOString() }).eq("id", itemId);
  if (error) throw new Error(error.message);
  const days = [...new Set([...oldDays, ...daysOf(row.day, row.end_day)])];
  await replanFor(old.trip_id, old.group_id, [old.kind, row.kind] as PlanItemKind[], days);
  await touchPlan(old.trip_id);
  await revalidateTrip(old.trip_id);
}

export async function addLegAction(key: string, input: LegInput): Promise<ActionResult<{ id: string }>> {
  return checked(async () => {
    if (!isLegKind(input.kind)) throw new Error("BAD_BLOCK");
    return insertRow(key, (tripId) => legRow(tripId, input));
  });
}

export async function updateLegAction(itemId: string, input: LegInput): Promise<ActionResult> {
  return checked(async () => {
    if (!isLegKind(input.kind)) throw new Error("BAD_BLOCK");
    await updateRow(itemId, isLegKind, (tripId) => legRow(tripId, input));
  });
}

export async function addEventAction(key: string, input: EventInput): Promise<ActionResult<{ id: string }>> {
  return checked(async () => insertRow(key, (tripId) => eventRow(tripId, input)));
}

export async function updateEventAction(itemId: string, input: EventInput): Promise<ActionResult> {
  return checked(async () => {
    await updateRow(itemId, (kind) => kind === "event", (tripId) => eventRow(tripId, input));
  });
}

/** Walk (or back to the default, drive) for the way into one block. */
export async function setArriveByAction(itemId: string, mode: "walk" | null): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: row } = await admin.from("trip_plan_items").select("id, trip_id, group_id, day, end_day, kind").eq("id", itemId).single();
    if (!row) throw new Error("ITEM_NOT_FOUND");
    const { error } = await admin.from("trip_plan_items").update({ arrive_by: mode, updated_at: new Date().toISOString() }).eq("id", itemId);
    if (error) throw new Error(error.message);
    // An event over several days is walked or driven to on each of them.
    await replanFor(row.trip_id, row.group_id, [row.kind], daysOf(row.day, row.end_day));
    await touchPlan(row.trip_id);
    await revalidateTrip(row.trip_id);
  });
}

/** "Add next destination", arriving by drive or on foot. */
export async function addStopByAction(key: string, place: BlockPlace, at: BlockAt, mode: "drive" | "walk"): Promise<ActionResult<{ id: string; title: string }>> {
  const added = await addBlockAction(key, "stop", place, at);
  if (!added.ok || !added.value || mode !== "walk") return added;
  const walked = await setArriveByAction(added.value.id, "walk");
  return walked.ok ? added : walked;
}
