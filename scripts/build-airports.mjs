// Builds src/lib/places/airports.json from OurAirports' airports.csv (public domain,
// https://davidmegginson.github.io/ourairports-data/airports.csv): every airport with scheduled
// flights and an IATA code. Run: node scripts/build-airports.mjs path/to/airports.csv
import { readFileSync, writeFileSync } from "node:fs";

const file = process.argv[2];
if (!file) throw new Error("Give the path to airports.csv");

// A CSV line with quoted fields (commas and doubled quotes inside them).
function cells(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const [head, ...lines] = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
const col = Object.fromEntries(cells(head).map((h, i) => [h, i]));
const TYPES = new Set(["large_airport", "medium_airport", "small_airport"]);
const rows = [];
for (const line of lines) {
  const c = cells(line);
  if (c[col.scheduled_service] !== "yes" || !c[col.iata_code] || !TYPES.has(c[col.type])) continue;
  const region = c[col.iso_region].split("-").pop();
  // [IATA, name, town, country, state or region, lat, lng, other names ("Confins", "Cumbica")]
  rows.push([
    c[col.iata_code],
    c[col.name],
    c[col.municipality],
    c[col.iso_country],
    region,
    Math.round(Number(c[col.latitude_deg]) * 1e4) / 1e4,
    Math.round(Number(c[col.longitude_deg]) * 1e4) / 1e4,
    (c[col.keywords] ?? "").replace(/https?:\/\/\S+/g, "").trim(),
  ]);
}
rows.sort((a, b) => a[0].localeCompare(b[0]));
writeFileSync(new URL("../src/lib/places/airports.json", import.meta.url), JSON.stringify(rows));
console.log(`${rows.length} airports`);
