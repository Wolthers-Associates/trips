import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { itemsOnDay, nightOnBoard, runsPastDay } from "./segments";

describe("itemsOnDay", () => {
  it("cuts an overnight flight into a leaving piece and a landing piece", () => {
    const f = item({ id: "f1", kind: "flight", day: "2026-09-14", startMin: 1300, endDay: "2026-09-15", endMin: 785 });
    expect(itemsOnDay([f], "2026-09-14")).toEqual([expect.objectContaining({ id: "f1", startMin: 1300, endMin: 1440, piece: "first" })]);
    expect(itemsOnDay([f], "2026-09-15")).toEqual([expect.objectContaining({ id: "f1", day: "2026-09-15", startMin: 0, endMin: 785, piece: "last" })]);
  });

  it("runs a middle day of a long leg from midnight to midnight", () => {
    const f = item({ id: "f1", kind: "train", day: "2026-09-14", startMin: 1300, endDay: "2026-09-16", endMin: 300 });
    expect(itemsOnDay([f], "2026-09-15")).toEqual([expect.objectContaining({ startMin: 0, endMin: 1440, piece: "middle" })]);
  });

  it("repeats an event's daily hours on each of its days", () => {
    const e = item({ id: "e1", kind: "event", day: "2026-09-14", startMin: 540, endMin: 1080, endDay: "2026-09-16" });
    const pieces = ["2026-09-14", "2026-09-15", "2026-09-16"].map((d) => itemsOnDay([e], d)[0]);
    expect(pieces.map((p) => [p.startMin, p.endMin, p.piece])).toEqual([
      [540, 1080, "first"],
      [540, 1080, "middle"],
      [540, 1080, "last"],
    ]);
  });

  it("leaves one-day rows alone, with no piece", () => {
    const v = item({ id: "v1", kind: "visit", day: "2026-09-14", startMin: 600, endMin: 660 });
    const same = item({ id: "v2", kind: "event", day: "2026-09-14", endDay: "2026-09-14" });
    const out = itemsOnDay([v, same], "2026-09-14");
    expect(out[0]).toBe(v);
    expect(out[1]).toBe(same);
    expect(out[0].piece).toBeUndefined();
    expect(itemsOnDay([v], "2026-09-15")).toEqual([]);
  });

  it("runsPastDay is true only when the row ends on a later day", () => {
    expect(runsPastDay(item({ day: "2026-09-14", endDay: "2026-09-15" }))).toBe(true);
    expect(runsPastDay(item({ day: "2026-09-14", endDay: null }))).toBe(false);
    expect(runsPastDay(item({ day: "2026-09-14", endDay: "2026-09-14" }))).toBe(false);
  });
});

describe("nightOnBoard", () => {
  const f = item({ kind: "flight", day: "2027-07-06", endDay: "2027-07-07", title: "Flight GRU → ZRH" });
  it("finds the leg running through the night after `day`", () => {
    expect(nightOnBoard([f], "2027-07-06")).toBe(f);
    expect(nightOnBoard([f], "2027-07-07")).toBeUndefined();
    expect(nightOnBoard([f], "2027-07-05")).toBeUndefined();
  });
  it("ignores events and same-day legs", () => {
    const ev = item({ kind: "event", day: "2027-07-06", endDay: "2027-07-08" });
    const same = item({ kind: "train", day: "2027-07-06", endDay: "2027-07-06" });
    expect(nightOnBoard([ev, same], "2027-07-06")).toBeUndefined();
  });
});
