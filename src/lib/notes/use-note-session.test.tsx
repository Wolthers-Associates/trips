// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { StoredNote } from "./note-store";
import type { NoteDoc, VisitNote } from "./types";

// The device's store, in memory: the hook's behaviour is under test, not IndexedDB's (note-store.test.ts has that).
const h = vi.hoisted(() => ({
  kept: new Map<string, unknown>(),
  keepNote: vi.fn(),
  adoptDraft: vi.fn(),
  syncNote: vi.fn(),
  sendNote: vi.fn(),
  loadTheirs: vi.fn(),
  holdNote: vi.fn(),
  release: vi.fn(),
  settledSends: vi.fn(),
}));
vi.mock("./note-store", () => ({
  keepNote: h.keepNote,
  dropStoredNote: async (owner: string, id: string) => void h.kept.delete(`${owner}:${id}`),
  adoptDraft: h.adoptDraft,
  storedNote: async (owner: string, id: string) => (h.kept.get(`${owner}:${id}`) as StoredNote | undefined) ?? null,
  storedNotes: async (owner: string, f: { itemId?: string } = {}) =>
    [...h.kept.values()].filter((n) => (n as StoredNote).owner === owner && (f.itemId === undefined || (n as StoredNote).itemId === f.itemId)),
}));
vi.mock("./recording-queue", () => ({ waitingParts: vi.fn(), subscribeQueue: vi.fn(), flushQueue: vi.fn() }));
vi.mock("./note-sync", () => ({
  SYNC_DELAY_MS: 3_000,
  OPEN_WAIT_MS: 1_500,
  CLOSE_WAIT_MS: 2_000,
  SEND_LIMIT_MS: 20_000,
  syncNote: h.syncNote,
  sendNote: h.sendNote,
  loadTheirs: h.loadTheirs,
  holdNote: h.holdNote,
  settledSends: h.settledSends,
}));

import { CLOSE_WAIT_MS, SYNC_DELAY_MS } from "./note-sync";
import { RETRY_MS } from "./use-recording-queue";
import { useNoteSession } from "./use-note-session";

const OWNER = "aaaaaaaaaaaaaaaa";
const NOTE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const doc = (text: string): NoteDoc => ({ type: "doc", content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }] });
const server = (o: Partial<VisitNote> = {}): VisitNote => ({
  id: NOTE_ID, kind: "visit", meeting: null, planItemId: "i1", companyId: "c1", content: doc("server"), text: "server", template: "visit", shareWithHost: true,
  authorName: "Ann", mine: true, canEdit: true, canDelete: true, createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-10T10:00:00Z",
  photos: [], recordings: [], cropEstimate: null, ...o,
});
const stored = (o: Partial<StoredNote> = {}): StoredNote => ({
  owner: OWNER, itemId: "i1", noteId: NOTE_ID, doc: doc("device"), template: null, shareWithHost: false,
  isNew: false, baseUpdatedAt: "2026-12-10T10:00:00Z", dirty: true, changedAt: 1, ...o,
});
const put = (n: StoredNote) => h.kept.set(`${n.owner}:${n.noteId}`, n);

let visibility: DocumentVisibilityState;
beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  h.kept.clear();
  h.keepNote.mockReset().mockImplementation(async (n: StoredNote) => {
    put(n);
    return true;
  });
  h.adoptDraft.mockReset().mockResolvedValue(null);
  h.syncNote.mockReset().mockResolvedValue({ kind: "saved", updatedAt: "T1", noteId: NOTE_ID });
  h.sendNote.mockReset();
  h.release.mockReset();
  h.holdNote.mockReset().mockReturnValue(h.release);
  h.settledSends.mockReset().mockResolvedValue(undefined);
  h.loadTheirs.mockReset().mockImplementation(async (owner: string, id: string) => void h.kept.delete(`${owner}:${id}`));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle0 = () => settle();
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

async function open(args: Partial<Parameters<typeof useNoteSession>[0]> = {}) {
  const view = renderHook((p: Parameters<typeof useNoteSession>[0]) => useNoteSession(p), {
    initialProps: { owner: OWNER, itemId: "i1", note: server(), hasMedia: false, ...args },
  });
  await settle();
  return view;
}

describe("opening", () => {
  it("opens a saved note with the server's doc, share and template", async () => {
    const { result } = await open();
    expect(result.current).toMatchObject({ ready: true, noteId: NOTE_ID, doc: doc("server"), shareWithHost: true, template: "visit", status: "idle", onServer: true });
  });

  it("opens with the device's copy when it is dirty, and says it is on the device", async () => {
    put(stored());
    const { result } = await open();
    expect(result.current).toMatchObject({ doc: doc("device"), template: null, shareWithHost: false, status: "on-device" });
  });

  it("a new note continues the dirty new note kept for this visit, under its id", async () => {
    put(stored({ noteId: OTHER_ID, isNew: true, baseUpdatedAt: null, doc: doc("half written") }));
    put(stored({ noteId: "x", itemId: "elsewhere", isNew: true, baseUpdatedAt: null }));
    const { result } = await open({ note: null });
    expect(result.current).toMatchObject({ noteId: OTHER_ID, doc: doc("half written"), onServer: false, status: "on-device" });
  });

  it("a new note with none kept gets a fresh id", async () => {
    const { result } = await open({ note: null });
    expect(result.current.noteId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.current).toMatchObject({ onServer: false, status: "idle", ready: true });
  });

  it("ignores a clean device copy older than the server's updatedAt", async () => {
    put(stored({ dirty: false, baseUpdatedAt: "2026-12-01T10:00:00Z" }));
    const { result } = await open();
    expect(result.current.doc).toEqual(doc("server"));
    expect(result.current.status).toBe("idle");
  });

  it("adopts an old localStorage draft on open, and opens with what it made", async () => {
    h.adoptDraft.mockImplementation(async () => {
      const n = stored({ doc: doc("from the old draft") });
      put(n);
      return n;
    });
    const { result } = await open();
    expect(h.adoptDraft).toHaveBeenCalledWith(OWNER, "i1", { noteId: NOTE_ID, baseUpdatedAt: "2026-12-10T10:00:00Z", shareWithHost: true });
    expect(result.current.doc).toEqual(doc("from the old draft"));
  });

  it("looks for an old draft of a new note by visit", async () => {
    await open({ note: null });
    expect(h.adoptDraft).toHaveBeenCalledWith(OWNER, "i1", null);
  });
});

