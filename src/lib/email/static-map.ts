import type { TripView } from "@/lib/trips/types";

const BASE = "https://maps.googleapis.com/maps/api/staticmap";
const MAX_URL = 15_000;

// The route image for the email: each drive's road-following polyline, or,
// when that would exceed Google's URL limit, straight lines between stops.
export function buildStaticMapUrl(trip: TripView, apiKey: string): string {
  const coord = (p: { lat: number; lng: number }) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
  const stops = trip.items.filter((i) => i.kind === "visit" && i.place).map((i) => i.place!);
  // A flight or train: its two ends, and a thinner line between them along the great circle (Daniel, 2026-12-09).
  const legs = trip.items.filter((i) => (i.kind === "flight" || i.kind === "train") && i.place && i.toPlace);
  const legEnds = legs.flatMap((i) => [i.place!, i.toPlace!]);
  const hops = legs.map((i) => `weight:3|color:0x2D5A47aa|geodesic:true|${coord(i.place!)}|${coord(i.toPlace!)}`);
  const points = trip.startPlace ? [trip.startPlace, ...stops] : stops;

  const params = (paths: string[]) => {
    const q = new URLSearchParams({ size: "640x360", scale: "2", maptype: "roadmap" });
    if (trip.startPlace) q.append("markers", `color:0xB3261E|label:S|${coord(trip.startPlace)}`);
    if (stops.length) q.append("markers", `color:0x2D5A47|${stops.map(coord).join("|")}`);
    if (legEnds.length) q.append("markers", `color:0x2D5A47|${legEnds.map(coord).join("|")}`);
    paths.forEach((p) => q.append("path", p));
    q.append("key", apiKey);
    return `${BASE}?${q.toString()}`;
  };

  const encoded = trip.items
    .filter((i) => i.kind === "drive" && i.polyline)
    .map((i) => `weight:4|color:0x2D5A47ff|enc:${i.polyline}`);
  const detailed = params([...encoded, ...hops]);
  if (encoded.length && detailed.length <= MAX_URL) return detailed;

  return params([...(points.length > 1 ? [`weight:4|color:0x2D5A47ff|${points.map(coord).join("|")}`] : []), ...hops]);
}
