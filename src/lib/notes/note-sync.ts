// Browser only. Sends a meeting note kept on the device to the server and says what came of it: saved, waiting for
// signal, changed on another device, or refused for good. The kept copy is the source of truth: it stays dirty until
// a save has gone through, so a closed tab, a reload or a dead signal never loses typing.
import { saveVisitNoteAction } from "@/app/trips/[key]/note-actions";
import { docText } from "./doc";
import { newNoteId } from "./ids";
import { dropStoredNote, markAnswered, markSending, settleNote, storedNote, storedNotes, type StoredNote } from "./note-store";

export type SyncResult =
  | { kind: "saved"; updatedAt: string }
  | { kind: "empty" } // no text and no media: nothing is sent
  | { kind: "waiting" } // no signal, or a failure that may pass
  | { kind: "conflict" } // changed on another device
  | { kind: "refused"; message: string }; // the server will never take it as it is

export interface SyncOptions {
  keepMine?: boolean;
  /** The note has photos or recordings, so it is worth keeping with no text. */
  hasMedia?: boolean;
  /** Photos are on their way: the note is created now so they have something to attach to. */
  expectPhotos?: boolean;
}

export const SYNC_DELAY_MS = 3_000;
/** How long opening a note waits for a send already under way for it; after that it opens with what the device holds. */
export const OPEN_WAIT_MS = 1_500;
/**
 * A save that hasn't answered in this long has failed (no signal), as recording-queue's withinTime has it: it ends as
 * waiting and is tried again later. The request itself may still land; the next save then shows the server it holds
 * what this device sent (StoredNote.unanswered), so that is no conflict.
 */
export const SEND_LIMIT_MS = 20_000;
/**
 * How long Done, Close and Escape wait for the send when the device holds what is on screen; after that the screen
 * goes and the send finishes behind it. A note held in memory only waits for its send, however long.
 */
export const CLOSE_WAIT_MS = 2_000;

// The server's messages (MESSAGES in action-helpers) that mean "never as it is": retrying can't help. That module is
// server-only, so the text is repeated here; the test checks each is still in it. Any other failure just waits.
export const PERMANENT_REFUSALS: readonly string[] = [
  "Keep a note under 20,000 characters.", // NOTE_TOO_LONG
  "Only the author can change this note.", // NOT_NOTE_AUTHOR
  "Sign in to write notes.", // SIGN_IN_FOR_NOTES
  "Notes are only for company visits.", // NOT_A_COMPANY_VISIT
  "That item is no longer in the plan. Reload the page.", // ITEM_NOT_FOUND
];
export const CHANGED_ELSEWHERE = "This note was changed on another device."; // NOTE_CHANGED_ELSEWHERE
/** NOTE_NOT_FOUND: for a note the device thought the server had, it was deleted elsewhere. */
export const NOTE_GONE = "That note is no longer there. Reload the page.";
export const EMPTY_NOTE = "Write something, or add a photo or a recording."; // EMPTY_NOTE
/**
 * NOT_THIS_PERSON: someone else is signed in on this device. The note is its owner's, so it waits, unsent and kept,
 * until they sign in again: never a conflict, never dropped.
 */
export const NOT_THIS_PERSON = "This recording was made by someone else on this phone. It uploads when they sign in.";

/** How a try ended: its result, whether the server no longer has the note, and whether any answer came at all. */
interface Attempt {
  result: SyncResult;
  gone: boolean;
  /** False when no answer came (no signal): the server may have saved it all the same. */
  answered: boolean;
}

