import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { blockBefore, blockEntries, nightEntries, slotEntries } from "./menu-entries";

const labels = (e: { label: string }[]) => e.map((x) => x.label);

describe("menu entries", () => {
  it("offers eight entries on an empty slot, in order", () => {
    expect(labels(slotEntries())).toEqual([
      "Start here (pick up)…",
      "Add a stop (hotel, town or address)…",
      "Add a leg (train, flight, walk)…",
      "Add a company visit…",
      "Add an event…",
      "Lunch here",
      "Drive to the drop-off…",
      "Hotel for this night…",
    ]);
  });

  it("names the meal by the time clicked: breakfast, lunch, dinner from 18:00", () => {
    const meal = (min: number) => slotEntries([], min).find((e) => e.action === "add-meal")?.label;
    expect(meal(7 * 60)).toBe("Breakfast here");
    expect(meal(12 * 60)).toBe("Lunch here");
    expect(meal(18 * 60 + 30)).toBe("Dinner here");
  });

  it("drops Start here once the trip has a start, and Finish here once it has a finish", () => {
    expect(labels(slotEntries([item({ kind: "start" })]))).not.toContain("Start here (pick up)…");
    expect(labels(slotEntries([item({ kind: "start" })]))).toContain("Drive to the drop-off…");
    expect(labels(slotEntries([item({ kind: "start" }), item({ kind: "finish" })]))).toEqual([
      "Add a stop (hotel, town or address)…",
      "Add a leg (train, flight, walk)…",
      "Add a company visit…",
      "Add an event…",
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

  it("offers Add a leg and Add an event on an empty slot", () => {
    expect(slotEntries([]).map((e) => e.action)).toEqual(["add-start", "add-stop", "add-leg", "add-visit", "add-event", "add-meal", "add-finish", "hotel-night"]);
  });

  it("gives a flight or train Edit, Add next destination and Delete, and an event Edit and Delete", () => {
    for (const kind of ["flight", "train"] as const) {
      const entries = blockEntries(item({ kind }), { canMap: false });
      expect(labels(entries)).toEqual(["Edit…", "Add next destination…", "Delete"]);
      expect(entries[0].action).toBe("edit-leg");
    }
    const event = blockEntries(item({ kind: "event" }), { canMap: false });
    expect(labels(event)).toEqual(["Edit…", "Delete"]);
    expect(event[0].action).toBe("edit-event");
  });

  it("offers Walk instead on a drive between two blocks", () => {
    const visit = item({ kind: "visit" });
    const entries = blockEntries(item({ kind: "drive" }), { canMap: true, arrivesAt: visit });
    expect(labels(entries)).toEqual(["Open in Google Maps", "Walk instead"]);
    expect(entries[1].action).toBe("walk-instead");
  });

  it("offers Drive instead on a walk", () => {
    const entries = blockEntries(item({ kind: "drive" }), { canMap: true, arrivesAt: item({ kind: "stop", arriveBy: "walk" }) });
    expect(labels(entries)).toEqual(["Open in Google Maps", "Drive instead"]);
    expect(entries[1].action).toBe("drive-instead");
  });

  it("never offers Walk instead into a flight, nor either for the evening drive", () => {
    expect(labels(blockEntries(item({ kind: "drive" }), { canMap: true, arrivesAt: item({ kind: "flight" }) }))).toEqual(["Open in Google Maps"]);
    expect(labels(blockEntries(item({ kind: "drive" }), { canMap: true, arrivesAt: item({ kind: "train" }) }))).toContain("Walk instead");
    expect(labels(blockEntries(item({ kind: "drive" }), { canMap: true, endsAt: "COOXUPE" }))).toEqual(["Open in Google Maps", "Delete (end the trip at COOXUPE)"]);
  });

  it("gives a night Change hotel and Remove, or just Hotel for this night", () => {
    expect(labels(nightEntries(item({ kind: "overnight" })))).toEqual(["Change hotel…", "Remove"]);
    expect(labels(nightEntries(undefined))).toEqual(["Hotel for this night…"]);
  });

  it("offers a drop-off after a visit, stop, meal or leg while the trip has none", () => {
    const opts = { canMap: false, canDropOff: true };
    expect(labels(blockEntries(item({ kind: "visit" }), opts))).toEqual(["Edit…", "Add next destination…", "Drive to the drop-off…", "Delete"]);
    expect(labels(blockEntries(item({ kind: "stop" }), opts))).toContain("Drive to the drop-off…");
    expect(labels(blockEntries(item({ kind: "meal" }), opts))).toEqual(["Change restaurant…", "Drive to the drop-off…", "Delete"]);
    expect(labels(blockEntries(item({ kind: "flight" }), opts))).toContain("Drive to the drop-off…");
    for (const kind of ["finish", "drive", "event"] as const) expect(labels(blockEntries(item({ kind }), opts))).not.toContain("Drive to the drop-off…");
    expect(labels(blockEntries(item({ kind: "visit" }), { canMap: false }))).not.toContain("Drive to the drop-off…");
  });

  it("finds the day's last placed block at or before a time, for a drop-off to follow", () => {
    const place = { label: "x", lat: 0, lng: 0 };
    const items = [
      item({ id: "a", day: "2026-12-19", kind: "visit", startMin: 600, endMin: 810, place }),
      item({ id: "d", day: "2026-12-19", kind: "drive", startMin: 810, endMin: 910, place }),
      item({ id: "b", day: "2026-12-19", kind: "meal", startMin: 1140, endMin: 1200, place }),
      item({ id: "n", day: "2026-12-19", kind: "overnight", startMin: null, place }),
      item({ id: "c", day: "2026-12-18", kind: "visit", startMin: 900, endMin: 960, place }),
    ];
    expect(blockBefore(items, "2026-12-19", 840)?.id).toBe("a");
    expect(blockBefore(items, "2026-12-19", 1200)?.id).toBe("b");
    expect(blockBefore(items, "2026-12-19", 540)).toBeUndefined();
  });
});
