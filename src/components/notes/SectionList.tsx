"use client";

import { DndContext, MouseSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from "@dnd-kit/core";
import { useState, type ReactNode } from "react";
import type { Section } from "@/lib/notes/sections";
import MoveMenu from "./MoveMenu";
import { TAP, TONES, type NotesSurface } from "./tone";

export const UNTITLED = "Untitled section";

interface Props {
  sections: Section[];
  /** The section holding the cursor, or null. */
  current: number | null;
  surface: NotesSurface;
  /** Writing: sections can be moved. Reading: they only jump. */
  editable: boolean;
  onGo(index: number): void;
  onMove(from: number, to: number): void;
  /** The Add section control, under the list. */
  add: ReactNode;
}

function Row({ index, last, section, current, surface, editable, line, onGo, onMove }: Pick<Props, "surface" | "editable" | "onGo" | "onMove"> & { index: number; last: boolean; section: Section; current: boolean; line: "above" | "below" | null }) {
  const tone = TONES[surface];
  const title = section.title || UNTITLED;
  const { setNodeRef: dropRef } = useDroppable({ id: index, disabled: !editable });
  const { setNodeRef: dragRef, listeners, attributes, isDragging } = useDraggable({ id: index, disabled: !editable });
  return (
    <li ref={dropRef} className="relative">
      {line === "above" && <div className={`absolute inset-x-0 -top-px h-0.5 rounded ${tone.dropLine}`} aria-hidden="true" />}
      <div ref={dragRef} className={`flex items-center gap-0.5 rounded-md ${current ? tone.chip : ""} ${isDragging ? "opacity-40" : ""}`}>
        {editable && (
          // A mouse drags by this; nothing here takes a finger's touch, so the page still scrolls over it (and on touch it is hidden: it does nothing there).
          <button type="button" aria-label={`Drag ${title}`} {...listeners} {...attributes} className={`grid h-8 w-6 flex-none cursor-grab place-items-center [@media(hover:none)]:hidden rounded-md ${tone.dim}`}>
            <span aria-hidden="true">⋮⋮</span>
          </button>
        )}
        <button
          type="button"
          aria-current={current ? "true" : undefined}
          onClick={() => onGo(index)}
          onKeyDown={(e) => {
            // Alt with an arrow moves the section it is on, for whoever has no mouse and no menu to reach.
            if (!editable || !e.altKey) return;
            if (e.key === "ArrowUp" && index > 0) onMove(index, index - 1);
            else if (e.key === "ArrowDown" && !last) onMove(index, index + 1);
            else return;
            e.preventDefault();
          }}
          className={`min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-sm ${current ? "font-semibold" : ""} ${section.title ? tone.ink : tone.dim} ${TAP}`}
        >
          {title}
        </button>
        {editable && (
          <MoveMenu surface={surface} label="Section options" canUp={index > 0} canDown={!last} onMove={(step) => onMove(index, index + step)} />
        )}
      </div>
      {line === "below" && <div className={`absolute inset-x-0 -bottom-px h-0.5 rounded ${tone.dropLine}`} aria-hidden="true" />}
    </li>
  );
}

// The sections of a note as a list beside the page (900 px and wider): a button per section that jumps to it, the one
// holding the cursor marked, and under them Add section. A mouse drags a section by its handle; the small menu and
// Alt with the arrow keys move it for anyone else. No touch drag: a finger is scrolling the page there.
export default function SectionList({ sections, current, surface, editable, onGo, onMove, add }: Props) {
  const tone = TONES[surface];
  // A drag starts after a few pixels, so a plain click on the handle is still a click. Mouse only (PointerSensor takes touch too).
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }));
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);

  function end(e: DragEndEvent) {
    const from = Number(e.active.id);
    const to = e.over ? Number(e.over.id) : from;
    setDrag(null);
    if (to !== from) onMove(from, to);
  }

  return (
    <nav aria-label="Sections" className="sticky top-0">
      <h3 className={`px-2 pb-1 text-xs font-semibold uppercase tracking-wide ${tone.dim}`}>Sections</h3>
      <DndContext
        sensors={sensors}
        onDragStart={(e: DragStartEvent) => setDrag({ from: Number(e.active.id), over: null })}
        onDragOver={(e: DragOverEvent) => setDrag((d) => (d ? { ...d, over: e.over ? Number(e.over.id) : null } : d))}
        onDragEnd={end}
        onDragCancel={() => setDrag(null)}
      >
        <ul className="space-y-0.5">
          {sections.map((s, i) => (
            <Row
              key={`${i}:${s.title}`}
              index={i}
              last={i === sections.length - 1}
              section={s}
              current={current === i}
              surface={surface}
              editable={editable}
              line={drag && drag.over === i && drag.from !== i ? (i < drag.from ? "above" : "below") : null}
              onGo={onGo}
              onMove={onMove}
            />
          ))}
        </ul>
      </DndContext>
      {add && <div className="mt-2 px-1">{add}</div>}
    </nav>
  );
}
