"use client";

import { useEffect, useRef, useState } from "react";
import { formatShortDate } from "@/lib/trips/format";

// The phone calendar's top strip (600px and under), like the one in Apple's Calendar: every day of the trip to tap,
// the days on screen in a pill, today in red, and the button that picks the view.

export type PhoneView = "single" | "multi" | "list";
export const PHONE_VIEWS: { id: PhoneView; label: string }[] = [
  { id: "single", label: "Single day" },
  { id: "multi", label: "Two days" },
  { id: "list", label: "List" },
];

const KEY = "trip-calendar-view";

/** The view this phone last used. Storage can be blocked. */
export function savedView(): PhoneView | null {
  try {
    return PHONE_VIEWS.find((v) => v.id === localStorage.getItem(KEY))?.id ?? null;
  } catch {
    return null;
  }
}

export function saveView(view: PhoneView) {
  try {
    localStorage.setItem(KEY, view);
  } catch {}
}

const weekday = (day: string) => new Intl.DateTimeFormat("en-GB", { weekday: "narrow", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

function ViewIcon({ view }: { view: PhoneView }) {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {view === "list" ? (
        <path d="M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11" />
      ) : view === "single" ? (
        <path d="M6 4h12v16H6zM3 12h18" />
      ) : (
        <path d="M4 4h7v16H4zM13 4h7v16h-7z" />
      )}
    </svg>
  );
}

export function PhoneStrip({ days, shown, today, view, onDay, onView, before, after }: {
  days: string[];
  /** The days on screen. */
  shown: string[];
  today: string | null;
  view: PhoneView;
  onDay: (day: string) => void;
  onView: (view: PhoneView) => void;
  /** Staff: add or take off a day, at either end. */
  before?: React.ReactNode;
  after?: React.ReactNode;
}) {
  const [choosing, setChoosing] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const first = shown[0];
  // A long trip's strip scrolls: the day on screen stays in sight. Sideways only, so the page doesn't move.
  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>(`[data-strip-day="${first}"]`);
    if (box && cell) box.scrollLeft = cell.offsetLeft - box.clientWidth / 2 + cell.offsetWidth;
  }, [first]);

  return (
    <div data-phone-strip="" className="sticky top-(--pin-strip) z-20 flex h-14 items-center border-b border-cal-line bg-cal-card min-[601px]:hidden">
      <div ref={scroller} className="relative flex h-full min-w-0 flex-1 items-center overflow-x-auto pl-1.5 [scrollbar-width:none]">
        {before}
        {days.map((day) => {
          const on = shown.includes(day);
          const isToday = day === today;
          return (
            <button
              key={day}
              type="button"
              data-strip-day={day}
              aria-label={`Go to ${formatShortDate(day)}${isToday ? ", today" : ""}`}
              aria-current={on ? "date" : undefined}
              onClick={() => onDay(day)}
              className="flex h-full min-w-9 flex-1 flex-col items-center justify-center gap-0.5 text-cal-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              <span aria-hidden className="text-[10px] font-semibold leading-none text-cal-ink-3">{weekday(day)}</span>
              <span
                aria-hidden
                className={`flex h-8 w-full items-center justify-center ${on ? "bg-cal-chip" : ""} ${day === shown[0] ? "rounded-l-full" : ""} ${day === shown[shown.length - 1] ? "rounded-r-full" : ""}`}
              >
                <span className={`grid h-8 w-8 place-items-center rounded-full text-[17px] tabular-nums ${isToday ? "bg-cal-now font-semibold text-white" : on ? "font-semibold" : ""}`}>
                  {Number(day.slice(8))}
                </span>
              </span>
            </button>
          );
        })}
        {after}
      </div>
      <button
        type="button"
        aria-label={`View: ${PHONE_VIEWS.find((v) => v.id === view)!.label}`}
        aria-haspopup="menu"
        aria-expanded={choosing}
        onClick={() => setChoosing((c) => !c)}
        className="grid h-11 w-12 flex-none place-items-center text-cal-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        <ViewIcon view={view} />
      </button>
      {choosing && (
        <>
          <div aria-hidden className="fixed inset-0" onClick={() => setChoosing(false)} />
          <div
            role="menu"
            aria-label="Calendar view"
            onKeyDown={(e) => e.key === "Escape" && setChoosing(false)}
            className="absolute right-2 top-full mt-1 w-52 rounded-xl border border-cal-border bg-cal-card py-1 shadow-xl"
          >
            {PHONE_VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="menuitemradio"
                aria-checked={v.id === view}
                onClick={() => {
                  setChoosing(false);
                  onView(v.id);
                }}
                className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-base text-cal-ink"
              >
                <ViewIcon view={v.id} />
                <span className="flex-1">{v.label}</span>
                {v.id === view && <span aria-hidden className="text-accent">✓</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
