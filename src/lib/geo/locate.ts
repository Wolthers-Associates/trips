import { createAdminClient } from "@/lib/supabase/admin";
import type { CompanyHit } from "@/lib/companies/search";

export type Located = { lat: number; lng: number; town: string | null; precision: "address" | "city" };

const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";

export async function geocode(query: string): Promise<{ lat: number; lng: number } | null> {
  const url = `${GEOCODE_URL}?address=${encodeURIComponent(query)}&region=br&key=${process.env.GOOGLE_MAPS_SERVER_KEY ?? ""}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const location = json.status === "OK" ? json.results?.[0]?.geometry?.location : null;
    return location ? { lat: location.lat, lng: location.lng } : null;
  } catch {
    return null;
  }
}

// Where a visit happens, in order of trust: a chosen (or headquarters) site,
// the company's stored point, its geocoded street address (saved back to sys
// so it's looked up once), then its city centre (never saved: too coarse).
export async function locateCompany(c: CompanyHit, opts: { locationId?: string } = {}): Promise<Located | null> {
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

  if (c.address) {
    const point = await geocode([c.address, c.city, c.state, c.country ?? "Brasil"].filter(Boolean).join(", "));
    if (point) {
      await admin.from("companies").update({ latitude: point.lat, longitude: point.lng }).eq("id", c.id);
      return { ...point, town: c.city, precision: "address" };
    }
  }

  if (c.city) {
    const point = await geocode([c.city, c.state, "Brasil"].filter(Boolean).join(", "));
    if (point) return { ...point, town: c.city, precision: "city" };
  }

  return null;
}
