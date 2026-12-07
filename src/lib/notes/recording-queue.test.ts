import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ action: vi.fn(), upload: vi.fn() }));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: h.action }));
vi.mock("@/lib/notes/upload", () => ({ uploadNoteAudio: h.upload }));

import { dropNoteParts, dropPart, flushQueue, flushSettled, keepPart, NOTE_GONE, PERMANENT_REFUSALS, recordingsOnDevice, subscribeQueue, waitingParts, type WaitingPart } from "./recording-queue";

const NOT_FOUND = "That note is no longer there. Reload the page.";
const NOT_THIS_PERSON = "This recording was made by someone else on this phone. It uploads when they sign in.";
let n = 0;
const part = (o: Partial<Omit<WaitingPart, "refused">> = {}): Omit<WaitingPart, "refused"> => ({
  id: `p${++n}`, takeId: "t1", part: 1, mimeType: "audio/mp4", durationMs: 1000, recordedAt: new Date(1_000_000 + n * 1000).toISOString(),
  sizeBytes: 3, owner: "u1", itemId: "i1", noteId: "n1", blob: new Blob(["abc"]), ...o,
});

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  h.action.mockReset();
  h.upload.mockReset();
  fetchMock = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", fetchMock);
  n = 0;
});

describe("recording queue", () => {
  it("keepPart then waitingParts returns it, oldest first", async () => {
    await keepPart(part({ id: "late", recordedAt: "2026-12-06T10:00:00.000Z" }));
    await keepPart(part({ id: "early", recordedAt: "2026-12-06T09:00:00.000Z" }));
    const got = await waitingParts("u1");
    expect(got.map((p) => p.id)).toEqual(["early", "late"]);
    expect(got[0].refused).toBeNull();
  });

  it("recordingsOnDevice counts every waiting recording on this browser, whoever's, by take", async () => {
    expect(await recordingsOnDevice()).toBe(0);
    await keepPart(part({ id: "a1", takeId: "ta", part: 1 }));
    await keepPart(part({ id: "a2", takeId: "ta", part: 2 }));
    await keepPart(part({ id: "b1", takeId: "tb", owner: "u2" }));
    expect(await recordingsOnDevice()).toBe(2);
  });

  it("recordingsOnDevice is 0 where IndexedDB can't be reached", async () => {
    globalThis.indexedDB = undefined as unknown as IDBFactory;
    expect(await recordingsOnDevice()).toBe(0);
  });

  it("waitingParts and flushQueue only touch the owner's parts", async () => {
    await keepPart(part({ id: "mine" }));
    await keepPart(part({ id: "theirs", owner: "u2" }));
    h.action.mockResolvedValue({ ok: true, value: { path: "p", token: "t" } });
    h.upload.mockResolvedValue(undefined);
    expect((await waitingParts("u1")).map((p) => p.id)).toEqual(["mine"]);
    expect(await flushQueue("u1")).toEqual({ uploaded: 1, waiting: 0 });
    expect((await waitingParts("u2")).map((p) => p.id)).toEqual(["theirs"]);
  });

  it("waitingParts filters by itemId and noteId", async () => {
    await keepPart(part({ id: "a", itemId: "i1", noteId: "n1" }));
    await keepPart(part({ id: "b", itemId: "i2", noteId: "n2" }));
    expect((await waitingParts("u1", { itemId: "i2" })).map((p) => p.id)).toEqual(["b"]);
    expect((await waitingParts("u1", { noteId: "n1" })).map((p) => p.id)).toEqual(["a"]);
  });

  it("flushQueue uploads, drops the part and asks for its transcript", async () => {
    const blob = new Blob(["abc"]);
    await keepPart(part({ id: "a", mimeType: "audio/webm;codecs=opus", blob }));
    h.action.mockResolvedValue({ ok: true, value: { path: "n1/a.webm", token: "tok" } });
    h.upload.mockResolvedValue(undefined);
    expect(await flushQueue("u1")).toEqual({ uploaded: 1, waiting: 0 });
    // With whose part it is, so the server can check that person is the one signed in.
    expect(h.action).toHaveBeenCalledWith("i1", "n1", expect.objectContaining({ id: "a", mimeType: "audio/webm;codecs=opus" }), "u1");
    expect(h.upload).toHaveBeenCalledWith("n1/a.webm", "tok", expect.anything(), "audio/webm");
    expect(fetchMock).toHaveBeenCalledWith("/api/visit-notes/recordings/a/transcribe", { method: "POST" });
    expect(await waitingParts("u1")).toEqual([]);
  });

  it("flushQueue keeps parts when the upload throws, and stops", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b" }));
    h.action.mockResolvedValue({ ok: true, value: { path: "p", token: "t" } });
    h.upload.mockRejectedValue(new Error("offline"));
    expect(await flushQueue("u1")).toEqual({ uploaded: 0, waiting: 2 });
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await waitingParts("u1")).toHaveLength(2);
  });

  it("flushQueue keeps parts waiting on a passing refusal, asking for each (the server answered: there is signal)", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b" }));
    h.action.mockResolvedValue({ ok: false, error: "Sign in to write notes." });
    expect(await flushQueue("u1")).toEqual({ uploaded: 0, waiting: 2 });
    expect(h.action).toHaveBeenCalledTimes(2);
    expect((await waitingParts("u1")).every((p) => p.refused === null)).toBe(true);
  });

  it("flushQueue goes on past a part the server turns away for now, and keeps that one waiting", async () => {
    await keepPart(part({ id: "a", itemId: "gone" }));
    await keepPart(part({ id: "b" }));
    h.action.mockImplementation(async (itemId: string) =>
      itemId === "gone" ? { ok: false, error: "That item is no longer in the plan. Reload the page." } : { ok: true, value: { path: "p-b", token: "t" } },
    );
    h.upload.mockResolvedValue(undefined);
    expect(await flushQueue("u1")).toEqual({ uploaded: 1, waiting: 1 });
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(h.upload).toHaveBeenCalledWith("p-b", "t", expect.anything(), "audio/mp4");
    expect(await waitingParts("u1")).toMatchObject([{ id: "a", refused: null }]);
  });

  it("flushQueue keeps a part recorded by someone else on this phone waiting, and goes on", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b" }));
    h.action.mockResolvedValueOnce({ ok: false, error: NOT_THIS_PERSON }).mockResolvedValueOnce({ ok: true, value: { path: "p", token: "t" } });
    h.upload.mockResolvedValue(undefined);
    expect(await flushQueue("u1")).toEqual({ uploaded: 1, waiting: 1 });
    expect(await waitingParts("u1")).toMatchObject([{ id: "a", refused: null }]);
  });

  it("flushQueue stops at a call that throws (no signal), keeping the rest", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b" }));
    h.action.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await flushQueue("u1")).toEqual({ uploaded: 0, waiting: 2 });
    expect(h.action).toHaveBeenCalledTimes(1);
  });

  it("flushQueue marks a refused part and skips it next time", async () => {
    await keepPart(part({ id: "a" }));
    h.action.mockResolvedValue({ ok: false, error: NOT_FOUND });
    expect(await flushQueue("u1")).toEqual({ uploaded: 0, waiting: 0 });
    expect((await waitingParts("u1"))[0].refused).toBe(NOT_FOUND);
    h.action.mockClear();
    await flushQueue("u1");
    expect(h.action).not.toHaveBeenCalled();
  });

  it("flushQueue refuses a part with no usable audio type, without asking the server", async () => {
    await keepPart(part({ id: "a", mimeType: "video/mp4" }));
    expect(await flushQueue("u1")).toEqual({ uploaded: 0, waiting: 0 });
    expect(h.action).not.toHaveBeenCalled();
    expect((await waitingParts("u1"))[0].refused).toBe("That recording can't be saved. Try again.");
  });

  it("flushQueue runs one flush at a time", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b" }));
    h.action.mockResolvedValue({ ok: true, value: { path: "p", token: "t" } });
    h.upload.mockResolvedValue(undefined);
    const [x, y] = await Promise.all([flushQueue("u1"), flushQueue("u1")]);
    expect(x).toEqual(y);
    expect(h.action).toHaveBeenCalledTimes(2);
  });

  it("a part dropped while its upload link is asked for isn't uploaded, and flushSettled waits for that answer", async () => {
    await keepPart(part({ id: "a" }));
    let answer!: (v: unknown) => void;
    h.action.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    h.upload.mockResolvedValue(undefined);
    const flushing = flushQueue("u1");
    await vi.waitFor(() => expect(h.action).toHaveBeenCalled());
    // Dropped from the phone while the flush holds it.
    await dropPart("a");
    let settled = false;
    const done = flushSettled().then(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(settled).toBe(false);
    answer({ ok: true, value: { path: "p", token: "t" } });
    await done;
    expect(h.upload).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await flushing).toEqual({ uploaded: 0, waiting: 0 });
  });

  it("a part dropped while an earlier part of the same flush uploads is not sent", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b", noteId: "n2" }));
    h.action.mockImplementation(async (_i: string, _n: string, meta: { id: string }) => ({ ok: true, value: { path: `p-${meta.id}`, token: "t" } }));
    let uploaded!: () => void;
    h.upload.mockReturnValueOnce(new Promise<void>((resolve) => (uploaded = resolve)));
    const flushing = flushQueue("u1");
    await vi.waitFor(() => expect(h.upload).toHaveBeenCalledTimes(1));
    await dropPart("b");
    uploaded();
    expect(await flushing).toEqual({ uploaded: 1, waiting: 0 });
    expect(h.action).toHaveBeenCalledTimes(1);
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("flushSettled waits only for the part in flight, not for the rest of the flush", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b", noteId: "n2" }));
    h.action.mockImplementation(async (_i: string, _n: string, meta: { id: string }) => ({ ok: true, value: { path: `p-${meta.id}`, token: "t" } }));
    const ends: (() => void)[] = [];
    h.upload.mockImplementation(() => new Promise<void>((resolve) => ends.push(resolve)));
    const flushing = flushQueue("u1");
    await vi.waitFor(() => expect(ends).toHaveLength(1));
    let settled = false;
    const done = flushSettled().then(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(settled).toBe(false);
    ends[0]();
    await done;
    // The next part is going up: the waiter didn't wait for it.
    await vi.waitFor(() => expect(ends).toHaveLength(2));
    ends[1]();
    expect(await flushing).toEqual({ uploaded: 2, waiting: 0 });
  });

  it("a part dropped while the server refuses it for good isn't brought back", async () => {
    await keepPart(part({ id: "a" }));
    let answer!: (v: unknown) => void;
    h.action.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const flushing = flushQueue("u1");
    await vi.waitFor(() => expect(h.action).toHaveBeenCalled());
    await dropPart("a");
    answer({ ok: false, error: NOT_FOUND });
    await flushing;
    expect(await waitingParts("u1")).toEqual([]);
  });

  it("flushSettled resolves at once when no flush runs, and after a flush that failed", async () => {
    await expect(flushSettled()).resolves.toBeUndefined();
    await keepPart(part({ id: "a" }));
    h.action.mockRejectedValue(new Error("offline"));
    const flushing = flushQueue("u1");
    await expect(flushSettled()).resolves.toBeUndefined();
    await flushing;
  });

  it("dropNoteParts drops only that note's parts", async () => {
    await keepPart(part({ id: "a", noteId: "n1" }));
    await keepPart(part({ id: "b", noteId: "n2" }));
    await keepPart(part({ id: "c", noteId: "n1", owner: "u2" }));
    await dropNoteParts("u1", "n1");
    expect((await waitingParts("u1")).map((p) => p.id)).toEqual(["b"]);
    expect((await waitingParts("u2")).map((p) => p.id)).toEqual(["c"]);
  });

  it("subscribeQueue hears keep and drop", async () => {
    const heard = vi.fn();
    const off = subscribeQueue(heard);
    await keepPart(part({ id: "a" }));
    expect(heard).toHaveBeenCalledTimes(1);
    await dropPart("a");
    expect(heard).toHaveBeenCalledTimes(2);
    off();
    await keepPart(part({ id: "b" }));
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("keepPart throws NO_STORAGE and reads return [] without IndexedDB", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(keepPart(part())).rejects.toThrow("NO_STORAGE");
    expect(await waitingParts("u1")).toEqual([]);
    vi.unstubAllGlobals();
  });

  it("NOTE_GONE is the server's note-not-found message, a permanent refusal", () => {
    expect(PERMANENT_REFUSALS).toContain(NOTE_GONE);
    expect(NOTE_GONE).toBe(NOT_FOUND);
  });

  it("its permanent refusals are the server's messages", () => {
    const src = readFileSync("src/app/trips/[key]/action-helpers.ts", "utf8");
    expect(PERMANENT_REFUSALS).toHaveLength(4);
    for (const m of PERMANENT_REFUSALS) expect(src).toContain(JSON.stringify(m));
  });

  it("a part recorded by someone else on this phone is never refused for good: it uploads when they sign in", () => {
    const src = readFileSync("src/app/trips/[key]/action-helpers.ts", "utf8");
    expect(src).toContain(`NOT_THIS_PERSON: ${JSON.stringify(NOT_THIS_PERSON)}`);
    expect(PERMANENT_REFUSALS).not.toContain(NOT_THIS_PERSON);
  });
});

