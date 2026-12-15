// Client-safe: no server imports here. Turns the pieces of words Soniox sends (spec 2026-12-15) into lines to read:
// what was said, whose and in which language, with its translation under it. The words come first and their
// translation a little behind, not matched one to one and without saying which line it belongs to, so that is worked
// out here. Lines that didn't change stay the same objects, so the panel redraws only the ones that did.
import { baseLang } from "./live-languages";

/** One piece of a word, as Soniox sends it (its leading space included). */
export interface StreamToken {
  text: string;
  is_final: boolean;
  /** The language of `text`. */
  language?: string;
  /** On a translation: the language it was said in. */
  source_language?: string;
  speaker?: string;
  translation_status?: string;
  start_ms?: number;
  end_ms?: number;
}

/** One line as it is kept on the device. */
export interface LiveLineKept {
  id: string;
  /** Which stream it came from: Soniox numbers the speakers anew in each. */
  run: string;
  /** When it was said (Date.now()). */
  at: number;
  lang: string;
  speaker: string | null;
  text: string;
  /** In `into`; null when it was said in that language. */
  translation: string | null;
  into: string;
}

/** One line on screen: `text` and `translation` won't change any more, what is pending still may. */
export interface LiveLine {
  id: string;
  run: string;
  at: number;
  lang: string;
  speaker: string | null;
  text: string;
  pending: string;
  translation: string;
  pendingTranslation: string;
  into: string;
  endMs: number | null;
}

/** A turn longer than this breaks at the next full sentence. */
const LONG = 160;
/** Past this it breaks at a full sentence even when the translation is behind. */
const TOO_LONG = 480;
const PAUSE_MS = 3_000;
/** The translation runs a few words behind. A line this far behind the newest word has had all it is going to get. */
const PASSED_MS = 6_000;

