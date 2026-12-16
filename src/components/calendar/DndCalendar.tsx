"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from "@dnd-kit/core";
import type { PlaceTarget } from "@/app/trips/[key]/actions";
import { newItemId, savePlan, settle } from "@/lib/plan-edits/outbox";
import { withEdits } from "@/lib/plan-edits/overlay";
import { useOutbox } from "@/components/shell/PlanSync";
import type { RankedPlace } from "@/lib/places/rank";
import { driveWarnings, nightTown } from "@/lib/planner/chain";
import { blocksOfGroup } from "@/lib/planner/membership";
import { farmChoices } from "@/lib/trips/farm-night";
import { GRID, gridHours, minutesAt } from "@/lib/planner/layout";
import type { SupplierSuggestion } from "@/lib/suppliers/suggest";
import { formatClock, formatShortDate, tripDays } from "@/lib/trips/format";
import { nightOnBoard, onBoardText } from "@/lib/trips/segments";
import { isLegKind, isPlaceKind, type PlanItem, type TripView } from "@/lib/trips/types";
import EventPanel from "./EventPanel";
import PlacesPanel from "./PlacesPanel";
import FindPlacePanel from "./FindPlacePanel";
import LegPanel from "./LegPanel";
import PhoneSheet, { PointerSheet } from "./PhoneSheet";
import PlanBlock from "./PlanBlock";
import SideDrawer, { useDrawerFolded, type DrawerView } from "./SideDrawer";
import SupplierHover from "./SupplierHover";
import SupplierPanel from "./SupplierPanel";
import SupplierSheet from "./SupplierSheet";
import TripDayButtons from "./TripDayButtons";
import VisitPopover from "./VisitPopover";
import { useHourScale } from "./useHourScale";
import { useLongPress } from "./useLongPress";
import { useIsPhone } from "./usePhone";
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
  fromHour: number = GRID.fromHour,
): number {
  if (kind === "item") return (args.startMin ?? 0) + ((args.deltaY ?? 0) * 60) / pxPerHour;
  return minutesAt(args.offsetTop ?? 0, { pxPerHour, fromHour });
}

/** Where a dragged block lands, snapped to 15 minutes as the server does. */
export function landingMin(startMin: number, deltaY: number, pxPerHour: number): number {
  return Math.min(1425, Math.max(0, Math.round(dropMinutes("item", { startMin, deltaY }, pxPerHour) / 15) * 15));
}

// The time a dragged block will land on, shown on it while it's carried: snapped to 15 minutes, as the server does.
export function dragPreview(item: { startMin: number | null; endMin: number | null }, deltaY: number, pxPerHour: number): string | null {
  if (item.startMin == null) return null;
  const start = landingMin(item.startMin, deltaY, pxPerHour);
  if (item.endMin == null) return formatClock(start);
  return `${formatClock(start)}–${formatClock(Math.min(1439, start + item.endMin - item.startMin))}`;
}

/**
 * A carried block's layer: over the phone's supplier sheet (z-35, which slides away meanwhile) and the pinned
 * rows, under the z-40 sheets.
 */
export const LIFTED_Z = 36;

/** On a touch screen, how long a finger rests on a block before it lifts to be dragged; moving sooner scrolls. */
export const HOLD_MS = 300;
// The page scrolls on its own only when a dragged block nears the top or bottom tenth of the screen: on a phone
// dnd-kit's default fifth is a big band, and a block carried down a little set the page running.
const AUTO_SCROLL = { threshold: { x: 0.2, y: 0.1 } };
// On a phone a day can be the whole screen wide: only its very edge carries a block to the next day.
const PHONE_AUTO_SCROLL = { threshold: { x: 0.08, y: 0.1 } };
// A lifted block let go within this many pixels of where it was picked up wasn't moved: it opens the menu.
const STILL_PX = 6;

type At = { x: number; y: number };

// Where a touch began, from the event that started a drag.
function touchPoint(e: Event | null): At | null {
  const t = e && "touches" in e ? (e as TouchEvent).touches[0] ?? (e as TouchEvent).changedTouches?.[0] : undefined;
  return t ? { x: t.clientX, y: t.clientY } : null;
}

