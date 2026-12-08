import { runsPastDay } from "@/lib/trips/segments";
import { isLegKind, type PlanItem } from "@/lib/trips/types";

// Calendar geometry: minutes since midnight → pixels on the week grid.

// From 05:00, so an early pickup (RIC's Monday in São Paulo) is drawn where it is.
export const GRID = { fromHour: 5, toHour: 21, pxPerHour: 48 };

export function blockBox(
  startMin: number,
  endMin: number,
  opts: { fromHour?: number; toHour?: number; pxPerHour?: number } = {},
): { top: number; height: number } {
  const from = (opts.fromHour ?? GRID.fromHour) * 60;
  const to = (opts.toHour ?? GRID.toHour) * 60;
  const scale = (opts.pxPerHour ?? GRID.pxPerHour) / 60;
  const start = Math.min(Math.max(startMin, from), to);
  const end = Math.min(Math.max(endMin, from), to);
  return { top: Math.round((start - from) * scale), height: Math.max(18, Math.round((end - start) * scale)) };
}

export function laneBox(groupIndex: number, groupCount: number): { leftPct: number; widthPct: number } {
  const width = 100 / Math.max(groupCount, 1);
  return { leftPct: groupIndex * width, widthPct: width };
}

export function minutesAt(offsetPx: number, opts: { fromHour?: number; pxPerHour?: number } = {}): number {
  const from = (opts.fromHour ?? GRID.fromHour) * 60;
  const scale = (opts.pxPerHour ?? GRID.pxPerHour) / 60;
  return from + offsetPx / scale;
}

// The hours the week grid draws: 05–21 as before, stretched to whole hours
// when something starts earlier or ends later (a night flight's pieces reach
// 00:00 and 24:00).
export function gridHours(items: PlanItem[]): { fromHour: number; toHour: number } {
  let fromHour: number = GRID.fromHour;
  let toHour: number = GRID.toHour;
  const see = (start: number, end: number) => {
    fromHour = Math.min(fromHour, Math.floor(start / 60));
    toHour = Math.max(toHour, Math.ceil(end / 60));
  };
  for (const i of items) {
    if (i.startMin == null) continue;
    const end = i.endMin ?? i.startMin + 30;
    // A leg that runs past midnight is drawn as a piece to 24:00 and a piece from 00:00.
    if (runsPastDay(i) && isLegKind(i.kind)) {
      see(i.startMin, 1440);
      see(0, end);
    } else see(i.startMin, end);
  }
  return { fromHour: Math.max(0, fromHour), toHour: Math.min(24, toHour) };
}

// The pixels per hour that make the whole day fit `available` px of height,
// never squeezed below 28px per hour.
export function fitPxPerHour(available: number, hours: { fromHour: number; toHour: number } = GRID): number {
  return Math.max(28, available / (hours.toHour - hours.fromHour));
}
