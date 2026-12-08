"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDndContext } from "@dnd-kit/core";
import SupplierCard from "./SupplierCard";
import { useCanHover } from "./useCanHover";

const CARD_W = 260;
const GAP = 8;
// VisitPopover is `fixed right-4 w-80`: a pinned card stays left of it.
const PANEL_RESERVE = 320 + 16;

type Pos = { top: number; left: number };

// Staff only: shows the supplier card beside its child on hover or focus (after ~200 ms),
// or from an (i) button on touch screens. Never intercepts the pointer, so dragging and
// clicking the child work as before; the card is hidden while anything is being dragged.
export default function SupplierHover({
  companyId,
  tripKey,
  host,
  touchButton = false,
  pinned = false,
  hostSlot,
  children,
}: {
  companyId: string;
  tripKey: string;
  host: { name: string; role: string | null } | null;
  touchButton?: boolean;
  pinned?: boolean;
  hostSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const { active } = useDndContext();
  const dragging = active != null;
  const canHover = useCanHover();
  // Pinned (the visit is open): stays put and takes clicks, on screens that can hover.
  const stuck = pinned && canHover;

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const stuckRef = useRef(stuck);
  stuckRef.current = stuck;
  // Where the anchor put the card last (before refit moves it up), so unchanged measurements set nothing.
  const placed = useRef<Pos | null>(null);
  const close = useCallback(() => {
    clear();
    placed.current = null;
    setPos(null);
  }, [clear]);
  // Every close path except un-pinning and dragging goes through here.
  const dismiss = useCallback(() => {
    if (!stuckRef.current) close();
  }, [close]);
  const place = useCallback(() => {
    const el = wrap.current;
    const anchor = el?.firstElementChild ?? el;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const limit = window.innerWidth - GAP - (stuckRef.current ? PANEL_RESERVE : 0);
    let left = r.right + GAP;
    if (left + CARD_W > limit) left = Math.max(GAP, r.left - GAP - CARD_W);
    // The card's measured height keeps a re-place from undoing the fit (292 until it has been measured).
    const top = Math.max(GAP, Math.min(r.top, window.innerHeight - (cardRef.current?.offsetHeight || 292) - GAP));
    const was = placed.current;
    if (was && was.top === top && was.left === left) return;
    placed.current = { top, left };
    setPos({ top, left });
  }, []);
  const openSoon = useCallback(() => {
    clear();
    timer.current = setTimeout(place, 200);
  }, [clear, place]);

  // Keep the card's whole height inside the window: on open, and again whenever
  // its height changes (the numbers arriving make it taller).
  const refit = useCallback(() => {
    const h = cardRef.current?.offsetHeight;
    if (!h) return;
    setPos((p) => {
      if (!p) return p;
      const top = Math.max(GAP, Math.min(p.top, window.innerHeight - h - GAP));
      return top === p.top ? p : { ...p, top };
    });
  }, []);
  const isOpen = pos !== null;
  useLayoutEffect(() => {
    if (!isOpen) return;
    refit();
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(refit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, refit]);

  useEffect(() => clear, [clear]);
  useEffect(() => {
    if (dragging) dismiss();
  }, [dragging, dismiss]);

  // Pinned: show at once, follow the anchor on scroll and resize, close when un-pinned.
  useEffect(() => {
    if (!stuck) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      close();
    };
  }, [stuck, place, close]);

  // Pinned: after every render, follow the anchor (a drag or a refresh may have moved the visit).
  useLayoutEffect(() => {
    if (stuck && !dragging && pos) place();
  });

  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !wrap.current?.contains(e.target)) dismiss();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [pos, dismiss]);

  return (
    <div
      ref={wrap}
      className={touchButton ? "relative" : "contents"}
      onPointerEnter={(e) => e.pointerType !== "touch" && !dragging && openSoon()}
      onPointerLeave={(e) => e.pointerType !== "touch" && dismiss()}
      onFocus={(e) => {
        // Keyboard focus only: a tap focuses too, and must not open the card.
        let keyboard = false;
        try { keyboard = (e.target as Element).matches(":focus-visible"); } catch { /* old engines */ }
        if (keyboard && !dragging) openSoon();
      }}
      onBlur={(e) => {
        if (e.relatedTarget instanceof Node && wrap.current?.contains(e.relatedTarget)) return;
        dismiss();
      }}
    >
      {children}
      {touchButton && (
        <button
          type="button"
          data-supplier-info=""
          aria-label="Supplier details"
          onClick={() => (pos ? dismiss() : place())}
          className="absolute right-1 top-1 hidden h-6 w-6 place-items-center rounded-full text-xs text-accent [@media(hover:none)]:grid max-[600px]:right-2 max-[600px]:top-1/2 max-[600px]:-translate-y-1/2"
        >
          ⓘ
        </button>
      )}
      {pos && !dragging &&
        createPortal(
          <div ref={cardRef} data-supplier-info="" data-pinned-card={stuck ? "" : undefined} className={`fixed z-50 ${stuck ? "" : "pointer-events-none"}`} style={{ top: pos.top, left: pos.left, width: CARD_W }}>
            <div className={`shadow-xl rounded-xl ${stuck ? "max-h-[calc(100dvh-16px)] overflow-y-auto" : ""}`}>
              <SupplierCard companyId={companyId} tripKey={tripKey} host={host} hostPicker={stuck ? hostSlot : undefined} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
