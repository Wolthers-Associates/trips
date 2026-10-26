import { createAdminClient } from "@/lib/supabase/admin";
import { getLeg } from "@/lib/routing/legs";
import { legKey } from "@/lib/routing/point-key";
import { formatClock } from "@/lib/trips/format";
import { loadTripView } from "@/lib/trips/load";
import type { Place, PlanItem } from "@/lib/trips/types";
import { layoutDrives, neededLegs } from "./drives";

// After a visit moves, rebuild that day's drives for its group. The morning
// starts from the previous night's hotel (or last stop), or the trip's start
// on day one; the last day ends with the drive to the trip's end.
export async function replanDay(tripId: string, groupId: string, day: string): Promise<void> {
  const trip = await loadTripView(tripId, { kind: "public" });
  const groupItems = trip.items.filter((i) => i.groupId === groupId);
  const dayItems = groupItems.filter((i) => i.day === day);

  const earlier = groupItems.filter((i) => i.day < day && i.place);
  const lastBefore = (items: PlanItem[]) => {
    const prevDay = items.map((i) => i.day).sort().pop();
    const sameDay = items.filter((i) => i.day === prevDay);
    return sameDay.find((i) => i.kind === "overnight")?.place ??
      sameDay.filter((i) => i.startMin != null).sort((a, b) => b.startMin! - a.startMin!)[0]?.place ??
      null;
  };
  const morningFrom: Place | null = day === trip.startDate ? trip.startPlace : lastBefore(earlier);
  // The drive home belongs to the last day with stops, which may come before the trip's last date.
  const stopsLater = groupItems.some((i) => i.day > day && i.kind !== "drive" && i.kind !== "overnight");
  const eveningTo: Place | null = day === trip.endDate || !stopsLater ? (trip.endPlace ?? trip.startPlace) : null;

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
