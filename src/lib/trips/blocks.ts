import type { Place, PlaceKind, PlanItem } from "./types";

// Pure helpers shared by the calendar (client) and the block actions (server).

export type BlockPlace = { name: string; placeId: string | null; lat: number; lng: number; town: string | null };
export type BlockAt = { day: string; startMin: number } | { afterItemId: string };

export const BLOCK_MINUTES: Record<PlaceKind, number> = { start: 15, stop: 30, finish: 15 };
export const LUNCH_BLOCK_MIN = 60;
/** 23:45 — the latest a next destination may start. */
export const LATEST_START_MIN = 1425;

export function blockTitle(kind: PlaceKind, placeName: string): string {
  if (kind === "start") return `Pick up · ${placeName}`;
  if (kind === "finish") return `Drop off · ${placeName}`;
  return placeName;
}

/** Previous end plus the drive, rounded up to the next 5 minutes. */
export function arrivalMin(prevEndMin: number, driveS: number): number {
  return Math.ceil((prevEndMin + driveS / 60) / 5) * 5;
}

const TIMED = new Set(["visit", "meal", "start", "stop", "finish"]);

/** The blocks that fix where the day is, in order. Overnights don't count: the hotel before a pickup is where the pickup happens. */
export function timedBlocks(groupItems: PlanItem[]): PlanItem[] {
  return groupItems
    .filter((i) => TIMED.has(i.kind) && i.startMin != null)
    .sort((a, b) => a.day.localeCompare(b.day) || (a.startMin ?? 0) - (b.startMin ?? 0));
}

/** A leading pickup becomes the trip's start and a trailing drop-off its end. Never clears either. */
export function mirrorUpdates(groupItems: PlanItem[]): { startPlace?: Place; endPlace?: Place } {
  const blocks = timedBlocks(groupItems);
  const first = blocks[0];
  const last = blocks[blocks.length - 1];
  const out: { startPlace?: Place; endPlace?: Place } = {};
  if (first?.kind === "start" && first.place) out.startPlace = first.place;
  if (last?.kind === "finish" && last.place) out.endPlace = last.place;
  return out;
}
