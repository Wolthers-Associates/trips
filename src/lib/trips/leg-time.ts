import { formatClock, formatDuration, formatShortDate } from "./format";
import type { Place, PlanItem } from "./types";

// Client-safe: only Intl, no tz-lookup. The zones come from the server (load.ts).

const ACCENTS: Record<string, string> = { "Sao Paulo": "São Paulo", Zurich: "Zürich" };

function offsetMin(atUtcMs: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(atUtcMs));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return (asUtc - Math.floor(atUtcMs / 60_000) * 60_000) / 60_000;
}

/** Minutes since the epoch for the wall-clock time `min` on `day` in `zone`. */
export function utcMinutes(day: string, min: number, zone: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const wallMs = Date.UTC(y, m - 1, d) + min * 60_000;
  // Correct the guess by the zone's offset, then once more in case the offset changed (DST).
  let ms = wallMs - offsetMin(wallMs, zone) * 60_000;
  ms = wallMs - offsetMin(ms, zone) * 60_000;
  return ms / 60_000;
}

/** Real minutes from leaving to landing, or null without both zones and times. */
export function legDurationMin(
  item: Pick<PlanItem, "day" | "startMin" | "endDay" | "endMin" | "zone" | "toZone">,
): number | null {
  if (item.startMin == null || item.endMin == null || !item.zone || !item.toZone) return null;
  return utcMinutes(item.endDay ?? item.day, item.endMin, item.toZone) - utcMinutes(item.day, item.startMin, item.zone);
}

/** "America/Sao_Paulo" -> "São Paulo". */
export function zoneCity(zone: string): string {
  const city = (zone.split("/").pop() ?? zone).replace(/_/g, " ");
  return ACCENTS[city] ?? city;
}

/** "Zürich time": the zone's city (an airport's town can be a suburb, "Kloten"), else the place's town. */
export function clockLabel(place: Place | null | undefined, zone: string | null | undefined): string {
  const name = (zone ? zoneCity(zone) : "") || place?.town || "";
  return name ? `${name} time` : "";
}

/** "Leaves 21:40 São Paulo time · lands Tue 15 Sep 13:05 Zürich time · 10h 25" */
export function legLine(item: PlanItem): string {
  const parts: string[] = [];
  if (item.startMin != null) parts.push(["Leaves", formatClock(item.startMin), clockLabel(item.place, item.zone)].filter(Boolean).join(" "));
  if (item.endMin != null) {
    const day = item.endDay && item.endDay !== item.day ? formatShortDate(item.endDay) : "";
    parts.push(["lands", day, formatClock(item.endMin), clockLabel(item.toPlace, item.toZone)].filter(Boolean).join(" "));
  }
  const dur = legDurationMin(item);
  if (dur != null) parts.push(formatDuration(dur));
  return parts.join(" · ");
}
