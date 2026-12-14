import { describe, expect, it } from "vitest";
import { appendToSection, applyType, insertAfterSection, missingSections, moveSection, sectionAt, sectionsOf } from "./sections";
import { templateById } from "./templates";
import type { NoteDoc } from "./types";

const text = (t: string): NoteDoc => ({ type: "text", text: t });
const h = (t: string, level = 2): NoteDoc => ({ type: "heading", attrs: { level }, content: [text(t)] });
const p = (t: string): NoteDoc => ({ type: "paragraph", content: [text(t)] });
const doc = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });

function deepFreeze<T>(v: T): T {
  if (v && typeof v === "object") {
    for (const c of Object.values(v)) deepFreeze(c);
    Object.freeze(v);
  }
  return v;
}

describe("sectionsOf", () => {
  it("lists level-2 headings with their block ranges", () => {
    const d = doc(h("A"), p("a1"), p("a2"), h("B"), p("b1"));
    expect(sectionsOf(d)).toEqual([
      { title: "A", from: 0, to: 3 },
      { title: "B", from: 3, to: 5 },
    ]);
  });

  it("level-3 headings stay inside their section", () => {
    const d = doc(h("A"), h("Sub", 3), p("x"), h("B"));
    expect(sectionsOf(d)).toEqual([
      { title: "A", from: 0, to: 3 },
      { title: "B", from: 3, to: 4 },
    ]);
  });

  it("blocks before the first heading are in no section", () => {
    const d = doc(p("lead"), h("A"), p("a"));
    expect(sectionsOf(d)).toEqual([{ title: "A", from: 1, to: 3 }]);
    expect(sectionAt(d, 0)).toBeNull();
    expect(sectionAt(d, 2)).toBe(0);
    expect(sectionAt(d, 9)).toBeNull();
  });

  it("a doc with no headings has no sections", () => {
    expect(sectionsOf(doc(p("a"), p("b")))).toEqual([]);
    expect(sectionsOf({ type: "doc" })).toEqual([]);
  });
});

describe("moveSection", () => {
  const d = doc(h("A"), p("a"), h("B"), p("b"), h("C"), p("c"));
  const titles = (x: NoteDoc) => sectionsOf(x).map((s) => s.title);

  it("moves a section and its blocks, both directions", () => {
    const down = moveSection(d, 0, 2);
    expect(titles(down)).toEqual(["B", "C", "A"]);
    expect(down.content).toEqual([h("B"), p("b"), h("C"), p("c"), h("A"), p("a")]);
    const up = moveSection(d, 2, 0);
    expect(up.content).toEqual([h("C"), p("c"), h("A"), p("a"), h("B"), p("b")]);
  });

  it("keeps the lead blocks first", () => {
    const withLead = doc(p("lead"), h("A"), p("a"), h("B"), p("b"));
    expect(moveSection(withLead, 1, 0).content).toEqual([p("lead"), h("B"), p("b"), h("A"), p("a")]);
  });

  it("two sections with the same title move by index", () => {
    const twins = doc(h("Same"), p("first"), h("Same"), p("second"));
    expect(moveSection(twins, 0, 1).content).toEqual([h("Same"), p("second"), h("Same"), p("first")]);
  });

  it("returns the same doc for equal or out-of-range indexes", () => {
    expect(moveSection(d, 1, 1)).toBe(d);
    expect(moveSection(d, -1, 1)).toBe(d);
    expect(moveSection(d, 0, 3)).toBe(d);
    expect(moveSection(d, 5, 0)).toBe(d);
  });
});

describe("insertAfterSection", () => {
  const d = doc(h("A"), p("a"), h("B"), p("b"));
  const extra = [h("X"), p("x")];

  it("puts blocks after the section's last block; null appends", () => {
    expect(insertAfterSection(d, extra, 0).content).toEqual([h("A"), p("a"), h("X"), p("x"), h("B"), p("b")]);
    expect(insertAfterSection(d, extra, null).content).toEqual([h("A"), p("a"), h("B"), p("b"), h("X"), p("x")]);
    expect(insertAfterSection(d, extra, 7).content).toEqual([h("A"), p("a"), h("B"), p("b"), h("X"), p("x")]);
  });
});

