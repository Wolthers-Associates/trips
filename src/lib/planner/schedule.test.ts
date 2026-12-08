import { describe, expect, it } from "vitest";
import { buildSchedule, type Stop } from "./schedule";
import type { Leg } from "@/lib/routing/google";

const leg = (minutes: number, km: number): Leg => ({ distanceM: km * 1000, durationS: minutes * 60, roadNames: [], polyline: "", isEstimate: false });
const stop = (id: string, label: string, town: string): Stop => ({ id, label, town, lat: 0, lng: 0, visitMin: 120, companyId: id });
const santos = { label: "Santos", lat: -23.96, lng: -46.33 };

describe("buildSchedule", () => {
  it("adds no Lunch of its own for a visit whose programme has lunch", () => {
    const coox = { ...stop("g", "Cooxupé", "Guaxupé"), lunchIncluded: true };
    const r = buildSchedule({ days: ["2027-07-06"], start: santos, end: santos, stops: [coox], legs: [leg(330, 440), leg(330, 440)] });
    expect(r.items.filter((i) => i.kind === "meal")).toEqual([]);
    expect(r.items.find((i) => i.kind === "visit")).toMatchObject({ startMin: 750 });
  });

  it("lays out the Santos → Guaxupé → Varginha trip with lunch and an overnight", () => {
    const guaxupe = stop("g", "Cooxupé", "Guaxupé");
    const varginha = stop("v", "Exporter", "Varginha");
    const r = buildSchedule({
      days: ["2027-07-06", "2027-07-07"],
      start: santos,
      end: santos,
      stops: [guaxupe, varginha],
      legs: [leg(330, 440), leg(165, 190), leg(330, 400)],
    });
    expect(r.items[0]).toMatchObject({ day: "2027-07-06", kind: "drive", startMin: 420, endMin: 750, title: "Depart Santos" });
    expect(r.items[1]).toMatchObject({ kind: "meal", startMin: 750, endMin: 810, title: "Lunch" });
    expect(r.items[2]).toMatchObject({ kind: "visit", startMin: 810, endMin: 930, title: "Cooxupé", stopId: "g" });
    expect(r.items.find((i) => i.kind === "overnight")).toMatchObject({ day: "2027-07-06", title: "Overnight · Guaxupé" });
    expect(r.items.find((i) => i.day === "2027-07-07" && i.kind === "drive")!.title).toBe("Depart Guaxupé");
    expect(r.unscheduled).toEqual([]);
  });

  it("names mid-day drives by their destination", () => {
    const a = stop("a", "Farm", "Guaxupé");
    const b = stop("b", "Exporter", "Varginha");
    const r = buildSchedule({ days: ["2027-07-07"], start: santos, end: santos, stops: [a, b], legs: [leg(30, 20), leg(165, 190), leg(60, 50)] });
    const drives = r.items.filter((i) => i.kind === "drive");
    expect(drives[1].title).toBe("Depart for Varginha");
  });

  it("returns stops that don't fit instead of dropping them", () => {
    const stops = Array.from({ length: 6 }, (_, i) => stop(`s${i}`, `Stop ${i}`, `Town ${i}`));
    const r = buildSchedule({ days: ["2027-07-06"], start: santos, end: santos, stops, legs: Array.from({ length: 7 }, () => leg(60, 50)) });
    expect(r.unscheduled.length).toBeGreaterThan(0);
    const scheduled = r.items.filter((i) => i.kind === "visit").map((i) => i.stopId);
    const all = [...scheduled, ...r.unscheduled.map((s) => s.id)].sort();
    expect(all).toEqual(stops.map((s) => s.id).sort());
  });

  it("does not show drives under 2 km", () => {
    const a = stop("a", "Mill", "Guaxupé");
    const b = stop("b", "Warehouse", "Guaxupé");
    const r = buildSchedule({ days: ["2027-07-06"], start: santos, end: santos, stops: [a, b], legs: [leg(60, 50), leg(3, 0.8), leg(60, 50)] });
    const drives = r.items.filter((i) => i.kind === "drive");
    expect(drives).toHaveLength(2);
  });

  it("keeps the drive home on the last day within the day, moving late stops to unscheduled", () => {
    const a = stop("a", "Cerrado farm", "Patrocínio");
    const b = stop("b", "Cerrado mill", "Patrocínio");
    const r = buildSchedule({ days: ["2027-07-09"], start: santos, end: santos, stops: [a, b], legs: [leg(60, 50), leg(240, 300), leg(480, 600)] });
    const last = r.items[r.items.length - 1];
    expect(last).toMatchObject({ kind: "drive", title: "Depart for Santos" });
    expect(last.endMin!).toBeLessThanOrEqual(24 * 60 - 1);
    expect(r.unscheduled.map((s) => s.id)).toContain("b");
  });

  it("still ends with the drive home when stops overflow the days", () => {
    const stops = Array.from({ length: 6 }, (_, i) => stop(`s${i}`, `Stop ${i}`, `Town ${i}`));
    const r = buildSchedule({ days: ["2027-07-06"], start: santos, end: santos, stops, legs: Array.from({ length: 7 }, () => leg(60, 50)) });
    expect(r.items[r.items.length - 1]).toMatchObject({ kind: "drive", title: "Depart for Santos" });
    expect(r.items.some((i) => i.kind === "overnight" && i.day === "2027-07-06")).toBe(false);
  });

  it("starts the first drive at firstDayStartMin", () => {
    const a = stop("a", "Farm", "Guaxupé");
    const r = buildSchedule({ days: ["2027-07-06"], start: santos, end: santos, stops: [a], legs: [leg(60, 50), leg(60, 50)], firstDayStartMin: 315 });
    expect(r.items.find((i) => i.kind === "drive")).toMatchObject({ startMin: 315 });
  });

  it("uses lastDayHomeByMin as the latest time to be home on the last day", () => {
    const a = stop("a", "Farm", "Guaxupé");
    const input = { days: ["2027-07-06"], start: santos, end: santos, stops: [a], legs: [leg(360, 300), leg(120, 100)] };
    // Visit ends at 16:00 (420 + 360, lunch 60, visit 120 = 960); 2 h home means 18:00.
    expect(buildSchedule(input).unscheduled).toEqual([]);
    expect(buildSchedule({ ...input, lastDayHomeByMin: 900 }).unscheduled.map((s) => s.id)).toEqual(["a"]);
  });
});
