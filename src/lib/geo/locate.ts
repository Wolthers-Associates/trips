import { createAdminClient } from "@/lib/supabase/admin";
import type { CompanyHit } from "@/lib/companies/search";
import { companyDisplayName } from "@/lib/companies/display";
import { brandWord } from "@/lib/companies/same-company";
import { searchPlacesText } from "@/lib/places/text-search";

export type Located = { lat: number; lng: number; town: string | null; precision: "address" | "city" };

const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";

// `exact` means a street-level match Google is sure of; only those are worth saving to sys.
export async function geocode(query: string): Promise<{ lat: number; lng: number; exact: boolean } | null> {
  const url = `${GEOCODE_URL}?address=${encodeURIComponent(query)}&region=br&key=${process.env.GOOGLE_MAPS_SERVER_KEY ?? ""}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const best = json.status === "OK" ? json.results?.[0] : null;
    const location = best?.geometry?.location;
    if (!location) return null;
    const exact = !best.partial_match && ["ROOFTOP", "RANGE_INTERPOLATED"].includes(best.geometry.location_type);
    return { lat: location.lat, lng: location.lng, exact };
  } catch {
    return null;
  }
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const wordsOf = (s: string) => plain(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Places that are never a supplier's premises, whatever their name: "Hotel Cooxupé", "Prefeitura de Guaxupé". */
const NOT_A_SUPPLIER = new Set([
  "lodging", "hotel", "restaurant", "meal_takeaway", "bar", "cafe", "bakery", "gas_station", "city_hall",
  "local_government_office", "school", "hospital", "church", "place_of_worship", "tourist_attraction", "park",
]);

/**
 * The company itself on Google Places, found by name in its town: for an address Google can't pin to a spot,
 * like "Rod. BR 146, 100" (a highway and a number). Only a place in the same town counts, whose name has the
 * company's brand word (else every word of its name) as whole words, not a word of the town's own name, and
 * that isn't a hotel, a restaurant, a town hall and the like. Null when none does, or Places doesn't answer.
 * Never saved to sys: a wrong match would stick there. It stays on the trip's visit only.
 */
export async function placeOfCompany(
  c: { name: string; fantasyName: string | null; city: string | null; state: string | null },
  near: { lat: number; lng: number } | null,
): Promise<{ lat: number; lng: number } | null> {
  if (!c.city) return null;
  const display = companyDisplayName(c.name, c.fantasyName);
  const brand = brandWord(c.name, c.fantasyName);
  const marks = brand ? [brand] : wordsOf(display).filter((w) => w.length >= 3);
  const town = wordsOf(c.city);
  // "Guaxupé Café" in Guaxupé: its name can't be told from anything else in town.
  if (!marks.length || marks.some((w) => town.includes(w))) return null;
  try {
    const hits = await searchPlacesText([display, c.city, c.state].filter(Boolean).join(" "), { lodging: false, bias: near });
    const hit = hits.find((h) => {
      if (!h.town || plain(h.town) !== plain(c.city!)) return false;
      if (h.types?.some((t) => NOT_A_SUPPLIER.has(t))) return false;
      const name = wordsOf(h.name);
      return marks.every((w) => name.includes(w));
    });
    return hit ? { lat: hit.lat, lng: hit.lng } : null;
  } catch {
    return null;
  }
}

// Where a visit happens, in order of trust: a chosen (or headquarters) site, the company's stored point, its
// geocoded street address (saved back to sys, so it's looked up once), the company itself on Google Places in
// its town (not saved: see placeOfCompany), then its town centre (never saved: too coarse).
export async function locateCompany(c: Omit<CompanyHit, "individual">, opts: { locationId?: string } = {}): Promise<Located | null> {
  const admin = createAdminClient();

  const siteQuery = admin.from("company_locations").select("id, latitude, longitude, city, is_headquarters");
  const { data: sites } = await (opts.locationId
    ? siteQuery.eq("id", opts.locationId)
    : siteQuery.eq("company_id", c.id).eq("is_headquarters", true));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const site = (sites ?? []).find((s: any) => s.latitude != null && s.longitude != null);
  if (site) {
    return { lat: Number(site.latitude), lng: Number(site.longitude), town: site.city ?? c.city, precision: "address" };
  }

  if (c.lat != null && c.lng != null) return { lat: c.lat, lng: c.lng, town: c.city, precision: "address" };

  let rough: { lat: number; lng: number } | null = null;
  if (c.address) {
    const point = await geocode([c.address, c.city, c.state, c.country ?? "Brasil"].filter(Boolean).join(", "));
    if (point?.exact) {
      await admin.from("companies").update({ latitude: point.lat, longitude: point.lng }).eq("id", c.id);
      return { lat: point.lat, lng: point.lng, town: c.city, precision: "address" };
    }
    rough = point;
  }
  const found = await placeOfCompany(c, rough);
  if (found) return { lat: found.lat, lng: found.lng, town: c.city, precision: "address" };
  if (rough) return { lat: rough.lat, lng: rough.lng, town: c.city, precision: "city" };

  if (c.city) {
    const point = await geocode([c.city, c.state, "Brasil"].filter(Boolean).join(", "));
    if (point) return { lat: point.lat, lng: point.lng, town: c.city, precision: "city" };
  }

  return null;
}
