"use server";

import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { isKeyTaken, makeTripKey, nextFreeKey } from "@/lib/trips/keys";
import { geocode } from "@/lib/geo/locate";
import type { Place } from "@/lib/trips/types";
import { validateCreateTrip, type CreateTripInput } from "./validate";

export type CreateTripResult = { ok: false; errors: Record<string, string> };

export async function createTripAction(input: CreateTripInput): Promise<CreateTripResult> {
  const viewer = await requireStaff();
  const checked = validateCreateTrip(input);
  if (!checked.ok) return checked;
  const v = checked.value;
  const admin = createAdminClient();

  // trips.creator_id still points at the old app's users table; match by email.
  const { data: legacyUser } = await admin
    .from("users")
    .select("id")
    .ilike("email", viewer.email.replace(/[\\%_]/g, (c) => `\\${c}`))
    .limit(1)
    .maybeSingle();
  if (!legacyUser) {
    return { ok: false, errors: { form: `No trips account found for ${viewer.email}. Ask Daniel to add you.` } };
  }

  const { data: client } = await admin.from("companies").select("name").eq("id", v.clientIds[0]).single();
  const key = await nextFreeKey(v.key ?? makeTripKey(client?.name ?? "TRIP", v.startDate), isKeyTaken);

  const { data: trip, error } = await admin
    .from("trips")
    .insert({
      title: v.title,
      access_code: key,
      trip_type: "in_land",
      status: "planning",
      stage: "draft",
      start_date: v.startDate,
      end_date: v.endDate,
      start_place: v.startPlace,
      end_place: v.endPlace,
      creator_id: legacyUser.id,
      planned_by: viewer.profileId,
      is_draft: false,
      plan_updated_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !trip) return { ok: false, errors: { form: `Could not create the trip: ${error?.message ?? "unknown error"}` } };

  const staff = v.staffIds.includes(viewer.profileId) ? v.staffIds : [viewer.profileId, ...v.staffIds];
  const followUps = await Promise.all([
    admin.from("trip_clients").insert(v.clientIds.map((company_id) => ({ trip_id: trip.id, company_id }))),
    admin.from("trip_groups").insert({ trip_id: trip.id, name: "Main", sort: 0 }),
    admin.from("trip_people").insert([
      ...staff.map((user_profile_id, sort) => ({ trip_id: trip.id, role: "staff", user_profile_id, sort })),
      ...v.travellers.map((t, i) => ({
        trip_id: trip.id,
        role: "traveller",
        contact_id: t.contactId ?? null,
        guest_name: t.contactId ? null : (t.name ?? null),
        guest_email: t.contactId ? null : (t.email ?? null),
        company_id: t.companyId ?? null,
        sort: staff.length + i,
      })),
    ]),
  ]);
  const failed = followUps.find((r) => r.error);
  if (failed?.error) {
    // A trip without its group, client or people would break the calendar: undo it.
    await admin.from("trips").delete().eq("id", trip.id);
    return { ok: false, errors: { form: `Could not create the trip: ${failed.error.message}` } };
  }

  redirect(`/trips/${key}/calendar`);
}

// "Other address" start or end points, looked up on the server so the
// Google key never reaches the browser.
export async function geocodePlaceAction(address: string): Promise<Place | null> {
  await requireStaff();
  const query = address.trim();
  if (query.length < 3) return null;
  const point = await geocode(query);
  return point ? { label: query.split(",")[0].trim(), lat: point.lat, lng: point.lng, town: null } : null;
}
