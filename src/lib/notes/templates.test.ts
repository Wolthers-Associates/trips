import { describe, expect, it } from "vitest";
import { cleanDoc, docText } from "./doc";
import { TEMPLATES, templateById } from "./templates";

describe("TEMPLATES", () => {
  it("has the seven ids in order", () => {
    expect(TEMPLATES.map((t) => t.id)).toEqual([
      "supplier-visit", "minutes", "swot", "crop-report", "cupping", "eudr", "5w2h",
    ]);
  });

  it("swot reads as its four headings", () => {
    expect(docText(templateById("swot")!.doc)).toBe("Strengths\nWeaknesses\nOpportunities\nThreats");
  });

  it("every template passes cleanDoc unchanged", () => {
    for (const t of TEMPLATES) expect(cleanDoc(t.doc)).toEqual(t.doc);
  });

  it("finds by id, or undefined", () => {
    expect(templateById("minutes")!.name).toBe("Meeting minutes");
    expect(templateById("nope")).toBeUndefined();
  });
});
