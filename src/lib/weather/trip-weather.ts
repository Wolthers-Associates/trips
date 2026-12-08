import "server-only";
import { blocksOfGroup } from "@/lib/planner/membership";
import { tripDays } from "@/lib/trips/format";
import { tripTimeZone, todayIn } from "@/lib/trips/time-zone";
import { exitPlace } from "@/lib/planner/drives";
import { itemsOnDay } from "@/lib/trips/segments";
import { isLegKind, isPlaceKind, type Place, type PlanItem, type TripView } from "@/lib/trips/types";
import type { DayWeather } from "./format";
import { forecastFor } from "./forecast";

/** Where a day's weather is for: the overnight hotel, else where the day's last block ends (a landing counts). */
export function weatherPlaceFor(groupItems: PlanItem[], day: string): Place | null {
  const today = itemsOnDay(groupItems, day);
  const overnight = today.find((i) => i.kind === "overnight" && i.place);
  if (overnight?.place) return overnight.place;
  const candidates = today.filter((i) => (i.kind === "visit" || isPlaceKind(i.kind) || isLegKind(i.kind) || i.kind === "event") && i.place);
  if (candidates.length === 0) return null;
  const last = candidates.reduce((a, b) => ((b.startMin ?? -1) >= (a.startMin ?? -1) ? b : a));
  // A leg still under way at the end of the day is where it left from, not where it lands.
  return last.piece === "first" || last.piece === "middle" ? last.place : exitPlace(last);
}

// Forecast for the trip's days from today through the next 9, one Google call
// per town (coordinates rounded to 2 decimals). Days outside get no entry.
export async function tripWeather(
  trip: Pick<TripView, "startDate" | "endDate" | "items" | "groups" | "startPlace">,
  now = new Date(),
): Promise<Record<string, DayWeather>> {
  const main = trip.groups[0];
  if (!main) return {};
  const first = todayIn(tripTimeZone(trip), now);
  const last = new Date(Date.parse(`${first}T00:00:00Z`) + 9 * 86_400_000).toISOString().slice(0, 10);
  const items = blocksOfGroup(trip.items, main.id);

  const byPlace = new Map<string, { place: Place; days: string[] }>();
  for (const day of tripDays(trip.startDate, trip.endDate)) {
    if (day < first || day > last) continue;
    const place = weatherPlaceFor(items, day);
    if (!place) continue;
    const key = `${place.lat.toFixed(2)},${place.lng.toFixed(2)}`;
    const entry = byPlace.get(key) ?? { place, days: [] };
    entry.days.push(day);
    byPlace.set(key, entry);
  }

  const entries = [...byPlace.values()];
  const forecasts = await Promise.all(entries.map((e) => forecastFor(e.place, first)));
  const out: Record<string, DayWeather> = {};
  entries.forEach((e, i) => {
    for (const day of e.days) if (forecasts[i][day]) out[day] = forecasts[i][day];
  });
  return out;
}
