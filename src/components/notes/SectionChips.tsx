"use client";

import type { ReactNode } from "react";
import type { Section } from "@/lib/notes/sections";
import MoveMenu from "./MoveMenu";
import { UNTITLED } from "./SectionList";
import { TAP, TONES, type NotesSurface } from "./tone";

// The sections as a row of chips under the top bar (below 900 px): it scrolls sideways, and the "+" stays at the end
// of it, outside the scrolling, so it is always in reach. A chip jumps to its section; its small menu moves it (no
// drag here: a finger on this row is scrolling it).
export default function SectionChips({
  sections,
  current,
  surface,
  editable,
  onGo,
  onMove,
  add,
}: {
  sections: Section[];
  current: number | null;
  surface: NotesSurface;
  editable: boolean;
  onGo(index: number): void;
  onMove(from: number, to: number): void;
  add: ReactNode;
}) {
  const tone = TONES[surface];
  return (
    <nav aria-label="Sections" className="flex items-center gap-2 py-1">
      <ul className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none]">
        {sections.map((s, i) => {
          const on = current === i;
          const title = s.title || UNTITLED;
          return (
            <li key={`${i}:${s.title}`} className={`flex flex-none items-center rounded-full ${on ? tone.chip : tone.secondary}`}>
              <button
                type="button"
                aria-current={on ? "true" : undefined}
                onClick={() => onGo(i)}
                className={`max-w-48 truncate rounded-full py-1.5 pl-3 text-sm ${editable ? "pr-1" : "pr-3"} ${on ? "font-semibold" : ""} ${s.title ? "" : tone.dim} ${TAP}`}
              >
                {title}
              </button>
              {editable && (
                <MoveMenu
                  surface={surface}
                  label={`Options for ${title}`}
                  canUp={i > 0}
                  canDown={i < sections.length - 1}
                  onMove={(step) => onMove(i, i + step)}
                  fixed
                  className={`grid h-8 min-w-7 place-items-center rounded-full pr-1 ${tone.ink2} ${TAP} [@media(hover:none)]:min-w-11`}
                />
              )}
            </li>
          );
        })}
      </ul>
      {add && <div className="flex-none">{add}</div>}
    </nav>
  );
}
