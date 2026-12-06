import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sameCompanyOffices } from "@/lib/companies/offices";

/**
 * sys's estimate source for a visited company: the first office, in sameCompanyOffices order (the visited office,
 * then the company's other offices), that has one. So Cooxupé Santos finds Cooxupé's. Null if none; never creates one.
 */
export async function estimateSourceFor(companyId: string): Promise<{ id: string; name: string } | null> {
  const officeIds = (await sameCompanyOffices(companyId)).map((o) => o.id);
  if (officeIds.length === 0) return null;
  const { data, error } = await createAdminClient().from("bi_estimate_sources").select("id, name, company_id").in("company_id", officeIds);
  if (error) throw new Error(`Estimate sources read failed: ${error.message}`);
  const sources = (data ?? []) as { id: string; name: string; company_id: string }[];
  for (const id of officeIds) {
    const source = sources.find((s) => s.company_id === id);
    if (source) return { id: source.id, name: source.name };
  }
  return null;
}
