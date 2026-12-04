"use server";

import { revalidatePath } from "next/cache";
import { getViewer, requireStaff } from "@/lib/auth/viewer";
import { addComment, type CommentInput } from "@/lib/trips/comments";
import { renderOverviewEmail } from "@/lib/email/overview";
import { overviewUrls, sendOverview } from "@/lib/email/send";
import { loadTripView, timeToMin } from "@/lib/trips/load";
import { companyDisplayName } from "@/lib/companies/display";
import { locateCompany } from "@/lib/geo/locate";
import { DEFAULT_VISIT_MIN } from "@/lib/planner/plan-trip";
import { replanDay } from "@/lib/planner/replan";
import { daysAround } from "@/lib/planner/days-around";
import { rankPlaces, type PlaceHit, type RankedPlace } from "@/lib/places/rank";
import { searchPlaces } from "@/lib/places/search";
import type { LatLng } from "@/lib/routing/google";
import { formatClock } from "@/lib/trips/format";
import type { TripStage, VisitStatus } from "@/lib/trips/types";
import { TRIP_KEY_PATTERN } from "@/app/trips/new/validate";
import { planTrip, type PlanTripResult } from "@/lib/planner/plan-trip";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureGroupId } from "@/lib/trips/groups";
import { resolveTripKey } from "@/lib/trips/keys";

async function tripForKey(key: string) {
  const resolved = await resolveTripKey(key);
  if (!resolved) throw new Error("TRIP_NOT_FOUND");
  return resolved;
}


export type ActionResult<T = void> = { ok: true; value?: T } | { ok: false; error: string };

// Messages for the failures a person can act on; anything else is logged.
const MESSAGES: Record<string, string> = {
  STAFF_ONLY: "Only signed-in Wolthers staff can change the plan.",
  TRIP_NOT_FOUND: "This trip no longer exists.",
  ITEM_NOT_FOUND: "That item is no longer in the plan. Reload the page.",
  DAY_OUT_OF_RANGE: "That day is outside the trip.",
  KEY_TAKEN: "Another trip already uses that key.",
  BAD_KEY: "Use 2–20 letters, numbers, dashes or underscores.",
  BAD_STATUS: "Unknown visit status.",
  BAD_STAGE: "Unknown trip stage.",
  CONTACT_NOT_FOUND: "That contact is no longer in sys for this company.",
  COMPANY_NOT_FOUND: "That company is no longer in sys.",
  LOCATION_HAS_NO_COORDINATES: "That site has no map position in sys yet.",
  TRIP_HAS_NO_START: "Set where the trip starts before planning the route.",
};

async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const value = await fn();
    return value === undefined ? { ok: true } : { ok: true, value };
  } catch (error) {
    const code = (error as Error).message;
    if (!MESSAGES[code]) console.error("Trip action failed", error);
    return { ok: false, error: MESSAGES[code] ?? "Something went wrong. Try again, or reload the page." };
  }
}

export async function planTripAction(key: string, companyIds: string[], replace: boolean): Promise<ActionResult<PlanTripResult>> {
  return attempt(async () => {
    await requireStaff();
    const { tripId, canonicalKey } = await tripForKey(key);
    const result = await planTrip({ tripId, groupId: await ensureGroupId(tripId), companyIds, replace });
    revalidatePath(`/trips/${canonicalKey}`, "layout");
    return result;
  });
}

