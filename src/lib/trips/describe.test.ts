import { describe, expect, it } from "vitest";
import { driveDetail, driveHeadline, statusLabel } from "./describe";
import type { PlanItem } from "./types";

const drive = (p: Partial<PlanItem>): PlanItem => ({
  id: "d", groupId: "g", day: "2027-07-06", kind: "drive", startMin: 420, endMin: 750, title: "Depart Santos", subtitle: null,
  companyId: null, place: null, locationPrecision: null, status: null, statusNote: null, notes: null,
  distanceM: 440_000, durationS: 19_800, roadNames: ["Imigrantes", "Bandeirantes", "Anhanguera"], polyline: null, isEstimate: false, sort: 0, hostContactId: null, hostName: null, hostRole: null, ...p,
});

describe("drive wording", () => {
  it("puts road names in brackets after the departure", () => {
    expect(driveHeadline(drive({}))).toBe("Depart Santos (Imigrantes, Bandeirantes, Anhanguera)");
    expect(driveHeadline(drive({ title: "Depart for Varginha", roadNames: [] }))).toBe("Depart for Varginha");
  });

  it("shows time and distance, marking estimates", () => {
    expect(driveDetail(drive({}))).toBe("Drive 5h 30 · 440 km");
    expect(driveDetail(drive({ isEstimate: true }))).toBe("Drive ≈ 5h 30 · 440 km");
  });

  it("labels visit statuses", () => {
    expect(statusLabel("confirmed")).toBe("Confirmed");
    expect(statusLabel("proposed")).toBe("Pending");
    expect(statusLabel("declined")).toBe("Declined");
  });
});
