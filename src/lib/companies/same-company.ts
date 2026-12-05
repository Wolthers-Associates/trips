import type { CompanyHit } from "./search";

// Client-safe: no server imports. sys stores one company per office or warehouse, so "the same company"
// is decided by the brand word, the first word of the trading name.

// First words that name a kind of business, a place or a common word, not a company. Measured on sys's
// active companies: each of these opened false "other offices" between unrelated companies.
const GENERIC = new Set([
  "coop", "cooperativa", "fazenda", "sitio", "cafe", "comercial", "exportadora",
  "faz", "fazendas", "exp", "sta", "sto", "santa", "santo", "sao", "armazem", "armazens",
  "agro", "agrop", "agropecuaria", "agricola", "coffee", "coffees", "trading", "minas", "alto", "tres", "cerrado",
  "brazil", "brasil", "grupo", "cia", "produtores", "associacao", "cafes", "cafeeira", "comercio", "nova", "monte", "bom", "boa",
]);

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

/**
 * True when the brand is a whole word of the company's name or fantasy name, and the company has no brand
 * word of its own that differs ("Carpec Cooxupé" is Carpec, not Cooxupé; "Armazém Cooxupé" is Cooxupé).
 */
export function sameCompany(brand: string | null, name: string, fantasyName: string | null): boolean {
  if (!brand) return false;
  const own = brandWord(name, fantasyName);
  if (own && own !== brand) return false;
  return words(name).includes(brand) || words(fantasyName ?? "").includes(brand);
}

export interface CompanyGroup {
  key: string;
  label: string;
  offices: CompanyHit[];
}

const trading = (h: CompanyHit) => (h.fantasyName?.trim() ? h.fantasyName.trim() : h.name);

const byTown = (a: CompanyHit, b: CompanyHit) => {
  const [x, y] = [a.city?.trim() || null, b.city?.trim() || null];
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  return x.localeCompare(y, "pt");
};

/**
 * One group per company, independent of result order. A hit with its own brand word joins that brand's group.
 * A hit without one (a generic first word) joins the brand it matches that matches the most hits, ties going to
 * the brand whose first matching hit comes earliest; else it stands alone. Individuals always stand alone.
 * Groups are ordered by their first office's position; offices sorted by town; label = shortest trading name.
 */
export function groupHits(hits: CompanyHit[]): CompanyGroup[] {
  const own = hits.map((h) => (h.individual ? null : brandWord(h.name, h.fantasyName)));
  const brands = [...new Set(own.filter((b): b is string => !!b))];
  const matches = new Map(
    brands.map((b) => [b, hits.map((h, i) => (!h.individual && sameCompany(b, h.name, h.fantasyName) ? i : -1)).filter((i) => i >= 0)]),
  );
  const groups = new Map<string, CompanyGroup>();
  hits.forEach((hit, i) => {
    let best: string | null = own[i];
    if (!best && !hit.individual) {
      for (const b of brands) {
        if (!sameCompany(b, hit.name, hit.fantasyName)) continue;
        const m = matches.get(b)!;
        const cur = best ? matches.get(best)! : null;
        if (!cur || m.length > cur.length || (m.length === cur.length && m[0] < cur[0])) best = b;
      }
    }
    const key = best ?? `id:${hit.id}`;
    const g = groups.get(key);
    if (g) g.offices.push(hit);
    else groups.set(key, { key, label: "", offices: [hit] });
  });
  return [...groups.values()].map((g) => {
    const offices = [...g.offices].sort(byTown);
    return { ...g, offices, label: offices.map(trading).reduce((s, n) => (n.length < s.length ? n : s)) };
  });
}
