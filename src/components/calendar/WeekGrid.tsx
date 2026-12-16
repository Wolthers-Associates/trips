"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { blockBox, GRID, gridHours, laneBox } from "@/lib/planner/layout";
import { itemsOnDay, nightOnBoard, onBoardText } from "@/lib/trips/segments";
import { formatClock, formatShortDate, tripDays } from "@/lib/trips/format";
import { isPlaceKind, type PlanItem, type TripView } from "@/lib/trips/types";
import { formatRain, formatTemps, formatWeather, type DayWeather } from "@/lib/weather/format";
import WeatherIcon from "@/components/weather/WeatherIcon";
import { PhoneStrip, savedView, saveView, type PhoneView } from "./PhoneDays";
import PhoneList, { type ItemHandler } from "./PhoneList";
import PlanBlock from "./PlanBlock";
import { useIsPhone, useTripNow, type TripNow } from "./usePhone";

export type BlockRenderer = (item: PlanItem, box: React.CSSProperties) => React.ReactNode;
export type ColumnRenderer = (day: string, children: React.ReactNode) => React.ReactNode;
export type OvernightRenderer = (day: string, overnight: PlanItem | undefined) => React.ReactNode;
/** Staff: what goes before the first day's date ("start") and after the last's ("end"). */
export type DayEdgeRenderer = (edge: "start" | "end", day: string) => React.ReactNode;

// The day names and the hotel row never scroll; they only keep the gutter. On a
// phone they're pinned, the day names under the trip's name (--pin-days, see
// globals.css) and the hotels to the bottom of the screen, or just above the staff's
// supplier sheet at its peek (--peek-h; they run --peek-tuck further down behind its
// rounded corners; --peek-shown is 0 while the sheet is away), and they follow the
// hours sideways (they don't scroll themselves).
const FIXED_PART = "lg:overflow-hidden lg:[scrollbar-gutter:stable] max-[600px]:sticky max-[600px]:z-10 max-[600px]:overflow-x-hidden max-[600px]:bg-cal-card";
const DAY_NAMES = "max-[600px]:top-[var(--pin-days,0px)]";
const HOTELS =
  "max-[600px]:bottom-[calc((var(--peek-h,0px)_-_var(--peek-tuck,0px))_*_var(--peek-shown,1))] max-[600px]:pb-(--peek-tuck) max-[600px]:shadow-[0_-6px_12px_-8px_rgb(0_0_0/0.35)] max-[600px]:transition-[bottom] max-[600px]:duration-150 motion-reduce:transition-none";

// How far into its lane a raised drive starts, so the block under it keeps its title.
const RAISED_INSET = 0.45;

// Paint order, bottom to top: drives, then the other blocks, then raised drives.
// A drive leaves when one block ends and can run into the next, so drawn last it
// would hide that block's title; a raised drive (one with a warning) is drawn
// last but only over the right of its lane, so its first line and the block's
// title both show.
function paintOrder(items: PlanItem[], raised: (item: PlanItem) => boolean): PlanItem[] {
  const tier = (i: PlanItem) => (i.kind !== "drive" ? 1 : raised(i) ? 2 : 0);
  return items.map((item, n) => ({ item, n })).sort((a, b) => tier(a.item) - tier(b.item) || a.n - b.n).map((x) => x.item);
}

function dayRoute(items: PlanItem[]): string {
  const towns = items.filter((i) => (i.kind === "visit" || isPlaceKind(i.kind)) && i.place?.town).map((i) => i.place!.town!);
  const unique = towns.filter((t, i) => towns.indexOf(t) === i);
  return unique.length > 1 ? `${unique[0]} → ${unique[unique.length - 1]}` : (unique[0] ?? "");
}

/**
 * The town, then the forecast, on one line. The line is one line high and wraps, so what doesn't fit
 * (the rain chance first, then the forecast) drops out of sight whole instead of being cut; hover shows it all.
 */
