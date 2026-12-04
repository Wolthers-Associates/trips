import { describe, expect, it } from "vitest";
import { companyDisplayName, companyPlace, countryKey } from "./display";

describe("companyDisplayName", () => {
  it("prefers the fantasy name", () => {
    expect(companyDisplayName("Cooperativa Agropecuária de Carmo do Paranaíba", "CARPEC")).toBe("CARPEC");
  });
  it("falls back to the legal name when the fantasy name is blank or missing", () => {
    expect(companyDisplayName("Legal Name Ltda", "   ")).toBe("Legal Name Ltda");
    expect(companyDisplayName("Legal Name Ltda", null)).toBe("Legal Name Ltda");
    expect(companyDisplayName("Legal Name Ltda", undefined)).toBe("Legal Name Ltda");
  });
  it("trims the fantasy name", () => {
    expect(companyDisplayName("Legal", "  CARPEC ")).toBe("CARPEC");
  });
  it("is empty when there is no name at all", () => {
    expect(companyDisplayName(null, null)).toBe("");
  });
});

describe("countryKey", () => {
  it("maps Brazil spellings to brazil", () => {
    expect(countryKey(" Brasil ")).toBe("brazil");
    expect(countryKey("BR")).toBe("brazil");
  });
  it("strips accents and lower-cases", () => {
    expect(countryKey("Colômbia")).toBe("colombia");
  });
  it("is null for blank or missing input", () => {
    expect(countryKey("  ")).toBeNull();
    expect(countryKey(null)).toBeNull();
    expect(countryKey(undefined)).toBeNull();
  });
});

describe("companyPlace", () => {
  it("joins city and state", () => expect(companyPlace("Santos", "SP")).toBe("Santos, SP"));
  it("gives the city alone", () => expect(companyPlace("Santos", null)).toBe("Santos"));
  it("gives the state alone", () => expect(companyPlace(null, "SP")).toBe("SP"));
  it("is null with neither", () => expect(companyPlace(null, null)).toBeNull());
  it("treats blank and whitespace as missing, and trims", () => {
    expect(companyPlace("  ", "")).toBeNull();
    expect(companyPlace(" Santos ", "  ")).toBe("Santos");
    expect(companyPlace(" Santos ", " SP ")).toBe("Santos, SP");
  });
});
