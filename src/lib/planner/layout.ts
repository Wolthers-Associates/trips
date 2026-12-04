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

// The pixels per hour that make the whole 05–21 day fit `available` px of
// height, never squeezed below 28px per hour.
export function fitPxPerHour(available: number): number {
  return Math.max(28, available / (GRID.toHour - GRID.fromHour));
}