describe("missingSections and applyType", () => {
  const minutes = templateById("minutes")!;

  it("missingSections compares titles trimmed and case-insensitively", () => {
    const d = doc(h("  attendees "), p("me"), h("AGENDA"));
    const missing = missingSections(d, minutes);
    expect(sectionsOf({ type: "doc", content: missing }).map((s) => s.title)).toEqual([
      "Discussion",
      "Decisions",
      "Action items",
    ]);
    // Each missing section comes with its own blocks (the task list under Action items).
    expect(missing.at(-1)!.type).toBe("taskList");
  });

  it("applyType on an empty doc returns the template's doc", () => {
    expect(applyType({ type: "doc", content: [{ type: "paragraph" }] }, minutes)).toEqual(minutes.doc);
  });

  it("on a doc with text keeps every existing block identical and in order, and appends only the missing sections", () => {
    const d = doc(p("lead"), h("Agenda"), p("one"), h("Notes of mine"), p("two"));
    const result = applyType(d, minutes);
    const n = d.content!.length;
    expect(result.content!.slice(0, n)).toEqual(d.content);
    expect(sectionsOf(result).map((s) => s.title)).toEqual([
      "Agenda",
      "Notes of mine",
      "Attendees",
      "Discussion",
      "Decisions",
      "Action items",
    ]);
  });

  it("returns the same doc when nothing is missing", () => {
    expect(applyType(minutes.doc, templateById("minutes")!)).toBe(minutes.doc);
    const d = doc(p("x"), ...minutes.doc.content!);
    expect(applyType(d, minutes)).toBe(d);
  });
});

describe("the input is never mutated", () => {
  it("moveSection, insertAfterSection and applyType leave a frozen doc and its blocks alone", () => {
    const d = deepFreeze(doc(p("lead"), h("A"), p("a"), h("B"), p("b")));
    const blocks = deepFreeze([h("X"), p("x")]);
    const copy = JSON.parse(JSON.stringify(d));
    moveSection(d, 0, 1);
    insertAfterSection(d, blocks, 0);
    applyType(d, deepFreeze(templateById("minutes")!));
    expect(d).toEqual(copy);
  });
});

describe("appendToSection", () => {
  const t = (s: string): NoteDoc => ({ type: "text", text: s });
  const p = (s?: string): NoteDoc => (s ? { type: "paragraph", content: [t(s)] } : { type: "paragraph" });
  const h2 = (s: string): NoteDoc => ({ type: "heading", attrs: { level: 2 }, content: [t(s)] });
  const li = (s?: string): NoteDoc => ({ type: "listItem", content: [p(s)] });
  const task = (s?: string): NoteDoc => ({ type: "taskItem", attrs: { checked: false }, content: [p(s)] });
  const d = (...content: NoteDoc[]): NoteDoc => ({ type: "doc", content });

  it("puts a bullet list after the section's last written block, before its empty lines", () => {
    const doc = d(h2("Crop"), p("Late harvest."), p(), h2("Quality"), p());
    expect(appendToSection(doc, "crop", ["Little rain in October."])).toEqual(
      d(h2("Crop"), p("Late harvest."), { type: "bulletList", content: [li("Little rain in October.")] }, p(), h2("Quality"), p()),
    );
  });

  it("puts it right under the heading of an empty section (a template's)", () => {
    const doc = d(h2("Crop"), p(), h2("Quality"), p());
    expect(appendToSection(doc, "Quality", ["Clean cups."])).toEqual(d(h2("Crop"), p(), h2("Quality"), { type: "bulletList", content: [li("Clean cups.")] }, p()));
  });

  it("joins a bullet list the section ends in", () => {
    const doc = d(h2("Crop"), { type: "bulletList", content: [li("One")] }, p());
    expect(appendToSection(doc, "Crop", ["Two", "Three"])).toEqual(d(h2("Crop"), { type: "bulletList", content: [li("One"), li("Two"), li("Three")] }, p()));
  });

  it("joins a tick-box list as tick boxes, filling the template's empty one", () => {
    const doc = d(h2("Next steps"), { type: "taskList", content: [task()] });
    expect(appendToSection(doc, "Next steps", ["Send samples."])).toEqual(d(h2("Next steps"), { type: "taskList", content: [task("Send samples.")] }));
  });

  it("makes the section at the end when the note hasn't it", () => {
    const doc = d(p("Lead"), h2("Crop"), p("x"));
    expect(appendToSection(doc, " Logistics ", ["Ships from Santos."])).toEqual(
      d(p("Lead"), h2("Crop"), p("x"), h2("Logistics"), { type: "bulletList", content: [li("Ships from Santos.")] }),
    );
  });

  it("changes nothing for no text or no title, and never changes its input", () => {
    const doc = d(h2("Crop"), p("x"));
    const before = JSON.stringify(doc);
    expect(appendToSection(doc, "Crop", ["  "])).toBe(doc);
    expect(appendToSection(doc, "", ["a"])).toBe(doc);
    appendToSection(doc, "Crop", ["a"]);
    expect(JSON.stringify(doc)).toBe(before);
  });
});
