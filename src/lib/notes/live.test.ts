import { describe, expect, it } from "vitest";
import { parseLiveReply, stringList } from "./live";

describe("parseLiveReply", () => {
  it("keeps lines and points as given", () => {
    expect(
      parseLiveReply({
        lines: [
          { lang: "pt", text: "A safra foi menor no sul.", english: "The crop was smaller in the south." },
          { lang: "en", text: "Can you send the numbers?", english: "" },
        ],
        points: [{ section: "Crop and volumes", text: "Smaller crop in the south." }],
      }),
    ).toEqual({
      lines: [
        { lang: "pt", text: "A safra foi menor no sul.", english: "The crop was smaller in the south." },
        { lang: "en", text: "Can you send the numbers?", english: null },
      ],
      points: [{ section: "Crop and volumes", text: "Smaller crop in the south." }],
    });
  });

  it("is null for anything without the two lists", () => {
    expect(parseLiveReply(null)).toBeNull();
    expect(parseLiveReply("x")).toBeNull();
    expect(parseLiveReply({ lines: [] })).toBeNull();
    expect(parseLiveReply({ points: [] })).toBeNull();
    expect(parseLiveReply({ lines: {}, points: [] })).toBeNull();
  });

  it("gives an English line no translation, even when one came back", () => {
    expect(parseLiveReply({ lines: [{ lang: "en-GB", text: "Hello", english: "Hello there" }], points: [] })?.lines[0].english).toBeNull();
  });

  it("drops a translation that only repeats the line", () => {
    expect(parseLiveReply({ lines: [{ lang: "pt", text: "Ok", english: "Ok" }], points: [] })?.lines[0].english).toBeNull();
  });

  it("calls an odd language und, and lower-cases a good one", () => {
    const r = parseLiveReply({ lines: [{ lang: "Portuguese!", text: "a", english: "b" }, { lang: "PT_BR", text: "c", english: "d" }], points: [] });
    expect(r?.lines.map((l) => l.lang)).toEqual(["und", "pt-br"]);
  });

  it("drops empty lines, empty points and things that aren't objects", () => {
    const r = parseLiveReply({
      lines: [null, 3, { lang: "pt", text: "  " }, { lang: "pt", text: "Sim", english: 7 }],
      points: ["x", { section: "", text: "a" }, { section: "Quality", text: "" }, { section: "Quality", text: "Clean cups." }],
    });
    expect(r).toEqual({ lines: [{ lang: "pt", text: "Sim", english: null }], points: [{ section: "Quality", text: "Clean cups." }] });
  });

  it("caps how many and how long, and folds whitespace", () => {
    const r = parseLiveReply({
      lines: Array.from({ length: 80 }, () => ({ lang: "pt", text: "x".repeat(1_500), english: "y" })),
      points: Array.from({ length: 20 }, () => ({ section: "s".repeat(100), text: "a\n\n b   c" })),
    });
    expect(r?.lines).toHaveLength(60);
    expect(r?.lines[0].text).toHaveLength(1_000);
    expect(r?.points).toHaveLength(10);
    expect(r?.points[0]).toEqual({ section: "s".repeat(60), text: "a b c" });
  });
});

describe("stringList", () => {
  it("reads a JSON list of strings, keeping the last ones", () => {
    expect(stringList(JSON.stringify(["a", "b", "c", "d"]), 2, 10)).toEqual(["c", "d"]);
  });

  it("is empty for anything that isn't a list", () => {
    expect(stringList(null, 3, 10)).toEqual([]);
    expect(stringList("{", 3, 10)).toEqual([]);
    expect(stringList(JSON.stringify({ a: 1 }), 3, 10)).toEqual([]);
  });

  it("drops what isn't text and cuts what is too long", () => {
    expect(stringList(JSON.stringify(["abcdef", 3, "", "g"]), 5, 3)).toEqual(["abc", "g"]);
  });
});
