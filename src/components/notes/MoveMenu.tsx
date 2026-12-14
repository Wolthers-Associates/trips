"use client";

import { useEffect, useState } from "react";
import { useMenu } from "./useMenu";
import { TAP, TONES, type NotesSurface } from "./tone";

// A section's small menu: Move up and Move down, the ones that don't go past an end. It is how a section moves on a
// touch screen and without a mouse. `fixed` places the menu from the button's spot on the screen, for a button inside
// a row that scrolls sideways (which would cut an ordinary dropdown off).
export default function MoveMenu({
  surface,
  label,
  canUp,
  canDown,
  onMove,
  fixed = false,
  className,
  children,
}: {
  surface: NotesSurface;
  /** The button's accessible name. */
  label: string;
  canUp: boolean;
  canDown: boolean;
  /** Where the section goes from here: -1 (up) or 1 (down). */
  onMove(step: -1 | 1): void;
  fixed?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const tone = TONES[surface];
  const { open, setOpen, button, menuId, boxProps } = useMenu();
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);

  // A fixed menu doesn't follow a row that scrolls: it closes instead.
  useEffect(() => {
    if (!open || !fixed) return;
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    return () => window.removeEventListener("scroll", close, true);
  }, [open, fixed, setOpen]);

  if (!canUp && !canDown) return <></>;
  const items: { name: string; step: -1 | 1 }[] = [];
  if (canUp) items.push({ name: "Move up", step: -1 });
  if (canDown) items.push({ name: "Move down", step: 1 });
  return (
    <div {...boxProps} className={fixed ? "flex-none" : "relative flex-none"}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          const r = button.current?.getBoundingClientRect();
          if (r) setAt({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 168)) });
          setOpen((o) => !o);
        }}
        className={className ?? `grid h-8 min-w-8 place-items-center rounded-md ${tone.ink2} ${TAP} [@media(hover:none)]:min-w-11`}
      >
        {children ?? <span aria-hidden="true">⋯</span>}
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          style={fixed && at ? { top: at.top, left: at.left } : undefined}
          className={`z-30 min-w-40 rounded-lg border p-1 shadow-lg ${fixed ? "fixed" : "absolute right-0 top-full mt-1"} ${tone.line} ${tone.card}`}
        >
          {items.map((i) => (
            <button
              key={i.name}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onMove(i.step);
              }}
              className={`block w-full rounded-md px-3 py-2 text-left text-sm ${tone.ink} ${TAP}`}
            >
              {i.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
