import { describe, expect, it } from "vitest";
import { item, johJohTrip } from "@/test/trip-fixture";
import { buildTripFeed, foldLine } from "./feed";
import type { PlanItem, TripView } from "./types";

const URL_ = "https://trips.wolthers.com/trips/JOH-JUL27";
const SP = "America/Sao_Paulo";
const farm = { label: "Farm", lat: -21.35, lng: -46.6 };
const raw = (trip: TripView) => buildTripFeed(trip, URL_, new Date("2027-07-01T12:00:00Z"));
const feed = (trip: TripView) => raw(trip).replace(/\r\n /g, "");
const only = (...items: Partial<PlanItem>[]) => feed(johJohTrip({ items: items.map((i, n) => item({ id: `i${n}`, ...i })) }));
const count = (s: string) => (s.match(/BEGIN:VEVENT/g) ?? []).length;
const event = (s: string, uid: string) => s.split("BEGIN:VEVENT").find((e) => e.includes(`UID:${uid}@`)) ?? "";

describe("buildTripFeed", () => {
  it("holds every day of the trip, named after it", () => {
    const ics = feed(johJohTrip());
    expect(count(ics)).toBe(7);
    expect(ics).toContain("X-WR-CALNAME:Joh Joh origin trip (JOH-JUL27)");
    expect(ics).toContain("SUMMARY:Farm visit");
    expect(ics).toContain("SUMMARY:Cooxupé");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("writes real instants, not floating times", () => {
    const e = event(only({ startMin: 840, endMin: 990, title: "Cooxupé", place: farm, zone: SP }), "i0");
    expect(e).toContain("DTSTART:20270706T170000Z");
    expect(e).toContain("DTEND:20270706T193000Z");
  });

  it("puts a drive after a flight on the clock where it lands, and one before it where it leaves", () => {
    const flight: Partial<PlanItem> = { id: "fl", kind: "flight", day: "2026-09-14", startMin: 1300, endDay: "2026-09-15", endMin: 425, title: "Flight GRU → ZRH", bookingRef: "XK4P2L",
      place: { label: "GRU", lat: -23.4, lng: -46.4 }, toPlace: { label: "ZRH", lat: 47.4, lng: 8.5 }, zone: SP, toZone: "Europe/Zurich" };
    const ics = only({ id: "a", kind: "drive", day: "2026-09-14", startMin: 1120, endMin: 1210, title: "Depart for GRU", durationS: 5400 }, flight,
      { id: "b", kind: "drive", day: "2026-09-15", startMin: 570, endMin: 600, title: "Depart Zürich", durationS: 1800 });
    expect(event(ics, "a")).toContain("DTSTART:20260914T214000Z"); // 18:40 São Paulo
    expect(event(ics, "b")).toContain("DTSTART:20260915T073000Z"); // 09:30 Zürich
    expect(event(ics, "fl")).toContain("DTSTART:20260915T004000Z");
    expect(event(ics, "fl")).toContain("DTEND:20260915T050500Z");
    expect(count(ics)).toBe(3);
    expect(ics).not.toContain("XK4P2L");
  });

  it("shows hotel nights and untimed items all day, without marking anyone busy", () => {
    const ics = only({ kind: "overnight", title: "Overnight · Hotel", day: "2027-07-31", place: farm }, { kind: "meal", title: "Dinner" });
    for (const uid of ["i0", "i1"]) expect(event(ics, uid)).toContain("TRANSP:TRANSPARENT");
    expect(event(ics, "i0")).toContain("DTSTART;VALUE=DATE:20270731");
    expect(event(ics, "i0")).toContain("DTEND;VALUE=DATE:20270801");
  });

  it("gives an item with no end half an hour", () => {
    const e = event(only({ startMin: 600, title: "Pick up", zone: SP, place: farm }), "i0");
    expect(e).toContain("DTSTART:20270706T130000Z");
    expect(e).toContain("DTEND:20270706T133000Z");
  });

  it("marks visits confirmed or tentative, and leaves a declined one out", () => {
    const ics = only({ startMin: 600, endMin: 660, status: "confirmed" }, { startMin: 700, endMin: 760, status: "proposed" }, { startMin: 800, endMin: 860, status: "declined" });
    expect(event(ics, "i0")).toContain("STATUS:CONFIRMED");
    expect(event(ics, "i1")).toContain("STATUS:TENTATIVE");
    expect(count(ics)).toBe(2);
  });

  it("leaves out a short drive to a meal, like the itinerary", () => {
    const ics = only({ kind: "drive", startMin: 1134, endMin: 1140, durationS: 360, sort: 0, title: "Depart for Dinner" }, { kind: "meal", startMin: 1140, endMin: 1200, title: "Dinner", place: farm, zone: SP });
    expect(count(ics)).toBe(1);
  });

  it("writes an event that runs several days once a day, each with its own id", () => {
    const ics = only({ kind: "event", day: "2027-07-06", endDay: "2027-07-08", startMin: 540, endMin: 1020, title: "Expo", zone: SP, place: farm });
    expect(count(ics)).toBe(3);
    expect(event(ics, "i0-2027-07-07")).toContain("DTSTART:20270707T120000Z");
    expect(event(ics, "i0-2027-07-07")).toContain("DTEND:20270707T200000Z");
  });

  it("carries the host, the programme and the trip's link", () => {
    const e = event(only({ startMin: 780, endMin: 1080, title: "Veloso", hostName: "Gabriel", programme: [{ at: 0, label: "Lunch", person: null }, { at: 60, label: "Farm", person: "Gabriel" }] }), "i0");
    expect(e).toContain("Hosted by Gabriel");
    expect(e).toContain("13:00–14:00 Lunch\\n14:00–18:00 Farm (with Gabriel)");
    expect(e).toContain(`URL:${URL_}`);
  });

  it("names the group only when the trip splits", () => {
    const items = [item({ id: "a", groupId: "g1", startMin: 600, title: "Farm A" }), item({ id: "b", groupId: "g2", startMin: 600, title: "Farm B" })];
    expect(feed(johJohTrip({ items, groups: [{ id: "g1", name: "North" }, { id: "g2", name: "South" }] }))).toContain("SUMMARY:Farm B (South)");
    expect(feed(johJohTrip())).not.toContain("(Main)");
  });

  it("folds long lines at 75 bytes without splitting a character", () => {
    for (const line of raw(johJohTrip()).split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    const long = "SUMMARY:" + "ã".repeat(120);
    expect(foldLine(long).replace(/\r\n /g, "")).toBe(long);
  });
});
