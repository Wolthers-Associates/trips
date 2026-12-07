import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { blockEntries, nightEntries, slotEntries } from "./menu-entries";

const labels = (e: { label: string }[]) => e.map((x) => x.label);

describe("menu entries", () => {
  it("offers six entries on an empty slot, in order", () => {
    expect(labels(slotEntries())).toEqual([
      "Start here (pick up)…",
      "Add a stop (hotel, town or address)…",
      "Add a company visit…",
      "Lunch here",
      "Finish here (drop off)…",
      "Hotel for this night…",
    ]);
  });

  it("drops Start here once the trip has a start, and Finish here once it has a finish", () => {
    expect(labels(slotEntries([item({ kind: "start" })]))).not.toContain("Start here (pick up)…");
    expect(labels(slotEntries([item({ kind: "start" })]))).toContain("Finish here (drop off)…");
    expect(labels(slotEntries([item({ kind: "start" }), item({ kind: "finish" })]))).toEqual([
      "Add a stop (hotel, town or address)…",
      "Add a company visit…",
      "Lunch here",
      "Hotel for this night…",
    ]);
  });

  it("gives a visit, start and stop Edit, Add next destination and Delete", () => {
    for (const kind of ["visit", "start", "stop"] as const) {
      expect(labels(blockEntries(item({ kind }), { canMap: false }))).toEqual(["Edit…", "Add next destination…", "Delete"]);
    }
    expect(blockEntries(item({ kind: "visit" }), { canMap: false })[0].action).toBe("edit-visit");
    expect(blockEntries(item({ kind: "stop" }), { canMap: false })[0].action).toBe("edit-block");
  });

  it("gives a finish Edit and Delete only", () => {
    expect(labels(blockEntries(item({ kind: "finish" }), { canMap: false }))).toEqual(["Edit…", "Delete"]);
  });

  it("gives a meal Change restaurant and Delete", () => {
    expect(labels(blockEntries(item({ kind: "meal" }), { canMap: false }))).toEqual(["Change restaurant…", "Delete"]);
  });

  it("gives a drive Open in Google Maps only when it can be mapped", () => {
    expect(labels(blockEntries(item({ kind: "drive" }), { canMap: true }))).toEqual(["Open in Google Maps"]);
    expect(blockEntries(item({ kind: "drive" }), { canMap: false })).toEqual([]);
  });

  it("lets the drive home at the end of the trip go, by ending the trip at the last stop", () => {
    const entries = blockEntries(item({ kind: "drive" }), { canMap: true, endsAt: "COOXUPE" });
    expect(labels(entries)).toEqual(["Open in Google Maps", "Delete (end the trip at COOXUPE)"]);
    expect(entries[1].action).toBe("end-here");
  });

  it("gives a night Change hotel and Remove, or just Hotel for this night", () => {
    expect(labels(nightEntries(item({ kind: "overnight" })))).toEqual(["Change hotel…", "Remove"]);
    expect(labels(nightEntries(undefined))).toEqual(["Hotel for this night…"]);
  });
});
