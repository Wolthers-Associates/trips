import { describe, expect, it } from "vitest";
import { parseTheme, parseView, prefCookie } from "./prefs";

describe("parseTheme", () => {
  it("keeps light and dark, and reads anything else as Auto", () => {
    expect(parseTheme("dark")).toBe("dark");
    expect(parseTheme("light")).toBe("light");
    expect(parseTheme(undefined)).toBe("auto");
    expect(parseTheme("purple")).toBe("auto");
  });
});

describe("parseView", () => {
  it("keeps table, and reads anything else as cards", () => {
    expect(parseView("table")).toBe("table");
    expect(parseView(undefined)).toBe("cards");
    expect(parseView("grid")).toBe("cards");
  });
});

describe("prefCookie", () => {
  it("remembers a choice for a year", () => {
    expect(prefCookie("trips_view", "table")).toBe("trips_view=table; Path=/; Max-Age=31536000; SameSite=Lax");
  });

  it("forgets a choice when given null", () => {
    expect(prefCookie("trips_theme", null)).toBe("trips_theme=; Path=/; Max-Age=0; SameSite=Lax");
  });
});
