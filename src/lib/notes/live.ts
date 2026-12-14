// Client-safe: no server imports here. The live transcript while recording (spec 2026-12-14): what a slice of audio
// comes back as, and the one checker both ends use, on Gemini's reply on the server and on the route's answer in the
// browser, so neither trusts the other's shape.

/** How long each live slice runs. */
export const SLICE_MS = 15_000;
/** A slice shorter than this (the end of a take) isn't sent. */
export const MIN_SLICE_MS = 2_000;
/** The route refuses a larger slice: 15 seconds at 64 kbit/s is about 120 KB. */
export const MAX_LIVE_BYTES = 2 * 1024 * 1024;
/** What is sent with a slice: the last lines heard, and the points already suggested. */
export const BEFORE_LINES = 3;
export const SUGGESTED_POINTS = 10;

const MAX_LINES = 60;
const MAX_POINTS = 10;
const MAX_LINE = 1_000;
const MAX_POINT = 280;
export const MAX_SECTION = 60;

/** One line heard, in the language spoken; `english` is null when it was English. */
export interface LiveLine {
  lang: string;
  text: string;
  english: string | null;
}

/** Something worth keeping in the note, under a section title. */
export interface LivePointIn {
  section: string;
  text: string;
}

export interface LiveReply {
  lines: LiveLine[];
  points: LivePointIn[];
}

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** A language tag, lower case ("pt", "en", "es", "pt-br"); anything else is "und". */
function langOf(v: unknown): string {
  const t = str(v, 16).toLowerCase().replace("_", "-");
  return /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(t) ? t : "und";
}

export const isEnglish = (lang: string): boolean => lang === "en" || lang.startsWith("en-");

/**
 * Any value → a LiveReply with only what could have been meant: lines with text, an English line only where the
 * line wasn't English and the translation says something else, points with a section and text, and everything
 * capped in number and length. Null when it isn't an object with the two lists.
 */
export function parseLiveReply(raw: unknown): LiveReply | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as { lines?: unknown; points?: unknown };
  if (!Array.isArray(r.lines) || !Array.isArray(r.points)) return null;
  const lines: LiveLine[] = [];
  for (const l of r.lines) {
    if (lines.length >= MAX_LINES) break;
    if (typeof l !== "object" || l === null) continue;
    const o = l as Record<string, unknown>;
    const text = str(o.text, MAX_LINE);
    if (!text) continue;
    const lang = langOf(o.lang);
    const english = str(o.english, MAX_LINE);
    lines.push({ lang, text, english: isEnglish(lang) || !english || english === text ? null : english });
  }
  const points: LivePointIn[] = [];
  for (const p of r.points) {
    if (points.length >= MAX_POINTS) break;
    if (typeof p !== "object" || p === null) continue;
    const o = p as Record<string, unknown>;
    const section = str(o.section, MAX_SECTION);
    const text = str(o.text, MAX_POINT);
    if (section && text) points.push({ section, text });
  }
  return { lines, points };
}

/** The last `count` strings (of at most `max` characters) from a JSON list, for what goes with a slice. */
export function stringList(raw: unknown, count: number, max: number): string[] {
  let v = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  return v.map((s) => str(s, max)).filter(Boolean).slice(-count);
}
