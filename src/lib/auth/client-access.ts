// Server only: the admin client it uses carries the `server-only` guard.
import { createAdminClient } from "@/lib/supabase/admin";
import { readAll } from "@/lib/trips/dashboard";

export interface TravellerRow {
  trip_id: string;
  company_id: string | null;
  guest_name: string | null;
  guest_email: string | null;
  user_profiles: { full_name: string | null; email: string | null; linked_company_id: string | null } | null;
  contacts: { name: string | null; email: string | null; company_id: string | null } | null;
}

export interface ClientAccess {
  tripIds: string[];
  /** The companies this person's own traveller rows belong to, sorted. */
  companyIds: string[];
  name: string;
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

const firstText = (...values: (string | null | undefined)[]): string | null =>
  values.find((v) => typeof v === "string" && v.trim() !== "") ?? null;

function emailOf(row: TravellerRow): string | null {
  const email = firstText(row.user_profiles?.email, row.contacts?.email, row.guest_email);
  return email ? normaliseEmail(email) : null;
}

function companyOf(row: TravellerRow): string | null {
  return row.company_id ?? row.contacts?.company_id ?? row.user_profiles?.linked_company_id ?? null;
}

/** The trips this email may see: their own, plus every trip their company's travellers took part in. */
export function accessFor(email: string, rows: TravellerRow[]): ClientAccess | null {
  const wanted = normaliseEmail(email);
  const own = rows.filter((r) => emailOf(r) === wanted);
  if (own.length === 0) return null;

  const companies = new Set<string>();
  for (const r of own) {
    const company = companyOf(r);
    if (company) companies.add(company);
  }
  const tripIds = new Set(own.map((r) => r.trip_id));
  for (const r of rows) {
    const company = companyOf(r);
    if (company && companies.has(company)) tripIds.add(r.trip_id);
  }

  const name = own
    .map((r) => firstText(r.user_profiles?.full_name, r.contacts?.name, r.guest_name))
    .find((n) => n !== null);
  return { tripIds: [...tripIds].sort(), companyIds: [...companies].sort(), name: name ?? wanted };
}

/** Every traveller row on every trip. Staff are left out: they never open a trip as a client. */
export async function loadTravellers(): Promise<TravellerRow[]> {
  const admin = createAdminClient();
  return (await readAll((from, to) =>
    admin
      .from("trip_people")
      .select("trip_id, company_id, guest_name, guest_email, user_profiles(full_name, email, linked_company_id), contacts(name, email, company_id)")
      .eq("role", "traveller")
      .order("id")
      .range(from, to),
  )) as TravellerRow[];
}

export async function clientAccess(email: string): Promise<ClientAccess | null> {
  return accessFor(email, await loadTravellers());
}
