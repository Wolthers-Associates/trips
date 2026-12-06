import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { timeZoneAt, todayIn, tripIsOver, tripTimeZone } from "./time-zone";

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
