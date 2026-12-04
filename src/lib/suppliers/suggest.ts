import { companyDisplayName, countryKey } from "@/lib/companies/display";
import { createAdminClient } from "@/lib/supabase/admin";

export interface SupplierSuggestion {
  companyId: string;
  /** Display name: fantasy name, else legal name. */
  name: string;
  legalName: string;
  town: string | null;
  bags: number;
  contracts: number;
  lastVisit: string | null;
}

// Hosts ranked by bags shipped to the trip's clients over the last 3 years
// (RPC trip_supplier_suggestions). Commercial data: staff only.
export async function suggestSuppliers(clientIds: string[], country: string | null): Promise<SupplierSuggestion[]> {
  if (clientIds.length === 0) return [];

  const { data, error } = await createAdminClient().rpc("trip_supplier_suggestions", { p_client_ids: clientIds, p_country: country });
  if (error) throw new Error(`Supplier suggestions failed: ${error.message}`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((r: any) => ({
    companyId: r.company_id,
    name: companyDisplayName(r.name, r.fantasy_name),
    legalName: r.name,
    town: r.city && r.state ? `${r.city}, ${r.state}` : (r.city ?? r.state ?? null),
    bags: Number(r.bags ?? 0),
    contracts: Number(r.contracts ?? 0),
    lastVisit: r.last_visit ?? null,
  }));
}

/** The most common country among the given ones (first seen wins a tie); "brazil" when none. */
export function pickCountry(countries: (string | null)[]): string {
  const counts = new Map<string, number>();
  for (const c of countries) {
    const key = countryKey(c);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = "brazil";
  let bestCount = 0;
  for (const [key, n] of counts) {
    if (n > bestCount) {
      best = key;
      bestCount = n;
    }
  }
  return best;
}

/** The trip's country, from the companies it visits. */
export async function tripCountry(companyIds: string[]): Promise<string> {
  if (companyIds.length === 0) return "brazil";
  const { data, error } = await createAdminClient().from("companies").select("id, country").in("id", companyIds);
  if (error) throw new Error(`Trip country failed: ${error.message}`);
  // Keep the order of companyIds so ties are decided by first seen.
  const byId = new Map((data ?? []).map((r: { id: string; country: string | null }) => [r.id, r.country]));
  return pickCountry(companyIds.map((id) => byId.get(id) ?? null));
}