export async function addCommentAction(key: string, input: CommentInput): Promise<{ ok: boolean; error?: string }> {
  const { tripId, canonicalKey } = await tripForKey(key);
  try {
    await addComment(tripId, input, await getViewer());
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
  revalidatePath(`/trips/${canonicalKey}`);
  return { ok: true };
}

// The email is built from the public view so internal notes can't leak.
export async function previewOverviewAction(key: string, intro: string): Promise<string> {
  await requireStaff();
  const { tripId } = await tripForKey(key);
  const trip = await loadTripView(tripId, { kind: "public" });
  return renderOverviewEmail(trip, { intro, ...overviewUrls(trip) }).html;
}

export async function sendOverviewAction(key: string, args: { to: string[]; intro: string }): Promise<{ ok: boolean; error?: string }> {
  const staff = await requireStaff();
  const to = args.to.map((t) => t.trim()).filter((t) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t));
  if (to.length === 0) return { ok: false, error: "Add at least one valid email address." };
  const { tripId, canonicalKey } = await tripForKey(key);
  try {
    await sendOverview({ trip: await loadTripView(tripId, { kind: "public" }), to, intro: args.intro, sender: staff });
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
  revalidatePath(`/trips/${canonicalKey}`, "layout");
  return { ok: true };
}

const snap15 = (min: number) => Math.min(23 * 60 + 45, Math.max(0, Math.round(min / 15) * 15));

async function replanWithNext(tripId: string, groupId: string, day: string) {
  const { data } = await createAdminClient().from("trips").select("end_date").eq("id", tripId).single();
  await Promise.all(daysAround([day], data?.end_date ?? day).map((d) => replanDay(tripId, groupId, d)));
}

async function touchPlan(tripId: string) {
  await createAdminClient().from("trips").update({ plan_updated_at: new Date().toISOString() }).eq("id", tripId);
}

async function revalidateTrip(tripId: string) {
  const { data } = await createAdminClient().from("trips").select("access_code").eq("id", tripId).maybeSingle();
  if (data) revalidatePath(`/trips/${data.access_code}`, "layout");
}

export async function moveItemAction(itemId: string, day: string, startMin: number): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, group_id, day, starts_at, ends_at")
      .eq("id", itemId)
      .single();
    if (!item) throw new Error("ITEM_NOT_FOUND");
    const { data: trip } = await admin.from("trips").select("start_date, end_date").eq("id", item.trip_id).single();
    if (!trip || day < trip.start_date || day > trip.end_date) throw new Error("DAY_OUT_OF_RANGE");

    const oldDay: string = item.day;
    const oldStart = timeToMin(item.starts_at);
    const oldEnd = timeToMin(item.ends_at);
    const length = oldStart != null && oldEnd != null ? oldEnd - oldStart : DEFAULT_VISIT_MIN;
    const start = snap15(startMin);
    await admin
      .from("trip_plan_items")
      .update({ day, starts_at: formatClock(start), ends_at: formatClock(Math.min(1439, start + length)), updated_at: new Date().toISOString() })
      .eq("id", itemId);

    await Promise.all(daysAround([oldDay, day], trip.end_date).map((d) => replanDay(item.trip_id, item.group_id, d)));
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

export async function addVisitAction(key: string, companyId: string, day: string, startMin: number): Promise<ActionResult> {
  const missing = await attempt(async () => addVisit(key, companyId, day, startMin));
  if (!missing.ok) return missing;
  return missing.value ? { ok: false, error: missing.value } : { ok: true };
}

// Returns a message when the company can't be placed, otherwise nothing.
async function addVisit(key: string, companyId: string, day: string, startMin: number): Promise<string | undefined> {
  await requireStaff();
  const { tripId } = await tripForKey(key);
  const admin = createAdminClient();
  const { data: c } = await admin
    .from("companies")
    .select("id, name, fantasy_name, city, state, country, address, latitude, longitude")
    .eq("id", companyId)
    .single();
  if (!c) throw new Error("COMPANY_NOT_FOUND");
  const located = await locateCompany({
    id: c.id, name: c.name, fantasyName: c.fantasy_name, city: c.city || null, state: c.state, country: c.country,
    address: c.address, lat: c.latitude != null ? Number(c.latitude) : null, lng: c.longitude != null ? Number(c.longitude) : null,
  });
  const displayName = companyDisplayName(c.name, c.fantasy_name);
  if (!located) return `${displayName} has no address or city in sys yet.`;

  const { data: dates } = await admin.from("trips").select("start_date, end_date").eq("id", tripId).single();
  if (!dates || day < dates.start_date || day > dates.end_date) throw new Error("DAY_OUT_OF_RANGE");
  const groupId = await ensureGroupId(tripId);
  const start = snap15(startMin);
  await admin.from("trip_plan_items").insert({
    trip_id: tripId, group_id: groupId, day, kind: "visit",
    starts_at: formatClock(start), ends_at: formatClock(Math.min(1439, start + DEFAULT_VISIT_MIN)),
    title: displayName, company_id: c.id, town: located.town, lat: located.lat, lng: located.lng,
    location_precision: located.precision, status: "proposed",
  });
  await Promise.all(daysAround([day], dates.end_date).map((d) => replanDay(tripId, groupId, d)));
  await touchPlan(tripId);
  await revalidateTrip(tripId);
  return undefined;
}

export async function setVisitStatusAction(itemId: string, status: VisitStatus, note: string | null): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    if (!["proposed", "confirmed", "declined"].includes(status)) throw new Error("BAD_STATUS");
    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id").eq("id", itemId).single();
    if (!item) throw new Error("ITEM_NOT_FOUND");
    await admin
      .from("trip_plan_items")
      .update({ status, status_note: note?.trim() || null, updated_at: new Date().toISOString() })
      .eq("id", itemId);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

export async function setVisitHostAction(itemId: string, contactId: string | null): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id, company_id").eq("id", itemId).single();
    if (!item) throw new Error("ITEM_NOT_FOUND");
    if (contactId) {
      const { data: contact } = await admin.from("contacts").select("id").eq("id", contactId).eq("company_id", item.company_id ?? "").maybeSingle();
      if (!contact || !item.company_id) throw new Error("CONTACT_NOT_FOUND");
    }
    await admin.from("trip_plan_items").update({ host_contact_id: contactId, updated_at: new Date().toISOString() }).eq("id", itemId);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

export async function setStageAction(key: string, stage: TripStage): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    if (!["draft", "sent", "approved", "confirmed"].includes(stage)) throw new Error("BAD_STAGE");
    const { tripId, canonicalKey } = await tripForKey(key);
    await createAdminClient().from("trips").update({ stage }).eq("id", tripId);
    revalidatePath(`/trips/${canonicalKey}`, "layout");
  });
}

