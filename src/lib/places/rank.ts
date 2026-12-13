import type { LatLng } from "@/lib/routing/google";
import { haversineKm } from "@/lib/routing/point-key";
import type { Period } from "./hours";

export interface PlaceHit {
  placeId: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating: number | null;
  ratingCount: number;
  /** Regular opening hours, when Google has them. */
  hours?: Period[] | null;
  /** The town the place is in, from Google's address parts. */
  town?: string | null;
}

/** `closed`: why it's usually shut at the meal's time ("Closed Sundays"), for a restaurant found by name. */
export type RankedPlace = PlaceHit & { usedCount: number; distanceKm: number; closed?: string | null };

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
