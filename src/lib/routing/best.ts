import type { RouteAlt } from "./google";
import { highwayShare } from "./roads";

// Best road, not shortest: among alternatives no more than 25% slower than
// the fastest, take the one with the most distance on highways. Shares
// within 0.02 count as a tie and the quicker route wins.
export function pickBestRoute(alts: RouteAlt[]): RouteAlt | null {
  if (alts.length === 0) return null;
  const fastest = Math.min(...alts.map((a) => a.durationS));
  const candidates = alts
    .filter((a) => a.durationS <= fastest * 1.25)
    .map((a) => ({ alt: a, share: highwayShare(a.steps) }));
  const topShare = Math.max(...candidates.map((c) => c.share));
  return candidates
    .filter((c) => c.share >= topShare - 0.02)
    .sort((x, y) => x.alt.durationS - y.alt.durationS)[0].alt;
}
