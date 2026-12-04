import type { TripView } from "@/lib/trips/types";
import { item, johJohTrip } from "@/test/trip-fixture";

// Development only: a sample trip for the /dev pages. Polylines are null because the fixture's
// "abc"/"def" are not real encoded polylines and the trip page's map would try to draw them.
export function sampleTrip(): TripView {
  const base = johJohTrip({ stage: "sent", changedSinceSent: true });
  const items = [
    ...base.items.map((i) =>
      i.title === "Cooxupé" ? { ...i, companyId: "co-cooxupe", hostContactId: "h1", hostName: "João Silva", hostRole: "Quality" } : i,
    ),
    item({ day: "2027-07-08", kind: "visit", startMin: 540, endMin: 630, title: "Minasul", status: "declined",
      place: { label: "Minasul", lat: -21.55, lng: -45.43, town: "Varginha" }, sort: 0 }),
    item({ day: "2027-07-08", kind: "visit", startMin: 840, endMin: 960, title: "Carpec", status: "confirmed",
      place: { label: "Carpec", lat: -22.12, lng: -45.13, town: "Carmo de Minas" }, sort: 1 }),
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
