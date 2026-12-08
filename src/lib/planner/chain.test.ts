import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { dayEnds, driveEnds, driveWarnings, joins, mapsUrl, nightTown, placeAt, returnDriveFrom } from "./chain";

const gru = { label: "Guarulhos", lat: -23.43, lng: -46.47, town: "Guarulhos" };
const tivoli = { label: "Tivoli", lat: -21.3, lng: -46.7, town: "Guaxupé" };
const guaxupe = { label: "Cooxupé", lat: -21.31, lng: -46.71, town: "Guaxupé" };
const santos = { label: "Santos", lat: -23.96, lng: -46.33, town: "Santos" };
/** Tivoli chosen as the night's hotel (a Google place); plain `tivoli` is a night Plan route put there. */
const tivoliHotel = { ...tivoli, placeId: "tivoli" };

const visit = (day: string, startMin: number, endMin: number, id = `v-${day}-${startMin}`) =>
  item({ id, day, kind: "visit", startMin, endMin, title: "Visit", place: guaxupe });

describe("dayEnds", () => {
  const trip = { startPlace: gru, endPlace: null };
  const coox = visit("2026-12-14", 540, 660);

  it("gives Monday a morning drive from the trip's start when Sunday is empty", () => {
    expect(dayEnds([coox], "2026-12-14", trip)).toEqual({ morningFrom: gru, eveningTo: gru });
  });

  it("starts the morning from the previous night's hotel", () => {
    const night = item({ day: "2026-12-13", kind: "overnight", place: tivoli });
    expect(dayEnds([coox, night], "2026-12-14", trip).morningFrom).toEqual(tivoli);
  });

  it("has no drive into a day that opens with a pickup", () => {
    const start = item({ day: "2026-12-14", kind: "start", startMin: 300, endMin: 315, place: tivoli });
    expect(dayEnds([start, coox], "2026-12-14", trip).morningFrom).toBeNull();
  });

  it("doesn't join across a finish to the next day", () => {
    const t = { startPlace: santos, endPlace: null };
    const wed = visit("2026-12-16", 540, 660);
    const finish = item({ day: "2026-12-16", kind: "finish", startMin: 900, endMin: 915, place: gru });
    const thu = visit("2026-12-17", 540, 660);
    expect(dayEnds([wed, finish, thu], "2026-12-17", t).morningFrom).toEqual(santos);
    const night = item({ day: "2026-12-16", kind: "overnight", place: tivoli });
    expect(dayEnds([wed, finish, thu, night], "2026-12-17", t).morningFrom).toEqual(tivoli);
  });

  it("sends no drive home once the trip has a finish", () => {
    const finish = item({ day: "2026-12-14", kind: "finish", startMin: 700, endMin: 715, place: gru });
    const last = visit("2026-12-15", 540, 660);
    expect(dayEnds([finish, last], "2026-12-15", trip).eveningTo).toBeNull();
    expect(dayEnds([coox, finish], "2026-12-14", trip).eveningTo).toBeNull();
  });

  it("sends no drive home while later days have blocks", () => {
    expect(dayEnds([coox, visit("2026-12-15", 540, 660)], "2026-12-14", trip).eveningTo).toBeNull();
  });

  it("drives to the night's hotel after the day's last stop, even with later days ahead", () => {
    const night = item({ day: "2026-12-14", kind: "overnight", place: tivoliHotel });
    expect(dayEnds([coox, night, visit("2026-12-15", 540, 660)], "2026-12-14", trip).eveningTo).toEqual(tivoliHotel);
    // A pickup alone that day (a client off a plane) still drives on to the hotel.
    const pickup = item({ day: "2026-12-14", kind: "start", startMin: 630, endMin: 660, place: gru });
    expect(dayEnds([pickup, night], "2026-12-14", trip).eveningTo).toEqual(tivoliHotel);
  });

  it("drives to a farm house chosen for the night, which has no Google place", () => {
    const night = item({ day: "2026-12-14", kind: "overnight", companyId: "farm", place: tivoli });
    expect(dayEnds([coox, night, visit("2026-12-15", 540, 660)], "2026-12-14", trip).eveningTo).toEqual(tivoli);
  });

  it("has no drive to a night Plan route put at the last stop, with no hotel chosen", () => {
    const night = item({ day: "2026-12-14", kind: "overnight", place: tivoli });
    expect(dayEnds([coox, night, visit("2026-12-15", 540, 660)], "2026-12-14", trip).eveningTo).toBeNull();
  });

  it("has no drive to the hotel after a drop-off, nor on a day with no stops", () => {
    const night = item({ day: "2026-12-14", kind: "overnight", place: tivoliHotel });
    const finish = item({ day: "2026-12-14", kind: "finish", startMin: 700, endMin: 715, place: gru });
    expect(dayEnds([coox, finish, night], "2026-12-14", trip).eveningTo).toBeNull();
    expect(dayEnds([night], "2026-12-14", trip).eveningTo).toBeNull();
  });
});

