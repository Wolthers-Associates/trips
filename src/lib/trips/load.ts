import { farmNightTitle } from "./farm-night";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/auth/viewer";
import { clientAccess } from "@/lib/auth/client-access";
import { companyDisplayName } from "@/lib/companies/display";
import { isWolthersCompany } from "@/lib/companies/roles";
import { timeZoneAt } from "./time-zone";
import { parseProgramme } from "./programme";
import type { Place, PlanItem, TripPerson, TripView } from "./types";

// Explicit column lists: a new commercial column never reaches the page by default.
// From `companies` only the two name columns are embedded.
const TRIP_COLUMNS =
  "id, access_code, title, description, trip_type, start_date, end_date, stage, start_place, end_place, plan_updated_at, last_sent_at";
const ITEM_COLUMNS =
  "id, group_id, day, kind, starts_at, ends_at, title, subtitle, company_id, place_name, place_id, town, lat, lng, location_precision, status, status_note, notes, distance_m, duration_s, road_names, polyline, is_estimate, sort, host_contact_id, to_place, end_day, booking_ref, arrive_by, programme, companies(name, fantasy_name), contacts(name, role)";

/* eslint-disable @typescript-eslint/no-explicit-any */

export function timeToMin(value: string | null): number | null {
  if (!value) return null;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

export function toPlace(json: any): Place | null {
  if (!json || typeof json.lat !== "number" || typeof json.lng !== "number") return null;
  return { label: json.label ?? "", lat: json.lat, lng: json.lng, town: json.town ?? null, placeId: json.placeId ?? null };
}

function toItem(row: any, isStaff: boolean, seesBookings: boolean): PlanItem {
  const hasPoint = typeof row.lat === "number" && typeof row.lng === "number";
  const place: Place | null = hasPoint
    ? { label: row.place_name ?? row.town ?? row.title, lat: row.lat, lng: row.lng, town: row.town ?? null, placeId: row.place_id ?? null }
    : null;
  const toPlaceValue = toPlace(row.to_place);
  // Our own office: we don't wait on ourselves, so it's confirmed however it was saved.
  const ours = !!row.companies && (isWolthersCompany({ name: row.companies.name }) || isWolthersCompany({ name: row.companies.fantasy_name }));
  return {
    id: row.id,
    groupId: row.group_id,
    day: row.day,
    kind: row.kind,
    startMin: timeToMin(row.starts_at),
    endMin: timeToMin(row.ends_at),
    // A night at a farm carries the farm's company: its title stays a night's, in the company's current name.
    title: row.companies
      ? row.kind === "overnight"
        ? farmNightTitle(companyDisplayName(row.companies.name, row.companies.fantasy_name))
        : companyDisplayName(row.companies.name, row.companies.fantasy_name) || row.title
      : row.title,
    subtitle: row.subtitle ?? null,
    companyId: row.company_id ?? null,
    place,
    locationPrecision: row.location_precision ?? null,
    status: ours && row.kind === "visit" ? "confirmed" : (row.status ?? null),
    ours,
    statusNote: isStaff ? (row.status_note ?? null) : null,
    notes: isStaff ? (row.notes ?? null) : null,
    distanceM: row.distance_m ?? null,
    durationS: row.duration_s ?? null,
    roadNames: row.road_names ?? [],
    polyline: row.polyline ?? null,
    isEstimate: !!row.is_estimate,
    sort: row.sort ?? 0,
    hostContactId: isStaff ? (row.host_contact_id ?? null) : null,
    hostName: row.contacts?.name ?? null,
    hostRole: isStaff ? (row.contacts?.role ?? null) : null,
    toPlace: toPlaceValue,
    endDay: row.end_day ?? null,
    // Staff and clients on this trip see the booking code; anyone else with the link does not.
    bookingRef: seesBookings ? (row.booking_ref ?? null) : null,
    arriveBy: row.arrive_by === "walk" ? "walk" : null,
    programme: parseProgramme(row.programme),
    // Zones are worked out here: tz-lookup stays out of the browser.
    zone: place ? timeZoneAt(place) : null,
    toZone: toPlaceValue ? timeZoneAt(toPlaceValue) : null,
  };
}

/** `strict` throws when the schedule can't be read, where the page would show the trip as empty. */
export async function loadTripView(tripId: string, viewer: Viewer, { strict = false } = {}): Promise<TripView> {
  const admin = createAdminClient();
  const isStaff = viewer.kind === "staff";
  const seesBookings =
    isStaff || (viewer.kind === "client" && ((await clientAccess(viewer.email))?.tripIds.includes(tripId) ?? false));

  const [tripRes, clientsRes, peopleRes, groupsRes, itemsRes] = await Promise.all([
    admin.from("trips").select(TRIP_COLUMNS).eq("id", tripId).single(),
    admin.from("trip_clients").select("company_id, companies(name, fantasy_name)").eq("trip_id", tripId),
    admin
      .from("trip_people")
      .select("id, role, sort, contact_id, user_profile_id, guest_name, guest_email, user_profiles(full_name, email), contacts(name, email), companies(name, fantasy_name)")
      .eq("trip_id", tripId)
      .order("sort"),
    admin.from("trip_groups").select("id, name, sort").eq("trip_id", tripId).order("sort"),
    admin
      .from("trip_plan_items")
      .select(ITEM_COLUMNS)
      .eq("trip_id", tripId)
      .order("day")
      .order("starts_at", { nullsFirst: false })
      .order("sort"),
  ]);
  if (tripRes.error || !tripRes.data) throw new Error(`TRIP_NOT_FOUND ${tripId}`);
  if (strict && itemsRes.error) throw new Error(`TRIP_ITEMS_NOT_LOADED ${tripId}`);
  const t: any = tripRes.data;
  const people: any[] = peopleRes.data ?? [];

  const personName = (p: any) => p.user_profiles?.full_name ?? p.contacts?.name ?? p.guest_name ?? "Guest";
  const personEmail = (p: any) => (isStaff ? (p.user_profiles?.email ?? p.contacts?.email ?? p.guest_email ?? null) : null);
  const tripPerson = (p: any): TripPerson => ({
    id: p.id,
    name: personName(p),
    email: personEmail(p),
    companyName: p.companies ? companyDisplayName(p.companies.name, p.companies.fantasy_name) : null,
    contactId: p.contact_id ?? null,
    fromSys: !!(p.contact_id || p.user_profile_id),
  });

  return {
    id: t.id,
    key: t.access_code,
    title: t.title,
    description: t.description ?? null,
    tripType: t.trip_type,
    startDate: t.start_date,
    endDate: t.end_date,
    stage: t.stage ?? "draft",
    changedSinceSent: !!t.last_sent_at && !!t.plan_updated_at && Date.parse(t.plan_updated_at) > Date.parse(t.last_sent_at),
    startPlace: toPlace(t.start_place),
    endPlace: toPlace(t.end_place),
    clients: (clientsRes.data ?? []).map((c: any) => ({ id: c.company_id, name: c.companies ? companyDisplayName(c.companies.name, c.companies.fantasy_name) : "" })),
    staff: people
      .filter((p) => p.role === "staff")
      .map((p) => ({ id: p.id, name: personName(p), email: personEmail(p) })),
    travellers: people.filter((p) => p.role === "traveller").map(tripPerson),
    copied: people.filter((p) => p.role === "copied").map(tripPerson),
    groups: (groupsRes.data ?? []).map((g: any) => ({ id: g.id, name: g.name })),
    items: (itemsRes.data ?? []).map((row: any) => toItem(row, isStaff, seesBookings)),
  };
}
