"use client";

import { useEffect, useRef, useState } from "react";
import { docText } from "@/lib/notes/doc";
import { deletePrompt } from "@/lib/notes/format";
import { dropStoredNote } from "@/lib/notes/note-store";
import { waitingParts } from "@/lib/notes/recording-queue";
import { TEMPLATES, templateById } from "@/lib/notes/templates";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";
import { useNoteSession } from "@/lib/notes/use-note-session";
import { useQueueFlusher, useWaitingParts } from "@/lib/notes/use-recording-queue";
import CropEstimateBox, { addedDay, cropOffered } from "./CropEstimateBox";
import { deleteNoteEverywhere } from "./delete-note";
import LazyNoteEditor from "./LazyNoteEditor";
import NoteMore from "./NoteMore";
import NotePhotos, { CameraIcon, COPY } from "./NotePhotos";
import NoteRecordings, { WaitingNotice } from "./NoteRecordings";
import NoteScreen from "./NoteScreen";
import RecordButton from "./RecordButton";
import SaveState from "./SaveState";
import { NO_ZOOM, TAP, TONES, type NotesSurface } from "./tone";

export const NOT_KEPT = "This note isn't saved yet and this device can't keep it. Close anyway?";

// Writes a note, new or saved, on the full-screen note screen. There is no Save: the session (useNoteSession) keeps
// every change on the device at once and sends it a few seconds later, and the top bar says where the note stands.
// Done and Close are the only ways out (Escape is Close), and both end the same way: a take in progress stops, the
// note is sent now, and only then does the screen go. That matters most where the hook holds the note in memory
// (nobody to keep for, or a device that can't keep): a screen that went away inside the wait would drop it.
// A new note has its id from the moment it opens (a recording made with no signal needs a note to belong to); the
// writer is never remounted when the server gets the note, so what is being typed stays under the cursor.
export default function NoteWriter({
  itemId,
  note,
  visit,
  surface,
  draftOwner,
  timeZone,
  crop,
  onClose,
  onChanged,
  onLinksExpired,
  onDeleted,
  onNoteId,
}: {
  itemId: string;
  /** The note as the server has it, once the list has it; null for a new one. */
  note: VisitNote | null;
  /** The visit the note is on: its company, as the visit shows it, and its day and time. */
  visit: { title: string; when: string };
  surface: NotesSurface;
  /** Whose notes and recordings are kept on this device (the server's draftOwnerOf); without it nothing is kept. */
  draftOwner: string | null;
  /** The trip's clock, for when each recording started. */
  timeZone: string;
  /** Staff only: the visit's day and company, so a host's crop estimate can go to sys. */
  crop?: { visitDay: string; companyName: string };
  /** After Done or Close; the caller reloads. */
  onClose(): void;
  onChanged(): void;
  /** A photo's link no longer loads: reload the notes with fresh links. */
  onLinksExpired?(): void;
  onDeleted(noteId: string): void;
  /** Which note this is, as the session knows it (it can change once, when a new note's planned id was taken). */
  onNoteId?(noteId: string): void;
}) {
  const tone = TONES[surface];
  const owner = draftOwner;
  const picker = useRef<{ open(): void }>(null);
  const recorder = useRef<{ stop(): Promise<{ allKept: boolean }> }>(null);
  const [recording, setRecording] = useState(false);
  // A take was started, or a photo's note made, here: the note has media from then on, whatever the list says yet.
  const [madeMedia, setMadeMedia] = useState(false);
  // Photos going up: Done and Close wait, so the screen can't close under them.
  const [uploading, setUploading] = useState(false);
  // Done, Close or Delete under way.
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The crop estimate panel (staff), opened from More; a Crop and harvest report note has it open already.
  const [cropOpen, setCropOpen] = useState(false);
  const creating = useRef<Promise<string | null> | null>(null);

  // The note this screen holds, as it is known one render late: the session needs to know about media to send a
  // note with no text, and the media is looked up by the note's id, which the session owns.
  const [heldId, setHeldId] = useState<string | null>(null);
  const visitWaiting = useWaitingParts(owner, { itemId });
  const hasMedia = madeMedia || (note?.photos.length ?? 0) > 0 || (note?.recordings.length ?? 0) > 0 || visitWaiting.some((p) => p.noteId === heldId);
  const session = useNoteSession({ owner, itemId, note, hasMedia });
  const { noteId, doc, ready } = session;
  useEffect(() => {
    if (!ready) return;
    setHeldId(noteId);
    onNoteId?.(noteId);
  }, [ready, noteId, onNoteId]);

  const waiting = visitWaiting.filter((p) => p.noteId === noteId);
  const recordings = note?.recordings ?? [];
  const partsSoFar = new Set([...recordings.map((r) => r.id), ...waiting.filter((p) => !p.refused).map((p) => p.id)]).size;
  const empty = docText(doc) === "";
  const { flush: flushQueue } = useQueueFlusher(owner);
  // What the closing routine reads: the screen as it is now, not as it was when the button was pressed.
  const latest = useRef({ doc, onServer: session.onServer });
  useEffect(() => {
    latest.current = { doc, onServer: session.onServer };
  });

  function edit(next: NoteDoc) {
    session.setDoc(next);
    if (docText(next) === "") session.setTemplate(null);
  }

  function pick(id: string) {
    const t = templateById(id);
    if (!t) return;
    session.setDoc(structuredClone(t.doc));
    session.setTemplate(t.id);
  }

  // Adding a photo to a note the server doesn't have yet: send it first, once, even if photos are added twice
  // quickly. The session keeps a note nobody typed in first, so the photos have something to attach to.
  function ensureNoteId(): Promise<string | null> {
    if (session.onServer) return Promise.resolve(noteId);
    creating.current ??= (async () => {
      setError(null);
      try {
        const out = await session.flush({ expectPhotos: true });
        if (out.kind === "saved") {
          setMadeMedia(true);
          onChanged();
          return out.noteId;
        }
        if (out.kind === "waiting") setError(COPY.offline);
        else if (out.kind === "refused") setError(out.message);
        else if (out.kind === "empty") setError(COPY.generic);
        return null;
      } catch {
        setError(COPY.offline);
        return null;
      } finally {
        creating.current = null;
      }
    })();
    return creating.current;
  }

  /**
   * Sends the note and says whether the screen may go. The session says what is left unsent after the send, and that
   * decides: saved, or nothing left, or the device holds it: go. Only a note the device can't hold (memory-only) asks.
   * A blank note with nothing in it leaves nothing on the device; a new blank note whose recordings wait on this
   * device keeps its blank copy, so "Continue your note" reopens it under the same id and later recordings and text
   * stay one note.
   */
  async function settle(): Promise<boolean> {
    const out = await session.flush();
    if (out.kind === "saved") return true;
    if (out.kind === "conflict" || out.kind === "refused") return false; // the top bar says why, with the choices
    if (docText(latest.current.doc) === "") {
      const recordingsHere = owner !== null && (await waitingParts(owner, { noteId: out.noteId })).length > 0;
      if (!latest.current.onServer && recordingsHere) {
        await session.keepAsIs();
        return true;
      }
      if (out.kind === "empty") {
        if (owner) await dropStoredNote(owner, out.noteId);
        return true;
      }
    }
    return out.left !== "memory-only" || window.confirm(NOT_KEPT);
  }

  // Done and Close: a take in progress stops first (Close asks), and its last part is kept, so nothing recorded is
  // lost with the screen. A part that couldn't be kept holds the screen once, with the reason by Record.
  async function leave(how: "done" | "close") {
    if (uploading || leaving) return;
    if (how === "close" && recording && !window.confirm("Stop the recording and close?")) return;
    setLeaving(true);
    setError(null);
    try {
      const kept = await recorder.current?.stop();
      if (kept && !kept.allKept) return;
      if (await settle()) onClose();
    } catch {
      setError(COPY.offline);
    } finally {
      setLeaving(false);
    }
  }

  async function remove() {
    if (uploading || leaving) return;
    const recordingsHere = recordings.length > 0 || waiting.length > 0 || madeMedia;
    if (!window.confirm(deletePrompt((note?.photos.length ?? 0) > 0, recordingsHere))) return;
    setLeaving(true);
    setError(null);
    try {
      // Nothing of the session sends the note from here (the pending send, the retries), and a send in flight ends
      // first: a send landing after the delete would make the note again. The note stays held until it is gone.
      await session.halt();
      // A take in progress stops first: a part kept after the drop would make the note again.
      if (recording) await recorder.current?.stop();
      const res = await deleteNoteEverywhere({ owner, noteId, serverHasIt: session.onServer });
      if (!res.ok) return setError(res.error);
      onDeleted(noteId);
    } catch {
      setError(COPY.generic);
    } finally {
      setLeaving(false);
    }
  }

  const busy = uploading || leaving;
  const canDelete = session.onServer || waiting.length > 0 || madeMedia;
  // The estimate is sent for a note the server has, so a new note offers it once the list has it.
  const moreItems: { label: string; danger?: boolean; onSelect(): void }[] = [];
  if (note && crop && cropOffered(note, crop.visitDay)) moreItems.push({ label: "Crop estimate", onSelect: () => setCropOpen((o) => !o) });
  if (canDelete) moreItems.push({ label: "Delete this note", danger: true, onSelect: () => void remove() });
  return (
    <NoteScreen
      label={`Note on ${visit.title}`}
      title={visit.title}
      when={visit.when}
      surface={surface}
      onClose={() => void leave("close")}
      closeDisabled={busy}
      status={
        <SaveState
          status={session.status}
          message={session.message}
          surface={surface}
          onKeepMine={() => void session.keepMine()}
          onLoadTheirs={() => void session.loadTheirs().then(onChanged)}
        />
      }
      strip={
        crop &&
        note?.cropEstimate && (
          <p className={`py-1.5 text-xs font-medium ${tone.ink2}`}>Added to crop estimates · {addedDay(note.cropEstimate.addedAt, timeZone)}</p>
        )
      }
      actions={
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => void leave("done")}
            className={`rounded-md px-4 py-1.5 text-sm font-semibold disabled:opacity-50 ${tone.primary} ${TAP}`}
          >
            Done
          </button>
          <NoteMore surface={surface} items={moreItems} />
        </>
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
              disabled={busy}
              onClick={() => picker.current?.open()}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${tone.secondary} ${TAP}`}
            >
              <CameraIcon />
              Photo
            </button>
            <RecordButton
              owner={owner}
              itemId={itemId}
              noteId={noteId}
              partsSoFar={partsSoFar}
              surface={surface}
              onRecordingChange={(on) => {
                setRecording(on);
                if (on) setMadeMedia(true);
              }}
              stopRef={recorder}
              // A take started during a delete would be kept after the drop, and make the note again.
              disabled={leaving}
            />
            <label className={`flex w-fit items-center gap-2 text-xs ${tone.ink2} ${TAP}`}>
              <input
                type="checkbox"
                checked={session.shareWithHost}
                onChange={(e) => session.setShareWithHost(e.target.checked)}
                className="h-4 w-4"
              />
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
      {ready && (
        <>
          {note && crop && (cropOpen || note.template === "crop-report") && (
            <CropEstimateBox note={note} visitDay={crop.visitDay} companyName={crop.companyName} surface={surface} timeZone={timeZone} startOpen onAdded={onChanged} />
          )}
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
          <LazyNoteEditor value={doc} onChange={edit} editable={!leaving} surface={surface} placeholder="Write your note…" />
          <NotePhotos
            noteId={session.onServer ? noteId : null}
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
          <NoteRecordings
            recordings={recordings}
            waiting={waiting}
            canEdit
            canRetry
            noteId={noteId}
            surface={surface}
            timeZone={timeZone}
            onChanged={onChanged}
            onLinksExpired={onLinksExpired}
          />
          <WaitingNotice parts={waiting.filter((p) => !p.refused)} surface={surface} onRetry={flushQueue} />
        </>
      )}
    </NoteScreen>
  );
}
