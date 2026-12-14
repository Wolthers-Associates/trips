// @vitest-environment jsdom
// The session with the real device store and the real sender (only the server's action is faked), and the waits
// shortened (SYNC_DELAY_MS 100, OPEN_WAIT_MS 300, CLOSE_WAIT_MS 200) so a stalled send can be seen in real time. Every step waits on
// what the session says (ready, a request made, a status), never on a fixed sleep: under load a sleep is too short.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { NoteDoc, VisitNote } from "./types";

const h = vi.hoisted(() => ({ action: vi.fn() }));
const { SYNC, OPEN, CLOSE } = vi.hoisted(() => ({ SYNC: 100, OPEN: 300, CLOSE: 200 }));
vi.mock("@/app/trips/[key]/note-actions", () => ({ saveVisitNoteAction: h.action }));
vi.mock("./recording-queue", () => ({ waitingParts: vi.fn(async () => []), subscribeQueue: vi.fn(() => () => {}), flushQueue: vi.fn() }));
vi.mock("./note-sync", async (original) => ({ ...(await original<typeof import("./note-sync")>()), SYNC_DELAY_MS: SYNC, OPEN_WAIT_MS: OPEN, CLOSE_WAIT_MS: CLOSE }));

import { keepNote, storedNote, storedNotes, type StoredNote } from "./note-store";
import { forgetMoves, NOTE_GONE, settledSends, syncAllNotes, syncNote } from "./note-sync";
import { useNoteSession } from "./use-note-session";

const OWNER = "aaaaaaaaaaaaaaaa";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CHANGED = "This note was changed on another device.";
const stamp = (n: number) => `2026-12-10T10:00:0${n}.000Z`;
const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] });
const server = (id = A, o: Partial<VisitNote> = {}): VisitNote => ({
  id, kind: "visit", meeting: null, planItemId: "i1", companyId: "c1", content: doc("server"), text: "server", template: null, shareWithHost: false,
  authorName: "Ann", mine: true, canEdit: true, canDelete: true, createdAt: "2026-12-01T10:00:00Z", updatedAt: stamp(0),
  photos: [], recordings: [], cropEstimate: null, ...o,
});
const dirty = (id = A, o: Partial<StoredNote> = {}): StoredNote => ({
  owner: OWNER, itemId: "i1", noteId: id, doc: doc("device"), template: null, shareWithHost: false,
  isNew: false, baseUpdatedAt: stamp(0), dirty: true, changedAt: 1, ...o,
});
const sleep = (ms: number) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));

/**
 * The server: takes a save on the stamp it last gave out for the note, or on an older one when the row already holds
 * this save or the earlier try the device says went unanswered; a note it has been told is gone is gone.
 */
let current: Record<string, number>;
let rows: Record<string, NoteDoc>;
let gone: Set<string>;
let gate: { hold: boolean; fail: boolean; failCreate: boolean; loseAnswer: boolean; release: () => void; waiting: Promise<void> };
type Input = { noteId?: string; newId?: string; baseUpdatedAt?: string; content: NoteDoc; unanswered?: NoteDoc };
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  forgetMoves();
  current = { [A]: 0, [B]: 0 };
  rows = { [A]: doc("server"), [B]: doc("server") };
  gone = new Set();
  gate = { hold: false, fail: false, failCreate: false, loseAnswer: false, release: () => {}, waiting: Promise.resolve() };
  h.action.mockReset().mockImplementation(async (_item: string, input: Input) => {
    if (gate.hold) {
      gate.hold = false;
      await gate.waiting;
      if (gate.fail) throw new TypeError("Failed to fetch");
    }
    if (gate.failCreate && !input.noteId) {
      gate.failCreate = false;
      throw new TypeError("Failed to fetch");
    }
    const id = (input.noteId ?? input.newId)!;
    if (input.noteId) {
      if (gone.has(id)) return { ok: false, error: NOTE_GONE };
      const holds = (d?: NoteDoc) => d !== undefined && JSON.stringify(d) === JSON.stringify(rows[id]);
      if (input.baseUpdatedAt !== stamp(current[id] ?? 0) && !holds(input.content) && !holds(input.unanswered)) return { ok: false, error: CHANGED };
    }
    current[id] = (current[id] ?? 0) + 1;
    rows[id] = input.content;
    if (gate.loseAnswer) {
      // Saved, but the answer never reaches the device.
      gate.loseAnswer = false;
      throw new TypeError("Failed to fetch");
    }
    return { ok: true, value: { noteId: id, updatedAt: stamp(current[id]) } };
  });
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => vi.restoreAllMocks());

