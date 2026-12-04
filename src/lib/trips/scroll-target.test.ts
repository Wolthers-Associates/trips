import { describe, expect, it } from "vitest";
import { scrollTarget } from "./scroll-target";

const days = ["2026-12-13", "2026-12-15"];

describe("scrollTarget", () => {
  it("takes the next day with a card when today has none", () => {
    expect(scrollTarget(days, "2026-12-14", "2026-12-13", "2026-12-18")).toBe("2026-12-15");
  });
  it("takes today when it has a card", () => {
    expect(scrollTarget(days, "2026-12-15", "2026-12-13", "2026-12-18")).toBe("2026-12-15");
  });
  it("takes the last card when nothing follows today", () => {
    expect(scrollTarget(days, "2026-12-17", "2026-12-13", "2026-12-18")).toBe("2026-12-15");
  });
  it("is null before or after the trip, or with no cards", () => {
    expect(scrollTarget(days, "2026-12-12", "2026-12-13", "2026-12-18")).toBeNull();
    expect(scrollTarget(days, "2026-12-19", "2026-12-13", "2026-12-18")).toBeNull();
    expect(scrollTarget([], "2026-12-14", "2026-12-13", "2026-12-18")).toBeNull();
  });
});
