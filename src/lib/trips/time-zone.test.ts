import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { dayZone, timeZoneAt, todayIn, tripIsOver, tripTimeZone, tripToday } from "./time-zone";

const santos = { label: "Santos", lat: -23.96, lng: -46.33 };
const amsterdam = { label: "Amsterdam", lat: 52.37, lng: 4.9 };

describe("timeZoneAt", () => {
  it("finds the zone a place is in", () => {
    expect(timeZoneAt(santos)).toBe("America/Sao_Paulo");
    expect(timeZoneAt(amsterdam)).toBe("Europe/Amsterdam");
  });
});

describe("todayIn", () => {
  // 01:30 UTC on 27 Oct is still the evening of the 26th in Brazil, but already the 27th in Amsterdam.
  const now = new Date("2026-10-27T01:30:00Z");

  it("is the date on the clock where the trip is", () => {
    expect(todayIn("America/Sao_Paulo", now)).toBe("2026-10-26");
    expect(todayIn("Europe/Amsterdam", now)).toBe("2026-10-27");
  });
});

describe("tripTimeZone", () => {
  it("uses the trip's start point", () => {
    expect(tripTimeZone({ startPlace: amsterdam, items: [] })).toBe("Europe/Amsterdam");
  });

  it("falls back to the first planned place when there is no start point", () => {
    const items = [item({ place: null }), item({ place: amsterdam })];
    expect(tripTimeZone({ startPlace: null, items })).toBe("Europe/Amsterdam");
  });

  it("is Brazil's time when nothing on the trip has a location", () => {
    expect(tripTimeZone({ startPlace: null, items: [item({ place: null })] })).toBe("America/Sao_Paulo");
  });
});

describe("tripIsOver", () => {
  const now = new Date("2026-10-27T01:30:00Z");

  it("keeps a trip ending today upcoming until the day ends where it is", () => {
    expect(tripIsOver("2026-10-26", santos, now)).toBe(false);
    expect(tripIsOver("2026-10-26", amsterdam, now)).toBe(true);
  });

  it("uses Brazil's clock for a trip without a start point", () => {
    expect(tripIsOver("2026-10-26", null, now)).toBe(false);
  });
});

describe("time-zone.ts", () => {
  // tz-lookup carries the world's zone map: pages work out the zone on the server and pass it down.
  it("is imported by no client component, so tz-lookup stays out of the browser", () => {
    const src = path.resolve(__dirname, "../..");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    const clients = files.filter((f) => {
      const code = readFileSync(path.join(src, f), "utf8");
      return /^\s*["']use client["']/.test(code) && /from\s+["'](?:@\/lib\/trips|\.)\/time-zone["']/.test(code);
    });
    expect(clients).toEqual([]);
  });
});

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
    const trip = { startPlace: amsterdam, items: [], startDate: "2026-10-01", endDate: "2026-10-02" };
    expect(tripToday(trip, new Date("2026-10-27T01:30:00Z"))).toBe("2026-10-27");
  });
  it("flips at the landing zone's midnight on a flight day", () => {
    const zrh = { label: "ZRH", lat: 47.4, lng: 8.5 };
    const trip = {
      startPlace: santos, startDate: "2026-09-14", endDate: "2026-09-16",
      items: [
        item({ day: "2026-09-14", kind: "flight", startMin: 1300, zone: "America/Sao_Paulo", toZone: "Europe/Zurich", place: santos, toPlace: zrh }),
        item({ day: "2026-09-15", kind: "visit", startMin: 600, place: zrh, zone: "Europe/Zurich" }),
      ],
    };
    // 12:00 UTC on the 15th: 14:00 in Zurich, but still only 09:00 in São Paulo.
    expect(tripToday(trip, new Date("2026-09-15T12:00:00Z"))).toBe("2026-09-15");
  });
});
