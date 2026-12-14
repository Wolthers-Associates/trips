"use client";

import { formatNoteTime } from "@/lib/notes/format";
import type { VisitNote } from "@/lib/notes/types";
import { TAP, TONES, type NotesSurface } from "./tone";

/** The first line of the note that has something on it. */
function firstLine(text: string): string {
  return text.split("\n").find((l) => l.trim() !== "")?.trim() ?? "";
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

// One note in the list, as one button: who wrote it and when, its first line, what it holds besides text, and
// whether it is shared with the host. Opening it is the caller's: the writer for a note you can edit, a reader for the rest.
export default function NoteRow({
  note,
  surface,
  timeZone,
  waitingHere,
  onOpen,
}: {
  note: VisitNote;
  surface: NotesSurface;
  timeZone: string;
  /** This device still has something of the note to send. */
  waitingHere: boolean;
  onOpen: () => void;
}) {
  const tone = TONES[surface];
  const time = formatNoteTime(note.createdAt, timeZone);
  const line = firstLine(note.text);
  const media = [note.photos.length > 0 ? count(note.photos.length, "photo") : null, note.recordings.length > 0 ? count(note.recordings.length, "recording") : null].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      aria-label={`Note by ${note.authorName}, ${time}`}
      onClick={onOpen}
      className={`block w-full rounded-lg border p-2.5 text-left ${tone.line} ${TAP}`}
    >
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className={`font-semibold ${tone.ink}`}>{note.authorName}</span>
        <time dateTime={note.createdAt} className={tone.dim}>
          {time}
        </time>
        {note.shareWithHost && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tone.chip}`}>Shared with host</span>}
        {waitingHere && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tone.chip}`}>Waiting to upload</span>}
      </span>
      <span className={`mt-1 block truncate text-sm ${line ? tone.ink : tone.dim}`}>{line || "Photos and recordings only"}</span>
      {media && <span className={`mt-0.5 block text-xs ${tone.dim}`}>{media}</span>}
    </button>
  );
}
