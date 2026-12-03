import { toTripCard, type DashboardItem, type DashboardTrip, type TripCard } from "@/lib/trips/dashboard-model";
import type { TripStage, VisitStatus } from "@/lib/trips/types";

const SANTOS = { label: "Santos", lat: -23.96, lng: -46.33 };

const TOWNS: Record<string, [number, number]> = {
  "Guaxupé": [-21.3, -46.71], Varginha: [-21.55, -45.43], "Carmo de Minas": [-22.12, -45.13], Franca: [-20.54, -47.4],
  Pedregulho: [-20.26, -47.48], "São Sebastião do Paraíso": [-20.92, -46.99], "Patrocínio": [-18.94, -46.99],
  "Monte Carmelo": [-18.72, -47.5], Araguari: [-18.65, -48.19], "Poços de Caldas": [-21.79, -46.56], Santos: [-23.96, -46.33],
};

const overnight = (town: string, day: string): DashboardItem => ({
  kind: "overnight", day, title: `Overnight · ${town}`, town, lat: TOWNS[town]?.[0] ?? null, lng: TOWNS[town]?.[1] ?? null,
  distanceM: null, status: null, hosts: [],
});

const visit = (title: string, day: string, status: VisitStatus): DashboardItem => ({
  kind: "visit", day, title, town: null, lat: null, lng: null, distanceM: null, status, hosts: [],
});

const drive = (day: string, distanceM: number): DashboardItem => ({
  kind: "drive", day, title: "Drive", town: null, lat: null, lng: null, distanceM, status: null, hosts: [],
});

// The agreed Joh Joh trip, as the mockup shows it: 13–18 Dec 2026, Guaxupé → Varginha → Carmo de Minas.
export function dashboardTrip(overrides: Partial<DashboardTrip> = {}): DashboardTrip {
  return {
    key: "JOH-DEC26", title: "Joh Joh origin trip", startDate: "2026-12-13", endDate: "2026-12-18", stage: "sent",
    startPlace: SANTOS, clients: ["Joh Joh"], staff: ["Daniel Wolthers", "Tiago Silva"], guests: ["Thomas Smith", "Roger Brown"],
    items: [
      drive("2026-12-13", 440_000),
      visit("Cooxupé", "2026-12-13", "confirmed"),
      overnight("Guaxupé", "2026-12-13"),
      visit("Fazenda Ambiental", "2026-12-14", "confirmed"),
      overnight("Guaxupé", "2026-12-14"),
      visit("Exportadora Varginha", "2026-12-15", "confirmed"),
      overnight("Varginha", "2026-12-15"),
      drive("2026-12-16", 700_000),
      visit("Sítio da Torre", "2026-12-16", "confirmed"),
      visit("Fazenda Esperança", "2026-12-16", "proposed"),
      overnight("Carmo de Minas", "2026-12-16"),
      visit("Coop Carmo", "2026-12-17", "proposed"),
      overnight("Carmo de Minas", "2026-12-17"),
    ],
    comments: 3,
    ...overrides,
  };
}

type Sample = {
  key: string; title: string; start: string; end: string; stage: TripStage; client: string; staff: string[]; guests: string[];
  nights: [string, string][]; visits: VisitStatus[]; driveM: number; comments: number;
};

function sample(s: Sample): DashboardTrip {
  return {
    key: s.key, title: s.title, startDate: s.start, endDate: s.end, stage: s.stage, startPlace: SANTOS,
    clients: [s.client], staff: s.staff, guests: s.guests, comments: s.comments,
    items: [
      ...(s.driveM ? [drive(s.start, s.driveM)] : []),
      ...s.visits.map((status, i) => visit(`Supplier ${i + 1}`, s.start, status)),
      ...s.nights.map(([town, day]) => overnight(town, day)),
    ],
  };
}

const C: VisitStatus = "confirmed";
const P: VisitStatus = "proposed";
const D: VisitStatus = "declined";

/** The mockup's six trips, on 3 Dec 2026: one on the road, three ahead (one unplanned), two past. */
export function sampleTrips(): DashboardTrip[] {
  return [
    sample({
      key: "SWC-DEC26", title: "Swiss buyers · Mogiana", start: "2026-12-01", end: "2026-12-05", stage: "confirmed",
      client: "Swiss Coffee Co.", staff: ["Daniel Wolthers", "Rafael Wolthers"], guests: ["Anna Keller", "Marc Weber"],
      nights: [["Franca", "2026-12-01"], ["Franca", "2026-12-02"], ["Pedregulho", "2026-12-03"], ["São Sebastião do Paraíso", "2026-12-04"]],
      visits: [C, C, C, C, C], driveM: 684_000, comments: 4,
    }),
    dashboardTrip(),
    sample({
      key: "NRD-JAN27", title: "Nordic Roasters · Sul de Minas", start: "2027-01-18", end: "2027-01-22", stage: "draft",
      client: "Nordic Roasters", staff: ["Daniel Wolthers"], guests: ["Ola Nordmann", "Kari Nordmann", "Lars Berg"],
      nights: [], visits: [], driveM: 0, comments: 0,
    }),
    sample({
      key: "BHC-FEB27", title: "Blue Harbor · Cerrado Mineiro", start: "2027-02-08", end: "2027-02-12", stage: "approved",
      client: "Blue Harbor Coffee", staff: ["Tiago Silva", "Sofia Wolthers"], guests: ["Kate Morgan"],
      nights: [["Patrocínio", "2027-02-08"], ["Patrocínio", "2027-02-09"], ["Monte Carmelo", "2027-02-10"], ["Araguari", "2027-02-11"]],
      visits: [C, C, D, P, P], driveM: 920_000, comments: 1,
    }),
    sample({
      key: "JOH-SEP26", title: "Joh Joh · Mogiana", start: "2026-09-14", end: "2026-09-19", stage: "confirmed",
      client: "Joh Joh", staff: ["Daniel Wolthers", "Tiago Silva"], guests: ["Thomas Smith", "Roger Brown"],
      nights: [["Franca", "2026-09-14"], ["Franca", "2026-09-15"], ["Guaxupé", "2026-09-16"], ["Guaxupé", "2026-09-17"], ["Poços de Caldas", "2026-09-18"]],
      visits: [C, C, C, C, C, C, C], driveM: 1_020_000, comments: 6,
    }),
    sample({
      key: "FWS-AUG26", title: "First Watch Supplier Summit", start: "2026-08-04", end: "2026-08-06", stage: "confirmed",
      client: "First Watch", staff: ["Daniel Wolthers", "Sofia Wolthers", "Rafael Wolthers"],
      guests: ["Amy Lee", "Ben Cole", "Cara Diaz", "Dan Ford"],
      nights: [["Santos", "2026-08-04"], ["Santos", "2026-08-05"]], visits: [C, C, C], driveM: 310_000, comments: 2,
    }),
  ];
}

export function sampleCards(now: Date): TripCard[] {
  return sampleTrips().map((t) => toTripCard(t, now));
}
