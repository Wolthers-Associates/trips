import { describe, expect, it } from "vitest";
import { cropOnIso, nextCrop } from "./crop";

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
