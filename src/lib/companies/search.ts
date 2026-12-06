import { createAdminClient } from "@/lib/supabase/admin";
import { STREET_COLUMNS, streetLine } from "./address";

export interface CompanyHit {
  id: string;
  name: string;
  fantasyName: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  /** A person (sys person_type "F"), never grouped with other companies. */
  individual: boolean;
}

// Server-side, accent-insensitive search over the ~2,000 sys companies
// (RPC trip_search_companies), so the browser never loads the full list.
export async function searchCompanies(query: string, role: "buyer" | "host" | "any", limit = 20): Promise<CompanyHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const { data, error } = await createAdminClient().rpc("trip_search_companies", {
    p_query: q,
    p_role: role,
    p_limit: limit,
  });
  if (error) throw new Error(`Company search failed: ${error.message}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (data ?? []) as any[];
  if (!rows.length) return [];

  // Individuals are people, never offices of one company: the RPC doesn't return person_type, so read it.
  const { data: types, error: typeError } = await createAdminClient()
    .from("companies")
    .select(`id, person_type, ${STREET_COLUMNS}`)
    .in("id", rows.map((r) => r.id));
  if (typeError) throw new Error(`Company search failed: ${typeError.message}`);
  const extra = new Map(((types ?? []) as { id: string; person_type: string | null; street?: string | null; street_number?: string | null; neighbourhood?: string | null }[]).map((t) => [t.id, t]));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    fantasyName: r.fantasy_name ?? null,
    city: r.city ?? null,
    state: r.state ?? null,
    country: r.country ?? null,
    address: streetLine({ ...extra.get(r.id), address: r.address }),
    lat: r.latitude ?? null,
    lng: r.longitude ?? null,
    individual: extra.get(r.id)?.person_type === "F",
  }));
}
