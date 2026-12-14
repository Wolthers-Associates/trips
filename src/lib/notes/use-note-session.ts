// Browser only. One meeting note while it is being written: every change is kept on the device at once, goes to the
// server SYNC_DELAY_MS after the last change, and the hook says where the note stands. The device's copy
// (note-store) is the source of truth and syncNote sends it. With no owner (nobody known to keep for), or once the
// device has refused to keep, the hook holds the note itself and sends it with sendNote; it is then never "on the
// device", and a send that fails says "not kept".
import { useCallback, useEffect, useRef, useState } from "react";
import { isMeetingAnchor } from "./anchor";
import { EMPTY_DOC } from "./doc";
import { newNoteId } from "./ids";
import { adoptDraft, dropStoredNote, keepNote, storedNote, storedNotes, type StoredNote } from "./note-store";
import { CLOSE_WAIT_MS, holdNote, loadTheirs as dropTheirs, sendNote, OPEN_WAIT_MS, SEND_LIMIT_MS, settledSends, SYNC_DELAY_MS, syncNote, type SyncOptions, type SyncOutcome } from "./note-sync";
import type { MeetingInfo, NoteDoc, VisitNote } from "./types";
import { RETRY_MS } from "./use-recording-queue";

export type SaveStatus = "idle" | "saving" | "saved" | "on-device" | "not-kept" | "empty" | "conflict" | "refused";

/**
 * What is left unsent once a flush has ended, as the session knows it:
 * - "nothing": the server has what is on screen, or nothing changed since the note was opened, loaded or last saved;
 * - "on-device": the device's copy holds exactly what is on screen (the last keep worked);
 * - "memory-only": only this session has it (nobody to keep for, or the device stopped keeping): closing loses it.
 */
export type Left = "nothing" | "on-device" | "memory-only";
/** What flush resolves: the send's outcome, and what is left unsent after it. */
export type FlushOutcome = SyncOutcome & { left: Left };
/** What flushForClose resolves: the send's outcome, or "sending" when the send was still out at CLOSE_WAIT_MS. */
export type CloseOutcome = FlushOutcome | { kind: "sending"; noteId: string; left: "nothing" | "on-device" };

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
  /** A meeting note's title and company; null on a visit note. */
  meeting: MeetingInfo | null;
  /** The device is keeping the note (an owner, and the last keep worked). */
  kept: boolean;
  /** Counts changes, so a send can tell that typing arrived while it was out. */
  version: number;
  /** The `version` the server is known to have (-1: the opened copy was the device's, which the server lacks). */
  serverVersion: number;
  /** The `version` the device's copy holds (-1: none). */
  keptVersion: number;
  changedAt: number;
  /** Held in memory only: the document of the last send whose answer never came (note-store's `unanswered`). */
  unanswered?: NoteDoc;
}

/** A new meeting note: no title and no company yet. */
export const NO_MEETING_INFO: MeetingInfo = { title: "", companyId: null, companyName: null };

