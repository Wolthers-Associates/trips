// Browser only. Meeting notes kept in IndexedDB on the device, so nothing typed is lost to a closed tab or a dead
// signal, and a note can be sent when the signal is back. Modelled on recording-queue.ts: the database is opened per
// call, every call is guarded (no IndexedDB, blocked or full means nothing is kept, and reads come back empty), and
// a window event says when something changed. Copies are kept per person (the server's draftOwnerOf), and a read
// never returns another person's.
import { cleanDoc, docText } from "./doc";
import { editDraftKey, newNoteDraftKey, readDraft, removeDraft } from "./drafts";
import { newNoteId } from "./ids";
import type { MeetingInfo, NoteDoc } from "./types";

export interface StoredNote {
  owner: string; // the server's draftOwnerOf
  itemId: string;
  noteId: string; // chosen on the device for a new note
  doc: NoteDoc;
  template: string | null;
  shareWithHost: boolean;
  /** A meeting note's title and company (none on a visit note, nor on a copy kept before meeting notes). */
  meeting?: MeetingInfo | null;
  /** The server has no note under this id as far as this device knows. */
  isNew: boolean;
  /** The server's updated_at this copy is based on; null while isNew. */
  baseUpdatedAt: string | null;
  /** Changed here since the last successful save. */
  dirty: boolean;
  changedAt: number; // Date.now()
  /**
   * The document of the last send whose answer never came (the iPad slept, the request ran out of time): the server
   * may have saved it all the same. The next save carries it, so the server can tell its own row from another
   * device's change. Set when a send starts, gone once an answer of any kind arrives; a copy kept before there was
   * such a thing has none.
   */
  unanswered?: NoteDoc;
}

const CHANGED = "trips:notes-kept-changed";
const DB_NAME = "trips-notes";
const STORE = "notes";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === "undefined" || !indexedDB) return reject(new Error("NO_STORAGE"));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: ["owner", "noteId"] });
        store.createIndex("owner", "owner");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("NO_STORAGE"));
      req.onblocked = () => reject(new Error("NO_STORAGE"));
    } catch {
      reject(new Error("NO_STORAGE"));
    }
  });
}

/** Runs one transaction and closes the database after it. */
async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = run(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error("NO_STORAGE"));
      tx.onabort = () => reject(tx.error ?? new Error("NO_STORAGE"));
    });
  } finally {
    db.close();
  }
}

function changed() {
  try {
    window.dispatchEvent(new Event(CHANGED));
  } catch {
    // No window: nobody to tell.
  }
}

/** What the store holds is read back through cleanDoc, so only what the editor could have written comes out. */
function clean(raw: unknown): StoredNote | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { unanswered, ...n } = raw as StoredNote;
  const doc = cleanDoc(n.doc);
  if (!doc) return null;
  const sent = unanswered === undefined ? null : cleanDoc(unanswered);
  return sent ? { ...n, doc, unanswered: sent } : { ...n, doc };
}

/** The copy without what a send left on it: for when an answer has come. */
function answered(note: StoredNote): StoredNote {
  const { unanswered: _, ...rest } = note;
  return rest;
}

/**
 * Keeps the note as given, in place of the copy under its id. A send under way may have left the document it sent
 * on that copy (`unanswered`); a keep that doesn't name one leaves it there, so typing while a send is out doesn't
 * forget it. false when the device can't keep it (no IndexedDB, blocked, full). Never throws.
 */
export async function keepNote(note: StoredNote): Promise<boolean> {
  try {
    await withStore("readwrite", (s) => {
      const req = s.get([note.owner, note.noteId]);
      req.onsuccess = () => {
        const sent = note.unanswered ?? (req.result as StoredNote | undefined)?.unanswered;
        s.put(sent === undefined ? note : { ...note, unanswered: sent });
      };
    });
  } catch {
    return false;
  }
  changed();
  return true;
}

/** Runs `change` on the copy under this id, in one transaction, if there is one. Nothing is brought back. */
async function updateKept(owner: string, noteId: string, change: (cur: StoredNote) => StoredNote): Promise<void> {
  try {
    await withStore("readwrite", (s) => {
      const req = s.get([owner, noteId]);
      req.onsuccess = () => {
        if (req.result) s.put(change(req.result as StoredNote));
      };
    });
  } catch {
    // Nothing kept: the next send goes without it.
  }
}

/** A send of this document starts: remembered on the copy until an answer comes. Never throws. */
export function markSending(owner: string, noteId: string, doc: NoteDoc): Promise<void> {
  return updateKept(owner, noteId, (cur) => ({ ...cur, unanswered: doc }));
}

/** An answer came (of any kind): the copy forgets what was sent. Never throws. */
export function markAnswered(owner: string, noteId: string): Promise<void> {
  return updateKept(owner, noteId, answered);
}

export async function storedNote(owner: string, noteId: string): Promise<StoredNote | null> {
  try {
    return clean(await withStore("readonly", (s) => s.get([owner, noteId])));
  } catch {
    return null;
  }
}

