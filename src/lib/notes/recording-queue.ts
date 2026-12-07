// Browser only. Recording parts kept in IndexedDB until they have reached the server, so a lost signal, a closed
// tab or a reload doesn't lose a visit's audio. Every call is guarded as drafts.ts is: without IndexedDB nothing can
// be kept (keepPart says so) and reads come back empty. The database is opened per call, so no handle is cached.
import { recordingUploadAction, type PartMeta } from "@/app/trips/[key]/recording-actions";
import { baseAudioType } from "./audio-format";
import { uploadNoteAudio } from "./upload";

export interface WaitingPart extends PartMeta {
  owner: string;
  itemId: string;
  noteId: string;
  blob: Blob;
  /** The server's reason this part can never be saved; null while it is only waiting. */
  refused: string | null;
}

export const UPLOAD_TIMEOUT_MS = 180_000;
const CHANGED = "trips:recordings-changed";
const DB_NAME = "trips-recordings";
const STORE = "parts";

// The server's messages (MESSAGES in action-helpers) that mean "never": retrying can't help. That module is
// server-only, so the text is repeated here; the test checks each is still in it. Any other failure just waits.
const BAD_RECORDING = "That recording can't be saved. Try again.";
/** NOTE_NOT_FOUND: deleting a note (or a take of it) that isn't there is done already. */
export const NOTE_GONE = "That note is no longer there. Reload the page.";
export const PERMANENT_REFUSALS: readonly string[] = [
  NOTE_GONE, // NOTE_NOT_FOUND
  "Only the author can change this note.", // NOT_NOTE_AUTHOR
  "This note has 5 hours of recordings. Start a new note to record more.", // TOO_MANY_RECORDINGS
  BAD_RECORDING, // BAD_RECORDING
];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === "undefined" || !indexedDB) return reject(new Error("NO_STORAGE"));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: "id" });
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

async function ownerParts(owner: string): Promise<WaitingPart[]> {
  const all = await withStore<WaitingPart[]>("readonly", (s) => s.index("owner").getAll(owner));
  return all ?? [];
}

let persistAsked = false;

/**
 * Asks the browser, once per page load, to keep this site's storage when space runs low, so waiting recordings
 * aren't cleared with the cache. Whatever it answers, or if it can't be asked, the part is kept as before.
 */
function askToPersist() {
  if (persistAsked) return;
  persistAsked = true;
  void Promise.resolve()
    .then(() => (typeof navigator === "undefined" ? undefined : navigator.storage?.persist?.()))
    .catch(() => undefined);
}

export async function keepPart(part: Omit<WaitingPart, "refused">): Promise<void> {
  try {
    await withStore("readwrite", (s) => s.put({ ...part, refused: null }));
  } catch {
    throw new Error("NO_STORAGE");
  }
  askToPersist();
  changed();
}

/** The owner's parts, oldest recording first. */
export async function waitingParts(owner: string, filter?: { itemId?: string; noteId?: string }): Promise<WaitingPart[]> {
  try {
    return (await ownerParts(owner))
      .filter((p) => (!filter?.itemId || p.itemId === filter.itemId) && (!filter?.noteId || p.noteId === filter.noteId))
      .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  } catch {
    return [];
  }
}

/** How many recordings (takes, not parts) wait on this browser, whoever's: sign-out says so before it goes. */
export async function recordingsOnDevice(): Promise<number> {
  try {
    const all = (await withStore<WaitingPart[]>("readonly", (s) => s.getAll())) ?? [];
    return new Set(all.map((p) => p.takeId)).size;
  } catch {
    return 0;
  }
}

export async function dropPart(id: string): Promise<void> {
  try {
    await withStore("readwrite", (s) => s.delete(id));
  } catch {
    return;
  }
  changed();
}

export async function dropNoteParts(owner: string, noteId: string): Promise<void> {
  try {
    const mine = (await ownerParts(owner)).filter((p) => p.noteId === noteId);
    if (!mine.length) return;
    await withStore("readwrite", (s) => {
      mine.forEach((p) => s.delete(p.id));
    });
  } catch {
    return;
  }
  changed();
}

