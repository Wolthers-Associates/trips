import { describe, expect, it } from "vitest";
import { blockBox, fitPxPerHour, laneBox, minutesAt } from "./layout";

describe("blockBox", () => {
  it("positions a block on the 06:00–21:00 grid at 48px per hour", () => {
    expect(blockBox(420, 750)).toEqual({ top: 48, height: 264 });
  });

  it("clips blocks to the visible window and keeps a minimum height", () => {
    expect(blockBox(300, 400)).toEqual({ top: 0, height: 32 });
    expect(blockBox(1250, 1400)).toEqual({ top: 712, height: 18 });
    expect(blockBox(600, 605)).toEqual({ top: 192, height: 18 });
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
    expect(fitPxPerHour(900)).toBe(60);
    expect(fitPxPerHour(300)).toBe(28);
  });
  it("uses a custom scale for boxes and minutes", () => {
    expect(blockBox(480, 540, { pxPerHour: 40 })).toEqual({ top: 80, height: 40 });
    expect(minutesAt(80, { pxPerHour: 40 })).toBe(480);
  });
});
