import { describe, expect, it } from "vitest";
import { includesLunch, parseProgramme, programmeRows } from "./programme";

describe("programme", () => {
  it("reads the column forgivingly, in time order", () => {
    expect(parseProgramme(null)).toEqual([]);
    expect(
      parseProgramme([
        { at: 180, label: " Lunch " },
        { at: 0, label: "Quality department", person: "Paulo Souza" },
        { at: -5, label: "bad" },
        { at: 30, label: "   " },
        { at: "x", label: "bad" },
      ]),
    ).toEqual([
      { at: 0, label: "Quality department", person: "Paulo Souza" },
      { at: 180, label: "Lunch", person: null },
    ]);
  });

  it("puts the parts on the clock: each runs until the next starts, the last until the visit ends", () => {
    const parts = [
      { at: 0, label: "Quality department", person: "Paulo Souza" },
      { at: 180, label: "Lunch", person: null },
      { at: 270, label: "Presentations", person: null },
    ];
    expect(programmeRows(parts, 540, 1080)).toEqual([
      { startMin: 540, endMin: 720, label: "Quality department", person: "Paulo Souza" },
      { startMin: 720, endMin: 810, label: "Lunch", person: null },
      { startMin: 810, endMin: 1080, label: "Presentations", person: null },
    ]);
  });

  it("leaves out parts that start once a shortened visit is over", () => {
    const parts = [{ at: 0, label: "Cupping", person: null }, { at: 150, label: "Warehouse", person: null }];
    expect(programmeRows(parts, 480, 600)).toEqual([{ startMin: 480, endMin: 600, label: "Cupping", person: null }]);
    expect(programmeRows(parts, null, 600)).toEqual([]);
  });

  it("knows when lunch is part of the visit", () => {
    expect(includesLunch([{ at: 180, label: "Lunch at the cooperative", person: null }])).toBe(true);
    expect(includesLunch([{ at: 180, label: "Almoço", person: null }])).toBe(true);
    expect(includesLunch([{ at: 0, label: "Cupping", person: null }])).toBe(false);
    expect(includesLunch(undefined)).toBe(false);
  });
});
