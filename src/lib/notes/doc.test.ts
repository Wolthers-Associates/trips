import { describe, expect, it } from "vitest";
import { cleanDoc, docText, EMPTY_DOC, sameDoc } from "./doc";
import type { NoteDoc } from "./types";

const p = (text: string, marks?: { type: string }[]): NoteDoc => ({
  type: "paragraph",
  content: [{ type: "text", text, ...(marks ? { marks } : {}) }],
});

describe("cleanDoc", () => {
  it("returns null for non-objects", () => {
    expect(cleanDoc("<p>hi</p>")).toBeNull();
    expect(cleanDoc(null)).toBeNull();
    expect(cleanDoc(42)).toBeNull();
    expect(cleanDoc([])).toBeNull();
    expect(cleanDoc({ type: "paragraph" })).toBeNull();
  });

  it("drops images and link marks", () => {
    const out = cleanDoc({
      type: "doc",
      content: [
        { type: "image", attrs: { src: "javascript:alert(1)" } },
        {
          type: "paragraph",
          content: [{ type: "text", text: "hi", marks: [{ type: "link", attrs: { href: "javascript:x" } }] }],
        },
      ],
    });
    expect(out).toEqual({ type: "doc", content: [p("hi")] });
  });

  it("keeps bold and italic, and nothing else on a mark", () => {
    const out = cleanDoc({
      type: "doc",
      content: [p("x", [{ type: "bold", attrs: { a: 1 } } as never, { type: "italic" }, { type: "strike" }])],
    });
    expect(out!.content![0].content![0].marks).toEqual([{ type: "bold" }, { type: "italic" }]);
  });

  it("cleanDoc keeps underline and highlight marks and still drops strike, code and link", () => {
    const out = cleanDoc({
      type: "doc",
      content: [
        p("x", [
          { type: "strike" },
          { type: "highlight", attrs: { color: "red" } } as never,
          { type: "code" },
          { type: "underline" },
          { type: "link", attrs: { href: "https://x.test" } } as never,
        ]),
      ],
    });
    expect(out!.content![0].content![0].marks).toEqual([{ type: "underline" }, { type: "highlight" }]);
  });

  it("docText is unchanged by the new marks", () => {
    const plain = { type: "doc", content: [p("same words")] };
    const marked = { type: "doc", content: [p("same words", [{ type: "underline" }, { type: "highlight" }])] };
    expect(docText(marked)).toBe(docText(plain));
  });

  it("clamps heading levels into 2-3 and strips other attrs", () => {
    const h = (level: unknown) => ({
      type: "heading",
      attrs: { level, style: "x" },
      content: [{ type: "text", text: "T" }],
    });
    const out = cleanDoc({ type: "doc", content: [h(1), h(2), h(3), h(4), h(6), h("x"), { ...h(2), attrs: {} }] });
    expect(out!.content!.map((n) => n.attrs)).toEqual([
      { level: 2 }, { level: 2 }, { level: 3 }, { level: 3 }, { level: 3 }, { level: 2 }, { level: 2 },
    ]);
  });

  it("keeps taskItem.checked as a boolean only", () => {
    const out = cleanDoc({
      type: "doc",
      content: [
        {
          type: "taskList",
          attrs: { x: 1 },
          content: [
            { type: "taskItem", attrs: { checked: true, id: "q" }, content: [p("a")] },
            { type: "taskItem", attrs: { checked: "yes" }, content: [p("b")] },
          ],
        },
      ],
    });
    const items = out!.content![0].content!;
    expect(out!.content![0].attrs).toBeUndefined();
    expect(items[0].attrs).toEqual({ checked: true });
    expect(items[1].attrs).toEqual({ checked: false });
  });

  it("turns an unknown node with content into a paragraph of its text", () => {
    const out = cleanDoc({
      type: "doc",
      content: [
        {
          type: "blockquote",
          content: [p("one"), { type: "paragraph", content: [{ type: "text", text: "two", marks: [{ type: "bold" }] }] }],
        },
        { type: "codeBlock", content: [] },
        { type: "horizontalRule" },
      ],
    });
    expect(out).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "one" },
            { type: "text", text: "two", marks: [{ type: "bold" }] },
          ],
        },
      ],
    });
  });

  it("gives an empty doc a single empty paragraph", () => {
    expect(cleanDoc({ type: "doc" })).toEqual(EMPTY_DOC);
  });

  it("keeps nested lists and hard breaks", () => {
    const doc: NoteDoc = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "a" }, { type: "hardBreak" }, { type: "text", text: "b" }] },
                { type: "orderedList", content: [{ type: "listItem", content: [p("c")] }] },
              ],
            },
          ],
        },
      ],
    };
    expect(cleanDoc(doc)).toEqual(doc);
  });
});

describe("docText", () => {
  it("writes headings, paragraphs and task items", () => {
    const doc: NoteDoc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Strengths" }] },
        p("Good cup"),
        {
          type: "taskList",
          content: [
            { type: "taskItem", attrs: { checked: true }, content: [p("Send samples")] },
            { type: "taskItem", attrs: { checked: false }, content: [p("Call João")] },
          ],
        },
      ],
    };
    expect(docText(doc)).toBe("Strengths\nGood cup\n[x] Send samples\n[ ] Call João");
  });

  it("prefixes bullets, indents nested lists, and skips empty blocks", () => {
    const doc: NoteDoc = {
      type: "doc",
      content: [
        { type: "paragraph" },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [p("a"), { type: "orderedList", content: [{ type: "listItem", content: [p("b")] }] }],
            },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "x" }, { type: "hardBreak" }, { type: "text", text: "y" }] },
      ],
    };
    expect(docText(doc)).toBe("- a\n  - b\nx\ny");
  });
});

describe("sameDoc", () => {
  const a = { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Crop", marks: [{ type: "bold" }] }] }] };

  it("is the same document whatever order its keys come in, as jsonb gives them back", () => {
    const reordered = { content: [{ content: [{ marks: [{ type: "bold" }], text: "Crop", type: "text" }], attrs: { level: 2 }, type: "heading" }], type: "doc" };
    expect(sameDoc(a, reordered)).toBe(true);
    expect(sameDoc(a, JSON.parse(JSON.stringify(a)))).toBe(true);
  });

  it("counts a key set to undefined as no key, as JSON does", () => {
    expect(sameDoc({ type: "paragraph", content: undefined }, { type: "paragraph" })).toBe(true);
  });

  it("tells documents apart by any text, mark, attribute or order of blocks", () => {
    const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
    expect(sameDoc(a, { ...a, content: [{ ...a.content[0], attrs: { level: 3 } }] })).toBe(false);
    expect(sameDoc({ type: "doc", content: [p("one"), p("two")] }, { type: "doc", content: [p("two"), p("one")] })).toBe(false);
    expect(sameDoc(p("one"), p("one!"))).toBe(false);
    expect(sameDoc(p("one"), { ...p("one"), marks: [] })).toBe(false);
    expect(sameDoc(a, null)).toBe(false);
    expect(sameDoc(null, undefined)).toBe(false);
  });
});
