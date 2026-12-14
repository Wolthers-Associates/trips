"use client";

import { TEMPLATES } from "@/lib/notes/templates";
import { useMenu } from "./useMenu";
import { TAP, TONES, type NotesSurface } from "./tone";

// The note's type, in the writer's top bar: the button reads the type's name (or "Note type"), and the menu lists the
// seven types with the current one ticked. Picking is the caller's to do: it fills an empty note, or adds only the
// sections a written one lacks.
export default function NoteTypeMenu({
  value,
  surface,
  onPick,
  disabled = false,
}: {
  value: string | null;
  surface: NotesSurface;
  onPick(id: string): void;
  disabled?: boolean;
}) {
  const tone = TONES[surface];
  const { open, setOpen, button, menuId, boxProps } = useMenu();
  const current = TEMPLATES.find((t) => t.id === value);
  return (
    <div {...boxProps} className="relative">
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`max-w-48 truncate rounded-md px-2.5 py-1.5 text-sm font-medium disabled:opacity-50 ${tone.secondary} ${TAP}`}
      >
        {current?.name ?? "Note type"}
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label="Note type" className={`absolute right-0 top-full z-30 mt-1 min-w-56 rounded-lg border p-1 shadow-lg ${tone.line} ${tone.card}`}>
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="menuitemradio"
              aria-checked={t.id === value}
              onClick={() => {
                setOpen(false);
                onPick(t.id);
              }}
              className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${tone.ink} ${TAP}`}
            >
              <span aria-hidden="true" className="w-4 flex-none text-center">
                {t.id === value ? "✓" : ""}
              </span>
              {t.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
