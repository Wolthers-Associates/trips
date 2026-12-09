"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useOpenAtPointer } from "./useOpenAtPointer";

/** How far down the handle has to be pulled to close the drawer, or take it down a height. */
export const CLOSE_DRAG_PX = 80;

/**
 * How much of the bottom of the page the on-screen keyboard covers: iOS Safari lays the keyboard over the
 * page without shrinking it, so a drawer fixed to the bottom would sit under it. 0 without a keyboard, and
 * where visualViewport doesn't exist, or while `watch` is false (then nothing is listened to).
 */
export function useKeyboardInset(watch = true): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!watch) setInset(0);
    if (!vv || !watch) return;
    const measure = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    measure();
    vv.addEventListener("resize", measure);
    vv.addEventListener("scroll", measure);
    return () => {
      vv.removeEventListener("resize", measure);
      vv.removeEventListener("scroll", measure);
    };
  }, [watch]);
  return inset;
}

/** How far up the handle has to be pulled to take the drawer up a height. */
export const GROW_DRAG_PX = 60;

/** A drawer at its tallest: the whole screen above the keyboard, short of the status bar. */
export const FULL_HEIGHT = "calc(100dvh - var(--kb, 0px) - 0.75rem)";

/**
 * The heights a phone drawer rests at, lowest first. `normal` is as tall as it needs up to 70% of the screen
 * (the drawer's own max-height); `full` is FULL_HEIGHT; `peek` only shows the drawer's top (SupplierSheet).
 */
export type SheetSize = "peek" | "normal" | "full";

/** Roughly how tall a drawer is at each height, in px, to pick the nearest one when a pull goes past one. */
function sizePx(size: SheetSize): number {
  const full = window.innerHeight - 12;
  return size === "full" ? full : size === "normal" ? Math.min(window.innerHeight * 0.7, full) : 0;
}

/**
 * Where a drawer goes when let go, `moved` px down (up is negative) from where it was taken at `size`:
 * pulled up past GROW_DRAG_PX, to the height above (when there are two, the nearer to where it was let go);
 * pulled down past CLOSE_DRAG_PX, to the height below, or "closed" from the lowest when it can close; any
 * shorter pull leaves it where it was.
 */
export function releasedSize(sizes: SheetSize[], size: SheetSize, moved: number, height: number, canClose: boolean): SheetSize | "closed" {
  const at = sizes.indexOf(size);
  if (moved < -GROW_DRAG_PX) {
    const above = sizes.slice(at + 1);
    if (above.length === 0) return size;
    return above.reduce((best, s) => (Math.abs(sizePx(s) - height) < Math.abs(sizePx(best) - height) ? s : best));
  }
  if (moved > CLOSE_DRAG_PX) return at > 0 ? sizes[at - 1] : canClose ? "closed" : size;
  return size;
}

const SPRING = "transform 150ms ease-out";
/** A pull shorter than this is a tap: the click that follows it still counts. */
const TAP_PX = 6;
const SETTLE = "height 150ms ease-out";

/**
 * A phone drawer's handle, dragged up or down. `handle` goes on the handle; `ref`, `drawer` (style) and
 * `size` (data-sheet-size) on the drawer, whose classes read --sheet-h and --sheet-max (FULL_HEIGHT at
 * full) at phone widths only. While held the drawer follows the finger: up, it grows, up to the full
 * height; down, it slides down. Let go, it settles at a height (releasedSize), or closes. A drawer
 * without `onClose` (the supplier list) never closes: at its lowest height it doesn't follow a pull down.
 * Each change of height is animated by its height (150 ms), from where the finger left it. `handle` can go
 * on a button too: its onClick asks `justDragged()` first, as a pull ends in a click on it.
 */