const hold = () => {
  gate.hold = true;
  gate.waiting = new Promise<void>((resolve) => (gate.release = resolve));
};
/** Every status the session has shown, render by render. */
let seen: string[];
const mount = (args: Partial<Parameters<typeof useNoteSession>[0]> = {}) => {
  seen = [];
  return renderHook(
    (p: Parameters<typeof useNoteSession>[0]) => {
      const session = useNoteSession(p);
      seen.push(session.status);
      return session;
    },
    { initialProps: { owner: OWNER, itemId: "i1", note: server(), hasMedia: false, ...args } },
  );
};
type View = ReturnType<typeof mount>;
const ready = (view: View) => waitFor1(() => view.result.current.ready);

/** Waits in real time until the condition holds. */
async function waitFor1(cond: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!cond() && Date.now() < end) await sleep(10);
  expect(cond()).toBe(true);
}

/** Lets what is already due run: promise callbacks, and the device's writes that are under way. */
const drain = () => sleep(0);

describe("a hold never outlives its screen", () => {
  it("a send that settles after the screen has gone takes no hold, so the section can send the note", async () => {
    const view = mount();
    await ready(view);
    hold();
    act(() => view.result.current.setDoc(doc("typed")));
    await waitFor1(() => h.action.mock.calls.length === 1);
    view.unmount();
    // The send ends with no signal, after the unmount.
    gate.fail = true;
    gate.release();
    await settledSends(OWNER, A);
    await drain();
    h.action.mockClear();
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(1);
  });

  it("an open cut short by the unmount takes no hold either", async () => {
    await keepNote(dirty());
    const view = mount();
    view.unmount();
    // Time for the cancelled open to reach the point where it would have held the note.
    await sleep(OPEN);
    await syncAllNotes(OWNER);
    expect(h.action).toHaveBeenCalledTimes(1);
    expect(h.action.mock.calls[0][1]).toMatchObject({ noteId: A });
  });

  it("when the note changes while the first open is still running, only the second note is held", async () => {
    await keepNote(dirty(A));
    await keepNote(dirty(B, { changedAt: 2 }));
    const view = mount({ note: server(A) });
    view.rerender({ owner: OWNER, itemId: "i1", note: server(B), hasMedia: false });
    await ready(view);
    await syncAllNotes(OWNER);
    // A is nobody's now and goes; B is the writer's.
    expect(h.action.mock.calls.map((c) => c[1].noteId)).toEqual([A]);
    view.unmount();
    h.action.mockClear();
    await syncAllNotes(OWNER);
    expect(h.action.mock.calls.map((c) => c[1].noteId)).toEqual([B]);
  });
});

describe("opening never waits on a stalled send", () => {
  /** The section's send of the kept copy goes out and stalls. */
  async function stalledSend() {
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    // Wrapped: an async function returning the promise itself would wait for it.
    return { background };
  }

  it("opens with what the device holds once the cap passes, not before it", async () => {
    const { background } = await stalledSend();
    const view = mount();
    // The open can't be ready before the cap: its timer hasn't run yet.
    await sleep(OPEN / 3);
    expect(view.result.current.ready).toBe(false);
    await ready(view);
    expect(JSON.stringify(view.result.current.doc)).toContain("device");
    gate.release();
    await background;
  });

  it("then the send that lands is the session's: the new base is kept and its own save has no conflict", async () => {
    const { background } = await stalledSend();
    const view = mount();
    await ready(view);
    act(() => view.result.current.setDoc(doc("typed while it was out")));
    gate.release();
    await background;
    await drain();
    // Typing after it landed is kept on the base it gave, not the one the session opened on.
    act(() => view.result.current.setDoc(doc("typed after it landed")));
    await waitFor1(() => h.action.mock.calls.length >= 2 && view.result.current.status === "saved");
    expect(h.action.mock.calls[1][1]).toMatchObject({ noteId: A, baseUpdatedAt: stamp(1) });
    for (const [, input] of h.action.mock.calls.slice(1)) expect(input.baseUpdatedAt).not.toBe(stamp(0));
    expect(seen).not.toContain("conflict");
    expect(JSON.stringify(h.action.mock.calls.at(-1)![1].content)).toContain("typed after it landed");
  });

  it("when that send re-keys the note, the session follows: one copy under the new id with the newest text, the hold on the new id", async () => {
    gone.add(A);
    const { background } = await stalledSend();
    const view = mount();
    await ready(view);
    act(() => view.result.current.setDoc(doc("typed while it was out")));
    gate.release();
    const out = await background;
    expect(out.noteId).not.toBe(A);
    await waitFor1(() => view.result.current.noteId === out.noteId);
    act(() => view.result.current.setDoc(doc("newest text")));
    await waitFor1(() => h.action.mock.calls.length >= 3);
    await waitFor1(() => view.result.current.status === "saved");
    const copies = await storedNotes(OWNER);
    expect(copies.map((c) => c.noteId)).toEqual([out.noteId]);
    expect(JSON.stringify(copies[0].doc)).toContain("newest text");
    expect(await storedNote(OWNER, A)).toBeNull();
    // Held: the section's sender leaves it, and the session's own saves went up under the new id.
    for (const [, input] of h.action.mock.calls.slice(2)) expect(input).toMatchObject({ noteId: out.noteId });
    expect(h.action.mock.calls[2][1]).toMatchObject({ baseUpdatedAt: stamp(1) });
    h.action.mockClear();
    act(() => view.result.current.setDoc(doc("newest text, and more")));
    await syncAllNotes(OWNER);
    expect(h.action).not.toHaveBeenCalled();
    view.unmount();
  });
});

