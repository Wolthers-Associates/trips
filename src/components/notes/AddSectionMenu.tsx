"use client";

import { SECTION_KINDS, type SectionKind } from "@/lib/notes/section-kinds";
import { useMenu } from "./useMenu";
import { TAP, TONES, type NotesSurface } from "./tone";

// "Add section": the kinds a note can grow by. Staff-only kinds (Crop estimate) are not shown to anyone else. What a
// pick does is the caller's: a kind with blocks goes into the note, one without opens its panel.
export default function AddSectionMenu({
  surface,
  staff,
  onAdd,
  compact = false,
  disabled = false,
}: {
  surface: NotesSurface;
  staff: boolean;
  onAdd(kind: SectionKind): void;
  /** A "+" (the chips row's end) instead of the words (under the section list). */
  compact?: boolean;
  disabled?: boolean;
}) {
  const tone = TONES[surface];
  const { open, setOpen, button, menuId, boxProps } = useMenu();
  return (
    <div {...boxProps} className="relative">
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-label="Add section"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={
          compact
            ? `grid min-h-11 min-w-11 place-items-center rounded-full text-lg font-medium leading-none disabled:opacity-50 ${tone.secondary}`
            : `rounded-md px-2.5 py-1.5 text-sm font-medium disabled:opacity-50 ${tone.secondary} ${TAP}`
        }
      >
        {compact ? "+" : "+ Add section"}
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label="Add section" className={`absolute top-full z-30 mt-1 min-w-48 rounded-lg border p-1 shadow-lg ${compact ? "right-0" : "left-0"} ${tone.line} ${tone.card}`}>
          {SECTION_KINDS.filter((k) => staff || !k.staffOnly).map((k) => (
            <button
              key={k.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onAdd(k);
              }}
              className={`block w-full rounded-md px-3 py-2 text-left text-sm ${tone.ink} ${TAP}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
