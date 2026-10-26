import { describe, expect, it } from "vitest";
import { pickBestRoute } from "./best";
import type { RouteAlt } from "./google";

const alt = (p: Partial<RouteAlt>): RouteAlt => ({ distanceM: 50_000, durationS: 3600, polyline: "x", steps: [], ...p });

describe("pickBestRoute", () => {
  it("prefers the paved highway over a faster dirt shortcut, within 25% of the fastest", () => {
    const fast = alt({ durationS: 3600, steps: [{ distanceM: 50_000, instruction: "Estrada Municipal" }] });
    const paved = alt({ durationS: 4200, steps: [{ distanceM: 70_000, instruction: "Rod. Fernão Dias/BR-381" }] });
    const slow = alt({ durationS: 6000, steps: [{ distanceM: 90_000, instruction: "Rodovia X" }] });
    expect(pickBestRoute([fast, paved, slow])).toBe(paved);
  });

  it("breaks near-ties on highway share by duration", () => {
    const a = alt({ durationS: 4000, steps: [{ distanceM: 99_000, instruction: "Rod. A" }, { distanceM: 1_000, instruction: "Rua" }] });
    const b = alt({ durationS: 3800, steps: [{ distanceM: 98_000, instruction: "Rod. B" }, { distanceM: 2_000, instruction: "Rua" }] });
    expect(pickBestRoute([a, b])).toBe(b);
  });

  it("returns null with no alternatives", () => {
    expect(pickBestRoute([])).toBeNull();
  });
});
