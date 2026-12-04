import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { dayEnds, joins } from "./chain";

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
