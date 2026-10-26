import { createAdminClient } from "@/lib/supabase/admin";

export interface SupplierSuggestion {
  companyId: string;
  name: string;
  town: string | null;
  bags: number;
  contracts: number;
  lastVisit: string | null;
}

// Hosts ranked by bags shipped to the trip's clients over the last 3 years
// (RPC trip_supplier_suggestions). Commercial data: staff only.
export async function suggestSuppliers(clientIds: string[]): Promise<SupplierSuggestion[]> {
  if (clientIds.length === 0) return [];

  const { data, error } = await createAdminClient().rpc("trip_supplier_suggestions", { p_client_ids: clientIds });
  if (error) throw new Error(`Supplier suggestions failed: ${error.message}`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((r: any) => ({
    companyId: r.company_id,
    name: r.name,
    town: r.city && r.state ? `${r.city}, ${r.state}` : (r.city ?? r.state ?? null),
    bags: Number(r.bags ?? 0),
    contracts: Number(r.contracts ?? 0),
    lastVisit: r.last_visit ?? null,
  }));
}
