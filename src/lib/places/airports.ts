import type { LatLng } from "@/lib/routing/google";
import { haversineKm } from "@/lib/routing/point-key";
import type { TextHit } from "./text-search";
import data from "./airports.json";

// Every airport with scheduled flights and an IATA code (OurAirports, public domain; rebuilt by
// scripts/build-airports.mjs). Server-only: it's 300 KB. Google's text search can miss an airport by its town
// ("Uberlandia airport": its name is Ten. Cel. Aviador César Bombonato), and has no "near here" for a flight.

type Row = [iata: string, name: string, town: string, country: string, region: string, lat: number, lng: number, aka: string];
const ROWS = data as Row[];

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Words that say it's an airport, not which.
const NOISE = new Set(["airport", "airports", "aeroporto", "aeropuerto", "aeroport", "flughafen", "luchthaven", "international", "internacional", "intl", "int", "de", "do", "da", "of", "the"]);
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter((w) => w && !NOISE.has(w));

const INDEX = ROWS.map((r) => ({ row: r, words: words(`${r[1]} ${r[2]} ${r[7]}`), town: fold(r[2]) }));

/** "Uberlândia Airport (UDI)": its town first, which is how people know it, then the code. */
function nameOf(r: Row): string {
  const [iata, name, town] = r;
  return fold(name).includes(fold(town)) || !town ? `${name} (${iata})` : `${town} – ${name} (${iata})`;
}

function hitOf(r: Row, near: LatLng | null): TextHit {
  const [iata, , town, country, region, lat, lng] = r;
  const km = near ? Math.round(haversineKm(near, { lat, lng })) : null;
  return {
    placeId: `iata:${iata}`,
    name: nameOf(r),
    address: [iata, [town, country === "BR" ? region : country].filter(Boolean).join(", "), km != null ? `${km.toLocaleString("en-US")} km away` : null]
      .filter(Boolean)
      .join(" · "),
    lat,
    lng,
    rating: null,
    ratingCount: 0,
    town: town || null,
    types: ["airport"],
    hours: null,
  };
}

/**
 * Airports by code, town or name: "UDI", "Uberlandia airport", "guarulhos". Each word typed must start a word of
 * the airport's name or town. The code first, then a town that starts with what was typed, then the nearest.
 * Only "airport" typed: the nearest ones.
 */
export function searchAirports(query: string, near: LatLng | null, limit = 6): TextHit[] {
  const code = query.trim().toUpperCase();
  const typed = words(query);
  if (!typed.length) return near ? nearbyAirports(near, limit) : [];
  const scored: { row: Row; score: number; km: number }[] = [];
  for (const a of INDEX) {
    const isCode = /^[A-Z]{3}$/.test(code) && a.row[0] === code;
    if (!isCode && !typed.every((t) => a.words.some((w) => w.startsWith(t)))) continue;
    const km = near ? haversineKm(near, { lat: a.row[5], lng: a.row[6] }) : 0;
    const score = (isCode ? 100 : 0) + (a.town.startsWith(typed.join(" ")) ? 20 : 0) + (a.row[3] === "BR" ? 5 : 0);
    scored.push({ row: a.row, score, km });
  }
  return scored
    .sort((x, y) => y.score - x.score || x.km - y.km)
    .slice(0, limit)
    .map((s) => hitOf(s.row, near));
}

/** The airports with scheduled flights nearest a point, within `maxKm`. */
export function nearbyAirports(near: LatLng, limit = 5, maxKm = 500): TextHit[] {
  return ROWS.map((row) => ({ row, km: haversineKm(near, { lat: row[5], lng: row[6] }) }))
    .filter((a) => a.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map((a) => hitOf(a.row, near));
}

/** Ours first; Google's after, less any within 5 km of one of ours (the same airport by another name). */
export function mergeAirportHits(ours: TextHit[], google: TextHit[]): TextHit[] {
  return [...ours, ...google.filter((g) => !ours.some((o) => haversineKm(o, g) < 5))];
}
