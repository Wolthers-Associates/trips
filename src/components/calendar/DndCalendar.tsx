"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { addVisitAction, moveItemAction, setOvernightAction, type PlaceTarget } from "@/app/trips/[key]/actions";
import type { RankedPlace } from "@/lib/places/rank";
import { driveWarnings } from "@/lib/planner/chain";
import { blocksOfGroup } from "@/lib/planner/membership";
import { minutesAt } from "@/lib/planner/layout";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import { formatShortDate } from "@/lib/trips/format";
import { isPlaceKind, type PlanItem, type TripView } from "@/lib/trips/types";
import PlacesPanel from "./PlacesPanel";
import FindPlacePanel from "./FindPlacePanel";
import PhoneSheet from "./PhoneSheet";
import PlanBlock from "./PlanBlock";
import SideDrawer, { useDrawerFolded, type DrawerView } from "./SideDrawer";
import SupplierHover from "./SupplierHover";
import SupplierPanel from "./SupplierPanel";
import VisitHostPicker from "./VisitHostPicker";
import VisitPopover from "./VisitPopover";
import { useHourScale } from "./useHourScale";
import { useLongPress } from "./useLongPress";
import { usePlanMenus } from "./usePlanMenus";
import type { DayWeather } from "@/lib/weather/format";
import WeekGrid from "./WeekGrid";

// The open visit as the plan has it now, so the panel shows a saved address
// after router.refresh() instead of the snapshot taken at click time.
export function currentItem(items: PlanItem[], open: PlanItem): PlanItem {
  return items.find((i) => i.id === open.id) ?? open;
}

// Where a drop lands, in minutes since midnight, at the measured scale.
// Snapping to 15 minutes happens on the server.
export function dropMinutes(
  kind: "item" | "supplier",
  args: { startMin?: number; deltaY?: number; offsetTop?: number },
  pxPerHour: number,
): number {
  if (kind === "item") return (args.startMin ?? 0) + ((args.deltaY ?? 0) * 60) / pxPerHour;
  return minutesAt(args.offsetTop ?? 0, { pxPerHour });
}

type At = { x: number; y: number };

// Shift+F10 or the ContextMenu key.
const isMenuKey = (e: React.KeyboardEvent) => e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);

function OvernightSlot({ day, overnight, onChoose, onMenu }: { day: string; overnight: PlanItem | undefined; onChoose: () => void; onMenu: (at: At) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `night:${day}` });
  const lp = useLongPress(onMenu);
  return (
    <div
      ref={setNodeRef}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
      {...lp.handlers}
      className={`-m-1 rounded p-1 ${isOver ? "bg-cal-visit" : ""}`}
    >
      <button
        onClick={() => {
          if (!lp.consumeClick()) onChoose();
        }}
        onKeyDown={(e) => {
          if (!isMenuKey(e)) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          onMenu({ x: r.left, y: r.bottom });
        }}
        className="text-left text-[11px] hover:underline [@media(hover:none)]:min-h-11"
      >
        {overnight ? overnight.title.replace("Overnight · ", "Overnight: ") : <span className="text-accent">Choose hotel</span>}
      </button>
    </div>
  );
}

function DraggableBlock({ item, box, warning, onOpen, onMenu }: { item: PlanItem; box: React.CSSProperties; warning?: string; onOpen: () => void; onMenu: (at: At) => void }) {
  const movable = item.kind === "visit" || item.kind === "meal" || isPlaceKind(item.kind);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `item:${item.id}`, disabled: !movable });
  const lp = useLongPress(onMenu);
  const style: React.CSSProperties = {
    ...box,
    ...(transform ? { transform: `translate(${transform.x}px, ${transform.y}px)`, zIndex: 30 } : {}),
    cursor: movable ? "grab" : "default",
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      data-block
      tabIndex={0}
      onPointerDown={(e) => {
        listeners?.onPointerDown?.(e);
        lp.handlers.onPointerDown?.(e);
      }}
      onPointerMove={lp.handlers.onPointerMove}
      onPointerUp={lp.handlers.onPointerUp}
      onPointerCancel={lp.handlers.onPointerCancel}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onMenu({ x: e.clientX, y: e.clientY });
      }}
      onKeyDown={(e) => {
        if (!isMenuKey(e)) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        onMenu({ x: r.left, y: r.bottom });
      }}
      onClick={() => {
        if (lp.consumeClick()) return;
        if (movable) onOpen();
      }}
    >
      <PlanBlock item={item} warning={warning} className={isDragging ? "opacity-80 shadow-lg" : ""} />
    </div>
  );
}