describe("a late send's result is applied in order, never over a newer one", () => {
  /** Opens while the section's send is out, lets the cap pass, and types so the session's own send queues behind it. */
  async function stalledOpen() {
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await ready(view);
    act(() => view.result.current.setDoc(doc("typed while it was out")));
    // The own send is now waiting behind the stalled one.
    await sleep(SYNC * 2);
    return { view, background };
  }

  it("an own send that ran behind the late one keeps its base: the device copy is clean at stamp(2) and the next save carries it", async () => {
    const { view, background } = await stalledOpen();
    gate.release();
    await background;
    await waitFor1(() => h.action.mock.calls.length === 2 && view.result.current.status === "saved");
    expect(current[A]).toBe(2);
    const copy = await storedNote(OWNER, A);
    expect(copy?.dirty ?? false).toBe(false);
    if (copy) expect(copy.baseUpdatedAt).toBe(stamp(2));
    act(() => view.result.current.setDoc(doc("typed again")));
    await waitFor1(() => h.action.mock.calls.length === 3 && view.result.current.status === "saved");
    expect(h.action.mock.calls[2][1]).toMatchObject({ noteId: A, baseUpdatedAt: stamp(2) });
    expect(seen).not.toContain("conflict");
    view.unmount();
  });

  it("the same when the late send re-keys and comes back waiting: the own save creates the note once, under the new id", async () => {
    gone.add(A);
    const { view, background } = await stalledOpen();
    gate.failCreate = true; // the re-key's create has no signal
    gate.release();
    const out = await background;
    expect(out.kind).toBe("waiting");
    expect(out.noteId).not.toBe(A);
    await waitFor1(() => h.action.mock.calls.length === 3 && view.result.current.status === "saved");
    const id = out.noteId;
    expect(view.result.current.noteId).toBe(id);
    expect(view.result.current.onServer).toBe(true);
    h.action.mockClear();
    act(() => view.result.current.setDoc(doc("typed again")));
    await waitFor1(() => h.action.mock.calls.length === 1 && view.result.current.status === "saved");
    expect(h.action.mock.calls[0][1]).toMatchObject({ noteId: id, baseUpdatedAt: stamp(1) });
    expect(h.action.mock.calls[0][1].newId).toBeUndefined();
    expect((await storedNotes(OWNER)).filter((c) => c.noteId !== id)).toEqual([]);
    view.unmount();
  });

  it("a late saved, with nothing typed since, shows saved", async () => {
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await ready(view);
    expect(view.result.current.status).toBe("on-device");
    gate.release();
    await background;
    await waitFor1(() => view.result.current.status === "saved");
    view.unmount();
  });

  it("a late conflict is shown as a conflict", async () => {
    await keepNote(dirty());
    current[A] = 5; // someone else saved
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await ready(view);
    gate.release();
    expect((await background).kind).toBe("conflict");
    await waitFor1(() => view.result.current.status === "conflict");
    view.unmount();
  });

  it("a late answer after halt() is taken in memory only: the status line and the device's copy stay, the next save is on its base", async () => {
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await ready(view);
    const stopping = view.result.current.halt();
    gate.release();
    await background;
    await stopping;
    await drain();
    const copy = await storedNote(OWNER, A);
    expect(copy).toMatchObject({ dirty: false, baseUpdatedAt: stamp(1) });
    expect(view.result.current.status).toBe("on-device");
    // The delete failed: typing goes on, on the base the late send gave, with no conflict.
    act(() => view.result.current.setDoc(doc("typed after the delete failed")));
    await waitFor1(() => h.action.mock.calls.length === 2 && view.result.current.status === "saved");
    expect(h.action.mock.calls[1][1]).toMatchObject({ noteId: A, baseUpdatedAt: stamp(1) });
    expect(seen).not.toContain("conflict");
    view.unmount();
  });

  it("a delete waits for a send still out after a capped open, and nothing is kept or sent afterwards", async () => {
    await keepNote(dirty());
    hold();
    const background = syncNote(OWNER, A);
    await waitFor1(() => h.action.mock.calls.length === 1);
    const view = mount();
    await ready(view);
    let halted = false;
    const stopping = view.result.current.halt().then(() => void (halted = true));
    await sleep(40);
    expect(halted).toBe(false);
    gate.release();
    await background;
    await stopping;
    expect(halted).toBe(true);
    const before = await storedNote(OWNER, A);
    h.action.mockClear();
    await sleep(SYNC + 50);
    expect(h.action).not.toHaveBeenCalled();
    expect(await storedNote(OWNER, A)).toEqual(before);
    expect(view.result.current.status).toBe("on-device");
    view.unmount();
  });
});

