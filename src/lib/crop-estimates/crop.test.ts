import { describe, expect, it } from "vitest";
import { cropOnIso, isAfterTomorrow, nextCrop } from "./crop";

describe("crop years (as sys's crop.ts)", () => {
  it("gives the crop in the field on a day, flipping on 1 April", () => {
    expect(cropOnIso("2026-12-14")).toBe("26/27");
    expect(cropOnIso("2027-03-31")).toBe("26/27");
    expect(cropOnIso("2027-04-01")).toBe("27/28");
    expect(cropOnIso("2026-03-31")).toBe("25/26");
  });

  it("gives the crop after", () => {
    expect(nextCrop("26/27")).toBe("27/28");
    expect(nextCrop("99/00")).toBe("00/01");
  });
});

describe("isAfterTomorrow (sys's latest given_on: tomorrow, UTC)", () => {
  it("allows the past, today and tomorrow, and refuses the day after", () => {
    const now = new Date("2026-12-12T12:00:00Z");
    expect(isAfterTomorrow("2026-12-01", now)).toBe(false);
    expect(isAfterTomorrow("2026-12-12", now)).toBe(false);
    expect(isAfterTomorrow("2026-12-13", now)).toBe(false);
    expect(isAfterTomorrow("2026-12-14", now)).toBe(true);
  });

  it("counts days in UTC, as sys does", () => {
    // 22:30 in São Paulo on the 12th is already the 13th in UTC, so the 14th is tomorrow.
    expect(isAfterTomorrow("2026-12-14", new Date("2026-12-13T01:30:00Z"))).toBe(false);
    expect(isAfterTomorrow("2026-12-15", new Date("2026-12-13T01:30:00Z"))).toBe(true);
  });
});