/** Calls back when a part is kept or dropped, in this tab. */
export function subscribeQueue(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

/** Marks a part refused for good, if it is still kept: one dropped meanwhile isn't brought back. */
async function refuse(part: WaitingPart, reason: string): Promise<void> {
  try {
    await withStore("readwrite", (s) => {
      const req = s.get(part.id);
      req.onsuccess = () => {
        if (req.result) s.put({ ...(req.result as WaitingPart), refused: reason });
      };
    });
  } catch {
    // Stays waiting; refused again next time.
  }
  changed();
}

/** Whether a part is still kept on the phone (not dropped by a discard or a delete since the flush read it). */
async function isKept(id: string): Promise<boolean> {
  const key = await withStore<IDBValidKey | undefined>("readonly", (s) => s.getKey(id));
  return key !== undefined;
}

/** A call that hasn't answered in UPLOAD_TIMEOUT_MS has failed (no signal); it is tried again later. */
function withinTime<T>(work: Promise<T>, ms = UPLOAD_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("UPLOAD_TIMEOUT")), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

let running: Promise<{ uploaded: number; waiting: number }> | null = null;
/** The part the flush is sending now, from its first check that it is still kept to its end. */
let inFlight: Promise<unknown> | null = null;

/**
 * Resolves once the part the flush is sending now, if any, has ended. Every part is checked to be still kept right
 * before its upload link is asked for and again right before it goes to Storage, so a part dropped from the phone
 * before this is called never goes up after it: deleting a note or a take drops its parts, waits for this, and only
 * then asks the server. The flush may go on with other notes' parts; nobody waits for those.
 */
export function flushSettled(): Promise<void> {
  return inFlight ? inFlight.then(() => undefined, () => undefined) : Promise.resolve();
}

/**
 * Sends the owner's waiting parts, oldest first, one flush at a time per tab. A part the server turns away for now
 * waits for the next try, and the flush goes on with the next part (the server answered: there is signal); one it
 * refuses for good is marked. A call that throws or runs out of time (no signal) stops the flush.
 */
export function flushQueue(owner: string): Promise<{ uploaded: number; waiting: number }> {
  if (!running) running = flush(owner).finally(() => (running = null));
  return running;
}

type Outcome = "uploaded" | "refused" | "dropped" | "waiting";

async function flush(owner: string): Promise<{ uploaded: number; waiting: number }> {
  let uploaded = 0;
  const parts = (await waitingParts(owner)).filter((p) => !p.refused);
  let waiting = parts.length;
  for (const part of parts) {
    const step = send(part);
    inFlight = step;
    let outcome: Outcome;
    try {
      outcome = await step;
    } catch {
      // No signal, or none for too long: everything left stays for the next try.
      break;
    } finally {
      inFlight = null;
    }
    if (outcome === "uploaded") uploaded++;
    if (outcome !== "waiting") waiting--;
  }
  return { uploaded, waiting };
}

async function send(part: WaitingPart): Promise<Outcome> {
  const contentType = baseAudioType(part.mimeType);
  if (!contentType) {
    await refuse(part, BAD_RECORDING);
    return "refused";
  }
  if (!(await isKept(part.id))) return "dropped";
  const { owner, itemId, noteId, id, takeId, part: number, mimeType, durationMs, recordedAt, sizeBytes } = part;
  const res = await withinTime(recordingUploadAction(itemId, noteId, { id, takeId, part: number, mimeType, durationMs, recordedAt, sizeBytes }, owner));
  if (!res.ok) {
    if (!PERMANENT_REFUSALS.includes(res.error)) return "waiting";
    await refuse(part, res.error);
    return "refused";
  }
  const slot = res.value;
  if (!slot) throw new Error("NO_UPLOAD_LINK");
  if (!(await isKept(id))) return "dropped";
  await withinTime(uploadNoteAudio(slot.path, slot.token, part.blob, contentType));
  await dropPart(id);
  void fetch(`/api/visit-notes/recordings/${id}/transcribe`, { method: "POST" }).catch(() => undefined);
  return "uploaded";
}
