import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { dayZone, tripToday } from "./day-zone";

const santos = { label: "Santos", lat: -23.96, lng: -46.33 };

describe("dayZone", () => {
  const zrh = { label: "ZRH", lat: 47.4, lng: 8.5 };
  const items = [
    item({ day: "2026-09-15", kind: "visit", startMin: 600, place: zrh, zone: "Europe/Zurich", sort: 0 }),
    item({ day: "2026-09-15", kind: "overnight", place: zrh, zone: "Europe/Zurich", sort: 1 }),
  ];
  it("is where the day's first block is, else where the day before ended", () => {
    expect(dayZone(items, "2026-09-15", "America/Sao_Paulo")).toBe("Europe/Zurich");
    expect(dayZone(items, "2026-09-16", "America/Sao_Paulo")).toBe("Europe/Zurich");
    expect(dayZone([], "2026-09-16", "America/Sao_Paulo")).toBe("America/Sao_Paulo");
  });
  it("follows a leg's landing zone", () => {
    const leg = item({ day: "2026-09-14", kind: "flight", startMin: 1300, zone: "America/Sao_Paulo", toZone: "Europe/Zurich", place: santos, toPlace: zrh });
    expect(dayZone([leg], "2026-09-15", "America/Sao_Paulo")).toBe("Europe/Zurich");
  });
});

describe("tripToday", () => {
  it("falls back to the clock where the trip is when no day matches", () => {
    const trip = { items: [], startDate: "2026-10-01", endDate: "2026-10-02" };
    expect(tripToday(trip, "Europe/Amsterdam", new Date("2026-10-27T01:30:00Z"))).toBe("2026-10-27");
  });
  it("flips at the landing zone's midnight on a flight day", () => {
    const zrh = { label: "ZRH", lat: 47.4, lng: 8.5 };
    const trip = {
      startDate: "2026-09-14", endDate: "2026-09-16",
      items: [
        item({ day: "2026-09-14", kind: "flight", startMin: 1300, zone: "America/Sao_Paulo", toZone: "Europe/Zurich", place: santos, toPlace: zrh }),
        item({ day: "2026-09-15", kind: "visit", startMin: 600, place: zrh, zone: "Europe/Zurich" }),
      ],
    };
    // 12:00 UTC on the 15th: 14:00 in Zurich, but still only 09:00 in São Paulo.
    expect(tripToday(trip, "America/Sao_Paulo", new Date("2026-09-15T12:00:00Z"))).toBe("2026-09-15");
  });
});
