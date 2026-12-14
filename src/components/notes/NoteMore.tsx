"use client";

import { useEffect, useId, useRef, useState } from "react";
import { TAP, TONES, type NotesSurface } from "./tone";

// The writer's "More": a quiet button that opens a short menu (Delete this note, and what later tasks add). It closes
// on a pick, a tap outside and Escape; Escape here is its own, so the note screen behind it stays open.
export default function NoteMore({ surface, items }: { surface: NotesSurface; items: { label: string; danger?: boolean; onSelect(): void }[] }) {
  const tone = TONES[surface];
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (items.length === 0) return <></>;
  return (
    <div
      ref={box}
      className="relative"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        // Only the menu closes: the screen's own Escape listens on the document.
        e.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`rounded-md px-2.5 py-1.5 text-sm font-medium ${tone.ink2} ${TAP}`}
      >
        More
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label="More" className={`absolute right-0 top-full z-10 mt-1 min-w-44 rounded-lg border p-1 shadow-lg ${tone.line} ${tone.card}`}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={`block w-full rounded-md px-3 py-2 text-left text-sm ${item.danger ? tone.error : tone.ink} ${TAP}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
