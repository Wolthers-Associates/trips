import { describe, expect, it } from "vitest";
import { checkEvent, checkLeg, daysOf, type EventInput, type LegInput } from "./legs";

const trip = { startDate: "2026-09-14", endDate: "2026-09-20" };
const gru = { name: "GRU", placeId: null, lat: -23.4, lng: -46.5, town: "Guarulhos" };
const zrh = { name: "ZRH", placeId: null, lat: 47.4, lng: 8.5, town: "Zürich" };
const gruZrh: LegInput = { kind: "flight", from: gru, to: zrh, leaves: { day: "2026-09-15", min: 21 * 60 + 40 }, lands: { day: "2026-09-16", min: 13 * 60 + 5 }, bookingRef: null };
const zones = { from: "America/Sao_Paulo", to: "Europe/Zurich" };

describe("checkLeg", () => {
  it("refuses a flight that lands before it leaves", () => {
    const zrhCph: LegInput = { ...gruZrh, leaves: { day: "2026-09-16", min: 550 }, lands: { day: "2026-09-16", min: 500 } };
    expect(checkLeg(zrhCph, { from: "Europe/Zurich", to: "Europe/Copenhagen" }, trip)).toBe("Lands before it leaves: check the days and times.");
  });
  it("accepts GRU 21:40 to ZRH 13:05 the next day", () => expect(checkLeg(gruZrh, zones, trip)).toBeNull());
  it("refuses days outside the trip", () => {
    expect(checkLeg({ ...gruZrh, leaves: { day: "2026-09-10", min: 600 } }, zones, trip)).toBe("Pick days within the trip.");
    expect(checkLeg({ ...gruZrh, lands: { day: "2026-09-25", min: 600 } }, zones, trip)).toBe("Pick days within the trip.");
  });
});

describe("checkEvent", () => {
  const ev: EventInput = { title: "SCA Expo", organiser: null, venue: null, firstDay: "2026-09-16", lastDay: "2026-09-18", fromMin: 540, toMin: 1020 };
  it("accepts a good event", () => expect(checkEvent(ev, trip)).toBeNull());
  it("refuses a last day before the first", () => expect(checkEvent({ ...ev, lastDay: "2026-09-15" }, trip)).toBe("The last day can't be before the first."));
  it("refuses an end before the start", () => expect(checkEvent({ ...ev, toMin: 500 }, trip)).toBe("Ends before it starts."));
  it("refuses days outside the trip", () => expect(checkEvent({ ...ev, lastDay: "2026-09-30" }, trip)).toBe("Pick days within the trip."));
});

describe("daysOf", () => {
  it("lists days inclusive", () => expect(daysOf("2026-09-15", "2026-09-17")).toEqual(["2026-09-15", "2026-09-16", "2026-09-17"]));
  it("is one day without an end day", () => expect(daysOf("2026-09-15", null)).toEqual(["2026-09-15"]));
});
