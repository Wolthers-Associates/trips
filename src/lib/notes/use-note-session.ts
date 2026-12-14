// Browser only. One meeting note while it is being written: every change is kept on the device at once, goes to the
// server SYNC_DELAY_MS after the last change, and the hook says where the note stands. The device's copy
// (note-store) is the source of truth and syncNote sends it. With no owner (nobody known to keep for), or once the
// device has refused to keep, the hook holds the note itself and sends it with sendNote; it is then never "on the
// device", and a send that fails says "not kept".
import { useCallback, useEffect, useRef, useState } from "react";
import { EMPTY_DOC } from "./doc";
import { newNoteId } from "./ids";
import { adoptDraft, keepNote, storedNote, storedNotes, type StoredNote } from "./note-store";
import { loadTheirs as dropTheirs, sendNote, SYNC_DELAY_MS, syncNote, type SyncOptions, type SyncOutcome } from "./note-sync";
import type { NoteDoc, VisitNote } from "./types";
import { RETRY_MS } from "./use-recording-queue";

export type SaveStatus = "idle" | "saving" | "saved" | "on-device" | "not-kept" | "empty" | "conflict" | "refused";

interface Args {
  owner: string | null;
  itemId: string;
  /** The note as the server has it, or null for a new one. */
  note: VisitNote | null;
  /** The server has photos or recordings for it. */
  hasMedia: boolean;
}

/** What the hook knows about the note, read by the timers and the sends (so they never see a stale render). */
interface Live {
  noteId: string;
  isNew: boolean;
  baseUpdatedAt: string | null;
  doc: NoteDoc;
  template: string | null;
  shareWithHost: boolean;
  /** The device is keeping the note (an owner, and the last keep worked). */
  kept: boolean;
  /** Counts changes, so a send can tell that typing arrived while it was out. */
  version: number;
  changedAt: number;
}

