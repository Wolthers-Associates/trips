"use server";

import { hotelName } from "@/lib/places/short-name";
import { tripWeather } from "@/lib/weather/trip-weather";
import { revalidatePath } from "next/cache";
import { getViewer, requireStaff } from "@/lib/auth/viewer";
import { addComment, type CommentInput } from "@/lib/trips/comments";
import { renderOverviewEmail } from "@/lib/email/overview";
import { overviewUrls, sendOverview } from "@/lib/email/send";
import { loadTripView, timeToMin } from "@/lib/trips/load";
import { companyDisplayName } from "@/lib/companies/display";
import { sameCompanyOffices } from "@/lib/companies/offices";
import { isWolthersCompany } from "@/lib/companies/roles";
import { geocode, locateCompany, placeOfCompany } from "@/lib/geo/locate";
import { ADDRESS_LIMITS, STREET_COLUMNS, streetLine, type AddressForm, type AddressOutcome } from "@/lib/companies/address";
import { DEFAULT_VISIT_MIN } from "@/lib/planner/plan-trip";
import { replanDay } from "@/lib/planner/replan";
import { daysAround } from "@/lib/planner/days-around";
import { rankPlaces, type PlaceHit, type RankedPlace } from "@/lib/places/rank";
import { searchPlaces } from "@/lib/places/search";
import { searchPlacesText } from "@/lib/places/text-search";
import { closedNote, openAt, weekdayOf } from "@/lib/places/hours";
import { haversineKm } from "@/lib/routing/point-key";
import type { LatLng } from "@/lib/routing/google";
import { formatClock } from "@/lib/trips/format";
import type { PlanItem, TripStage, VisitStatus } from "@/lib/trips/types";
import { TRIP_KEY_PATTERN } from "@/app/trips/new/validate";
import { planTrip, type PlanTripResult } from "@/lib/planner/plan-trip";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureGroupId } from "@/lib/trips/groups";
import { resolveTripKey } from "@/lib/trips/keys";
import { attempt, insertItem, mirrorTripEnds, resolveAt, revalidateTrip, snap15, touchPlan, tripForKey, type ActionResult } from "./action-helpers";
import { blocksOfGroup } from "@/lib/planner/membership";
import { nightTown, placeAt } from "@/lib/planner/chain";
import { mealName, retitleMeal } from "@/lib/trips/meals";
import { farmNightTitle } from "@/lib/trips/farm-night";
import { PROGRAMME_LIMITS, type ProgrammePart } from "@/lib/trips/programme";
import { exitPlace } from "@/lib/planner/drives";
import { replanFor } from "@/lib/planner/replan-scope";
import { itemsOnDay } from "@/lib/trips/segments";
import type { BlockAt } from "@/lib/trips/blocks";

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
  return renderOverviewEmail(trip, { intro, ...overviewUrls(trip), weather: await tripWeather(trip), pdfAttached: true }).html;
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

async function replanWithNext(tripId: string, groupId: string, day: string) {
  const { data } = await createAdminClient().from("trips").select("end_date").eq("id", tripId).single();
  await Promise.all(daysAround([day], data?.end_date ?? day).map((d) => replanDay(tripId, groupId, d)));
}

