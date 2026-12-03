import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(__dirname, "globals.css"), "utf8");

// The body of the `{ … }` block that follows `selector` in `text` (blocks hold no nested braces).
function block(text: string, selector: string): string {
  const start = text.indexOf(selector);
  if (start < 0) throw new Error(`block not found: ${selector}`);
  const open = text.indexOf("{", start + selector.length);
  return text.slice(open + 1, text.indexOf("}", open));
}

const tokens = (body: string) =>
  body
    .split(";")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("--t-"))
    .sort();

const names = (body: string) => tokens(body).map((line) => line.split(":")[0]);

describe("globals.css colour tokens", () => {
  it("declares the same dark values for Dark and for Auto on a dark device", () => {
    const media = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
    const dark = tokens(block(css, ":root.dark"));
    expect(dark.length).toBeGreaterThan(20);
    expect(tokens(block(media, ":root:not(.light)"))).toEqual(dark);
  });

  it("gives every light token a dark value", () => {
    expect(names(block(css, ":root.dark"))).toEqual(names(block(css, ":root {")));
  });

  it("keeps today's dark page behind screens that aren't converted yet, whatever the theme", () => {
    const at = css.indexOf(":root:has([data-pinned])");
    expect(at).toBeGreaterThan(css.indexOf("@media (prefers-color-scheme: dark)"));
    expect(block(css, ":root:has([data-pinned])")).toContain("color-scheme: normal");
    expect(block(css, ":root:has([data-pinned]) body")).toContain("background: #1a1a1a");
  });
});