describe("joins", () => {
  it("never crosses a finish or enters a start", () => {
    const v = item({ kind: "visit" });
    expect(joins(item({ kind: "finish" }), v)).toBe(false);
    expect(joins(v, item({ kind: "start" }))).toBe(false);
    expect(joins(item({ kind: "stop" }), v)).toBe(true);
  });
});

describe("driveWarnings, driveEnds and mapsUrl", () => {
  const D = "2026-12-14";
  const pickup = item({ id: "p", day: D, kind: "start", startMin: 420, endMin: 435, place: tivoli });
  const coox = item({ id: "c", day: D, kind: "visit", startMin: 540, endMin: 660, place: guaxupe });
  const drive = item({ id: "d", day: D, kind: "drive", startMin: 435, endMin: 665, sort: 1 });

  it("warns of a short drive, and not of one that exactly fits", () => {
    expect(driveWarnings([pickup, coox, drive]).get("d")).toBe("125 min short");
    expect(driveWarnings([pickup, { ...coox, startMin: 665 }, drive]).has("d")).toBe(false);
  });

  it("counts the shortfall from the real arrival, not the end capped at 23:59 (Review Focus 1)", () => {
    const late = item({ id: "l", day: D, kind: "visit", startMin: 1230, endMin: 1350, place: guaxupe });
    const next = item({ id: "n", day: D, kind: "stop", startMin: 1425, endMin: 1439, place: tivoli });
    const drive = item({ id: "ld", day: D, kind: "drive", startMin: 1350, endMin: 1439, durationS: 3 * 3600, sort: 1 });
    expect(driveWarnings([late, next, drive]).get("ld")).toBe("105 min short");
  });

  it("warns of an early start", () => {
    const m = item({ id: "m", day: D, kind: "drive", startMin: 290, endMin: 540, sort: 0 });
    expect(driveWarnings([coox, m]).get("m")).toBe("early start");
  });

  it("finds where a drive goes from and to", () => {
    const trip = { startPlace: gru, endPlace: null };
    expect(driveEnds([pickup, coox, drive], drive, trip)).toEqual({ from: tivoli, to: guaxupe });
    const evening = item({ id: "e", day: D, kind: "drive", sort: 2 });
    expect(driveEnds([pickup, coox, evening], evening, trip)?.to).toEqual(gru);
    const morning = item({ id: "m0", day: D, kind: "drive", sort: 0 });
    expect(driveEnds([coox, morning], morning, trip)).toEqual({ from: gru, to: guaxupe });
    expect(driveEnds([morning], morning, trip)).toBeNull();
  });

  it("ends the evening drive at the night's hotel, which no drop-off takes away", () => {
    const trip = { startPlace: gru, endPlace: null };
    const night = item({ id: "h", day: D, kind: "overnight", place: tivoliHotel });
    const evening = item({ id: "e", day: D, kind: "drive", sort: 2 });
    expect(driveEnds([pickup, coox, night, evening], evening, trip)).toEqual({ from: guaxupe, to: tivoliHotel });
    expect(returnDriveFrom([pickup, coox, night, evening], evening, trip)).toBeNull();
    expect(returnDriveFrom([pickup, coox, evening], evening, trip)?.id).toBe("c");
  });

  it("builds a Google Maps directions link", () => {
    expect(mapsUrl({ lat: -23.5, lng: -46.6 }, { lat: -21.3, lng: -46.7 })).toBe(
      "https://www.google.com/maps/dir/?api=1&origin=-23.5,-46.6&destination=-21.3,-46.7&travelmode=driving");
  });
});

