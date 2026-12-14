// @vitest-environment jsdom
// The session with the real device store and the real sender (only the server's action is faked), and the waits
// shortened (SYNC_DELAY_MS 60, OPEN_WAIT_MS 120) so a stalled send can be seen in real time.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { NoteDoc, VisitNote } from "./types";

const h = vi.hoisted(() => ({ action: vi.fn() }));
vi.mock("@/app/trips/[key]/note-actions", () => ({ saveVisitNoteAction: h.action }));
vi.mock("./recording-queue", () => ({ waitingParts: vi.fn(async () => []), subscribeQueue: vi.fn(() => () => {}), flushQueue: vi.fn() }));
vi.mock("./note-sync", async (original) => ({ ...(await original<typeof import("./note-sync")>()), SYNC_DELAY_MS: 60, OPEN_WAIT_MS: 120 }));

import { keepNote, storedNote, storedNotes, type StoredNote } from "./note-store";
import { forgetMoves, NOTE_GONE, syncAllNotes, syncNote } from "./note-sync";
import { useNoteSession } from "./use-note-session";

const OWNER = "aaaaaaaaaaaaaaaa";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CHANGED = "This note was changed on another device.";
const stamp = (n: number) => `2026-12-10T10:00:0${n}.000Z`;
const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] });
const server = (id = A, o: Partial<VisitNote> = {}): VisitNote => ({
  id, planItemId: "i1", companyId: "c1", content: doc("server"), text: "server", template: null, shareWithHost: false,
  authorName: "Ann", mine: true, canEdit: true, canDelete: true, createdAt: "2026-12-01T10:00:00Z", updatedAt: stamp(0),
  photos: [], recordings: [], cropEstimate: null, ...o,
});
const dirty = (id = A, o: Partial<StoredNote> = {}): StoredNote => ({
  owner: OWNER, itemId: "i1", noteId: id, doc: doc("device"), template: null, shareWithHost: false,
  isNew: false, baseUpdatedAt: stamp(0), dirty: true, changedAt: 1, ...o,
});
const sleep = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

/** The server: takes a save only on the stamp it last gave out for the note; a note it has been told is gone is gone. */
let current: Record<string, number>;
let gone: Set<string>;
let gate: { hold: boolean; fail: boolean; release: () => void; waiting: Promise<void> };
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  forgetMoves();
  current = { [A]: 0, [B]: 0 };
  gone = new Set();
  gate = { hold: false, fail: false, release: () => {}, waiting: Promise.resolve() };
  h.action.mockReset().mockImplementation(async (_item: string, input: { noteId?: string; newId?: string; baseUpdatedAt?: string }) => {
    if (gate.hold) {
      gate.hold = false;
      await gate.waiting;
      if (gate.fail) throw new TypeError("Failed to fetch");
    }
    const id = (input.noteId ?? input.newId)!;
    if (input.noteId) {
      if (gone.has(id)) return { ok: false, error: NOTE_GONE };
      if (input.baseUpdatedAt !== stamp(current[id] ?? 0)) return { ok: false, error: CHANGED };
    }
    current[id] = (current[id] ?? 0) + 1;
    return { ok: true, value: { noteId: id, updatedAt: stamp(current[id]) } };
  });
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => vi.restoreAllMocks());

const hold = () => {
  gate.hold = true;
  gate.waiting = new Promise<void>((resolve) => (gate.release = resolve));
};
const mount = (args: Partial<Parameters<typeof useNoteSession>[0]> = {}) =>
  renderHook((p: Parameters<typeof useNoteSession>[0]) => useNoteSession(p), { initialProps: { owner: OWNER, itemId: "i1", note: server(), hasMedia: false, ...args } });

describe("a hold never outlives its screen", () => {
  it("a send that settles after the screen has gone takes no hold, so the section can send the note", async () => {
    const view = mount();
    await sleep(20);
    hold();
    act(() => view.result.current.setDoc(doc("typed")));
    await waitFor1(() => h.action.mock.calls.length === 1);
    view.unmount();
    // The send ends with no signal, after the unmount.
    gate.fail = true;
    gate.release();
    await sleep(40);
    h.action.mockClear();
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(1);
  });

  it("an open cut short by the unmount takes no hold either", async () => {
    await keepNote(dirty());
    const view = mount();
    view.unmount();
    await sleep(60);
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(1);
    expect(h.action.mock.calls[0][1]).toMatchObject({ noteId: A });
  });

  it("when the note changes while the first open is still running, only the second note is held", async () => {
    await keepNote(dirty(A));
    await keepNote(dirty(B, { changedAt: 2 }));
    const view = mount({ note: server(A) });
    view.rerender({ owner: OWNER, itemId: "i1", note: server(B), hasMedia: false });
    await sleep(60);
    await syncAllNotes(OWNER);
    // A is nobody's now and goes; B is the writer's.
    expect(h.action.mock.calls.map((c) => c[1].noteId)).toEqual([A]);
    view.unmount();
    h.action.mockClear();
    await syncAllNotes(OWNER);
    expect(h.action.mock.calls.map((c) => c[1].noteId)).toEqual([B]);
  });
});

/** Waits in real time until the condition holds. */
async function waitFor1(cond: () => boolean, ms = 1000) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await sleep(10);
  expect(cond()).toBe(true);
}

describe("opening never waits on a stalled send", () => {
  it("opens with what the device holds once the cap passes, not before it", async () => {
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await sleep(60);
    expect(view.result.current.ready).toBe(false);
    await sleep(120);
    expect(view.result.current.ready).toBe(true);
    expect(JSON.stringify(view.result.current.doc)).toContain("device");
    gate.release();
    await background;
  });

  it("then the send that lands is the session's: the new base is kept and its own save has no conflict", async () => {
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await sleep(200);
    act(() => view.result.current.setDoc(doc("typed while it was out")));
    gate.release();
    await background;
    await sleep(30);
    // Typing after it landed is kept on the base it gave, not the one the session opened on.
    act(() => view.result.current.setDoc(doc("typed after it landed")));
    await waitFor1(() => h.action.mock.calls.length === 2);
    expect(h.action.mock.calls[1][1]).toMatchObject({ noteId: A, baseUpdatedAt: stamp(1) });
    await sleep(40);
    expect(view.result.current.status).toBe("saved");
    expect(current[A]).toBe(2);
  });

  it("when that send re-keys the note, the session follows: one copy under the new id with the newest text, the hold on the new id", async () => {
    gone.add(A);
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await sleep(200);
    act(() => view.result.current.setDoc(doc("typed while it was out")));
    gate.release();
    const out = await background;
    expect(out.noteId).not.toBe(A);
    await sleep(30);
    act(() => view.result.current.setDoc(doc("newest text")));
    await sleep(10);
    expect(view.result.current.noteId).toBe(out.noteId);
    const copies = await storedNotes(OWNER);
    expect(copies.map((c) => c.noteId)).toEqual([out.noteId]);
    expect(JSON.stringify(copies[0].doc)).toContain("newest text");
    expect(await storedNote(OWNER, A)).toBeNull();
    // Held: the section's sender leaves it, and the session's own save goes up under the new id.
    h.action.mockClear();
    await syncAllNotes(OWNER);
    expect(h.action).not.toHaveBeenCalled();
    await waitFor1(() => h.action.mock.calls.length === 1);
    expect(h.action.mock.calls[0][1]).toMatchObject({ noteId: out.noteId, baseUpdatedAt: stamp(1) });
    view.unmount();
  });
});
