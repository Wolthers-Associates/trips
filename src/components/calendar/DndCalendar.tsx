"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { addVisitAction, moveItemAction } from "@/app/trips/[key]/actions";
import { GRID, minutesAt } from "@/lib/planner/layout";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import type { PlanItem, TripView } from "@/lib/trips/types";
import PlanBlock from "./PlanBlock";
import SupplierPanel from "./SupplierPanel";
import VisitPopover from "./VisitPopover";
import WeekGrid from "./WeekGrid";

const PX_PER_MIN = GRID.pxPerHour / 60;

function DraggableBlock({ item, box, onOpen }: { item: PlanItem; box: React.CSSProperties; onOpen: () => void }) {
  const movable = item.kind === "visit" || item.kind === "meal";
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `item:${item.id}`, disabled: !movable });
  const style: React.CSSProperties = {
    ...box,
    ...(transform ? { transform: `translate(${transform.x}px, ${transform.y}px)`, zIndex: 30 } : {}),
    cursor: movable ? "grab" : "default",
  };
  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes} onClick={item.kind === "visit" ? onOpen : undefined}>
      <PlanBlock item={item} className={isDragging ? "opacity-80 shadow-lg" : ""} />
    </div>
  );
}

function DroppableColumn({ day, children }: { day: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  return (
    <div ref={setNodeRef} className={isOver ? "bg-[#f2f7f4]" : ""}>
      {children}
    </div>
  );
}

// Staff editor: drag visits and meals to another time or day, drag suppliers
// in from the panel, click a visit to set its supplier status.
export default function DndCalendar({ trip, suggestions, side }: { trip: TripView; suggestions: SupplierSuggestion[]; side?: React.ReactNode }) {
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [open, setOpen] = useState<PlanItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function onDragEnd({ active, over, delta }: DragEndEvent) {
    if (!over || typeof over.id !== "string" || !over.id.startsWith("day:")) return;
    const day = over.id.slice(4);
    const id = String(active.id);
    start(async () => {
      setError(null);
      if (id.startsWith("item:")) {
        const item = trip.items.find((i) => i.id === id.slice(5));
        if (!item || item.startMin == null) return;
        await moveItemAction(item.id, day, item.startMin + delta.y / PX_PER_MIN);
      } else if (id.startsWith("supplier:")) {
        const top = (active.rect.current.translated?.top ?? over.rect.top) - over.rect.top;
        const result = await addVisitAction(trip.key, id.slice(9), day, minutesAt(top));
        if (!result.ok) setError(result.error ?? "Could not add the visit.");
      }
      router.refresh();
    });
  }

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <div className="flex flex-col gap-3 p-3 lg:flex-row">
        <div className={`min-w-0 flex-1 ${pending ? "opacity-70" : ""}`}>
          {error && <p className="mb-2 rounded-md bg-[#f4e4e2] px-3 py-2 text-xs text-[#7a2f29]">{error}</p>}
          <WeekGrid
            trip={trip}
            renderBlock={(item, box) => <DraggableBlock item={item} box={box} onOpen={() => setOpen(item)} />}
            renderColumn={(day, column) => <DroppableColumn day={day}>{column}</DroppableColumn>}
          />
        </div>
        <aside className="flex w-full flex-col gap-3 lg:w-64">
          <SupplierPanel tripKey={trip.key} suggestions={suggestions} />
          {side}
        </aside>
      </div>
      {open && <VisitPopover item={open} onClose={() => setOpen(null)} />}
    </DndContext>
  );
}