describe("returnDriveFrom", () => {
  const trip = { startPlace: gru, endPlace: null };
  const coox = visit("2026-12-14", 540, 660, "coox");
  const home = item({ id: "home", day: "2026-12-14", kind: "drive", startMin: 660, endMin: 900, sort: 1, title: "Depart for Guarulhos" });
  const morning = item({ id: "morning", day: "2026-12-14", kind: "drive", startMin: 300, endMin: 540, sort: 0, title: "Depart Guarulhos" });

  it("gives the last stop for the drive back to the trip's start", () => {
    expect(returnDriveFrom([morning, coox, home], home, trip)?.id).toBe("coox");
  });

  it("gives nothing for the morning drive, or once the trip has a drop-off", () => {
    expect(returnDriveFrom([morning, coox, home], morning, trip)).toBeNull();
    const dropOff = item({ id: "f", day: "2026-12-14", kind: "finish", startMin: 660, endMin: 675, place: guaxupe });
    expect(returnDriveFrom([morning, coox, dropOff, home], home, trip)).toBeNull();
  });
});

describe("drives around flights and trains (spec 7.4)", () => {
  const trip = { startPlace: gru, endPlace: null };
  const zrh = { label: "Zürich Airport", lat: 47.4582, lng: 8.5555, town: "Kloten" };
  const cph = { label: "Copenhagen Airport", lat: 55.618, lng: 12.6508, town: "Kastrup" };
  const hotelZrh = { label: "Hotel Zürich", lat: 47.37, lng: 8.54, town: "Zürich" };
  const coox = visit("2026-09-14", 540, 660);
  // GRU 21:40 Mon → ZRH 13:05 Tue.
  const overnight = item({ id: "lx93", day: "2026-09-14", endDay: "2026-09-15", kind: "flight", startMin: 1300, endMin: 785, place: gru, toPlace: zrh });
  const group = [coox, overnight];

  it("has no evening drive on the day an overnight flight leaves, and no morning drive the day it lands", () => {
    expect(dayEnds(group, "2026-09-14", trip).eveningTo).toBeNull();
    expect(dayEnds(group, "2026-09-15", trip).morningFrom).toBeNull();
  });

  it("has no drives on a middle day of a leg", () => {
    const long = { ...overnight, endDay: "2026-09-16" };
    expect(dayEnds([coox, long], "2026-09-15", trip)).toEqual({ morningFrom: null, eveningTo: null });
  });

  it("starts the day after landing from the arrival airport when there is no hotel", () => {
    const wed = item({ day: "2026-09-16", kind: "visit", startMin: 600, endMin: 720, place: hotelZrh });
    expect(dayEnds([...group, wed], "2026-09-16", trip).morningFrom).toEqual(zrh);
    const night = item({ day: "2026-09-15", kind: "overnight", place: hotelZrh });
    expect(dayEnds([...group, wed, night], "2026-09-16", trip).morningFrom).toEqual(hotelZrh);
    // A same-day flight on Tuesday, nothing after it.
    const hop = item({ day: "2026-09-15", kind: "flight", startMin: 550, endMin: 665, place: zrh, toPlace: cph });
    expect(dayEnds([hop, wed], "2026-09-16", trip).morningFrom).toEqual(cph);
  });

  it("starts from an event's venue the day after it, while the event runs on", () => {
    const fair = item({ day: "2026-09-14", endDay: "2026-09-16", kind: "event", startMin: 540, endMin: 1020, place: hotelZrh });
    expect(dayEnds([fair], "2026-09-15", trip).morningFrom).toEqual(hotelZrh);
    expect(dayEnds([fair], "2026-09-14", trip).eveningTo).toBeNull();
    expect(dayEnds([fair], "2026-09-16", trip).eveningTo).toEqual(gru);
  });

  const D = "2026-09-17";
  const breakfast = item({ id: "b", day: D, kind: "meal", startMin: 360, endMin: 420, place: hotelZrh });
  const hop = item({ id: "lx", day: D, kind: "flight", startMin: 550, endMin: 665, place: zrh, toPlace: cph });

  it("warns when the drive reaches the airport after check-in", () => {
    const toAirport = item({ id: "d", day: D, kind: "drive", startMin: 420, endMin: 480, durationS: 3600, sort: 1 });
    expect(driveWarnings([breakfast, hop, toAirport]).get("d")).toBe("20 min short");
    const inTime = { ...toAirport, startMin: 400, endMin: 460 };
    expect(driveWarnings([breakfast, hop, inTime]).has("d")).toBe(false);
  });

  it("finds a drive's ends at the departure and arrival airports", () => {
    const toAirport = item({ id: "d1", day: D, kind: "drive", sort: 1 });
    expect(driveEnds([breakfast, hop, toAirport], toAirport, trip)).toEqual({ from: hotelZrh, to: zrh });
    const home = item({ id: "d2", day: D, kind: "drive", sort: 2 });
    expect(driveEnds([breakfast, hop, home], home, trip)).toEqual({ from: cph, to: gru });
  });

  it("gives no return-drive stop on the day an overnight flight leaves", () => {
    const evening = item({ id: "e", day: "2026-09-14", kind: "drive", sort: 2 });
    expect(returnDriveFrom([...group, evening], evening, trip)).toBeNull();
  });
});