// Old keys stay valid as aliases, so links already sent keep working.
export async function renameTripKeyAction(key: string, newKey: string): Promise<ActionResult<string>> {
  return attempt(async () => {
    await requireStaff();
    const next = newKey.trim().toUpperCase();
    if (!TRIP_KEY_PATTERN.test(next)) throw new Error("BAD_KEY");
    const { tripId, canonicalKey } = await tripForKey(key);
    if (next === canonicalKey) return next;
    const existing = await resolveTripKey(next);
    if (existing && existing.tripId !== tripId) throw new Error("KEY_TAKEN");

    const admin = createAdminClient();
    await admin.from("trip_key_aliases").upsert({ key: canonicalKey, trip_id: tripId });
    await admin.from("trip_key_aliases").delete().eq("key", next);
    await admin.from("trips").update({ access_code: next }).eq("id", tripId);
    revalidatePath(`/trips/${next}`, "layout");
    return next;
  });
}

export async function setVisitLocationAction(itemId: string, locationId: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id, group_id, day, company_id").eq("id", itemId).single();
    if (!item?.company_id) throw new Error("ITEM_NOT_FOUND");
    const { data: c } = await admin.from("companies").select("id, name, city").eq("id", item.company_id).single();
    if (!c) throw new Error("COMPANY_NOT_FOUND");
    const located = await locateCompany(
      { id: c.id, name: c.name, fantasyName: null, city: c.city, state: null, country: null, address: null, lat: null, lng: null },
      { locationId },
    );
    if (!located) throw new Error("LOCATION_HAS_NO_COORDINATES");
    await admin
      .from("trip_plan_items")
      .update({ company_location_id: locationId, lat: located.lat, lng: located.lng, town: located.town, location_precision: "address" })
      .eq("id", itemId);
    await replanWithNext(item.trip_id, item.group_id, item.day);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

export type PlaceTarget = { kind: "hotel"; day: string; groupId: string } | { kind: "lunch"; day: string; itemId: string };

// Hotels near where the day ends; lunch near the stop before the meal.
export async function suggestPlacesAction(key: string, target: PlaceTarget): Promise<ActionResult<RankedPlace[]>> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const trip = await loadTripView(tripId, { kind: "public" });
    const day = trip.items
      .filter((i) => i.day === target.day && i.place && i.kind !== "drive" && i.kind !== "overnight")
      .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0));
    let near: LatLng | null | undefined;
    if (target.kind === "hotel") {
      near = day.filter((i) => target.groupId === i.groupId).pop()?.place;
    } else {
      const meal = trip.items.find((i) => i.id === target.itemId);
      near = meal?.place ?? day.filter((i) => (i.startMin ?? 0) <= (meal?.startMin ?? 0) && i.id !== meal?.id).pop()?.place;
    }
    if (!near) return [];

    const { data: used } = await createAdminClient()
      .from("trip_plan_items")
      .select("place_id")
      .eq("kind", target.kind === "hotel" ? "overnight" : "meal");
    const counts: Record<string, number> = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const row of (used ?? []) as any[]) if (row.place_id) counts[row.place_id] = (counts[row.place_id] ?? 0) + 1;
    return rankPlaces(await searchPlaces(target.kind, near), counts, near);
  });
}

export async function setOvernightAction(key: string, groupId: string, day: string, hit: PlaceHit): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const admin = createAdminClient();
    const trip = await loadTripView(tripId, { kind: "public" });
    const town = trip.items.filter((i) => i.day === day && i.groupId === groupId && i.place?.town).pop()?.place?.town ?? null;
    await admin.from("trip_plan_items").delete().eq("group_id", groupId).eq("day", day).eq("kind", "overnight");
    await admin.from("trip_plan_items").insert({
      trip_id: tripId, group_id: groupId, day, kind: "overnight", title: `Overnight · ${hit.name}`,
      place_id: hit.placeId, place_name: hit.name, town, lat: hit.lat, lng: hit.lng, location_precision: "place", sort: 99,
    });
    await replanWithNext(tripId, groupId, day);
    await touchPlan(tripId);
    await revalidateTrip(tripId);
  });
}

export async function setMealPlaceAction(itemId: string, hit: PlaceHit): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id, group_id, day, kind").eq("id", itemId).single();
    if (!item || item.kind !== "meal") throw new Error("ITEM_NOT_FOUND");
    await admin
      .from("trip_plan_items")
      .update({ title: `Lunch · ${hit.name}`, place_id: hit.placeId, place_name: hit.name, lat: hit.lat, lng: hit.lng, location_precision: "place" })
      .eq("id", itemId);
    await replanWithNext(item.trip_id, item.group_id, item.day);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}
