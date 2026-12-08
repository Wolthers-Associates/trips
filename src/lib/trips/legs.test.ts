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

  const LANDS_BEFORE = "Lands before it leaves: check the days and times.";
  it("refuses a same-day leg whose landing clock reads before its leaving clock, though UTC is in order", () => {
    const helArn: LegInput = { ...gruZrh, leaves: { day: "2026-09-16", min: 8 * 60 }, lands: { day: "2026-09-16", min: 7 * 60 + 55 } };
    expect(checkLeg(helArn, { from: "Europe/Helsinki", to: "Europe/Stockholm" }, trip)).toBe(LANDS_BEFORE);
    const nrtLax: LegInput = { ...gruZrh, leaves: { day: "2026-09-16", min: 17 * 60 }, lands: { day: "2026-09-16", min: 10 * 60 } };
    expect(checkLeg(nrtLax, { from: "Asia/Tokyo", to: "America/Los_Angeles" }, trip)).toBe(LANDS_BEFORE);
  });
  it("refuses a landing date before the leaving date, though UTC is in order", () => {
    const sydLax: LegInput = { ...gruZrh, leaves: { day: "2026-09-16", min: 60 }, lands: { day: "2026-09-15", min: 20 * 60 } };
    expect(checkLeg(sydLax, { from: "Australia/Sydney", to: "America/Los_Angeles" }, trip)).toBe(LANDS_BEFORE);
  });
  it("refuses times that aren't whole minutes of the day", () => {
    for (const min of [-1, 1440, 90.5, Number.NaN]) {
      expect(checkLeg({ ...gruZrh, leaves: { ...gruZrh.leaves, min } }, zones, trip)).toBe("Pick a time from 00:00 to 23:59.");
      expect(checkLeg({ ...gruZrh, lands: { ...gruZrh.lands, min } }, zones, trip)).toBe("Pick a time from 00:00 to 23:59.");
    }
  });
  it("refuses a place without a real position", () => {
    expect(checkLeg({ ...gruZrh, from: { ...gru, lat: Number.NaN } }, zones, trip)).toBe("Pick the places again.");
    expect(checkLeg({ ...gruZrh, to: { ...zrh, lng: Number.POSITIVE_INFINITY } }, zones, trip)).toBe("Pick the places again.");
  });
  it("caps the booking reference at 200 characters", () => {
    expect(checkLeg({ ...gruZrh, bookingRef: "x".repeat(200) }, zones, trip)).toBeNull();
    expect(checkLeg({ ...gruZrh, bookingRef: "x".repeat(201) }, zones, trip)).toBe("Keep the booking reference to 200 characters.");
  });
});

describe("checkEvent", () => {
  const ev: EventInput = { title: "SCA Expo", organiser: null, venue: null, firstDay: "2026-09-16", lastDay: "2026-09-18", fromMin: 540, toMin: 1020 };
  it("accepts a good event", () => expect(checkEvent(ev, trip)).toBeNull());
  it("refuses a last day before the first", () => expect(checkEvent({ ...ev, lastDay: "2026-09-15" }, trip)).toBe("The last day can't be before the first."));
  it("refuses an end before the start", () => expect(checkEvent({ ...ev, toMin: 500 }, trip)).toBe("Ends before it starts."));
  it("refuses days outside the trip", () => expect(checkEvent({ ...ev, lastDay: "2026-09-30" }, trip)).toBe("Pick days within the trip."));
  it("refuses a blank name", () => expect(checkEvent({ ...ev, title: "   " }, trip)).toBe("Give the event a name."));
  it("caps the name at 200 characters", () => {
    expect(checkEvent({ ...ev, title: "x".repeat(200) }, trip)).toBeNull();
    expect(checkEvent({ ...ev, title: "x".repeat(201) }, trip)).toBe("Keep the name to 200 characters.");
  });
  it("refuses times that aren't whole minutes of the day", () => {
    for (const min of [-1, 1440, 90.5, Number.NaN]) {
      expect(checkEvent({ ...ev, fromMin: min }, trip)).toBe("Pick a time from 00:00 to 23:59.");
      expect(checkEvent({ ...ev, toMin: min }, trip)).toBe("Pick a time from 00:00 to 23:59.");
    }
  });
  it("refuses a venue without a real position", () => {
    expect(checkEvent({ ...ev, venue: { ...zrh, lat: Number.NaN } }, trip)).toBe("Pick the venue again.");
    expect(checkEvent({ ...ev, venue: zrh }, trip)).toBeNull();
  });
});

describe("daysOf", () => {
  it("lists days inclusive", () => expect(daysOf("2026-09-15", "2026-09-17")).toEqual(["2026-09-15", "2026-09-16", "2026-09-17"]));
  it("is one day without an end day", () => expect(daysOf("2026-09-15", null)).toEqual(["2026-09-15"]));
});
