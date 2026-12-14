"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

/**
 * What the note screen's small menus share (as NoteMore has it): closes on a tap outside and on Escape, and Escape
 * is the menu's own, so the note screen behind it stays open. Spread `boxProps` on the element holding button and menu.
 */
export function useMenu() {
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

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    // Only the menu closes: the screen's own Escape listens on the document.
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    setOpen(false);
    button.current?.focus();
  };

  return { open, setOpen, button, menuId, boxProps: { ref: box, onKeyDown } };
}
