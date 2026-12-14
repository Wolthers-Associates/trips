// Test support: this phone's waiting recordings, in memory, standing in for recording-queue (IndexedDB). A test file
// mocks the module with `vi.mock("@/lib/notes/recording-queue", async () => (await import("./recording-queue.fake")).queueModule)`
// and drives it through `q`.
import { vi } from "vitest";

type Part = { id: string; owner: string; itemId: string; noteId: string; takeId: string; recordedAt: string; refused: string | null };
// `running`: the flush under way, as recording-queue has one per tab.
const state = { parts: [] as Part[], listeners: new Set<() => void>(), running: null as Promise<unknown> | null };
const changed = () => state.listeners.forEach((l) => l());

// What each does unless a test says otherwise; put back before every test.
const plain = {
  keepPart: async (p: Omit<Part, "refused">) => {
    state.parts.push({ ...p, refused: null });
    changed();
  },
  waitingParts: async (owner: string, f?: { itemId?: string; noteId?: string }) =>
    state.parts
      .filter((p) => p.owner === owner && (!f?.itemId || p.itemId === f.itemId) && (!f?.noteId || p.noteId === f.noteId))
      .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt)),
  dropPart: async (id: string) => {
    state.parts = state.parts.filter((p) => p.id !== id);
    changed();
  },
  dropNoteParts: async (owner: string, noteId: string) => {
    state.parts = state.parts.filter((p) => !(p.owner === owner && p.noteId === noteId));
    changed();
  },
  flushQueue: async (_owner: string) => ({ uploaded: 0, waiting: 0 }),
  flushSettled: async () => {
    await state.running;
  },
};

const fns = {
  keepPart: vi.fn(plain.keepPart),
  waitingParts: vi.fn(plain.waitingParts),
  dropPart: vi.fn(plain.dropPart),
  dropNoteParts: vi.fn(plain.dropNoteParts),
  flushQueue: vi.fn(plain.flushQueue),
  flushSettled: vi.fn(plain.flushSettled),
};

export const q = {
  state,
  ...fns,
  /** Tells every subscriber the queue changed. */
  changed,
  reset() {
    state.parts = [];
    state.running = null;
    fns.keepPart.mockReset().mockImplementation(plain.keepPart);
    fns.waitingParts.mockReset().mockImplementation(plain.waitingParts);
    fns.dropPart.mockReset().mockImplementation(plain.dropPart);
    fns.dropNoteParts.mockReset().mockImplementation(plain.dropNoteParts);
    fns.flushQueue.mockReset().mockImplementation(plain.flushQueue);
    fns.flushSettled.mockReset().mockImplementation(plain.flushSettled);
  },
};

export const queueModule = {
  keepPart: q.keepPart,
  waitingParts: q.waitingParts,
  dropPart: q.dropPart,
  dropNoteParts: q.dropNoteParts,
  subscribeQueue: (fn: () => void) => {
    state.listeners.add(fn);
    return () => void state.listeners.delete(fn);
  },
  flushQueue: q.flushQueue,
  flushSettled: q.flushSettled,
  NOTE_GONE: "That note is no longer there. Reload the page.",
};