export async function moveItemAction(itemId: string, day: string, startMin: number): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, group_id, kind, day, end_day, starts_at, ends_at, title")
      .eq("id", itemId)
      .single();
    if (!item) throw new Error("ITEM_NOT_FOUND");
    // Multi-day rows are changed in Edit, where the days and times are checked together.
    if (item.end_day) throw new Error("MULTI_DAY_MOVES_IN_EDIT");
    const { data: trip } = await admin.from("trips").select("start_date, end_date").eq("id", item.trip_id).single();
    if (!trip || day < trip.start_date || day > trip.end_date) throw new Error("DAY_OUT_OF_RANGE");

    const oldDay: string = item.day;
    const oldStart = timeToMin(item.starts_at);
    const oldEnd = timeToMin(item.ends_at);
    const length = oldStart != null && oldEnd != null ? oldEnd - oldStart : DEFAULT_VISIT_MIN;
    const start = snap15(startMin);
    const { error } = await admin
      .from("trip_plan_items")
      .update({
        day, starts_at: formatClock(start), ends_at: formatClock(Math.min(1439, start + length)), updated_at: new Date().toISOString(),
        // Lunch dragged to the evening is dinner.
        ...(item.kind === "meal" && typeof item.title === "string" ? { title: retitleMeal(item.title, start) } : {}),
      })
      .eq("id", itemId);
    if (error) throw new Error(error.message);

    // Mirror first: a day after a finish with no hotel starts from the trip's start.
    if (item.kind === "start" || item.kind === "finish") await mirrorTripEnds(item.trip_id, item.group_id);
    await replanFor(item.trip_id, item.group_id, [item.kind], [oldDay, day]);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

/** A meeting's start and end, in the visit's own wall-clock minutes. Its drives are worked out again. */
export async function setVisitTimesAction(itemId: string, startMin: number, endMin: number): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item } = await admin
      .from("trip_plan_items")
      .select("id, trip_id, group_id, kind, day, end_day")
      .eq("id", itemId)
      .single();
    if (!item) throw new Error("ITEM_NOT_FOUND");
    if (item.kind !== "visit") throw new Error("NOT_A_VISIT");
    if (item.end_day) throw new Error("MULTI_DAY_MOVES_IN_EDIT");
    const whole = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1440;
    if (!whole(startMin) || !whole(endMin) || endMin <= startMin || startMin >= 1439) throw new Error("ENDS_BEFORE_START");
    const { error } = await admin
      .from("trip_plan_items")
      .update({ starts_at: formatClock(startMin), ends_at: formatClock(Math.min(1439, endMin)), updated_at: new Date().toISOString() })
      .eq("id", itemId);
    if (error) throw new Error(error.message);
    await replanFor(item.trip_id, item.group_id, [item.kind], [item.day]);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

export async function addVisitAction(key: string, companyId: string, at: BlockAt, id?: string): Promise<ActionResult> {
  const missing = await attempt(async () => addVisit(key, companyId, at, id));
  if (!missing.ok) return missing;
  return missing.value ? { ok: false, error: missing.value } : { ok: true };
}

/**
 * A supplier ticked in the list: its visit goes after the trip's last block, as soon as the group can be there
 * from it (the drive worked out), so suppliers can be added one after another. A visit that would end after
 * 18:00 starts the next morning at 09:00 instead.
 */
export async function addNextVisitAction(key: string, companyId: string): Promise<ActionResult> {
  const missing = await attempt(async () => addVisit(key, companyId, "next"));
  if (!missing.ok) return missing;
  return missing.value ? { ok: false, error: missing.value } : { ok: true };
}

const WORKDAY_START_MIN = 540;
const WORKDAY_END_MIN = 1080;

const nextDayOf = (d: string) => {
  const [y, m, dd] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
};

/** The block the trip's main group ends on so far: the latest to end, a drop-off aside. */
async function lastBlockOf(tripId: string): Promise<PlanItem | undefined> {
  const trip = await loadTripView(tripId, { kind: "public" });
  const groupId = trip.groups[0]?.id;
  const endKey = (i: PlanItem) => `${i.endDay ?? i.day} ${String(i.endMin ?? i.startMin ?? 0).padStart(4, "0")}`;
  return blocksOfGroup(trip.items, groupId ?? "")
    .filter((i) => i.kind !== "drive" && i.kind !== "overnight" && i.kind !== "finish" && i.place && i.startMin != null)
    .sort((a, b) => endKey(a).localeCompare(endKey(b)))
    .pop();
}