// Shift+F10 or the ContextMenu key.
const isMenuKey = (e: React.KeyboardEvent) => e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey);

function OvernightSlot({ day, overnight, onBoard, onChoose, onMenu }: { day: string; overnight: PlanItem | undefined; onBoard?: PlanItem; onChoose: () => void; onMenu: (at: At) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `night:${day}` });
  const lp = useLongPress(onMenu);
  // A night in the air or on a train has no hotel to choose.
  if (onBoard) return <div>{onBoardText(onBoard)}</div>;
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

// A block on the grid. With a mouse: drag it, click to open it, right-click for its menu. On a touch screen a
// movable block is held still for HOLD_MS to lift it, then dragged to another time or day (a quick swipe
// still scrolls the page); held and let go without moving, it opens its menu (DndCalendar's onDragEnd). A
// drive can't move, so a long press opens its menu.
function DraggableBlock({ item, box, warning, pxPerHour, onOpen, onMenu }: { item: PlanItem; box: React.CSSProperties; warning?: string; pxPerHour: number; onOpen: () => void; onMenu: (at: At) => void }) {
  // Pieces of multi-day rows never move; flights and trains open their edit sheet instead.
  const movable = !item.endDay && (item.kind === "visit" || item.kind === "meal" || item.kind === "event" || isPlaceKind(item.kind));
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `item:${item.id}`, disabled: !movable });
  const lp = useLongPress(onMenu);
  const press = movable ? {} : lp.handlers;
  // A finger is on the block: Android's own long-press menu event is ignored, the drag handles it.
  const touching = useRef(false);
  const style: React.CSSProperties = {
    ...box,
    ...(transform ? { transform: `translate(${transform.x}px, ${transform.y}px)`, zIndex: LIFTED_Z } : {}),
    cursor: movable ? "grab" : "default",
  };
  const landing = isDragging && transform ? dragPreview(item, transform.y, pxPerHour) : null;
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      data-block
      tabIndex={0}
      onTouchStart={(e) => {
        touching.current = true;
        listeners?.onTouchStart?.(e);
      }}
      onTouchEnd={() => (touching.current = false)}
      onTouchCancel={() => (touching.current = false)}
      {...press}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (movable && touching.current) return;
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
        if (movable || isLegKind(item.kind) || item.kind === "event") onOpen();
      }}
    >
      <PlanBlock item={item} warning={warning} pxPerHour={pxPerHour} className={isDragging ? "opacity-90 shadow-lg ring-2 ring-accent" : ""} />
      {landing && (
        <span data-drag-time className="pointer-events-none absolute -top-6 left-0 whitespace-nowrap rounded-md bg-brand px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white shadow">
          {landing}
        </span>
      )}
    </div>
  );
}

