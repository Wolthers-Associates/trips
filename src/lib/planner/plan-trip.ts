import { includesLunch, parseProgramme, type ProgrammePart } from "@/lib/trips/programme";
import { createAdminClient } from "@/lib/supabase/admin";
import { STREET_COLUMNS, streetLine } from "@/lib/companies/address";
import { companyDisplayName } from "@/lib/companies/display";
import type { CompanyHit } from "@/lib/companies/search";
import { locateCompany, type Located } from "@/lib/geo/locate";
import { computeDurationMatrix, type LatLng } from "@/lib/routing/google";
import { estimateLeg, getLeg } from "@/lib/routing/legs";
import { formatClock } from "@/lib/trips/format";
import { loadTripView } from "@/lib/trips/load";
import { itemsOnDay } from "@/lib/trips/segments";
import { isLegKind, isPlaceKind, type Place } from "@/lib/trips/types";
import { planFrame } from "./anchors";
import { blocksOfGroup } from "./membership";
import { orderStops } from "./order";
import { replanGroup } from "./replan-scope";
import { buildSchedule, type ScheduledItem, type Stop } from "./schedule";

export const DEFAULT_VISIT_MIN = 120;

export interface PlanTripResult {
  status: "planned" | "needs_confirm";
  unlocated: { companyId: string; name: string }[];
  unscheduled: { companyId: string; name: string }[];
  /** Days holding a flight, train or event: Plan route leaves them as they are. */
  skippedDays: string[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */

const clock = (min: number | null) => (min == null ? null : formatClock(Math.min(1439, Math.max(0, Math.round(min)))));

const toHit = (r: any): Omit<CompanyHit, "individual"> => ({
  id: r.id,
  name: r.name,
  fantasyName: r.fantasy_name ?? null,
  city: r.city || null,
  state: r.state ?? null,
  country: r.country ?? null,
  address: streetLine(r),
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
  // A drive's sort is the number of placed blocks (visit or meal with a place
  // and a start) before it that day: the convention at the top of drives.ts.
  const blocksByDay = new Map<string, number>();
  return items.map((item) => {
    const running = sortByDay.get(item.day) ?? 0;
    sortByDay.set(item.day, running + 1);
    const blocks = blocksByDay.get(item.day) ?? 0;
    if ((item.kind === "visit" || item.kind === "meal") && item.place && item.startMin != null) blocksByDay.set(item.day, blocks + 1);
    const sort = item.kind === "drive" ? blocks : running;
    const stop = item.stopId ? ctx.stops.get(item.stopId) : undefined;
    return {
      trip_id: ctx.tripId,
      group_id: ctx.groupId,
      day: item.day,
      kind: item.kind,
      starts_at: clock(item.startMin),
      ends_at: clock(item.endMin),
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

type Admin = ReturnType<typeof createAdminClient>;
type NewRow = { id: string; kind: string; company_id: string | null; day: string; starts_at: string | null };

// Notes hang off visit rows, and a new route replaces those rows. Before the old ones go, each note moves to the
// new visit of its company (the earliest, if it is visited twice), or to no visit at all: it keeps its company,
// trip and day either way. Nothing else on a note changes.
async function notesOn(admin: Admin, itemIds: string[]): Promise<{ id: string; company_id: string }[]> {
  const { data, error } = await admin.from("company_visit_notes").select("id, company_id").in("plan_item_id", itemIds);
  if (error) throw new Error(`Reading the visit notes failed: ${error.message}`);
  return data ?? [];
}

async function moveNotes(admin: Admin, notes: { id: string; company_id: string }[], inserted: NewRow[]) {
  // By day, then start ("HH:MM"); a visit with no start counts last on its day.
  const visits = inserted
    .filter((r) => r.kind === "visit" && r.company_id)
    .sort((a, b) => a.day.localeCompare(b.day) || (a.starts_at ?? "99").localeCompare(b.starts_at ?? "99"));
  const moves = new Map<string | null, string[]>();
  for (const n of notes) {
    const to = visits.find((v) => v.company_id === n.company_id)?.id ?? null;
    moves.set(to, [...(moves.get(to) ?? []), n.id]);
  }
  for (const [to, ids] of moves) {
    const { error } = await admin.from("company_visit_notes").update({ plan_item_id: to }).in("id", ids);
    if (error) throw new Error(`Moving the visit notes failed: ${error.message}`);
  }
}

export async function planTrip(args: {
  tripId: string;
  groupId: string;
  companyIds: string[];
  replace: boolean;
}): Promise<PlanTripResult> {
  const { tripId, groupId, companyIds, replace } = args;
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("trip_plan_items")
    .select("id, kind, day, company_id, status, status_note, place_id, host_contact_id, programme")
    .eq("group_id", groupId);
  const previous: any[] = existing ?? [];
  if (previous.length > 0 && !replace) return { status: "needs_confirm", unlocated: [], unscheduled: [], skippedDays: [] };

  // A new route must not undo work already done: supplier answers stay with
  // their company, and nights with a chosen hotel or farm house stay as they are.
  const keptNights = previous.filter((r) => r.kind === "overnight" && (r.place_id || r.company_id));
  const keptNightDays = new Set(keptNights.map((r) => r.day));
  const answers = new Map(
    previous
      .filter((r) => r.kind === "visit" && r.company_id && r.status && r.status !== "proposed")
      .map((r) => [r.company_id, { status: r.status, status_note: r.status_note ?? null }]),
  );
  // The host stays with the company too, whatever the status says.
  const hosts = new Map<string, string>(
    previous.filter((r) => r.kind === "visit" && r.company_id && r.host_contact_id).map((r) => [r.company_id, r.host_contact_id]),
  );
  // And its programme, which runs from wherever the visit now starts.
  const programmes = new Map<string, ProgrammePart[]>(
    previous
      .filter((r) => r.kind === "visit" && r.company_id && parseProgramme(r.programme).length)
      .map((r) => [r.company_id, parseProgramme(r.programme)]),
  );
  const { data: trip } = await admin
    .from("trips")
    .select("start_date, end_date, start_place, end_place")
    .eq("id", tripId)
    .single();
  const groupBlocks = blocksOfGroup((await loadTripView(tripId, { kind: "public" })).items, groupId);
  const hasAnchors = groupBlocks.some((i) => isPlaceKind(i.kind));
  const frame = trip
    ? planFrame(groupBlocks, { startDate: trip.start_date, endDate: trip.end_date, startPlace: trip.start_place ?? null, endPlace: trip.end_place ?? null })
    : null;
  if (!frame) throw new Error("TRIP_HAS_NO_START");
  // A day with a flight, train or event is left as it is.
  const skippedDays = frame.days.filter((d) => itemsOnDay(groupBlocks, d).some((i) => isLegKind(i.kind) || i.kind === "event"));
  const planDays = frame.days.filter((d) => !skippedDays.includes(d));
  // Hand-placed pickups, stops and drop-offs, flights, trains and events, and everything on a day left as it is
  // (its visits, meals, drives and night), are never replaced.
  const kept = (r: any) => skippedDays.includes(r.day) || keptNights.includes(r) || isPlaceKind(r.kind) || isLegKind(r.kind) || r.kind === "event";
  const oldIds: string[] = previous.filter((r) => !kept(r)).map((r) => r.id);
  // A company already visited on a day left as it is isn't planned a second time.
  const visitedOnSkippedDays = new Set(previous.filter((r) => r.kind === "visit" && r.company_id && skippedDays.includes(r.day)).map((r) => r.company_id));
  const endsTrip = planDays[planDays.length - 1] === frame.days[frame.days.length - 1];
  const start: Place = frame.origin;
  const end: Place = frame.destination;

  const { data: companyRows } = await admin
    .from("companies")
    .select(`id, name, fantasy_name, city, state, country, address, ${STREET_COLUMNS}, latitude, longitude`)
    .in("id", companyIds);
  const companies = (companyRows ?? []).map(toHit).filter((c) => !visitedOnSkippedDays.has(c.id));
  const located = await Promise.all(companies.map((c) => locateCompany(c)));

  const unlocated = companies.filter((_, i) => !located[i]).map((c) => ({ companyId: c.id, name: companyDisplayName(c.name, c.fantasyName) }));
  const stops = companies.flatMap((c, i) => {
    const at = located[i];
    if (!at) return [];
    return [{
      id: c.id, label: companyDisplayName(c.name, c.fantasyName), town: at.town, lat: at.lat, lng: at.lng, visitMin: DEFAULT_VISIT_MIN,
      companyId: c.id, precision: at.precision, lunchIncluded: includesLunch(programmes.get(c.id)),
    }];
  });

  if (planDays.length === 0) {
    return { status: "planned", unlocated, unscheduled: stops.map((s) => ({ companyId: s.id, name: s.label })), skippedDays };
  }

  const matrix = await durations([start, ...stops, end]);
  const order = orderStops(matrix);
  const ordered = order.map((i) => stops[i]);
  const endIndex = stops.length + 1;
  const toEndMin = order.map((i) => (Number.isFinite(matrix[i + 1][endIndex]) ? matrix[i + 1][endIndex] / 60 : undefined));
  const points: LatLng[] = [start, ...ordered, end];
  const legs = await Promise.all(points.slice(1).map((to, i) => getLeg(points[i], to)));

  const schedule = buildSchedule({
    days: planDays,
    start,
    end,
    stops: ordered,
    legs,
    // The anchors belong to the trip's first and last day: when those are skipped they don't move to a free day.
    firstDayStartMin: planDays[0] === frame.days[0] ? frame.firstDayStartMin : undefined,
    lastDayHomeByMin: endsTrip ? frame.arriveByMin : undefined,
    endsTrip,
    toEndMin: toEndMin.some((m) => m === undefined) ? undefined : (toEndMin as number[]),
  });

  // The drive home may start from an earlier stop than planned (late stops
  // didn't fit): replace its estimate with the real route.
  for (const item of schedule.items) {
    if (item.kind !== "drive" || !item.fromStopId || item.startMin == null) continue;
    const from = stops.find((s) => s.id === item.fromStopId);
    if (!from) continue;
    item.leg = await getLeg(from, end);
    item.endMin = item.startMin + item.leg.durationS / 60;
  }

  // New rows go in before the old ones come out, so a failed save never leaves the trip empty.
  const items = schedule.items.filter((i) => !(i.kind === "overnight" && keptNightDays.has(i.day)));
  const rows = toRows(items, { tripId, groupId, stops: new Map(stops.map((s) => [s.id, s])) }).map((row) => {
    const answer = row.kind === "visit" && row.company_id ? answers.get(row.company_id) : undefined;
    const host = row.kind === "visit" && row.company_id ? hosts.get(row.company_id) : undefined;
    const programme = row.kind === "visit" && row.company_id ? programmes.get(row.company_id) : undefined;
    return { ...row, ...answer, ...(host ? { host_contact_id: host } : {}), ...(programme ? { programme } : {}) };
  });
  // Read before anything is written, so a failed read leaves the old plan as it was. A failed move leaves both
  // plans in place; planning again moves every note and clears the old rows.
  const notes = replace && oldIds.length ? await notesOn(admin, oldIds) : [];
  let inserted: NewRow[] = [];
  if (rows.length) {
    const { data, error } = await admin.from("trip_plan_items").insert(rows).select("id, kind, company_id, day, starts_at");
    if (error) throw new Error(`Saving the plan failed: ${error.message}`);
    inserted = data ?? [];
  }
  if (notes.length) await moveNotes(admin, notes, inserted);
  if (replace && oldIds.length) {
    const { error } = await admin.from("trip_plan_items").delete().in("id", oldIds);
    if (error) throw new Error(`Removing the old plan failed: ${error.message}`);
  }
  // Drives join through the kept blocks, the days left as they are (to and from the airport) and the kept
  // hotels (each day's last drive goes to its night's hotel), and any clash shows as a warning.
  if (hasAnchors || skippedDays.length > 0 || keptNights.length > 0) await replanGroup(tripId, groupId);
  await admin.from("trips").update({ plan_updated_at: new Date().toISOString() }).eq("id", tripId);

  return {
    status: "planned",
    unlocated,
    unscheduled: schedule.unscheduled.map((s) => ({ companyId: s.id, name: s.label })),
    skippedDays,
  };
}