describe("Continue your note, when the section's upload lands during the open's wait", () => {
  const LATER = "2026-12-10T11:00:00.000Z";
  const NEW_ID = "33333333-3333-4333-8333-333333333333";

  it("goes on from the note the upload made, as a saved note: not a blank page under a new id", async () => {
    put(stored({ noteId: OTHER_ID, isNew: true, baseUpdatedAt: null, doc: doc("half written") }));
    h.settledSends.mockImplementation(async () => {
      put(stored({ noteId: OTHER_ID, isNew: false, baseUpdatedAt: LATER, dirty: false, doc: doc("half written") }));
      return { kind: "saved", updatedAt: LATER, noteId: OTHER_ID };
    });
    const { result } = await open({ note: null });
    expect(result.current).toMatchObject({ noteId: OTHER_ID, doc: doc("half written"), onServer: true, status: "idle" });
    act(() => result.current.setDoc(doc("half written, and more")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ noteId: OTHER_ID, isNew: false, baseUpdatedAt: LATER });
  });

  it("follows the note to the id the server gave it", async () => {
    put(stored({ noteId: OTHER_ID, isNew: true, baseUpdatedAt: null, doc: doc("half written") }));
    h.settledSends.mockImplementation(async () => {
      h.kept.delete(`${OWNER}:${OTHER_ID}`);
      put(stored({ noteId: NEW_ID, isNew: false, baseUpdatedAt: LATER, dirty: false, doc: doc("half written") }));
      return { kind: "saved", updatedAt: LATER, noteId: NEW_ID };
    });
    const { result } = await open({ note: null });
    expect(result.current).toMatchObject({ noteId: NEW_ID, doc: doc("half written"), onServer: true });
    expect(h.holdNote).toHaveBeenLastCalledWith(OWNER, NEW_ID);
  });
});

describe("the note going away while it is open", () => {
  it("is not another note: the session stays as it is, with what was typed", async () => {
    const { result, rerender } = await open();
    act(() => result.current.setDoc(doc("typed")));
    rerender({ owner: OWNER, itemId: "i1", note: null, hasMedia: false });
    await settle();
    expect(result.current).toMatchObject({ ready: true, noteId: NOTE_ID, doc: doc("typed"), onServer: true });
    expect(h.adoptDraft).toHaveBeenCalledTimes(1);
    act(() => result.current.setDoc(doc("typed on")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ noteId: NOTE_ID, isNew: false, doc: doc("typed on") });
  });
});