function DroppableColumn({
  day,
  pxPerHour,
  fromHour,
  onMenu,
  children,
}: {
  day: string;
  pxPerHour: number;
  fromHour: number;
  onMenu: (day: string, startMin: number, at: At) => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  const el = useRef<HTMLDivElement | null>(null);
  // Where a point lands in the day, snapped to 15 minutes and kept on the day.
  const minuteAt = (clientY: number) => {
    const top = el.current?.getBoundingClientRect().top ?? 0;
    return Math.min(1425, Math.max(0, Math.round(minutesAt(clientY - top, { pxPerHour, fromHour }) / 15) * 15));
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
export default function DndCalendar({ trip: saved, suggestions, side, weather, timeZone }: {
  trip: TripView;
  suggestions: SupplierSuggestion[];
  side?: React.ReactNode;
  weather?: Record<string, DayWeather>;
  /** The trip's clock, from the server (tz-lookup stays out of the browser). */
  timeZone?: string;
}) {
  const router = useRouter();
  // A mouse drags after 6px. A finger has to rest on a block first (HOLD_MS), so a swipe over one still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: HOLD_MS, tolerance: 8 } }),
  );
  const [open, setOpen] = useState<PlanItem | null>(null);
  // The plan as this device has it: the server's, with the edits still on their way there already in it
  // (lib/plan-edits). When the server's comes back, the edits it holds stop being drawn over it.
  const outbox = useOutbox();
  const trip = useMemo(() => withEdits(saved, outbox.edits), [saved, outbox.edits]);
  const items = trip.items;
  useEffect(() => settle(saved.key), [saved]);
  // Edits that waited for a signal have reached the server: fetch the plan they made, with its drives.
  const seen = useRef(outbox.arrived);
  useEffect(() => {
    if (seen.current === outbox.arrived) return;
    seen.current = outbox.arrived;
    router.refresh();
  }, [outbox.arrived, router]);
  const warnings = new Map(trip.groups.flatMap((g) => [...driveWarnings(blocksOfGroup(items, g.id))]));
  const [view, setView] = useState<DrawerView>({ kind: "suppliers" });
  // The Add a leg and Add an event sheets float over the calendar, like a block's edit panel: the drawer under
  // them keeps the suppliers.
  const sheet = view.kind === "leg" || view.kind === "event" ? view : null;
  // A restaurant or a night's hotel opens at the mouse (PointerSheet), the drawer keeping the suppliers too.
  const floating = view.kind === "meal" || (view.kind === "find" && view.purpose.kind === "hotel");
  const drawer = sheet || floating ? "suppliers" : view.kind;
  const [folded, setFolded] = useDrawerFolded();
  const drawerRef = useRef<HTMLElement>(null);
  // Opens a view in the drawer, unfolding it. From 640px to 1024px the drawer sits under
  // the full-height grid, so it's brought into view or the menu seems to do nothing.
  // On a phone the view opens in a drawer over the bottom half of the calendar (PhoneSheet) instead.
  function show(next: DrawerView) {
    setView(next);
    if (next.kind === "leg" || next.kind === "event" || next.kind === "meal" || (next.kind === "find" && next.purpose.kind === "hotel")) return;
    setFolded(false);
    if (typeof window.matchMedia !== "function" || window.matchMedia("(min-width: 1024px)").matches) return;
    if (window.matchMedia("(max-width: 639px)").matches) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    drawerRef.current?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
  }
  const toSuppliers = () => setView({ kind: "suppliers" });
  // How many suppliers are ticked for Plan route: on a phone, counted on the supplier sheet's line.
  const [ticked, setTicked] = useState(0);
  // The night's town, worked out the way setOvernightAction does it.
  const placeTown =
    view.kind === "find" && view.purpose.kind === "hotel"
      ? nightTown(blocksOfGroup(trip.items, view.purpose.groupId), view.purpose.day)
      : null;
  // The farms the night could be at: that day's and the next day's suppliers.
  const farms =
    view.kind === "find" && view.purpose.kind === "hotel" ? farmChoices(blocksOfGroup(trip.items, view.purpose.groupId), view.purpose.day) : [];
  // Stable between renders, so PlacesPanel only searches again when the view changes.
  const placeTarget = useMemo<PlaceTarget | null>(() => {
    if (view.kind === "meal") return { kind: "meal", day: view.day, itemId: view.itemId, startMin: view.startMin };
    if (view.kind === "find" && view.purpose.kind === "hotel") return { kind: "hotel", day: view.purpose.day, groupId: view.purpose.groupId };
    return null;
  }, [view]);
  const adults = trip.travellers.length + trip.staff.length;
  const mainGroup = trip.groups[0]?.id ?? "";
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const menus = usePlanMenus({ trip, show, openVisit: setOpen, onError: setError, start });
  // A start, stop or finish just added: its edit panel opens once the refreshed plan has it, so it can be
  // renamed or retimed straight away.
  const [justAdded, setJustAdded] = useState<string | null>(null);
  useEffect(() => {
    const item = justAdded ? trip.items.find((i) => i.id === justAdded) : undefined;
    if (!item) return;
    setJustAdded(null);
    menus.edit(item);
  }, [justAdded, trip.items, menus]);
  const hours = gridHours(items);
  const [bodyRef, pxPerHour] = useHourScale(hours);
  // A supplier or hotel dragged out of the side panel, which clips what leaves it
  // from 1024px wide (it scrolls on its own): a copy follows the pointer instead.
  const [panelDrag, setPanelDrag] = useState<string | null>(null);
  // A block on the grid is being moved (not just held for its menu): on a phone the supplier sheet slides
  // away meanwhile, so the bottom of the screen, where the page scrolls on its own, is calendar.
  const [carrying, setCarrying] = useState(false);
  function onDragMove({ active, delta }: DragMoveEvent) {
    if (!carrying && String(active.id).startsWith("item:") && Math.hypot(delta.x, delta.y) >= STILL_PX) setCarrying(true);
  }
  function dragDone() {
    setPanelDrag(null);
    setCarrying(false);
  }
  // Who hosts each company's visit on this trip, for the supplier hover card.
  // Both kept from render to render (memo): SupplierPanel is memoised, and the phone's supplier sheet asks
  // for it again on every move of a finger on its handle.
  const hosts = useMemo(() => {
    const byCompany: Record<string, { name: string; role: string | null }> = {};
    for (const i of trip.items) if (i.kind === "visit" && i.companyId && i.hostName) byCompany[i.companyId] = { name: i.hostName, role: i.hostRole };
    return byCompany;
  }, [trip.items]);
  // Companies already visited in the plan, ticked in the list.
  const planned = useMemo(
    () => trip.items.flatMap((i) => (i.kind === "visit" && i.companyId ? [{ companyId: i.companyId, name: i.title }] : [])),
    [trip.items],
  );

  // The plan has a block to add a ticked supplier after (a drop-off ends the trip, it doesn't count).
  const chaining = trip.items.some((i) => i.kind !== "drive" && i.kind !== "overnight" && i.kind !== "finish" && i.place && i.startMin != null);

  function onDragStart({ active, activatorEvent }: DragStartEvent) {
    const id = String(active.id);
    // A short buzz where the phone can, so the finger knows the block has lifted.
    if (touchPoint(activatorEvent)) navigator.vibrate?.(10);
    if (id.startsWith("supplier:")) setPanelDrag(String(active.data.current?.name ?? ""));
    else if (id.startsWith("hotel:")) setPanelDrag((active.data.current?.place as RankedPlace | undefined)?.name ?? "");
  }

  function onDragEnd({ active, over, delta, activatorEvent }: DragEndEvent) {
    dragDone();
    // Held and let go in place on a touch screen: the block's menu, as a long press gave before.
    const touch = touchPoint(activatorEvent);
    if (touch && String(active.id).startsWith("item:") && Math.hypot(delta.x, delta.y) < STILL_PX) {
      const item = items.find((i) => i.id === String(active.id).slice(5));
      if (item) menus.openBlock(item, touch);
      return;
    }
    if (!over || typeof over.id !== "string") return;
    if (over.id.startsWith("night:") && String(active.id).startsWith("hotel:")) {
      const place = active.data.current?.place as RankedPlace | undefined;
      if (!place) return;
      start(async () => {
        const id = newItemId();
        const result = await savePlan(trip.key, "setOvernight", [trip.key, mainGroup, over.id.toString().slice(6), place, id], `Hotel: ${place.name}`, { id });
        if (!result.ok) setError(result.error);
        if (!result.queued) router.refresh();
      });
      return;
    }
    if (!over.id.startsWith("day:")) return;
    const day = over.id.slice(4);
    const id = String(active.id);
    const item = id.startsWith("item:") ? items.find((i) => i.id === id.slice(5)) : undefined;
    const startMin = item?.startMin != null ? landingMin(item.startMin, delta.y, pxPerHour) : null;
    // Saved outside the transition, so the block lands where it was dropped now, not when the server answers.
    const work =
      item && startMin != null
        ? savePlan(trip.key, "moveItem", [item.id, day, startMin], `Move ${item.title}`)
        : id.startsWith("supplier:")
          ? (() => {
              const top = (active.rect.current.translated?.top ?? over.rect.top) - over.rect.top;
              const at = { day, startMin: dropMinutes("supplier", { offsetTop: top }, pxPerHour, hours.fromHour) };
              const name = String(active.data.current?.name ?? "the visit");
              const visit = newItemId();
              return savePlan(trip.key, "addVisit", [trip.key, id.slice(9), at, visit], `Add ${name}`, { id: visit, title: name });
            })()
          : null;
    if (!work) return;
    start(async () => {
      setError(null);
      const result = await work;
      if (!result.ok) setError(result.error);
      if (!result.queued) router.refresh();
    });
  }

  const phone = useIsPhone();
  // A click or tap on a block, on the grid or in the phone's list.
  function openItem(item: PlanItem) {
    if (item.kind === "meal") show({ kind: "meal", day: item.day, itemId: item.id, startMin: item.startMin ?? 720 });
    else if (isPlaceKind(item.kind)) menus.edit(item);
    else if (isLegKind(item.kind) || item.kind === "event") menus.editLeg(item);
    else setOpen(item);
  }
  const chooseHotel = (day: string) => show({ kind: "find", purpose: { kind: "hotel", day, groupId: mainGroup } });

  return (
    <DndContext id="trip-calendar" sensors={sensors} autoScroll={phone ? PHONE_AUTO_SCROLL : AUTO_SCROLL} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={dragDone}>
      {/* On a phone the grid runs edge to edge; the error line and the drawer keep their margin. */}
      <div className="flex flex-col gap-3 pb-3 sm:p-3 lg:min-h-0 lg:flex-1 lg:flex-row lg:pb-0">
        <div
          aria-busy={pending}
          className={`flex min-w-0 flex-1 select-none flex-col [-webkit-touch-callout:none] lg:min-h-0 ${pending ? "opacity-70" : ""}`}
        >
          {error && (
            // On a phone it stays in sight wherever the page is scrolled to; a tap puts it away.
            <p role="alert" onClick={() => setError(null)} className="mx-3 mb-2 rounded-md bg-cal-error px-3 py-2 text-xs text-cal-error-ink sm:mx-0 max-[600px]:fixed max-[600px]:inset-x-0 max-[600px]:bottom-[calc(var(--peek-h,0px)_+_1rem)] max-[600px]:z-[36] max-[600px]:text-sm max-[600px]:shadow-lg">
              {error}
            </p>
          )}
          <WeekGrid
            trip={trip}
            weather={weather}
            pxPerHour={pxPerHour}
            hours={hours}
            bodyRef={bodyRef}
            raised={(i) => warnings.has(i.id)}
            timeZone={timeZone}
            carrying={carrying}
            // A drive has nothing to edit: a tap opens its menu (Open in Maps, walk instead).
            onOpenItem={(item, at) => (item.kind === "overnight" ? chooseHotel(item.day) : item.kind === "drive" ? menus.openBlock(item, at) : openItem(item))}
            onItemMenu={(item, at) => (item.kind === "overnight" ? menus.openNight(item.day, item, at) : menus.openBlock(item, at))}
            onAdd={menus.openSlot}
            renderBlock={(item, box) => {
              const block = (
                <DraggableBlock
                  item={item}
                  box={box}
                  warning={warnings.get(item.id)}
                  pxPerHour={pxPerHour}
                  onMenu={(at) => menus.openBlock(item, at)}
                  onOpen={() => openItem(item)}
                />
              );
              return item.kind === "visit" && item.companyId ? (
                <SupplierHover
                  companyId={item.companyId}
                  tripKey={trip.key}
                  host={item.hostName ? { name: item.hostName, role: item.hostRole } : null}
                  off={open?.id === item.id}
                >
                  {block}
                </SupplierHover>
              ) : (
                block
              );
            }}
            renderColumn={(day, column) => (
              <DroppableColumn day={day} pxPerHour={pxPerHour} fromHour={hours.fromHour} onMenu={menus.openSlot}>
                {column}
              </DroppableColumn>
            )}
            renderDayEdge={(edge, day) => (
              <TripDayButtons tripKey={trip.key} edge={edge} day={day} items={trip.items} canRemove={trip.startDate < trip.endDate} onError={setError} />
            )}
            renderOvernight={(day, overnight) => (
              <OvernightSlot
                day={day}
                overnight={overnight}
                onBoard={nightOnBoard(trip.items, day)}
                onChoose={() => chooseHotel(day)}
                onMenu={(at) => menus.openNight(day, overnight, at)}
              />
            )}
          />
        </div>
        <SideDrawer ref={drawerRef} folded={folded} onFold={setFolded} back={drawer === "suppliers" ? null : toSuppliers}>
          {view.kind === "find" && !floating && (
            <PhoneSheet onClose={toSuppliers}>
              <FindPlacePanel
                key={JSON.stringify(view.purpose)}
                tripKey={trip.key}
                purpose={view.purpose}
                adults={adults}
                farms={farms}
                onDone={(added) => {
                  toSuppliers();
                  if (added) setJustAdded(added.id);
                }}
              >
                {placeTarget?.kind === "hotel" && <PlacesPanel tripKey={trip.key} target={placeTarget} town={placeTown} adults={adults} onClose={toSuppliers} />}
              </FindPlacePanel>
            </PhoneSheet>
          )}
          {/* On a phone the list is a sheet over the calendar, under the other sheets (z-40), which open over it. */}
          <div hidden={drawer !== "suppliers"} className={drawer === "suppliers" ? "flex flex-col gap-3 lg:min-h-0 lg:flex-1" : "hidden"}>
            <SupplierSheet ticked={ticked} away={carrying}>
              {(sheet) => (
                <SupplierPanel
                  onTicked={setTicked}
                  peek={sheet.peek}
                  onPlanned={sheet.toPeek}
                  tripKey={trip.key}
                  suggestions={suggestions}
                  hosts={hosts}
                  planned={planned}
                  chaining={chaining}
                />
              )}
            </SupplierSheet>
            {side}
          </div>
        </SideDrawer>
      </div>
      {/* Keyed by visit: opening another visit starts its popover afresh, with that visit's status and host. */}
      {view.kind === "meal" && placeTarget && (
        <PointerSheet key={view.itemId} label={`Restaurants · ${formatShortDate(view.day)}`} at={view.at} onClose={toSuppliers}>
          <PlacesPanel tripKey={trip.key} target={placeTarget} town={null} adults={adults} onClose={toSuppliers} />
        </PointerSheet>
      )}
      {view.kind === "find" && floating && (
        <PointerSheet key={JSON.stringify(view.purpose)} label={`Night · ${formatShortDate(view.purpose.day)}`} onClose={toSuppliers}>
          <FindPlacePanel
            tripKey={trip.key}
            purpose={view.purpose}
            adults={adults}
            farms={farms}
            onDone={toSuppliers}
          >
            {placeTarget?.kind === "hotel" && <PlacesPanel tripKey={trip.key} target={placeTarget} town={placeTown} adults={adults} onClose={toSuppliers} />}
          </FindPlacePanel>
        </PointerSheet>
      )}
      {open && <VisitPopover key={open.id} item={currentItem(trip.items, open)} tripKey={trip.key} timeZone={currentItem(trip.items, open).zone ?? timeZone} onClose={() => setOpen(null)} />}
      {sheet?.kind === "leg" && (
        <LegPanel
          key={sheet.item?.id ?? `${sheet.day}:${sheet.startMin}:${sheet.afterItemId}`}
          tripKey={trip.key}
          days={tripDays(trip.startDate, trip.endDate)}
          day={sheet.day}
          startMin={sheet.startMin}
          afterItemId={sheet.afterItemId}
          afterTitle={sheet.afterTitle}
          item={sheet.item}
          onDone={toSuppliers}
        />
      )}
      {sheet?.kind === "event" && (
        <EventPanel
          key={sheet.item?.id ?? `${sheet.day}:${sheet.startMin}`}
          tripKey={trip.key}
          days={tripDays(trip.startDate, trip.endDate)}
          day={sheet.day}
          startMin={sheet.startMin}
          item={sheet.item}
          onDone={toSuppliers}
        />
      )}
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
