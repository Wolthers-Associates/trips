import type { LatLng } from "@/lib/routing/google";
import { logPlacesFailure } from "./log";
import type { PlaceHit } from "./rank";
import { parsePeriods } from "./hours";

const TEXT_URL = "https://places.googleapis.com/v1/places:searchText";
const FIELD_MASK =
  "places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.addressComponents,places.types,places.regularOpeningHours";

/** `zone`: the IANA zone where the place is, added by the server action (tz-lookup stays off the client). */
export type TextHit = PlaceHit & { town: string | null; types?: string[]; zone?: string | null };

/** A search for a flight's airports or a train's stations. */
export type TransportKind = "airport" | "station";
const INCLUDED_TYPE: Record<TransportKind, string> = { airport: "airport", station: "train_station" };

type Component = { longText?: string; types?: string[] };

/** The place's town from Google's address parts: its locality, else its município. */
export function townOf(components: Component[] | undefined): string | null {
  const find = (type: string) => components?.find((c) => c.types?.includes(type))?.longText;
  return find("locality") ?? find("administrative_area_level_2") ?? null;
}

// Google Places (New) text search: any hotel, town, address, airport or station by name. Server-only.
// Throws PLACES_FAILED when Google doesn't answer, so the panel can say so.
export async function searchPlacesText(
  query: string,
  opts: { lodging: boolean; bias: LatLng | null; kind?: TransportKind },
): Promise<TextHit[]> {
  const body: Record<string, unknown> = { textQuery: query, languageCode: "pt-BR", regionCode: "BR", pageSize: 10 };
  if (opts.lodging) body.includedType = "lodging";
  else if (opts.kind) body.includedType = INCLUDED_TYPE[opts.kind];
  if (opts.bias) body.locationBias = { circle: { center: { latitude: opts.bias.lat, longitude: opts.bias.lng }, radius: 50_000 } };
  let json: { places?: Record<string, any>[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    const res = await fetch(TEXT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_MAPS_SERVER_KEY ?? "",
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      await logPlacesFailure("Places text search", res);
      throw new Error("PLACES_FAILED");
    }
    json = await res.json();
  } catch (e) {
    if (e instanceof Error && e.message !== "PLACES_FAILED") await logPlacesFailure("Places text search", e);
    throw new Error("PLACES_FAILED");
  }
  return (json.places ?? [])
    .filter((p) => typeof p.location?.latitude === "number" && typeof p.location?.longitude === "number")
    .map((p) => ({
      placeId: p.id,
      name: p.displayName?.text ?? "",
      address: p.formattedAddress ?? "",
      lat: p.location.latitude,
      lng: p.location.longitude,
      rating: p.rating ?? null,
      ratingCount: p.userRatingCount ?? 0,
      town: townOf(p.addressComponents),
      types: Array.isArray(p.types) ? p.types : [],
      hours: parsePeriods(p.regularOpeningHours),
    }));
}
