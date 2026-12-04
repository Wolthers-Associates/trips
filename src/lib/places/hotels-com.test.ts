import { describe, expect, it } from "vitest";
import { hotelsComUrl } from "./hotels-com";

describe("hotelsComUrl", () => {
  it("searches the hotel and town for one night", () => {
    const url = new URL(hotelsComUrl({ name: "Hotel Dona Beja", town: "Patrocínio", checkIn: "2026-12-13", adults: 4 }));
    expect(url.origin + url.pathname).toBe("https://www.hotels.com/Hotel-Search");
    expect(url.searchParams.get("destination")).toBe("Hotel Dona Beja, Patrocínio");
    expect(url.searchParams.get("startDate")).toBe("2026-12-13");
    expect(url.searchParams.get("endDate")).toBe("2026-12-14");
    expect(url.searchParams.get("adults")).toBe("4");
  });
  it("rolls over month and year", () => {
    const url = new URL(hotelsComUrl({ name: "H", town: null, checkIn: "2026-12-31", adults: 2 }));
    expect(url.searchParams.get("endDate")).toBe("2027-01-01");
  });
  it("uses just the name without a town", () => {
    expect(new URL(hotelsComUrl({ name: "Hotel X", town: null, checkIn: "2026-12-13", adults: 1 })).searchParams.get("destination")).toBe("Hotel X");
  });
  it("asks for at least one adult", () => {
    expect(hotelsComUrl({ name: "H", town: null, checkIn: "2026-12-13", adults: 0 })).toContain("adults=1");
  });
});
