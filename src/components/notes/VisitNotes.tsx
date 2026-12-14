"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { newNoteDraftKey, readDraft, removeDraft, subscribeDrafts } from "@/lib/notes/drafts";
import { deletePrompt, formatNoteTime } from "@/lib/notes/format";
import { docText } from "@/lib/notes/doc";
import { dropStoredNote, storedNotes, subscribeNoteStore, type StoredNote } from "@/lib/notes/note-store";
import { syncAllNotes } from "@/lib/notes/note-sync";
import type { VisitNote } from "@/lib/notes/types";
import { RETRY_MS, useQueueFlusher, useWaitingParts } from "@/lib/notes/use-recording-queue";
import CropEstimateBox from "./CropEstimateBox";
import { deleteNoteEverywhere } from "./delete-note";
import LazyNoteEditor from "./LazyNoteEditor";
import NotePhotos, { COPY } from "./NotePhotos";
import NoteRecordings, { WaitingNotice } from "./NoteRecordings";
import NoteRow from "./NoteRow";
import NoteScreen from "./NoteScreen";
import NoteWriter from "./NoteWriter";
import { TAP, TONES, type NotesSurface } from "./tone";

const HOME_ZONE = "America/Sao_Paulo";

/** While a photo is being read or a recording typed up, look again this often (it may finish on another phone, or after the writer closed). */
const PENDING_RELOAD_MS = 15_000;

/**
 * The server signs every photo and recording link again on each load, with a new token, so the browser's cache
 * never hits, and a recording being played would start again. One already shown keeps the links it has; a link it
 * didn't have yet (a thumbnail stored since, a part uploaded since) is taken.
 */
function keepLinks(prev: VisitNote[], next: VisitNote[]): VisitNote[] {
  const had = new Map(prev.flatMap((n) => n.photos.map((p) => [p.id, p] as const)));
  const heard = new Map(prev.flatMap((n) => n.recordings.map((r) => [r.id, r.url] as const)));
  return next.map((n) => ({
    ...n,
    photos: n.photos.map((p) => {
      const old = had.get(p.id);
      return old ? { ...p, url: old.url ?? p.url, thumbUrl: old.thumbUrl ?? p.thumbUrl } : p;
    }),
    recordings: n.recordings.map((r) => ({ ...r, url: heard.get(r.id) ?? r.url })),
  }));
}

const NONE: StoredNote[] = [];

/** A kept copy with nothing typed in it: a new note whose recordings wait on this device, kept so it can be continued. */
const isBlank = (n: StoredNote) => docText(n.doc) === "";

/** This person's notes for the visit that the device still has to send, read again whenever the device's notes change. */
function useUnsentNotes(owner: string | null, itemId: string): StoredNote[] {
  const [read, setRead] = useState<{ key: string; notes: StoredNote[] }>({ key: "", notes: NONE });
  const key = owner ? `${owner}:${itemId}` : "";
  useEffect(() => {
    if (!owner) return;
    let live = true;
    let ticket = 0;
    const load = () => {
      const mine = ++ticket;
      void storedNotes(owner, { itemId, dirty: true }).then((notes) => {
        if (!live || mine !== ticket) return;
        const same = (a: StoredNote[]) => a.length === notes.length && a.every((n, i) => n.noteId === notes[i].noteId && n.isNew === notes[i].isNew);
        setRead((prev) => (prev.key === key && same(prev.notes) ? prev : { key, notes }));
      });
    };
    load();
    const off = subscribeNoteStore(load);
    return () => {
      live = false;
      off();
    };
  }, [owner, itemId, key]);
  return key !== "" && read.key === key ? read.notes : NONE;
}

