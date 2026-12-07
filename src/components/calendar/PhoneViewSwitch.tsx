"use client";

export type PhoneView = "calendar" | "suppliers";

/** Where a flip scrolls the page to: the top of the new view under the pinned rows, if the page is past it. */
export function flipScrollTop(contentTop: number, scrollY: number, pinned: number): number | null {
  const top = contentTop + scrollY - pinned;
  return scrollY > top ? Math.max(0, top) : null;
}

/**
 * Staff on a phone (600px and under): Calendar or Suppliers, each taking the whole screen. Pinned under the
 * trip's name, 40px high; it tucks behind the name while the page scrolls down and comes back on a scroll up
 * (--pin-switch-top, globals.css). The badge counts the suppliers ticked for Plan route. Hidden above 600px,
 * where the suppliers sit beside or under the calendar.
 */
export default function PhoneViewSwitch({ view, onChange, ticked }: { view: PhoneView; onChange: (view: PhoneView) => void; ticked: number }) {
  const look = "flex h-[26px] items-center justify-center gap-1.5 rounded-md text-[12.5px] font-semibold focus-visible:outline-2 focus-visible:outline-accent";
  const on = "bg-cal-card text-cal-ink shadow-sm";
  const off = "text-cal-ink-3";
  return (
    <div
      data-view-switch=""
      className="sticky top-[var(--pin-switch-top,0px)] z-20 hidden h-10 items-center justify-center border-b border-cal-line bg-cal-card px-3 transition-[top] duration-200 motion-reduce:transition-none max-[600px]:flex"
    >
      <div role="group" aria-label="View" className="grid w-full max-w-60 grid-cols-2 rounded-lg border border-cal-line bg-cal-page p-0.5">
        <button type="button" aria-pressed={view === "calendar"} onClick={() => onChange("calendar")} className={`${look} ${view === "calendar" ? on : off}`}>
          Calendar
        </button>
        <button type="button" aria-pressed={view === "suppliers"} onClick={() => onChange("suppliers")} className={`${look} ${view === "suppliers" ? on : off}`}>
          Suppliers
          {ticked > 0 && (
            <span aria-label={`${ticked} ticked`} className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] text-white">
              {ticked}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