/** The call, or a failure once it has had SEND_LIMIT_MS to answer. */
function withinLimit<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("SEND_TIMEOUT")), SEND_LIMIT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function attemptSend(note: StoredNote, opts: SyncOptions): Promise<Attempt> {
  const answer = (result: SyncResult, gone = false): Attempt => ({ result, gone, answered: true });
  try {
    const res = await withinLimit(saveVisitNoteAction(note.itemId, {
      ...(note.isNew ? { newId: note.noteId } : { noteId: note.noteId, baseUpdatedAt: note.baseUpdatedAt }),
      content: note.doc,
      shareWithHost: note.shareWithHost,
      ...(note.meeting ? { meeting: { title: note.meeting.title, companyId: note.meeting.companyId } } : {}),
      template: note.template,
      // The server takes the note only while its owner is the one signed in (a tab left open as someone else).
      ...(note.owner ? { owner: note.owner } : {}),
      // The try before this one went unanswered: if the server holds it, it knows the old base is this device's own.
      ...(!note.isNew && note.unanswered ? { unanswered: note.unanswered } : {}),
      ...(opts.expectPhotos ? { expectPhotos: true } : {}),
      ...(opts.keepMine ? { keepMine: true } : {}),
    }));
    if (res.ok && res.value) return answer({ kind: "saved", updatedAt: res.value.updatedAt });
    if (res.ok) return answer({ kind: "waiting" });
    if (res.error === NOTE_GONE) return note.isNew ? answer({ kind: "refused", message: res.error }) : answer({ kind: "waiting" }, true);
    if (res.error === CHANGED_ELSEWHERE) return answer({ kind: "conflict" });
    if (res.error === EMPTY_NOTE) return answer({ kind: "empty" });
    if (res.error === NOT_THIS_PERSON) return answer({ kind: "waiting" });
    if (PERMANENT_REFUSALS.includes(res.error)) return answer({ kind: "refused", message: res.error });
    return answer({ kind: "waiting" });
  } catch {
    return { result: { kind: "waiting" }, gone: false, answered: false };
  }
}

/**
 * Sends this note as it is. Returns the result and the note as it should now be kept (clean with its new base when
 * saved; re-keyed as a new note when the server no longer has it; remembering what was sent when no answer came, and
 * forgetting it when one did). Never reads or writes the store.
 */
export async function sendNote(note: StoredNote, opts: SyncOptions = {}): Promise<{ result: SyncResult; next: StoredNote }> {
  if (!opts.hasMedia && !opts.expectPhotos && docText(note.doc).trim() === "") return { result: { kind: "empty" }, next: note };
  const first = await attemptSend(note, opts);
  if (first.gone) {
    // Deleted on another device: the typing is kept and goes up again as a new note, once.
    const { unanswered: _, ...rest } = note;
    const again: StoredNote = { ...rest, noteId: newNoteId(), isNew: true, baseUpdatedAt: null };
    const second = await attemptSend(again, opts);
    return { result: second.result, next: settled(again, second) };
  }
  return { result: first.result, next: settled(note, first) };
}

function settled(note: StoredNote, { result, answered }: Attempt): StoredNote {
  const { unanswered: _, ...rest } = note;
  if (result.kind === "saved") return { ...rest, dirty: false, isNew: false, baseUpdatedAt: result.updatedAt };
  return answered ? rest : { ...rest, unanswered: note.doc };
}

// One chain per note: a second call waits for the one running.
const chains = new Map<string, Promise<unknown>>();
// Where a re-keyed note went (old id -> new id, per owner), so a caller still holding the old id can follow it.
const moved = new Map<string, string>();

// Notes a writer has open: one sender per open note, so a background send never moves a note's base under the
// session typing into it. A count per note, so two holders (two Notes sections, a StrictMode remount) don't undo each other.
const holds = new Map<string, number>();

// The run of syncAllNotes going on now, per owner, and whether it was asked to go round once more.
const sweeps = new Map<string, { run: Promise<void>; again: boolean }>();

/** For tests: a fresh page load knows no moves, no holds and no run of syncAllNotes. */
export function forgetMoves(): void {
  moved.clear();
  holds.clear();
  sweeps.clear();
}

function follow(owner: string, noteId: string): string {
  let id = noteId;
  for (let i = 0; i < 20 && moved.has(`${owner}:${id}`); i++) id = moved.get(`${owner}:${id}`)!;
  return id;
}

/**
 * Marks a note as open in a session: syncAllNotes leaves it alone until the returned function is called (once; further
 * calls do nothing). A re-keyed note stays held under its new id.
 */
