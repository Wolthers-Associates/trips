// Thin client for Google's Routes API. Server-only: uses GOOGLE_MAPS_SERVER_KEY.
export type LatLng = { lat: number; lng: number };
export type RouteStep = { distanceM: number; instruction: string };
export type RouteAlt = { distanceM: number; durationS: number; polyline: string; steps: RouteStep[] };
export type Leg = { distanceM: number; durationS: number; roadNames: string[]; polyline: string; isEstimate: boolean };

const ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
const MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";

const seconds = (d: string | undefined) => (d ? Number(d.replace("s", "")) : 0);
const waypoint = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });

async function post(url: string, fieldMask: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_MAPS_SERVER_KEY ?? "",
      "X-Goog-FieldMask": fieldMask,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Google Routes ${res.status}`);
  return res.json();
}

// Alternatives are only returned without intermediate waypoints, so every
// drive is requested as its own origin → destination leg.
export async function computeAlternatives(from: LatLng, to: LatLng, mode: "DRIVE" | "WALK" = "DRIVE"): Promise<RouteAlt[]> {
  // Routes refuses a routing preference and alternatives for walking.
  const json = await post(
    ROUTES_URL,
    "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction.instructions",
    {
      origin: waypoint(from),
      destination: waypoint(to),
      travelMode: mode,
      ...(mode === "DRIVE" ? { routingPreference: "TRAFFIC_UNAWARE", computeAlternativeRoutes: true } : {}),
      languageCode: "pt-BR",
      regionCode: "BR",
      units: "METRIC",
    },
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (json.routes ?? []).map((r: any) => ({
    distanceM: r.distanceMeters ?? 0,
    durationS: seconds(r.duration),
    polyline: r.polyline?.encodedPolyline ?? "",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    steps: (r.legs ?? []).flatMap((leg: any) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (leg.steps ?? []).map((s: any) => ({
        distanceM: s.distanceMeters ?? 0,
        instruction: s.navigationInstruction?.instructions ?? "",
      })),
    ),
  }));
}

// Driving seconds between every pair of points, used only to order visits.
export async function computeDurationMatrix(points: LatLng[]): Promise<number[][]> {
  const json = await post(MATRIX_URL, "originIndex,destinationIndex,duration,condition", {
    origins: points.map((p) => ({ waypoint: waypoint(p) })),
    destinations: points.map((p) => ({ waypoint: waypoint(p) })),
    travelMode: "DRIVE",
    routingPreference: "TRAFFIC_UNAWARE",
  });
  const matrix = points.map((_, i) => points.map((__, j) => (i === j ? 0 : Infinity)));
  for (const el of json ?? []) {
    if (el.condition === "ROUTE_EXISTS" && el.originIndex !== el.destinationIndex) {
      matrix[el.originIndex][el.destinationIndex] = seconds(el.duration);
    }
  }
  return matrix;
}
