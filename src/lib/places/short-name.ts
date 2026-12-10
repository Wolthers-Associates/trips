import { haversineKm } from "@/lib/routing/point-key";

// Short names for the calendar: Google's names are long ("Aeroporto Internacional de São Paulo/Guarulhos–
// Governador André Franco Montoro", "Tivoli Mofarrej São Paulo Hotel"), and a block on a phone has room for a
// word or two. The full name stays as the block's place.

type Airport = readonly [code: string, lat: number, lng: number];

// Brazil (the big ones, and those near the coffee regions), then hubs a trip is likely to fly through.
const AIRPORTS: readonly Airport[] = [
  ["GRU", -23.4356, -46.4731], ["CGH", -23.6261, -46.6564], ["VCP", -23.0074, -47.1345], ["GIG", -22.809, -43.2506],
  ["SDU", -22.9105, -43.1631], ["CNF", -19.6244, -43.9719], ["PLU", -19.8512, -43.9506], ["BSB", -15.8697, -47.9208],
  ["CWB", -25.5285, -49.1758], ["POA", -29.9944, -51.1714], ["SSA", -12.9086, -38.3225], ["REC", -8.1265, -34.9236],
  ["FOR", -3.7763, -38.5326], ["VIX", -20.2581, -40.2864], ["UDI", -18.8836, -48.2253], ["RAO", -21.1364, -47.7767],
  ["SJP", -20.8166, -49.4065], ["MOC", -16.7069, -43.8189], ["VAG", -21.5901, -45.4733], ["POO", -21.843, -46.5679],
  ["UBA", -19.7647, -47.9661], ["FRC", -20.5922, -47.3829], ["JDF", -21.7915, -43.3868], ["IZA", -21.5131, -43.1731],
  ["GVR", -18.8952, -41.9822], ["IPN", -19.4707, -42.4876], ["MII", -22.1969, -49.9264], ["JTC", -22.1578, -49.0683],
  ["PPB", -22.1751, -51.4246], ["LDB", -23.3336, -51.1301], ["MGF", -23.4794, -52.0122], ["CGB", -15.6529, -56.1167],
  ["GYN", -16.632, -49.2207], ["VDC", -14.8628, -40.8631], ["BPS", -16.4386, -39.0809], ["IOS", -14.816, -39.0332],
  ["FLN", -27.6703, -48.5525], ["NVT", -26.88, -48.6514], ["MAO", -3.0386, -60.0497], ["BEL", -1.3793, -48.4763],
  ["NAT", -5.7681, -35.3761], ["MCZ", -9.5108, -35.7917], ["AJU", -10.984, -37.0703], ["JPA", -7.1484, -34.9506],
  ["THE", -5.0599, -42.8235], ["SLZ", -2.5854, -44.2341], ["PMW", -10.2915, -48.357], ["CGR", -20.4687, -54.6725],
  ["PVH", -8.7093, -63.9023],
  ["AMS", 52.3105, 4.7683], ["LHR", 51.47, -0.4543], ["FRA", 50.0379, 8.5622], ["CDG", 49.0097, 2.5479],
  ["MAD", 40.4983, -3.5676], ["LIS", 38.7742, -9.1342], ["BRU", 50.901, 4.4844], ["HAM", 53.6304, 9.9882],
  ["MUC", 48.3538, 11.7861], ["ZRH", 47.4582, 8.5555], ["GVA", 46.2381, 6.109], ["FCO", 41.8003, 12.2389],
  ["MXP", 45.6306, 8.7281], ["TRS", 45.8275, 13.4722], ["CPH", 55.618, 12.6508], ["OSL", 60.1976, 11.1004],
  ["ARN", 59.6498, 17.9238], ["HEL", 60.3172, 24.9633], ["IST", 41.2753, 28.7519], ["DXB", 25.2532, 55.3657],
  ["JFK", 40.6413, -73.7781], ["MIA", 25.7959, -80.287], ["ORD", 41.9742, -87.9073], ["LAX", 33.9416, -118.4085],
  ["SFO", 37.6213, -122.379], ["YYZ", 43.6777, -79.6248], ["MEX", 19.4361, -99.0719], ["PTY", 9.0714, -79.3835],
  ["BOG", 4.7016, -74.1469], ["LIM", -12.0219, -77.1143], ["SCL", -33.393, -70.7858], ["EZE", -34.8222, -58.5358],
  ["SAL", 13.4409, -89.0557], ["GUA", 14.5833, -90.5275], ["SJO", 9.9939, -84.2088], ["ADD", 8.9779, 38.7993],
  ["NBO", -1.3192, 36.9278], ["NRT", 35.772, 140.3929], ["HND", 35.5494, 139.7798], ["ICN", 37.4602, 126.4407],
  ["SIN", 1.3644, 103.9915], ["HKG", 22.308, 113.9185], ["PEK", 40.0799, 116.6031], ["PVG", 31.1443, 121.8083],
  ["SYD", -33.9399, 151.1753], ["HAN", 21.2212, 105.8072], ["SGN", 10.8188, 106.652],
];

