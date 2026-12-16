import { haversineKm } from "@/lib/routing/point-key";
import { isLegKind, type Place, type PlanItem } from "./types";

// How far a running trip has got, by its schedule, for the itinerary's map. Pure and client-safe: the moments come
// from the server (itemInstants in feed.ts), as tz-lookup stays out of the browser.

export type Instants = Record<string, { from: number; to: number }>;

export interface MapStop {
  place: Place;
  title: string;
  from: number;
  to: number;
}
export interface MapLine {
  /** A drive's road, encoded, or a flight's or train's two ends. */
  polyline?: string;
  hop?: { from: Place; to: Place };
  /** The part already driven, 0 to 1: not drawn. */
  done: number;
}

export interface MapProgress {
  /** Where the group is now, at a stop; null on the road. */
  here: MapStop | null;
  /** The last stop left, while on the road. */
  from: MapStop | null;
  next: MapStop | null;
  later: MapStop[];
  /** The way to the next stop. */
  nextLines: MapLine[];
  laterLines: MapLine[];
}

/** Closer than this is the same spot: breakfast at the farm the group slept at isn't where they're going next, but a visit down the road is. */
const SAME_KM = 0.15;
const same = (a: Place, b: Place) => haversineKm(a, b) < SAME_KM;

function stopsOf(items: PlanItem[], at: Instants): MapStop[] {
  return items
    .filter((i) => i.kind !== "drive" && i.place && at[i.id] && i.status !== "declined")
    .flatMap((i) => {
      const { from, to } = at[i.id];
      // A flight or train: the group leaves one end at `from` and is at the other at `to`.
      if (isLegKind(i.kind) && i.toPlace) {
        return [
          { place: i.place!, title: i.place!.label, from, to: from },
          { place: i.toPlace, title: i.toPlace.label, from: to, to },
        ];
      }
      return [{ place: i.place!, title: i.title.replace(/^Overnight · /, ""), from, to }];
    })
    .sort((a, b) => a.from - b.from || a.to - b.to);
}

/** Null before the trip starts and once it is over: the map shows all of it then. */
export function mapProgress(items: PlanItem[], at: Instants, now: number): MapProgress | null {
  const all = items.flatMap((i) => (at[i.id] && i.kind !== "overnight" ? [at[i.id]] : []));
  if (!all.length || now < Math.min(...all.map((t) => t.from)) || now >= Math.max(...all.map((t) => t.to))) return null;

  const stops = stopsOf(items, at);
  const here = stops.filter((s) => s.from <= now && now < s.to).at(-1) ?? null;
  const last = here ?? stops.filter((s) => s.to <= now).at(-1) ?? null;
  const ahead = stops.filter((s) => s.from > now);
  const next = ahead.find((s) => !last || !same(s.place, last.place)) ?? null;
  const later = ahead.filter((s) => s !== next && (!next || (s.from > next.from && !same(s.place, next.place))) && !(here && same(s.place, here.place)));

  const nextLines: MapLine[] = [];
  const laterLines: MapLine[] = [];
  for (const i of items) {
    const t = at[i.id];
    if (!t || t.to <= now) continue;
    const line = i.kind === "drive" && i.polyline ? { polyline: i.polyline } : isLegKind(i.kind) && i.place && i.toPlace ? { hop: { from: i.place, to: i.toPlace } } : null;
    if (!line) continue;
    const done = t.from < now ? (now - t.from) / (t.to - t.from) : 0;
    (next && t.from < next.from ? nextLines : laterLines).push({ ...line, done });
  }
  return { here, from: here ? null : last, next, later, nextLines, laterLines };
}

/** The rest of a path once `done` of its length (0 to 1) is behind, starting at the point reached. */
export function pathLeft<P extends { lat: number; lng: number }>(path: P[], done: number): { lat: number; lng: number }[] {
  if (done <= 0 || path.length < 2) return path;
  const steps = path.slice(1).map((p, i) => haversineKm(path[i], p));
  let left = Math.min(1, done) * steps.reduce((a, b) => a + b, 0);
  for (let i = 0; i < steps.length; i++) {
    if (left < steps[i]) {
      const k = left / steps[i];
      const a = path[i];
      const b = path[i + 1];
      return [{ lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k }, ...path.slice(i + 1)];
    }
    left -= steps[i];
  }
  return path.slice(-1);
}
