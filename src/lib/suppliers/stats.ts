import { companyDisplayName } from "@/lib/companies/display";
import { sameCompanyOffices } from "@/lib/companies/offices";
import { createAdminClient } from "@/lib/supabase/admin";

export interface SupplierStats {
  /** Display name: fantasy name, else legal name. */
  name: string;
  town: string | null;
  state: string | null;
  bagsYearAll: number;
  contractsYearAll: number;
  bagsYearClients: number;
  contractsYearClients: number;
  bags3yClients: number;
  /** YYYY-MM-DD */
  lastVisit: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StatsRow = Record<string, any>;

/**
 * Sales numbers for one supplier (RPC trip_supplier_stats, once per office). Commercial data: staff only.
 * sys has one company per office and books a contract on any of them (Cooxupé's sit on its Santos office),
 * so the numbers are the whole company's: every office's added up, and the latest visit to any of them.
 * The name and town are the visited office's.
 */
export async function loadSupplierStats(companyId: string, clientIds: string[]): Promise<SupplierStats | null> {
  const offices = await sameCompanyOffices(companyId);
  if (offices.length === 0) return null;
  const visited = offices[0];

  const admin = createAdminClient();
  const rows: StatsRow[] = await Promise.all(
    offices.map(async (o) => {
      const { data, error } = await admin.rpc("trip_supplier_stats", { p_company_id: o.id, p_client_ids: clientIds });
      if (error) throw new Error(`Supplier stats failed: ${error.message}`);
      return (Array.isArray(data) ? data[0] : data) ?? {};
    }),
  );
  const sum = (key: string) => rows.reduce((total, r) => total + Number(r[key] ?? 0), 0);
  const visits = rows.map((r) => r.last_visit as string | null | undefined).filter((d): d is string => !!d).sort();

  return {
    name: companyDisplayName(visited.name, visited.fantasyName),
    town: visited.city ?? null,
    state: visited.state ?? null,
    bagsYearAll: sum("bags_year_all"),
    contractsYearAll: sum("contracts_year_all"),
    bagsYearClients: sum("bags_year_clients"),
    contractsYearClients: sum("contracts_year_clients"),
    bags3yClients: sum("bags_3y_clients"),
    lastVisit: visits.at(-1) ?? null,
  };
}
