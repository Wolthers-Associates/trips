import type { LatLng } from "@/lib/routing/google";
import { haversineKm } from "@/lib/routing/point-key";

export interface PlaceHit {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating: number | null;
  ratingCount: number;
}

export type RankedPlace = PlaceHit & { usedCount: number; distanceKm: number };

// Places Wolthers has stayed or eaten at before come first, then the best
// rated, then the closest.
export function rankPlaces(hits: PlaceHit[], usedCounts: Record<string, number>, near: LatLng): RankedPlace[] {
  return hits
    .map((h) => ({ ...h, usedCount: usedCounts[h.placeId] ?? 0, distanceKm: haversineKm(near, h) }))
    .sort(
      (a, b) =>
        b.usedCount - a.usedCount ||
        (b.rating ?? -1) - (a.rating ?? -1) ||
        a.distanceKm - b.distanceKm,
    );
}