/** The owner's notes, newest change first. */
export async function storedNotes(owner: string, filter?: { itemId?: string; dirty?: boolean }): Promise<StoredNote[]> {
  try {
    const all = (await withStore<unknown[]>("readonly", (s) => s.index("owner").getAll(owner))) ?? [];
    return all
      .map(clean)
      .filter((n): n is StoredNote => n !== null && n.owner === owner)
      .filter((n) => (filter?.itemId === undefined || n.itemId === filter.itemId) && (filter?.dirty === undefined || n.dirty === filter.dirty))
      .sort((a, b) => b.changedAt - a.changedAt);
  } catch {
    return [];
  }
}

/**
 * After a send: in one transaction, reads the copy kept under `sent`'s id and writes how it should now be kept, so
 * typing written between the send and this call can't be overwritten or deleted.
 * - Unchanged since it was sent (same changedAt): `next` is kept as given.
 * - Changed since (changedAt moved): the newer doc, template and shareWithHost stay, with next's noteId, isNew,
 *   baseUpdatedAt and unanswered, and dirty: true.
 * - No longer there (dropped meanwhile): nothing is written; resolves null.
 * When next.noteId differs from sent.noteId (a re-key), the old key is deleted in the same transaction.
 * Resolves the note as kept, or null when nothing is kept. If the device can't write, nothing changes and it
 * resolves "failed". Never throws.
 */
export async function settleNote(sent: StoredNote, next: StoredNote): Promise<StoredNote | null | "failed"> {
  let outcome: StoredNote | null = null;
  try {
    const db = await openDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        const store = tx.objectStore(STORE);
        const req = store.get([sent.owner, sent.noteId]);
        req.onsuccess = () => {
          const cur = clean(req.result);
          if (!cur) return;
          // What `next` says was left unanswered replaces what the copy remembered: an answer came, or a new try went.
          const final: StoredNote =
            cur.changedAt === sent.changedAt
              ? next
              : {
                  ...answered(cur), noteId: next.noteId, isNew: next.isNew, baseUpdatedAt: next.baseUpdatedAt, dirty: true,
                  ...(next.unanswered ? { unanswered: next.unanswered } : {}),
                };
          store.put(final);
          if (final.noteId !== sent.noteId) store.delete([sent.owner, sent.noteId]);
          outcome = final;
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("NO_STORAGE"));
        tx.onabort = () => reject(tx.error ?? new Error("NO_STORAGE"));
      });
    } finally {
      db.close();
    }
  } catch {
    return "failed";
  }
  changed();
  return outcome;
}

export async function dropStoredNote(owner: string, noteId: string): Promise<void> {
  try {
    await withStore("readwrite", (s) => s.delete([owner, noteId]));
  } catch {
    return;
  }
  changed();
}

/**
 * Sign-out's question: everyone's notes on this device that haven't uploaded, counted as the Notes section counts
 * them (a blank copy, kept only so a note's id is reused, holds nothing to lose). 0 when the device can't say.
 */
export async function notesOnDevice(): Promise<number> {
  try {
    const all = (await withStore<unknown[]>("readonly", (s) => s.getAll())) ?? [];
    return all.map(clean).filter((n) => n !== null && n.dirty && docText(n.doc) !== "").length;
  } catch {
    return 0;
  }
}

/**
 * Sign-out: removes everyone's copies that are not dirty. Dirty ones stay for their owner, as recordings do: they
 * hold typing that hasn't reached the server. Never throws.
 */
export async function clearSavedNotes(): Promise<void> {
  try {
    await withStore("readwrite", (s) => {
      const req = s.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (!(cursor.value as StoredNote).dirty) cursor.delete();
        cursor.continue();
      };
    });
  } catch {
    return;
  }
  changed();
}

/** Calls back when a note is kept or dropped, in this tab. */
export function subscribeNoteStore(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

/**
 * Moves an old localStorage draft for this visit (a new note) or this note (an edit) into the store, once. Returns
 * what it made, or null: no draft, the store already has a dirty copy of that note (newer, so the draft is only
 * removed; a clean copy is adopted over), or the store can't keep it (the draft stays where it is).
 */
export async function adoptDraft(
  owner: string,
  itemId: string,
  editing: { noteId: string; baseUpdatedAt: string; shareWithHost: boolean } | null,
): Promise<StoredNote | null> {
  const key = editing ? editDraftKey(owner, editing.noteId) : newNoteDraftKey(owner, itemId);
  const draft = readDraft(key);
  if (!draft) return null;
  // A draft from before planned ids has none: it becomes a new note under a fresh id.
  const noteId = editing ? editing.noteId : (draft.noteId ?? newNoteId());
  // A dirty copy in the store is newer than the old draft. A clean one is only the server's version, so the draft's
  // typing is adopted over it rather than dropped.
  const existing = await storedNote(owner, noteId);
  if (existing?.dirty) {
    removeDraft(key);
    return null;
  }
  const note: StoredNote = {
    owner,
    itemId,
    noteId,
    doc: draft.doc,
    template: draft.template,
    shareWithHost: editing ? editing.shareWithHost : false,
    isNew: !editing,
    baseUpdatedAt: editing ? editing.baseUpdatedAt : null,
    dirty: true,
    changedAt: Date.now(),
  };
  if (!(await keepNote(note))) return null;
  removeDraft(key);
  return note;
}
