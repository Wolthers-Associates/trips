// Client-safe: no server imports here. The suggestions beside a live transcript (specs 2026-12-14 and 2026-12-15):
// what the browser sends of what was said, what comes back as worth noting, and the one checker both ends use, so
// neither trusts the other's shape.

/** What goes with the lines: the last ones sent before, to follow on from, and the points already suggested. */
export const BEFORE_LINES = 4;
export const SUGGESTED_POINTS = 30;
export const MAX_SECTION = 60;
/** At most this many lines are read at once: some ten minutes of talk. */
export const MAX_POINT_LINES = 120;

const MAX_POINTS = 12;
const MAX_LINE = 2_000;
const MAX_POINT = 280;

/** One line said, as it is sent to look for points in. */
export interface SaidLine {
  speaker: string | null;
  lang: string;
  text: string;
  translation: string | null;
}

/** Something worth keeping in the note, under a section title. */
export interface LivePointIn {
  section: string;
  text: string;
}

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Any value → the points that could have been meant, capped in number and length. Null when it isn't a list of them. */
export function parsePoints(raw: unknown): LivePointIn[] | null {
  const list = typeof raw === "object" && raw !== null ? (raw as { points?: unknown }).points : null;
  if (!Array.isArray(list)) return null;
  const points: LivePointIn[] = [];
  for (const p of list) {
    if (points.length >= MAX_POINTS) break;
    if (typeof p !== "object" || p === null) continue;
    const section = str((p as Record<string, unknown>).section, MAX_SECTION);
    const text = str((p as Record<string, unknown>).text, MAX_POINT);
    if (section && text) points.push({ section, text });
  }
  return points;
}

/** Any value → the last `count` lines said that have text. */
export function saidLines(raw: unknown, count: number): SaidLine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l): l is Record<string, unknown> => typeof l === "object" && l !== null)
    .map((l) => ({
      speaker: str(l.speaker, 8) || null,
      lang: str(l.lang, 16) || "und",
      text: str(l.text, MAX_LINE),
      translation: str(l.translation, MAX_LINE) || null,
    }))
    .filter((l) => l.text)
    .slice(-count);
}

/** The last `count` strings (of at most `max` characters) from a list. */
export function stringList(raw: unknown, count: number, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => str(s, max)).filter(Boolean).slice(-count);
}
