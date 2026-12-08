import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { clockLabel, legDurationMin, legLine, utcMinutes } from "./leg-time";

const flight = item({
  kind: "flight", day: "2026-09-14", startMin: 21 * 60 + 40, endDay: "2026-09-15", endMin: 13 * 60 + 5,
  zone: "America/Sao_Paulo", toZone: "Europe/Zurich",
  place: { label: "GRU", lat: -23.4, lng: -46.5, town: "Guarulhos" },
  toPlace: { label: "ZRH", lat: 47.4, lng: 8.5, town: "Kloten" },
});

describe("leg time", () => {
  it("works out an overnight flight across zones", () => {
    expect(legDurationMin(flight)).toBe(10 * 60 + 25);
  });
  it("is null without zones or times", () => {
    expect(legDurationMin(item({ kind: "flight", startMin: null }))).toBeNull();
  });
  it("reads wall-clock time in a zone, across a DST change", () => {
    // Zurich is UTC+1 in 1970 and December, UTC+2 in September.
    expect(utcMinutes("1970-01-01", 60, "Europe/Zurich")).toBe(0);
    const sep = utcMinutes("2026-09-15", 12 * 60, "Europe/Zurich");
    const dec = utcMinutes("2026-12-15", 12 * 60, "Europe/Zurich");
    expect(sep % 1440).toBe(10 * 60);
    expect(dec % 1440).toBe(11 * 60);
  });
  it("names the clock by the zone's city, else by town", () => {
    expect(clockLabel({ label: "ZRH", lat: 47.4, lng: 8.5, town: "Kloten" }, "Europe/Zurich")).toBe("Zürich time");
    expect(clockLabel({ label: "GRU", lat: -23.4, lng: -46.5, town: "Guarulhos" }, "America/Sao_Paulo")).toBe("São Paulo time");
    expect(clockLabel({ label: "CPH", lat: 55.6, lng: 12.6, town: "Kastrup" }, "Europe/Copenhagen")).toBe("Copenhagen time");
    expect(clockLabel({ label: "ZRH", lat: 47.4, lng: 8.5, town: "Kloten" }, null)).toBe("Kloten time");
    expect(clockLabel(null, "America/Sao_Paulo")).toBe("São Paulo time");
    expect(clockLabel(null, null)).toBe("");
  });
  it("writes the leg line", () => {
    expect(legLine(flight)).toBe("Leaves 21:40 São Paulo time · lands Tue 15 Sep 13:05 Zürich time · 10h 25");
  });
  it("leaves the day out when it lands the same day", () => {
    const f = item({
      kind: "flight", day: "2026-09-14", startMin: 9 * 60, endDay: "2026-09-14", endMin: 11 * 60 + 5,
      zone: "Europe/Zurich", toZone: "Europe/Copenhagen", place: null, toPlace: { label: "CPH", lat: 55.6, lng: 12.6, town: "Copenhagen" },
    });
    expect(legLine(f)).toBe("Leaves 09:00 Zürich time · lands 11:05 Copenhagen time · 2h 05");
  });
});
