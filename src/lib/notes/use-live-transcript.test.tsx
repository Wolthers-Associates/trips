// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeLive } from "./live-store";
import type { LiveStreamOptions } from "./live-stream";

const streams: LiveStreamOptions[] = [];
vi.mock("./live-stream", () => ({
  startLiveStream: (o: LiveStreamOptions) => {
    streams.push(o);
    return { stop: () => undefined };
  },
}));
import { useLiveTranscript } from "./use-live-transcript";

const A = "owner-a";
const MIC = {} as MediaStream;
const line = { id: "k1", run: "old", at: 1, lang: "en", speaker: null, text: "Before.", translation: null, into: "en" };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  streams.length = 0;
});

describe("useLiveTranscript", () => {
  it("opens with what the device kept for the note, and turns to another note's own", async () => {
    await writeLive(A, "n1", { lines: [line], points: [{ id: "p1", at: 1, section: "Quality", text: "Clean." }] });
    const { result, rerender } = renderHook(({ noteId }) => useLiveTranscript({ owner: A, itemId: "i1", noteId, sections: [] }), {
      initialProps: { noteId: "n1" },
    });
    await waitFor(() => expect(result.current.hasLines).toBe(true));
    expect(result.current.points).toHaveLength(1);
    rerender({ noteId: "n2" });
    expect(result.current).toMatchObject({ hasLines: false, points: [] });
    expect(result.current.lines.get()).toEqual([]);
  });

  it("draws the page for the first word, and not again for the ones after it", async () => {
    let drawn = 0;
    const { result } = renderHook(() => {
      drawn++;
      return useLiveTranscript({ owner: null, itemId: "i1", noteId: "n1", sections: ["Quality"] });
    });
    act(() => void result.current.onStream(MIC));
    act(() => streams[0].onStatus("listening"));
    act(() => streams[0].onTokens("r1", 1, [{ text: "One", is_final: true, language: "en" }]));
    expect(result.current).toMatchObject({ hasLines: true, status: "listening" });
    const before = drawn;
    act(() => streams[0].onTokens("r1", 1, [{ text: " two", is_final: true, language: "en" }]));
    expect(result.current.lines.get()[0].text).toBe("One two");
    expect(drawn).toBe(before);
  });
});