export function useSheetDrag({ sizes = ["normal", "full"], onClose }: { sizes?: SheetSize[]; onClose?: () => void } = {}) {
  const [size, setSize] = useState<SheetSize>(sizes[0]);
  // How far the handle has been pulled (down is positive) while it's held, and the drawer's height then.
  const [drag, setDrag] = useState<{ moved: number; height: number } | null>(null);
  const from = useRef<number | null>(null);
  const dragged = useRef(false);
  const ref = useRef<HTMLDivElement>(null);
  // Where the drawer's top was when let go, so the next render can grow or shrink it from there.
  const flip = useRef<number | null>(null);
  const settling = useRef<(() => void) | null>(null);
  const lowest = sizes.indexOf(size) === 0 && !onClose;

  useLayoutEffect(() => {
    const top = flip.current;
    const el = ref.current;
    flip.current = null;
    if (top === null || !el) return;
    const saved = { transition: el.style.transition, height: el.style.height, maxHeight: el.style.maxHeight };
    el.style.transition = "none";
    const next = el.getBoundingClientRect();
    const start = next.bottom - top;
    const still = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || !(start > 0) || Math.abs(start - next.height) < 1) {
      el.style.transition = saved.transition;
      return;
    }
    el.style.maxHeight = "none";
    el.style.height = `${start}px`;
    void el.offsetHeight;
    el.style.transition = SETTLE;
    el.style.height = `${next.height}px`;
    const done = () => {
      clearTimeout(timer);
      settling.current = null;
      Object.assign(el.style, saved);
    };
    const timer = setTimeout(done, 160);
    settling.current = done;
  });
  useEffect(() => () => settling.current?.(), []);

  function release(y: number | null) {
    const moved = from.current === null || y === null ? 0 : y - from.current;
    const height = (drag?.height ?? 0) - moved;
    from.current = null;
    setDrag(null);
    // The click a pull ends in comes straight after this; any later click (a tap, Enter) counts again.
    if (dragged.current) setTimeout(() => (dragged.current = false), 0);
    const next = releasedSize(sizes, size, lowest ? Math.min(0, moved) : moved, height, Boolean(onClose));
    if (next === "closed") return onClose?.();
    // A plain spring back down is the transform's own transition; any other change of height is grown or shrunk.
    if (next !== size || moved < 0) flip.current = ref.current?.getBoundingClientRect().top ?? null;
    setSize(next);
  }

  const handle: React.HTMLAttributes<HTMLElement> = {
    onPointerDown: (e) => {
      settling.current?.();
      from.current = e.clientY;
      dragged.current = false;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDrag({ moved: 0, height: ref.current?.getBoundingClientRect().height ?? 0 });
    },
    onPointerMove: (e) => {
      if (from.current === null) return;
      const moved = e.clientY - from.current;
      if (Math.abs(moved) > TAP_PX) dragged.current = true;
      setDrag((d) => d && { ...d, moved: lowest ? Math.min(0, moved) : moved });
    },
    onPointerUp: (e) => release(e.clientY),
    onPointerCancel: () => release(null),
  };

  const moved = drag?.moved ?? 0;
  const drawer: Record<string, string | undefined> = {
    "--sheet-h": moved < 0 ? `min(${drag!.height - moved}px, ${FULL_HEIGHT})` : size === "full" ? FULL_HEIGHT : undefined,
    "--sheet-max": moved < 0 || size === "full" ? FULL_HEIGHT : undefined,
    transform: moved > 0 ? `translateY(${moved}px)` : undefined,
    transition: drag ? undefined : SPRING,
  };
  // Which way the drawer is being pulled, while it's held.
  const held: "up" | "down" | null = !drag ? null : moved < 0 ? "up" : "down";
  const justDragged = useCallback(() => dragged.current, []);
  return { size, setSize, held, ref, handle, drawer: drawer as React.CSSProperties, justDragged };
}

/** The bar at the top of a phone drawer, pulled up or down. Hidden from `sm` up. */
export function SheetHandle({ className = "", ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-sheet-handle=""
      aria-hidden
      {...props}
      className={`flex h-8 flex-none cursor-grab touch-none items-center justify-center sm:hidden ${className}`}
    >
      <span className="h-1.5 w-10 rounded-full bg-cal-ink-3/60" />
    </div>
  );
}

// The drawer's search and meal panels (Start here, Add a stop, Add a company visit, a meal, Hotel for this night,
// Change place) on a phone: the same drawer as a tapped visit (SelectionPanel), up from the bottom, as tall as
// it needs up to 70% of the screen, above the keyboard when it's up, with a handle to pull it up to the full
// height or down and away (useSheetDrag); a tap on the dimmed calendar above closes it too. From `sm` up the wrapper is display: contents, and the panel
// stays in the side drawer. The panel drops its own frame on a phone.
export default function PhoneSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const keyboard = useKeyboardInset();
  const drag = useSheetDrag({ onClose });

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-40 bg-black/40 sm:hidden" />
      <div
        ref={drag.ref}
        data-phone-sheet=""
        data-sheet-size={drag.size}
        style={{ "--kb": `${keyboard}px`, bottom: keyboard || undefined, ...drag.drawer } as React.CSSProperties}
        className="fixed inset-x-0 bottom-0 z-40 flex h-(--sheet-h) max-h-[var(--sheet-max,min(70dvh,calc(100dvh_-_var(--kb)_-_0.75rem)))] flex-col rounded-t-2xl border border-b-0 border-cal-border bg-cal-card text-base shadow-xl sm:contents"
      >
        <SheetHandle {...drag.handle} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:contents">{children}</div>
      </div>
    </>
  );
}

/**
 * A hotel or restaurant panel (Daniel, 2026-12-08: it opens at the mouse, like a visit's). On a phone the same
 * drawer as PhoneSheet; from `sm` up it floats beside the click that opened it (useOpenAtPointer), else in the
 * bottom-right corner, the calendar usable beside it. The panel inside brings its own frame.
 */
export function PointerSheet({ label, at, onClose, children }: { label: string; at?: { x: number; y: number } | null; onClose: () => void; children: React.ReactNode }) {
  const keyboard = useKeyboardInset();
  const drag = useSheetDrag({ onClose });
  const atPointer = useOpenAtPointer(drag.ref, at);

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-40 bg-black/40 sm:hidden" />
      <div
        ref={drag.ref}
        role="dialog"
        aria-label={label}
        data-phone-sheet=""
        data-sheet-size={drag.size}
        style={{ "--kb": `${keyboard}px`, ...drag.drawer, ...atPointer } as React.CSSProperties}
        className="fixed inset-x-0 bottom-(--kb) z-40 flex max-h-[var(--sheet-max,min(70dvh,calc(100dvh_-_var(--kb)_-_0.75rem)))] flex-col max-sm:h-(--sheet-h) rounded-t-2xl border border-b-0 border-cal-border bg-cal-card text-base shadow-xl sm:left-auto sm:right-4 sm:bottom-4 sm:max-h-[calc(100dvh-5rem)] sm:w-80 sm:rounded-xl sm:border-0 sm:bg-transparent sm:shadow-2xl lg:bottom-10"
      >
        <SheetHandle {...drag.handle} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:p-0">{children}</div>
      </div>
    </>
  );
}
