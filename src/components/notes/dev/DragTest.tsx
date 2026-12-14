"use client";

// Throwaway: does a long press on a handle lift a block on a touch screen, without the page scrolling or text selecting?
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { useRef, useState } from "react";
import { TAP, TONES } from "../tone";

interface Block {
  id: string;
  kind: "text" | "photo" | "editable";
  text: string;
}

const START: Block[] = [
  { id: "a", kind: "text", text: "Arrived at nine; the owner showed us the drying beds." },
  { id: "b", kind: "photo", text: "Photo: drying beds" },
  { id: "c", kind: "editable", text: "This line is editable: long-press its handle, and try selecting this text too." },
  { id: "d", kind: "text", text: "Harvest about 70% done; October rain slowed the upper plots." },
  { id: "e", kind: "photo", text: "Photo: the cupping table" },
  { id: "f", kind: "text", text: "Flowering looks even for 2027, no frost damage so far." },
];

function Row({ block, line, onPress }: { block: Block; line: "above" | "below" | null; onPress: () => void }) {
  const tone = TONES.calendar;
  const { setNodeRef: dropRef } = useDroppable({ id: block.id });
  const { setNodeRef: dragRef, listeners, attributes, isDragging } = useDraggable({ id: block.id });
  return (
    <div ref={dropRef} className="relative">
      {line === "above" && <div className="absolute inset-x-0 -top-1 h-0.5 bg-brand" aria-hidden="true" />}
      <div ref={dragRef} className={`flex items-stretch gap-2 ${isDragging ? "opacity-40" : ""}`}>
        {/* The handle alone carries the listeners, so the text beside it still scrolls and selects. */}
        <button
          type="button"
          aria-label="Drag this block"
          {...listeners}
          {...attributes}
          onPointerDown={onPress}
          // Left alone until a drag is up, so a press that hasn't lifted still scrolls the page (that is what is tested).
          style={isDragging ? { touchAction: "none" } : undefined}
          className={`${TAP} min-w-11 shrink-0 select-none rounded-lg ${tone.chip}`}
        >
          ⋮⋮
        </button>
        {block.kind === "photo" ? (
          <div className={`flex min-h-24 flex-1 items-center justify-center rounded-lg text-sm ${tone.panel} ${tone.dim}`}>{block.text}</div>
        ) : (
          <p contentEditable={block.kind === "editable"} suppressContentEditableWarning className={`flex-1 py-2 text-base ${tone.ink}`}>
            {block.text}
          </p>
        )}
      </div>
      {line === "below" && <div className="absolute inset-x-0 -bottom-1 h-0.5 bg-brand" aria-hidden="true" />}
    </div>
  );
}

export default function DragTest() {
  const tone = TONES.calendar;
  const [blocks, setBlocks] = useState(START);
  const [over, setOver] = useState<{ id: string; from: string } | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const pressedAt = useRef(0);
  const say = (line: string) => setLog((l) => [...l, `${new Date().toLocaleTimeString([], { hour12: false })}  ${line}`]);

  const onStart = (e: DragStartEvent) => {
    const type = (e.activatorEvent as Event).type;
    const input = type.startsWith("touch") ? "touch" : type.startsWith("mouse") ? "mouse" : type;
    say(`block ${e.active.id} lifted by ${input}, ${Math.round(performance.now() - pressedAt.current)} ms after the press`);
  };

  const sensors = useSensors(
    // Mouse and touch each have their own sensor: a shared pointer sensor would lift a touch drag after 4 px and hide the long press.
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const onOver = (e: DragOverEvent) => setOver(e.over ? { id: String(e.over.id), from: String(e.active.id) } : null);

  const onEnd = (e: DragEndEvent) => {
    setOver(null);
    if (!e.over || e.over.id === e.active.id) return say(`drag ended: block ${e.active.id} dropped where it was`);
    const from = blocks.findIndex((b) => b.id === e.active.id);
    const to = blocks.findIndex((b) => b.id === e.over!.id);
    const next = [...blocks];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setBlocks(next);
    say(`drag ended: block ${moved.id} moved to place ${to + 1}`);
  };

  const lineFor = (id: string): "above" | "below" | null => {
    if (!over || over.id !== id || over.from === id) return null;
    // Landing on a block puts the dragged one in that block's place: before it coming from below, after it from above.
    return blocks.findIndex((b) => b.id === over.from) > blocks.findIndex((b) => b.id === id) ? "above" : "below";
  };

  return (
    <section aria-labelledby="drag-h">
      <h2 id="drag-h" className="mb-2 font-medium">
        Test 3: dragging blocks
      </h2>
      <p className={`mb-2 text-sm ${tone.ink2}`}>Mouse: drag the handle. Touch: press and hold the handle for a moment, then drag.</p>
      <DndContext sensors={sensors} onDragStart={onStart} onDragOver={onOver} onDragEnd={onEnd} onDragCancel={() => { setOver(null); say("drag cancelled"); }}>
        <div className="max-h-[60dvh] space-y-3 overflow-y-auto rounded-lg border p-3">
          {blocks.map((b) => (
            <Row key={b.id} block={b} line={lineFor(b.id)} onPress={() => (pressedAt.current = performance.now())} />
          ))}
        </div>
      </DndContext>
      <ol className={`mt-2 space-y-1 font-mono text-xs ${tone.ink2}`} aria-label="Log">
        {log.length === 0 && <li className={tone.faint}>Nothing dragged yet.</li>}
        {log.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ol>
    </section>
  );
}
