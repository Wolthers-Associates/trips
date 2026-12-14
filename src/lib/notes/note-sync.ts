// Browser only. Sends a meeting note kept on the device to the server and says what came of it: saved, waiting for
// signal, changed on another device, or refused for good. The kept copy is the source of truth: it stays dirty until
// a save has gone through, so a closed tab, a reload or a dead signal never loses typing.
import { saveVisitNoteAction } from "@/app/trips/[key]/note-actions";
import { docText } from "./doc";
import { newNoteId } from "./ids";
import { dropStoredNote, settleNote, storedNote, storedNotes, type StoredNote } from "./note-store";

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

async function attemptSend(note: StoredNote, opts: SyncOptions): Promise<{ result: SyncResult; gone: boolean }> {
  try {
    const res = await saveVisitNoteAction(note.itemId, {
      ...(note.isNew ? { newId: note.noteId } : { noteId: note.noteId, baseUpdatedAt: note.baseUpdatedAt }),
      content: note.doc,
      shareWithHost: note.shareWithHost,
      ...(note.meeting ? { meeting: { title: note.meeting.title, companyId: note.meeting.companyId } } : {}),
      template: note.template,
      ...(opts.expectPhotos ? { expectPhotos: true } : {}),
      ...(opts.keepMine ? { keepMine: true } : {}),
    });
    if (res.ok && res.value) return { result: { kind: "saved", updatedAt: res.value.updatedAt }, gone: false };
    if (res.ok) return { result: { kind: "waiting" }, gone: false };
    if (res.error === NOTE_GONE) {
      return note.isNew ? { result: { kind: "refused", message: res.error }, gone: false } : { result: { kind: "waiting" }, gone: true };
    }
    if (res.error === CHANGED_ELSEWHERE) return { result: { kind: "conflict" }, gone: false };
    if (res.error === EMPTY_NOTE) return { result: { kind: "empty" }, gone: false };
    if (PERMANENT_REFUSALS.includes(res.error)) return { result: { kind: "refused", message: res.error }, gone: false };
    return { result: { kind: "waiting" }, gone: false };
  } catch {
    return { result: { kind: "waiting" }, gone: false };
  }
}

/**
 * Sends this note as it is. Returns the result and the note as it should now be kept (clean with its new base when
 * saved; re-keyed as a new note when the server no longer has it). Never reads or writes the store.
 */
export async function sendNote(note: StoredNote, opts: SyncOptions = {}): Promise<{ result: SyncResult; next: StoredNote }> {
  if (!opts.hasMedia && !opts.expectPhotos && docText(note.doc).trim() === "") return { result: { kind: "empty" }, next: note };
  const first = await attemptSend(note, opts);
  if (first.gone) {
    // Deleted on another device: the typing is kept and goes up again as a new note, once.
    const again: StoredNote = { ...note, noteId: newNoteId(), isNew: true, baseUpdatedAt: null };
    const second = await attemptSend(again, opts);
    return { result: second.result, next: settled(again, second.result) };
  }
  return { result: first.result, next: settled(note, first.result) };
}

function settled(note: StoredNote, result: SyncResult): StoredNote {
  return result.kind === "saved" ? { ...note, dirty: false, isNew: false, baseUpdatedAt: result.updatedAt } : note;
}

// One chain per note: a second call waits for the one running.
const chains = new Map<string, Promise<unknown>>();
// Where a re-keyed note went (old id -> new id, per owner), so a caller still holding the old id can follow it.
const moved = new Map<string, string>();

// Notes a writer has open: one sender per open note, so a background send never moves a note's base under the
// session typing into it. A count per note, so two holders (two Notes sections, a StrictMode remount) don't undo each other.
const holds = new Map<string, number>();

/** For tests: a fresh page load knows no moves and no holds. */
export function forgetMoves(): void {
  moved.clear();
  holds.clear();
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

  const { result, next } = await sendNote(before, opts);
  const rekeyed = next.noteId !== before.noteId;
  if (result.kind !== "saved" && !rekeyed) return { ...result, noteId };

  // One transaction: typing that arrived while the request was out stays (and stays dirty), and a note dropped
  // meanwhile is not brought back. If the device can't keep it, the old copy is untouched.
  const kept = await settleNote(before, next);
  if (rekeyed && kept && kept !== "failed") {
    moved.set(`${owner}:${noteId}`, next.noteId);
    return { ...result, noteId: next.noteId };
  }
  return { ...result, noteId };
}

/** Every dirty note of this owner, oldest change first, except the ones held open. One failing doesn't hold back the rest. */
export async function syncAllNotes(owner: string): Promise<void> {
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
