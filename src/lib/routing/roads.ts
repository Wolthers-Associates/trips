import type { RouteStep } from "./google";

// Highway codes Google sometimes gives without a name. Ambiguous ones
// (BR-116 is both Dutra and Régis Bittencourt) are left as codes.
const ROAD_NAMES: Record<string, string> = {
  "SP-160": "Imigrantes",
  "SP-150": "Anchieta",
  "SP-348": "Bandeirantes",
  "SP-330": "Anhanguera",
  "BR-381": "Fernão Dias",
  "SP-340": "Campinas–Mogi Mirim",
  "BR-050": "BR-050",
};

const HIGHWAY = /(\bRod\.|\bRodovia\b|\bVia |\bBR-\d+|\b[A-Z]{2}-\d+)/;
const NAMED = /(?:\bRod\.|\bRodovia|\bVia)\s+(.+)/;
const CODE = /\b([A-Z]{2}-\d+)/;

export function highwayShare(steps: RouteStep[]): number {
  const total = steps.reduce((sum, s) => sum + s.distanceM, 0);
  if (total === 0) return 0;
  const onHighway = steps.filter((s) => HIGHWAY.test(s.instruction)).reduce((sum, s) => sum + s.distanceM, 0);
  return onHighway / total;
}

function roadName(instruction: string): string | null {
  const named = instruction.match(NAMED);
  if (named) {
    const name = named[1]
      .split(/[/,]|\s+em direção|\s+sentido/)[0]
      .replace(/^(do|da|dos|das|de)\s+/i, "")
      .trim();
    if (name) return name;
  }
  const code = instruction.match(CODE);
  return code ? (ROAD_NAMES[code[1]] ?? code[1]) : null;
}

// The roads a person would name for this drive: each carries at least 10%
// of the distance and 5 km, in the order driven, at most four.
export function extractRoadNames(steps: RouteStep[]): string[] {
  const total = steps.reduce((sum, s) => sum + s.distanceM, 0);
  const metres = new Map<string, number>();
  for (const step of steps) {
    const name = roadName(step.instruction);
    if (name) metres.set(name, (metres.get(name) ?? 0) + step.distanceM);
  }
  return [...metres.entries()]
    .filter(([, m]) => m >= 5000 && m >= total * 0.1)
    .map(([name]) => name)
    .slice(0, 4);
}
