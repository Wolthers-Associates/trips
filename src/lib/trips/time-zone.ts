import tzLookup from "@photostructure/tz-lookup";
import { todayIn } from "./day-zone";
import type { Place, PlanItem } from "./types";

const HOME_ZONE = "America/Sao_Paulo";

export function timeZoneAt(p: { lat: number; lng: number }): string {
  try {
    return tzLookup(p.lat, p.lng);
  } catch {
    return HOME_ZONE;
  }
}

// "Today" follows the clock where the trip is (Amsterdam for a convention
// there, Brazil for an origin trip), not the server's or the viewer's.
export function tripTimeZone(trip: { startPlace: Place | null; items: Pick<PlanItem, "place">[] }): string {
  const where = trip.startPlace ?? trip.items.find((i) => i.place)?.place;
  return where ? timeZoneAt(where) : HOME_ZONE;
}

// todayIn lives in day-zone.ts so client code can use it; re-exported for existing callers.
export { todayIn };

/** True once the trip's last day has ended where the trip starts. */
export function tripIsOver(endDate: string, startPlace: Place | null, now = new Date()): boolean {
  return endDate < todayIn(startPlace ? timeZoneAt(startPlace) : HOME_ZONE, now);
}
