import { describe, expect, it } from "vitest";
import { dayCountLine, driveDetail, driveHeadline, isWalk, statusLabel } from "./describe";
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

  it("words a walk", () => {
    const walk = drive({ title: "Walk to Zürich", durationS: 480, distanceM: null, roadNames: [] });
    expect(driveDetail(walk)).toBe("Walk 8 min");
    expect(driveDetail({ ...walk, isEstimate: true })).toBe("Walk ≈ 8 min");
    expect(driveDetail({ ...walk, distanceM: 600 })).toBe("Walk 8 min");
    expect(driveDetail({ ...walk, distanceM: 2400 })).toBe("Walk 8 min · 2 km");
    expect(isWalk(walk)).toBe(true);
    expect(isWalk(drive({}))).toBe(false);
  });

  it("labels visit statuses", () => {
    expect(statusLabel("confirmed")).toBe("Confirmed");
    expect(statusLabel("proposed")).toBe("Pending");
    expect(statusLabel("declined")).toBe("Declined");
  });
});

describe("dayCountLine", () => {
  const visit = (id: string) => drive({ id, kind: "visit", durationS: null, distanceM: null });
  it("counts visits and adds the drive time", () => {
    const items = [visit("v"), drive({ id: "m", kind: "meal", durationS: null }), drive({ id: "a", durationS: 3600 }), drive({ id: "b", durationS: 1800 })];
    expect(dayCountLine(items)).toBe("1 visit · 1h 30 drive");
    expect(dayCountLine([visit("a"), visit("b"), visit("c")])).toBe("3 visits");
    expect(dayCountLine([drive({})])).toBe("No visits · 5h 30 drive");
  });
});

describe("dayCountLine with walks and legs", () => {
  const mk = (p: Partial<PlanItem>) => drive(p);
  it("leaves walks out of the drive time and counts flights and trains", () => {
    const walk = mk({ title: "Walk to Zürich", durationS: 480 });
    expect(dayCountLine([mk({}), walk])).toBe("No visits · 5h 30 drive");
    expect(dayCountLine([mk({ kind: "flight" })])).toBe("No visits · 1 flight");
    expect(dayCountLine([mk({ kind: "flight" }), mk({ kind: "flight" }), mk({ kind: "train" })])).toBe("No visits · 2 flights · 1 train");
    expect(dayCountLine([walk])).toBe("No visits");
  });
});
