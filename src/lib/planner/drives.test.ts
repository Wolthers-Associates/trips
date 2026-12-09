import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { legKey } from "@/lib/routing/point-key";
import type { Leg } from "@/lib/routing/google";
import { arriveByMin, CHECK_IN_MIN, entryPlace, exitPlace, layoutDrives, neededLegs, placedBlocks, shortMealDriveIds } from "./drives";

const k = (a: { lat: number; lng: number }, b: { lat: number; lng: number }, mode = "drive") => `${mode}:${legKey(a, b)}`;
const leg = (minutes: number, km: number): Leg => ({ distanceM: km * 1000, durationS: minutes * 60, roadNames: ["Fernão Dias"], polyline: "p", isEstimate: false });
const farm = { label: "Farm", lat: -21.35, lng: -46.6, town: "Guaxupé" };
const exporter = { label: "Exporter", lat: -21.55, lng: -45.43, town: "Varginha" };
const hotel = { label: "Hotel", lat: -21.3, lng: -46.7, town: "Guaxupé" };

const visits = [
  item({ id: "a", kind: "visit", startMin: 480, endMin: 600, title: "Farm", place: farm }),
  item({ id: "b", kind: "visit", startMin: 810, endMin: 990, title: "Exporter", place: exporter }),
];

describe("layoutDrives", () => {
  it("drives from the end of one visit towards the next", () => {
    const legs = new Map([[k(farm, exporter), leg(165, 190)]]);
    const drives = layoutDrives(visits, null, null, legs);
    expect(drives).toHaveLength(1);
    expect(drives[0]).toMatchObject({ kind: "drive", startMin: 600, endMin: 765, title: "Depart for Varginha", roadNames: ["Fernão Dias"] });
  });

  it("drives to a meal so as to arrive when it starts, never before the visit ends", () => {
    const dinner = item({ id: "d", kind: "meal", startMin: 1140, endMin: 1230, title: "Dinner", place: hotel });
    const day = [visits[1], dinner];
    expect(layoutDrives(day, null, null, new Map([[k(exporter, hotel), leg(5, 3)]]))[0]).toMatchObject({ startMin: 1135, endMin: 1140 });
    // Longer than the gap: it leaves when the visit ends.
    expect(layoutDrives(day, null, null, new Map([[k(exporter, hotel), leg(165, 190)]]))[0]).toMatchObject({ startMin: 990, endMin: 1155 });
  });

  it("finds the drives to a meal under half an hour, per group", () => {
    const lunch = item({ id: "l", kind: "meal", startMin: 720, endMin: 780, title: "Lunch", place: hotel });
    const toLunch = item({ id: "dl", kind: "drive", startMin: 710, endMin: 720, durationS: 600, sort: 1 });
    const toExporter = item({ id: "de", kind: "drive", startMin: 795, endMin: 810, durationS: 900, sort: 2 });
    const day = [visits[0], lunch, visits[1], toLunch, toExporter];
    expect([...shortMealDriveIds(day)]).toEqual(["dl"]);
    expect([...shortMealDriveIds(day.map((i) => (i.id === "dl" ? { ...i, durationS: 1800 } : i)))]).toEqual([]);
    // Another group's blocks don't move the index.
    const other = item({ id: "o", groupId: "g2", kind: "visit", startMin: 300, endMin: 360, title: "Other", place: farm });
    expect([...shortMealDriveIds([other, ...day])]).toEqual(["dl"]);
  });

  it("adds a morning drive that arrives for the first visit", () => {
    const legs = new Map([[k(hotel, farm), leg(30, 25)], [k(farm, exporter), leg(165, 190)]]);
    const drives = layoutDrives(visits, hotel, null, legs);
    expect(drives[0]).toMatchObject({ startMin: 450, endMin: 480, title: "Depart Guaxupé" });
  });

  it("adds the final drive home and skips hops under 2 km", () => {
    const santos = { label: "Santos", lat: -23.96, lng: -46.33 };
    const legs = new Map([[k(farm, exporter), leg(2, 0.5)], [k(exporter, santos), leg(330, 400)]]);
    const drives = layoutDrives(visits, null, santos, legs);
    expect(drives).toHaveLength(1);
    expect(drives[0]).toMatchObject({ startMin: 990, endMin: 1320, title: "Depart for Santos" });
  });

  it("no drive leaves a finish or enters a start", () => {
    const a = { label: "A", lat: -21.3, lng: -46.7, town: "Guaxupé" };
    const f = { label: "F", lat: -23.43, lng: -46.47, town: "Guarulhos" };
    const b = { label: "B", lat: -21.55, lng: -45.43, town: "Varginha" };
    const legs = new Map([[k(a, f), leg(60, 50)], [k(f, b), leg(60, 50)], [k(a, b), leg(60, 50)]]);
    const A = item({ id: "a", kind: "visit", startMin: 540, endMin: 660, place: a });
    const B = item({ id: "b", kind: "visit", startMin: 900, endMin: 1020, place: b });
    const fin = item({ id: "f", kind: "finish", startMin: 720, endMin: 735, place: f });
    const out = layoutDrives([A, fin, B], null, null, legs);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "Depart for Guarulhos", sort: 1 });

    const S = item({ id: "s", kind: "start", startMin: 840, endMin: 855, place: f });
    const out2 = layoutDrives([A, S, B], null, null, new Map([[k(a, f), leg(60, 50)], [k(f, b), leg(60, 50)]]));
    expect(out2).toHaveLength(1);
    expect(out2[0]).toMatchObject({ title: "Depart for Varginha", sort: 2 });
  });
});

