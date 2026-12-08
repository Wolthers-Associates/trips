import { createAdminClient } from "@/lib/supabase/admin";
import { getLeg } from "@/lib/routing/legs";
import { legKey } from "@/lib/routing/point-key";
import { formatClock } from "@/lib/trips/format";
import { loadTripView } from "@/lib/trips/load";
import { itemsOnDay } from "@/lib/trips/segments";
import { dayEnds } from "./chain";
import { blocksOfGroup } from "./membership";
import { layoutDrives, neededLegs } from "./drives";

// After a block moves, rebuild that day's drives for its group. Where the
// first and last drive meet the day is decided by dayEnds (chain.ts).
export async function replanDay(tripId: string, groupId: string, day: string): Promise<void> {
  const trip = await loadTripView(tripId, { kind: "public" });
  const groupItems = blocksOfGroup(trip.items, groupId);
  // A flight, train or event running over several days has a piece on this one (spec 7.4).
  const dayItems = itemsOnDay(groupItems, day);
  const { morningFrom, eveningTo } = dayEnds(groupItems, day, trip);

  const pairs = neededLegs(dayItems, morningFrom, eveningTo);
  const legs = new Map(await Promise.all(pairs.map(async ([a, b]) => [legKey(a, b), await getLeg(a, b)] as const)));
  const drives = layoutDrives(dayItems, morningFrom, eveningTo, legs);

  const admin = createAdminClient();
  await admin.from("trip_plan_items").delete().eq("group_id", groupId).eq("day", day).eq("kind", "drive");
  if (drives.length) {
    await admin.from("trip_plan_items").insert(
      drives.map((d) => ({
        trip_id: tripId,
        group_id: groupId,
        day: d.day,
        kind: "drive",
        starts_at: formatClock(Math.max(0, d.startMin!)),
        ends_at: formatClock(Math.min(1439, d.endMin!)),
        title: d.title,
        distance_m: d.distanceM,
        duration_s: d.durationS,
        road_names: d.roadNames,
        polyline: d.polyline,
        is_estimate: d.isEstimate,
        sort: d.sort,
      })),
    );
  }
}