// Returns a message when the company can't be placed, otherwise nothing.
async function addVisit(key: string, companyId: string, at: BlockAt | "next", id?: string): Promise<string | undefined> {
  await requireStaff();
  const { tripId } = await tripForKey(key);
  const admin = createAdminClient();
  const { data: c } = await admin
    .from("companies")
    .select(`id, name, fantasy_name, city, state, country, address, ${STREET_COLUMNS}, latitude, longitude`)
    .eq("id", companyId)
    .single();
  if (!c) throw new Error("COMPANY_NOT_FOUND");
  const located = await locateCompany({
    id: c.id, name: c.name, fantasyName: c.fantasy_name, city: c.city || null, state: c.state, country: c.country,
    address: streetLine(c), lat: c.latitude != null ? Number(c.latitude) : null, lng: c.longitude != null ? Number(c.longitude) : null,
  });
  const displayName = companyDisplayName(c.name, c.fantasy_name);
  if (!located) return `${displayName} has no address or city in sys yet.`;

  let when: { day: string; groupId: string; start: number; end: number };
  if (at === "next") {
    const last = await lastBlockOf(tripId);
    if (!last) throw new Error("NOTHING_PLANNED");
    when = await resolveAt(tripId, { afterItemId: last.id }, located, DEFAULT_VISIT_MIN);
    if (when.start + DEFAULT_VISIT_MIN > WORKDAY_END_MIN) {
      const day = nextDayOf(when.day);
      const { data: dates } = await admin.from("trips").select("end_date").eq("id", tripId).single();
      if (!dates || day > dates.end_date) return `No day left in the trip for ${displayName}. Drag it into a day instead.`;
      when = { day, groupId: when.groupId, start: WORKDAY_START_MIN, end: WORKDAY_START_MIN + DEFAULT_VISIT_MIN };
    }
  } else {
    when = await resolveAt(tripId, at, located, DEFAULT_VISIT_MIN);
  }
  await insertItem({
    trip_id: tripId, group_id: when.groupId, day: when.day, kind: "visit",
    starts_at: formatClock(when.start), ends_at: formatClock(when.end),
    title: displayName, company_id: c.id, town: located.town, lat: located.lat, lng: located.lng,
    // A stop at our own office needs no one's confirmation.
    location_precision: located.precision, status: isWolthersCompany(c) || isWolthersCompany({ name: c.fantasy_name }) ? "confirmed" : "proposed",
  }, id);
  await replanFor(tripId, when.groupId, ["visit"], [when.day]);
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
    const { error } = await admin
      .from("trip_plan_items")
      .update({ status, status_note: note?.trim() || null, updated_at: new Date().toISOString() })
      .eq("id", itemId);
    if (error) throw new Error(error.message);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

/** A visit's programme, as minutes after it starts. Blank rows go; an empty programme clears the column. */
export async function setVisitProgrammeAction(itemId: string, parts: ProgrammePart[]): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    if (!Array.isArray(parts) || parts.length > PROGRAMME_LIMITS.rows) throw new Error("BAD_PROGRAMME");
    const clean = parts
      .map((p) => ({ at: p?.at, label: typeof p?.label === "string" ? p.label.trim() : "", person: typeof p?.person === "string" ? p.person.trim() || null : null }))
      .filter((p) => p.label);
    for (const p of clean) {
      if (!Number.isInteger(p.at) || p.at < 0 || p.at >= 1440) throw new Error("BAD_PROGRAMME");
      if (p.label.length > PROGRAMME_LIMITS.label || (p.person?.length ?? 0) > PROGRAMME_LIMITS.person) throw new Error("BAD_PROGRAMME");
    }
    clean.sort((a, b) => a.at - b.at);
    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id, kind").eq("id", itemId).single();
    if (!item) throw new Error("ITEM_NOT_FOUND");
    if (item.kind !== "visit") throw new Error("NOT_A_VISIT");
    const { error } = await admin
      .from("trip_plan_items")
      .update({ programme: clean.length ? clean : null, updated_at: new Date().toISOString() })
      .eq("id", itemId);
    if (error) throw new Error(error.message);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

export async function setVisitHostAction(itemId: string, contactId: string | null): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item, error: itemError } = await admin.from("trip_plan_items").select("trip_id, company_id").eq("id", itemId).maybeSingle();
    if (itemError) throw new Error(`Could not read visit: ${itemError.message}`);
    if (!item) throw new Error("ITEM_NOT_FOUND");
    if (contactId) {
      const { data: contact, error: contactError } = await admin.from("contacts").select("id, company_id").eq("id", contactId).maybeSingle();
      if (contactError) throw new Error(`Could not read contact: ${contactError.message}`);
      if (!contact || !item.company_id) throw new Error("CONTACT_NOT_FOUND");
      // The host may come from any office of the visited company.
      if (contact.company_id !== item.company_id) {
        const offices = await sameCompanyOffices(item.company_id);
        if (!offices.some((o) => o.id === contact.company_id)) throw new Error("CONTACT_NOT_FOUND");
      }
    }
    const { error } = await admin.from("trip_plan_items").update({ host_contact_id: contactId, updated_at: new Date().toISOString() }).eq("id", itemId);
    if (error) throw new Error(`Could not set host: ${error.message}`);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}

