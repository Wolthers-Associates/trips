import { describe, expect, it } from "vitest";
import { addressProblem, cleanAddress, emptyAddress, parsePin, sameAsNew } from "./new-company";

describe("new company and site forms", () => {
  it("trims the fields and writes a state code in capitals", () => {
    expect(cleanAddress({ ...emptyAddress(), name: " Sítio Novo ", town: " Cabo Verde ", state: "mg" })).toMatchObject({ name: "Sítio Novo", town: "Cabo Verde", state: "MG" });
    expect(cleanAddress({ ...emptyAddress(), state: "Minas Gerais" }).state).toBe("Minas Gerais");
  });

  it("needs a name and a town, and keeps every line to its limit", () => {
    expect(addressProblem({ ...emptyAddress(), name: "", town: "Guaxupé" })).toBe("NEEDS_NAME");
    expect(addressProblem({ ...emptyAddress(), name: "X", town: "" })).toBe("ADDRESS_NEEDS_TOWN");
    expect(addressProblem({ ...emptyAddress(), name: "X", town: "Guaxupé", number: "1".repeat(21) })).toBe("ADDRESS_TOO_LONG");
    expect(addressProblem({ ...emptyAddress(), name: "X".repeat(201), town: "Guaxupé" })).toBe("ADDRESS_TOO_LONG");
    expect(addressProblem({ ...emptyAddress(), name: "X", town: "Guaxupé" })).toBeNull();
  });

  it("reads a pin as Google Maps copies it", () => {
    expect(parsePin("-21.31, -46.73")).toEqual({ lat: -21.31, lng: -46.73 });
    expect(parsePin("-21.3123 -46.7301")).toEqual({ lat: -21.3123, lng: -46.7301 });
    expect(parsePin("-91, 10")).toBeNull();
    expect(parsePin("Fazenda Boa Vista")).toBeNull();
  });

  it("knows a company already in sys: same name either way round, same town, accents ignored", () => {
    const coox = { name: "COOP. REG. DOS CAFEIC. GUAXUPE", fantasyName: "COOXUPE", city: "Guaxupe" };
    expect(sameAsNew(coox, { name: "Cooxupé", fantasyName: "", town: "Guaxupé" })).toBe(true);
    expect(sameAsNew(coox, { name: "Coop. Reg. dos Cafeic.  Guaxupe", fantasyName: "", town: "guaxupe" })).toBe(true);
    // Another office, in another town: allowed.
    expect(sameAsNew(coox, { name: "Cooxupé", fantasyName: "", town: "Santos" })).toBe(false);
    expect(sameAsNew(coox, { name: "Cooxupé Armazém", fantasyName: "", town: "Guaxupé" })).toBe(false);
  });
});
