"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatNoteTime } from "@/lib/notes/format";
import type { LiveLineKept, LivePoint } from "@/lib/notes/live-store";
import { LIVE_COPY, type LiveStatus } from "@/lib/notes/use-live-transcript";
import { TAP, TONES, type NotesSurface } from "./tone";

export const PANEL_COPY = {
  title: "Live",
  transcript: "Transcript",
  suggestions: "Suggestions",
  noLines: "Record, and what is said shows here, with English under anything that isn't English.",
  noPoints: "Nothing yet. What's worth noting shows here as the meeting goes. Tap Add to put it in your note.",
  add: "Add",
  addAll: "Add all",
  hide: "Hide",
  close: "Close",
};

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

// The live transcript while recording (spec 2026-12-14): what is being said, with English under anything that wasn't,
// and the points worth noting, sorted under the note's sections, waiting for Add or ×. Nothing reaches the note
// until Add. Beside the page from 900 px; a sheet from the bottom below that (`sheet`).
export default function LivePanel({
  lines,
  points,
  status,
  sections,
  surface,
  timeZone,
  sheet = false,
  onAdd,
  onDismiss,
  onClose,
}: {
  lines: LiveLineKept[];
  points: LivePoint[];
  status: LiveStatus;
  /** The note's section titles, in order. */
  sections: string[];
  surface: NotesSurface;
  /** The trip's clock, for when each line was said. */
  timeZone: string;
  sheet?: boolean;
  onAdd(ids: string[]): void;
  onDismiss(ids: string[]): void;
  onClose(): void;
}) {
  const tone = TONES[surface];
  const [tab, setTab] = useState<"transcript" | "suggestions">("transcript");
  const groups = useMemo(() => groupPoints(points, sections), [points, sections]);
  const scroller = useRef<HTMLDivElement>(null);
  // Follows the newest line, unless the reader has scrolled up to read back.
  const following = useRef(true);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && tab === "transcript" && following.current) el.scrollTop = el.scrollHeight;
  }, [lines.length, tab]);
  useEffect(() => {
    following.current = true;
  }, [tab]);

  const note = status === "listening" ? LIVE_COPY.listening : status === "typing" ? LIVE_COPY.typing : status === "offline" ? LIVE_COPY.offline : status === "failed" ? LIVE_COPY.failed : "";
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
          <button type="button" role="tab" aria-selected={tab === "suggestions"} onClick={() => setTab("suggestions")} className={tabClass(tab === "suggestions")}>
            {PANEL_COPY.suggestions}
            {points.length > 0 && <span className="ml-1 tabular-nums">· {points.length}</span>}
          </button>
        </div>
        <div className="flex-1" />
        <button type="button" onClick={onClose} className={`rounded-md px-2 py-1 text-xs font-medium ${tone.ink2} ${TAP}`}>
          {sheet ? PANEL_COPY.close : PANEL_COPY.hide}
        </button>
      </div>
      <p role="status" aria-live="polite" className={`flex-none px-3 pb-1.5 text-xs empty:hidden ${status === "offline" || status === "failed" ? tone.error : tone.dim}`}>
        {note}
      </p>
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
          lines.length === 0 ? (
            <p className={`text-xs ${tone.dim}`}>{PANEL_COPY.noLines}</p>
          ) : (
            <ol className="space-y-2">
              {lines.map((l, i) => (
                <li key={l.id} className="text-sm leading-snug">
                  {(i === 0 || clock(lines[i - 1].at, timeZone) !== clock(l.at, timeZone)) && (
                    <p className={`mb-0.5 text-[11px] tabular-nums ${tone.faint}`}>{clock(l.at, timeZone)}</p>
                  )}
                  <p lang={l.lang === "und" ? undefined : l.lang} className={l.english ? tone.ink2 : tone.ink}>
                    {l.text}
                  </p>
                  {l.english && (
                    <p lang="en" className={`mt-0.5 ${tone.ink}`}>
                      <span className={`mr-1 text-[10px] font-semibold uppercase ${tone.dim}`}>EN</span>
                      {l.english}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )
        ) : groups.length === 0 ? (
          <p className={`text-xs ${tone.dim}`}>{PANEL_COPY.noPoints}</p>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <div key={g.section}>
                <div className="mb-1 flex items-center gap-2">
                  <h3 className={`min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide ${tone.dim}`}>{g.section}</h3>
                  {g.points.length > 1 && (
                    <button type="button" onClick={() => onAdd(g.points.map((p) => p.id))} className={small}>
                      {PANEL_COPY.addAll}
                    </button>
                  )}
                </div>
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
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
