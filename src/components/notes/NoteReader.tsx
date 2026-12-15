"use client";

import { useMemo, useRef, useState } from "react";
import { sectionsOf } from "@/lib/notes/sections";
import { deletePrompt, formatNoteTime } from "@/lib/notes/format";
import type { VisitNote } from "@/lib/notes/types";
import CropEstimateBox, { addedDay, cropOffered } from "./CropEstimateBox";
import { deleteNoteEverywhere } from "./delete-note";
import LazyNoteEditor from "./LazyNoteEditor";
import type { NoteEditorHandle } from "./NoteEditor";
import NoteMore from "./NoteMore";
import NotePhotos, { COPY } from "./NotePhotos";
import NoteRecordings from "./NoteRecordings";
import NoteScreen from "./NoteScreen";
import SectionChips from "./SectionChips";
import SectionList from "./SectionList";
import { TAP, TONES, type NotesSurface } from "./tone";
import { useWide } from "./useWide";

// A note read on the note screen, which the row of a note you can't edit opens (one you can opens in the writer; Edit
// is for one that became yours to edit while it was open): the company and the visit's time with who wrote it, Edit for
// whoever may, and More (Crop estimate for staff, Delete for whoever may). Below: the note as it was saved, its photos
// and its recordings. What this device has typed and not sent yet is the writer's to show, so this reads the server's
// note. The crop estimate box opens in a panel at the top of the body, on any note; staff only (no `crop`, no box).
export default function NoteReader({
  note,
  visit,
  surface,
  timeZone,
  crop,
  draftOwner,
  recordingsHere = false,
  onEdit,
  onClose,
  onChanged,
  onLinksExpired,
  onDeleted,
}: {
  note: VisitNote;
  /** The visit the note is on: its company, as the visit shows it, and its day and time. */
  visit: { title: string; when: string };
  surface: NotesSurface;
  timeZone: string;
  /** Staff only: the visit's day and company, so a host's crop estimate can go to sys. */
  crop?: { visitDay: string; companyName: string };
  /** Whose notes and recordings are kept on this device (the server's draftOwnerOf); without it nothing is kept. */
  draftOwner: string | null;
  /** This device has recordings of the note still waiting to upload: Delete asks about them and takes them too. */
  recordingsHere?: boolean;
  onEdit(): void;
  onClose(): void;
  onChanged(): void;
  onLinksExpired?(): void;
  onDeleted(noteId: string): void;
}) {
  const tone = TONES[surface];
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  // The sections only jump here; the one jumped to is marked (a read-only note has no cursor).
  const wide = useWide();
  const editorHandle = useRef<NoteEditorHandle>(null);
  const [went, setWent] = useState<number | null>(null);
  const sections = useMemo(() => sectionsOf(note.content), [note.content]);

  async function remove() {
    if (!window.confirm(deletePrompt(note.photos.length > 0, note.recordings.length > 0 || recordingsHere))) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await deleteNoteEverywhere({ owner: draftOwner, noteId: note.id, serverHasIt: true });
      if (!res.ok) return setError(res.error);
      onDeleted(note.id);
    } catch {
      setError(COPY.offline);
    } finally {
      setDeleting(false);
    }
  }

  const items: { label: string; danger?: boolean; onSelect(): void }[] = [];
  if (crop && cropOffered(note, crop.visitDay)) items.push({ label: "Crop estimate", onSelect: () => setCropOpen((o) => !o) });
  if (note.canDelete) items.push({ label: "Delete this note", danger: true, onSelect: () => void remove() });

  const sectionProps = {
    sections,
    current: went,
    surface,
    editable: false,
    onGo: (i: number) => {
      setWent(i);
      editorHandle.current?.goToBlock(sections[i].from);
    },
    onMove: () => {},
    add: null,
  };
  const cropLine = crop && note.cropEstimate && (
    <p className={`py-1.5 text-xs font-medium ${tone.ink2}`}>Added to crop estimates · {addedDay(note.cropEstimate.addedAt, timeZone)}</p>
  );
  const chips = !wide && sections.length > 0;

  return (
    <NoteScreen
      label={`Note on ${visit.title}`}
      title={visit.title}
      when={visit.when}
      by={note.authorName}
      surface={surface}
      onClose={onClose}
      closeDisabled={deleting}
      wide
      side={wide && sections.length > 0 ? <SectionList {...sectionProps} /> : undefined}
      strip={
        (cropLine || chips) && (
          <>
            {cropLine}
            {chips && <SectionChips {...sectionProps} />}
          </>
        )
      }
      actions={
        <>
          {note.canEdit && (
            <button type="button" disabled={deleting} onClick={onEdit} className={`rounded-md px-2.5 py-1.5 text-sm font-semibold disabled:opacity-50 ${tone.primary} ${TAP}`}>
              Edit
            </button>
          )}
          <NoteMore surface={surface} items={deleting ? [] : items} />
        </>
      }
      footer={
        error && (
          <p role="alert" className={`text-xs ${tone.error}`}>
            {error}
          </p>
        )
      }
    >
      {cropOpen && crop && <CropEstimateBox note={note} visitDay={crop.visitDay} companyName={crop.companyName} surface={surface} timeZone={timeZone} startOpen onAdded={onChanged} />}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <time dateTime={note.createdAt} className={tone.dim}>
          {formatNoteTime(note.createdAt, timeZone)}
        </time>
        {!note.meeting && note.shareWithHost && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tone.chip}`}>Shared with host</span>}
        {note.meeting?.companyName && <span className={tone.ink2}>With {note.meeting.companyName}</span>}
        {note.meeting && !note.shareWithHost && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tone.chip}`}>Wolthers only</span>}
      </div>
      {note.text.trim() !== "" && <LazyNoteEditor value={note.content} editable={false} surface={surface} handleRef={editorHandle} noteId={note.id} />}
      {note.photos.length > 0 && (
        <NotePhotos noteId={note.id} photos={note.photos} canEdit={false} canRetry={note.canDelete} surface={surface} onChanged={onChanged} onLinksExpired={onLinksExpired} />
      )}
      {note.recordings.length > 0 && (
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
      )}
    </NoteScreen>
  );
}
