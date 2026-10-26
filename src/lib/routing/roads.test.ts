import { describe, expect, it } from "vitest";
import fixture from "./fixtures/santos-guaxupe.json";
import { extractRoadNames, highwayShare } from "./roads";

describe("extractRoadNames", () => {
  it("names the main roads in order, dropping short streets", () => {
    expect(extractRoadNames(fixture.steps)).toEqual(["Imigrantes", "Bandeirantes", "Anhanguera", "Campinas–Mogi Mirim"]);
  });

  it("reads Rodovia names and strips the highway code", () => {
    expect(extractRoadNames([{ distanceM: 190_000, instruction: "Continue na Rodovia Fernão Dias/BR-381" }])).toEqual(["Fernão Dias"]);
  });

  it("keeps an unknown code when no name is known", () => {
    expect(extractRoadNames([{ distanceM: 80_000, instruction: "Pegue a MG-050" }])).toEqual(["MG-050"]);
  });

  it("ignores roads under 10% of the leg or under 5 km", () => {
    const steps = [
      { distanceM: 100_000, instruction: "Rod. Anhanguera/SP-330" },
      { distanceM: 4_000, instruction: "Rod. Dom Pedro I/SP-065" },
    ];
    expect(extractRoadNames(steps)).toEqual(["Anhanguera"]);
  });
});

describe("highwayShare", () => {
  it("is the share of metres on highways", () => {
    expect(highwayShare([
      { distanceM: 75_000, instruction: "Rod. Fernão Dias/BR-381" },
      { distanceM: 25_000, instruction: "Estrada Municipal do Cafezal" },
    ])).toBeCloseTo(0.75);
    expect(highwayShare([])).toBe(0);
  });
});
