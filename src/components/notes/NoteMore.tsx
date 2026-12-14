"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import { TAP, TONES, type NotesSurface } from "./tone";

export interface MoreItem {
  label: string;
  danger?: boolean;
  /** A ticked or unticked item (Share with host); a menuitemcheckbox, or with `radio` a menuitemradio (the note types). */
  checked?: boolean;
  radio?: boolean;
  /** A small label above this item, where a group starts. */
  heading?: string;
  onSelect(): void;
}

// The writer's "More": a quiet button that opens a short menu (Delete this note, and what later tasks add). It closes
// on a pick, a tap outside and Escape; Escape here is its own, so the note screen behind it stays open.
export default function NoteMore({ surface, items }: { surface: NotesSurface; items: MoreItem[] }) {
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
        <div id={menuId} role="menu" aria-label="More" className={`absolute right-0 top-full z-30 mt-1 max-h-[70dvh] min-w-44 overflow-y-auto rounded-lg border p-1 shadow-lg ${tone.line} ${tone.card}`}>
          {items.map((item) => (
            <Fragment key={item.label}>
              {item.heading && <p className={`px-3 pb-0.5 pt-2 text-[11px] font-semibold uppercase tracking-wide ${tone.dim}`}>{item.heading}</p>}
              <button
                type="button"
                role={item.checked === undefined ? "menuitem" : item.radio ? "menuitemradio" : "menuitemcheckbox"}
                aria-checked={item.checked}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
                className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${item.danger ? tone.error : tone.ink} ${TAP}`}
              >
                {item.checked !== undefined && (
                  <span aria-hidden="true" className="w-4 flex-none text-center">
                    {item.checked ? "✓" : ""}
                  </span>
                )}
                {item.label}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
