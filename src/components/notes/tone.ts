// The Notes section sits on two surfaces: the staff calendar (cal-* tokens) and the trip page (it-* tokens).
// Every class is written out in full so Tailwind finds it.
export type NotesSurface = "calendar" | "trip";

export interface Tone {
  ink: string;
  ink2: string;
  dim: string;
  faint: string;
  line: string;
  field: string;
  card: string;
  panel: string;
  chip: string;
  error: string;
  primary: string;
  secondary: string;
  pressed: string;
  focus: string;
  placeholder: string;
  /** The editor's toolbar stays at the top of the note screen's body while a long note scrolls under it. */
  stick: string;
  /** Behind highlighted text. */
  highlight: string;
  /** The same colour as a patch (the toolbar's Highlight button). */
  swatch: string;
  /** The line that shows where a dragged section will land. */
  dropLine: string;
}

export const TONES: Record<NotesSurface, Tone> = {
  calendar: {
    ink: "text-cal-ink",
    ink2: "text-cal-ink-2",
    dim: "text-cal-ink-3",
    faint: "text-cal-faint",
    line: "border-cal-line",
    field: "border-cal-field-line bg-cal-card text-cal-ink",
    card: "bg-cal-card",
    panel: "bg-cal-panel",
    chip: "bg-cal-chip text-cal-ink-2",
    error: "text-cal-error-ink",
    primary: "bg-brand text-white",
    secondary: "border border-cal-field-line text-cal-ink-2",
    pressed: "aria-pressed:bg-cal-chip aria-pressed:text-cal-ink",
    focus: "focus-within:border-cal-ink-3",
    placeholder: "[&_p.is-editor-empty:first-child]:before:text-cal-faint",
    stick: "top-0 bg-cal-card",
    // One highlighter colour on both surfaces: it-review is too dark in dark mode, and cal-meal too faint.
    highlight: "[&_mark]:bg-it-today-ring [&_mark]:text-inherit",
    swatch: "bg-it-today-ring",
    dropLine: "bg-cal-ink-2",
  },
  trip: {
    ink: "text-it-ink",
    ink2: "text-it-ink-2",
    dim: "text-it-dim",
    faint: "text-it-faint",
    line: "border-it-line",
    field: "border-it-line bg-it-field text-it-ink",
    card: "bg-it-card",
    panel: "bg-it-night",
    chip: "bg-it-chip text-it-chip-ink",
    error: "text-it-no",
    primary: "bg-it-btn text-white hover:bg-it-btn-hover",
    secondary: "border border-it-line text-it-ink-2",
    pressed: "aria-pressed:bg-it-chip aria-pressed:text-it-chip-ink",
    focus: "focus-within:border-it-dim",
    placeholder: "[&_p.is-editor-empty:first-child]:before:text-it-faint",
    stick: "top-0 bg-it-field",
    highlight: "[&_mark]:bg-it-today-ring [&_mark]:text-inherit",
    swatch: "bg-it-today-ring",
    dropLine: "bg-it-ink-2",
  },
};

/** Tap targets on touch screens. */
export const TAP = "[@media(hover:none)]:min-h-11";

/** 16px text in fields on touch screens, so iOS doesn't zoom the page when one is tapped. */
export const NO_ZOOM = "[@media(hover:none)]:text-base";

/** The writing box on the note screen: it takes the height the page column has left, and never less than half the screen. */
export const FILL = "flex min-h-[50dvh] flex-1 flex-col";
