// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { dropLive, MAX_KEPT_LINES, readLive, writeLive, type LiveState } from "./live-store";

const A = "aaaaaaaaaaaaaaaa";
const B = "bbbbbbbbbbbbbbbb";
const state = (n = 1): LiveState => ({
  lines: Array.from({ length: n }, (_, i) => ({ id: `l${i}`, at: 1_000 + i, lang: "pt", text: `linha ${i}`, english: `line ${i}` })),
  points: [{ id: "p1", at: 1_000, section: "Quality", text: "Clean cups." }],
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe("live store", () => {
  it("keeps a note's live transcript and reads it back", async () => {
    expect(await writeLive(A, "n1", state(2))).toBe(true);
    expect(await readLive(A, "n1")).toEqual(state(2));
  });

  it("never gives one person another's, or another note's", async () => {
    await writeLive(A, "n1", state());
    expect(await readLive(B, "n1")).toBeNull();
    expect(await readLive(A, "n2")).toBeNull();
  });

  it("keeps the newest lines within the cap", async () => {
    await writeLive(A, "n1", state(MAX_KEPT_LINES + 5));
    const back = await readLive(A, "n1");
    expect(back?.lines).toHaveLength(MAX_KEPT_LINES);
    expect(back?.lines[0].id).toBe("l5");
  });

  it("drops it with the note", async () => {
    await writeLive(A, "n1", state());
    await dropLive(A, "n1");
    expect(await readLive(A, "n1")).toBeNull();
  });

  it("works without IndexedDB: nothing kept, nothing read, nothing thrown", async () => {
    // @ts-expect-error private mode
    globalThis.indexedDB = undefined;
    expect(await writeLive(A, "n1", state())).toBe(false);
    expect(await readLive(A, "n1")).toBeNull();
    await expect(dropLive(A, "n1")).resolves.toBeUndefined();
  });

  it("reads back only lines and points of the right shape", async () => {
    await writeLive(A, "n1", {
      lines: [{ id: "l1", at: 1, lang: "pt", text: "ok", english: null }, { id: "", at: 1, lang: "pt", text: "x", english: null } as never],
      points: [{ id: "p1", at: 1, section: "", text: "x" } as never],
    });
    expect(await readLive(A, "n1")).toEqual({ lines: [{ id: "l1", at: 1, lang: "pt", text: "ok", english: null }], points: [] });
  });
});