// sys's own check on contacts.email.
const EMAIL_FORMAT = /^[^\s<>@]+@[^\s<>@.]+(\.[^\s<>@.]+)+$/;

/** Saves a new person to sys's shared contacts under the visited office and makes them the visit's host. */
export async function addVisitHostAction(
  itemId: string,
  person: { name: string; role?: string; email?: string; phone?: string },
): Promise<ActionResult<{ contactId: string; existing: boolean }>> {
  return attempt(async () => {
    const name = (person.name ?? "").trim();
    const role = (person.role ?? "").trim() || null;
    const email = (person.email ?? "").trim() || null;
    const phone = (person.phone ?? "").trim() || null;
    if (!name || name.length > 200) throw new Error("HOST_NAME");
    if (email && (email.length > 255 || !EMAIL_FORMAT.test(email))) throw new Error("BAD_EMAIL");
    if (role && role.length > 50) throw new Error("HOST_ROLE_LONG");
    if (phone && phone.length > 30) throw new Error("HOST_PHONE_LONG");

    const staff = await requireStaff();
    const admin = createAdminClient();
    const { data: item, error: itemError } = await admin.from("trip_plan_items").select("trip_id, company_id").eq("id", itemId).maybeSingle();
    if (itemError) throw new Error(`Could not read visit: ${itemError.message}`);
    if (!item || !item.company_id) throw new Error("ITEM_NOT_FOUND");
    const companyId = item.company_id as string;

    // The email is unique per office ignoring letter case, and the index counts inactive contacts too.
    const findByEmail = async () => {
      if (!email) return null;
      const escaped = email.replace(/[\\%_]/g, "\\$&");
      const { data, error } = await admin.from("contacts").select("id, is_active").eq("company_id", companyId).ilike("email", escaped).limit(1).maybeSingle();
      if (error) throw new Error(`Could not look up contact: ${error.message}`);
      return data as { id: string; is_active: boolean | null } | null;
    };

    let found = await findByEmail();
    let contactId: string;
    let existing = true;
    if (!found) {
      const { data, error } = await admin
        .from("contacts")
        .insert({ company_id: companyId, name, role, email, phone, is_active: true, created_by: staff.profileId })
        .select("id")
        .single();
      if (error) {
        const unique = (error as { code?: string }).code === "23505" || error.message.includes("contacts_company_email_unique");
        if (!unique) throw new Error(`Could not save contact: ${error.message}`);
        // Someone added the same email a moment ago; use theirs.
        found = await findByEmail();
        if (!found) throw new Error(`Could not save contact: ${error.message}`);
      } else {
        contactId = (data as { id: string }).id;
        existing = false;
      }
    }
    if (found) {
      // sys owns a contact's active state (it drives sys's email routing): never reactivate from here.
      if (found.is_active !== true) throw new Error("CONTACT_INACTIVE");
      contactId = found.id;
    }

    const { error } = await admin.from("trip_plan_items").update({ host_contact_id: contactId!, updated_at: new Date().toISOString() }).eq("id", itemId);
    if (error && !existing) {
      console.error("Contact saved, host not set", error);
      throw new Error("HOST_SAVED_NOT_SET");
    }
    if (error) throw new Error(`Could not set host: ${error.message}`);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
    return { contactId: contactId!, existing };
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

export async function renameTripAction(key: string, title: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const name = title.trim();
    if (!name) throw new Error("EMPTY_TITLE");
    if (name.length > 120) throw new Error("LONG_TITLE");
    const { tripId } = await tripForKey(key);
    const admin = createAdminClient();
    const { data: trip } = await admin.from("trips").select("title").eq("id", tripId).maybeSingle();
    if (trip?.title === name) return;
    const { error } = await admin.from("trips").update({ title: name }).eq("id", tripId);
    if (error) throw new Error(`Could not rename trip: ${error.message}`);
    await touchPlan(tripId);
    await revalidateTrip(tripId);
  });
}

// Staff only. Refuses a trip with money recorded; the plan, people and comments go with the trip row.
export async function deleteTripAction(key: string, typedKey: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const { tripId, canonicalKey } = await tripForKey(key);
    if (key !== canonicalKey) throw new Error("KEY_MISMATCH");
    if (typedKey.trim().toUpperCase() !== canonicalKey.toUpperCase()) throw new Error("KEY_MISMATCH");
    const admin = createAdminClient();
    for (const table of ["expenses", "trip_driver_costs"]) {
      const { data, error } = await admin.from(table).select("id").eq("trip_id", tripId).limit(1);
      if (error) throw new Error(`Could not check ${table}: ${error.message}`);
      if (data && data.length > 0) throw new Error("TRIP_HAS_MONEY");
    }
    const drafts = await admin.from("trip_drafts").select("id").eq("trip_id", tripId);
    if (drafts.error) throw new Error(`Could not check drafts: ${drafts.error.message}`);
    const draftIds = (drafts.data ?? []).map((d) => d.id as string);
    const suggestions = await admin.from("ai_itinerary_suggestions").delete().eq("trip_id", tripId);
    if (suggestions.error) throw new Error(`Could not delete suggestions: ${suggestions.error.message}`);
    if (draftIds.length > 0) {
      const draftLinked = await admin.from("ai_itinerary_suggestions").delete().in("draft_id", draftIds);
      if (draftLinked.error) throw new Error(`Could not delete draft suggestions: ${draftLinked.error.message}`);
    }
    const removed = await admin.from("trips").delete().eq("id", tripId);
    if (removed.error) throw new Error(`Could not delete trip: ${removed.error.message}`);
    revalidatePath("/");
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

// Staff only. Saves the address to the company in sys, then moves the visit to it: the exact spot if Google
// finds one, else the centre of the town. The company's stored point is cleared when there is no exact spot.
export async function saveVisitAddressAction(itemId: string, form: AddressForm): Promise<ActionResult<AddressOutcome>> {
  return attempt(async () => {
    await requireStaff();
    const f = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v ?? "").trim()])) as unknown as AddressForm;
    if (!f.town) throw new Error("ADDRESS_NEEDS_TOWN");
    if ((Object.keys(ADDRESS_LIMITS) as (keyof AddressForm)[]).some((k) => f[k].length > ADDRESS_LIMITS[k])) throw new Error("ADDRESS_TOO_LONG");

    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id, group_id, day, company_id").eq("id", itemId).single();
    if (!item?.company_id) throw new Error("ITEM_NOT_FOUND");

    const query = (...parts: (string | null)[]) => parts.filter(Boolean).join(", ");
    const country = f.country || "Brasil";
    const street = f.street ? streetLine({ street: f.street, street_number: f.number, neighbourhood: f.area }) : null;
    const rough = street ? await geocode(query(street, f.town, f.state, country)) : null;
    const exact = rough?.exact ? rough : null;
    // An address Google can't pin (a highway and a number): the company itself on Google Places, in that town.
    // That spot moves the visit only; sys keeps no point for the company (see placeOfCompany).
    let found: { lat: number; lng: number } | null = null;
    if (!exact) {
      const { data: c } = await admin.from("companies").select("name, fantasy_name").eq("id", item.company_id).single();
      if (c) found = await placeOfCompany({ name: c.name, fantasyName: c.fantasy_name ?? null, city: f.town, state: f.state || null }, rough);
    }
    const centre = exact || found ? null : await geocode(query(f.town, f.state, country));

    const orNull = (v: string) => v || null;
    const { data: updated, error: companyError } = await admin
      .from("companies")
      .update({
        street: orNull(f.street), street_number: orNull(f.number), neighbourhood: orNull(f.area), zip_code: orNull(f.zip),
        city: f.town, state: orNull(f.state), country: orNull(f.country),
        latitude: exact?.lat ?? null, longitude: exact?.lng ?? null,
      })
      .eq("id", item.company_id)
      .select("id");
    if (companyError) throw new Error(`Could not save the address: ${companyError.message}`);
    if (!updated?.length) throw new Error("COMPANY_NOT_FOUND");

    const point = exact ?? found ?? centre;
    if (point) {
      const { error: itemError } = await admin
        .from("trip_plan_items")
        .update({ lat: point.lat, lng: point.lng, town: f.town, location_precision: exact || found ? "address" : "city", company_location_id: null })
        .eq("id", itemId);
      if (itemError) throw new Error(`Could not move the visit: ${itemError.message}`);
      await replanWithNext(item.trip_id, item.group_id, item.day);
      await touchPlan(item.trip_id);
    }
    await revalidateTrip(item.trip_id);
    return exact || found ? "address" : centre ? "town" : "unchanged";
  });
}

