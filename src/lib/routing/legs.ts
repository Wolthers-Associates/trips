import { createAdminClient } from "@/lib/supabase/admin";
import { pickBestRoute } from "./best";
import { computeAlternatives, type LatLng, type Leg } from "./google";
import { haversineKm, legCacheKey } from "./point-key";
import { extractRoadNames, highwayShare } from "./roads";

export { legCacheKey } from "./point-key";

// When Google has no answer the plan still completes: straight line x1.35 at
// 70 km/h, flagged so the page can show it as an estimate. Never cached.
// A walk is straight line x1.3 at 4.8 km/h.
export type LegMode = "drive" | "walk";

export function estimateLeg(from: LatLng, to: LatLng, mode: LegMode = "drive"): Leg {
  const km = haversineKm(from, to) * (mode === "walk" ? 1.3 : 1.35);
  return { distanceM: Math.round(km * 1000), durationS: Math.round((km / (mode === "walk" ? 4.8 : 70)) * 3600), roadNames: [], polyline: "", isEstimate: true };
}

export async function getLeg(from: LatLng, to: LatLng, mode: LegMode = "drive"): Promise<Leg> {
  const admin = createAdminClient();
  const fromKey = mode === "walk" ? `walk:${legCacheKey(from)}` : legCacheKey(from);
  const toKey = legCacheKey(to);

  const { data: cached } = await admin
    .from("route_leg_cache")
    .select("distance_m, duration_s, road_names, polyline")
    .eq("from_key", fromKey)
    .eq("to_key", toKey)
    .maybeSingle();
  if (cached) {
    return {
      distanceM: cached.distance_m,
      durationS: cached.duration_s,
      roadNames: cached.road_names ?? [],
      polyline: cached.polyline,
      isEstimate: false,
    };
  }

  let best;
  try {
    best = pickBestRoute(await computeAlternatives(from, to, mode === "walk" ? "WALK" : "DRIVE"));
  } catch (error) {
    console.error("Route lookup failed, using estimate", error);
    return estimateLeg(from, to, mode);
  }
  if (!best) return estimateLeg(from, to, mode);

  const leg: Leg = {
    distanceM: best.distanceM,
    durationS: best.durationS,
    roadNames: extractRoadNames(best.steps),
    polyline: best.polyline,
    isEstimate: false,
  };
  await admin.from("route_leg_cache").upsert({
    from_key: fromKey,
    to_key: toKey,
    distance_m: leg.distanceM,
    duration_s: leg.durationS,
    road_names: leg.roadNames,
    polyline: leg.polyline,
    highway_share: highwayShare(best.steps),
  });
  return leg;
}