function DroppableColumn({
  day,
  pxPerHour,
  onMenu,
  children,
}: {
  day: string;
  pxPerHour: number;
  onMenu: (day: string, startMin: number, at: At) => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  const el = useRef<HTMLDivElement | null>(null);
  // Where a point lands in the day, snapped to 15 minutes and kept on the day.
  const minuteAt = (clientY: number) => {
    const top = el.current?.getBoundingClientRect().top ?? 0;
    return Math.min(1425, Math.max(0, Math.round(minutesAt(clientY - top, { pxPerHour }) / 15) * 15));
  };
  const lp = useLongPress((at) => onMenu(day, minuteAt(at.y), at));
  const inBlock = (e: React.SyntheticEvent) => e.target instanceof Element && e.target.closest("[data-block], [data-supplier-info]") !== null;
  return (
    <div
      ref={(node) => {
        el.current = node;
        setNodeRef(node);
      }}
      tabIndex={0}
      aria-label={`${formatShortDate(day)}: add to this day`}
      onContextMenu={(e) => {
        if (inBlock(e)) return;
        e.preventDefault();
        onMenu(day, minuteAt(e.clientY), { x: e.clientX, y: e.clientY });
      }}
      onPointerDown={(e) => !inBlock(e) && lp.handlers.onPointerDown?.(e)}
      onPointerMove={lp.handlers.onPointerMove}
      onPointerUp={lp.handlers.onPointerUp}
      onPointerCancel={lp.handlers.onPointerCancel}
      onKeyDown={(e) => {
        if (inBlock(e) || !isMenuKey(e)) return;
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        onMenu(day, 540, { x: r.left + 24, y: r.top + 24 });
      }}
      className={isOver ? "bg-cal-drop" : ""}
    >
      {children}
    </div>
  );
}

// Staff editor: drag visits, meals, starts, stops and finishes to another time or day, drag suppliers
// in from the panel, click a visit to set its supplier status, click a start, stop or finish to edit it.
export default function DndCalendar({ trip, suggestions, side, weather, timeZone }: {
  trip: TripView;
  suggestions: SupplierSuggestion[];
  side?: React.ReactNode;
  weather?: Record<string, DayWeather>;
  /** The trip's clock, from the server (tz-lookup stays out of the browser). */
  timeZone?: string;
}) {
  const router = useRouter();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [open, setOpen] = useState<PlanItem | null>(null);
  const warnings = new Map(trip.groups.flatMap((g) => [...driveWarnings(blocksOfGroup(trip.items, g.id))]));
  const [view, setView] = useState<DrawerView>({ kind: "suppliers" });
  const [folded, setFolded] = useDrawerFolded();
  const drawerRef = useRef<HTMLElement>(null);
  // Opens a view in the drawer, unfolding it. From 640px to 1024px the drawer sits under
  // the full-height grid, so it's brought into view or the menu seems to do nothing.
  // On a phone the view opens in a drawer over the bottom half of the calendar (PhoneSheet) instead.
  function show(next: DrawerView) {
    setView(next);
    setFolded(false);
    if (typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 1024px)").matches) return;
    if (window.matchMedia("(max-width: 639px)").matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    drawerRef.current?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  }
  const toSuppliers = () => setView({ kind: "suppliers" });
  // The night's town, worked out the way setOvernightAction does it.
  const placeTown =
    view.kind === "find" && view.purpose.kind === "hotel"
      ? (blocksOfGroup(trip.items, view.purpose.groupId).filter((i) => i.day === view.purpose.day && i.place?.town).pop()?.place?.town ?? null)
      : null;
  // Stable between renders, so PlacesPanel only searches again when the view changes.
  const placeTarget = useMemo<PlaceTarget | null>(() => {
    if (view.kind === "lunch") return view;
    if (view.kind === "find" && view.purpose.kind === "hotel") return { kind: "hotel", day: view.purpose.day, groupId: view.purpose.groupId };
    return null;
  }, [view]);
  const adults = trip.travellers.length + trip.staff.length;
  const mainGroup = trip.groups[0]?.id ?? "";
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const menus = usePlanMenus({ trip, show, openVisit: setOpen, onError: setError, start });
  const [bodyRef, pxPerHour] = useHourScale();
  // A supplier or hotel dragged out of the side panel, which clips what leaves it
  // from 1024px wide (it scrolls on its own): a copy follows the pointer instead.
  const [panelDrag, setPanelDrag] = useState<string | null>(null);
  // Who hosts each company's visit on this trip, for the supplier hover card.
  const hosts: Record<string, { name: string; role: string | null }> = {};
  for (const i of trip.items) if (i.kind === "visit" && i.companyId && i.hostName) hosts[i.companyId] = { name: i.hostName, role: i.hostRole };

  function onDragStart({ active }: DragStartEvent) {
    const id = String(active.id);
    if (id.startsWith("supplier:")) setPanelDrag(String(active.data.current?.name ?? ""));
    else if (id.startsWith("hotel:")) setPanelDrag((active.data.current?.place as RankedPlace | undefined)?.name ?? "");
  }

  function onDragEnd({ active, over, delta }: DragEndEvent) {
    setPanelDrag(null);
    if (!over || typeof over.id !== "string") return;
    if (over.id.startsWith("night:") && String(active.id).startsWith("hotel:")) {
      const place = active.data.current?.place as RankedPlace | undefined;
      if (!place) return;
      start(async () => {
        const result = await setOvernightAction(trip.key, mainGroup, over.id.toString().slice(6), place);
        if (!result.ok) setError(result.error);
        router.refresh();
      });
      return;
    }
    if (!over.id.startsWith("day:")) return;
    const day = over.id.slice(4);
    const id = String(active.id);
    start(async () => {
      setError(null);
      if (id.startsWith("item:")) {
        const item = trip.items.find((i) => i.id === id.slice(5));
        if (!item || item.startMin == null) return;
        const result = await moveItemAction(item.id, day, dropMinutes("item", { startMin: item.startMin, deltaY: delta.y }, pxPerHour));
        if (!result.ok) setError(result.error);
      } else if (id.startsWith("supplier:")) {
        const top = (active.rect.current.translated?.top ?? over.rect.top) - over.rect.top;
        const result = await addVisitAction(trip.key, id.slice(9), { day, startMin: dropMinutes("supplier", { offsetTop: top }, pxPerHour) });
        if (!result.ok) setError(result.error);
      }
      router.refresh();
    });
  }

  return (
    <DndContext id="trip-calendar" sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setPanelDrag(null)}>
      {/* On a phone the grid runs edge to edge; the error line and the drawer keep their margin. */}
      <div className="flex flex-col gap-3 py-3 sm:p-3 lg:min-h-0 lg:flex-1 lg:flex-row lg:pb-0">
        <div aria-busy={pending} className={`flex min-w-0 flex-1 select-none flex-col [-webkit-touch-callout:none] lg:min-h-0 ${pending ? "opacity-70" : ""}`}>
          {error && <p className="mx-3 mb-2 rounded-md bg-cal-error px-3 py-2 text-xs text-cal-error-ink sm:mx-0">{error}</p>}
          <WeekGrid
            trip={trip}
            weather={weather}
            pxPerHour={pxPerHour}
            bodyRef={bodyRef}
            raised={(i) => warnings.has(i.id)}
            renderBlock={(item, box) => {
              const block = (
                <DraggableBlock
                  item={item}
                  box={box}
                  warning={warnings.get(item.id)}
                  onMenu={(at) => menus.openBlock(item, at)}
                  onOpen={() =>
                    item.kind === "meal" ? show({ kind: "lunch", day: item.day, itemId: item.id }) : isPlaceKind(item.kind) ? menus.edit(item) : setOpen(item)
                  }
                />
              );
              return item.kind === "visit" && item.companyId ? (
                <SupplierHover
                  companyId={item.companyId}
                  tripKey={trip.key}
                  host={item.hostName ? { name: item.hostName, role: item.hostRole } : null}
                  pinned={open?.id === item.id}
                  hostSlot={<VisitHostPicker key={item.id} item={item} />}
                >
                  {block}
                </SupplierHover>
              ) : (
                block
              );
            }}
            renderColumn={(day, column) => (
              <DroppableColumn day={day} pxPerHour={pxPerHour} onMenu={menus.openSlot}>
                {column}
              </DroppableColumn>
            )}
            renderOvernight={(day, overnight) => (
              <OvernightSlot
                day={day}
                overnight={overnight}
                onChoose={() => show({ kind: "find", purpose: { kind: "hotel", day, groupId: mainGroup } })}
                onMenu={(at) => menus.openNight(day, overnight, at)}
              />
            )}
          />
        </div>
        <SideDrawer ref={drawerRef} folded={folded} onFold={setFolded} back={view.kind === "suppliers" ? null : toSuppliers}>
          {view.kind === "lunch" && placeTarget && (
            <PhoneSheet onClose={toSuppliers}>
              <PlacesPanel tripKey={trip.key} target={placeTarget} town={null} adults={adults} onClose={toSuppliers} />
            </PhoneSheet>
          )}
          {view.kind === "find" && (
            <PhoneSheet onClose={toSuppliers}>
              <FindPlacePanel
                key={JSON.stringify(view.purpose)}
                tripKey={trip.key}
                purpose={view.purpose}
                adults={adults}
                onDone={(added) =>
                  added && added.kind !== "finish"
                    ? show({ kind: "find", purpose: { kind: "next", afterItemId: added.id, afterTitle: added.title, day: view.purpose.day } })
                    : toSuppliers()
                }
              >
                {placeTarget?.kind === "hotel" && <PlacesPanel tripKey={trip.key} target={placeTarget} town={placeTown} adults={adults} onClose={toSuppliers} />}
              </FindPlacePanel>
            </PhoneSheet>
          )}
          <div hidden={view.kind !== "suppliers"} className={view.kind === "suppliers" ? "flex flex-col gap-3 lg:min-h-0 lg:flex-1" : "hidden"}>
            <SupplierPanel
              tripKey={trip.key}
              suggestions={suggestions}
              hosts={hosts}
              planned={trip.items.flatMap((i) => (i.kind === "visit" && i.companyId ? [{ companyId: i.companyId, name: i.title }] : []))}
            />
            {side}
          </div>
        </SideDrawer>
      </div>
      {/* Keyed by visit: opening another visit starts its popover afresh, with that visit's status and host. */}
      {open && <VisitPopover key={open.id} item={currentItem(trip.items, open)} tripKey={trip.key} timeZone={timeZone} onClose={() => setOpen(null)} />}
      {menus.overlays}
      {panelDrag !== null && (
        <DragOverlay dropAnimation={null}>
          <div className="flex h-full items-center rounded-md border border-accent bg-cal-card px-2 text-xs font-semibold shadow-lg">
            <span className="truncate">{panelDrag}</span>
          </div>
        </DragOverlay>
      )}
    </DndContext>
  );
}
