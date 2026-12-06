"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { newNoteDraftKey, readDraft, removeDraft, subscribeDrafts } from "@/lib/notes/drafts";
import { dropNoteParts, flushSettled } from "@/lib/notes/recording-queue";
import type { VisitNote } from "@/lib/notes/types";
import { useQueueFlusher, useWaitingParts } from "@/lib/notes/use-recording-queue";
import CropEstimateBox from "./CropEstimateBox";
import NoteCard from "./NoteCard";
import NoteComposer from "./NoteComposer";
import { WaitingNotice } from "./NoteRecordings";
import { TAP, TONES, type NotesSurface } from "./tone";

const HOME_ZONE = "America/Sao_Paulo";

/** While a photo is being read or a recording typed up, look again this often (it may finish on another phone, or after the composer closed). */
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

/** The new note typed here and not saved, if any: its planned id, "" for a draft from before planned ids. */
function newDraftId(key: string | null): string | null {
  const draft = readDraft(key);
  return draft ? (draft.noteId ?? "") : null;
}

// The Notes section of one company visit, on the staff calendar's visit popover and on the trip page.
// It keeps its own list, and after every change reloads it from GET /api/visit-notes, so both surfaces
// work the same way. A reload that fails keeps the list it has. Notes are read here, as cards; a note being
// written or edited opens on the full-screen note screen. Recordings waiting on this phone for this visit are
// uploaded from here and counted under the notes.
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
  /** Whose drafts (the server's draftOwnerOf, opaque); without it nothing typed is kept on the phone. */
  draftOwner?: string | null;
  /** The visit, for the note screen's top bar: the company as the visit shows it, and its day and time. */
  visit: { title: string; when: string };
}) {
  const tone = TONES[surface];
  const Heading = headingLevel === 5 ? "h5" : "h3";
  const headingId = useId();
  const [notes, setNotes] = useState(initial);
  const [writable, setWritable] = useState(canWrite);
  // The note screen: a new note (Add a note, Continue your note), or an edit of a saved one.
  const [open, setOpen] = useState<{ mode: "new" } | { mode: "edit"; id: string } | null>(null);
  const [composerKey, setComposerKey] = useState(0);
  // The new note's id once the server has it: its first photo created it, or its recordings did before it opened.
  const [draftId, setDraftId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A new note typed here and not saved (the page reloaded, the popover closed): offered to continue.
  const newDraft = useSyncExternalStore(subscribeDrafts, () => newDraftId(newNoteDraftKey(draftOwner, itemId)), () => null);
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

  // This phone's recordings for this visit, still to upload. One that has gone (uploaded, or removed) is news.
  const waiting = useWaitingParts(draftOwner, { itemId });
  const { flush } = useQueueFlusher(draftOwner);
  const waitingIds = useRef<string[]>([]);
  useEffect(() => {
    const ids = waiting.map((p) => p.id);
    const gone = waitingIds.current.some((id) => !ids.includes(id));
    waitingIds.current = ids;
    if (gone) void reload();
  }, [waiting, reload]);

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

  async function afterSave() {
    setNotice(null);
    setNotice((await reload()) ? null : "Saved. Reload the page to see it.");
  }

  function closeComposer() {
    setOpen(null);
    setDraftId(null);
    setComposerKey((k) => k + 1);
  }

  // Continuing a note the server already has under its planned id (its photos or recordings got there first)
  // edits that note, with what was typed on top. Its recordings may have made it since this list was loaded:
  // look again, and the screen takes it when it comes.
  function openNew() {
    setNotice(null);
    if (newDraft && !notes.some((n) => n.id === newDraft)) void reload();
    setOpen({ mode: "new" });
  }

  // The new note being written, once the list has it: its first photo created it, or the note its draft was
  // planned for is there (its recordings went up first, before it opened or while it is open).
  const newId = draftId ?? (open?.mode === "new" && newDraft && notes.some((n) => n.id === newDraft) ? newDraft : null);
  // Newest first; the new note being written isn't listed twice.
  const listed = [...notes]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .filter((n) => n.id !== newId);
  const draft = newId ? (notes.find((n) => n.id === newId) ?? null) : null;
  const edited = open?.mode === "edit" ? (notes.find((n) => n.id === open.id) ?? null) : null;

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
              <NoteCard
                note={n}
                surface={surface}
                timeZone={timeZone}
                // The note a new note's draft was planned for: Edit goes on with what was typed.
                onEdit={() => (newDraft && n.id === newDraft ? openNew() : setOpen({ mode: "edit", id: n.id }))}
                // Its recordings still on this phone go first, and an upload under way ends: none of it goes up after.
                beforeDelete={async () => {
                  if (draftOwner) await dropNoteParts(draftOwner, n.id);
                  await flushSettled();
                }}
                recordingsHere={waiting.some((p) => p.noteId === n.id)}
                onDeleted={(id) => {
                  setNotes((all) => all.filter((x) => x.id !== id));
                  // A new note's draft planned for it goes with it.
                  if (newDraft === id) removeDraft(newNoteDraftKey(draftOwner, itemId));
                  void reload();
                }}
                onChanged={changed}
                onLinksExpired={linksExpired}
              >
                {crop && (
                  <CropEstimateBox
                    note={n}
                    visitDay={crop.visitDay}
                    companyName={crop.companyName}
                    surface={surface}
                    timeZone={timeZone}
                    onAdded={changed}
                  />
                )}
              </NoteCard>
            </li>
          ))}
        </ul>
      )}
      <WaitingNotice parts={waiting} surface={surface} onRetry={flush} />
      {notice && <p className={`text-xs ${tone.dim}`}>{notice}</p>}
      {writable && (
        // Stays while the note screen is up, so focus comes back to it.
        <button
          type="button"
          onClick={openNew}
          className={`flex w-full items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-left text-xs font-medium ${tone.line} ${tone.dim} ${TAP}`}
        >
          <span aria-hidden="true" className="text-sm leading-none">+</span>
          {newDraft !== null ? "Continue your note" : "Add a note"}
        </button>
      )}
      {writable && open?.mode === "new" && (
        <NoteComposer
          key={composerKey}
          itemId={itemId}
          note={draft}
          isNew
          visit={visit}
          surface={surface}
          onCreated={(id) => {
            setDraftId(id);
            void reload();
          }}
          onSaved={() => {
            closeComposer();
            void afterSave();
          }}
          onCancel={() => {
            const hadDraft = newId !== null;
            closeComposer();
            if (hadDraft) void reload();
          }}
          onChanged={changed}
          onLinksExpired={linksExpired}
          draftOwner={draftOwner}
          timeZone={timeZone}
        />
      )}
      {writable && edited && (
        <NoteComposer
          key={`${composerKey}:${edited.id}`}
          itemId={itemId}
          note={edited}
          isNew={false}
          visit={visit}
          surface={surface}
          onCreated={() => {}}
          onSaved={() => {
            closeComposer();
            void afterSave();
          }}
          onCancel={closeComposer}
          onChanged={changed}
          onLinksExpired={linksExpired}
          draftOwner={draftOwner}
          timeZone={timeZone}
        />
      )}
    </section>
  );
}
