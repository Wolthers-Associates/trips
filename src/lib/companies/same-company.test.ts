import { describe, expect, it } from "vitest";
import type { CompanyHit } from "./search";
import { brandWord, groupHits, sameCompany } from "./same-company";

const hit = (o: Partial<CompanyHit> & { id: string; name: string }): CompanyHit => ({
  fantasyName: null, city: null, state: null, country: null, address: null, lat: null, lng: null, ...o,
});

describe("brandWord", () => {
  it("takes the first word of the trading name, without accents or capitals", () => {
    expect(brandWord("Cooperativa Regional de Cafeicultores em Guaxupé Ltda", "Cooxupé")).toBe("cooxupe");
    expect(brandWord("COOXUPÉ ARMAZÉM SANTOS", null)).toBe("cooxupe");
  });
  it("is null for generic first words and words under 3 letters", () => {
    for (const n of ["Fazenda Boa Vista", "Sítio Alegre", "Café Brasil", "Coop Minas", "Cooperativa X", "Comercial Y", "Exportadora Z", "JD Coffee"]) {
      expect(brandWord(n, null)).toBeNull();
    }
  });
});

describe("sameCompany", () => {
  it("matches the brand as a whole word in the name or the fantasy name", () => {
    expect(sameCompany("cooxupe", "COOXUPE - ARMAZEM SANTOS", null)).toBe(true);
    expect(sameCompany("cooxupe", "Cooperativa Regional", "Cooxupé-Santos")).toBe(true);
    expect(sameCompany("ecom", "ECOM Agroindustrial Corp", null)).toBe(true);
    expect(sameCompany("ecom", "Ecomex Ltda", null)).toBe(false);
    expect(sameCompany(null, "Cooxupé", null)).toBe(false);
  });
});

describe("groupHits", () => {
  it("puts a company's offices in one group named by its shortest trading name, sorted by town", () => {
    const hits = [
      hit({ id: "a", name: "Cooxupé Santos", city: "Santos" }),
      hit({ id: "b", name: "Carpec", city: "Carmo de Minas" }),
      hit({ id: "c", name: "Cooperativa Regional de Cafeicultores em Guaxupé", fantasyName: "Cooxupé", city: "Guaxupé" }),
      hit({ id: "d", name: "COOXUPE ARMAZEM", city: "Alfenas" }),
    ];
    const groups = groupHits(hits);
    expect(groups.map((g) => g.label)).toEqual(["Cooxupé", "Carpec"]);
    expect(groups[0].offices.map((o) => o.id)).toEqual(["d", "c", "a"]);
  });
  it("does not depend on the order of the results", () => {
    const groups = groupHits([
      hit({ id: "1", name: "Armazém Cooxupé", city: "Santos" }),
      hit({ id: "2", name: "Cooxupé", city: "Guaxupé" }),
      hit({ id: "3", name: "COOXUPE ARMAZEM", city: "Alfenas" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe("Cooxupé");
    expect(groups[0].offices.map((o) => o.id)).toEqual(["3", "2", "1"]);
  });
  it("groups a generic-named office seen before its company", () => {
    expect(groupHits([hit({ id: "f", name: "Fazenda Cooxupé" }), hit({ id: "s", name: "Cooxupé Santos" })])).toHaveLength(1);
  });
  it("never groups companies with generic names", () => {
    const groups = groupHits([hit({ id: "x", name: "Fazenda Boa Vista" }), hit({ id: "y", name: "Fazenda Santa Clara" })]);
    expect(groups).toHaveLength(2);
  });
});
