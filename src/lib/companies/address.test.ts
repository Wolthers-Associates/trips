import { describe, expect, it } from "vitest";
import { streetLine } from "./address";

describe("streetLine", () => {
  it("joins street, number and area", () => {
    expect(streetLine({ street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy" })).toBe("Rod. BR 146, 100, Japy");
  });

  it.each(["S/N", "SN", "s/n", "S.N.", " s/n "])("leaves out a number of %s", (number) => {
    expect(streetLine({ street: "Rodovia SP, KM 205", street_number: number, neighbourhood: "Chácara Cafecran" })).toBe("Rodovia SP, KM 205, Chácara Cafecran");
  });

  it("uses the old address column when street is empty", () => {
    expect(streetLine({ street: "  ", address: "Rua Manoel Joaquim 1" })).toBe("Rua Manoel Joaquim 1");
  });

  it("prefers the street fields over the old column", () => {
    expect(streetLine({ street: "Rua A", address: "Old line" })).toBe("Rua A");
  });

  it("is null with nothing to go on", () => {
    expect(streetLine({})).toBeNull();
    expect(streetLine({ street: null, address: " " })).toBeNull();
  });
});
