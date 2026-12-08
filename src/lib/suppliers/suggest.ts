import { companyDisplayName, countryKey } from "@/lib/companies/display";
import { brandWord } from "@/lib/companies/same-company";
import { createAdminClient } from "@/lib/supabase/admin";

export interface SupplierSuggestion {
  companyId: string;
  /** Display name: fantasy name, else legal name. */
  name: string;
  legalName: string;
  town: string | null;
  state: string | null;
  bags: number;
  contracts: number;
  lastVisit: string | null;
  /**
   * Set on a supplier shown greyed under the ranked ones: it hasn't sold to these clients in 3 years, but sold
   * to anyone in the last 12 months (`bagsYear`), or was visited at least twice in 3 years (`visits`).
   * `bags` and `contracts` are 0 then.
   */
  other?: { bagsYear: number; visits: number };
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
    town: r.city ?? null,
    state: r.state ?? null,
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

/** How many greyed suppliers to show at most. */
export const OTHERS_SHOWN = 20;

/**
 * The ranked suppliers, then the other ones shown greyed under them (RPC trip_other_suppliers). Commercial
 * data: staff only. The greyed ones never fail the page: on an error (the function not there yet) there are none.
 */
export async function suppliersForTrip(clientIds: string[], country: string | null): Promise<SupplierSuggestion[]> {
  if (clientIds.length === 0) return [];
  const [listed, others] = await Promise.all([
    suggestSuppliers(clientIds, country),
    createAdminClient().rpc("trip_other_suppliers", { p_client_ids: clientIds, p_country: country }),
  ]);
  if (others.error) console.error(`Other suppliers failed: ${others.error.message}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return [...listed, ...mergeOthers(others.error ? [] : ((others.data ?? []) as any[]), listed)];
}

/**
 * The greyed suppliers from trip_other_suppliers rows: not one already listed, and one row per company, its
 * offices added up (sys has one company per office, matched by brand word). The office shown is the most
 * visited one, else the one that sold most.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mergeOthers(rows: any[], listed: SupplierSuggestion[]): SupplierSuggestion[] {
  const taken = new Set(listed.map((s) => brandWord(s.legalName, s.name)).filter(Boolean));
  const listedIds = new Set(listed.map((s) => s.companyId));
  const groups = new Map<string, SupplierSuggestion[]>();
  for (const r of rows) {
    if (listedIds.has(r.company_id)) continue;
    const brand = brandWord(r.name, r.fantasy_name);
    if (brand && taken.has(brand)) continue;
    const row: SupplierSuggestion = {
      companyId: r.company_id,
      name: companyDisplayName(r.name, r.fantasy_name),
      legalName: r.name,
      town: r.city ?? null,
      state: r.state ?? null,
      bags: 0,
      contracts: 0,
      lastVisit: r.last_visit ?? null,
      other: { bagsYear: Number(r.bags_year ?? 0), visits: Number(r.visits ?? 0) },
    };
    const key = brand ?? `id:${r.company_id}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const merged = [...groups.values()].map((offices) => {
    const shown = [...offices].sort((a, b) => b.other!.visits - a.other!.visits || b.other!.bagsYear - a.other!.bagsYear)[0];
    const lastVisit = offices.map((o) => o.lastVisit).filter((d): d is string => !!d).sort().at(-1) ?? null;
    const sum = (k: "bagsYear" | "visits") => offices.reduce((t, o) => t + o.other![k], 0);
    return { ...shown, lastVisit, other: { bagsYear: sum("bagsYear"), visits: sum("visits") } };
  });
  return merged.sort((a, b) => b.other!.bagsYear - a.other!.bagsYear || b.other!.visits - a.other!.visits).slice(0, OTHERS_SHOWN);
}
