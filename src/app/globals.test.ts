import { readdirSync, readFileSync } from "node:fs";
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

// Comments are dropped first: one just before a token would otherwise hide it.
const tokens = (body: string) =>
  body
    .replace(/\/\*[\s\S]*?\*\//g, "")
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

  it("declares every calendar token in Light, Dark and Auto-dark, and maps it in @theme inline", () => {
    const media = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
    const cal = (body: string) => names(body).filter((n) => n.startsWith("--t-cal-"));
    const light = cal(block(css, ":root {"));
    // 23, plus a fill and an ink each for flights, trains and events, and for the time it is.
    expect(light.length).toBe(31);
    expect(light).toContain("--t-cal-hl");
    for (const k of ["flight", "train", "event", "now"]) expect(light).toEqual(expect.arrayContaining([`--t-cal-${k}`, `--t-cal-${k}-ink`]));
    expect(cal(block(css, ":root.dark"))).toEqual(light);
    expect(cal(block(media, ":root:not(.light)"))).toEqual(light);
    const theme = block(css, "@theme inline");
    for (const n of light) expect(theme).toContain(`--color-${n.slice(4)}: var(${n});`);
  });
});

describe("trip page colour tokens", () => {
  it("declares every --t-it-* token in Light, Dark and Auto-dark, and maps it in @theme inline", () => {
    const media = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"));
    const it = (body: string) => names(body).filter((n) => n.startsWith("--t-it-"));
    const light = it(block(css, ":root {"));
    expect(light.length).toBeGreaterThan(30);
    expect(light).toContain("--t-it-page");
    expect(it(block(css, ":root.dark"))).toEqual(light);
    expect(it(block(media, ":root:not(.light)"))).toEqual(light);
    const theme = block(css, "@theme inline");
    for (const n of light) expect(theme).toContain(`--color-${n.slice(4)}: var(${n});`);
  });
});

describe("calendar source colours", () => {
  const dir = path.join(__dirname, "..", "components", "calendar");
  const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));

  it("has no hex colour or bg-white outside the email's own background", () => {
    const hits: string[] = [];
    for (const f of files) {
      let src = readFileSync(path.join(dir, f), "utf8");
      if (f === "EmailOverviewDialog.tsx") src = src.replaceAll("bg-[#f4f4f4]", "");
      for (const m of src.matchAll(/#[0-9a-fA-F]{3,6}\b|bg-white/g)) hits.push(`${f}: ${m[0]}`);
    }
    expect(hits).toEqual([]);
  });

  it("does not pin CalendarPage to one look", () => {
    expect(readFileSync(path.join(dir, "CalendarPage.tsx"), "utf8")).not.toContain("data-pinned");
  });
});