describe("the whole weak-signal story", () => {
  it("a stalled send, a close within the cap, a reopen, the late answer applied, then a lost answer that is no conflict", async () => {
    // At the farm: typing goes out, and the signal stalls.
    const first = mount();
    await ready(first);
    hold();
    act(() => first.result.current.setDoc(doc("typed at the farm")));
    await waitFor1(() => h.action.mock.calls.length === 1);

    // Done: the close comes back within the cap, with the note on the device, while the send is still out.
    let closed: Awaited<ReturnType<View["result"]["current"]["flushForClose"]>> | undefined;
    const started = Date.now();
    void first.result.current.flushForClose().then((o) => (closed = o));
    await waitFor1(() => closed !== undefined);
    expect(Date.now() - started).toBeLessThan(CLOSE + OPEN);
    expect(closed).toEqual({ kind: "sending", noteId: A, left: "on-device" });
    expect(await storedNote(OWNER, A)).toMatchObject({ dirty: true, doc: doc("typed at the farm"), baseUpdatedAt: stamp(0) });
    first.unmount();

    // Opened again before the answer: it opens from the device once the open's own wait has passed.
    const again = mount();
    await ready(again);
    expect(again.result.current.doc).toEqual(doc("typed at the farm"));
    expect(again.result.current.status).toBe("on-device");

    // The stalled send's answer arrives late, and the reopened session takes it.
    gate.release();
    await waitFor1(() => again.result.current.status === "saved");
    expect(await storedNote(OWNER, A)).toMatchObject({ dirty: false, baseUpdatedAt: stamp(1) });
    expect(h.action).toHaveBeenCalledTimes(1);

    // Typed on; this save lands but its answer is lost.
    gate.loseAnswer = true;
    act(() => again.result.current.setDoc(doc("the dry spell")));
    await waitFor1(() => h.action.mock.calls.length === 2 && again.result.current.status === "on-device");
    expect(current[A]).toBe(2);
    expect(await storedNote(OWNER, A)).toMatchObject({ baseUpdatedAt: stamp(1), unanswered: doc("the dry spell") });

    // The next save is on the old base; the server sees it holds the lost try, and takes it.
    act(() => again.result.current.setDoc(doc("the dry spell in September")));
    await waitFor1(() => h.action.mock.calls.length === 3 && again.result.current.status === "saved");
    expect(h.action.mock.calls[2][1]).toMatchObject({ baseUpdatedAt: stamp(1), unanswered: doc("the dry spell") });
    expect(rows[A]).toEqual(doc("the dry spell in September"));
    expect(await storedNote(OWNER, A)).toMatchObject({ dirty: false, baseUpdatedAt: stamp(3) });
    expect(await storedNote(OWNER, A)).not.toHaveProperty("unanswered");
    expect(seen).not.toContain("conflict");
    again.unmount();
  });
});
