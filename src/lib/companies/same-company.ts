import type { CompanyHit } from "./search";

// Client-safe: no server imports. sys stores one company per office or warehouse, so "the same company"
// is decided by the brand word, the first word of the trading name.

const GENERIC = new Set(["coop", "cooperativa", "fazenda", "sitio", "cafe", "comercial", "exportadora"]);

const words = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** The normalised first word of the trading name (fantasy name, else name), or null when generic or under 3 letters. */
export function brandWord(name: string, fantasyName: string | null): string | null {
  const first = words(fantasyName?.trim() ? fantasyName : name)[0];
  if (!first || first.length < 3 || GENERIC.has(first)) return null;
  return first;
}

/** True when the brand is a whole word of the company's name or fantasy name. */
export function sameCompany(brand: string | null, name: string, fantasyName: string | null): boolean {
  if (!brand) return false;
  return words(name).includes(brand) || words(fantasyName ?? "").includes(brand);
}

export interface CompanyGroup {
  key: string;
  label: string;
  offices: CompanyHit[];
}

const trading = (h: CompanyHit) => (h.fantasyName?.trim() ? h.fantasyName.trim() : h.name);

/** One group per company, in the order its first office appears; offices sorted by town, label = shortest trading name. */
export function groupHits(hits: CompanyHit[]): CompanyGroup[] {
  const taken = new Set<string>();
  const groups: CompanyGroup[] = [];
  for (const hit of hits) {
    if (taken.has(hit.id)) continue;
    const brand = brandWord(hit.name, hit.fantasyName);
    const offices = brand
      ? hits.filter((o) => !taken.has(o.id) && (o.id === hit.id || sameCompany(brand, o.name, o.fantasyName)))
      : [hit];
    for (const o of offices) taken.add(o.id);
    offices.sort((a, b) => (a.city ?? "￿").localeCompare(b.city ?? "￿"));
    const label = offices.map(trading).reduce((s, n) => (n.length < s.length ? n : s));
    groups.push({ key: brand ?? `id:${hit.id}`, label, offices });
  }
  return groups;
}
