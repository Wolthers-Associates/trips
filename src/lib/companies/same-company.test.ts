import { describe, expect, it } from "vitest";
import type { CompanyHit } from "./search";
import { brandWord, groupHits, sameCompany } from "./same-company";

const hit = (o: Partial<CompanyHit> & { id: string; name: string }): CompanyHit => ({
  fantasyName: null, city: null, state: null, country: null, address: null, lat: null, lng: null, individual: false, ...o,
});
const hits = (names: string[]) => names.map((name, i) => hit({ id: String(i), name }));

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
  it("is null for the common words found in sys's company names", () => {
    for (const n of [
      "FAZ. SÃO SILVESTRE", "Fazendas Reunidas", "EXP. Sul", "STA AMALIA", "Sto Antônio", "SANTA CLARA", "Santo Expedito", "São João",
      "Armazém Cooxupé", "ARMAZENS GERAIS TRES CORAÇÕES", "Agro Forte", "Agrop. Rio Verde", "Agropecuária Boa Esperança", "Agrícola Fernandes",
      "Coffee Mais", "Coffees Brasil", "Trading Brasil", "Minas Grão", "Alto Cafezal", "Três Corações Alimentos", "Cerrado Mineiro",
      "Brazil Coffee Trading", "Brasil Café", "Grupo Montesanto", "Cia Mineira", "Produtores de Café", "Associação dos Agricultores",
      "Cafés Especiais", "Cafeeira Alta", "Comércio de Café", "Nova Aliança", "Monte Alegre", "Bom Jardim", "Boa Vista",
    ]) {
      expect(brandWord(n, null), n).toBeNull();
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
  it("never matches a company whose own brand word is a different one", () => {
    expect(sameCompany("cooxupe", "Carpec Cooxupé", null)).toBe(false);
    expect(sameCompany("jose", "ACACIO JOSÉ DIANIN", null)).toBe(false);
    expect(sameCompany("cooxupe", "Cooxupé Armazém", "Santos Armazém")).toBe(false);
  });
  it("still matches a company with a generic first word that contains the brand", () => {
    expect(sameCompany("cooxupe", "Armazém Cooxupé", null)).toBe(true);
    expect(sameCompany("cooxupe", "Fazenda Cooxupé", null)).toBe(true);
  });
});

describe("groupHits", () => {
  it("puts a company's offices in one group named by its shortest trading name, sorted by town", () => {
    const groups = groupHits([
      hit({ id: "a", name: "Cooxupé Santos", city: "Santos" }),
      hit({ id: "b", name: "Carpec", city: "Carmo de Minas" }),
      hit({ id: "c", name: "Cooperativa Regional de Cafeicultores em Guaxupé", fantasyName: "Cooxupé", city: "Guaxupé" }),
      hit({ id: "d", name: "COOXUPE ARMAZEM", city: "Alfenas" }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Cooxupé", "Carpec"]);
    expect(groups[0].offices.map((o) => o.id)).toEqual(["d", "c", "a"]);
  });

  it("still groups Cooxupé's offices, whatever the order of the results", () => {
    const offices = [
      hit({ id: "1", name: "Armazém Cooxupé", city: "Santos" }),
      hit({ id: "2", name: "Cooperativa Regional de Cafeicultores em Guaxupé", fantasyName: "Cooxupé", city: "Guaxupé" }),
      hit({ id: "3", name: "COOXUPE ARMAZEM", city: "Alfenas" }),
    ];
    for (const order of [offices, [...offices].reverse()]) {
      const groups = groupHits(order);
      expect(groups).toHaveLength(1);
      expect(groups[0].label).toBe("Cooxupé");
      expect(groups[0].offices.map((o) => o.id)).toEqual(["3", "2", "1"]);
    }
  });

  it("groups a generic-named office seen before its company", () => {
    const groups = groupHits([hit({ id: "f", name: "Fazenda Cooxupé" }), hit({ id: "s", name: "Cooxupé Santos" })]);
    expect(groups).toHaveLength(1);
    expect(groups[0].offices.map((o) => o.id).sort()).toEqual(["f", "s"]);
  });

  it("keeps an office with its own brand word in its own group, even when it names another company", () => {
    const groups = groupHits(hits(["Cooxupé Santos", "Cooxupé", "Carpec Cooxupé"]));
    expect(groups.map((g) => g.offices.map((o) => o.name))).toEqual([["Cooxupé Santos", "Cooxupé"], ["Carpec Cooxupé"]]);
  });

  it("puts a generic-named office with the brand it matches that has the most offices", () => {
    const groups = groupHits(hits(["Alfa Santos", "Beta Guaxupé", "Beta Alfenas", "Fazenda Alfa Beta"]));
    expect(groups.find((g) => g.offices.some((o) => o.name === "Fazenda Alfa Beta"))?.key).toBe("beta");
    expect(groups.find((g) => g.key === "alfa")?.offices).toHaveLength(1);
  });

  it("breaks a tie by the brand whose first office comes first", () => {
    const groups = groupHits(hits(["Alfa Santos", "Beta Guaxupé", "Fazenda Alfa Beta"]));
    expect(groups.find((g) => g.offices.some((o) => o.name === "Fazenda Alfa Beta"))?.key).toBe("alfa");
  });

  it("never groups companies with generic names", () => {
    expect(groupHits(hits(["Fazenda Boa Vista", "Fazenda Santa Clara"]))).toHaveLength(2);
    expect(groupHits(hits(["Faz. São Silvestre", "Faz. Boa Vista"]))).toHaveLength(2);
  });

  it("never groups individuals, even with the same first name", () => {
    const people = [
      hit({ id: "p1", name: "José Batista Ferreira", individual: true }),
      hit({ id: "p2", name: "José Maria da Silva", individual: true }),
    ];
    expect(groupHits(people)).toHaveLength(2);
    expect(groupHits([hit({ id: "c", name: "José Ferreira Comércio de Café" }), people[1]])).toHaveLength(2);
  });

  it("keeps companies that only share a common word apart", () => {
    expect(groupHits(hits(["Sabor de Minas", "Minas Grão"]))).toHaveLength(2);
    expect(groupHits(hits(["DR Coffee", "Brazil Coffee Trading", "Coffee Mais"]))).toHaveLength(3);
    const tres = groupHits(hits(["COATI Três Pontas", "Três Corações Alimentos", "TRES PONTAS", "UNICOOP - TRÊS PONTAS"]));
    expect(tres.find((g) => g.label.startsWith("COATI"))?.offices).toHaveLength(1);
    expect(tres.every((g) => g.offices.length === 1)).toBe(true);
  });

  it("sorts offices by town, ignoring accents, with no town last", () => {
    const groups = groupHits([
      hit({ id: "v", name: "Cooxupé", city: "Varginha" }),
      hit({ id: "n", name: "Cooxupé" }),
      hit({ id: "a", name: "Cooxupé", city: "Águas da Prata" }),
      hit({ id: "f", name: "Cooxupé", city: "Alfenas" }),
    ]);
    expect(groups[0].offices.map((o) => o.id)).toEqual(["a", "f", "v", "n"]);
  });
});
