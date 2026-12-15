import { describe, expect, it } from "vitest";
import { parsePoints, saidLines, stringList } from "./live";

describe("parsePoints", () => {
  it("keeps points with a section and a text, tidied", () => {
    expect(parsePoints({ points: [{ section: " Quality ", text: "Clean\n cups." }, { section: "", text: "a" }, { section: "a" }, "x", null] })).toEqual([
      { section: "Quality", text: "Clean cups." },
    ]);
  });
  it("is null for anything that isn't a list of points, and empty for an empty one", () => {
    for (const raw of [null, "x", [], {}, { points: {} }]) expect(parsePoints(raw)).toBeNull();
    expect(parsePoints({ points: [] })).toEqual([]);
  });
  it("caps how many and how long", () => {
    const points = parsePoints({ points: Array.from({ length: 50 }, () => ({ section: "s".repeat(90), text: "t".repeat(900) })) })!;
    expect(points).toHaveLength(12);
    expect(points[0].section).toHaveLength(60);
    expect(points[0].text).toHaveLength(280);
  });
});

describe("saidLines", () => {
  it("keeps the last lines that have text", () => {
    expect(saidLines([{ text: "a" }, { text: " " }, 3, { text: "b", lang: "pt", speaker: "1", translation: "B" }, { text: "c" }], 2)).toEqual([
      { speaker: "1", lang: "pt", text: "b", translation: "B" },
      { speaker: null, lang: "und", text: "c", translation: null },
    ]);
    expect(saidLines("x", 2)).toEqual([]);
  });
});

describe("stringList", () => {
  it("keeps the last strings that say something, capped", () => {
    expect(stringList(["a", "", 3, " b ", "cccc"], 2, 3)).toEqual(["b", "ccc"]);
    expect(stringList({ a: 1 }, 2, 3)).toEqual([]);
  });
});
