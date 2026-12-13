import type { LatLng } from "@/lib/routing/google";
import { logPlacesFailure } from "./log";
import type { PlaceHit } from "./rank";
import { parsePeriods } from "./hours";
import { townOf } from "./text-search";

const NEARBY_URL = "https://places.googleapis.com/v1/places:searchNearby";
const KINDS = {
  hotel: { includedTypes: ["lodging"], radius: 15_000 },
  // A padaria or a café: Brazil's breakfast places.
  breakfast: { includedTypes: ["bakery", "cafe", "breakfast_restaurant", "coffee_shop"], radius: 8_000 },
  lunch: { includedTypes: ["restaurant"], radius: 8_000 },
  dinner: { includedTypes: ["restaurant"], radius: 8_000 },
} as const;

// Google Places (New) nearby search. Server-only: uses GOOGLE_MAPS_SERVER_KEY.
export async function searchPlaces(kind: keyof typeof KINDS, near: LatLng): Promise<PlaceHit[]> {
  const { includedTypes, radius } = KINDS[kind];
  try {
    const res = await fetch(NEARBY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_MAPS_SERVER_KEY ?? "",
        "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.regularOpeningHours,places.addressComponents",
      },
      body: JSON.stringify({
        includedTypes,
        maxResultCount: 10,
        languageCode: "pt-BR",
        locationRestriction: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius } },
      }),
    });
    if (!res.ok) {
      await logPlacesFailure("Places nearby search", res);
      return [];
    }
    const json = await res.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (json.places ?? []).map((p: any) => ({
      placeId: p.id,
      name: p.displayName?.text ?? "",
      address: p.formattedAddress ?? "",
      lat: p.location?.latitude,
      lng: p.location?.longitude,
      rating: p.rating ?? null,
      ratingCount: p.userRatingCount ?? 0,
      // A hotel's night is filed under its own town (the trips page's route), not where the day's drive ended.
      town: townOf(p.addressComponents),
      hours: parsePeriods(p.regularOpeningHours),
    }));
  } catch (e) {
    await logPlacesFailure("Places nearby search", e);
    return [];
  }
}