describe("writing", () => {
  it("setDoc keeps the note at once and syncs after SYNC_DELAY_MS", async () => {
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    expect(h.keepNote).toHaveBeenCalledTimes(1);
    expect(h.keepNote.mock.calls[0][0]).toMatchObject({ owner: OWNER, noteId: NOTE_ID, doc: doc("typed"), dirty: true, isNew: false, baseUpdatedAt: "2026-12-10T10:00:00Z" });
    expect(result.current.status).toBe("saving");
    await settle(SYNC_DELAY_MS - 1);
    expect(h.syncNote).not.toHaveBeenCalled();
    await settle(1);
    expect(h.syncNote).toHaveBeenCalledWith(OWNER, NOTE_ID, { hasMedia: false });
  });

  it("typing again restarts the wait", async () => {
    const { result } = await open();
    act(() => result.current.setDoc(doc("a")));
    await settle(2_000);
    act(() => result.current.setDoc(doc("ab")));
    await settle(2_999);
    expect(h.syncNote).not.toHaveBeenCalled();
    await settle(1);
    expect(h.syncNote).toHaveBeenCalledTimes(1);
  });

  it("keeps template and share changes the same way, and passes hasMedia on", async () => {
    const { result } = await open({ hasMedia: true });
    act(() => result.current.setTemplate("cupping"));
    act(() => result.current.setShareWithHost(false));
    await settle();
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ template: "cupping", shareWithHost: false });
    await settle(SYNC_DELAY_MS);
    expect(h.syncNote).toHaveBeenCalledTimes(1);
    expect(h.syncNote).toHaveBeenCalledWith(OWNER, NOTE_ID, { hasMedia: true });
  });

  it("after a save, the next change is kept on the new base, not the one the note opened with", async () => {
    const { result } = await open();
    h.syncNote.mockImplementation(async () => {
      put(stored({ dirty: false, baseUpdatedAt: "T1" }));
      return { kind: "saved", updatedAt: "T1", noteId: NOTE_ID };
    });
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    expect(result.current.status).toBe("saved");
    act(() => result.current.setDoc(doc("two")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ baseUpdatedAt: "T1", isNew: false });
  });

  it("a new note is kept as new, and after its save as the server's", async () => {
    const { result } = await open({ note: null });
    const id = result.current.noteId;
    h.syncNote.mockImplementation(async () => {
      put(stored({ noteId: id, dirty: false, isNew: false, baseUpdatedAt: "T1" }));
      return { kind: "saved", updatedAt: "T1", noteId: id };
    });
    act(() => result.current.setDoc(doc("one")));
    expect(h.keepNote.mock.calls[0][0]).toMatchObject({ noteId: id, isNew: true, baseUpdatedAt: null });
    expect(result.current.onServer).toBe(false);
    await settle(SYNC_DELAY_MS);
    expect(result.current.onServer).toBe(true);
    act(() => result.current.setDoc(doc("two")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ noteId: id, isNew: false, baseUpdatedAt: "T1" });
  });

  it("follows a result whose noteId differs: the next keep uses the new id with the store's isNew and base", async () => {
    const { result } = await open();
    h.syncNote.mockImplementation(async () => {
      put(stored({ noteId: OTHER_ID, dirty: false, isNew: false, baseUpdatedAt: "T9" }));
      return { kind: "saved", updatedAt: "T9", noteId: OTHER_ID };
    });
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    expect(result.current.noteId).toBe(OTHER_ID);
    act(() => result.current.setDoc(doc("two")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ noteId: OTHER_ID, isNew: false, baseUpdatedAt: "T9" });
  });

  it("a re-keyed note that is waiting is kept as new under the new id", async () => {
    const { result } = await open();
    h.syncNote.mockImplementation(async () => {
      put(stored({ noteId: OTHER_ID, dirty: true, isNew: true, baseUpdatedAt: null }));
      return { kind: "waiting", noteId: OTHER_ID };
    });
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    expect(result.current).toMatchObject({ noteId: OTHER_ID, onServer: false, status: "on-device" });
    act(() => result.current.setDoc(doc("two")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ noteId: OTHER_ID, isNew: true, baseUpdatedAt: null });
  });

  it("unmount does not cancel what was kept", async () => {
    const { result, unmount } = await open();
    act(() => result.current.setDoc(doc("typed")));
    await settle(0);
    unmount();
    await settle(SYNC_DELAY_MS * 2);
    expect(h.kept.get(`${OWNER}:${NOTE_ID}`)).toMatchObject({ doc: doc("typed"), dirty: true });
    expect(h.syncNote).not.toHaveBeenCalled();
  });
});

describe("status", () => {
  const typeAndSend = async (result: { current: ReturnType<typeof useNoteSession> }) => {
    act(() => result.current.setDoc(doc("typed")));
    await settle(SYNC_DELAY_MS);
  };

  it("follows the result", async () => {
    const { result } = await open();
    await typeAndSend(result);
    expect(result.current.status).toBe("saved");

    h.syncNote.mockResolvedValue({ kind: "waiting", noteId: NOTE_ID });
    await typeAndSend(result);
    expect(result.current.status).toBe("on-device");

    h.syncNote.mockResolvedValue({ kind: "conflict", noteId: NOTE_ID });
    await typeAndSend(result);
    expect(result.current.status).toBe("conflict");

    h.syncNote.mockResolvedValue({ kind: "refused", message: "Keep a note under 20,000 characters.", noteId: NOTE_ID });
    await typeAndSend(result);
    expect(result.current).toMatchObject({ status: "refused", message: "Keep a note under 20,000 characters." });

    h.syncNote.mockResolvedValue({ kind: "empty", noteId: NOTE_ID });
    await typeAndSend(result);
    expect(result.current).toMatchObject({ status: "empty", message: null });
  });

  it("is not-kept when waiting and the device refused to keep", async () => {
    h.keepNote.mockResolvedValue(false);
    h.sendNote.mockImplementation(async (n: StoredNote) => ({ result: { kind: "waiting" }, next: n }));
    const { result } = await open();
    await typeAndSend(result);
    expect(h.sendNote).toHaveBeenCalledTimes(1);
    expect(h.syncNote).not.toHaveBeenCalled();
    expect(result.current.status).toBe("not-kept");
  });

  it("holds the note itself once the device refuses, and sends the base each save moves", async () => {
    h.keepNote.mockResolvedValue(false);
    h.sendNote.mockImplementation(async (n: StoredNote) => ({ result: { kind: "saved", updatedAt: "T1" }, next: { ...n, dirty: false, baseUpdatedAt: "T1" } }));
    const { result } = await open();
    await typeAndSend(result);
    await typeAndSend(result);
    expect(h.sendNote.mock.calls[0][0]).toMatchObject({ doc: doc("typed"), baseUpdatedAt: "2026-12-10T10:00:00Z" });
    expect(h.sendNote.mock.calls[1][0]).toMatchObject({ baseUpdatedAt: "T1" });
    expect(h.sendNote.mock.calls[0][1]).toMatchObject({ hasMedia: false });
  });

  it("held in memory, a send whose answer never came goes along with the next one, and an answer forgets it", async () => {
    h.keepNote.mockResolvedValue(false);
    h.sendNote
      .mockImplementationOnce(async (n: StoredNote) => ({ result: { kind: "waiting" }, next: { ...n, unanswered: n.doc } }))
      .mockImplementation(async ({ unanswered: _, ...n }: StoredNote) => ({ result: { kind: "saved", updatedAt: "T1" }, next: { ...n, dirty: false, baseUpdatedAt: "T1" } }));
    const { result } = await open();
    await typeAndSend(result);
    await typeAndSend(result);
    await typeAndSend(result);
    expect(h.sendNote.mock.calls[0][0].unanswered).toBeUndefined();
    expect(h.sendNote.mock.calls[1][0]).toMatchObject({ unanswered: doc("typed") });
    expect(h.sendNote.mock.calls[2][0].unanswered).toBeUndefined();
  });

  it("with no owner nothing is kept and saves go straight to the server", async () => {
    h.sendNote.mockImplementation(async (n: StoredNote) => ({ result: { kind: "waiting" }, next: n }));
    const { result } = await open({ owner: null });
    act(() => result.current.setDoc(doc("typed")));
    expect(result.current.status).not.toBe("on-device");
    await settle(SYNC_DELAY_MS);
    expect(h.keepNote).not.toHaveBeenCalled();
    expect(h.adoptDraft).not.toHaveBeenCalled();
    expect(h.sendNote).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("not-kept");
  });
});

