// The top bar's line about the note being written: where it stands, in the words the writer needs. Nothing for a
// note that hasn't been touched or has nothing in it.
import type { SaveStatus } from "@/lib/notes/use-note-session";
import { TAP, TONES, type NotesSurface } from "./tone";

/** What the writer calls this device. iPadOS Safari reports itself as a Mac, so touch gives it away. */
export function deviceName(): string {
  if (typeof navigator === "undefined") return "computer";
  const ua = navigator.userAgent ?? "";
  if (/iPhone|iPod/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/.test(ua) && /Mobile/.test(ua)) return "phone";
  return "computer";
}

/**
 * A line that needs the writer's answer (a conflict's two choices) or reading in full (a refusal's reason): it has its
 * own row under the top bar, where it can wrap. The others are short and stay in the bar.
 */
export function needsAnswer(status: SaveStatus): boolean {
  return status === "conflict" || status === "refused";
}

// The short lines give way first when the bar is tight: cut off with an ellipsis, never pushing Done off the screen.
const SHORT = "block truncate text-xs";

export default function SaveState({
  status,
  message,
  surface,
  onKeepMine,
  onLoadTheirs,
}: {
  status: SaveStatus;
  message: string | null;
  surface: NotesSurface;
  onKeepMine(): void;
  onLoadTheirs(): void;
}) {
  const t = TONES[surface];
  switch (status) {
    case "idle":
    case "empty":
      return null;
    case "saving":
      return <span className={`${SHORT} ${t.dim}`}>Saving…</span>;
    case "saved":
      return <span className={`${SHORT} ${t.dim}`}>Saved</span>;
    case "on-device":
      return <span className={`${SHORT} ${t.dim}`}>Saved on this {deviceName()} · uploads when there&apos;s signal</span>;
    case "not-kept":
      return <span className={`${SHORT} ${t.error}`}>Not saved yet · no signal</span>;
    case "refused":
      return (
        <span role="alert" className={`text-xs ${t.error}`}>
          {message}
        </span>
      );
    case "conflict":
      return (
        <span className={`flex flex-wrap items-center gap-2 text-xs ${t.ink2}`}>
          This note was changed on another device.
          <button type="button" onClick={onLoadTheirs} className={`rounded-md px-2 py-1 ${t.secondary} ${TAP}`}>
            Load that version
          </button>
          <button type="button" onClick={onKeepMine} className={`rounded-md px-2 py-1 ${t.secondary} ${TAP}`}>
            Keep mine
          </button>
        </span>
      );
  }
}
