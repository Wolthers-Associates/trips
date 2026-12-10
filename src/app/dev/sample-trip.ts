import type { DayWeather } from "@/lib/weather/format";
import type { TripView } from "@/lib/trips/types";
import { item, johJohTrip } from "@/test/trip-fixture";

// Development only: a sample trip for the /dev pages. Polylines are null because the fixture's
// "abc"/"def" are not real encoded polylines and the trip page's map would try to draw them.
export function sampleTrip(): TripView {
  const base = johJohTrip({ stage: "sent", changedSinceSent: true });
  const items = [
    ...base.items.map((i) =>
      i.title === "Cooxupé" ? { ...i, companyId: "co-cooxupe", hostContactId: "h1", hostName: "João Silva", hostRole: "Quality",
          programme: [{ at: 0, label: "Cupping", person: "João Silva · Quality" }, { at: 75, label: "Warehouse and dry mill", person: null }] }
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

const ZRH = { label: "Zürich Airport (ZRH)", lat: 47.4647, lng: 8.5492, town: "Zürich" };
const HOTEL = { label: "Hotel Marktgasse", lat: 47.3717, lng: 8.5448, town: "Zürich" };
const ZURICH_HB = { label: "Zürich HB", lat: 47.3779, lng: 8.5403 };
const BASEL_SBB = { label: "Basel SBB", lat: 47.5476, lng: 7.5896 };
const KONGRESSHAUS = { label: "Kongresshaus Zürich", lat: 47.3652, lng: 8.538 };
const ZURICH = "Europe/Zurich";

// Development only: the SCTA week from the events mockup, Mon 14 to Thu 17 Sep 2026. Rows are hand-built,
// with the drives and walks laid where the planner would put them. Times are wall-clock in each place's zone.
export function sampleOverseasTrip(): TripView {
  const base = johJohTrip({
    key: "SCTA-SEP27", title: "SCTA week, Switzerland and Copenhagen", tripType: "overseas", stage: "sent",
    startDate: "2026-09-14", endDate: "2026-09-17", startPlace: null, endPlace: null,
    clients: [{ id: "c1", name: "Swiss Coffee Trade Association" }],
    travellers: [{ id: "p1", name: "Daniel Wolthers", email: null, companyName: "Wolthers & Associates", contactId: null, fromSys: false }],
    copied: [],
  });
  const gru = { label: "Guarulhos airport (GRU)", lat: -23.4356, lng: -46.4731, town: "Guarulhos" };
  const cph = { label: "Copenhagen Airport (CPH)", lat: 55.618, lng: 12.6508, town: "Copenhagen" };
  const items = [
    // Mon 14: the drive to GRU, then the overnight flight (it lands on Tue).
    item({ day: "2026-09-14", kind: "drive", startMin: 1120, endMin: 1210, title: "Depart for GRU (check-in)", distanceM: 28_000, durationS: 5_400, roadNames: ["Rodovia Ayrton Senna"], sort: 0 }),
    item({ day: "2026-09-14", endDay: "2026-09-15", kind: "flight", startMin: 1300, endMin: 425, title: "Flight GRU → ZRH", bookingRef: "LX93",
      place: gru, toPlace: ZRH, zone: "America/Sao_Paulo", toZone: ZURICH, sort: 0 }),
    // Tue 15: lands 07:05, to the hotel for two meetings.
    item({ day: "2026-09-15", kind: "drive", startMin: 570, endMin: 600, title: "Depart Zürich", distanceM: 14_000, durationS: 1_800, roadNames: ["A1"], sort: 0 }),
    item({ day: "2026-09-15", kind: "visit", startMin: 600, endMin: 690, title: "SCTA board meeting", place: HOTEL, zone: ZURICH, status: "confirmed", sort: 0 }),
    item({ day: "2026-09-15", kind: "visit", startMin: 840, endMin: 930, title: "Importers round table", place: HOTEL, zone: ZURICH, status: "confirmed", sort: 1 }),
    item({ day: "2026-09-15", kind: "overnight", title: "Overnight · Hotel Marktgasse", place: HOTEL, zone: ZURICH, sort: 2 }),
    // Wed 16: by train to Basel and back, then the dinner.
    item({ day: "2026-09-16", kind: "drive", startMin: 625, endMin: 645, title: "Walk to Zürich HB", distanceM: 1_100, durationS: 1_200, sort: 0 }),
    item({ day: "2026-09-16", kind: "train", startMin: 660, endMin: 720, title: "Train Zürich HB → Basel SBB", bookingRef: "IC 5",
      place: ZURICH_HB, toPlace: BASEL_SBB, zone: ZURICH, toZone: ZURICH, arriveBy: "walk", sort: 0 }),
    item({ day: "2026-09-16", kind: "train", startMin: 855, endMin: 915, title: "Train Basel SBB → Zürich HB", bookingRef: "IC 8",
      place: BASEL_SBB, toPlace: ZURICH_HB, zone: ZURICH, toZone: ZURICH, sort: 1 }),
    item({ day: "2026-09-16", kind: "drive", startMin: 915, endMin: 935, title: "Walk to Kongresshaus Zürich", distanceM: 1_200, durationS: 1_200, sort: 2 }),
    item({ day: "2026-09-16", kind: "event", startMin: 1140, endMin: 1320, title: "SCTA dinner", subtitle: "Swiss Coffee Trade Association",
      place: KONGRESSHAUS, zone: ZURICH, arriveBy: "walk", sort: 2 }),
    item({ day: "2026-09-16", kind: "overnight", title: "Overnight · Hotel Marktgasse", place: HOTEL, zone: ZURICH, sort: 3 }),
    // Thu 17: ZRH to CPH.
    item({ day: "2026-09-17", kind: "drive", startMin: 430, endMin: 460, title: "Depart for ZRH (check-in)", distanceM: 14_000, durationS: 1_800, roadNames: ["A1"], sort: 0 }),
    item({ day: "2026-09-17", kind: "flight", startMin: 550, endMin: 665, title: "Flight ZRH → CPH", bookingRef: "LX1270",
      place: ZRH, toPlace: cph, zone: ZURICH, toZone: "Europe/Copenhagen", sort: 0 }),
  ].map((i, n) => ({ ...i, id: `dev-overseas-${n}`, polyline: null }));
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
