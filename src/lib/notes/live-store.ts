// Browser only. The live transcript of a note, kept on the device (IndexedDB) so the Live panel comes back as it was
// when the note is closed and opened again. Per person, as notes are (the server's draftOwnerOf); never sent
// anywhere. Every call is guarded: no IndexedDB, blocked or full means nothing is kept, and reads come back empty.

import type { LiveLineKept } from "./live-lines";

/** A point still waiting in the panel for Add or ×. */
export interface LivePoint {
  id: string;
  at: number;
  section: string;
  text: string;
}

export interface LiveState {
  lines: LiveLineKept[];
  points: LivePoint[];
}

interface Row extends LiveState {
  owner: string;
  noteId: string;
  changedAt: number;
}

/** Five hours of meeting is about 3,600 lines; the oldest go first past this. */
export const MAX_KEPT_LINES = 4_000;
export const MAX_KEPT_POINTS = 300;

const DB_NAME = "trips-live";
const STORE = "live";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === "undefined" || !indexedDB) return reject(new Error("NO_STORAGE"));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, { keyPath: ["owner", "noteId"] });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("NO_STORAGE"));
      req.onblocked = () => reject(new Error("NO_STORAGE"));
    } catch {
      reject(new Error("NO_STORAGE"));
    }
  });
}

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

const text = (v: unknown): v is string => typeof v === "string" && v.length > 0;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A line of the right shape, or null. Lines kept before 15 Dec 2026 came in slices: always into English, no speakers. */
function cleanLine(raw: unknown): LiveLineKept | null {
  if (typeof raw !== "object" || raw === null) return null;
  const l = raw as Partial<LiveLineKept> & { english?: unknown };
  if (!text(l.id) || !num(l.at) || !text(l.lang) || !text(l.text)) return null;
  const translation = l.translation ?? l.english ?? null;
  return {
    id: l.id,
    run: text(l.run) ? l.run : "",
    at: l.at,
    lang: l.lang,
    speaker: text(l.speaker) ? l.speaker : null,
    text: l.text,
    translation: text(translation) ? translation : null,
    into: text(l.into) ? l.into : "en",
  };
}

/** Only rows of the right shape come out. */
function clean(raw: unknown): LiveState | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Partial<Row>;
  if (!Array.isArray(r.lines) || !Array.isArray(r.points)) return null;
  const lines = r.lines.map(cleanLine).filter((l) => l !== null);
  const points = r.points.filter((p): p is LivePoint => !!p && text(p.id) && num(p.at) && text(p.section) && text(p.text));
  return { lines, points };
}

/** This person's live transcript of this note, or null. */
export async function readLive(owner: string, noteId: string): Promise<LiveState | null> {
  try {
    return clean(await withStore<unknown>("readonly", (s) => s.get([owner, noteId])));
  } catch {
    return null;
  }
}

/** Keeps it, the newest lines and points within the caps. False when nothing could be kept. */
export async function writeLive(owner: string, noteId: string, state: LiveState): Promise<boolean> {
  const row: Row = {
    owner,
    noteId,
    lines: state.lines.slice(-MAX_KEPT_LINES),
    points: state.points.slice(-MAX_KEPT_POINTS),
    changedAt: Date.now(),
  };
  try {
    await withStore("readwrite", (s) => s.put(row));
    return true;
  } catch {
    return false;
  }
}

/** The note was deleted on this device: its live transcript goes too. */
export async function dropLive(owner: string, noteId: string): Promise<void> {
  try {
    await withStore("readwrite", (s) => s.delete([owner, noteId]));
  } catch {
    // Nothing kept, nothing to drop.
  }
}