// A meal's startMin is for its heading only: the server reads the meal's time from the plan.
export type PlaceTarget = { kind: "hotel"; day: string; groupId: string } | { kind: "meal"; day: string; itemId: string; startMin: number };

// Hotels near where the day ends; a meal near where the group is when it starts (after a drive, where it went).
// With `query` (a meal's restaurant by name), Google's text search near the same spot, in Google's order.
export async function suggestPlacesAction(key: string, target: PlaceTarget, query?: string): Promise<ActionResult<RankedPlace[]>> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const trip = await loadTripView(tripId, { kind: "public" });
    // A flight or train over midnight has a piece on each of its days (itemsOnDay).
    const day = itemsOnDay(trip.items, target.day)
      .filter((i) => i.place && i.kind !== "drive" && i.kind !== "overnight")
      .sort((a, b) => (a.startMin ?? 0) - (b.startMin ?? 0));
    // Where the group is after a block: a flight's or train's To, else its place.
    const after = (b: PlanItem | undefined) => (b ? exitPlace(b) : undefined);
    let near: LatLng | null | undefined;
    let search: "hotel" | "breakfast" | "lunch" | "dinner" = "hotel";
    // A meal's weekday and time: a restaurant usually shut then isn't suggested, and one found by name says so.
    let when: { weekday: number; minute: number } | null = null;
    if (target.kind === "hotel") {
      near = after(blocksOfGroup(day, target.groupId).pop());
    } else {
      const meal = trip.items.find((i) => i.id === target.itemId);
      if (!meal || meal.startMin == null) return [];
      search = mealName(meal.startMin).toLowerCase() as typeof search;
      when = { weekday: weekdayOf(meal.day), minute: meal.startMin };
      near = meal.place ?? placeAt(blocksOfGroup(trip.items, meal.groupId), meal.day, meal.startMin, trip);
    }
    const text = query?.trim() ?? "";
    if (target.kind === "meal" && text.length >= 3) {
      const hits = await searchPlacesText(text, { lodging: false, bias: near ?? null });
      // No spot to measure from: no distance (-1).
      return hits.map((h) => ({
        ...h, usedCount: 0, distanceKm: near ? haversineKm(near, h) : -1, closed: when ? closedNote(h.hours, when.weekday, when.minute) : null,
      }));
    }
    if (!near) return [];

    const { data: used } = await createAdminClient()
      .from("trip_plan_items")
      .select("place_id")
      .eq("kind", target.kind === "hotel" ? "overnight" : "meal");
    const counts: Record<string, number> = {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const row of (used ?? []) as any[]) if (row.place_id) counts[row.place_id] = (counts[row.place_id] ?? 0) + 1;
    const ranked = rankPlaces(await searchPlaces(search, near), counts, near);
    return when ? ranked.filter((h) => openAt(h.hours, when.weekday, when.minute) !== false) : ranked;
  });
}