/** What the note says of its meeting: the server's, or, for a new note at a meeting anchor, nothing yet. */
const meetingOf = (anchor: string, note: VisitNote | null): MeetingInfo | null =>
  note?.meeting ?? (isMeetingAnchor(anchor) ? NO_MEETING_INFO : null);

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
      meeting: meetingOf(itemId, note),
      kept: owner !== null,
      version: 0,
      serverVersion: 0,
      keptVersion: -1,
      changedAt: 0,
    };
  }
  const args = useRef({ owner, itemId, note, hasMedia });
  args.current = { owner, itemId, note, hasMedia };

  const [ready, setReady] = useState(false);
  // The setters below read this, not `ready`, so they stay the same functions: nothing is written before the open finished.
  const readyRef = useRef(false);
  const [noteId, setNoteId] = useState(live.current.noteId);
  const [doc, setDocState] = useState<NoteDoc>(live.current.doc);
  const [template, setTemplateState] = useState<string | null>(live.current.template);
  const [shareWithHost, setShareState] = useState(live.current.shareWithHost);
  const [meeting, setMeetingState] = useState<MeetingInfo | null>(live.current.meeting);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [onServer, setOnServer] = useState(note !== null);

  const mounted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  // "Load that version", from the tap until their version is on screen (or the reload failed): nothing can be
  // changed, so nothing typed meanwhile is replaced on screen or left on the device on the old base.
  const [loadingTheirs, setLoadingTheirs] = useState(false);
  const loadingRef = useRef(false);
  // Counts reloads that came back: each time, the note as the page now has it is theirs.
  const [theirsCame, setTheirsCame] = useState(0);
  // Keeps land in the order they were made: a late one must never write over a newer one. `pending` counts them, so a
  // keep with nothing ahead of it is called at once.
  const keeping = useRef<Promise<unknown>>(Promise.resolve());
  // How many of the session's own sends have had their outcome applied (a late outcome is skipped once one has).
  const ownSettled = useRef(0);
  const pending = useRef(0);
  const opened = useRef<{ owner: string | null; itemId: string } | null>(null);
  const openTicket = useRef(0);
  // Stopped by halt (a delete is under way): the timer and the retries send nothing until the next change.
  const halted = useRef(false);
  // The hold on this note in note-sync, so the Notes section's own sending leaves it to this session.
  const holding = useRef<{ key: string; release: () => void } | null>(null);
  const holdAs = useCallback((who: string | null, id: string) => {
    // Never after the screen has gone: nothing would release it, and the note would never upload from the section.
    if (!who || !mounted.current) return;
    const key = `${who}:${id}`;
    if (holding.current?.key === key) return;
    const next = holdNote(who, id);
    holding.current?.release();
    holding.current = { key, release: next };
  }, []);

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
    setMeetingState(l.meeting);
    setOnServer(!l.isNew);
  }, []);

  // Open: adopt an old draft, then take the device's dirty copy if there is one, else the server's note.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      holding.current?.release();
      holding.current = null;
    };
  }, []);

  useEffect(() => {
    const l = live.current!;
    const server = args.current.note;
    // The server's copy of the note this hook already holds (one it just created or re-keyed) is not another note:
    // nothing is reopened, and what is being typed stays. Nor is the note going away (deleted elsewhere, or re-keyed)
    // while it is open: the session goes on as it is.
    if (opened.current && opened.current.owner === owner && opened.current.itemId === itemId && (!server || server.id === l.noteId)) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    let cancelled = false;
    // Which open this is: a late send's outcome belongs to the open it was found by, and to no later one.
    const ticket = ++openTicket.current;
    const fromServer = (): Live => ({
      ...l,
      noteId: server?.id ?? newNoteId(),
      isNew: server === null,
      baseUpdatedAt: server?.updatedAt ?? null,
      doc: server?.content ?? EMPTY_DOC,
      template: server?.template ?? null,
      shareWithHost: server?.shareWithHost ?? false,
      meeting: meetingOf(itemId, server),
      kept: owner !== null,
    });
    void (async () => {
      let next = fromServer();
      let dirty = false;
      let late: { id: string; outcome: Promise<SyncOutcome | undefined> } | null = null;
      if (owner) {
        try {
          await adoptDraft(owner, itemId, server ? { noteId: server.id, baseUpdatedAt: server.updatedAt, shareWithHost: server.shareWithHost } : null);
          // adoptDraft says nothing when the store already held a dirty copy, so the store is what is asked.
          const readKept = () => (server ? storedNote(owner, server.id) : storedNotes(owner, { itemId }).then((all) => all.find((n) => n.isNew && n.dirty)));
          let kept = await readKept();
          // From here this session is the note's one sender. A send already under way for it (the Notes section's)
          // settles first, and the copy is read after it, so nothing moves the note's base under the session. A send
          // that stalls is not waited for beyond OPEN_WAIT_MS: the session opens with what the device holds, and the
          // send's outcome is applied when it lands.
          const id = kept?.noteId ?? next.noteId;
          if (!cancelled) holdAs(owner, id);
          const inflight = settledSends(owner, id);
          let cap: ReturnType<typeof setTimeout> | undefined;
          const settled = await Promise.race([
            inflight.then((o) => ({ o })),
            new Promise<null>((resolve) => {
              cap = setTimeout(() => resolve(null), OPEN_WAIT_MS);
            }),
          ]);
          clearTimeout(cap);
          if (settled) {
            // The copy found first, read again by its id (the one the send left it under, if the server re-keyed it):
            // a send that landed meanwhile left it saved and clean, and it is still this note.
            const at = settled.o?.noteId ?? id;
            kept = kept ? await storedNote(owner, at) : await readKept();
            if (kept && kept.noteId !== id && !cancelled) holdAs(owner, kept.noteId);
          } else {
            late = { id, outcome: inflight };
          }
          // A clean copy is the server's version as of one of this device's own saves: newer than the page's note (or
          // a new note's, which the page doesn't have yet), it is the one to go on from (the list hasn't refreshed
          // yet); otherwise the page's note is.
          const newer = !!kept && !!kept.baseUpdatedAt && (!server || Date.parse(kept.baseUpdatedAt) > Date.parse(server.updatedAt));
          if (kept && (kept.dirty || newer)) {
            dirty = kept.dirty;
            next = { ...next, noteId: kept.noteId, isNew: kept.isNew, baseUpdatedAt: kept.baseUpdatedAt, doc: kept.doc, template: kept.template, shareWithHost: kept.shareWithHost, meeting: kept.meeting ?? next.meeting };
          }
        } catch {
          // The device can't be read: the server's version is shown.
        }
      }
      if (cancelled) return;
      // Only an open that finished counts: StrictMode (and a note that goes away and back) cancels the first one.
      opened.current = { owner, itemId };
      Object.assign(l, next);
      // A dirty copy was typed here and the server lacks it; the device holds it.
      l.serverVersion = dirty ? l.version - 1 : l.version;
      l.keptVersion = dirty ? l.version : -1;
      showLive(l);
      setStatus(dirty ? "on-device" : "idle");
      setMessage(null);
      readyRef.current = true;
      setReady(true);
      if (late && owner) {
        // The stalled send lands: its outcome is the session's, like one of its own sends, and is applied at once, in
        // the order the sends ran. Never after the screen has gone, for a later open, or when an own send has settled
        // since the open (that send ran after this one in note-sync's chain, so what it settled already includes it).
        // After a halt (a delete under way) it is taken in memory only, its id and base, with nothing kept and the
        // status line as it was: if the delete fails, the session goes on from the note as the server has it.
        const { id, outcome } = late;
        const openedAt = l.version;
        const ownAtOpen = ownSettled.current;
        void outcome.then((o) => {
          if (!o || ticket !== openTicket.current || !mounted.current || ownSettled.current !== ownAtOpen) return;
          applyOutcome(owner, o, id, openedAt);
          setNoteId(l.noteId);
          setOnServer(!l.isNew);
          if (halted.current) return;
          showOutcome(o, l.version === openedAt);
          void rekeep(owner, id, openedAt).catch(() => undefined);
        });
      }
    })();
    return () => {
      cancelled = true;
    };
    // A different person, visit or note is a different session.
  }, [owner, itemId, note?.id]);

  /** Keeps the note as it is now, after any keep still on its way. Resolves whether the device kept it. */
  const keepLive = useCallback((): Promise<boolean> => {
    const l = live.current!;
    const { owner: who, itemId: item } = args.current;
    if (!who || !l.kept) return Promise.resolve(false);
    const run = () => {
      // Built when it is its turn, so a keep that waited still writes the newest text on the newest base.
      const ver = l.version;
      const copy: StoredNote = {
        owner: who, itemId: item, noteId: l.noteId, doc: l.doc, template: l.template, shareWithHost: l.shareWithHost, meeting: l.meeting,
        isNew: l.isNew, baseUpdatedAt: l.baseUpdatedAt, dirty: true, changedAt: l.changedAt,
      };
      return keepNote(copy).then((ok) => {
        if (!ok) l.kept = false; // from here the hook holds the note and sends it itself
        else l.keptVersion = Math.max(l.keptVersion, ver);
        return ok;
      });
    };
    const p = pending.current === 0 ? run() : keeping.current.then(run);
    pending.current += 1;
    keeping.current = p.then(
      () => undefined,
      () => undefined,
    ).then(() => {
      pending.current -= 1;
    });
    return p;
  }, []);

  const leftOf = useCallback((l: Live): Left => {
    if (l.version === l.serverVersion) return "nothing";
    return args.current.owner && l.kept && l.keptVersion === l.version ? "on-device" : "memory-only";
  }, []);

  /**
   * Takes a send's outcome into the session: the save moved the note's base (and, for a re-keyed note, its id), so what
   * is kept next must carry them. They come from the outcome, not from reading the store back: a keep made as the
   * save landed may already have been written over the settled copy. `version` is the version that was sent.
   */
  const applyOutcome = useCallback(
    (who: string, outcome: SyncOutcome, startedAs: string, version: number): void => {
      const l = live.current!;
      if (outcome.kind === "saved") {
        l.isNew = false;
        l.baseUpdatedAt = outcome.updatedAt;
        l.serverVersion = version;
      } else if (outcome.noteId !== startedAs) {
        l.isNew = true; // re-keyed and not yet sent: the server has nothing under the new id
        l.baseUpdatedAt = null;
      }
      l.noteId = outcome.noteId;
      holdAs(who, l.noteId);
    },
    [holdAs],
  );

  /**
   * Typing that arrived while a save was landing was kept on the old id and base (a keep is a plain write). Keep it
   * again on the new ones, then remove what was written under an id the save moved away from.
   */
  const rekeep = useCallback(
    async (who: string, startedAs: string, version: number): Promise<void> => {
      const l = live.current!;
      if (l.kept && (l.version !== version || pending.current > 0)) {
        const ok = await keepLive();
        if (ok && l.noteId !== startedAs) await dropStoredNote(who, startedAs);
      }
    },
    [keepLive],
  );

  const settleOutcome = useCallback(
    async (who: string, outcome: SyncOutcome, startedAs: string, version: number): Promise<void> => {
      applyOutcome(who, outcome, startedAs, version);
      await rekeep(who, startedAs, version);
    },
    [applyOutcome, rekeep],
  );

  /** What the line says of an outcome; `current` is whether nothing was typed since the send began. */
  const showOutcome = useCallback(
    (outcome: SyncOutcome, current: boolean) => {
      switch (outcome.kind) {
        case "saved":
          show(current ? "saved" : "saving");
          break;
        case "conflict":
          show("conflict");
          break;
        case "refused":
          show("refused", outcome.message);
          break;
        default:
          break;
      }
    },
    [show],
  );

  const send = useCallback((opts: SyncOptions = {}, quiet = false): Promise<FlushOutcome> => {
    const run = chain.current.then(async (): Promise<FlushOutcome> => {
      const l = live.current!;
      const { owner: who, itemId: item, hasMedia: media } = args.current;
      const version = l.version;
      const startedAs = l.noteId;
      if (!quiet) show("saving");
      let outcome: SyncOutcome;
      // A note nobody has typed in isn't kept yet; photos need it on the server, so it is kept first.
      if (opts.expectPhotos && l.isNew && who && l.kept) void keepLive();
      // Changes made a moment ago are still being written to the device; the save reads the device's copy, so it
      // waits for them (Done pressed right after typing must send that typing), and so does what is said of it.
      if (who) await keeping.current;
      if (who && l.kept) {
        outcome = await syncNote(who, l.noteId, { hasMedia: media, ...opts });
        await settleOutcome(who, outcome, startedAs, version);
        ownSettled.current += 1;
      } else {
        const sent: StoredNote = {
          owner: who ?? "", itemId: item, noteId: l.noteId, doc: l.doc, template: l.template, shareWithHost: l.shareWithHost, meeting: l.meeting,
          isNew: l.isNew, baseUpdatedAt: l.baseUpdatedAt, dirty: true, changedAt: l.changedAt,
          ...(l.unanswered ? { unanswered: l.unanswered } : {}),
        };
        const { result, next } = await sendNote(sent, { hasMedia: media, ...opts });
        l.noteId = next.noteId;
        l.isNew = next.isNew;
        l.baseUpdatedAt = next.baseUpdatedAt;
        l.unanswered = next.unanswered;
        outcome = { ...result, noteId: next.noteId };
        if (result.kind === "saved") {
          l.serverVersion = version;
          // The device stopped keeping: a copy it still holds is older than what the server now has. Left there it
          // would be sent again, over the newer text, once nothing holds the note.
          if (who) {
            await dropStoredNote(who, startedAs);
            if (l.noteId !== startedAs) await dropStoredNote(who, l.noteId);
          }
        }
      }
      if (!(who && l.kept)) ownSettled.current += 1;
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
      return { ...outcome, left: leftOf(l) };
    });
    chain.current = run.catch(() => undefined);
    return run;
  }, [show, keepLive, holdAs, leftOf, settleOutcome]);

  /** One change: shown, kept on the device now, and sent after the wait. */
  const change = useCallback(
    (patch: Partial<Pick<Live, "doc" | "template" | "shareWithHost" | "meeting">>) => {
      const l = live.current!;
      Object.assign(l, patch);
      halted.current = false;
      l.version += 1;
      l.changedAt = Math.max(Date.now(), l.changedAt + 1);
      void keepLive();
      show("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        if (halted.current) return;
        void send().catch(() => undefined);
      }, SYNC_DELAY_MS);
    },
    [send, show, keepLive],
  );

  // Nothing changes before the session is ready: until the open has read the device's copy, `live` holds the page's
  // note, and a keep of that (plus the change) would write over a draft that has not been read yet.
  // Nor while their version is being loaded.
  const setDoc = useCallback((next: NoteDoc) => { if (!readyRef.current || loadingRef.current) return; setDocState(next); change({ doc: next }); }, [change]);
  const setTemplate = useCallback((id: string | null) => { if (!readyRef.current || loadingRef.current) return; setTemplateState(id); change({ template: id }); }, [change]);
  const setShareWithHost = useCallback((on: boolean) => { if (!readyRef.current || loadingRef.current) return; setShareState(on); change({ shareWithHost: on }); }, [change]);
  // A meeting note's title and company. Nothing on a visit note, which has none.
  const setMeeting = useCallback((next: MeetingInfo) => {
    if (!readyRef.current || loadingRef.current || live.current!.meeting === null) return;
    setMeetingState(next);
    change({ meeting: next });
  }, [change]);

  const flush = useCallback(
    (opts?: { expectPhotos?: boolean }) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      halted.current = false;
      return send(opts ?? {});
    },
    [send],
  );

  /**
   * Done, Close and Escape: sends now, and says whether the screen may go. The device's keeps land first, since what
   * they leave decides: when the device holds what is on screen (or nothing is left), the send is waited for at most
   * CLOSE_WAIT_MS and then goes on behind the screen, where the Notes section's own sending takes over once the hold
   * is let go. A note held in memory only waits for its send, however long: closing would lose it.
   */
  const flushForClose = useCallback(async (): Promise<CloseOutcome> => {
    const sending = flush();
    await keeping.current;
    const left = leftOf(live.current!);
    if (left === "memory-only") return sending;
    let cap: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      cap = setTimeout(() => resolve(null), CLOSE_WAIT_MS);
    });
    const out = await Promise.race([sending, late]).finally(() => clearTimeout(cap));
    if (out) return out;
    void sending.catch(() => undefined);
    return { kind: "sending", noteId: live.current!.noteId, left };
  }, [flush, leftOf]);

  /** Keeps the note on the device as it stands (no change made), e.g. a blank new note whose recordings wait here. */
  const keepAsIs = useCallback(async (): Promise<boolean> => {
    await keeping.current;
    return keepLive();
  }, [keepLive]);

  /**
   * Stops the pending send and the retries, and waits for any send in flight and any keep on its way. Nothing is
   * sent after it until the next change or flush. For a delete: the note must not come back.
   */
  const halt = useCallback(async (): Promise<void> => {
    halted.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    await chain.current;
    // A send still out for the note that this session's chain doesn't hold (the section's, after a capped open).
    const { owner: who } = args.current;
    if (who) await settledSends(who, live.current!.noteId).catch(() => undefined);
    await keeping.current;
  }, []);

  const keepMine = useCallback(async () => {
    if (loadingRef.current) return; // their version is on its way: the choice has been made
    await send({ keepMine: true });
  }, [send]);

  /**
   * "Load that version": the screen can't be changed from now until their version is on it. After any send in flight
   * (so it can't keep their version as mine) the caller's `reload` fetches the notes again. If it fails, or doesn't
   * answer within SEND_LIMIT_MS, nothing has changed: the note is editable again, with the conflict line and the
   * device's copy as they were. If it comes back, the note as the page then has it replaces what is shown, and the
   * device's copy goes.
   */
  const loadTheirs = useCallback((reload: () => Promise<boolean>): Promise<void> => {
    if (loadingRef.current) return Promise.resolve();
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    loadingRef.current = true;
    setLoadingTheirs(true);
    const run = chain.current.then(async () => {
      await keeping.current;
      let cap: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<boolean>((resolve) => {
        cap = setTimeout(() => resolve(false), SEND_LIMIT_MS);
      });
      const ok = await Promise.race([reload().catch(() => false), late]).finally(() => clearTimeout(cap));
      if (!mounted.current) return;
      if (ok) {
        setTheirsCame((n) => n + 1);
      } else {
        loadingRef.current = false;
        setLoadingTheirs(false);
      }
    });
    chain.current = run.catch(() => undefined);
    return run;
  }, []);

  // The reload came back: the page's note is their version now. It is rendered by now, as the reload's update to the
  // list came before this one. It becomes the base, so the next save isn't a conflict again.
  useEffect(() => {
    if (theirsCame === 0) return;
    const l = live.current!;
    const { owner: who, note: server } = args.current;
    const run = chain.current.then(async () => {
      if (server) {
        await keeping.current; // a keep still on its way would bring the copy back
        if (who) await dropTheirs(who, l.noteId);
        Object.assign(l, {
          noteId: server.id, isNew: false, baseUpdatedAt: server.updatedAt, doc: server.content, template: server.template, shareWithHost: server.shareWithHost,
          meeting: server.meeting ?? l.meeting, kept: who !== null, version: l.version + 1, unanswered: undefined,
        });
        // What is on screen is the server's now, and the device holds no copy.
        l.serverVersion = l.version;
        l.keptVersion = -1;
        if (mounted.current) showLive(l);
        show("idle");
      }
      // With no note on the page (gone meanwhile) nothing changed: the conflict line stays.
      loadingRef.current = false;
      if (mounted.current) setLoadingTheirs(false);
    });
    chain.current = run.catch(() => undefined);
  }, [theirsCame, show, showLive]);

  // Waiting for signal: try again when the browser says it is back, and every RETRY_MS while the page is in view.
  const waiting = status === "on-device" || status === "not-kept";
  useEffect(() => {
    if (!waiting) return;
    const retry = () => {
      if (!halted.current && document.visibilityState === "visible") void send({}, true).catch(() => undefined);
    };
    window.addEventListener("online", retry);
    const every = setInterval(retry, RETRY_MS);
    return () => {
      window.removeEventListener("online", retry);
      clearInterval(every);
    };
  }, [waiting, send]);

  return { ready, noteId, doc, setDoc, template, setTemplate, shareWithHost, setShareWithHost, meeting, setMeeting, status, message, onServer, flush, flushForClose, keepMine, loadTheirs, loadingTheirs, keepAsIs, halt };
}
