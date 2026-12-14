import { describe, expect, it } from "vitest";
import { SECTION_KINDS } from "./section-kinds";
import { cleanDoc } from "./doc";
import { templateById } from "./templates";

describe("SECTION_KINDS", () => {
  it("lists the kinds in order, with the crop estimate staff-only and without blocks", () => {
    expect(SECTION_KINDS.map((k) => [k.id, k.label])).toEqual([
      ["blank", "Blank section"],
      ["actions", "Action items"],
      ["cupping", "Cupping notes"],
      ["swot", "SWOT"],
      ["crop", "Crop estimate"],
    ]);
    const crop = SECTION_KINDS.find((k) => k.id === "crop")!;
    expect(crop.staffOnly).toBe(true);
    expect(crop.blocks).toBeNull();
  });

  it("every SECTION_KINDS entry with blocks survives cleanDoc unchanged", () => {
    for (const kind of SECTION_KINDS) {
      if (!kind.blocks) continue;
      expect(cleanDoc({ type: "doc", content: kind.blocks })!.content, kind.id).toEqual(kind.blocks);
    }
  });

  it("cupping is the Cupping template's two blocks, cloned", () => {
    const cupping = SECTION_KINDS.find((k) => k.id === "cupping")!;
    const source = templateById("cupping")!.doc.content!;
    expect(cupping.blocks).toEqual(source);
    expect(cupping.blocks![0]).not.toBe(source[0]);
  });

  it("swot is a level-2 heading, then four level-3 headings each followed by an empty paragraph", () => {
    const blocks = SECTION_KINDS.find((k) => k.id === "swot")!.blocks!;
    expect(blocks.map((b) => (b.type === "heading" ? `h${b.attrs!.level}` : b.type))).toEqual([
      "h2", "h3", "paragraph", "h3", "paragraph", "h3", "paragraph", "h3", "paragraph",
    ]);
  });
});
