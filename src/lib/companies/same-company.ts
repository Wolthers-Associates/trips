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

/**
 * One group per company, independent of result order. Each hit joins the candidate brand (a brand word of any hit)
 * that it matches and that matches the most hits; ties go to the brand whose first match comes earliest.
 * Groups are ordered by their first office's position; offices sorted by town; label = shortest trading name.
 */
export function groupHits(hits: CompanyHit[]): CompanyGroup[] {
  const brands = [...new Set(hits.map((h) => brandWord(h.name, h.fantasyName)).filter((b): b is string => !!b))];
  const matches = new Map(
    brands.map((b) => [b, hits.map((h, i) => (sameCompany(b, h.name, h.fantasyName) ? i : -1)).filter((i) => i >= 0)]),
  );
  const groups = new Map<string, CompanyGroup>();
  for (const hit of hits) {
    let best: string | null = null;
    for (const b of brands) {
      if (!sameCompany(b, hit.name, hit.fantasyName)) continue;
      const m = matches.get(b)!;
      const cur = best ? matches.get(best)! : null;
      if (!cur || m.length > cur.length || (m.length === cur.length && m[0] < cur[0])) best = b;
    }
    const key = best ?? `id:${hit.id}`;
    const g = groups.get(key);
    if (g) g.offices.push(hit);
    else groups.set(key, { key, label: "", offices: [hit] });
  }
  return [...groups.values()].map((g) => {
    const offices = [...g.offices].sort((a, b) => (a.city ?? "\uffff").localeCompare(b.city ?? "\uffff"));
    return { ...g, offices, label: offices.map(trading).reduce((s, n) => (n.length < s.length ? n : s)) };
  });
}
