"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { deleteVisitNoteAction, saveVisitNoteAction } from "@/app/trips/[key]/note-actions";
import { docText, EMPTY_DOC } from "@/lib/notes/doc";
import { editDraftKey, newNoteDraftKey, readDraft, removeDraft, writeDraft } from "@/lib/notes/drafts";
import { newNoteId } from "@/lib/notes/ids";
import { TEMPLATES, templateById } from "@/lib/notes/templates";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";
import LazyNoteEditor from "./LazyNoteEditor";
import NotePhotos, { CameraIcon, COPY } from "./NotePhotos";
import NoteScreen from "./NoteScreen";
import { NO_ZOOM, TAP, TONES, type NotesSurface } from "./tone";

// Writes a new note, or edits one, on the full-screen note screen. A new note has its id from the moment its
// screen first opens, chosen here (a recording made with no signal needs a note to belong to), and kept in its
// draft so "Continue your note" reuses it. The server has the note once its text is saved, or a photo or recording
// went up first; from then on this composer edits that note. Whatever happens to a photo, the text stays.
// What is typed is kept on the phone as a draft (by visit for a new note, by note for an edit) until it is saved
// or discarded: Close, a reload or a closed popover keeps it. Discarding is its own button, at the end.
export default function NoteComposer({
  itemId,
  note,
  isNew,
  visit,
  surface,
  onCreated,
  onSaved,
  onCancel,
  onChanged,
  onLinksExpired,
  draftOwner,
  footerExtra,
}: {
  itemId: string;
  /** The note being edited; for a new note, the note the server has under its id (once the list has it). */
  note: VisitNote | null;
  /** A note being written (Add a note, Continue your note), not an edit of a saved one. */
  isNew: boolean;
  /** The visit the note is on: its company, as the visit shows it, and its day and time. */
  visit: { title: string; when: string };
  surface: NotesSurface;
  onCreated: (noteId: string) => void;
  onSaved: () => void;
  onCancel: () => void;
  onChanged: () => void;
  /** A photo's link no longer loads: reload the notes with fresh links. */
  onLinksExpired?: () => void;
  /** Whose drafts (the server's draftOwnerOf); without it nothing is kept on the phone. */
  draftOwner?: string | null;
  /** More in the bottom bar, for this note's id (a new note's planned id until the server has it). */
  footerExtra?: (noteId: string) => ReactNode;
}) {
  const tone = TONES[surface];
  const [editing] = useState(!isNew && note !== null);
  // What this composer left last time, if anything.
  const [restored] = useState(() => readDraft(editing ? editDraftKey(draftOwner, note!.id) : newNoteDraftKey(draftOwner, itemId)));
  // A new note's id, until the server has the note: the one its draft kept, or a new one.
  const [plannedId] = useState(() => restored?.noteId ?? note?.id ?? newNoteId());
  const [doc, setDoc] = useState<NoteDoc>(restored?.doc ?? note?.content ?? EMPTY_DOC);
  const [share, setShare] = useState(note?.shareWithHost ?? false);
  const [template, setTemplate] = useState<string | null>(restored?.template ?? null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Photos going up: Save and Close wait, so the screen can't close under them.
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const creating = useRef<Promise<string | null> | null>(null);
  const picker = useRef<{ open(): void }>(null);
  // The note as saved: a restored draft counts as a change.
  const [startedWith] = useState(note?.content ?? EMPTY_DOC);

  /** The note's id on the server, once it is there. */
  const noteId = note?.id ?? createdId;
  const empty = docText(doc) === "";
  const changed = doc !== startedWith;
  const draftKey = editing ? editDraftKey(draftOwner, note!.id) : newNoteDraftKey(draftOwner, itemId);

  // Kept as it is typed. Nothing is kept of a new note with no text, or of an edit left as the note was. A new
  // note's draft carries its id (the one the server has it under, once it does), so "Continue your note" opens
  // that note again, still as a new note.
  useEffect(() => {
    if (editing ? !changed : empty) removeDraft(draftKey);
    else writeDraft(draftKey, { doc, template, noteId: editing ? null : (noteId ?? plannedId) });
  }, [doc, template, draftKey, editing, changed, empty, noteId, plannedId]);

  const dropDraft = () => removeDraft(draftKey);

  function change(next: NoteDoc) {
    setDoc(next);
    if (docText(next) === "") setTemplate(null);
  }

  function pick(id: string) {
    const t = templateById(id);
    if (!t) return;
    setDoc(structuredClone(t.doc));
    setTemplate(t.id);
  }

  // Adding a photo to a note the server doesn't have yet: save it first, under its planned id, once, even if
  // photos are added twice quickly.
  function ensureNoteId(): Promise<string | null> {
    if (noteId) return Promise.resolve(noteId);
    creating.current ??= (async () => {
      setError(null);
      try {
        const res = await saveVisitNoteAction(itemId, { newId: plannedId, content: doc, shareWithHost: share, template, expectPhotos: true });
        if (!res.ok || !res.value) {
          setError(res.ok ? COPY.generic : res.error);
          return null;
        }
        // From here the draft is this note's: kept under its id (on the next render), no longer the visit's.
        setCreatedId(res.value.noteId);
        onCreated(res.value.noteId);
        return res.value.noteId;
      } catch {
        setError(COPY.offline);
        return null;
      } finally {
        creating.current = null;
      }
    })();
    return creating.current;
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // A note being created for its first photo: wait for it, then save onto it.
      const id = noteId ?? (creating.current ? await creating.current : null);
      const res = await saveVisitNoteAction(itemId, { ...(id ? { noteId: id } : { newId: plannedId }), content: doc, shareWithHost: share, template });
      if (!res.ok) return setError(res.error);
      dropDraft();
      onSaved();
    } catch {
      setError(COPY.offline);
    } finally {
      setSaving(false);
    }
  }

  // Close keeps what was typed, as its draft (the effect above has written it), and asks nothing.
  function close() {
    if (!uploading) onCancel();
  }

  // Discard: an edit asks before dropping its changes; a new note asks before dropping typed text, or, once the
  // server has it, before deleting it with whatever went up.
  async function discard() {
    if (uploading) return;
    if (editing) {
      if (changed && !window.confirm("Discard your changes?")) return;
      dropDraft();
      return onCancel();
    }
    if (!noteId) {
      if (!empty && !window.confirm("Discard this note?")) return;
      dropDraft();
      return onCancel();
    }
    if (!window.confirm("Discard this note, its photos and recordings?")) return;
    setError(null);
    try {
      const res = await deleteVisitNoteAction(noteId);
      if (!res.ok) return setError(res.error);
    } catch {
      return setError(COPY.offline);
    }
    dropDraft();
    onCancel();
  }

  return (
    <NoteScreen
      label={`Note on ${visit.title}`}
      title={visit.title}
      when={visit.when}
      surface={surface}
      onClose={close}
      closeDisabled={uploading}
      actions={
        <button
          type="button"
          disabled={saving || uploading || (noteId === null && empty)}
          onClick={() => void save()}
          className={`rounded-md px-4 py-1.5 text-sm font-semibold disabled:opacity-50 ${tone.primary} ${TAP}`}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      }
      footer={
        <>
          {error && (
            <p role="alert" className={`mb-1.5 text-xs ${tone.error}`}>
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => picker.current?.open()}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${tone.secondary} ${TAP}`}
            >
              <CameraIcon />
              Photo
            </button>
            {footerExtra?.(noteId ?? plannedId)}
            <label className={`flex w-fit items-center gap-2 text-xs ${tone.ink2} ${TAP}`}>
              <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="h-4 w-4" />
              Share with host
            </label>
            {uploading && (
              <span className={`text-xs ${tone.dim}`} aria-live="polite">
                Uploading…
              </span>
            )}
          </div>
        </>
      }
    >
      {empty && (
        <select
          aria-label="Start from a template"
          value=""
          onChange={(e) => pick(e.target.value)}
          className={`block w-full rounded-md border px-2 py-1.5 text-xs ${tone.field} ${TAP} ${NO_ZOOM}`}
        >
          <option value="" disabled>
            Start from a template
          </option>
          {TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      <LazyNoteEditor value={doc} onChange={change} editable surface={surface} placeholder="Write your note…" />
      <NotePhotos
        noteId={noteId}
        photos={note?.photos ?? []}
        canEdit
        canRetry
        surface={surface}
        ensureNoteId={ensureNoteId}
        onChanged={onChanged}
        onBusyChange={setUploading}
        onLinksExpired={onLinksExpired}
        hideAdd
        pickerRef={picker}
      />
      {/* Last in the body, after the photos (and recordings): a quiet way to throw the note, or the changes, away. */}
      {(!editing || changed) && (
        <div className="pt-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => void discard()}
            className={`rounded-md py-1.5 text-xs font-medium underline-offset-2 hover:underline disabled:opacity-50 ${tone.error} ${TAP}`}
          >
            {editing ? "Discard changes" : "Discard this note"}
          </button>
        </div>
      )}
    </NoteScreen>
  );
}
