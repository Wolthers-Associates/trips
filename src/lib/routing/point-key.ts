import type { LatLng } from "./google";

// Cache key for a point: 4 decimals is ~11 m, enough to reuse a leg.
export const legCacheKey = (p: LatLng) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
export const legKey = (from: LatLng, to: LatLng) => `${legCacheKey(from)}>${legCacheKey(to)}`;
