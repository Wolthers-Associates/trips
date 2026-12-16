"use client";

import { ITEM_GONE, UNEXPECTED } from "./messages";
import type { EditArgs, EditCall, EditName, EditResult } from "./types";

// Edits to a trip's plan, kept on this device until the server has them. savePlan writes the edit down first, then
// sends it. With no signal, or a weak one, the edit stays here and is sent later, in the order it was made: when the
// phone is back online, when the page is opened or looked at again, and every few seconds meanwhile.

export type SavedEdit = EditCall & {
  /** Sorts by when it was made. */
  id: string;
  tripKey: string;
  /** "Delete Lunch": for the line that says what is waiting. */
  label: string;
  /** What the calendar shows a new item as, until the server's version comes. */
  title?: string;
  state: "waiting" | "sent" | "failed";
  error?: string;
  tries: number;
};

export interface OutboxState {
  edits: SavedEdit[];
  /** The last send got no answer. */
  offline: boolean;
  /** The server wants someone to sign in first. */
  signIn: boolean;
  /** Counts up each time saved edits reached the server after the calendar had moved on. */
  arrived: number;
}

export type SaveResult = EditResult & { queued?: boolean };

/** An answer within this long reads as an ordinary save; after it, the calendar moves on and the edit waits. */
export const PATIENCE_MS = 4000;
const REQUEST_MS = 25_000;
const RETRY_MS = 10_000;
const MAX_TRIES = 4;
const PREFIX = "plan-edit:";
const EMPTY: OutboxState = { edits: [], offline: false, signIn: false, arrived: 0 };

/** No answer from the server: no signal, or it took too long. */
class NoAnswer extends Error {}
class SignedOut extends Error {}

type Send = (edit: EditCall) => Promise<EditResult>;

const post: Send = async ({ name, args }) => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_MS);
  try {
    const res = await fetch("/api/plan-edits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, args }),
      signal: abort.signal,
    }).catch(() => {
      throw new NoAnswer();
    });
    if (res.status === 401) throw new SignedOut();
    if (res.status >= 500) return { ok: false, error: UNEXPECTED, code: "UNEXPECTED" };
    // A hotel or airport Wi-Fi's own page answers in place of ours.
    const body = (await res.json().catch(() => null)) as EditResult | null;
    if (typeof body?.ok !== "boolean") {
      if (res.ok) throw new NoAnswer();
      return { ok: false, error: UNEXPECTED };
    }
    return body;
  } finally {
    clearTimeout(timer);
  }
};

let send: Send = post;
let state: OutboxState = EMPTY;
let loaded = false;
let counter = 0;
let sending: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const waiting = new Map<string, (result: SaveResult) => void>();

const storage = () => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

// One key an edit, so two open tabs never write over each other's.
function write(edit: SavedEdit) {
  try {
    storage()?.setItem(PREFIX + edit.id, JSON.stringify(edit));
  } catch {
    // Full or blocked: the edit is still kept while the page is open.
  }
}
function erase(id: string) {
  try {
    storage()?.removeItem(PREFIX + id);
  } catch {}
}
function readAll(): SavedEdit[] {
  const box = storage();
  if (!box) return [];
  const out: SavedEdit[] = [];
  for (let i = 0; i < box.length; i++) {
    const key = box.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      const edit = JSON.parse(box.getItem(key) ?? "") as SavedEdit;
      if (edit?.id && edit.tripKey && Array.isArray(edit.args)) out.push(edit);
    } catch {}
  }
  return out;
}

function set(next: Partial<OutboxState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}
const byId = (a: SavedEdit, b: SavedEdit) => (a.id < b.id ? -1 : 1);
const replace = (edit: SavedEdit) => set({ edits: state.edits.map((e) => (e.id === edit.id ? edit : e)) });
const drop = (id: string) => {
  erase(id);
  set({ edits: state.edits.filter((e) => e.id !== id) });
};

function load() {
  if (loaded) return;
  loaded = true;
  const edits = readAll().sort(byId);
  if (edits.length) set({ edits });
}

/** Picks up what another tab, or the last visit, left. */
function reread() {
  const known = new Set(state.edits.map((e) => e.id));
  const more = readAll().filter((e) => !known.has(e.id));
  if (more.length) set({ edits: [...state.edits, ...more].sort(byId) });
}

const online = () => typeof navigator === "undefined" || navigator.onLine !== false;

function later() {
  if (timer || !state.edits.some((e) => e.state === "waiting")) return;
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, RETRY_MS);
}

