import type { LatLng } from "./google";

// Cache key for a point: 4 decimals is ~11 m, enough to reuse a leg.
export const legCacheKey = (p: LatLng) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
export const legKey = (from: LatLng, to: LatLng) => `${legCacheKey(from)}>${legCacheKey(to)}`;

export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