function DayLine({ route, weather }: { route: string; weather?: DayWeather }) {
  const rain = weather && formatRain(weather);
  const title = weather ? [route, weather.condition, formatWeather(weather)].filter(Boolean).join(" · ") : route || undefined;
  return (
    <span data-day-line title={title} className="flex h-[1lh] flex-wrap items-center gap-x-2 overflow-hidden font-normal text-cal-ink-3">
      <span className="max-w-full truncate">{route}</span>
      {weather && (
        <span className="flex flex-none items-center gap-1 whitespace-nowrap">
          <WeatherIcon kind={weather.kind} label={weather.condition} />
          <span>{formatTemps(weather)}</span>
        </span>
      )}
      {rain && <span className="-ml-1 flex-none whitespace-nowrap">{`· ${rain}`}</span>}
    </span>
  );
}

const BedIcon = () => (
  <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto">
    <path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9" />
  </svg>
);

// A Teams-style week: one column per trip day, hours down the side, an
// overnight row under each day. Editing wraps columns and blocks via the
// render props; without them the grid is read-only. Three stacked grids share
// one column template inside one horizontal scroller; the middle one (the
// hours) is `bodyRef` and scrolls vertically when the hours don't fit. From
// 1024px wide all three reserve the same scrollbar gutter, so the day names and
// the hotel row line up with the hours whether or not those scroll, and the
// container is at least as wide as the grid, so none of the three scrolls
// sideways on its own. `raised` picks the drives drawn over the blocks, inset.
// At 600px and under the three scroll sideways one by one instead: a pinned row
// can't sit in a scroller, which would hold it. The hours scroll, and the day
// names and hotels are kept at the same place. It works like Apple's Calendar
// there: a strip of the trip's days on top, and one day, two days, or a list
// under it. The days fill the screen beside the hours, which stay put, and a
// swipe settles on a whole day. It opens at today and the time it is.
// On a phone the hours' column stays at the left while the days slide under it.
const HOURS_PINNED = "max-[600px]:sticky max-[600px]:left-0 max-[600px]:z-[5] max-[600px]:bg-cal-card";

// As wide as all its days on a phone: a pinned part only stays while the box it's in is on screen.
const FULL_WIDTH = "max-[600px]:w-[calc(var(--hours-w)_+_var(--days)_*_var(--day-min))]";

/** The day at the left of the hours, from how far they're scrolled sideways. */
function dayAtLeft(body: HTMLElement, count: number): number {
  const width = body.querySelector<HTMLElement>("[data-day-column]")?.offsetWidth ?? 0;
  return width > 0 ? Math.min(count - 1, Math.max(0, Math.round(body.scrollLeft / width))) : 0;
}

/** When something added with + starts: today, the next full hour; another day, once its last block ends. 09:00 on an empty day. */
export function addAt(items: PlanItem[], day: string, now: TripNow | null): number {
  const latest = 21 * 60;
  if (now?.day === day) return Math.min(latest, (Math.floor(now.min / 60) + 1) * 60);
  const ends = itemsOnDay(items, day).flatMap((i) => (i.kind === "overnight" || i.startMin == null ? [] : [i.endMin ?? i.startMin]));
  return ends.length ? Math.min(latest, Math.ceil(Math.max(...ends) / 15) * 15) : 540;
}

