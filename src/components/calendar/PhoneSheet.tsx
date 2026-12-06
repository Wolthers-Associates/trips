"use client";

import { useEffect, useRef, useState } from "react";

/** How far down the handle has to be pulled to close the drawer. */
export const CLOSE_DRAG_PX = 80;

/**
 * How much of the bottom of the page the on-screen keyboard covers: iOS Safari lays the keyboard over the
 * page without shrinking it, so a drawer fixed to the bottom would sit under it. 0 without a keyboard, and
 * where visualViewport doesn't exist.
 */
function useKeyboardInset(): number {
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

// The drawer's search and lunch panels (Add a stop, Add a company visit, Lunch, Hotel for this night, Change
// place) on a phone: a drawer over the bottom half of the screen, above the keyboard when it's up, with a
// handle to pull it down and away; a tap on the dimmed calendar above closes it too. From `sm` up the wrapper
// is display: contents, and the panel stays in the side drawer. The panel drops its own frame on a phone.
export default function PhoneSheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const keyboard = useKeyboardInset();
  // How far the handle has been pulled down, while it's held.
  const [pulled, setPulled] = useState<number | null>(null);
  const from = useRef<number | null>(null);

  function release(y: number | null) {
    const moved = from.current === null || y === null ? 0 : y - from.current;
    from.current = null;
    setPulled(null);
    if (moved > CLOSE_DRAG_PX) onClose();
  }

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-40 bg-black/40 sm:hidden" />
      <div
        data-phone-sheet=""
        style={{
          bottom: keyboard || undefined,
          transform: pulled ? `translateY(${pulled}px)` : undefined,
          transition: pulled === null ? "transform 150ms ease-out" : undefined,
        }}
        className="fixed inset-x-0 bottom-0 z-40 flex h-[50dvh] flex-col rounded-t-2xl border border-b-0 border-cal-border bg-cal-panel shadow-xl sm:contents"
      >
        <div
          data-sheet-handle=""
          aria-hidden
          onPointerDown={(e) => {
            from.current = e.clientY;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setPulled(0);
          }}
          onPointerMove={(e) => {
            if (from.current !== null) setPulled(Math.max(0, e.clientY - from.current));
          }}
          onPointerUp={(e) => release(e.clientY)}
          onPointerCancel={() => release(null)}
          className="flex h-8 flex-none cursor-grab touch-none items-center justify-center sm:hidden"
        >
          <span className="h-1.5 w-10 rounded-full bg-cal-ink-3/60" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-16 sm:contents">{children}</div>
      </div>
    </>
  );
}
