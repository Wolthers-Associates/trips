// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readLive } from "./live-store";
import type { LiveSlice } from "./recorder";
import { LIVE_URL, MAX_WAITING_SLICES, useLiveTranscript } from "./use-live-transcript";

const OWNER = "aaaaaaaaaaaaaaaa";
const slice = (startedAt: number, body = "audio"): LiveSlice => ({ blob: new Blob([body], { type: "audio/mp4" }), mimeType: "audio/mp4", startedAt, durationMs: 15_000 });
const reply = (text: string, points: { section: string; text: string }[] = []) => ({
  ok: true,
  status: 200,
  json: async () => ({ lines: [{ lang: "pt", text, english: `EN ${text}` }], points }),
});

let fetchMock: ReturnType<typeof vi.fn>;
const props = (o: Partial<Parameters<typeof useLiveTranscript>[0]> = {}) => ({
  owner: OWNER,
  itemId: "i1",
  noteId: "n1",
  recording: true,
  sections: ["Crop and volumes", "Quality"],
  ...o,
});
const sentForm = (call: number) => fetchMock.mock.calls[call][1].body as FormData;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("useLiveTranscript", () => {
  it("sends a slice with the visit, the sections, the lines before and what was suggested, and shows what comes back", async () => {
    fetchMock.mockResolvedValueOnce(reply("A safra atrasou.", [{ section: "Crop and volumes", text: "Harvest is late." }]));
    fetchMock.mockResolvedValueOnce(reply("Choveu pouco."));
    const { result } = renderHook(() => useLiveTranscript(props()));
    expect(result.current.status).toBe("listening");
    act(() => result.current.onSlice(slice(1_000)));
    await waitFor(() => expect(result.current.lines).toHaveLength(1));
    expect(fetchMock.mock.calls[0][0]).toBe(LIVE_URL);
    const f = sentForm(0);
    expect(f.get("itemId")).toBe("i1");
    expect((f.get("audio") as File).name).toBe("slice.m4a");
    expect(JSON.parse(f.get("sections") as string)).toEqual(["Crop and volumes", "Quality"]);
    expect(JSON.parse(f.get("before") as string)).toEqual([]);
    expect(result.current.lines[0]).toMatchObject({ at: 1_000, lang: "pt", text: "A safra atrasou.", english: "EN A safra atrasou." });
    expect(result.current.points[0]).toMatchObject({ at: 1_000, section: "Crop and volumes", text: "Harvest is late." });

    act(() => result.current.onSlice(slice(16_000)));
    await waitFor(() => expect(result.current.lines).toHaveLength(2));
    expect(JSON.parse(sentForm(1).get("before") as string)).toEqual(["A safra atrasou."]);
    expect(JSON.parse(sentForm(1).get("suggested") as string)).toEqual(["Harvest is late."]);
  });

  it("sends one at a time, in order", async () => {
    let answer!: (v: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise((r) => (answer = r))).mockResolvedValue(reply("dois"));
    const { result } = renderHook(() => useLiveTranscript(props()));
    act(() => {
      result.current.onSlice(slice(1, "one"));
      result.current.onSlice(slice(2, "two"));
    });
    await waitFor(() => expect(result.current.status).toBe("typing"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => answer(reply("um")));
    await waitFor(() => expect(result.current.lines.map((l) => l.text)).toEqual(["um", "dois"]));
  });

  it("without signal says so, keeps the slice, and sends it first with the next one", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useLiveTranscript(props()));
    act(() => result.current.onSlice(slice(1)));
    await waitFor(() => expect(result.current.status).toBe("offline"));
    fetchMock.mockResolvedValueOnce(reply("um")).mockResolvedValueOnce(reply("dois"));
    act(() => result.current.onSlice(slice(2)));
    await waitFor(() => expect(result.current.lines.map((l) => l.text)).toEqual(["um", "dois"]));
    expect(result.current.status).toBe("listening");
  });

  it("keeps at most eight slices waiting, dropping the oldest", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const { result } = renderHook(() => useLiveTranscript(props()));
    for (let i = 1; i <= MAX_WAITING_SLICES + 3; i++) {
      act(() => result.current.onSlice(slice(i)));
      await waitFor(() => expect(result.current.status).toBe("offline"));
    }
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => reply("x"));
    await act(async () => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(result.current.lines).toHaveLength(MAX_WAITING_SLICES));
    expect(result.current.lines[0].at).toBe(4);
  });

  it("drops a slice the server refuses, and one it couldn't type up twice", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 413, json: async () => ({}) });
    const { result } = renderHook(() => useLiveTranscript(props()));
    act(() => result.current.onSlice(slice(1)));
    await waitFor(() => expect(result.current.status).toBe("failed"));
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: async () => ({}) });
    act(() => result.current.onSlice(slice(2)));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    act(() => result.current.onSlice(slice(3)));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    // Slice 2 went twice and was dropped; slice 3 went straight after, once, and waits.
    expect(fetchMock.mock.calls.map((c) => (c[1].body as FormData).get("audio") as File).map((f) => f.size)).toHaveLength(4);
    expect(result.current.status).toBe("failed");
  });

  it("doesn't suggest the same point twice", async () => {
    fetchMock.mockResolvedValueOnce(reply("a", [{ section: "Quality", text: "Clean cups." }]));
    fetchMock.mockResolvedValueOnce(reply("b", [{ section: "Quality", text: "clean cups" }, { section: "Quality", text: "Big beans." }]));
    const { result } = renderHook(() => useLiveTranscript(props()));
    act(() => result.current.onSlice(slice(1)));
    await waitFor(() => expect(result.current.points).toHaveLength(1));
    act(() => result.current.remove([result.current.points[0].id]));
    act(() => result.current.onSlice(slice(2)));
    await waitFor(() => expect(result.current.lines).toHaveLength(2));
    expect(result.current.points.map((p) => p.text)).toEqual(["Big beans."]);
  });

  it("keeps the panel on the device: it comes back when the note opens again, without what was added", async () => {
    fetchMock.mockResolvedValueOnce(reply("um", [{ section: "Quality", text: "One." }, { section: "Quality", text: "Two." }]));
    const first = renderHook(() => useLiveTranscript(props()));
    act(() => first.result.current.onSlice(slice(1)));
    await waitFor(() => expect(first.result.current.points).toHaveLength(2));
    act(() => first.result.current.remove([first.result.current.points[0].id]));
    await waitFor(async () => expect((await readLive(OWNER, "n1"))?.points).toHaveLength(1));
    first.unmount();

    const again = renderHook(() => useLiveTranscript(props({ recording: false })));
    await waitFor(() => expect(again.result.current.lines).toHaveLength(1));
    expect(again.result.current.points.map((p) => p.text)).toEqual(["Two."]);
    expect(again.result.current.status).toBe("idle");
  });

  it("works in memory with nobody to keep for", async () => {
    fetchMock.mockResolvedValueOnce(reply("um"));
    const { result } = renderHook(() => useLiveTranscript(props({ owner: null })));
    act(() => result.current.onSlice(slice(1)));
    await waitFor(() => expect(result.current.lines).toHaveLength(1));
  });
});
