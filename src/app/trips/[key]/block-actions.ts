"use server";

import { requireStaff } from "@/lib/auth/viewer";
import { replanFor } from "@/lib/planner/replan-scope";
import { BLOCK_MINUTES, LUNCH_BLOCK_MIN, blockTitle, type BlockAt, type BlockPlace } from "@/lib/trips/blocks";
import { formatClock } from "@/lib/trips/format";
import type { PlaceKind } from "@/lib/trips/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { attempt, mirrorTripEnds, resolveAt, revalidateTrip, touchPlan, tripForKey, type ActionResult } from "./action-helpers";

export async function addBlockAction(key: string, kind: PlaceKind, place: BlockPlace, at: BlockAt): Promise<ActionResult<{ id: string; title: string }>> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const when = await resolveAt(tripId, at, place, BLOCK_MINUTES[kind]);
    const title = blockTitle(kind, place.name);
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
    await replanFor(tripId, when.groupId, [kind], [when.day]);
    if (kind !== "stop") await mirrorTripEnds(tripId, when.groupId);
    await touchPlan(tripId);
    await revalidateTrip(tripId);
    return { id: data.id as string, title };
  });
}

// No place, so no drive changes: nothing to replan.
export async function addLunchAction(key: string, day: string, startMin: number): Promise<ActionResult<{ id: string }>> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const when = await resolveAt(tripId, { day, startMin }, null, LUNCH_BLOCK_MIN);
    const { data, error } = await createAdminClient()
      .from("trip_plan_items")
      .insert({
        trip_id: tripId, group_id: when.groupId, day: when.day, kind: "meal", title: "Lunch",
        starts_at: formatClock(when.start), ends_at: formatClock(when.end), sort: 0,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Could not add lunch");
    await touchPlan(tripId);
    await revalidateTrip(tripId);
    return { id: data.id as string };
  });
}
