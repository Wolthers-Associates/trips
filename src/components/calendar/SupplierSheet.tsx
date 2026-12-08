"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { SheetHandle, useKeyboardInset, useSheetDrag } from "./PhoneSheet";

// The rounded top corners' radius: the pinned hotel row runs this far down behind the sheet (WeekGrid reads
// --peek-tuck), so nothing scrolling under the two shows through the corners.
const TUCK = "1rem";

/**
 * The supplier list on a phone (600px and under): a sheet over the calendar, always there, with the same
 * handle as the other sheets (useSheetDrag). At the peek it is a slim strip: a short handle and, right under
 * it, a small line naming the list (with the ticked count), Plan route floating at its right end
 * (SupplierPanel places it, against this sheet); pulled up, the whole list at 70% of
 * the screen, then the full height; pulled down, back toward the peek, never away. A tap on the line opens
 * it, and another takes it back to the peek. It sits over the pinned title row (z-30) and under the
 * carried block (LIFTED_Z) and the other sheets (z-40); while a block is carried it slides away. It tells the page
 * (--peek-h on the closest [data-pins]) how tall the peek is, so the page scrolls clear of it and the pinned
 * hotel row sits just above it. Wider, every part of it is display: contents or hidden, and the list sits
 * in the side drawer as before.
 */
export default function SupplierSheet({
  ticked,
  away = false,
  children,
}: {
  ticked: number;
  /** A calendar block is being carried: the sheet slides off the bottom so the calendar has the screen. */
  away?: boolean;
  children: (sheet: { peek: boolean; toPeek: () => void }) => React.ReactNode;
}) {
  // The keyboard only matters to the sheet when it's typing into it (Add a supplier): listened to only then.
  const [focused, setFocused] = useState(false);
  const keyboard = useKeyboardInset(focused);
  const drag = useSheetDrag({ sizes: ["peek", "normal", "full"] });
  // A focused control that goes away (a search hit picked) fires no blur: checked again after each render.
  useEffect(() => {
    if (!focused) return;
    const t = setTimeout(() => {
      if (!drag.ref.current?.contains(document.activeElement)) setFocused(false);
    }, 0);
    return () => clearTimeout(t);
  });
  const { setSize, justDragged } = drag;
  const toPeek = useCallback(() => setSize("peek"), [setSize]);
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
      const height = el.getBoundingClientRect().height;
      // Hidden (another view in the drawer), it measures 0: the page keeps the last peek's room.
      if (height === 0 && pins.style.getPropertyValue("--peek-h")) return;
      pins.style.setProperty("--peek-h", `${height}px`);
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
  // While it's away the hotel row drops to the bottom of the screen (WeekGrid multiplies by --peek-shown);
  // the page keeps its room, so nothing under the finger shifts.
  useLayoutEffect(() => {
    const pins = ref.current?.closest<HTMLElement>("[data-pins]") ?? document.documentElement;
    if (!away) return;
    pins.style.setProperty("--peek-shown", "0");
    return () => {
      pins.style.removeProperty("--peek-shown");
    };
  }, [away, ref]);

  const style = { "--kb": `${keyboard}px`, ...drag.drawer, ...(away ? { transform: "translateY(100%)", transition: "transform 150ms ease-out" } : {}) };
  return (
    <div
      ref={ref}
      data-supplier-sheet=""
      data-sheet-size={drag.size}
      data-away={away ? "" : undefined}
      style={style as React.CSSProperties}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      className="min-[601px]:contents max-[600px]:fixed max-[600px]:inset-x-0 max-[600px]:bottom-(--kb) max-[600px]:z-[35] max-[600px]:flex max-[600px]:h-(--sheet-h) max-[600px]:max-h-[var(--sheet-max,min(70dvh,calc(100dvh_-_var(--kb)_-_0.75rem)))] max-[600px]:flex-col max-[600px]:rounded-t-2xl max-[600px]:border max-[600px]:border-b-0 max-[600px]:border-cal-border max-[600px]:bg-cal-card max-[600px]:text-base max-[600px]:shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.45)]"
    >
      {/* A short handle, the line right under it: the peek stays a slim strip over the calendar. */}
      <SheetHandle {...drag.handle} className="min-[601px]:hidden max-[600px]:h-4 max-[600px]:items-end" />
      {/* The line drags like the handle, so a swipe up on it opens the sheet; a tap toggles. */}
      <button
        type="button"
        aria-expanded={!peek}
        {...drag.handle}
        onClick={() => {
          if (!justDragged()) setSize(drag.size === "peek" ? "normal" : "peek");
        }}
        className={`hidden min-h-9 flex-none touch-none items-center gap-1.5 px-4 text-left text-[13px] font-semibold text-cal-ink-2 focus-visible:outline-2 focus-visible:outline-accent max-[600px]:flex ${peek ? "pb-[max(0.5rem,env(safe-area-inset-bottom))]" : "pb-1"}`}
      >
        Suggested suppliers
        {ticked > 0 && (
          <span aria-label={`${ticked} ticked`} className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1 text-[10.5px] text-white">
            {ticked}
          </span>
        )}
      </button>
      <div className="min-[601px]:contents max-[600px]:flex max-[600px]:min-h-0 max-[600px]:flex-1 max-[600px]:flex-col">{children({ peek, toPeek })}</div>
    </div>
  );
}