export function useNoteSession({ owner, itemId, note, hasMedia }: Args) {
  const live = useRef<Live | null>(null);
  if (live.current === null) {
    live.current = {
      noteId: note?.id ?? newNoteId(),
      isNew: note === null,
      baseUpdatedAt: note?.updatedAt ?? null,
      doc: note?.content ?? EMPTY_DOC,
      template: note?.template ?? null,
      shareWithHost: note?.shareWithHost ?? false,
      kept: owner !== null,
      version: 0,
      changedAt: 0,
    };
  }
  const args = useRef({ owner, itemId, note, hasMedia });
  args.current = { owner, itemId, note, hasMedia };

  const [ready, setReady] = useState(false);
  const [noteId, setNoteId] = useState(live.current.noteId);
  const [doc, setDocState] = useState<NoteDoc>(live.current.doc);
  const [template, setTemplateState] = useState<string | null>(live.current.template);
  const [shareWithHost, setShareState] = useState(live.current.shareWithHost);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [onServer, setOnServer] = useState(note !== null);

  const mounted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  // After "Load that version": the next version of the note to arrive from the server replaces what is shown.
  const awaitingTheirs = useRef<string | null>(null);

  const show = useCallback((s: SaveStatus, m: string | null = null) => {
    if (!mounted.current) return;
    setStatus(s);
    setMessage(m);
  }, []);

  const showLive = useCallback((l: Live) => {
    setNoteId(l.noteId);
    setDocState(l.doc);
    setTemplateState(l.template);
    setShareState(l.shareWithHost);
    setOnServer(!l.isNew);
  }, []);

  // Open: adopt an old draft, then take the device's dirty copy if there is one, else the server's note.
  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    const l = live.current!;
    const server = args.current.note;
    const fromServer = (): Live => ({
      ...l,
      noteId: server?.id ?? newNoteId(),
      isNew: server === null,
      baseUpdatedAt: server?.updatedAt ?? null,
      doc: server?.content ?? EMPTY_DOC,
      template: server?.template ?? null,
      shareWithHost: server?.shareWithHost ?? false,
      kept: owner !== null,
    });
    void (async () => {
      let next = fromServer();
      let dirty = false;
      if (owner) {
        try {
          await adoptDraft(owner, itemId, server ? { noteId: server.id, baseUpdatedAt: server.updatedAt, shareWithHost: server.shareWithHost } : null);
          // adoptDraft says nothing when the store already held a dirty copy, so the store is what is asked.
          const kept = server ? await storedNote(owner, server.id) : (await storedNotes(owner, { itemId })).find((n) => n.isNew && n.dirty);
          if (kept?.dirty) {
            dirty = true;
            next = { ...next, noteId: kept.noteId, isNew: kept.isNew, baseUpdatedAt: kept.baseUpdatedAt, doc: kept.doc, template: kept.template, shareWithHost: kept.shareWithHost };
          }
        } catch {
          // The device can't be read: the server's version is shown.
        }
      }
      if (cancelled) return;
      Object.assign(l, next);
      showLive(l);
      setStatus(dirty ? "on-device" : "idle");
      setMessage(null);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    // A different person, visit or note is a different session.
  }, [owner, itemId, note?.id]);

  const send = useCallback((opts: SyncOptions = {}, quiet = false): Promise<SyncOutcome> => {
    const run = chain.current.then(async (): Promise<SyncOutcome> => {
      const l = live.current!;
      const { owner: who, itemId: item, hasMedia: media } = args.current;
      const version = l.version;
      if (!quiet) show("saving");
      let outcome: SyncOutcome;
      if (who && l.kept) {
        outcome = await syncNote(who, l.noteId, { hasMedia: media, ...opts });
        // The save moved the note's base (and, for a re-keyed note, its id): what is kept next must carry them.
        l.noteId = outcome.noteId;
        const copy = await storedNote(who, l.noteId);
        if (copy) {
          l.isNew = copy.isNew;
          l.baseUpdatedAt = copy.baseUpdatedAt;
        } else if (outcome.kind === "saved") {
          l.isNew = false;
          l.baseUpdatedAt = outcome.updatedAt;
        }
      } else {
        const sent: StoredNote = {
          owner: who ?? "", itemId: item, noteId: l.noteId, doc: l.doc, template: l.template, shareWithHost: l.shareWithHost,
          isNew: l.isNew, baseUpdatedAt: l.baseUpdatedAt, dirty: true, changedAt: l.changedAt,
        };
        const { result, next } = await sendNote(sent, { hasMedia: media, ...opts });
        l.noteId = next.noteId;
        l.isNew = next.isNew;
        l.baseUpdatedAt = next.baseUpdatedAt;
        outcome = { ...result, noteId: next.noteId };
      }
      if (mounted.current) {
        setNoteId(l.noteId);
        setOnServer(!l.isNew);
      }
      switch (outcome.kind) {
        case "saved":
          show(l.version === version ? "saved" : "saving");
          break;
        case "waiting":
          show(who && l.kept ? "on-device" : "not-kept");
          break;
        case "empty":
          show("empty");
          break;
        case "conflict":
          show("conflict");
          break;
        case "refused":
          show("refused", outcome.message);
          break;
      }
      return outcome;
    });
    chain.current = run.catch(() => undefined);
    return run;
  }, [show]);

  /** One change: shown, kept on the device now, and sent after the wait. */
  const change = useCallback(
    (patch: Partial<Pick<Live, "doc" | "template" | "shareWithHost">>) => {
      const l = live.current!;
      Object.assign(l, patch);
      l.version += 1;
      l.changedAt = Math.max(Date.now(), l.changedAt + 1);
      const who = args.current.owner;
      if (who && l.kept) {
        const mine = l.changedAt;
        const copy: StoredNote = {
          owner: who, itemId: args.current.itemId, noteId: l.noteId, doc: l.doc, template: l.template, shareWithHost: l.shareWithHost,
          isNew: l.isNew, baseUpdatedAt: l.baseUpdatedAt, dirty: true, changedAt: mine,
        };
        void keepNote(copy).then((ok) => {
          if (!ok) l.kept = false; // from here the hook holds the note and sends it itself
        });
      }
      show("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void send().catch(() => undefined);
      }, SYNC_DELAY_MS);
    },
    [send, show],
  );

  const setDoc = useCallback((next: NoteDoc) => { setDocState(next); change({ doc: next }); }, [change]);
  const setTemplate = useCallback((id: string | null) => { setTemplateState(id); change({ template: id }); }, [change]);
  const setShareWithHost = useCallback((on: boolean) => { setShareState(on); change({ shareWithHost: on }); }, [change]);

  const flush = useCallback(
    (opts?: { expectPhotos?: boolean }) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      return send(opts ?? {});
    },
    [send],
  );

  const keepMine = useCallback(async () => {
    await send({ keepMine: true });
  }, [send]);

  const loadTheirs = useCallback(async () => {
    const l = live.current!;
    const { owner: who, note: server } = args.current;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (who) await dropTheirs(who, l.noteId);
    if (!server) return;
    // The caller reloads the list; until the new version arrives, the one the page already had is shown.
    awaitingTheirs.current = server.updatedAt;
    Object.assign(l, {
      noteId: server.id, isNew: false, baseUpdatedAt: server.updatedAt, doc: server.content, template: server.template, shareWithHost: server.shareWithHost,
      kept: who !== null, version: l.version + 1,
    });
    showLive(l);
    show("idle");
  }, [show, showLive]);

  // The reloaded note arrives after "Load that version": it becomes the base, so the next save isn't a conflict again.
  const serverStamp = note?.updatedAt ?? null;
  useEffect(() => {
    const server = args.current.note;
    if (!server || awaitingTheirs.current === null || awaitingTheirs.current === server.updatedAt) return;
    awaitingTheirs.current = null;
    const l = live.current!;
    Object.assign(l, { baseUpdatedAt: server.updatedAt, doc: server.content, template: server.template, shareWithHost: server.shareWithHost });
    showLive(l);
  }, [serverStamp, showLive]);

  // Waiting for signal: try again when the browser says it is back, and every RETRY_MS while the page is in view.
  const waiting = status === "on-device" || status === "not-kept";
  useEffect(() => {
    if (!waiting) return;
    const retry = () => {
      if (document.visibilityState === "visible") void send({}, true).catch(() => undefined);
    };
    window.addEventListener("online", retry);
    const every = setInterval(retry, RETRY_MS);
    return () => {
      window.removeEventListener("online", retry);
      clearInterval(every);
    };
  }, [waiting, send]);

  return { ready, noteId, doc, setDoc, template, setTemplate, shareWithHost, setShareWithHost, status, message, onServer, flush, keepMine, loadTheirs };
}