/** The phone calendar: which view, which day is on screen, and going to one. It opens at today, at the time it is. */
function usePhoneDays({ phone, days, now, fromHour, pxPerHour, body }: {
  phone: boolean;
  days: string[];
  now: TripNow | null;
  fromHour: number;
  pxPerHour: number;
  body: React.RefObject<HTMLDivElement | null>;
}) {
  const [view, pickView] = useState<PhoneView>("multi");
  const [first, setFirst] = useState(0);
  useLayoutEffect(() => {
    const saved = savedView();
    if (saved) pickView(saved);
  }, []);
  const setView = (next: PhoneView) => {
    saveView(next);
    pickView(next);
  };

  const goTo = useCallback(
    (day: string, behavior: ScrollBehavior = "smooth") => {
      const at = days.indexOf(day);
      if (at < 0) return;
      const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const how = still ? "auto" : behavior;
      setFirst(at);
      if (view === "list") {
        document.querySelector(`[data-list-day="${day}"]`)?.scrollIntoView({ block: "start", behavior: how });
        return;
      }
      const width = body.current?.querySelector<HTMLElement>("[data-day-column]")?.offsetWidth ?? 0;
      body.current?.scrollTo({ left: at * width, behavior: how });
    },
    [days, view, body],
  );

  // Opening: today if the trip is on, with the time it is a third down the screen. After that a change of view keeps the day.
  const opened = useRef<PhoneView | null>(null);
  useEffect(() => {
    if (!phone || !now || opened.current === view) return;
    const opening = opened.current === null;
    opened.current = view;
    const running = days.includes(now.day);
    if (!opening) {
      goTo(days[first], "auto");
      return;
    }
    const nav = (performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    if (!running || nav === "back_forward") return;
    goTo(now.day, "auto");
    if (view === "list" || !body.current) return;
    const line = body.current.getBoundingClientRect().top + window.scrollY + ((now.min - fromHour * 60) * pxPerHour) / 60;
    window.scrollTo({ top: Math.max(0, line - window.innerHeight / 3), behavior: "auto" });
  }, [phone, now, view, days, first, goTo, body, fromHour, pxPerHour]);

  // In the list the page itself scrolls: the strip follows the day at its top.
  useEffect(() => {
    if (!phone || view !== "list") return;
    const follow = () => {
      const passed = [...document.querySelectorAll<HTMLElement>("[data-list-day]")].filter((s) => s.getBoundingClientRect().top <= 120).length;
      setFirst(Math.max(0, passed - 1));
    };
    window.addEventListener("scroll", follow, { passive: true });
    return () => window.removeEventListener("scroll", follow);
  }, [phone, view]);

  return { view, setView, first, setFirst, goTo };
}

export default function WeekGrid({
  trip,
  pxPerHour = GRID.pxPerHour,
  hours,
  bodyRef,
  raised = () => false,
  renderBlock,
  renderColumn,
  renderOvernight,
  renderDayEdge,
  weather,
  timeZone,
  carrying = false,
  onOpenItem,
  onItemMenu,
  onAdd,
}: {
  trip: TripView;
  pxPerHour?: number;
  /** The hours drawn; when the caller has worked them out already (the editor needs the same ones). */
  hours?: { fromHour: number; toHour: number };
  bodyRef?: React.Ref<HTMLDivElement>;
  raised?: (item: PlanItem) => boolean;
  renderBlock?: BlockRenderer;
  renderColumn?: ColumnRenderer;
  renderOvernight?: OvernightRenderer;
  renderDayEdge?: DayEdgeRenderer;
  weather?: Record<string, DayWeather>;
  /** The trip's clock, for today and the line at the time it is. */
  timeZone?: string;
  /** A block is being dragged: the days don't snap into place under it. */
  carrying?: boolean;
  /** Staff, in the phone's list: a tap and a long press on a row. */
  onOpenItem?: ItemHandler;
  onItemMenu?: ItemHandler;
  /** Staff, on a phone: the + button, for the day on screen. */
  onAdd?: (day: string, startMin: number, at: { x: number; y: number }) => void;
}) {
  const days = useMemo(() => tripDays(trip.startDate, trip.endDate), [trip.startDate, trip.endDate]);
  const groupIndex = new Map(trip.groups.map((g, i) => [g.id, i]));
  const lanes = trip.groups.length;
  const { fromHour, toHour } = hours ?? gridHours(trip.items);
  const hourLabels = Array.from({ length: toHour - fromHour }, (_, i) => fromHour + i);
  const height = (toHour - fromHour) * pxPerHour;
  // The hours' column is 44px.
  // Staff get a narrow column after the last day for its − and + (the first day's sit over the hours).
  const edge = renderDayEdge ? " var(--edge-w)" : "";
  const template = { gridTemplateColumns: `var(--hours-w) repeat(${days.length}, minmax(var(--day-min), 1fr))${edge}` };
  const head = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const setBody = (el: HTMLDivElement | null) => {
    body.current = el;
    if (typeof bodyRef === "function") bodyRef(el);
    else if (bodyRef) (bodyRef as React.RefObject<HTMLDivElement | null>).current = el;
  };
  const follow = (e: React.UIEvent<HTMLDivElement>) => {
    const x = e.currentTarget.scrollLeft;
    for (const row of [head.current, foot.current]) if (row && row.scrollLeft !== x) row.scrollLeft = x;
    if (phone) setFirst(dayAtLeft(e.currentTarget, days.length));
  };

  const phone = useIsPhone();
  const now = useTripNow(timeZone);
  const { view, setView, first, setFirst, goTo } = usePhoneDays({ phone, days, now, fromHour, pxPerHour, body });
  // Where the time it is sits on the grid, while today is a day of the trip.
  const nowTop = now && days.includes(now.day) && now.min >= fromHour * 60 && now.min <= toHour * 60 ? ((now.min - fromHour * 60) * pxPerHour) / 60 : null;
  const list = view === "list";
  const across = Math.min(view === "multi" ? 2 : 1, days.length);
  const start = list ? first : Math.min(first, days.length - across);
  const shown = days.slice(start, start + across);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-x-auto [--day-min:150px] [--edge-w:var(--edge)] [--hours-w:44px] max-[600px]:overflow-visible max-[600px]:[--day-min:calc((100vw_-_var(--hours-w))/var(--across))] max-[600px]:[--edge-w:0px]"
      // --day-min is worked out here, so the number of days across a phone has to be set here too.
      style={{ "--days": days.length, "--across": across, "--edge": renderDayEdge ? "28px" : "0px" } as React.CSSProperties}
    >
      <PhoneStrip
        days={days}
        shown={shown}
        today={now?.day ?? null}
        view={view}
        onDay={goTo}
        onView={setView}
        before={phone && renderDayEdge?.("start", days[0])}
        after={phone && renderDayEdge?.("end", days[days.length - 1])}
      />
      {list && phone && <PhoneList days={days} items={trip.items} now={now} onOpen={onOpenItem} onMenu={onItemMenu} />}
      {phone && onAdd && !carrying && (
        <button
          type="button"
          aria-label={`Add to ${formatShortDate(shown[0])}`}
          onClick={(e) => onAdd(shown[0], addAt(trip.items, shown[0], now), { x: e.clientX, y: e.clientY })}
          className={`fixed right-4 z-20 grid h-14 w-14 place-items-center rounded-full bg-brand text-white shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${list ? "bottom-[calc(var(--peek-h,0px)_+_1rem)]" : "bottom-[calc(var(--peek-h,0px)_+_4.5rem)]"}`}
        >
          <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      )}
      <div className={`flex min-h-0 min-w-[720px] flex-1 flex-col lg:min-w-min max-[600px]:min-w-0 ${list ? "max-[600px]:hidden" : ""}`}>
        <div ref={head} data-day-names="" className={`${FIXED_PART} ${DAY_NAMES}`}>
          <div className={`grid ${FULL_WIDTH}`} style={template}>
            <div className={`grid place-items-center ${HOURS_PINNED}`}>{!phone && renderDayEdge?.("start", days[0])}</div>
            {days.map((day) => (
              <div key={day} className="border-b border-l border-cal-line px-2 py-2 text-xs font-semibold">
                <span className={day === now?.day ? "max-[600px]:text-cal-now-ink" : undefined}>{formatShortDate(day)}</span>
                <DayLine route={dayRoute(trip.items.filter((i) => i.day === day))} weather={weather?.[day]} />
              </div>
            ))}
            {!phone && renderDayEdge && <div className="grid place-items-center border-l border-cal-line">{renderDayEdge("end", days[days.length - 1])}</div>}
          </div>
        </div>

        <div ref={setBody} onScroll={follow} className={`lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overflow-x-hidden lg:[scrollbar-gutter:stable] max-[600px]:overflow-x-auto max-[600px]:overscroll-x-contain max-[600px]:scroll-pl-(--hours-w) max-[600px]:[scrollbar-width:none] ${carrying ? "" : "max-[600px]:snap-x max-[600px]:snap-mandatory"}`}>
          <div className={`grid ${FULL_WIDTH}`} style={template}>
            <div className={`relative ${HOURS_PINNED}`} style={{ height }}>
              {hourLabels.map((h) => (
                <div key={h} className={`-translate-y-1.5 pr-1 text-right text-[10px] text-cal-faint sm:pr-1.5 lg:first:translate-y-0 ${nowTop !== null && Math.abs(now!.min - h * 60) < 18 ? "max-[600px]:text-transparent" : ""}`} style={{ height: pxPerHour }}>
                  {String(h).padStart(2, "0")}
                  <span className="min-[601px]:hidden">:00</span>
                </div>
              ))}
              {nowTop !== null && (
                <span data-now-time="" className="absolute right-0.5 z-[1] -translate-y-1/2 rounded-full bg-cal-now px-1 py-0.5 text-[10px] font-semibold leading-none tabular-nums text-white min-[601px]:hidden" style={{ top: nowTop }}>
                  {formatClock(now!.min)}
                </span>
              )}
            </div>

            {days.map((day) => {
              const dayItems = itemsOnDay(trip.items, day).filter((i) => i.kind !== "overnight" && i.startMin != null);
              const blocks = paintOrder(dayItems, raised).map((item) => {
                const { top, height: h } = blockBox(item.startMin!, item.endMin ?? item.startMin! + 30, { fromHour, toHour, pxPerHour });
                const lane = laneBox(groupIndex.get(item.groupId) ?? 0, lanes);
                const inset = item.kind === "drive" && raised(item) ? lane.widthPct * RAISED_INSET : 0;
                const box: React.CSSProperties = {
                  position: "absolute",
                  top,
                  height: h,
                  left: `calc(${lane.leftPct + inset}% + 3px)`,
                  width: `calc(${lane.widthPct - inset}% - 6px)`,
                };
                return <div key={item.id}>{renderBlock ? renderBlock(item, box) : <PlanBlock item={item} style={box} pxPerHour={pxPerHour} />}</div>;
              });
              const column = (
                <div
                  className="relative border-l border-cal-line"
                  style={{
                    height,
                    backgroundImage: `repeating-linear-gradient(var(--t-cal-card) 0 ${pxPerHour - 1}px, var(--t-cal-hour) ${pxPerHour - 1}px ${pxPerHour}px)`,
                  }}
                >
                  {blocks}
                  {nowTop !== null && day === now!.day && (
                    <div data-now-line="" aria-hidden className="pointer-events-none absolute inset-x-0 h-0.5 -translate-y-1/2 bg-cal-now min-[601px]:hidden" style={{ top: nowTop }} />
                  )}
                </div>
              );
              return <div key={day} data-day-column={day} className="max-[600px]:snap-start">{renderColumn ? renderColumn(day, column) : column}</div>;
            })}
            {!phone && renderDayEdge && <div className="border-l border-cal-line" />}
          </div>
        </div>

        <div ref={foot} data-hotels="" className={`${FIXED_PART} ${HOTELS}`}>
          <div className={`grid ${FULL_WIDTH}`} style={template}>
            <div className={`flex items-center justify-center border-t border-cal-line text-cal-faint ${HOURS_PINNED}`}>
              <BedIcon />
            </div>
            {days.map((day) => {
              const onBoard = nightOnBoard(trip.items, day);
              const overnight = trip.items.find((i) => i.day === day && i.kind === "overnight");
              return (
                <div key={day} className="border-l border-t border-cal-line px-2 py-2 text-[11px] text-cal-ink-2">
                  {renderOvernight ? renderOvernight(day, overnight) : onBoard ? onBoardText(onBoard) : overnight ? overnight.title.replace("Overnight · ", "Overnight: ") : ""}
                </div>
              );
            })}
            {!phone && renderDayEdge && <div className="border-l border-t border-cal-line" />}
          </div>
        </div>
      </div>
    </div>
  );
}
