import { createAdminClient } from "@/lib/supabase/admin";
import { streetLine, STREET_COLUMNS } from "./address";
import { brandWord, sameCompany } from "./same-company";
import { searchCompanies, type CompanyHit } from "./search";

/**
 * The visited office first, then the company's other offices (sys has one company per office). [] if not found.
 * An individual (a person) has no other offices, and is never another company's office.
 */
export async function sameCompanyOffices(companyId: string): Promise<CompanyHit[]> {
  const { data: c, error } = await createAdminClient()
    .from("companies")
    .select(`id, name, fantasy_name, city, state, address, ${STREET_COLUMNS}, latitude, longitude, person_type`)
    .eq("id", companyId)
    .maybeSingle();
  if (error) throw new Error(`Company lookup failed: ${error.message}`);
  if (!c) return [];

  const visited: CompanyHit = {
    id: c.id,
    name: c.name,
    fantasyName: c.fantasy_name ?? null,
    city: c.city ?? null,
    state: c.state ?? null,
    country: null,
    address: streetLine(c),
    lat: c.latitude ?? null,
    lng: c.longitude ?? null,
    individual: c.person_type === "F",
  };
  const brand = visited.individual ? null : brandWord(visited.name, visited.fantasyName);
  if (!brand) return [visited];

  const hits = await searchCompanies(brand, "any", 50);
  const others = hits.filter((h) => h.id !== visited.id && !h.individual && sameCompany(brand, h.name, h.fantasyName));
  return [visited, ...others.filter((h, i) => others.findIndex((o) => o.id === h.id) === i)];
}
