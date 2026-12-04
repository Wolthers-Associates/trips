import { describe, expect, it } from "vitest";
import { arrivalMin, blockTitle, deleteConfirm, mirrorUpdates } from "./blocks";
import type { PlanItem } from "./types";

const tivoli = { label: "Tivoli São Paulo", lat: -23.6, lng: -46.7, town: "São Paulo", placeId: "p1" };
const gru = { label: "Guarulhos airport (GRU)", lat: -23.4, lng: -46.5, town: "Guarulhos", placeId: "p2" };

function item(over: Partial<PlanItem>): PlanItem {
  return {
    id: "x", groupId: "g1", day: "2026-12-14", kind: "visit", startMin: 600, endMin: 660, title: "t", subtitle: null, companyId: null,
    place: null, locationPrecision: null, status: null, statusNote: null, notes: null, distanceM: null, durationS: null, roadNames: [],
    polyline: null, isEstimate: false, sort: 0, hostContactId: null, hostName: null, hostRole: null, ...over,
  };
}

describe("blocks", () => {
  it("titles a pickup, a drop-off and a stop", () => {
    expect(blockTitle("start", "Tivoli São Paulo")).toBe("Pick up · Tivoli São Paulo");
    expect(blockTitle("finish", "Guarulhos airport (GRU)")).toBe("Drop off · Guarulhos airport (GRU)");
    expect(blockTitle("stop", "Fazenda X")).toBe("Fazenda X");
  });

  it("arrives at previous end plus drive, rounded up to 5", () => {
    expect(arrivalMin(315, 13_820)).toBe(550);
  });

  it("mirrors a leading pickup onto the trip's start", () => {
    const items = [
      item({ id: "a", day: "2026-12-13", kind: "overnight", startMin: null, endMin: null }),
      item({ id: "b", day: "2026-12-14", kind: "start", startMin: 300, endMin: 315, place: tivoli }),
    ];
    expect(mirrorUpdates(items)).toEqual({ startPlace: tivoli });
  });

  it("leaves the start alone for a mid-trip pickup", () => {
    const items = [item({ day: "2026-12-14" }), item({ id: "b", day: "2026-12-16", kind: "start", place: tivoli })];
    expect(mirrorUpdates(items)).toEqual({});
  });

  it("mirrors a trailing drop-off onto the trip's end", () => {
    const items = [item({ day: "2026-12-17" }), item({ id: "b", day: "2026-12-18", kind: "finish", place: gru })];
    expect(mirrorUpdates(items)).toEqual({ endPlace: gru });
  });

  it("leaves the end alone for a mid-trip drop-off", () => {
    const items = [item({ id: "b", day: "2026-12-16", kind: "finish", place: gru }), item({ day: "2026-12-17" })];
    expect(mirrorUpdates(items)).toEqual({});
  });

  it("words the delete confirmation by what goes with the item", () => {
    expect(deleteConfirm(item({ title: "Cooxupé", status: "confirmed" }))).toEqual({ text: "Cooxupé has confirmed this visit. Delete it anyway?", confirmLabel: "Delete" });
    expect(deleteConfirm(item({ title: "Cooxupé", status: "declined" })).text).toBe("Cooxupé has declined this visit. Delete it anyway?");
    expect(deleteConfirm(item({ title: "Cooxupé", status: "proposed", statusNote: "call first" })).text).toBe("Delete Cooxupé? Its note and host go with it.");
    expect(deleteConfirm(item({ title: "Cooxupé", hostName: "Ana" })).text).toBe("Delete Cooxupé? Its note and host go with it.");
    expect(deleteConfirm(item({ kind: "overnight", title: "Overnight · Tivoli São Paulo", day: "2026-12-13" }))).toEqual({
      text: "Remove Tivoli São Paulo from Sun 13 Dec?", confirmLabel: "Remove",
    });
    expect(deleteConfirm(item({ kind: "stop", title: "Fazenda X" }))).toEqual({ text: "Delete Fazenda X?", confirmLabel: "Delete" });
  });
});
