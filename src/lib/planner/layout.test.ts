import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { blockBox, fitPxPerHour, gridHours, laneBox, minutesAt } from "./layout";

describe("blockBox", () => {
  it("positions a block on the 05:00–21:00 grid at 48px per hour", () => {
    expect(blockBox(420, 750)).toEqual({ top: 96, height: 264 });
  });

  it("draws a 05:00 pickup at 05:00, not at 06:00", () => {
    expect(blockBox(300, 315)).toEqual({ top: 0, height: 18 });
    expect(blockBox(300, 360)).toEqual({ top: 0, height: 48 });
  });

  it("clips blocks to the visible window and keeps a minimum height", () => {
    expect(blockBox(240, 400)).toEqual({ top: 0, height: 80 });
    expect(blockBox(1250, 1400)).toEqual({ top: 760, height: 18 });
    expect(blockBox(600, 605)).toEqual({ top: 240, height: 18 });
  });
});

describe("laneBox", () => {
  it("splits a day column into side-by-side lanes per group", () => {
    expect(laneBox(0, 1)).toEqual({ leftPct: 0, widthPct: 100 });
    expect(laneBox(1, 2)).toEqual({ leftPct: 50, widthPct: 50 });
  });
});

describe("measured scale", () => {
  it("fits the hours to the space, never below 28px per hour", () => {
    expect(fitPxPerHour(960)).toBe(60);
    expect(fitPxPerHour(300)).toBe(28);
  });
  it("uses a custom scale for boxes and minutes", () => {
    expect(blockBox(480, 540, { pxPerHour: 40 })).toEqual({ top: 120, height: 40 });
    expect(minutesAt(80, { pxPerHour: 40 })).toBe(420);
  });
});

describe("gridHours", () => {
  it("keeps 05-21 for a Brazil day and stretches for a late flight", () => {
    expect(gridHours([item({ startMin: 540, endMin: 660 })])).toEqual({ fromHour: 5, toHour: 21 });
    expect(gridHours([item({ kind: "flight", day: "d", startMin: 1300, endDay: "e", endMin: 785 })])).toEqual({ fromHour: 0, toHour: 24 });
  });

  it("ignores items without a start and rounds out to whole hours", () => {
    expect(gridHours([item({ startMin: null, endMin: null })])).toEqual({ fromHour: 5, toHour: 21 });
    expect(gridHours([item({ startMin: 200, endMin: 1290 })])).toEqual({ fromHour: 3, toHour: 22 });
  });

  it("fits a stretched day into the available height", () => {
    expect(fitPxPerHour(960, { fromHour: 0, toHour: 24 })).toBe(40);
    expect(fitPxPerHour(960)).toBe(60);
  });

  it("offsets minutesAt and blockBox by the grid's first hour", () => {
    expect(minutesAt(48, { fromHour: 0 })).toBe(60);
    expect(blockBox(60, 120, { fromHour: 0, toHour: 24 })).toEqual({ top: 48, height: 48 });
  });
});
