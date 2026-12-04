"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDndContext } from "@dnd-kit/core";
import SupplierCard from "./SupplierCard";

const CARD_W = 260;
const GAP = 8;

type Pos = { top: number; left: number };

// Staff only: shows the supplier card beside its child on hover or focus (after ~200 ms),
// or from an (i) button on touch screens. Never intercepts the pointer, so dragging and
// clicking the child work as before; the card is hidden while anything is being dragged.
export default function SupplierHover({
  companyId,
  tripKey,
  host,
  touchButton = false,
  children,
}: {
  companyId: string;
  tripKey: string;
  host: { name: string; role: string | null } | null;
  touchButton?: boolean;
  children: React.ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pos, setPos] = useState<Pos | null>(null);
  const { active } = useDndContext();
  const dragging = active != null;

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const close = useCallback(() => {
    clear();
    setPos(null);
  }, [clear]);
  const place = useCallback(() => {
    const el = wrap.current;
    const anchor = el?.firstElementChild ?? el;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    let left = r.right + GAP;
    if (left + CARD_W > window.innerWidth - GAP) left = Math.max(GAP, r.left - GAP - CARD_W);
    const top = Math.max(GAP, Math.min(r.top, window.innerHeight - 300));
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
    if (dragging) close();
  }, [dragging, close]);

  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    const onDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !wrap.current?.contains(e.target)) close();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [pos, close]);

  return (
    <div
      ref={wrap}
      className={touchButton ? "relative" : "contents"}
      onPointerEnter={(e) => e.pointerType !== "touch" && !dragging && openSoon()}
      onPointerLeave={(e) => e.pointerType !== "touch" && close()}
      onFocus={(e) => {
        // Keyboard focus only: a tap focuses too, and must not open the card.
        let keyboard = false;
        try { keyboard = (e.target as Element).matches(":focus-visible"); } catch { /* old engines */ }
        if (keyboard && !dragging) openSoon();
      }}
      onBlur={(e) => {
        if (e.relatedTarget instanceof Node && wrap.current?.contains(e.relatedTarget)) return;
        close();
      }}
    >
      {children}
      {touchButton && (
        <button
          type="button"
          data-supplier-info=""
          aria-label="Supplier details"
          onClick={() => (pos ? close() : place())}
          className="absolute right-1 top-1 hidden h-6 w-6 place-items-center rounded-full text-xs text-[#2D5A47] [@media(hover:none)]:grid"
        >
          ⓘ
        </button>
      )}
      {pos && !dragging &&
        createPortal(
          <div ref={cardRef} className="pointer-events-none fixed z-50" style={{ top: pos.top, left: pos.left, width: CARD_W }}>
            <div className="shadow-xl rounded-xl">
              <SupplierCard companyId={companyId} tripKey={tripKey} host={host} />
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