describe("nightTown", () => {
  const zurich = { label: "Hotel Zürich", lat: 47.37, lng: 8.54, town: "Zürich" };
  const zrh = { label: "Zurich Airport", lat: 47.46, lng: 8.55, town: "Kloten" };
  const cph = { label: "Copenhagen Airport", lat: 55.62, lng: 12.65, town: "Kastrup" };

  it("is the town of the day's last place", () => {
    expect(nightTown([visit("2026-12-14", 540, 660)], "2026-12-14")).toBe("Guaxupé");
  });

  it("is where a flight lands when the day ends with it", () => {
    const meeting = item({ id: "m", day: "2026-12-17", kind: "visit", startMin: 540, endMin: 600, place: zurich });
    const hop = item({ id: "f", day: "2026-12-17", kind: "flight", startMin: 1000, endMin: 1110, place: zrh, toPlace: cph });
    expect(nightTown([meeting, hop], "2026-12-17")).toBe("Kastrup");
  });

  it("is where an overnight flight lands, on its landing day", () => {
    const long = item({ id: "f", day: "2026-12-16", endDay: "2026-12-17", kind: "flight", startMin: 1300, endMin: 425, place: gru, toPlace: zrh });
    expect(nightTown([long], "2026-12-17")).toBe("Kloten");
  });
});

describe("placeAt (where to look for a meal)", () => {
  const trip = { startPlace: gru, endPlace: null };
  const day = "2026-12-14";
  // Picked up at the airport at 14:00, then the evening drive to the hotel in Guaxupé (15:00–18:00).
  const pickup = item({ day, kind: "start", startMin: 840, endMin: 900, place: gru });
  const night = item({ day, kind: "overnight", place: tivoliHotel });
  const evening = item({ day, kind: "drive", startMin: 900, endMin: 1080, sort: 1 });

  it("is where the drive goes once it has left, not the airport it left from", () => {
    expect(placeAt([pickup, night, evening], day, 1110, trip)).toEqual(tivoliHotel);
  });

  it("is the last block's place before the drive leaves", () => {
    expect(placeAt([pickup, night, evening], day, 870, trip)).toEqual(gru);
  });

  it("is where the day starts before the first block: breakfast at last night's hotel", () => {
    const lastNight = item({ day: "2026-12-13", kind: "overnight", place: tivoli });
    expect(placeAt([lastNight, visit(day, 540, 660)], day, 420, trip)).toEqual(tivoli);
  });

  it("is a visit's place after it, with no drive since", () => {
    const coox = visit(day, 540, 660);
    expect(placeAt([coox], day, 720, trip)).toEqual(guaxupe);
  });
});
