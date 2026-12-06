"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type MenuEntry = { label: string; onSelect: () => void };

const MARGIN = 8;

// A phone: the menu sits in the middle of the screen, where a thumb reaches it, not at the finger.
const isPhone = () => typeof window.matchMedia === "function" && window.matchMedia("(max-width: 639px)")?.matches === true;

// Staff only: a right-click / long-press menu, portalled to the body and kept inside the window. On a phone it
// opens in the middle of the screen over a dimmed page, headed with what it's for; a tap on the page closes it.
export default function ContextMenu({
  x,
  y,
  label,
  entries,
  onClose,
}: {
  x: number;
  y: number;
  label: string;
  entries: MenuEntry[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const previous = useRef<Element | null>(null);
  const [phone] = useState(isPhone);
  const [pos, setPos] = useState({ left: x, top: y });

  const close = useCallback(() => {
    onClose();
    if (previous.current instanceof HTMLElement) previous.current.focus();
  }, [onClose]);

  useLayoutEffect(() => {
    const el = ref.current;
    const w = el?.offsetWidth ?? 0;
    const h = el?.offsetHeight ?? 0;
    if (phone) return setPos({ left: Math.max(MARGIN, (window.innerWidth - w) / 2), top: Math.max(MARGIN, (window.innerHeight - h) / 2) });
    setPos({
      left: Math.max(MARGIN, Math.min(x, window.innerWidth - w - MARGIN)),
      top: Math.max(MARGIN, Math.min(y, window.innerHeight - h - MARGIN)),
    });
  }, [x, y, phone]);

  useEffect(() => {
    previous.current = document.activeElement;
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, []);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      // The dimmed page closes the menu on its click, so the tap doesn't land on the calendar under it.
      if (e.target instanceof Node && !ref.current?.contains(e.target) && !backdrop.current?.contains(e.target)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") {
        if (e.key === "Tab") e.preventDefault();
        close();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [close]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (at + 1) % items.length;
    else if (e.key === "ArrowUp") next = (at - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    items[next].focus();
  };

  return createPortal(
    <>
    {phone && <div ref={backdrop} aria-hidden data-menu-backdrop onClick={close} className="fixed inset-0 z-50 bg-black/40" />}
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      data-centred={phone ? "" : undefined}
      onKeyDown={onMenuKey}
      className={`fixed z-50 rounded-xl border border-cal-border bg-cal-card py-1 shadow-xl ${phone ? "w-[min(20rem,calc(100vw-2rem))]" : "min-w-48"}`}
      style={{ left: pos.left, top: pos.top }}
    >
      {phone && <p className="border-b border-cal-line px-4 pb-2 pt-2.5 text-sm font-semibold text-cal-ink-2">{label}</p>}
      {entries.map((en) => (
        <button
          key={en.label}
          type="button"
          role="menuitem"
          onClick={() => {
            close();
            en.onSelect();
          }}
          className={`block w-full text-left text-cal-ink hover:bg-cal-chip focus:bg-cal-chip focus:outline-none [@media(hover:none)]:min-h-11 ${phone ? "px-4 py-3 text-base" : "px-3 py-2 text-sm"}`}
        >
          {en.label}
        </button>
      ))}
    </div>
    </>,
    document.body,
  );
}
