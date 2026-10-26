import { describe, expect, it } from "vitest";
import { isBuyerCompany, isHostCompany } from "./roles";

describe("company roles", () => {
  it("classifies by trading_roles", () => {
    expect(isBuyerCompany({ name: "Joh Joh", trading_roles: ["buyer"] })).toBe(true);
    expect(isHostCompany({ name: "Cooxupé", trading_roles: ["seller"] })).toBe(true);
    expect(isHostCompany({ name: "X", trading_roles: ["exporter", "shipper"] })).toBe(true);
    expect(isHostCompany({ name: "X", category: "importer_roaster", trading_roles: [] })).toBe(false);
    expect(isBuyerCompany({ name: "Wolthers & Associates", trading_roles: ["buyer"] })).toBe(false);
  });
});
