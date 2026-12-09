"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

// Where the pointer last went down, anywhere on the page: the click that opens a panel (a block, or Edit in its
// menu) comes just before the panel mounts, so the panel can open beside it.
let last: { x: number; y: number; at: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (last = { x: e.clientX, y: e.clientY, at: Date.now() }), { capture: true });
}

/** A click this recent opened the panel; an older one (a keyboard open, a slow save) leaves it in its corner. */
const FRESH_MS = 2000;
const GAP = 12;
const EDGE = 16;
/** From `sm` up the panel floats; below, it's the phone's bottom sheet and stays put. */
const FLOATS = "(min-width: 640px)";

/** Where a `w`×`h` panel goes beside a click at (x, y) on a `vw`×`vh` screen: right of it, else left, kept on screen. */
export function besidePointer(x: number, y: number, w: number, h: number, vw: number, vh: number): { left: number; top: number } {
  const right = x + GAP;
  const left = right + w <= vw - EDGE ? right : x - GAP - w;
  return {
    left: Math.max(EDGE, Math.min(left, vw - w - EDGE)),
    top: Math.max(EDGE, Math.min(y - 24, vh - h - EDGE)),
  };
}

type Box = { left: number; top: number; right: number; bottom: number };

/**
 * Moves a `w`×`h` panel at `at` off a card it would cover (an open visit's supplier card, pinned beside the
 * visit): to the card's right, else left of both the card and the click.
 */
export function clearOf(at: { left: number; top: number }, w: number, h: number, card: Box, x: number, vw: number): { left: number; top: number } {
  const covers = at.left < card.right && at.left + w > card.left && at.top < card.bottom && at.top + h > card.top;
  if (!covers) return at;
  const right = card.right + GAP;
  if (right + w <= vw - EDGE) return { ...at, left: right };
  return { ...at, left: Math.max(EDGE, Math.min(x, card.left) - GAP - w) };
}

/**
 * A floating panel's position next to the click that opened it (Daniel, 2026-12-08: edit opens where the mouse
 * is), kept on screen as the panel grows or the window changes. Undefined on a phone, or when no click opened
 * it: the panel keeps its own corner.
 */
export function useOpenAtPointer(ref: RefObject<HTMLElement | null>, at?: { x: number; y: number } | null): React.CSSProperties | undefined {
  // `at`: the click that asked for the panel, when it opens only after a save (Dinner here, then the restaurants).
  const [anchor] = useState(() => {
    if (typeof window.matchMedia !== "function" || !window.matchMedia(FLOATS).matches) return null;
    if (at) return at;
    if (!last || Date.now() - last.at > FRESH_MS) return null;
    return { x: last.x, y: last.y };
  });
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!anchor || !el) return;
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(() => place()) : null;
    let watched: Element | null = null;
    const place = () => {
      // Narrowed to a phone's width (a window resized, a tablet turned): back to the bottom sheet.
      if (!window.matchMedia(FLOATS).matches) return setPos(null);
      const r = el.getBoundingClientRect();
      let next = besidePointer(anchor.x, anchor.y, r.width, r.height, window.innerWidth, window.innerHeight);
      // An open visit pins its supplier card beside it, a layer above: keep clear of it. Only the pinned card:
      // every supplier row has a (hidden) details button with data-supplier-info too.
      const card = document.querySelector("[data-pinned-card]");
      if (card) {
        if (card !== watched) watch?.observe((watched = card));
        next = clearOf(next, r.width, r.height, card.getBoundingClientRect(), anchor.x, window.innerWidth);
      }
      setPos((p) => (p && p.left === next.left && p.top === next.top ? p : next));
    };
    place();
    watch?.observe(el);
    // The card opens just after the panel does, once the visit shows as open.
    const frame = requestAnimationFrame(place);
    const later = setTimeout(place, 300);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(later);
      watch?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor, ref]);

  return pos ? { left: pos.left, top: pos.top, right: "auto", bottom: "auto" } : undefined;
}