// The Notes section of one company visit, on the staff calendar's visit popover and on the trip page.
// It keeps its own list, and after every change reloads it from GET /api/visit-notes, so both surfaces
// work the same way. A reload that fails keeps the list it has. Notes are listed as rows; a note opens on the
// full-screen note screen: written (a note you can edit, or a new one) or, for now, read. Notes and recordings kept
// on this device for this visit are sent from here and counted under the list.
export default function VisitNotes({
  itemId,
  initial,
  canWrite,
  surface,
  timeZone = HOME_ZONE,
  crop,
  headingLevel = 3,
  draftOwner = null,
  visit,
}: {
  itemId: string;
  tripKey: string;
  initial: VisitNote[];
  canWrite: boolean;
  surface: NotesSurface;
  /** The trip's clock for note times (tripTimeZone); São Paulo if not given. */
  timeZone?: string;
  /** Staff only: the visit's day and company (fantasy_name ?? name), so a host's crop estimate can go to sys. */
  crop?: { visitDay: string; companyName: string };
  /** One under the visit's own heading: 3 in the calendar's popover (under its h2), 5 on the trip page (under h4). */
  headingLevel?: 3 | 5;
  /** Whose notes and recordings are kept on this device (the server's draftOwnerOf, opaque); without it nothing is kept. */
  draftOwner?: string | null;
  /** The visit, for the note screen's top bar: the company as the visit shows it, and its day and time. */
  visit: { title: string; when: string };
}) {
  const tone = TONES[surface];
  const Heading = headingLevel === 5 ? "h5" : "h3";
  const headingId = useId();
  const [notes, setNotes] = useState(initial);
  const [writable, setWritable] = useState(canWrite);
  // The note screen: a note being written (id null for a new one) or read.
  const [open, setOpen] = useState<{ mode: "read"; id: string } | { mode: "write"; id: string | null } | null>(null);
  // The note the writer holds, as it reports it: a new note's planned id, which the list has once the server does.
  const [writerId, setWriterId] = useState<string | null>(null);
  const latest = useRef(0);
  // A link expired: the next reload that lands takes the server's links as they are.
  const freshLinks = useRef(false);
  const fetchingLinks = useRef(false);

  const reload = useCallback(async (): Promise<boolean> => {
    const ticket = ++latest.current;
    try {
      const res = await fetch(`/api/visit-notes?itemId=${encodeURIComponent(itemId)}`, { cache: "no-store" });
      if (!res.ok) return false;
      const body = (await res.json()) as { notes?: VisitNote[]; canWrite?: boolean };
      if (!Array.isArray(body.notes)) return false;
      const next = body.notes;
      // An older reload that answers late must not undo a newer one.
      if (ticket === latest.current) {
        const fresh = freshLinks.current;
        freshLinks.current = false;
        setNotes((prev) => (fresh ? next : keepLinks(prev, next)));
        if (typeof body.canWrite === "boolean") setWritable(body.canWrite);
      }
      return true;
    } catch {
      return false;
    }
  }, [itemId]);

  const changed = useCallback(() => void reload(), [reload]);

  // This device's recordings for this visit, still to upload, and its notes still to send. One that has gone
  // (uploaded, sent, or removed) is news.
  const waiting = useWaitingParts(draftOwner, { itemId });
  const unsent = useUnsentNotes(draftOwner, itemId);
  const { flush } = useQueueFlusher(draftOwner);
  const sendNotes = useCallback(() => {
    if (draftOwner) void syncAllNotes(draftOwner).catch(() => undefined);
  }, [draftOwner]);
  const tryAgain = useCallback(() => {
    flush();
    sendNotes();
  }, [flush, sendNotes]);
  // What the notice counts and the rows mark: notes with something in them. A blank copy only holds a note's id.
  const unsentText = unsent.filter((n) => !isBlank(n));
  const waitingIds = useRef<string[]>([]);
  useEffect(() => {
    const ids = [...waiting.map((p) => p.id), ...unsent.map((n) => n.noteId)];
    const gone = waitingIds.current.some((id) => !ids.includes(id));
    waitingIds.current = ids;
    if (gone) void reload();
  }, [waiting, unsent, reload]);

  // A blank copy has done its work once the list has the note its recordings made.
  useEffect(() => {
    if (!draftOwner || open !== null) return;
    for (const n of unsent) if (isBlank(n) && n.isNew && notes.some((x) => x.id === n.noteId)) void dropStoredNote(draftOwner, n.noteId);
  }, [unsent, notes, open, draftOwner]);

  // Notes kept here go up when the section appears, when the browser comes back online, and every RETRY_MS while one waits.
  useEffect(() => {
    sendNotes();
    window.addEventListener("online", sendNotes);
    return () => window.removeEventListener("online", sendNotes);
  }, [sendNotes]);
  const anyUnsent = unsent.length > 0;
  useEffect(() => {
    if (!anyUnsent) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") sendNotes();
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [anyUnsent, sendNotes]);

  // A new note typed here and not sent (the page reloaded, the popover closed): offered to continue. An older
  // version kept it as a draft in this browser's storage; the writer takes that over when it opens.
  const oldDraft = useSyncExternalStore(subscribeDrafts, () => readDraft(newNoteDraftKey(draftOwner, itemId)) !== null, () => false);
  const continuing = unsent.some((n) => n.isNew) || oldDraft;

  // Signed links last an hour: a page left open finds them expired. One reload at a time, however many photos ask.
  const linksExpired = useCallback(() => {
    freshLinks.current = true;
    if (fetchingLinks.current) return;
    fetchingLinks.current = true;
    void reload().finally(() => {
      fetchingLinks.current = false;
    });
  }, [reload]);

  // Looks again after each try, even one with no signal. Stops by itself once a reload comes back with
  // nothing pending: the server reports a photo still pending after 2 minutes, a recording after 10, as failed.
  // A part with no link hasn't reached Storage (it is on another phone): nothing is typing it up yet.
  const pending = notes.some((n) => n.photos.some((p) => p.status === "pending") || n.recordings.some((r) => r.status === "pending" && r.url !== null));
  const [polls, setPolls] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => void reload().then(() => setPolls((n) => n + 1)), PENDING_RELOAD_MS);
    return () => clearTimeout(timer);
  }, [pending, polls, reload]);

  function leave() {
    setOpen(null);
    setWriterId(null);
  }

  // "Add a note" starts a new note, or goes on with the one kept on this device for the visit. The server may have
  // it already (its recordings went up first): look again, and the writer is handed it when it comes.
  function openNew() {
    setWriterId(null);
    if (continuing) void reload();
    setOpen({ mode: "write", id: null });
  }

  function openRow(n: VisitNote) {
    setWriterId(null);
    setOpen(n.canEdit && writable ? { mode: "write", id: n.id } : { mode: "read", id: n.id });
  }

  function deleted(id: string) {
    setNotes((all) => all.filter((x) => x.id !== id));
    // A draft an older version kept for a new note planned for it goes with it.
    const key = newNoteDraftKey(draftOwner, itemId);
    if (readDraft(key)?.noteId === id) removeDraft(key);
    leave();
    void reload();
  }

  // Newest first.
  const listed = [...notes].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  // The writer is given the server's note once the list has it. It is never remounted for that (no key from the id).
  const writing = open?.mode === "write" ? (notes.find((n) => n.id === (writerId ?? open.id)) ?? null) : null;
  const showWriter = writable && open?.mode === "write" && (open.id === null || writerId !== null || writing !== null);
  const reading = open?.mode === "read" ? (notes.find((n) => n.id === open.id) ?? null) : null;

  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <Heading id={headingId} className={`text-xs font-semibold uppercase tracking-wide ${tone.dim}`}>
        Notes
      </Heading>
      {listed.length === 0 && !writable && <p className={`text-xs ${tone.faint}`}>No notes yet.</p>}
      {listed.length > 0 && (
        <ul className="space-y-2">
          {listed.map((n) => (
            <li key={n.id}>
              <NoteRow
                note={n}
                surface={surface}
                timeZone={timeZone}
                waitingHere={unsentText.some((u) => u.noteId === n.id) || waiting.some((p) => p.noteId === n.id)}
                onOpen={() => openRow(n)}
              />
            </li>
          ))}
        </ul>
      )}
      <WaitingNotice parts={waiting} notes={unsentText.length} surface={surface} onRetry={tryAgain} />
      {writable && (
        // Stays while the note screen is up, so focus comes back to it.
        <button
          type="button"
          onClick={openNew}
          className={`flex w-full items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-left text-xs font-medium ${tone.line} ${tone.dim} ${TAP}`}
        >
          <span aria-hidden="true" className="text-sm leading-none">+</span>
          {continuing ? "Continue your note" : "Add a note"}
        </button>
      )}
      {showWriter && (
        <NoteWriter
          itemId={itemId}
          note={writing}
          visit={visit}
          surface={surface}
          draftOwner={draftOwner}
          timeZone={timeZone}
          crop={crop}
          onNoteId={setWriterId}
          onClose={() => {
            leave();
            void reload();
          }}
          onChanged={changed}
          onLinksExpired={linksExpired}
          onDeleted={deleted}
        />
      )}
      {reading && (
        <ReadOnlyNote
          note={reading}
          visit={visit}
          surface={surface}
          timeZone={timeZone}
          crop={crop}
          draftOwner={draftOwner}
          recordingsHere={waiting.some((p) => p.noteId === reading.id)}
          onClose={leave}
          onChanged={changed}
          onLinksExpired={linksExpired}
          onDeleted={deleted}
        />
      )}
    </section>
  );
}