describe("sending", () => {
  it("flush sends immediately and resolves with the result", async () => {
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    let outcome: unknown;
    await act(async () => { outcome = await result.current.flush({ expectPhotos: true }); });
    expect(outcome).toEqual({ kind: "saved", updatedAt: "T1", noteId: NOTE_ID, left: "nothing" });
    expect(h.syncNote).toHaveBeenCalledWith(OWNER, NOTE_ID, { hasMedia: false, expectPhotos: true });
    await settle(SYNC_DELAY_MS * 2);
    expect(h.syncNote).toHaveBeenCalledTimes(1); // the wait was spent
  });

  it("a flush right after typing waits for the device to have written that typing, which the save reads", async () => {
    const { result } = await open();
    const writes: Array<() => void> = [];
    h.keepNote.mockImplementation((n: StoredNote) => new Promise<boolean>((resolve) => writes.push(() => { put(n); resolve(true); })));
    h.syncNote.mockImplementation(async () => ({ kind: "saved", updatedAt: "T1", noteId: NOTE_ID, text: JSON.stringify((h.kept.get(`${OWNER}:${NOTE_ID}`) as StoredNote).doc) }));
    act(() => result.current.setDoc(doc("first")));
    act(() => result.current.setTemplate("swot"));
    let outcome: unknown;
    const sent = act(async () => { outcome = await result.current.flush(); });
    await settle();
    // The device hasn't written yet, so nothing is sent.
    expect(h.syncNote).not.toHaveBeenCalled();
    while (writes.length) { writes.shift()!(); await settle(); }
    await sent;
    expect(h.syncNote).toHaveBeenCalledTimes(1);
    expect((outcome as { text: string }).text).toContain("first");
    expect((h.kept.get(`${OWNER}:${NOTE_ID}`) as StoredNote).template).toBe("swot");
  });

  it("retries when the browser comes back online and every 30 s while waiting, only while the page is visible", async () => {
    h.syncNote.mockResolvedValue({ kind: "waiting", noteId: NOTE_ID });
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    await settle(SYNC_DELAY_MS);
    expect(result.current.status).toBe("on-device");
    expect(h.syncNote).toHaveBeenCalledTimes(1);

    await settle(RETRY_MS);
    expect(h.syncNote).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("on-device");

    await act(async () => { window.dispatchEvent(new Event("online")); });
    await settle();
    expect(h.syncNote).toHaveBeenCalledTimes(3);

    visibility = "hidden";
    await settle(RETRY_MS * 2);
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await settle();
    expect(h.syncNote).toHaveBeenCalledTimes(3);

    visibility = "visible";
    h.syncNote.mockResolvedValue({ kind: "saved", updatedAt: "T2", noteId: NOTE_ID });
    await settle(RETRY_MS);
    expect(result.current.status).toBe("saved");
    await settle(RETRY_MS * 2);
    expect(h.syncNote).toHaveBeenCalledTimes(4); // saved: no more retries
  });

  it("keepMine calls syncNote with keepMine: true", async () => {
    h.syncNote.mockResolvedValue({ kind: "conflict", noteId: NOTE_ID });
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    await settle(SYNC_DELAY_MS);
    h.syncNote.mockResolvedValue({ kind: "saved", updatedAt: "T5", noteId: NOTE_ID });
    await act(async () => { await result.current.keepMine(); });
    expect(h.syncNote).toHaveBeenLastCalledWith(OWNER, NOTE_ID, { hasMedia: false, keepMine: true });
    expect(result.current.status).toBe("saved");
  });

  it("loadTheirs drops the copy and resets the doc to the server's", async () => {
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    await settle(0);
    await act(async () => { await result.current.loadTheirs(async () => true); });
    await settle();
    expect(h.loadTheirs).toHaveBeenCalledWith(OWNER, NOTE_ID);
    expect(result.current).toMatchObject({ doc: doc("server"), template: "visit", shareWithHost: true, status: "idle" });
    await settle(SYNC_DELAY_MS * 2);
    expect(h.syncNote).not.toHaveBeenCalled(); // the pending send was cancelled
  });

  it("after loadTheirs, the reloaded note becomes the base for the next save", async () => {
    const { result, rerender } = await open();
    await act(async () => {
      await result.current.loadTheirs(async () => {
        rerender({ owner: OWNER, itemId: "i1", note: server({ content: doc("newer"), updatedAt: "T7" }), hasMedia: false });
        return true;
      });
    });
    await settle();
    expect(result.current.doc).toEqual(doc("newer"));
    act(() => result.current.setDoc(doc("mine")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ baseUpdatedAt: "T7" });
  });
});

