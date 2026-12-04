import { companyDisplayName } from "@/lib/companies/display";
import { createAdminClient } from "@/lib/supabase/admin";

export interface SupplierStats {
  /** Display name: fantasy name, else legal name. */
  name: string;
  legalName: string;
  /** "City, ST" */
  town: string | null;
  bagsYearAll: number;
  contractsYearAll: number;
  bagsYearClients: number;
  contractsYearClients: number;
  bags3yClients: number;
  /** YYYY-MM-DD */
  lastVisit: string | null;
}

// Sales numbers for one supplier (RPC trip_supplier_stats). Commercial data: staff only.
export async function loadSupplierStats(companyId: string, clientIds: string[]): Promise<SupplierStats | null> {
  const admin = createAdminClient();
  const { data: company, error: companyError } = await admin
    .from("companies")
    .select("name, fantasy_name, city, state")
    .eq("id", companyId)
    .maybeSingle();
  if (companyError) throw new Error(`Supplier lookup failed: ${companyError.message}`);
  if (!company) return null;

  const { data, error } = await admin.rpc("trip_supplier_stats", { p_company_id: companyId, p_client_ids: clientIds });
  if (error) throw new Error(`Supplier stats failed: ${error.message}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r: any = (Array.isArray(data) ? data[0] : data) ?? {};

  return {
    name: companyDisplayName(company.name, company.fantasy_name),
    legalName: company.name,
    town: company.city && company.state ? `${company.city}, ${company.state}` : (company.city ?? company.state ?? null),
    bagsYearAll: Number(r.bags_year_all ?? 0),
    contractsYearAll: Number(r.contracts_year_all ?? 0),
    bagsYearClients: Number(r.bags_year_clients ?? 0),
    contractsYearClients: Number(r.contracts_year_clients ?? 0),
    bags3yClients: Number(r.bags_3y_clients ?? 0),
    lastVisit: r.last_visit ?? null,
  };
}
