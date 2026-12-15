"use client";

import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { formatNoteTime } from "@/lib/notes/format";
import { LIVE_LANGUAGES, languageName } from "@/lib/notes/live-languages";
import type { LiveLine } from "@/lib/notes/live-lines";
import type { LivePoint } from "@/lib/notes/live-store";
import type { LiveStatus, Source } from "@/lib/notes/live-text";
import { LIVE_COPY } from "@/lib/notes/use-live-transcript";
import { NO_ZOOM, TAP, TONES, type NotesSurface } from "./tone";

export const PANEL_COPY = {
  title: "Live",
  transcript: "Transcript",
  suggestions: "Suggestions",
  noLines: "Record, and what is said shows here as it is said, in any language, with its translation under it.",
  noPoints: "Nothing yet. What's worth noting shows here as the meeting goes. Tap Add to put it in your note.",
  noLook: "Couldn't look for new points just now.",
  into: "Translate into",
  add: "Add",
  addAll: "Add all",
  hide: "Hide",
  close: "Close",
};

/** localStorage key for the suggestion sections folded in one note's Live panel on this device. */
export const liveFoldKey = (noteId: string) => `trips:live-fold:${noteId}`;

function readLiveFolded(noteId: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(liveFoldKey(noteId)) ?? "[]");
    return Array.isArray(parsed) && parsed.every((x) => typeof x === "string") ? new Set(parsed as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function writeLiveFolded(noteId: string, folded: Set<string>): void {
  try {
    if (folded.size === 0) localStorage.removeItem(liveFoldKey(noteId));
    else localStorage.setItem(liveFoldKey(noteId), JSON.stringify([...folded]));
  } catch {
    // Folded for now, forgotten with the page: folding is a convenience.
  }
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`flex-none transition-transform motion-reduce:transition-none ${open ? "" : "-rotate-90"}`}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

const GOING_WELL: LiveStatus[] = ["idle", "connecting", "listening"];

const clock = (at: number, timeZone: string) => formatNoteTime(new Date(at).toISOString(), timeZone).split(", ")[1] ?? "";
const norm = (s: string) => s.trim().toLowerCase();

/** The points grouped by section: the note's sections in its order first, then new titles as they came. */
export function groupPoints(points: LivePoint[], sections: string[]): { section: string; points: LivePoint[] }[] {
  const groups = new Map<string, { section: string; points: LivePoint[] }>();
  for (const p of points) {
    const key = norm(p.section);
    const g = groups.get(key) ?? { section: sections.find((s) => norm(s) === key) ?? p.section, points: [] };
    g.points.push(p);
    groups.set(key, g);
  }
  const order = (title: string) => {
    const i = sections.findIndex((s) => norm(s) === norm(title));
    return i === -1 ? sections.length : i;
  };
  return [...groups.values()].sort((a, b) => order(a.section) - order(b.section));
}

const minute = (at: number) => Math.floor(at / 60_000);

/** A line says when, who and in what language, unless it goes on from the one before it in all three. */
const isHeaded = (l: LiveLine, before: LiveLine | undefined) =>
  !before || before.run !== l.run || before.speaker !== l.speaker || before.lang !== l.lang || minute(before.at) !== minute(l.at);

const headOf = (l: LiveLine, timeZone: string) =>
  [clock(l.at, timeZone), l.speaker && `Speaker ${l.speaker}`, l.lang !== "und" && languageName(l.lang)].filter(Boolean).join(" · ");

// One line said, with its translation under it, the part that is read. Words that may still change are lighter. Drawn
// again only when the line itself changed: the panel gets new words several times a second.
const Line = memo(function Line({ line: l, headed, first, timeZone, surface }: { line: LiveLine; headed: boolean; first: boolean; timeZone: string; surface: NotesSurface }) {
  const tone = TONES[surface];
  const translated = l.translation + l.pendingTranslation;
  const own = l.lang === l.into;
  return (
    <li className={`text-sm leading-snug ${first ? `border-t pt-2 ${tone.line}` : ""}`}>
      {headed && <p className={`mb-0.5 text-[11px] tabular-nums ${tone.dim}`}>{headOf(l, timeZone)}</p>}
      <p lang={l.lang === "und" ? undefined : l.lang} className={own ? tone.ink : tone.ink2}>
        {l.text}
        {l.pending && <span className={tone.dim}>{l.pending}</span>}
      </p>
      {translated.trim() && (
        <p lang={l.into} className={`mt-0.5 font-medium ${tone.ink}`}>
          <span className={`mr-1 text-[10px] font-semibold uppercase ${tone.dim}`}>{l.into}</span>
          {l.translation.trimStart()}
          {l.pendingTranslation && <span className={tone.dim}>{l.translation ? l.pendingTranslation : l.pendingTranslation.trimStart()}</span>}
        </p>
      )}
    </li>
  );
});

const BLOCK = 40;

// A few lines together, passed over as one when none of them changed: after three hours there are some 2,000 lines,
// and looking at each again for every new word would be too slow on an iPad.
const Block = memo(
  function Block({ lines, before, surface, timeZone }: { lines: LiveLine[]; before: LiveLine | undefined; surface: NotesSurface; timeZone: string }) {
    return (
      <ol className="space-y-2">
        {lines.map((l, i) => {
          const last = i > 0 ? lines[i - 1] : before;
          // The speakers are numbered anew in each stream, so a thin line marks where the next one begins.
          return <Line key={l.id} line={l} headed={isHeaded(l, last)} first={!!last && last.run !== l.run} surface={surface} timeZone={timeZone} />;
        })}
      </ol>
    );
  },
  (a, b) =>
    a.before === b.before && a.surface === b.surface && a.timeZone === b.timeZone && a.lines.length === b.lines.length && a.lines.every((l, i) => l === b.lines[i]),
);

function Transcript({ lines, surface, timeZone }: { lines: LiveLine[]; surface: NotesSurface; timeZone: string }) {
  if (lines.length === 0) return <p className={`text-xs ${TONES[surface].dim}`}>{PANEL_COPY.noLines}</p>;
  return (
    <div className="space-y-2">
      {Array.from({ length: Math.ceil(lines.length / BLOCK) }, (_, b) => (
        <Block key={b} lines={lines.slice(b * BLOCK, (b + 1) * BLOCK)} before={lines[b * BLOCK - 1]} surface={surface} timeZone={timeZone} />
      ))}
    </div>
  );
}

// The live text while recording (specs 2026-12-14 and 2026-12-15): what is being said as it is said, with its
// translation under it, and the points worth noting, sorted under the note's sections, waiting for Add or ×. Nothing
// reaches the note until Add. Beside the page from 900 px; a sheet from the bottom below that (`sheet`).
export default function LivePanel({
  lines: source,
  points,
  pointsFailed,
  status,
  into,
  sections,
  noteId,
  surface,
  timeZone,
  sheet = false,
  onInto,
  onAdd,
  onDismiss,
  onClose,
}: {
  /** The lines, listened to here alone: they change with every word. */
  lines: Source<LiveLine[]>;
  points: LivePoint[];
  pointsFailed: boolean;
  status: LiveStatus;
  /** The language what is said is translated into. */
  into: string;
  /** The note's section titles, in order. */
  sections: string[];
  /** Which note: the suggestion sections folded here are remembered on the device for it. */
  noteId: string;
  surface: NotesSurface;
  /** The trip's clock, for when each line was said. */
  timeZone: string;
  sheet?: boolean;
  onInto(code: string): void;
  onAdd(ids: string[]): void;
  onDismiss(ids: string[]): void;
  onClose(): void;
}) {
  const tone = TONES[surface];
  const lines = useSyncExternalStore(source.subscribe, source.get, source.get);
  const [tab, setTab] = useState<"transcript" | "suggestions">("transcript");
  const groups = useMemo(() => groupPoints(points, sections), [points, sections]);
  // A section of suggestions folds by its heading, as sections fold in the note; read once per note.
  const [folded, setFolded] = useState<{ noteId: string; set: Set<string> }>(() => ({ noteId, set: readLiveFolded(noteId) }));
  const shut = folded.noteId === noteId ? folded.set : readLiveFolded(noteId);
  const toggle = (key: string) => {
    const next = new Set(shut);
    if (!next.delete(key)) next.add(key);
    writeLiveFolded(noteId, next);
    setFolded({ noteId, set: next });
  };
  const scroller = useRef<HTMLDivElement>(null);
  // Follows the newest words, unless the reader has scrolled up to read back.
  const following = useRef(true);
  useLayoutEffect(() => {
    following.current = true;
    if (scroller.current && tab === "suggestions") scroller.current.scrollTop = 0;
  }, [tab]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && tab === "transcript" && following.current) el.scrollTop = el.scrollHeight;
  }, [lines, tab]);

  const note = status === "idle" ? "" : LIVE_COPY[status];
  const tabClass = (on: boolean) => `rounded-md px-2.5 py-1 text-xs font-medium ${on ? `${tone.chip} font-semibold` : tone.ink2} ${TAP}`;
  const small = `rounded-md px-2 py-1 text-xs font-medium ${tone.secondary} ${TAP}`;

  return (
    <section aria-label="Live transcript" className={`flex h-full min-h-0 flex-col ${sheet ? "" : `border-l ${tone.line}`} ${tone.card}`}>
      <div className="flex flex-none items-center gap-1 px-3 pb-1 pt-2">
        <h2 className={`mr-1 text-sm font-semibold ${tone.ink}`}>{PANEL_COPY.title}</h2>
        <div role="tablist" aria-label="Live" className="flex items-center gap-1">
          <button type="button" role="tab" aria-selected={tab === "transcript"} onClick={() => setTab("transcript")} className={tabClass(tab === "transcript")}>
            {PANEL_COPY.transcript}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "suggestions"}
            onClick={() => setTab("suggestions")}
            className={tabClass(tab === "suggestions")}
          >
            {PANEL_COPY.suggestions}
            {points.length > 0 && <span className="ml-1 tabular-nums">· {points.length}</span>}
          </button>
        </div>
        <div className="flex-1" />
        <button type="button" onClick={onClose} className={`rounded-md px-2 py-1 text-xs font-medium ${tone.ink2} ${TAP}`}>
          {sheet ? PANEL_COPY.close : PANEL_COPY.hide}
        </button>
      </div>
      <div className="flex flex-none flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-1.5">
        {tab === "transcript" && (
          <label className={`flex items-center gap-1.5 text-xs ${tone.dim}`}>
            {PANEL_COPY.into}
            {/* Safari takes a height for a picker, not a least height. */}
            <select
              value={into}
              onChange={(e) => onInto(e.target.value)}
              className={`rounded-md border px-1.5 py-1 text-xs font-medium [@media(hover:none)]:h-11 ${tone.field} ${NO_ZOOM}`}
            >
              {LIVE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p role="status" aria-live="polite" className={`text-xs empty:hidden ${GOING_WELL.includes(status) ? tone.dim : tone.error}`}>
          {note}
        </p>
      </div>
      <div
        ref={scroller}
        role="tabpanel"
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
        className={`min-h-0 flex-1 overflow-y-auto overscroll-contain border-t px-3 py-2 ${tone.line}`}
      >
        {tab === "transcript" ? (
          <Transcript lines={lines} surface={surface} timeZone={timeZone} />
        ) : (
          <div className="space-y-3">
            {pointsFailed && <p className={`text-xs ${tone.dim}`}>{PANEL_COPY.noLook}</p>}
            {groups.length === 0 && <p className={`text-xs ${tone.dim}`}>{PANEL_COPY.noPoints}</p>}
            {groups.map((g) => {
              const key = norm(g.section);
              const open = !shut.has(key);
              return (
                <div key={key}>
                  <div className="mb-1 flex items-center gap-2">
                    <h3 className="min-w-0 flex-1">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => toggle(key)}
                        className={`flex w-full min-w-0 items-center gap-1 rounded-md py-1 text-left text-xs font-semibold uppercase tracking-wide ${tone.dim} ${TAP}`}
                      >
                        <Chevron open={open} />
                        <span className="truncate">{g.section}</span>
                        {!open && <span className="flex-none font-normal normal-case tabular-nums">· {g.points.length}</span>}
                      </button>
                    </h3>
                    {open && g.points.length > 1 && (
                      <button type="button" onClick={() => onAdd(g.points.map((p) => p.id))} className={small}>
                        {PANEL_COPY.addAll}
                      </button>
                    )}
                  </div>
                  {open && (
                    <ul className="space-y-1.5">
                      {g.points.map((p) => (
                        <li key={p.id} className={`flex items-start gap-1.5 rounded-md border px-2 py-1.5 ${tone.line}`}>
                          <p className={`min-w-0 flex-1 text-sm leading-snug ${tone.ink}`}>{p.text}</p>
                          <button type="button" onClick={() => onAdd([p.id])} className={`flex-none ${small}`}>
                            {PANEL_COPY.add}
                          </button>
                          <button
                            type="button"
                            aria-label={`Drop: ${p.text}`}
                            onClick={() => onDismiss([p.id])}
                            className={`grid w-7 flex-none place-items-center rounded-md py-1 text-sm ${tone.dim} ${TAP}`}
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
