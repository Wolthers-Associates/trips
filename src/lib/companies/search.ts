import { createAdminClient } from "@/lib/supabase/admin";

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
  return (data ?? []).map((r: any) => ({
    id: r.id,
    name: r.name,
    fantasyName: r.fantasy_name ?? null,
    city: r.city ?? null,
    state: r.state ?? null,
    country: r.country ?? null,
    address: r.address ?? null,
    lat: r.latitude ?? null,
    lng: r.longitude ?? null,
  }));
}
