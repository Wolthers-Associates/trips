import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { dayEnds, driveEnds, driveWarnings, joins, mapsUrl, returnDriveFrom } from "./chain";

const gru = { label: "Guarulhos", lat: -23.43, lng: -46.47, town: "Guarulhos" };
const tivoli = { label: "Tivoli", lat: -21.3, lng: -46.7, town: "Guaxupé" };
const guaxupe = { label: "Cooxupé", lat: -21.31, lng: -46.71, town: "Guaxupé" };
const santos = { label: "Santos", lat: -23.96, lng: -46.33, town: "Santos" };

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