// Within this of an airport's point counts as that airport (terminals, car parks, the odd Google pin).
const AIRPORT_KM = 6;

export type NamedPlace = { name: string; lat: number; lng: number; town?: string | null; types?: string[] | null };

const isHotel = (p: NamedPlace) =>
  !!p.types?.some((t) => t === "lodging" || t === "hotel" || t === "resort_hotel" || t === "inn" || t === "motel") ||
  /^(hotel|pousada|hostel|resort)\b/i.test(p.name.trim());

const isAirport = (p: NamedPlace) =>
  !!p.types?.some((t) => t === "airport" || t === "international_airport") ||
  /(^|\s)(aeroporto|aeropuerto|aéroport|airport|flughafen|luchthaven)(\s|$)/i.test(p.name.trim());

/** The code of the airport a place is at, when it's an airport this knows. */
export function airportCode(p: NamedPlace): string | null {
  if (isHotel(p) || !isAirport(p)) return null;
  // Picked from our airport list: "Uberlândia – Ten. Cel. … Airport (UDI)".
  const named = /\(([A-Z]{3})\)$/.exec(p.name.trim());
  if (named) return named[1];
  let best: { code: string; km: number } | null = null;
  for (const [code, lat, lng] of AIRPORTS) {
    const km = haversineKm({ lat: p.lat, lng: p.lng }, { lat, lng });
    if (km <= AIRPORT_KM && (!best || km < best.km)) best = { code, km };
  }
  return best?.code ?? null;
}

const CONNECTOR = /^(de|do|da|dos|das|e|of|the|and|&)$/i;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Words that say what it is, not which: dropped, except a leading Hotel when one word would be all that's left.
const GENERIC = /\b(hotéis|hoteis|by|aeroporto|airport|centro|center|downtown)\b/gi;

/**
 * A hotel by its main name: "Tivoli Mofarrej São Paulo" is Tivoli Mofarrej, "Hotel Fazenda Recanto - Guaxupé"
 * is Fazenda Recanto, "Pullman Guarulhos Aeroporto" is Pullman. At most two words that name it.
 */
export function hotelName(name: string, town?: string | null): string {
  let s = name.split(/\s+[-–|•·]\s+|,\s*|\s+\(/)[0];
  if (town) s = s.replace(new RegExp(`\\s*\\b${escape(town)}\\b.*$`, "i"), "");
  s = s.replace(GENERIC, " ").replace(/\s+hotel\b/gi, " ").replace(/\s+/g, " ").trim();
  if (/^hotel\s+\S+\s+\S+/i.test(s)) s = s.replace(/^hotel\s+/i, "");
  // Two words that name it, with any "de", "da", "of" between them: Grand Mercure, Pousada da Serra.
  const words = s.split(" ").filter(Boolean);
  const kept: string[] = [];
  let named = 0;
  for (const w of words) {
    if (named === 2) break;
    kept.push(w);
    if (!CONNECTOR.test(w)) named++;
  }
  while (kept.length && CONNECTOR.test(kept[kept.length - 1])) kept.pop();
  const short = kept.join(" ");
  return short.length >= 2 ? short : name.trim();
}

/** What a block at this place is called: an airport's code, a hotel's main name, else the place's name. */
export function shortPlaceName(p: NamedPlace): string {
  const code = airportCode(p);
  if (code) return code;
  if (isHotel(p)) return hotelName(p.name, p.town);
  return p.name.trim();
}
