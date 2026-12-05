import type { DayWeather } from "@/lib/weather/format";
import type { TripView } from "@/lib/trips/types";
import { item, johJohTrip } from "@/test/trip-fixture";

// Development only: a sample trip for the /dev pages. Polylines are null because the fixture's
// "abc"/"def" are not real encoded polylines and the trip page's map would try to draw them.
export function sampleTrip(): TripView {
  const base = johJohTrip({ stage: "sent", changedSinceSent: true });
  const items = [
    ...base.items.map((i) =>
      i.title === "Cooxupé" ? { ...i, companyId: "co-cooxupe", hostContactId: "h1", hostName: "João Silva", hostRole: "Quality" }
        // The new pickup is block 0 on this day, so the drive now arrives for block 2.
        : i.title === "Depart for Varginha" ? { ...i, sort: 2 } : i,
    ),
    item({ day: "2027-07-08", kind: "visit", startMin: 540, endMin: 630, title: "Minasul", status: "declined",
      place: { label: "Minasul", lat: -21.55, lng: -45.43, town: "Varginha" }, sort: 0 }),
    item({ day: "2027-07-08", kind: "visit", startMin: 840, endMin: 960, title: "Carpec", status: "confirmed",
      place: { label: "Carpec", lat: -22.12, lng: -45.13, town: "Carmo de Minas" }, sort: 1 }),
    item({ day: "2027-07-07", kind: "start", startMin: 420, endMin: 435, title: "Pick up · Hotel Guaxupé",
      place: { label: "Hotel Guaxupé", lat: -21.3, lng: -46.7, town: "Guaxupé" }, sort: -1 }),
    item({ day: "2027-07-08", kind: "stop", startMin: 660, endMin: 690, title: "Varginha town centre",
      place: { label: "Varginha town centre", lat: -21.55, lng: -45.43, town: "Varginha" }, sort: 2 }),
    item({ day: "2027-07-09", kind: "finish", startMin: 900, endMin: 915, title: "Drop off · Guarulhos airport (GRU)",
      place: { label: "Guarulhos airport (GRU)", lat: -23.43, lng: -46.47, town: "Guarulhos" }, sort: 0 }),
    // Stop ends 11:30, Carpec starts 14:00; the drive arrives at 14:30, so it is 30 min short.
    item({ day: "2027-07-08", kind: "drive", startMin: 690, endMin: 870, title: "Drive to Carpec", distanceM: 150_000,
      durationS: 10_800, roadNames: ["BR-381"], sort: 2 }),
  ].map((i, n) => ({ ...i, id: `dev-item-${n}`, polyline: null }));
  return { ...base, items };
}

// Date maths in UTC on the YYYY-MM-DD strings, so no local time zone can shift them.
function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  const t = (s: string) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(to) - t(from)) / 86_400_000);
}

export function shiftTripDays(trip: TripView, days: number): TripView {
  return {
    ...trip,
    startDate: addDays(trip.startDate, days),
    endDate: addDays(trip.endDate, days),
    items: trip.items.map((i) => ({ ...i, day: addDays(i.day, days) })),
  };
}

/** Shifts the trip so its second day (startDate + 1) is `today`. */
export function duringTrip(trip: TripView, today: string): TripView {
  return shiftTripDays(trip, daysBetween(addDays(trip.startDate, 1), today));
}

// Development only: made-up forecasts for each day of a sample trip, so the weather line can be seen without Google.
export function sampleWeather(trip: TripView): Record<string, DayWeather> {
  const kinds: DayWeather[] = [
    { condition: "Light rain", kind: "rain", highC: 27, lowC: 18, rainPercent: 60 },
    { condition: "Mostly sunny", kind: "partly", highC: 29, lowC: 16, rainPercent: 10 },
    { condition: "Clear", kind: "sun", highC: 31, lowC: 15, rainPercent: 0 },
    { condition: "Thunderstorms", kind: "storm", highC: 24, lowC: 17, rainPercent: 85 },
  ];
  const days = [...new Set(trip.items.map((i) => i.day))].sort();
  return Object.fromEntries(days.map((d, n) => [d, kinds[n % kinds.length]]));
}
