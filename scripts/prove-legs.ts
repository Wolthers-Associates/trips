// Routing proof for Daniel: for four real Brazil legs, print every Google
// alternative with km, time, highway share and road names, marking the one
// pickBestRoute chooses. Run: npx tsx --env-file=.env.local scripts/prove-legs.ts
import { pickBestRoute } from "../src/lib/routing/best";
import { computeAlternatives, type LatLng } from "../src/lib/routing/google";
import { extractRoadNames, highwayShare } from "../src/lib/routing/roads";
import { formatDuration, formatKm } from "../src/lib/trips/format";

const P = {
  Santos: { lat: -23.9608, lng: -46.3336 },
  Guaxupé: { lat: -21.305, lng: -46.7128 },
  Varginha: { lat: -21.5514, lng: -45.4303 },
  "Três Pontas": { lat: -21.3667, lng: -45.5128 },
  "Carmo de Minas": { lat: -22.1222, lng: -45.1289 },
  GRU: { lat: -23.4356, lng: -46.4731 },
} satisfies Record<string, LatLng>;

const LEGS: [keyof typeof P, keyof typeof P][] = [
  ["Santos", "Guaxupé"],
  ["Guaxupé", "Varginha"],
  ["Varginha", "Três Pontas"],
  ["Carmo de Minas", "GRU"],
];

async function main() {
  if (!process.env.GOOGLE_MAPS_SERVER_KEY) throw new Error("GOOGLE_MAPS_SERVER_KEY is not set in .env.local");
  for (const [from, to] of LEGS) {
    const alts = await computeAlternatives(P[from], P[to]);
    const best = pickBestRoute(alts);
    console.log(`\n${from} → ${to}`);
    if (!alts.length) console.log("  no route returned");
    for (const alt of alts) {
      const mark = alt === best ? "→" : " ";
      const share = Math.round(highwayShare(alt.steps) * 100);
      console.log(
        `  ${mark} ${formatKm(alt.distanceM).padStart(8)}  ${formatDuration(alt.durationS / 60).padEnd(7)}  highways ${String(share).padStart(3)}%  ${extractRoadNames(alt.steps).join(", ") || "(no named roads)"}`,
      );
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