describe("drives around flights and trains (spec 7.4)", () => {
  const hotelZrh = { label: "Hotel Zürich", lat: 47.37, lng: 8.54, town: "Zürich" };
  const zrhAirport = { label: "Zürich Airport", lat: 47.4582, lng: 8.5555, town: "Kloten" };
  const cphAirport = { label: "Copenhagen Airport", lat: 55.618, lng: 12.6508, town: "Kastrup" };
  const roasterCph = { label: "Roaster", lat: 55.68, lng: 12.57, town: "Copenhagen" };
  const flight = item({ id: "lx", kind: "flight", startMin: 9 * 60 + 10, endMin: 11 * 60 + 5, place: zrhAirport, toPlace: cphAirport });
  const roaster = item({ id: "r", kind: "visit", startMin: 13 * 60, endMin: 15 * 60, place: roasterCph });
  const thu = [flight, roaster];
  const legs = new Map([[k(hotelZrh, zrhAirport), leg(25, 12)], [k(cphAirport, roasterCph), leg(30, 15)]]);

  it("drives to the airport in time for check-in and away from the arrival airport", () => {
    const drives = layoutDrives(thu, hotelZrh, null, legs);
    expect(drives[0]).toMatchObject({ endMin: 9 * 60 + 10 - 90, title: expect.stringContaining("ZRH") });
    expect(drives[1]).toMatchObject({ startMin: 11 * 60 + 5 }); // from CPH airport, leaving when the flight lands
    expect(neededLegs(thu, hotelZrh, null)).toEqual([[hotelZrh, zrhAirport, "drive"], [cphAirport, roasterCph, "drive"]]);
  });

  it("names the drive into a flight and into a train", () => {
    expect(layoutDrives(thu, hotelZrh, null, legs)[0]).toMatchObject({ startMin: 435, endMin: 460, title: "Depart for ZRH (check-in)", sort: 0 });
    const hb = { label: "Zürich HB", lat: 47.378, lng: 8.54, town: "Zürich" };
    const train = item({ kind: "train", startMin: 600, endMin: 780, place: hb, toPlace: roasterCph });
    const out = layoutDrives([train], hotelZrh, null, new Map([[k(hotelZrh, hb), leg(10, 3)]]));
    expect(out).toEqual([expect.objectContaining({ startMin: 575, endMin: 585, title: "Depart for Zürich HB", sort: 0 })]);
  });

  it("checks in before a flight that follows a visit", () => {
    const visit = item({ kind: "visit", startMin: 360, endMin: 420, place: hotelZrh });
    const out = layoutDrives([visit, flight], null, null, legs);
    expect(out).toEqual([expect.objectContaining({ startMin: 420, endMin: 445, title: "Depart for ZRH (check-in)", sort: 1 })]);
  });

  it("lays no drive on the plane: none out of a leaving piece, none into a landing piece, none on a middle day", () => {
    const leaving = { ...flight, startMin: 21 * 60 + 40, endMin: 1440, toPlace: cphAirport, piece: "first" as const };
    const dinner = item({ kind: "meal", startMin: 18 * 60, endMin: 19 * 60, place: hotelZrh });
    expect(neededLegs([dinner, leaving], null, null)).toEqual([[hotelZrh, zrhAirport, "drive"]]);
    const landing = { ...flight, startMin: 0, endMin: 11 * 60 + 5, piece: "last" as const };
    expect(neededLegs([landing, roaster], null, null)).toEqual([[cphAirport, roasterCph, "drive"]]);
    const middle = { ...flight, startMin: 0, endMin: 1440, piece: "middle" as const };
    expect(neededLegs([middle, roaster], null, null)).toEqual([]);
  });

  it("takes an event with a venue as a placed block and ignores one without", () => {
    const fair = item({ kind: "event", startMin: 600, endMin: 1020, place: roasterCph });
    const online = item({ kind: "event", startMin: 600, endMin: 1020, place: null });
    expect(placedBlocks([fair, online])).toEqual([fair]);
    // An event's day pieces keep their hours, so drives join them like any block.
    const day2 = { ...fair, piece: "middle" as const };
    const dinner = item({ kind: "meal", startMin: 1140, endMin: 1200, place: hotelZrh });
    expect(neededLegs([day2, dinner], hotelZrh, null)).toEqual([[hotelZrh, roasterCph, "drive"], [roasterCph, hotelZrh, "drive"]]);
  });

  it("gives entry and exit places, and the check-in time", () => {
    expect(entryPlace(flight)).toEqual(zrhAirport);
    expect(exitPlace(flight)).toEqual(cphAirport);
    expect(exitPlace(roaster)).toEqual(roasterCph);
    expect(CHECK_IN_MIN).toEqual({ flight: 90, train: 15 });
    expect(arriveByMin(flight)).toBe(9 * 60 + 10 - 90);
    expect(arriveByMin(item({ kind: "train", startMin: 600 }))).toBe(585);
    expect(arriveByMin(roaster)).toBe(13 * 60);
  });

  it("a Brazil day without legs gives the same drives as before", () => {
    const santos = { label: "Santos", lat: -23.96, lng: -46.33 };
    const brazil = new Map([[k(hotel, farm), leg(30, 25)], [k(farm, exporter), leg(165, 190)], [k(exporter, santos), leg(330, 400)]]);
    expect(neededLegs(visits, hotel, santos)).toEqual([[hotel, farm, "drive"], [farm, exporter, "drive"], [exporter, santos, "drive"]]);
    const base = { groupId: "g1", day: "2027-07-06", kind: "drive", subtitle: null, companyId: null, place: null, locationPrecision: null,
      status: null, statusNote: null, notes: null, hostContactId: null, hostName: null, hostRole: null, roadNames: ["Fernão Dias"], polyline: "p", isEstimate: false };
    expect(layoutDrives(visits, hotel, santos, brazil)).toEqual([
      { ...base, startMin: 450, endMin: 480, title: "Depart Guaxupé", distanceM: 25_000, durationS: 1800, sort: 0 },
      { ...base, startMin: 600, endMin: 765, title: "Depart for Varginha", distanceM: 190_000, durationS: 9900, sort: 1 },
      { ...base, startMin: 990, endMin: 1320, title: "Depart for Santos", distanceM: 400_000, durationS: 19_800, sort: 2 },
    ]);
  });

  describe("walks (spec 7.5)", () => {
    const hotelA = { label: "Hotel", lat: 47.37, lng: 8.54, town: "Zürich" };
    const office = { label: "Office", lat: 47.374, lng: 8.541, town: "Zürich" };
    const lunch = item({ id: "l", kind: "meal", startMin: 720, endMin: 780, place: hotelA });
    const meeting = item({ id: "m", kind: "visit", startMin: 840, endMin: 900, place: office, arriveBy: "walk" });
    const walkLeg: Leg = { distanceM: 400, durationS: 360, roadNames: ["Bahnhofstrasse"], polyline: "w", isEstimate: false };

    it("asks for a walk when the block it arrives at says so, and a drive otherwise", () => {
      const plain = { ...meeting, arriveBy: null };
      expect(neededLegs([lunch, meeting], null, hotelA)).toEqual([[hotelA, office, "walk"], [office, hotelA, "drive"]]);
      expect(neededLegs([lunch, plain], null, null)).toEqual([[hotelA, office, "drive"]]);
      expect(neededLegs([meeting], hotelA, null)).toEqual([[hotelA, office, "walk"]]);
    });

    it("lays a 400 m walk that a drive would skip", () => {
      const out = layoutDrives([lunch, meeting], null, null, new Map([[k(hotelA, office, "walk"), walkLeg]]));
      expect(out).toEqual([expect.objectContaining({ title: "Walk to Zürich", startMin: 780, endMin: 786, distanceM: 400, roadNames: [], sort: 1 })]);
      expect(layoutDrives([lunch, { ...meeting, arriveBy: null }], null, null, new Map([[k(hotelA, office), walkLeg]]))).toEqual([]);
    });

    it("skips a walk under 100 m", () => {
      const tiny = { ...walkLeg, distanceM: 60 };
      expect(layoutDrives([lunch, meeting], null, null, new Map([[k(hotelA, office, "walk"), tiny]]))).toEqual([]);
    });
  });
});
