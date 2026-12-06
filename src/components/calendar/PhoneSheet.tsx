"use client";

import { useEffect, useRef, useState } from "react";

/** How far down the handle has to be pulled to close the drawer. */
export const CLOSE_DRAG_PX = 80;

/**
 * How much of the bottom of the page the on-screen keyboard covers: iOS Safari lays the keyboard over the
 * page without shrinking it, so a drawer fixed to the bottom would sit under it. 0 without a keyboard, and
 * where visualViewport doesn't exist.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const measure = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    measure();
    vv.addEventListener("resize", measure);
    vv.addEventListener("scroll", measure);
    return () => {
      vv.removeEventListener("resize", measure);
      vv.removeEventListener("scroll", measure);
    };
  }, []);
  return inset;
}

/**
 * A phone drawer's pull-down handle: `handle` goes on the handle, `drawer` on the drawer, which follows the
 * finger down (never up) and springs back, or closes once pulled past CLOSE_DRAG_PX.
 */
export function usePullToClose(onClose: () => void) {
  // How far the handle has been pulled down, while it's held.
  const [pulled, setPulled] = useState<number | null>(null);
  const from = useRef<number | null>(null);

  function release(y: number | null) {
    const moved = from.current === null || y === null ? 0 : y - from.current;
    from.current = null;
    setPulled(null);
    if (moved > CLOSE_DRAG_PX) onClose();
  }

  const handle: React.HTMLAttributes<HTMLDivElement> = {
    onPointerDown: (e) => {
      from.current = e.clientY;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setPulled(0);
    },
    onPointerMove: (e) => {
      if (from.current !== null) setPulled(Math.max(0, e.clientY - from.current));
    },
    onPointerUp: (e) => release(e.clientY),
    onPointerCancel: () => release(null),
  };
  const drawer: React.CSSProperties = {
    transform: pulled ? `translateY(${pulled}px)` : undefined,
    transition: pulled === null ? "transform 150ms ease-out" : undefined,
  };
  return { handle, drawer };
}

/** The bar at the top of a phone drawer, pulled down to close it. Hidden from `sm` up. */
export function SheetHandle(props: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-sheet-handle=""
      aria-hidden
      {...props}
      className="flex h-8 flex-none cursor-grab touch-none items-center justify-center sm:hidden"
    >
      <span className="h-1.5 w-10 rounded-full bg-cal-ink-3/60" />
    </div>
  );
}

// The drawer's search and lunch panels (Start here, Add a stop, Add a company visit, Lunch, Hotel for this night,
// Change place) on a phone: the same drawer as a tapped visit (SelectionPanel), up from the bottom, as tall as
// it needs up to 70% of the screen, above the keyboard when it's up, with a handle to pull it down and away; a
// tap on the dimmed calendar above closes it too. From `sm` up the wrapper is display: contents, and the panel
// stays in the side drawer. The panel drops its own frame on a phone.
export default function PhoneSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const keyboard = useKeyboardInset();
  const pull = usePullToClose(onClose);

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-40 bg-black/40 sm:hidden" />
      <div
        data-phone-sheet=""
        style={{ "--kb": `${keyboard}px`, bottom: keyboard || undefined, ...pull.drawer } as React.CSSProperties}
        className="fixed inset-x-0 bottom-0 z-40 flex max-h-[min(70dvh,calc(100dvh_-_var(--kb)_-_0.75rem))] flex-col rounded-t-2xl border border-b-0 border-cal-border bg-cal-card text-base shadow-xl sm:contents"
      >
        <SheetHandle {...pull.handle} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(2rem,env(safe-area-inset-bottom))] sm:contents">{children}</div>
      </div>
    </>
  );
}
