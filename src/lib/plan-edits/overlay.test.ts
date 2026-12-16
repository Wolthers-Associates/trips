import { describe, expect, it } from "vitest";
import { item, johJohTrip } from "@/test/trip-fixture";
import type { SavedEdit } from "./outbox";
import { withEdits } from "./overlay";

const DAY = "2027-07-06";
const trip = johJohTrip({
  items: [
    item({ id: "v", kind: "visit", title: "Cooxupé", day: DAY, startMin: 600, endMin: 720, status: "proposed" }),
    item({ id: "m", kind: "meal", title: "Lunch · Cantina", day: DAY, startMin: 720, endMin: 780 }),
    item({ id: "n", kind: "overnight", title: "Overnight · Old", day: DAY }),
  ],
});
const edit = (e: object) => ({ id: "e", tripKey: trip.key, label: "", state: "waiting", tries: 0, ...e }) as SavedEdit;
const after = (...edits: object[]) => withEdits(trip, edits.map(edit)).items;
const place = { name: "Novotel", placeId: "p", lat: -18.9, lng: -48.2, town: "Uberlândia" };

describe("withEdits", () => {
  it("gives the same plan back with nothing to add, and leaves other trips and failed edits out", () => {
    expect(withEdits(trip, [])).toBe(trip);
    expect(withEdits(trip, [edit({ tripKey: "OTHER", name: "deleteItem", args: ["v"] }), edit({ state: "failed", name: "deleteItem", args: ["v"] })])).toBe(trip);
  });

  it("takes a deleted item out", () => expect(after({ name: "deleteItem", args: ["m"] }).map((i) => i.id)).toEqual(["v", "n"]));

  it("moves a block at once, keeping its length, and renames a meal by its hour", () => {
    expect(after({ name: "moveItem", args: ["m", "2027-07-07", 1140] })[1]).toMatchObject({ day: "2027-07-07", startMin: 1140, endMin: 1200, title: "Dinner · Cantina" });
  });

  it("adds a meal under its own id, once, and later edits reach it", () => {
    const add = { name: "addMeal", args: [trip.key, DAY, 1140, "new"] };
    const items = after(add, add, { name: "moveItem", args: ["new", DAY, 1200] });
    expect(items.filter((i) => i.id === "new")).toEqual([expect.objectContaining({ title: "Dinner", startMin: 1200, endMin: 1260 })]);
    expect(after(add, { name: "deleteItem", args: ["new"] })).toHaveLength(3);
  });

  it("puts a stop after the block it follows", () => {
    expect(after({ name: "addBlock", title: "Novotel", args: [trip.key, "stop", place, { afterItemId: "m" }, "s"] })[3]).toMatchObject({ id: "s", title: "Novotel", day: DAY, startMin: 810 });
  });

  it("replaces the night's hotel", () => {
    const nights = after({ name: "setOvernight", args: [trip.key, "g1", DAY, place, "h"] }).filter((i) => i.kind === "overnight");
    expect(nights).toEqual([expect.objectContaining({ id: "h", title: expect.stringContaining("Novotel") })]);
  });

  it("shows new times and a new status", () => {
    expect(after({ name: "setVisitTimes", args: ["v", 660, 800] }, { name: "setVisitStatus", args: ["v", "confirmed", "ok"] })[0]).toMatchObject({ startMin: 660, endMin: 800, status: "confirmed", statusNote: "ok" });
  });
});