describe("recording queue: asking the browser to keep it", () => {
  let persist: ReturnType<typeof vi.fn>;
  // A fresh module is a fresh page load.
  const load = async () => {
    vi.resetModules();
    return import("./recording-queue");
  };
  const setStorage = (value: unknown) => Object.defineProperty(navigator, "storage", { value, configurable: true });
  beforeEach(() => {
    persist = vi.fn().mockResolvedValue(true);
    setStorage({ persist });
  });
  afterEach(() => setStorage(undefined));

  it("asks once per page load, when a part is first kept", async () => {
    const queue = await load();
    expect(persist).not.toHaveBeenCalled();
    await queue.keepPart(part({ id: "a" }));
    await queue.keepPart(part({ id: "b" }));
    expect(persist).toHaveBeenCalledTimes(1);
    expect(await queue.waitingParts("u1")).toHaveLength(2);
  });

  it("keeps the part whatever the browser answers, or when it can't be asked", async () => {
    persist.mockRejectedValue(new Error("no"));
    let queue = await load();
    await expect(queue.keepPart(part({ id: "a" }))).resolves.toBeUndefined();
    setStorage({ persist: () => { throw new Error("no"); } });
    queue = await load();
    await expect(queue.keepPart(part({ id: "b" }))).resolves.toBeUndefined();
    setStorage({});
    queue = await load();
    await expect(queue.keepPart(part({ id: "c" }))).resolves.toBeUndefined();
    setStorage(undefined);
    queue = await load();
    await expect(queue.keepPart(part({ id: "d" }))).resolves.toBeUndefined();
    expect((await queue.waitingParts("u1")).map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
  });
});