async function sendAll() {
  let late = 0;
  for (;;) {
    const next = state.edits.find((e) => e.state === "waiting");
    if (!next) break;
    if (!online()) {
      set({ offline: true });
      break;
    }
    let result: EditResult;
    try {
      result = await send(next);
    } catch (e) {
      // Signed out, or no signal: everything stays, in order.
      set(e instanceof SignedOut ? { signIn: true, offline: false } : { offline: true });
      break;
    }
    if (state.offline || state.signIn) set({ offline: false, signIn: false });
    const inTime = waiting.get(next.id);
    waiting.delete(next.id);
    if (result.ok) {
      erase(next.id);
      // Still drawn from here until the plan comes back with it (settle).
      replace({ ...next, state: "sent" });
      if (!inTime) late++;
      inTime?.(result);
      continue;
    }
    if (inTime) {
      // Someone is looking at the form: it says what is wrong, and nothing is left waiting.
      drop(next.id);
      inTime(result);
      continue;
    }
    const tried = { ...next, tries: next.tries + 1 };
    if (result.code === "UNEXPECTED" && tried.tries < MAX_TRIES) {
      replace(tried);
      write(tried);
      break;
    }
    const failed: SavedEdit = { ...tried, state: "failed", error: result.error };
    replace(failed);
    write(failed);
  }
  if (late) set({ arrived: state.arrived + 1 });
}

/** Sends what is waiting. One at a time, and in one tab at a time where the browser can say so. */
export function flush(): Promise<void> {
  load();
  reread();
  if (sending) return sending;
  if (!state.edits.some((e) => e.state === "waiting")) return Promise.resolve();
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  const work = locks ? locks.request("plan-edits", { ifAvailable: true }, async (lock) => (lock ? sendAll() : undefined)) : sendAll();
  sending = Promise.resolve(work)
    .catch(() => {})
    .then(() => {
      sending = null;
      later();
    });
  return sending;
}

/** An id for an item made here, so the server can tell a second sending from a second item. */
export function newItemId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Saves an edit: on this device at once, then on the server. Answers with what the server said; or, when that takes
 * longer than PATIENCE_MS or there is no signal, with `queued`: the edit is safe here and goes when it can.
 * `item` is what a new item is called and its id, for the calendar to show meanwhile.
 */
export function savePlan<N extends EditName>(tripKey: string, name: N, args: EditArgs<N>, label: string, item?: { id?: string; title?: string }): Promise<SaveResult> {
  load();
  counter = (counter + 1) % 10_000;
  const id = `${String(Date.now()).padStart(14, "0")}-${String(counter).padStart(4, "0")}-${newItemId().slice(0, 8)}`;
  const edit = { id, tripKey, name, args, label, title: item?.title, state: "waiting", tries: 0 } as unknown as SavedEdit;
  write(edit);
  set({ edits: [...state.edits, edit] });
  return new Promise((resolve) => {
    const moveOn = () => {
      if (!waiting.delete(id)) return;
      resolve({ ok: true, queued: true, value: item?.id ? { id: item.id, title: item.title } : undefined });
    };
    waiting.set(id, resolve);
    const patience = setTimeout(moveOn, PATIENCE_MS);
    const done = () => {
      // Nothing more will happen to it now (no signal): no need to keep the form waiting.
      if (state.offline || state.signIn) {
        clearTimeout(patience);
        moveOn();
      } else if (!waiting.has(id)) clearTimeout(patience);
      // Added just as the last sending ended, or another tab is sending: look again shortly.
      else setTimeout(() => waiting.has(id) && void flush().then(done), 200);
    };
    void flush().then(done);
  });
}

/** The plan has come back from the server: edits it already holds are no longer drawn over it. */
export function settle(tripKey: string) {
  if (state.edits.some((e) => e.state === "sent" && e.tripKey === tripKey)) set({ edits: state.edits.filter((e) => e.state !== "sent" || e.tripKey !== tripKey) });
}

export function retryFailed() {
  for (const e of state.edits) {
    if (e.state !== "failed") continue;
    const again: SavedEdit = { ...e, state: "waiting", error: undefined, tries: 0 };
    replace(again);
    write(again);
  }
  void flush();
}

export function discardFailed() {
  for (const e of state.edits.filter((x) => x.state === "failed")) drop(e.id);
}

export function subscribe(listener: () => void): () => void {
  load();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getState = () => state;
export const getServerState = () => EMPTY;

export { ITEM_GONE, NoAnswer };

/** Tests only: another way to reach the server, and an empty outbox. */
export function resetOutbox(transport?: Send) {
  send = transport ?? post;
  state = EMPTY;
  loaded = false;
  sending = null;
  if (timer) clearTimeout(timer);
  timer = null;
  for (const answer of waiting.values()) answer({ ok: true, queued: true });
  waiting.clear();
}