// A note that can't be edited, read on the note screen: who wrote it and when, its text, photos and recordings, and
// Delete for whoever may. A stop-gap: the reader replaces it.
function ReadOnlyNote({
  note,
  visit,
  surface,
  timeZone,
  crop,
  draftOwner,
  recordingsHere,
  onClose,
  onChanged,
  onLinksExpired,
  onDeleted,
}: {
  note: VisitNote;
  visit: { title: string; when: string };
  surface: NotesSurface;
  timeZone: string;
  crop?: { visitDay: string; companyName: string };
  draftOwner: string | null;
  /** This device has recordings of the note still waiting to upload: Delete takes them too. */
  recordingsHere: boolean;
  onClose: () => void;
  onChanged: () => void;
  onLinksExpired: () => void;
  onDeleted: (noteId: string) => void;
}) {
  const tone = TONES[surface];
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <NoteScreen
      label={`Note on ${visit.title}`}
      title={visit.title}
      when={visit.when}
      surface={surface}
      onClose={onClose}
      closeDisabled={deleting}
      actions={null}
      footer={
        <>
          {error && (
            <p role="alert" className={`mb-1.5 text-xs ${tone.error}`}>
              {error}
            </p>
          )}
          {note.canDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void remove()}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${tone.secondary} ${TAP}`}
            >
              {deleting ? "Deleting…" : "Delete"}
            </button>
          )}
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className={`font-semibold ${tone.ink}`}>{note.authorName}</span>
        <time dateTime={note.createdAt} className={tone.dim}>
          {formatNoteTime(note.createdAt, timeZone)}
        </time>
        {note.shareWithHost && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${tone.chip}`}>Shared with host</span>}
      </div>
      {note.text.trim() !== "" && <LazyNoteEditor value={note.content} editable={false} surface={surface} />}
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
      {crop && <CropEstimateBox note={note} visitDay={crop.visitDay} companyName={crop.companyName} surface={surface} timeZone={timeZone} onAdded={onChanged} />}
    </NoteScreen>
  );
}
