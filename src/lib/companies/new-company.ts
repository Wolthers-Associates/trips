// Client-safe: the short forms for a new company and a new site, made here instead of in sys (Daniel,
// 2026-12-08: "it's the same supabase, so just add new fields for a simple creation"). Same rows sys makes:
// see src/lib/internal-market/new-company.ts in the sys repo.

import { ADDRESS_LIMITS, type AddressForm } from "./address";

/** Who the new company is to us: a supplier we visit, or a buyer (a client). */
export type CompanyRole = "supplier" | "buyer";

/** sys's trading_roles for each: always a real array, never a JSON string. */
export const TRADING_ROLES: Record<CompanyRole, string[]> = { supplier: ["seller"], buyer: ["buyer"] };

export interface NewCompanyForm extends AddressForm {
  name: string;
  fantasyName: string;
  role: CompanyRole;
}

export interface NewSiteForm extends AddressForm {
  name: string;
  /** Optional map pin, as Google Maps copies it: "-21.31, -46.73". For a farm with no street. */
  pin: string;
}

export const NAME_LIMIT = 200;

export const emptyAddress = (): AddressForm => ({ street: "", number: "", area: "", zip: "", town: "", state: "", country: "" });

/**
 * Every field as trimmed text (whatever the browser sent), a state code in capitals ("mg" → "MG"), and Brazil
 * written as sys writes it ("Brasil", "brazil" → "Brazil").
 */
export function cleanAddress<T extends AddressForm>(f: T): T {
  const out = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === "role" ? v : String(v ?? "").trim()])) as T;
  if (/^[a-z]{2}$/i.test(out.state)) out.state = out.state.toUpperCase();
  if (/^bra[sz]il$/i.test(out.country)) out.country = "Brazil";
  return out;
}

/** The first thing wrong with an address and its name, as an action error code; null when it can be saved. */
export function addressProblem(f: AddressForm & { name: string }): string | null {
  if (!f.name) return "NEEDS_NAME";
  if (f.name.length > NAME_LIMIT) return "ADDRESS_TOO_LONG";
  if (!f.town) return "ADDRESS_NEEDS_TOWN";
  if ((Object.keys(ADDRESS_LIMITS) as (keyof AddressForm)[]).some((k) => f[k].length > ADDRESS_LIMITS[k])) return "ADDRESS_TOO_LONG";
  return null;
}

/** "-21.31, -46.73" (or with a space, or "lat lng") as a point; null when it isn't one. */
export function parsePin(pin: string): { lat: number; lng: number } | null {
  const m = pin.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Straight-line distance in km between two points. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** How far from its town a site's pin may be: a farm can lie well outside town, a swapped pin can't. */
export const PIN_MAX_KM = 60;

export const plain = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Whether a company already in sys is the one being made: the same name (legal or trading, either way round,
 * accents and case ignored) in the same town. The same name in another town is another office: allowed.
 */
export function sameAsNew(
  existing: { name: string; fantasyName: string | null; city: string | null },
  made: { name: string; fantasyName: string; town: string },
): boolean {
  if (plain(existing.city) !== plain(made.town)) return false;
  const theirs = [plain(existing.name), plain(existing.fantasyName)].filter(Boolean);
  const ours = [plain(made.name), plain(made.fantasyName)].filter(Boolean);
  return ours.some((n) => theirs.includes(n));
}