export function holdNote(owner: string, noteId: string): () => void {
  const key = `${owner}:${noteId}`;
  holds.set(key, (holds.get(key) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (holds.get(key) ?? 1) - 1;
    if (left <= 0) holds.delete(key);
    else holds.set(key, left);
  };
}

function isHeld(owner: string, noteId: string): boolean {
  const target = follow(owner, noteId);
  for (const key of holds.keys()) {
    if (key.startsWith(`${owner}:`) && follow(owner, key.slice(owner.length + 1)) === target) return true;
  }
  return false;
}

/**
 * Resolves once any send already under way for this note (and the ones queued behind it) has settled, with the last
 * one's outcome; with nothing under way, at once with undefined. Never rejects.
 */
export function settledSends(owner: string, noteId: string): Promise<SyncOutcome | undefined> {
  return (chains.get(`${owner}:${follow(owner, noteId)}`) as Promise<SyncOutcome | undefined> | undefined) ?? Promise.resolve(undefined);
}

export type SyncOutcome = SyncResult & { noteId: string };

/**
 * One at a time per note: a second call while one runs waits for it, then runs once more if the note changed.
 * noteId is the id the note is kept under when the call ends: the same one, unless it was re-keyed.
 */
export function syncNote(owner: string, noteId: string, opts: SyncOptions = {}): Promise<SyncOutcome> {
  const key = `${owner}:${follow(owner, noteId)}`;
  const run = (chains.get(key) ?? Promise.resolve()).then(() => syncOnce(owner, noteId, opts));
  const tail = run.catch(() => undefined);
  chains.set(key, tail);
  void tail.then(() => {
    if (chains.get(key) === tail) chains.delete(key);
  });
  return run;
}

async function syncOnce(owner: string, startId: string, opts: SyncOptions): Promise<SyncOutcome> {
  // A call ahead of this one may have moved the note to a new id.
  const noteId = follow(owner, startId);
  const before = await storedNote(owner, noteId);
  if (!before) return { kind: "empty", noteId };
  // Saved by the call ahead of this one and not changed since: nothing more to send.
  if (!before.dirty && !opts.keepMine && !opts.expectPhotos && before.baseUpdatedAt) return { kind: "saved", updatedAt: before.baseUpdatedAt, noteId };

  // Until an answer comes, the copy remembers what this send carries: if the answer is lost though the server saved
  // it, the next save shows the server its own row and isn't taken for another device's change.
  await markSending(owner, noteId, before.doc);
  const { result, next } = await sendNote(before, opts);
  const rekeyed = next.noteId !== before.noteId;
  if (result.kind !== "saved" && !rekeyed) {
    if (!next.unanswered) await markAnswered(owner, noteId);
    return { ...result, noteId };
  }

  // One transaction: typing that arrived while the request was out stays (and stays dirty), and a note dropped
  // meanwhile is not brought back. If the device can't keep it, the old copy is untouched.
  const kept = await settleNote(before, next);
  if (rekeyed && kept && kept !== "failed") {
    moved.set(`${owner}:${noteId}`, next.noteId);
    return { ...result, noteId: next.noteId };
  }
  return { ...result, noteId };
}

/**
 * Every dirty note of this owner, oldest change first, except the ones held open. One failing doesn't hold back the
 * rest. One run at a time per owner, like the recording queue's flush: every Notes section calls this (on mount, when
 * the browser is back online, every RETRY_MS), and on a stalled signal runs side by side would queue sends faster than
 * they end. A call while one runs starts none; it has the run go round once more, for what changed meanwhile.
 */
export function syncAllNotes(owner: string): Promise<void> {
  const going = sweeps.get(owner);
  if (going) {
    going.again = true;
    return going.run;
  }
  const sweep = { run: Promise.resolve(), again: false };
  sweep.run = (async () => {
    try {
      do {
        sweep.again = false;
        await syncEach(owner);
      } while (sweep.again);
    } finally {
      if (sweeps.get(owner) === sweep) sweeps.delete(owner);
    }
  })();
  sweeps.set(owner, sweep);
  return sweep.run;
}

async function syncEach(owner: string): Promise<void> {
  const dirty = (await storedNotes(owner, { dirty: true })).sort((a, b) => a.changedAt - b.changedAt);
  for (const n of dirty) {
    if (isHeld(owner, n.noteId)) continue;
    try {
      await syncNote(owner, n.noteId);
    } catch {
      // This one waits; the next goes on.
    }
  }
}

/** After a conflict, take the server's version: drops the device's copy. */
export async function loadTheirs(owner: string, noteId: string): Promise<void> {
  await dropStoredNote(owner, noteId);
}
