import type { PlanItem, TripView } from "@/lib/trips/types";

export function item(p: Partial<PlanItem>): PlanItem {
  return {
    id: Math.random().toString(36).slice(2), groupId: "g1", day: "2027-07-06", kind: "visit", startMin: null, endMin: null,
    title: "", subtitle: null, companyId: null, place: null, locationPrecision: null, status: null, statusNote: null,
    notes: null, distanceM: null, durationS: null, roadNames: [], polyline: null, isEstimate: false, sort: 0, hostContactId: null, hostName: null, hostRole: null,
    toPlace: null, endDay: null, bookingRef: null, arriveBy: null, zone: null, toZone: null, ...p,
  };
}

// The agreed Joh Joh example: Santos → Guaxupé → Varginha.
export function johJohTrip(overrides: Partial<TripView> = {}): TripView {
  return {
    id: "t1", key: "JOH-JUL27", title: "Joh Joh origin trip", description: null, tripType: "in_land",
    startDate: "2027-07-06", endDate: "2027-07-09", stage: "draft", changedSinceSent: false,
    startPlace: { label: "Santos", lat: -23.96, lng: -46.33 }, endPlace: null,
    clients: [{ id: "c1", name: "Joh Joh" }],
    staff: [{ id: "s1", name: "Daniel Wolthers", email: null }],
    travellers: [
      { id: "p1", name: "Thomas", email: null, companyName: "Joh Joh", contactId: null, fromSys: false },
      { id: "p2", name: "Roger", email: null, companyName: "Joh Joh", contactId: null, fromSys: false },
    ],
    copied: [],
    groups: [{ id: "g1", name: "Main" }],
    items: [
      item({ kind: "drive", startMin: 420, endMin: 750, title: "Depart Santos", distanceM: 440_000, durationS: 19_800,
        roadNames: ["Imigrantes", "Bandeirantes", "Anhanguera"], polyline: "abc", sort: 0 }),
      item({ kind: "meal", startMin: 750, endMin: 810, title: "Lunch · Restaurante Fazenda", place: { label: "Guaxupé", lat: -21.3, lng: -46.7 }, sort: 1 }),
      item({ kind: "visit", startMin: 840, endMin: 990, title: "Cooxupé", subtitle: "cupping and warehouse", status: "confirmed",
        place: { label: "Cooxupé", lat: -21.3, lng: -46.7, town: "Guaxupé" }, sort: 2 }),
      item({ kind: "overnight", title: "Overnight · Hotel Guaxupé", place: { label: "Hotel Guaxupé", lat: -21.3, lng: -46.7 }, sort: 3 }),
      item({ day: "2027-07-07", kind: "visit", startMin: 480, endMin: 600, title: "Farm visit", status: "proposed",
        place: { label: "Farm", lat: -21.35, lng: -46.6 }, sort: 0 }),
      item({ day: "2027-07-07", kind: "drive", startMin: 630, endMin: 795, title: "Depart for Varginha", distanceM: 190_000,
        durationS: 9_900, roadNames: ["Fernão Dias"], polyline: "def", sort: 1 }),
      item({ day: "2027-07-07", kind: "visit", startMin: 810, endMin: 990, title: "Exporter", status: "proposed",
        place: { label: "Exporter", lat: -21.55, lng: -45.43, town: "Varginha" }, sort: 2 }),
    ],
    ...overrides,
  };
}
