import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ action: vi.fn(), upload: vi.fn() }));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: h.action }));
vi.mock("@/lib/notes/upload", () => ({ uploadNoteAudio: h.upload }));

import { dropNoteParts, dropPart, flushQueue, flushSettled, keepPart, NOTE_GONE, PERMANENT_REFUSALS, subscribeQueue, waitingParts, type WaitingPart } from "./recording-queue";

const NOT_FOUND = "That note is no longer there. Reload the page.";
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
    expect(h.action).toHaveBeenCalledWith("i1", "n1", expect.objectContaining({ id: "a", mimeType: "audio/webm;codecs=opus" }));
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

  it("flushQueue keeps a part waiting on a passing error and stops", async () => {
    await keepPart(part({ id: "a" }));
    await keepPart(part({ id: "b" }));
    h.action.mockResolvedValue({ ok: false, error: "Sign in to write notes." });
    expect(await flushQueue("u1")).toEqual({ uploaded: 0, waiting: 2 });
    expect(h.action).toHaveBeenCalledTimes(1);
    expect((await waitingParts("u1")).every((p) => p.refused === null)).toBe(true);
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

  it("flushSettled waits for the flush under way, which still sends a part it already holds", async () => {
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
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(await flushing).toEqual({ uploaded: 1, waiting: 0 });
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
});
