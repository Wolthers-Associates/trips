import { describe, expect, it } from "vitest";
import { duringTrip, sampleTrip, shiftTripDays } from "./sample-trip";

describe("shiftTripDays", () => {
  it("moves start, end and item days across a month and a year boundary", () => {
    const trip = sampleTrip();
    expect(trip.startDate).toBe("2027-07-06");
    const moved = shiftTripDays(trip, 200);
    expect(moved.startDate).toBe("2028-01-22");
    const offset = (a: string, b: string) => (Date.parse(a) - Date.parse(b)) / 86_400_000;
    expect(offset(moved.endDate, moved.startDate)).toBe(offset(trip.endDate, trip.startDate));
    moved.items.forEach((i, n) => expect(offset(i.day, trip.items[n].day)).toBe(200));
    expect(trip.startDate).toBe("2027-07-06");
  });
});

describe("duringTrip", () => {
  it("puts the second day on today", () => {
    const moved = duringTrip(sampleTrip(), "2026-12-04");
    expect(moved.startDate).toBe("2026-12-03");
  });
});

describe("sampleTrip", () => {
  it("has no polylines and unique ids", () => {
    const trip = sampleTrip();
    expect(trip.items.every((i) => i.polyline === null)).toBe(true);
    expect(new Set(trip.items.map((i) => i.id)).size).toBe(trip.items.length);
  });
});
