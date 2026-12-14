"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { isMeetingAnchor } from "@/lib/notes/anchor";
import { docText } from "@/lib/notes/doc";
import { closeRefusedPrompt, deletePrompt } from "@/lib/notes/format";
import { dropLive } from "@/lib/notes/live-store";
import { dropStoredNote } from "@/lib/notes/note-store";
import { waitingParts } from "@/lib/notes/recording-queue";
import { appendToSection, insertAfterSection, moveSection, applyType, sectionAt, sectionsOf } from "@/lib/notes/sections";
import type { SectionKind } from "@/lib/notes/section-kinds";
import { TEMPLATES, templateById } from "@/lib/notes/templates";
import type { NoteDoc, VisitNote } from "@/lib/notes/types";
import { useLiveTranscript } from "@/lib/notes/use-live-transcript";
import { useNoteSession } from "@/lib/notes/use-note-session";
import { useQueueFlusher, useWaitingParts } from "@/lib/notes/use-recording-queue";
import CropEstimateBox, { addedDay, cropOffered } from "./CropEstimateBox";
import AddSectionMenu from "./AddSectionMenu";
import { deleteNoteEverywhere } from "./delete-note";
import LazyNoteEditor from "./LazyNoteEditor";
import LivePanel from "./LivePanel";
import MeetingDetails from "./MeetingDetails";
import type { NoteEditorHandle } from "./NoteEditor";
import NoteMore, { type MoreItem } from "./NoteMore";
import NotePhotos, { CameraIcon, COPY } from "./NotePhotos";
import NoteRecordings, { WaitingNotice } from "./NoteRecordings";
import NoteScreen from "./NoteScreen";
import NoteTypeMenu from "./NoteTypeMenu";
import RecordButton from "./RecordButton";
import SaveState, { needsAnswer } from "./SaveState";
import SectionChips from "./SectionChips";
import SectionList from "./SectionList";
import { TAP, TONES, type NotesSurface } from "./tone";
import { useWide } from "./useWide";

export const NOT_KEPT = "This note isn't saved yet and this device can't keep it. Close anyway?";

/** Who reads a meeting note: the note's share flag, off for Wolthers only (the default). */
export const AUDIENCES = [
  { label: "Wolthers only", trip: false },
  { label: "Everyone on the trip", trip: true },
] as const;