export async function setOvernightAction(key: string, groupId: string, day: string, hit: PlaceHit & { town?: string | null }, id?: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const admin = createAdminClient();
    const trip = await loadTripView(tripId, { kind: "public" });
    const town = hit.town ?? nightTown(blocksOfGroup(trip.items, groupId), day);
    await admin.from("trip_plan_items").delete().eq("group_id", groupId).eq("day", day).eq("kind", "overnight");
    await insertItem({
      trip_id: tripId, group_id: groupId, day, kind: "overnight", title: `Overnight · ${hotelName(hit.name, town)}`,
      place_id: hit.placeId, place_name: hit.name, town, lat: hit.lat, lng: hit.lng, location_precision: "place", sort: 99,
    }, id);
    await replanWithNext(tripId, groupId, day);
    await touchPlan(tripId);
    await revalidateTrip(tripId);
  });
}

// A night at a supplier's farm house. Its place is the farm as this trip's visit there has it, so a stay after the
// day's last visit adds no drive; a farm not visited on the trip is placed the way a new visit would be.
export async function setFarmNightAction(key: string, groupId: string, day: string, companyId: string, id?: string): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const admin = createAdminClient();
    const { data: c } = await admin
      .from("companies")
      .select(`id, name, fantasy_name, city, state, country, address, ${STREET_COLUMNS}, latitude, longitude`)
      .eq("id", companyId)
      .single();
    if (!c) throw new Error("COMPANY_NOT_FOUND");
    const { data: visits } = await admin
      .from("trip_plan_items")
      .select("lat, lng, town, location_precision")
      .eq("trip_id", tripId)
      .eq("kind", "visit")
      .eq("company_id", companyId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const visit = ((visits ?? []) as any[]).find((v) => v.lat != null && v.lng != null);
    const located = visit
      ? { lat: visit.lat, lng: visit.lng, town: visit.town ?? null, precision: visit.location_precision ?? "address" }
      : await locateCompany({
          id: c.id, name: c.name, fantasyName: c.fantasy_name, city: c.city || null, state: c.state, country: c.country,
          address: streetLine(c), lat: c.latitude != null ? Number(c.latitude) : null, lng: c.longitude != null ? Number(c.longitude) : null,
        });
    if (!located) throw new Error("COMPANY_NOT_LOCATED");
    const name = companyDisplayName(c.name, c.fantasy_name);
    await admin.from("trip_plan_items").delete().eq("group_id", groupId).eq("day", day).eq("kind", "overnight");
    await insertItem({
      trip_id: tripId, group_id: groupId, day, kind: "overnight", title: farmNightTitle(name), company_id: c.id,
      place_name: name, town: located.town, lat: located.lat, lng: located.lng, location_precision: located.precision, sort: 99,
    }, id);
    await replanWithNext(tripId, groupId, day);
    await touchPlan(tripId);
    await revalidateTrip(tripId);
  });
}

export async function setMealPlaceAction(itemId: string, hit: PlaceHit): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id, group_id, day, kind, starts_at").eq("id", itemId).single();
    if (!item || item.kind !== "meal") throw new Error("ITEM_NOT_FOUND");
    const { error } = await admin
      .from("trip_plan_items")
      .update({ title: `${mealName(timeToMin(item.starts_at) ?? 720)} · ${hit.name}`, place_id: hit.placeId, place_name: hit.name, lat: hit.lat, lng: hit.lng, location_precision: "place" })
      .eq("id", itemId);
    if (error) throw new Error(error.message);
    await replanWithNext(item.trip_id, item.group_id, item.day);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}
