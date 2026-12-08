"use client";

import { useLayoutEffect, useRef } from "react";
import { SheetHandle, useKeyboardInset, useSheetDrag } from "./PhoneSheet";

// The rounded top corners' radius: the pinned hotel row runs this far down behind the sheet (WeekGrid reads
// --peek-tuck), so nothing scrolling under the two shows through the corners.
const TUCK = "1rem";

/**
 * The supplier list on a phone (600px and under): a sheet over the calendar, always there, with the same
 * handle as the other sheets (useSheetDrag). At the peek it shows the handle, a line naming the list (with
 * the ticked count) and what the list keeps at its peek (Plan route); pulled up, the whole list at 70% of
 * the screen, then the full height; pulled down, back toward the peek, never away. A tap on the line opens
 * it, and another takes it back to the peek. It sits under the other sheets (z-40), and tells the page
 * (--peek-h on the closest [data-pins]) how tall the peek is, so the page scrolls clear of it and the pinned
 * hotel row sits just above it. Wider, every part of it is display: contents or hidden, and the list sits
 * in the side drawer as before.
 */
export default function SupplierSheet({
  ticked,
  children,
}: {
  ticked: number;
  children: (sheet: { peek: boolean; toPeek: () => void }) => React.ReactNode;
}) {
  const keyboard = useKeyboardInset();
  const drag = useSheetDrag({ sizes: ["peek", "normal", "full"] });
  // The whole list shows while the sheet is pulled up from the peek, so it comes up with the finger.
  const peek = drag.size === "peek" && drag.held !== "up";
  const resting = drag.size === "peek" && drag.held === null;
  const restingRef = useRef(resting);
  useLayoutEffect(() => {
    restingRef.current = resting;
  });

  const ref = drag.ref;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pins = el.closest<HTMLElement>("[data-pins]") ?? document.documentElement;
    const measure = () => {
      // Only the peek at rest counts (taller, the sheet covers the calendar anyway), not while it settles.
      if (!restingRef.current || el.style.height) return;
      pins.style.setProperty("--peek-h", `${el.getBoundingClientRect().height}px`);
    };
    pins.style.setProperty("--peek-tuck", TUCK);
    measure();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    watch?.observe(el);
    return () => {
      watch?.disconnect();
      pins.style.removeProperty("--peek-h");
      pins.style.removeProperty("--peek-tuck");
    };
  }, [ref]);

  return (
    <div
      ref={ref}
      data-supplier-sheet=""
      data-sheet-size={drag.size}
      style={{ "--kb": `${keyboard}px`, ...drag.drawer } as React.CSSProperties}
      className="min-[601px]:contents max-[600px]:fixed max-[600px]:inset-x-0 max-[600px]:bottom-(--kb) max-[600px]:z-30 max-[600px]:flex max-[600px]:h-(--sheet-h) max-[600px]:max-h-[var(--sheet-max,min(70dvh,calc(100dvh_-_var(--kb)_-_0.75rem)))] max-[600px]:flex-col max-[600px]:rounded-t-2xl max-[600px]:border max-[600px]:border-b-0 max-[600px]:border-cal-border max-[600px]:bg-cal-card max-[600px]:text-base max-[600px]:shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.45)]"
    >
      <SheetHandle {...drag.handle} className="min-[601px]:hidden" />
      <button
        type="button"
        aria-expanded={!peek}
        onClick={() => drag.setSize(drag.size === "peek" ? "normal" : "peek")}
        className="hidden min-h-10 flex-none items-center gap-2 px-4 pb-1.5 text-left text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-accent max-[600px]:flex"
      >
        Suggested suppliers
        {ticked > 0 && (
          <span aria-label={`${ticked} ticked`} className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[11px] text-white">
            {ticked}
          </span>
        )}
      </button>
      <div className="min-[601px]:contents max-[600px]:flex max-[600px]:min-h-0 max-[600px]:flex-1 max-[600px]:flex-col">
        {children({ peek, toPeek: () => drag.setSize("peek") })}
      </div>
    </div>
  );
}
