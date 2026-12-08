import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { farmChoices, farmNightTitle } from "./farm-night";

const visit = (day: string, startMin: number, companyId: string, title: string) =>
  item({ kind: "visit", day, startMin, endMin: startMin + 120, companyId, title, place: { label: title, lat: -21, lng: -46 } });

describe("farmChoices", () => {
  it("offers the day's visits, latest first, then the next day's, earliest first, once each", () => {
    const items = [
      visit("2026-12-14", 540, "a", "Fazenda A"),
      visit("2026-12-14", 840, "b", "Fazenda B"),
      visit("2026-12-15", 600, "d", "Fazenda D"),
      visit("2026-12-15", 480, "c", "Fazenda C"),
      visit("2026-12-15", 900, "a", "Fazenda A"),
      visit("2026-12-16", 540, "e", "Fazenda E"),
    ];
    expect(farmChoices(items, "2026-12-14")).toEqual([
      { companyId: "b", name: "Fazenda B", note: "Visited this day" },
      { companyId: "a", name: "Fazenda A", note: "Visited this day" },
      { companyId: "c", name: "Fazenda C", note: "Visited the next day" },
      { companyId: "d", name: "Fazenda D", note: "Visited the next day" },
    ]);
  });

  it("crosses a month end", () => {
    expect(farmChoices([visit("2026-12-01", 540, "a", "A")], "2026-11-30")).toEqual([{ companyId: "a", name: "A", note: "Visited the next day" }]);
  });

  it("titles the night", () => {
    expect(farmNightTitle("Fazenda A")).toBe("Overnight · Fazenda A (farm house)");
  });
});
