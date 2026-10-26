import { createAdminClient } from "@/lib/supabase/admin";
import type { CompanyHit } from "@/lib/companies/search";
import { locateCompany, type Located } from "@/lib/geo/locate";
import { computeDurationMatrix, type LatLng } from "@/lib/routing/google";
import { estimateLeg, getLeg } from "@/lib/routing/legs";
import { formatClock, tripDays } from "@/lib/trips/format";
import type { Place } from "@/lib/trips/types";
import { orderStops } from "./order";
import { buildSchedule, type ScheduledItem, type Stop } from "./schedule";

export const DEFAULT_VISIT_MIN = 120;

export interface PlanTripResult {
  status: "planned" | "needs_confirm";
  unlocated: { companyId: string; name: string }[];
  unscheduled: { companyId: string; name: string }[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */

const toHit = (r: any): CompanyHit => ({
  id: r.id,
  name: r.name,
  fantasyName: r.fantasy_name ?? null,
  city: r.city || null,
  state: r.state ?? null,
  country: r.country ?? null,
  address: r.address ?? null,
  lat: r.latitude != null ? Number(r.latitude) : null,
  lng: r.longitude != null ? Number(r.longitude) : null,
});

async function durations(points: LatLng[]): Promise<number[][]> {
  try {
    return await computeDurationMatrix(points);
  } catch (error) {
    console.error("Duration matrix failed, ordering by estimates", error);
    return points.map((a) => points.map((b) => (a === b ? 0 : estimateLeg(a, b).durationS)));
  }
}

// The rows the schedule becomes. Drives carry their leg; visits their company,
// location precision and a "proposed" status until the supplier confirms.
function toRows(items: ScheduledItem[], ctx: { tripId: string; groupId: string; stops: Map<string, Stop & { precision: Located["precision"] }> }) {
  const sortByDay = new Map<string, number>();
  return items.map((item) => {
    const sort = sortByDay.get(item.day) ?? 0;
    sortByDay.set(item.day, sort + 1);
    const stop = item.stopId ? ctx.stops.get(item.stopId) : undefined;
    return {
      trip_id: ctx.tripId,
      group_id: ctx.groupId,
      day: item.day,
      kind: item.kind,
      starts_at: item.startMin == null ? null : formatClock(item.startMin),
      ends_at: item.endMin == null ? null : formatClock(item.endMin),
      title: item.title,
      company_id: stop?.companyId ?? null,
      town: item.place?.town ?? null,
      lat: item.place?.lat ?? null,
      lng: item.place?.lng ?? null,
      location_precision: stop ? stop.precision : null,
      status: item.kind === "visit" ? "proposed" : null,
      distance_m: item.leg?.distanceM ?? null,
      duration_s: item.leg?.durationS ?? null,
      road_names: item.leg?.roadNames ?? [],
      polyline: item.leg?.polyline || null,
      is_estimate: item.leg?.isEstimate ?? false,
      sort,
    };
  });
}

export async function planTrip(args: {
  tripId: string;
  groupId: string;
  companyIds: string[];
  replace: boolean;
}): Promise<PlanTripResult> {
  const { tripId, groupId, companyIds, replace } = args;
  const admin = createAdminClient();

  const { data: existing } = await admin.from("trip_plan_items").select("id").eq("group_id", groupId).limit(1);
  if ((existing ?? []).length > 0 && !replace) return { status: "needs_confirm", unlocated: [], unscheduled: [] };

  const { data: trip } = await admin
    .from("trips")
    .select("start_date, end_date, start_place, end_place")
    .eq("id", tripId)
    .single();
  if (!trip?.start_place) throw new Error("TRIP_HAS_NO_START");
  const start: Place = trip.start_place;
  const end: Place = trip.end_place ?? trip.start_place;

  const { data: companyRows } = await admin
    .from("companies")
    .select("id, name, fantasy_name, city, state, country, address, latitude, longitude")
    .in("id", companyIds);
  const companies = (companyRows ?? []).map(toHit);
  const located = await Promise.all(companies.map((c) => locateCompany(c)));

  const unlocated = companies.filter((_, i) => !located[i]).map((c) => ({ companyId: c.id, name: c.name }));
  const stops = companies.flatMap((c, i) => {
    const at = located[i];
    if (!at) return [];
    return [{ id: c.id, label: c.name, town: at.town, lat: at.lat, lng: at.lng, visitMin: DEFAULT_VISIT_MIN, companyId: c.id, precision: at.precision }];
  });

  const matrix = await durations([start, ...stops, end]);
  const ordered = orderStops(matrix).map((i) => stops[i]);
  const points: LatLng[] = [start, ...ordered, end];
  const legs = await Promise.all(points.slice(1).map((to, i) => getLeg(points[i], to)));

  const schedule = buildSchedule({ days: tripDays(trip.start_date, trip.end_date), start, end, stops: ordered, legs });

  if (replace) await admin.from("trip_plan_items").delete().eq("group_id", groupId);
  const rows = toRows(schedule.items, { tripId, groupId, stops: new Map(stops.map((s) => [s.id, s])) });
  if (rows.length) {
    const { error } = await admin.from("trip_plan_items").insert(rows);
    if (error) throw new Error(`Saving the plan failed: ${error.message}`);
  }
  await admin.from("trips").update({ plan_updated_at: new Date().toISOString() }).eq("id", tripId);

  return {
    status: "planned",
    unlocated,
    unscheduled: schedule.unscheduled.map((s) => ({ companyId: s.id, name: s.label })),
  };
}