// Writes a note, new or saved, on the full-screen note screen. There is no Save: the session (useNoteSession) keeps
// every change on the device at once and sends it a few seconds later, and the top bar says where the note stands.
// Done and Close are the only ways out (Escape is Close), and both end the same way: a take in progress stops, the
// note is sent now, and the screen goes once the send has answered, or after CLOSE_WAIT_MS when the device holds the
// note (the send then finishes behind it). Where the hook holds the note in memory (nobody to keep for, or a device
// that can't keep) the screen waits for the send, however long: a screen that went away inside the wait would drop it.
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
  onReload,
  onLinksExpired,
  onDeleted,
  onNoteId,
}: {
  /** Where the note is written (lib/notes/anchor.ts): a visit's id, or a trip's day of meeting notes. */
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
  /** Fetches the notes again, resolving whether it worked ("Load that version" waits for it); else onChanged is used. */
  onReload?(): Promise<boolean>;
  /** A photo's link no longer loads: reload the notes with fresh links. */
  onLinksExpired?(): void;
  onDeleted(noteId: string): void;
  /** Which note this is, as the session knows it (it can change once, when a new note's planned id was taken). */
  onNoteId?(noteId: string): void;
}) {
  const tone = TONES[surface];
  const owner = draftOwner;
  // A meeting note on a trip's day: its title and company above the text, and "Who can read" for "Share with host".
  const isMeeting = isMeetingAnchor(itemId);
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
  // The editor's handle, and the block its cursor is in (the section list marks that block's section).
  const editorHandle = useRef<NoteEditorHandle>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const wide = useWide();
  // The Live panel: beside the page from 900 px until hidden (it comes back with each take); a sheet below that.
  const [liveShown, setLiveShown] = useState(true);
  const [liveSheet, setLiveSheet] = useState(false);

  // The note this screen holds, as it is known one render late: the session needs to know about media to send a
  // note with no text, and the media is looked up by the note's id, which the session owns.
  const [heldId, setHeldId] = useState<string | null>(null);
  const visitWaiting = useWaitingParts(owner, { itemId });
  const hasMedia = madeMedia || (note?.photos.length ?? 0) > 0 || (note?.recordings.length ?? 0) > 0 || visitWaiting.some((p) => p.noteId === heldId);
  const session = useNoteSession({ owner, itemId, note, hasMedia });
  const { noteId, doc, ready } = session;
  // Nothing on the page changes while the screen closes, or while their version loads after "Load that version".
  const frozen = leaving || session.loadingTheirs;
  useEffect(() => {
    if (!ready) return;
    setHeldId(noteId);
    onNoteId?.(noteId);
  }, [ready, noteId, onNoteId]);

  const waiting = visitWaiting.filter((p) => p.noteId === noteId);
  const recordings = note?.recordings ?? [];
  const partsSoFar = new Set([...recordings.map((r) => r.id), ...waiting.filter((p) => !p.refused).map((p) => p.id)]).size;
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

  // A whole-document change (a type, a move, a new section) goes through the editor, so Undo reverses it and the
  // cursor stays; the editor's update then reaches `edit` like any typing and the session keeps it. It is built by a
  // function of the document the editor holds at that moment, not of this render's copy, so it can't undo typing
  // this render hasn't seen. Only without an editor yet does the session get it directly: never both. Nothing
  // happens before the note has opened (the session ignores it too) or while the screen is closing.
  function replace(make: (current: NoteDoc) => NoteDoc) {
    if (!ready || frozen) return;
    if (editorHandle.current) editorHandle.current.replaceDoc(make);
    else session.setDoc(make(doc));
  }

  // An empty note takes the type's whole text; a written one only the sections it lacks, and nothing written changes.
  function pick(id: string) {
    const t = templateById(id);
    if (!t || !ready || frozen) return;
    replace((current) => applyType(current, t));
    session.setTemplate(t.id);
  }

  function addSection(kind: SectionKind) {
    if (!ready || frozen) return;
    if (kind.blocks === null) return setCropOpen(true);
    let first = 0;
    replace((current) => {
      // After the section the cursor is in; the lead text, or no cursor, is in none, and the new one goes at the end.
      const after = sectionAt(current, editorHandle.current?.cursorBlock() ?? -1);
      first = after === null ? (current.content ?? []).length : sectionsOf(current)[after].to;
      return insertAfterSection(current, structuredClone(kind.blocks!), after);
    });
    editorHandle.current?.goToBlock(first);
  }

  // The section is found again by its title in the document as it is now: a list that is a moment behind moves nothing.
  function moveBy(from: number, to: number, title: string | undefined) {
    replace((current) => (sectionsOf(current)[from]?.title === title ? moveSection(current, from, to) : current));
  }

  const sections = useMemo(() => sectionsOf(doc), [doc]);
  const sectionTitles = useMemo(() => sections.map((s) => s.title).filter(Boolean), [sections]);
  const live = useLiveTranscript({ owner, itemId, noteId, recording, sections: sectionTitles });
  const hasLive = recording || live.lines.length > 0 || live.points.length > 0;
  const current = cursor === null ? null : sectionAt(doc, cursor);

  // Add, in the Live panel: each point at the end of its section (made at the end if the note hasn't it), through
  // the editor like a new section, so Undo takes it back. The points leave the panel.
  function addPoints(ids: string[]) {
    if (!ready || leaving) return;
    const chosen = live.points.filter((p) => ids.includes(p.id));
    if (!chosen.length) return;
    const bySection = new Map<string, string[]>();
    for (const p of chosen) bySection.set(p.section, [...(bySection.get(p.section) ?? []), p.text]);
    replace((current) => [...bySection].reduce((next, [section, texts]) => appendToSection(next, section, texts), current));
    live.remove(chosen.map((p) => p.id));
  }
  const sectionProps = {
    sections,
    current,
    surface,
    editable: !frozen,
    onGo: (i: number) => editorHandle.current?.goToBlock(sections[i].from),
    onMove: (from: number, to: number) => moveBy(from, to, sections[from]?.title),
  };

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
   * A send with no answer within CLOSE_WAIT_MS goes on behind the screen when the device holds the note (the session
   * waits longer only for a note in memory). A blank note with nothing in it leaves nothing on the device; a new blank
   * note whose recordings wait on this device keeps its blank copy, so "Continue your note" reopens it under the same
   * id and later recordings and text stay one note.
   */
  async function settle(): Promise<boolean> {
    const out = await session.flushForClose();
    if (out.kind === "saved") return true;
    // A conflict keeps the screen: the top bar has the choices.
    if (out.kind === "conflict") return false;
    // A refusal that won't clear (signed out, the visit gone from the plan) would hold the screen for good: with the
    // note on the device, the person may leave after a question that gives the reason. Held in memory only, closing
    // would lose it, so the screen stays and the top bar says why.
    if (out.kind === "refused") {
      if (out.left === "memory-only") return false;
      return out.left === "nothing" || window.confirm(closeRefusedPrompt(out.message));
    }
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
    if (out.kind === "sending") return true;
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
      if (owner) void dropLive(owner, noteId);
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
  const cropAllowed = Boolean(note && crop && cropOffered(note, crop.visitDay));
  const moreItems: MoreItem[] = [];
  if (cropAllowed) moreItems.push({ label: "Crop estimate", onSelect: () => setCropOpen((o) => !o) });
  if (!wide && ready) {
    // Below 900 px the top bar has no room for these. Not before the note has opened: they would change a note whose
    // saved copy on this device has not been read yet.
    if (!frozen) TEMPLATES.forEach((t, i) => moreItems.push({ label: t.name, checked: t.id === session.template, radio: true, heading: i === 0 ? "Note type" : undefined, onSelect: () => pick(t.id) }));
    if (isMeeting) {
      AUDIENCES.forEach((a, i) =>
        moreItems.push({ label: a.label, checked: session.shareWithHost === a.trip, radio: true, heading: i === 0 ? "Who can read" : undefined, onSelect: () => session.setShareWithHost(a.trip) }),
      );
    } else {
      moreItems.push({ label: "Share with host", checked: session.shareWithHost, onSelect: () => session.setShareWithHost(!session.shareWithHost) });
    }
  }
  if (canDelete) moreItems.push({ label: "Delete this note", danger: true, onSelect: () => void remove() });
  const add = <AddSectionMenu surface={surface} staff={cropAllowed} onAdd={addSection} compact={!wide} disabled={frozen} />;
  const share = (
    <label className={`flex w-fit items-center gap-2 text-xs ${tone.ink2} ${TAP}`}>
      <input type="checkbox" checked={session.shareWithHost} disabled={!ready || session.loadingTheirs} onChange={(e) => session.setShareWithHost(e.target.checked)} className="h-4 w-4" />
      Share with host
    </label>
  );
  // A meeting note's "Share with host": Wolthers only (the default), or everyone on the trip.
  const audience = (
    <select
      aria-label="Who can read"
      value={session.shareWithHost ? "trip" : "staff"}
      disabled={!ready || frozen}
      onChange={(e) => session.setShareWithHost(e.target.value === "trip")}
      className={`rounded-md border px-2 py-1 text-xs ${tone.field} ${TAP}`}
    >
      {AUDIENCES.map((a) => (
        <option key={a.label} value={a.trip ? "trip" : "staff"}>
          {a.label}
        </option>
      ))}
    </select>
  );
  // What the top bar calls the note: a meeting note by its title as it is typed, once it has one.
  const heading = isMeeting ? session.meeting?.title.trim() || visit.title : visit.title;
  const asking = needsAnswer(session.status);
  const saveLine = (
    <SaveState
      status={session.status}
      message={session.message}
      surface={surface}
      onKeepMine={() => void session.keepMine()}
      onLoadTheirs={() => void session.loadTheirs(onReload ?? (async () => (onChanged(), true)))}
    />
  );
  const cropLine = crop && note?.cropEstimate && (
    <p className={`py-1.5 text-xs font-medium ${tone.ink2}`}>Added to crop estimates · {addedDay(note.cropEstimate.addedAt, timeZone)}</p>
  );
  const panel = (sheet: boolean) => (
    <LivePanel
      lines={live.lines}
      points={live.points}
      status={live.status}
      sections={sectionTitles}
      noteId={noteId}
      surface={surface}
      timeZone={timeZone}
      sheet={sheet}
      onAdd={addPoints}
      onDismiss={live.remove}
      onClose={() => (sheet ? setLiveSheet(false) : setLiveShown(false))}
    />
  );
  // Live, by Record: brings the panel back beside the page, or opens the sheet on a phone.
  const liveButton = hasLive && (!wide || !liveShown) && (
    <button
      type="button"
      onClick={() => (wide ? setLiveShown(true) : setLiveSheet(true))}
      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${tone.secondary} ${TAP}`}
    >
      Live
      {live.points.length > 0 && <span className="tabular-nums">· {live.points.length}</span>}
    </button>
  );
  return (
    <NoteScreen
      label={isMeeting ? `Meeting note: ${heading}` : `Note on ${visit.title}`}
      title={heading}
      when={visit.when}
      surface={surface}
      wide
      fill
      onClose={() => void leave("close")}
      closeDisabled={busy}
      // From 900 px the bar reads: the note type, Share with host, the save line, then Done and More; below that the first two are in More.
      // A conflict or a refusal has its own row under the bar at every width: in the bar it would push Done and More off.
      status={
        wide ? (
          <div className="flex min-w-0 items-center gap-3">
            {ready && (
              <div className="flex-none">
                <NoteTypeMenu value={session.template} surface={surface} onPick={pick} disabled={frozen} />
              </div>
            )}
            {ready && <div className="flex-none whitespace-nowrap">{isMeeting ? audience : share}</div>}
            {!asking && <div className="min-w-0">{saveLine}</div>}
          </div>
        ) : asking ? null : (
          saveLine
        )
      }
      notice={asking ? saveLine : undefined}
      side={wide && ready ? <SectionList {...sectionProps} add={add} /> : undefined}
      aside={wide && ready && hasLive && liveShown ? panel(false) : undefined}
      overlay={
        !wide && ready && hasLive && liveSheet ? (
          <div className={`fixed inset-x-0 bottom-0 z-10 h-[65dvh] overflow-hidden rounded-t-xl border-t pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.18)] ${tone.line} ${tone.card}`}>
            {panel(true)}
          </div>
        ) : undefined
      }
      strip={
        (cropLine || (!wide && ready)) && (
          <>
            {cropLine}
            {!wide && ready && <SectionChips {...sectionProps} add={add} />}
          </>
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
                if (on) {
                  setMadeMedia(true);
                  setLiveShown(true);
                }
              }}
              stopRef={recorder}
              onSlice={live.onSlice}
              // A take started during a delete would be kept after the drop, and make the note again.
              disabled={leaving}
            />
            {liveButton}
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
          {isMeeting && ready && session.meeting && <MeetingDetails value={session.meeting} onChange={session.setMeeting} surface={surface} disabled={frozen} />}
          <LazyNoteEditor value={doc} onChange={edit} editable={!frozen} surface={surface} placeholder="Write your note…" handleRef={editorHandle} onCursor={setCursor} noteId={noteId} fill />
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
