"use server";

import { requireStaff } from "@/lib/auth/viewer";
import { replanFor } from "@/lib/planner/replan-scope";
import { createAdminClient } from "@/lib/supabase/admin";
import { attempt, revalidateTrip, touchPlan, tripForKey, type ActionResult } from "./action-helpers";

export type TripEdge = "start" | "end";

/** The day `n` days after `day` (before it when negative), as YYYY-MM-DD. */
function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * One day more or less at either end of the trip: `start` with +1 adds the day before
 * the first, `end` with +1 the day after the last; -1 takes that edge day off. What was
 * planned on a day taken off goes with it (notes on its visits stay, unlinked); a flight
 * or event running into the next day has to be moved in Edit first. A trip keeps one day.
 */
export async function changeTripDaysAction(key: string, edge: TripEdge, change: 1 | -1): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    if ((edge !== "start" && edge !== "end") || (change !== 1 && change !== -1)) throw new Error("BAD_DAY_CHANGE");
    const { tripId } = await tripForKey(key);
    const admin = createAdminClient();
    const { data: trip } = await admin.from("trips").select("start_date, end_date").eq("id", tripId).single();
    if (!trip) throw new Error("TRIP_NOT_FOUND");
    const start: string = trip.start_date;
    const end: string = trip.end_date;

    if (change === 1) {
      const patch = edge === "start" ? { start_date: shiftDay(start, -1) } : { end_date: shiftDay(end, 1) };
      const { error } = await admin.from("trips").update(patch).eq("id", tripId);
      if (error) throw new Error(error.message);
    } else {
      if (start >= end) throw new Error("TRIP_NEEDS_A_DAY");
      const gone = edge === "start" ? start : end;
      const { data: onDay, error: readError } = await admin
        .from("trip_plan_items")
        .select("id, group_id, day, end_day")
        .eq("trip_id", tripId)
        .eq("day", gone);
      if (readError) throw new Error(readError.message);
      // Multi-day rows that only end on the day taken off (a night flight landing on the last day).
      const { data: endingOnDay, error: endError } =
        edge === "end" ? await admin.from("trip_plan_items").select("id, group_id, day, end_day").eq("trip_id", tripId).eq("end_day", gone) : { data: [], error: null };
      if (endError) throw new Error(endError.message);
      const rows = [...(onDay ?? []), ...(endingOnDay ?? [])];
      if (rows.some((r) => (r.end_day && r.end_day > gone) || r.day < gone)) throw new Error("MULTI_DAY_ON_EDGE");

      const ids = [...new Set(rows.map((r) => r.id as string))];
      if (ids.length > 0) {
        const { error } = await admin.from("trip_plan_items").delete().in("id", ids);
        if (error) throw new Error(error.message);
      }
      const edgeNow = edge === "start" ? shiftDay(start, 1) : shiftDay(end, -1);
      const { error } = await admin.from("trips").update(edge === "start" ? { start_date: edgeNow } : { end_date: edgeNow }).eq("id", tripId);
      if (error) throw new Error(error.message);

      // The new first day's morning drive (and the day after) or the new last day join up again.
      const { data: groups } = await admin.from("trip_groups").select("id").eq("trip_id", tripId);
      for (const g of groups ?? []) await replanFor(tripId, g.id as string, [], [edgeNow]);
    }

    await touchPlan(tripId);
    await revalidateTrip(tripId);
  });
}
