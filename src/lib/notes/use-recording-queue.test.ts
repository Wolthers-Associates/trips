import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { WaitingPart } from "./recording-queue";

const q = vi.hoisted(() => {
  const state = { parts: [] as WaitingPart[], listeners: new Set<() => void>() };
  const changed = () => state.listeners.forEach((l) => l());
  return {
    state,
    changed,
    waitingParts: vi.fn(async (owner: string, f?: { itemId?: string; noteId?: string }) =>
      state.parts.filter((p) => p.owner === owner && (!f?.itemId || p.itemId === f.itemId) && (!f?.noteId || p.noteId === f.noteId)),
    ),
    subscribeQueue: vi.fn((fn: () => void) => {
      state.listeners.add(fn);
      return () => state.listeners.delete(fn);
    }),
    flushQueue: vi.fn(async () => ({ uploaded: 0, waiting: 0 })),
  };
});
vi.mock("./recording-queue", () => ({ waitingParts: q.waitingParts, subscribeQueue: q.subscribeQueue, flushQueue: q.flushQueue }));

import { useQueueFlusher, useWaitingParts } from "./use-recording-queue";

const part = (id: string, extra: Partial<WaitingPart> = {}): WaitingPart => ({
  id,
  takeId: "t1",
  part: 1,
  mimeType: "audio/mp4",
  durationMs: 1000,
  recordedAt: "2027-07-09T10:00:00Z",
  sizeBytes: 3,
  owner: "u1",
  itemId: "i1",
  noteId: "n1",
  blob: new Blob(["abc"]),
  refused: null,
  ...extra,
});

let visibility: DocumentVisibilityState;
beforeEach(() => {
  q.state.parts = [];
  q.state.listeners.clear();
  q.waitingParts.mockClear();
  q.flushQueue.mockClear();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useWaitingParts", () => {
  it("gives the owner's parts for the filter, and follows the queue", async () => {
    q.state.parts = [part("a"), part("b", { itemId: "i2" }), part("c", { owner: "u2" })];
    const { result } = renderHook(() => useWaitingParts("u1", { itemId: "i1" }));
    await waitFor(() => expect(result.current.map((p) => p.id)).toEqual(["a"]));
    expect(q.waitingParts).toHaveBeenCalledWith("u1", { itemId: "i1", noteId: undefined });
    q.state.parts.push(part("d"));
    act(() => q.changed());
    await waitFor(() => expect(result.current.map((p) => p.id)).toEqual(["a", "d"]));
  });

  it("filters by note", async () => {
    q.state.parts = [part("a"), part("b", { noteId: "n2" })];
    const { result } = renderHook(() => useWaitingParts("u1", { noteId: "n2" }));
    await waitFor(() => expect(result.current.map((p) => p.id)).toEqual(["b"]));
  });

  it("gives nothing, and reads nothing, without an owner", () => {
    q.state.parts = [part("a")];
    const { result } = renderHook(() => useWaitingParts(null, {}));
    expect(result.current).toEqual([]);
    expect(q.waitingParts).not.toHaveBeenCalled();
  });

  it("never shows one person's parts to the next one, not even for a moment", async () => {
    q.state.parts = [part("ann's"), part("bob's", { owner: "u2" })];
    const { result, rerender } = renderHook(({ owner }) => useWaitingParts(owner, {}), { initialProps: { owner: "u1" } });
    await waitFor(() => expect(result.current.map((p) => p.id)).toEqual(["ann's"]));
    rerender({ owner: "u2" });
    expect(result.current).toEqual([]);
    await waitFor(() => expect(result.current.map((p) => p.id)).toEqual(["bob's"]));
  });

  it("keeps the same list when nothing changed", async () => {
    q.state.parts = [part("a")];
    const { result } = renderHook(() => useWaitingParts("u1", {}));
    await waitFor(() => expect(result.current).toHaveLength(1));
    const first = result.current;
    act(() => q.changed());
    await waitFor(() => expect(q.waitingParts).toHaveBeenCalledTimes(2));
    expect(result.current).toBe(first);
  });
});

describe("useQueueFlusher", () => {
  it("flushes on mount, and when the browser comes back online", async () => {
    renderHook(() => useQueueFlusher("u1"));
    expect(q.flushQueue).toHaveBeenCalledWith("u1");
    expect(q.flushQueue).toHaveBeenCalledTimes(1);
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(q.flushQueue).toHaveBeenCalledTimes(2);
  });

  it("flush() asks for an upload", () => {
    const { result } = renderHook(() => useQueueFlusher("u1"));
    act(() => result.current.flush());
    expect(q.flushQueue).toHaveBeenCalledTimes(2);
  });

  it("flushes every 30 seconds while parts wait and the page is in view", async () => {
    vi.useFakeTimers();
    q.state.parts = [part("a")];
    renderHook(() => useQueueFlusher("u1"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(q.flushQueue).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(q.flushQueue).toHaveBeenCalledTimes(2);
    // Out of view: nothing.
    visibility = "hidden";
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(q.flushQueue).toHaveBeenCalledTimes(2);
    visibility = "visible";
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(q.flushQueue).toHaveBeenCalledTimes(3);
    // Nothing left waiting (refused parts never upload): it stops.
    q.state.parts = [part("a", { refused: "That note is no longer there. Reload the page." })];
    await act(async () => {
      q.changed();
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(q.flushQueue).toHaveBeenCalledTimes(3);
  });

  it("doesn't look again every 30 seconds when nothing waits", async () => {
    vi.useFakeTimers();
    renderHook(() => useQueueFlusher("u1"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(q.flushQueue).toHaveBeenCalledTimes(1);
  });

  it("does nothing without an owner", () => {
    const { result } = renderHook(() => useQueueFlusher(null));
    act(() => {
      result.current.flush();
      window.dispatchEvent(new Event("online"));
    });
    expect(q.flushQueue).not.toHaveBeenCalled();
  });

  it("stops listening once unmounted", () => {
    const { unmount } = renderHook(() => useQueueFlusher("u1"));
    unmount();
    window.dispatchEvent(new Event("online"));
    expect(q.flushQueue).toHaveBeenCalledTimes(1);
  });
});
