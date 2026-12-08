import { describe, expect, it } from "vitest";
import { item, johJohTrip } from "@/test/trip-fixture";
import { buildDayIcs } from "./ics";

const gruZrh = () => item({
  id: "fl1", kind: "flight", day: "2026-09-14", startMin: 21 * 60 + 40, endDay: "2026-09-15", endMin: 13 * 60 + 5,
  title: "Flight GRU → ZRH", subtitle: "LX 93", bookingRef: "XK4P2L", zone: "America/Sao_Paulo", toZone: "Europe/Zurich",
  place: { label: "GRU", lat: -23.4356, lng: -46.4731, town: "Guarulhos" }, toPlace: { label: "ZRH", lat: 47.4582, lng: 8.5555, town: "Kloten" },
});
const LINE = "Leaves 21:40 São Paulo time · lands Tue 15 Sep 13:05 Zürich time · 10h 25";
const overseas = (over = {}) => johJohTrip({ startDate: "2026-09-14", endDate: "2026-09-15", items: [gruZrh()], ...over });

describe("buildDayIcs", () => {
  it("writes one floating-time event per timed item of the day", () => {
    const ics = buildDayIcs(johJohTrip(), "2027-07-06");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART:20270706T140000");
    expect(ics).toContain("DTEND:20270706T163000");
    expect(ics).toContain("SUMMARY:Cooxupé");
    expect(ics).toContain("SUMMARY:Depart Santos (Imigrantes\\, Bandeirantes\\, Anhanguera)");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics).not.toContain("Overnight");
  });

  it("writes a finish as one event", () => {
    const trip = johJohTrip({ items: [item({ kind: "finish", startMin: 900, endMin: 915, title: "Drop off · Guarulhos airport (GRU)" })] });
    const ics = buildDayIcs(trip, "2027-07-06");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("SUMMARY:Drop off · Guarulhos airport (GRU)");
  });

  it("writes a flight in UTC, with the whole row's times, in each day's file it touches", () => {
    for (const day of ["2026-09-14", "2026-09-15"]) {
      const ics = buildDayIcs(overseas(), day);
      expect(ics).toContain("DTSTART:20260915T004000Z"); // 21:40 São Paulo (UTC-3)
      expect(ics).toContain("DTEND:20260915T110500Z"); // 13:05 Zürich (UTC+2)
      expect(ics).toContain("UID:fl1@trips.wolthers.com");
      expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
      expect(ics).not.toContain("XK4P2L");
    }
    expect(buildDayIcs(overseas(), "2026-09-16")).not.toContain("BEGIN:VEVENT");
  });

  it("writes a multi-day event once per day, floating, with its daily hours", () => {
    const ev = item({ id: "ev1", kind: "event", day: "2026-09-14", endDay: "2026-09-16", startMin: 540, endMin: 1020, title: "Expo" });
    const ics = buildDayIcs(overseas({ items: [ev] }), "2026-09-15");
    expect(ics).toContain("DTSTART:20260915T090000");
    expect(ics).toContain("DTEND:20260915T170000");
    expect(ics).toContain("UID:ev1-2026-09-15@trips.wolthers.com");
  });

  it("keeps a multi-day event's own id on its last day", () => {
    const ev = item({ id: "ev1", kind: "event", day: "2026-09-14", endDay: "2026-09-16", startMin: 540, endMin: 1020, title: "Expo" });
    const ics = buildDayIcs(overseas({ items: [ev] }), "2026-09-16");
    expect(ics).toContain("UID:ev1-2026-09-16@trips.wolthers.com");
    expect(ics).toContain("DTSTART:20260916T090000");
  });

  it("stamps a leg without zones floating, ending on its end day", () => {
    const leg = { ...gruZrh(), zone: null, toZone: null };
    const ics = buildDayIcs(overseas({ items: [leg] }), "2026-09-14");
    expect(ics).toContain("DTSTART:20260914T214000");
    expect(ics).toContain("DTEND:20260915T130500");
  });
});
