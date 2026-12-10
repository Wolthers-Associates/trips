"use server";

import { requireStaff } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { MESSAGES, revalidateTrip, tripForKey, type ActionResult } from "./action-helpers";

// The trip's people: who travels, and who is only copied on its emails.
// Staff on the trip are not changed here.

export type PersonRole = "traveller" | "copied";
export type NewPerson = { role: PersonRole; contactId: string } | { role: PersonRole; name: string; email?: string | null };
export type PersonChange = { role?: PersonRole; name?: string; email?: string | null };

const PEOPLE_MESSAGES: Record<string, string> = {
  BAD_PERSON_ROLE: "Pick travelling or copied.",
  PERSON_NAME: "Give the person a name.",
  PERSON_NAME_LONG: "Keep the name under 120 characters.",
  COPIED_NEEDS_EMAIL: "Someone copied needs an email address, or there's nothing to send them.",
  PERSON_ON_TRIP: "They're already on this trip.",
  PERSON_NOT_FOUND: "That person is no longer on the trip. Reload the page.",
  PERSON_IN_SYS: "Their name and email come from sys. Change them there.",
};

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ROLES: PersonRole[] = ["traveller", "copied"];

async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const value = await fn();
    return value === undefined ? { ok: true } : { ok: true, value };
  } catch (error) {
    const code = (error as Error).message;
    const message = PEOPLE_MESSAGES[code] ?? MESSAGES[code];
    if (!message) console.error("Trip people action failed", error);
    return { ok: false, error: message ?? "Something went wrong. Try again, or reload the page." };
  }
}

function checkRole(role: unknown): asserts role is PersonRole {
  if (!ROLES.includes(role as PersonRole)) throw new Error("BAD_PERSON_ROLE");
}

function cleanName(name: string | undefined): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) throw new Error("PERSON_NAME");
  if (trimmed.length > 120) throw new Error("PERSON_NAME_LONG");
  return trimmed;
}

/** An empty email is no email; anything else has to look like one. */
function cleanEmail(email: string | null | undefined): string | null {
  const trimmed = (email ?? "").trim();
  if (!trimmed) return null;
  if (!EMAIL.test(trimmed)) throw new Error("BAD_EMAIL");
  return trimmed;
}

/** A traveller or copied row of this trip; staff rows and other trips' rows are not found. */
async function personOf(tripId: string, personId: string) {
  const { data } = await createAdminClient()
    .from("trip_people")
    .select("id, trip_id, role, contact_id, user_profile_id, guest_name, guest_email")
    .eq("id", personId)
    .eq("trip_id", tripId)
    .maybeSingle();
  if (!data || !ROLES.includes(data.role)) throw new Error("PERSON_NOT_FOUND");
  return data;
}

async function contactEmail(contactId: string): Promise<string | null> {
  const { data } = await createAdminClient().from("contacts").select("email").eq("id", contactId).maybeSingle();
  return data?.email ?? null;
}

/** Adds a sys contact, or someone typed in by name (and email), as travelling or copied. */
export async function addTripPersonAction(key: string, person: NewPerson): Promise<ActionResult> {
  return run(async () => {
    await requireStaff();
    checkRole(person.role);
    const { tripId } = await tripForKey(key);
    const admin = createAdminClient();
    const { data: people } = await admin.from("trip_people").select("id, contact_id, sort").eq("trip_id", tripId);
    const sort = Math.max(-1, ...(people ?? []).map((p) => p.sort ?? 0)) + 1;

    let row: Record<string, unknown>;
    if ("contactId" in person) {
      const { data: contact } = await admin.from("contacts").select("id, email, company_id").eq("id", person.contactId).maybeSingle();
      if (!contact) throw new Error("CONTACT_NOT_FOUND");
      if ((people ?? []).some((p) => p.contact_id === contact.id)) throw new Error("PERSON_ON_TRIP");
      if (person.role === "copied" && !contact.email) throw new Error("COPIED_NEEDS_EMAIL");
      row = { contact_id: contact.id, company_id: contact.company_id ?? null };
    } else {
      const name = cleanName(person.name);
      const email = cleanEmail(person.email);
      if (person.role === "copied" && !email) throw new Error("COPIED_NEEDS_EMAIL");
      // Someone typed in belongs with the trip's (first) client, as on the new-trip form.
      const { data: client } = await admin.from("trip_clients").select("company_id").eq("trip_id", tripId).limit(1).maybeSingle();
      row = { guest_name: name, guest_email: email, company_id: client?.company_id ?? null };
    }

    const { error } = await admin.from("trip_people").insert({ trip_id: tripId, role: person.role, sort, ...row });
    if (error) throw new Error(error.message);
    await revalidateTrip(tripId);
  });
}

/** Moves someone between travelling and copied, or corrects a typed-in name or email. */
export async function updateTripPersonAction(key: string, personId: string, change: PersonChange): Promise<ActionResult> {
  return run(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    const person = await personOf(tripId, personId);
    const fromSys = !!(person.contact_id || person.user_profile_id);
    const patch: Record<string, unknown> = {};

    if (change.name !== undefined || change.email !== undefined) {
      if (fromSys) throw new Error("PERSON_IN_SYS");
      if (change.name !== undefined) patch.guest_name = cleanName(change.name);
      if (change.email !== undefined) patch.guest_email = cleanEmail(change.email);
    }
    if (change.role !== undefined) {
      checkRole(change.role);
      patch.role = change.role;
    }
    if (Object.keys(patch).length === 0) return;

    if ((patch.role ?? person.role) === "copied") {
      const email = "guest_email" in patch ? patch.guest_email : person.contact_id ? await contactEmail(person.contact_id) : person.guest_email;
      if (!email && !person.user_profile_id) throw new Error("COPIED_NEEDS_EMAIL");
    }

    const { error } = await createAdminClient().from("trip_people").update(patch).eq("id", personId).eq("trip_id", tripId);
    if (error) throw new Error(error.message);
    await revalidateTrip(tripId);
  });
}

/** Takes a traveller or someone copied off the trip. */
export async function removeTripPersonAction(key: string, personId: string): Promise<ActionResult> {
  return run(async () => {
    await requireStaff();
    const { tripId } = await tripForKey(key);
    await personOf(tripId, personId);
    const { error } = await createAdminClient().from("trip_people").delete().eq("id", personId).eq("trip_id", tripId);
    if (error) throw new Error(error.message);
    await revalidateTrip(tripId);
  });
}