describe("typing as a save lands", () => {
  /** A send that stays open until released; releasing settles the store the way settleNote does, then answers. */
  function hold(settleStore: () => void, outcome: object) {
    let release = () => {};
    h.syncNote.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => {
            settleStore();
            resolve(outcome);
          };
        }),
    );
    h.syncNote.mockResolvedValue({ kind: "saved", updatedAt: "T2", noteId: NOTE_ID });
    return () => release();
  }

  it("a keystroke before the hook has read the settled copy keeps the new base, not the old one", async () => {
    const { result } = await open();
    const release = hold(() => put(stored({ dirty: false, baseUpdatedAt: "T1", doc: doc("one") })), { kind: "saved", updatedAt: "T1", noteId: NOTE_ID });
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    await act(async () => {
      release();
      result.current.setDoc(doc("two"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(h.kept.get(`${OWNER}:${NOTE_ID}`)).toMatchObject({ baseUpdatedAt: "T1", doc: doc("two"), dirty: true, isNew: false });
  });

  it("the same across a re-key leaves one copy, under the new id", async () => {
    const { result } = await open();
    const release = hold(
      () => {
        h.kept.delete(`${OWNER}:${NOTE_ID}`);
        put(stored({ noteId: OTHER_ID, dirty: false, isNew: false, baseUpdatedAt: "T9", doc: doc("one") }));
      },
      { kind: "saved", updatedAt: "T9", noteId: OTHER_ID },
    );
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    await act(async () => {
      release();
      result.current.setDoc(doc("two"));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect([...h.kept.keys()]).toEqual([`${OWNER}:${OTHER_ID}`]);
    expect(h.kept.get(`${OWNER}:${OTHER_ID}`)).toMatchObject({ baseUpdatedAt: "T9", doc: doc("two"), dirty: true });
  });

  it("typing during a send ends as saving, then saved after the follow-up send", async () => {
    const { result } = await open();
    const release = hold(() => put(stored({ dirty: false, baseUpdatedAt: "T1" })), { kind: "saved", updatedAt: "T1", noteId: NOTE_ID });
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    act(() => result.current.setDoc(doc("two")));
    await act(async () => {
      release();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.status).toBe("saving");
    await settle(SYNC_DELAY_MS);
    expect(result.current.status).toBe("saved");
    expect(h.syncNote).toHaveBeenCalledTimes(2);
  });
});

describe("the note arriving from the server", () => {
  it("a new note the hook created, handed back, changes nothing", async () => {
    const { result, rerender } = await open({ note: null });
    const id = result.current.noteId;
    h.syncNote.mockImplementation(async () => {
      put(stored({ noteId: id, dirty: false, isNew: false, baseUpdatedAt: "T1" }));
      return { kind: "saved", updatedAt: "T1", noteId: id };
    });
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    act(() => result.current.setDoc(doc("two")));
    rerender({ owner: OWNER, itemId: "i1", note: server({ id, content: doc("one"), updatedAt: "T1" }), hasMedia: false });
    act(() => result.current.setDoc(doc("three")));
    await settle();
    expect(result.current).toMatchObject({ doc: doc("three"), status: "saving", ready: true });
    await settle(SYNC_DELAY_MS);
    expect(h.syncNote).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("saved");
  });

  it("a reload with the same stamp after loadTheirs does not make a later own save look like theirs", async () => {
    const { result, rerender } = await open();
    await act(async () => { await result.current.loadTheirs(async () => true); });
    await settle();
    rerender({ owner: OWNER, itemId: "i1", note: server(), hasMedia: false });
    act(() => result.current.setDoc(doc("typed since")));
    await settle(SYNC_DELAY_MS);
    act(() => result.current.setDoc(doc("typed after")));
    rerender({ owner: OWNER, itemId: "i1", note: server({ content: doc("typed since"), updatedAt: "T8" }), hasMedia: false });
    await settle();
    expect(result.current.doc).toEqual(doc("typed after"));
  });
});

describe("a clean copy on the device", () => {
  it("is used when its base is newer than the note the page has", async () => {
    put(stored({ dirty: false, baseUpdatedAt: "2026-12-11T10:00:00Z", doc: doc("my own save") }));
    const { result } = await open();
    expect(result.current).toMatchObject({ doc: doc("my own save"), status: "idle" });
    act(() => result.current.setDoc(doc("more")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ baseUpdatedAt: "2026-12-11T10:00:00Z" });
  });

  it("is ignored when its base is the same as the server's, however it is written", async () => {
    put(stored({ dirty: false, baseUpdatedAt: "2026-12-10T10:00:00.000+00:00", doc: doc("same") }));
    const { result } = await open();
    expect(result.current.doc).toEqual(doc("server"));
  });
});

describe("under React StrictMode", () => {
  const strict = (args: Partial<Parameters<typeof useNoteSession>[0]> = {}) =>
    renderHook((p: Parameters<typeof useNoteSession>[0]) => useNoteSession(p), {
      initialProps: { owner: OWNER, itemId: "i1", note: server(), hasMedia: false, ...args },
      reactStrictMode: true,
    });

  it("opens a saved note with the device's dirty copy", async () => {
    put(stored());
    const view = strict();
    await settle();
    expect(view.result.current).toMatchObject({ ready: true, doc: doc("device"), status: "on-device" });
  });

  it("opens a new note and continues the dirty new note kept for the visit", async () => {
    put(stored({ noteId: OTHER_ID, isNew: true, baseUpdatedAt: null, doc: doc("half written") }));
    const view = strict({ note: null });
    await settle();
    expect(view.result.current).toMatchObject({ ready: true, noteId: OTHER_ID, doc: doc("half written"), status: "on-device" });
  });
});

describe("Load that version: nothing can be typed until their version is on screen", () => {
  async function inConflict() {
    h.syncNote.mockResolvedValue({ kind: "conflict", noteId: NOTE_ID });
    const view = await open();
    act(() => view.result.current.setDoc(doc("mine")));
    await settle(SYNC_DELAY_MS);
    expect(view.result.current.status).toBe("conflict");
    let answer: (ok: boolean) => void = () => {};
    const reload = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
    act(() => void view.result.current.loadTheirs(reload));
    await settle();
    return { ...view, reload, answer: (ok: boolean) => answer(ok) };
  }

  it("from the tap until the reloaded note arrives, typing, the type and Share with host change nothing", async () => {
    const { result, rerender, reload, answer } = await inConflict();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(result.current.loadingTheirs).toBe(true);
    h.keepNote.mockClear();
    act(() => {
      result.current.setDoc(doc("typed while it loads"));
      result.current.setTemplate("swot");
      result.current.setShareWithHost(false);
    });
    await settle(SYNC_DELAY_MS * 2);
    expect(h.keepNote).not.toHaveBeenCalled();
    expect(result.current.doc).toEqual(doc("mine"));
    // Their version arrives: it is what shows, the device keeps no copy, and the note can be typed in again.
    rerender({ owner: OWNER, itemId: "i1", note: server({ content: doc("theirs"), updatedAt: "T7" }), hasMedia: false });
    await act(async () => answer(true));
    await settle();
    expect(result.current).toMatchObject({ loadingTheirs: false, doc: doc("theirs"), status: "idle" });
    expect(h.kept.size).toBe(0);
    act(() => result.current.setDoc(doc("on theirs")));
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ doc: doc("on theirs"), baseUpdatedAt: "T7" });
  });

  it("a reload with no answer in SEND_LIMIT_MS counts as failed", async () => {
    const { result } = await inConflict();
    await settle(20_000 - 1);
    expect(result.current.loadingTheirs).toBe(true);
    await settle(1);
    expect(result.current).toMatchObject({ loadingTheirs: false, status: "conflict" });
  });

  it("a reload that fails makes it editable again, with the conflict line and the device's copy still there", async () => {
    const { result, answer } = await inConflict();
    await act(async () => answer(false));
    await settle();
    expect(result.current).toMatchObject({ loadingTheirs: false, status: "conflict", doc: doc("mine") });
    expect(h.kept.get(`${OWNER}:${NOTE_ID}`)).toMatchObject({ doc: doc("mine"), dirty: true });
    expect(h.loadTheirs).not.toHaveBeenCalled();
    // Keep mine still sends what is on screen.
    h.syncNote.mockResolvedValue({ kind: "saved", updatedAt: "T5", noteId: NOTE_ID });
    await act(async () => { await result.current.keepMine(); });
    expect(h.syncNote).toHaveBeenLastCalledWith(OWNER, NOTE_ID, { hasMedia: false, keepMine: true });
  });
});

describe("Load that version while a send is in flight", () => {
  it("leaves the device with no copy of the note, and nothing more to send", async () => {
    const { result } = await open();
    let release = () => {};
    h.syncNote.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => {
            put(stored({ dirty: false, baseUpdatedAt: "T1" }));
            resolve({ kind: "saved", updatedAt: "T1", noteId: NOTE_ID });
          };
        }),
    );
    act(() => result.current.setDoc(doc("one")));
    await settle(SYNC_DELAY_MS);
    let loaded: Promise<void> = Promise.resolve();
    act(() => { loaded = result.current.loadTheirs(async () => true); });
    await act(async () => {
      release();
      await loaded;
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(h.kept.size).toBe(0);
    expect(result.current.status).toBe("idle");
    await settle(SYNC_DELAY_MS * 2);
    expect(h.syncNote).toHaveBeenCalledTimes(1);
    expect(h.kept.size).toBe(0);
  });
});

describe("one sender per open note", () => {
  it("holds the note while it is open, follows a re-key, and lets go on unmount", async () => {
    const view = await open();
    expect(h.holdNote).toHaveBeenCalledWith(OWNER, NOTE_ID);
    expect(h.release).not.toHaveBeenCalled();
    h.syncNote.mockResolvedValue({ kind: "saved", updatedAt: "T2", noteId: OTHER_ID });
    act(() => view.result.current.setDoc(doc("typed")));
    await act(async () => { await view.result.current.flush(); });
    expect(h.holdNote).toHaveBeenLastCalledWith(OWNER, OTHER_ID);
    expect(h.release).toHaveBeenCalledTimes(1); // the old id
    view.unmount();
    expect(h.release).toHaveBeenCalledTimes(2);
  });

  it("holds nothing without an owner", async () => {
    await open({ owner: null });
    expect(h.holdNote).not.toHaveBeenCalled();
  });

  it("a send already in flight when the session opens settles first, and the first keep carries the base it settled", async () => {
    let settle!: () => void;
    h.settledSends.mockReturnValue(new Promise<void>((resolve) => (settle = resolve)));
    put(stored({ baseUpdatedAt: "2026-12-10T10:00:00Z", dirty: true }));
    const view = renderHook((p: Parameters<typeof useNoteSession>[0]) => useNoteSession(p), {
      initialProps: { owner: OWNER, itemId: "i1", note: server({ updatedAt: "2026-12-10T10:00:00Z" }), hasMedia: false },
    });
    await settle0();
    expect(view.result.current.ready).toBe(false);
    // The send ends: the device's copy is now the server's version, on a new base.
    put(stored({ baseUpdatedAt: "2026-12-10T10:05:00Z", dirty: false, doc: doc("device") }));
    settle();
    await settle0();
    expect(view.result.current.ready).toBe(true);
    act(() => view.result.current.setDoc(doc("typed on")));
    await settle0();
    expect(h.keepNote.mock.calls.at(-1)![0]).toMatchObject({ baseUpdatedAt: "2026-12-10T10:05:00Z" });
  });
});

describe("what is left unsent", () => {
  it("says nothing for a note nobody changed, on-device when the last keep worked, memory-only when it didn't", async () => {
    h.syncNote.mockResolvedValue({ kind: "waiting", noteId: NOTE_ID });
    const { result } = await open();
    let out: { left: string } | undefined;
    await act(async () => { out = await result.current.flush(); });
    expect(out!.left).toBe("nothing");
    act(() => result.current.setDoc(doc("typed")));
    await act(async () => { out = await result.current.flush(); });
    expect(out!.left).toBe("on-device");
    // The device stops keeping: what is typed next is in memory only, though an older copy is still there.
    h.keepNote.mockResolvedValue(false);
    act(() => result.current.setDoc(doc("typed more")));
    h.sendNote.mockResolvedValue({ result: { kind: "waiting" }, next: stored() });
    await act(async () => { out = await result.current.flush(); });
    expect(out!.left).toBe("memory-only");
  });

  it("is nothing once the server has it, and after loading theirs", async () => {
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    let out: { left: string } | undefined;
    await act(async () => { out = await result.current.flush(); });
    expect(out!.left).toBe("nothing");
    h.syncNote.mockResolvedValue({ kind: "conflict", noteId: NOTE_ID });
    act(() => result.current.setDoc(doc("typed again")));
    await act(async () => { out = await result.current.flush(); });
    expect(out!.left).toBe("on-device");
    await act(async () => { await result.current.loadTheirs(async () => true); });
    await settle();
    h.syncNote.mockResolvedValue({ kind: "empty", noteId: NOTE_ID });
    await act(async () => { out = await result.current.flush(); });
    expect(out!.left).toBe("nothing");
  });

  it("is memory-only with nobody to keep for", async () => {
    h.sendNote.mockResolvedValue({ result: { kind: "waiting" }, next: stored() });
    const { result } = await open({ owner: null });
    act(() => result.current.setDoc(doc("typed")));
    let out: { left: string } | undefined;
    await act(async () => { out = await result.current.flush(); });
    expect(out!.left).toBe("memory-only");
  });
});

describe("flushing to close", () => {
  /** A send that hangs until the test answers it. */
  function hang(mock: typeof h.syncNote) {
    let answer: (v: unknown) => void = () => {};
    mock.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    return (v: unknown) => answer(v);
  }

  it("waits for the send at most CLOSE_WAIT_MS when the device holds what is on screen; the send goes on behind it", async () => {
    const { result } = await open();
    const answer = hang(h.syncNote);
    act(() => result.current.setDoc(doc("typed")));
    let out: unknown;
    void result.current.flushForClose().then((o) => (out = o));
    await settle(CLOSE_WAIT_MS - 1);
    expect(out).toBeUndefined();
    await settle(1);
    expect(out).toEqual({ kind: "sending", noteId: NOTE_ID, left: "on-device" });
    expect(h.kept.get(`${OWNER}:${NOTE_ID}`)).toMatchObject({ doc: doc("typed"), dirty: true });
    // The send was not given up: it lands later, as any send does.
    answer({ kind: "saved", updatedAt: "T1", noteId: NOTE_ID });
    await settle();
    expect(result.current.status).toBe("saved");
  });

  it("is what the send says when it ends in time", async () => {
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    let out: unknown;
    await act(async () => { out = await result.current.flushForClose(); });
    expect(out).toEqual({ kind: "saved", updatedAt: "T1", noteId: NOTE_ID, left: "nothing" });
  });

  it("with nothing left to keep, the cap applies too", async () => {
    const { result } = await open();
    hang(h.syncNote);
    let out: unknown;
    void result.current.flushForClose().then((o) => (out = o));
    await settle(CLOSE_WAIT_MS);
    expect(out).toEqual({ kind: "sending", noteId: NOTE_ID, left: "nothing" });
  });

  it("a note held in memory only waits for its send, however long", async () => {
    h.keepNote.mockResolvedValue(false);
    let answer: (v: unknown) => void = () => {};
    h.sendNote.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    let out: unknown;
    void result.current.flushForClose().then((o) => (out = o));
    await settle(CLOSE_WAIT_MS * 10);
    expect(out).toBeUndefined();
    answer({ result: { kind: "waiting" }, next: stored({ doc: doc("typed") }) });
    await settle();
    expect(out).toMatchObject({ kind: "waiting", left: "memory-only" });
  });

  it("the device's keep finishes first: a keep that fails makes it memory-only, so it waits", async () => {
    const { result } = await open();
    let keep: (ok: boolean) => void = () => {};
    h.keepNote.mockImplementation(() => new Promise<boolean>((resolve) => (keep = resolve)));
    h.sendNote.mockImplementation(() => new Promise(() => {}));
    act(() => result.current.setDoc(doc("typed")));
    let out: unknown;
    void result.current.flushForClose().then((o) => (out = o));
    await settle(CLOSE_WAIT_MS * 2);
    expect(out).toBeUndefined();
    keep(false);
    await settle(CLOSE_WAIT_MS * 2);
    expect(out).toBeUndefined();
    expect(h.sendNote).toHaveBeenCalledTimes(1);
  });
});

describe("keeping as it stands, and halting", () => {
  it("keepAsIs keeps the untouched note on the device; flush({expectPhotos}) keeps a new untouched note first", async () => {
    const { result } = await open({ note: null });
    expect(h.keepNote).not.toHaveBeenCalled();
    await act(async () => { expect(await result.current.keepAsIs()).toBe(true); });
    expect(h.keepNote).toHaveBeenCalledTimes(1);
    expect(h.keepNote.mock.calls[0][0]).toMatchObject({ isNew: true, dirty: true, doc: { type: "doc" } });
    h.keepNote.mockClear();
    await act(async () => { await result.current.flush({ expectPhotos: true }); });
    expect(h.keepNote).toHaveBeenCalledTimes(1);
    expect(h.syncNote.mock.calls.at(-1)![2]).toMatchObject({ expectPhotos: true });
  });

  it("halt cancels the pending send and the retries, waits for a send in flight, and typing starts it again", async () => {
    h.syncNote.mockResolvedValue({ kind: "waiting", noteId: NOTE_ID });
    const { result } = await open();
    act(() => result.current.setDoc(doc("typed")));
    let release!: (v: unknown) => void;
    await act(async () => { await result.current.halt(); });
    await settle(SYNC_DELAY_MS * 2);
    expect(h.syncNote).not.toHaveBeenCalled();
    // A send in flight is waited for.
    h.syncNote.mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
    act(() => result.current.setDoc(doc("typed 2")));
    await settle(SYNC_DELAY_MS);
    expect(h.syncNote).toHaveBeenCalledTimes(1);
    let halted = false;
    const p = act(async () => { await result.current.halt(); halted = true; });
    await settle();
    expect(halted).toBe(false);
    release({ kind: "waiting", noteId: NOTE_ID });
    await p;
    expect(halted).toBe(true);
    // No retry while halted, and a change sends as usual.
    await settle(RETRY_MS * 2);
    expect(h.syncNote).toHaveBeenCalledTimes(1);
    h.syncNote.mockResolvedValue({ kind: "saved", updatedAt: "T9", noteId: NOTE_ID });
    act(() => result.current.setDoc(doc("typed 3")));
    await settle(SYNC_DELAY_MS);
    expect(h.syncNote).toHaveBeenCalledTimes(2);
  });
});

describe("before the session is ready", () => {
  it("setDoc, setTemplate and setShareWithHost write nothing, and the kept draft's text is what shows once ready", async () => {
    put(stored({ doc: doc("unsent draft") }));
    let release!: () => void;
    // A send in flight holds the open (up to OPEN_WAIT_MS): the session is not ready yet.
    h.settledSends.mockReturnValue(new Promise<void>((resolve) => (release = resolve)));
    const view = renderHook((p: Parameters<typeof useNoteSession>[0]) => useNoteSession(p), {
      initialProps: { owner: OWNER, itemId: "i1", note: server(), hasMedia: false },
    });
    await settle();
    expect(view.result.current.ready).toBe(false);
    h.keepNote.mockClear();
    act(() => {
      view.result.current.setDoc({ ...doc("server + type") });
      view.result.current.setTemplate("minutes");
      view.result.current.setShareWithHost(true);
    });
    await settle(SYNC_DELAY_MS + 100);
    expect(h.keepNote).not.toHaveBeenCalled();
    expect(h.syncNote).not.toHaveBeenCalled();
    expect((h.kept.get(`${OWNER}:${NOTE_ID}`) as StoredNote).doc).toEqual(doc("unsent draft"));
    release();
    await settle();
    expect(view.result.current).toMatchObject({ ready: true, doc: doc("unsent draft"), template: null, shareWithHost: false });
  });
});
