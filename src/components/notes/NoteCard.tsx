"use client";

import { useState, type ReactNode } from "react";
import { deleteVisitNoteAction } from "@/app/trips/[key]/note-actions";
import type { VisitNote } from "@/lib/notes/types";
import LazyNoteEditor from "./LazyNoteEditor";
import NotePhotos, { COPY } from "./NotePhotos";
import NoteRecordings from "./NoteRecordings";
import { TAP, TONES, type NotesSurface } from "./tone";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "8 Jul 2027, 06:30" on the trip's clock, so the server and the browser print the same. */
export function formatNoteTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = (zone: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
        .formatToParts(date)
        .map((p) => [p.type, p.value]),
    );
  let p: Record<string, string>;
  try {
    p = parts(timeZone);
  } catch {
    p = parts("America/Sao_Paulo");
  }
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]} ${p.year}, ${p.hour}:${p.minute}`;
}

/** Delete's question, naming what goes with the note. */
export function deletePrompt(photos: boolean, recordings: boolean): string {
  if (photos && recordings) return "Delete this note, its photos and recordings?";
  if (recordings) return "Delete this note and its recordings?";
  if (photos) return "Delete this note and its photos?";
  return "Delete this note?";
}

// One note in the list: who wrote it and when, its text (read-only, through the editor once it has loaded; plain
// text until then), its photos, its recordings, and whatever the list adds under them (the staff crop estimate box).
export default function NoteCard({
  note,
  surface,
  timeZone,
  onEdit,
  beforeDelete,
  recordingsHere = false,
  onDeleted,
  onChanged,
  onLinksExpired,
  children,
}: {
  note: VisitNote;
  surface: NotesSurface;
  timeZone: string;
  onEdit: () => void;
  /** Once Delete is confirmed, before the server is asked: this phone's waiting parts of the note go first. */
  beforeDelete?: () => Promise<void>;
  /** This phone has recordings of the note still waiting to upload: Delete takes them too. */
  recordingsHere?: boolean;
  onDeleted: (noteId: string) => void;
  onChanged: () => void;
  /** A photo's or recording's link no longer loads: reload the notes with fresh links. */
  onLinksExpired?: () => void;
  children?: ReactNode;
}) {
  const tone = TONES[surface];
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm(deletePrompt(note.photos.length > 0, note.recordings.length > 0 || recordingsHere))) return;
    setDeleting(true);
    setError(null);
    try {
      await beforeDelete?.();
      const res = await deleteVisitNoteAction(note.id);
      if (!res.ok) return setError(res.error);
      onDeleted(note.id);
    } catch {
      setError(COPY.offline);
    } finally {
      setDeleting(false);
    }
  }

  const action = `rounded-md px-2 py-1 text-xs font-medium ${tone.dim} ${TAP}`;
  return (
    <article aria-label={`Note by ${note.authorName}`} className={`rounded-lg border p-2.5 ${tone.line}`}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className={`font-semibold ${tone.ink}`}>{note.authorName}</span>
        <time dateTime={note.createdAt} className={tone.dim}>
          {formatNoteTime(note.createdAt, timeZone)}
        </time>
        {note.shareWithHost && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tone.chip}`}>Shared with host</span>}
      </header>
      {note.text.trim() !== "" && (
        <div className="mt-1.5">
          <LazyNoteEditor value={note.content} editable={false} surface={surface} />
        </div>
      )}
      {note.photos.length > 0 && (
        <NotePhotos
          noteId={note.id}
          photos={note.photos}
          canEdit={false}
          canRetry={note.canDelete}
          surface={surface}
          onChanged={onChanged}
          onLinksExpired={onLinksExpired}
        />
      )}
      {note.recordings.length > 0 && (
        <div className="mt-2">
          <NoteRecordings
            recordings={note.recordings}
            waiting={[]}
            canEdit={false}
            canRetry={note.canDelete}
            noteId={note.id}
            surface={surface}
            timeZone={timeZone}
            onChanged={onChanged}
            onLinksExpired={onLinksExpired}
          />
        </div>
      )}
      {children}
      {(note.canEdit || note.canDelete) && (
        <div className="-mx-2 mt-1 flex gap-1">
          {note.canEdit && (
            <button type="button" onClick={onEdit} className={action}>
              Edit
            </button>
          )}
          {note.canDelete && (
            <button type="button" disabled={deleting} onClick={() => void remove()} className={`${action} disabled:opacity-50`}>
              {deleting ? "Deleting…" : "Delete"}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className={`mt-1 text-xs ${tone.error}`}>
          {error}
        </p>
      )}
    </article>
  );
}