const END = /[.!?…。！？]["'”’»)\]]*\s*$/u;
const sentences = (s: string) => (s.match(/[.!?…。！？]+(?=["'”’»)\]]*(?:\s|$))|[。！？]/gu) ?? []).length;
const heard = (l: LiveLine) => l.text + l.pending;
const translated = (l: LiveLine) => l.translation + l.pendingTranslation;
const hasWord = (s: string) => /[\p{L}\p{N}]/u.test(s);
/** Written without spaces between words. */
const UNSPACED = new Set(["zh", "ja", "th"]);
/** Roughly how long the translation of a text will be: a Chinese character stands for about three letters. */
const expected = (l: LiveLine) => heard(l).trim().length * (UNSPACED.has(l.lang) === UNSPACED.has(l.into) ? 1 : UNSPACED.has(l.lang) ? 3 : 0.35);

const needsTranslation = (l: LiveLine) => l.lang !== l.into;

/** All of the line's translation has come, as far as can be told. */
function done(l: LiveLine): boolean {
  const t = translated(l).trim();
  if (!t) return false;
  // Cut off in the middle of a sentence: nothing says where its translation ends but its length.
  if (!END.test(heard(l))) return END.test(t) || t.length >= 0.6 * expected(l);
  return END.test(t) && (sentences(t) >= sentences(heard(l)) || t.length >= 0.7 * expected(l));
}

/** The next words of the same voice start a new line. */
function breaks(l: LiveLine, token: StreamToken): boolean {
  if (!END.test(heard(l))) return false;
  const length = heard(l).length;
  if (length >= TOO_LONG) return true;
  // "8." and then "5": still the same word.
  if (!/^\s/.test(token.text) && !UNSPACED.has(l.lang)) return false;
  const pause = l.endMs !== null && token.start_ms !== undefined && token.start_ms - l.endMs >= PAUSE_MS;
  return (length >= LONG || pause) && (!needsTranslation(l) || END.test(translated(l)));
}

export interface Run {
  readonly run: string;
  /** One message's pieces: the final ones are added, the others replace the last message's. */
  push(tokens: StreamToken[]): void;
  /** The stream is over: what wasn't final yet stays as it is. */
  settle(): void;
  lines(): LiveLine[];
}

/** The lines of one stream. */
export function createRun({ run, into, startedAt }: { run: string; into: string; startedAt: number }): Run {
  const target = baseLang(into);
  let finals: LiveLine[] = [];
  let view: LiveLine[] = [];

  function add(lines: LiveLine[], tokens: StreamToken[], final: boolean): LiveLine[] {
    const words = tokens.filter((t) => t.text && t.text !== "<end>" && t.text !== "<fin>");
    if (!words.length) return lines;
    const out = [...lines];
    const said = final ? "text" : "pending";
    const meant = final ? "translation" : "pendingTranslation";

    for (const token of words) {
      const bare = !hasWord(token.text);
      if (token.translation_status === "translation") {
        const i = placeFor(out, token, bare);
        if (i >= 0) out[i] = { ...out[i], [meant]: out[i][meant] + token.text };
        continue;
      }
      const last = out.at(-1);
      const lang = token.language === undefined ? "und" : baseLang(token.language);
      const speaker = token.speaker || null;
      // A full stop is the last line's, whatever it is marked with.
      const sameVoice = last && (bare || ((lang === "und" || last.lang === "und" || lang === last.lang) && (!speaker || !last.speaker || speaker === last.speaker)));
      if (last && sameVoice && (bare || !breaks(last, token))) {
        out[out.length - 1] = {
          ...last,
          [said]: last[said] + token.text,
          lang: last.lang === "und" ? lang : last.lang,
          speaker: last.speaker ?? speaker,
          endMs: token.end_ms ?? last.endMs,
        };
      } else if (!bare) {
        out.push({
          id: `${run}-${out.length}`,
          run,
          at: startedAt + (token.start_ms ?? last?.endMs ?? 0),
          lang,
          speaker,
          text: "",
          pending: "",
          translation: "",
          pendingTranslation: "",
          into: target,
          endMs: token.end_ms ?? token.start_ms ?? last?.endMs ?? null,
          [said]: token.text.trimStart(),
        });
      }
    }
    return out;
  }

  // Which line a piece of a translation belongs to: the one being translated, until that has all of it; then the
  // next of its language (and speaker, when it says whose) still waiting for one. -1: nowhere.
  function placeFor(lines: LiveLine[], token: StreamToken, bare: boolean): number {
    const from = token.source_language === undefined ? "und" : baseLang(token.source_language);
    // Said in the chosen language: the line says it already.
    if (from === target) return -1;
    const fits = (l: LiveLine) =>
      needsTranslation(l) && (from === "und" || l.lang === "und" || l.lang === from) && (!token.speaker || !l.speaker || l.speaker === token.speaker);
    const current = lines.findLastIndex((l) => translated(l) !== "");
    if (bare && current >= 0) return current;
    const now = lines.at(-1)?.endMs ?? null;
    const passed = (l: LiveLine) => now !== null && l.endMs !== null && now - l.endMs >= PASSED_MS;
    const next = lines.findIndex((l, i) => i > current && fits(l) && !passed(l));
    if (current >= 0 && fits(lines[current]) && (next < 0 || !(done(lines[current]) || passed(lines[current])))) return current;
    return next >= 0 ? next : lines.findLastIndex(fits);
  }

  return {
    run,
    push(tokens) {
      finals = add(finals, tokens.filter((t) => t.is_final), true);
      view = add(finals, tokens.filter((t) => !t.is_final), false);
    },
    settle() {
      finals = view.map((l) =>
        l.pending || l.pendingTranslation ? { ...l, text: heard(l), pending: "", translation: translated(l), pendingTranslation: "" } : l,
      );
      view = finals;
    },
    lines: () => view,
  };
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** The line as it is kept and sent on: everything heard so far, and no translation that only repeats it. */
export function keptLine(l: LiveLine): LiveLineKept {
  const text = tidy(heard(l));
  const translation = tidy(translated(l));
  return {
    id: l.id,
    run: l.run,
    at: l.at,
    lang: l.lang,
    speaker: l.speaker,
    text,
    translation: translation && translation !== text ? translation : null,
    into: l.into,
  };
}

/** A kept line, to show among the others. */
export const shownLine = (l: LiveLineKept): LiveLine => ({ ...l, translation: l.translation ?? "", pending: "", pendingTranslation: "", endMs: null });
