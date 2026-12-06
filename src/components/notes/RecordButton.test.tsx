import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { UUID_RE } from "@/lib/notes/ids";
import type { RecordedPart, StopReason } from "@/lib/notes/recorder";

const h = vi.hoisted(() => ({ startTake: vi.fn(), keepPart: vi.fn(), flushQueue: vi.fn() }));
vi.mock("@/lib/notes/recorder", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/notes/recorder")>()), startTake: h.startTake }));
vi.mock("@/lib/notes/recording-queue", () => ({ keepPart: h.keepPart, flushQueue: h.flushQueue }));

import { RecorderError } from "@/lib/notes/recorder";
import RecordButton from "./RecordButton";

const OWNER = "a1b2c3d4e5f60718";
const NOTE = "6f1d2c3b-4a59-4e8f-9a7b-1c2d3e4f5a6b";
const HIDDEN = "Recording stopped when you left this screen. Tap Record to go on.";
const DENIED = "Trips can't use the microphone. Allow it for this site in your browser's settings, then try again.";
const UNSUPPORTED = "This browser can't record. Try Safari or Chrome.";
const FULL = "This note has 5 hours of recordings. Start a new note to record more.";
const NO_STORAGE = "This phone can't keep recordings. Free some space, or try another browser.";

const KEEP_ON = "Keep the screen on: recording stops if the phone locks.";
const FAILED = "Something went wrong. Try again, or reload the page.";

type TakeOpts = { onPart: (p: RecordedPart) => void; onStopped: (r: StopReason) => void; onPartLost?: (n: number) => void };
/** The take startTake gave, and the callbacks it was given. */
let take: TakeOpts & { stop: ReturnType<typeof vi.fn> };

function fakeTake(screenAwake = true) {
  h.startTake.mockImplementation(async (opts: TakeOpts) => {
    const stop = vi.fn(async () => opts.onStopped("stopped"));
    take = { ...opts, stop };
    return { takeId: "t1", startedAt: Date.now(), screenAwake, stop };
  });
}

const part = (n: number): RecordedPart => ({
  takeId: "t1",
  part: n,
  blob: new Blob(["audio-bytes"], { type: "audio/mp4" }),
  mimeType: "audio/mp4",
  durationMs: 300_000,
  recordedAt: `2027-07-09T10:0${n}:00.000Z`,
});

type Props = Parameters<typeof RecordButton>[0];
function show(props: Partial<Props> = {}) {
  const onRecordingChange = vi.fn();
  const stopRef = createRef<{ stop(): Promise<{ allKept: boolean }> }>();
  const view = render(
    <RecordButton owner={OWNER} itemId="i1" noteId={NOTE} partsSoFar={0} surface="calendar" onRecordingChange={onRecordingChange} stopRef={stopRef} {...props} />,
  );
  return { ...view, onRecordingChange, stopRef };
}

async function record() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Record" }));
  });
}

beforeEach(() => {
  for (const fn of Object.values(h)) fn.mockReset();
  h.keepPart.mockResolvedValue(undefined);
  h.flushQueue.mockResolvedValue({ uploaded: 0, waiting: 0 });
  fakeTake();
});

afterEach(() => vi.useRealTimers());

describe("RecordButton", () => {
  it("Record starts a take and shows the time and Stop", async () => {
    vi.useFakeTimers();
    const { onRecordingChange } = show();
    await record();
    expect(h.startTake).toHaveBeenCalledTimes(1);
    expect(screen.getByText("0:00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record" })).toBeNull();
    expect(onRecordingChange).toHaveBeenLastCalledWith(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(screen.getByText("0:05")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    });
    expect(take.stop).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Record" })).toBeInTheDocument();
    expect(onRecordingChange).toHaveBeenLastCalledWith(false);
  });

  it("shows hours as h:mm:ss after an hour", async () => {
    vi.useFakeTimers();
    show();
    await record();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_725_000);
    });
    expect(screen.getByText("1:02:05")).toBeInTheDocument();
  });

  it("each part is kept with the owner, item and note, then flushed", async () => {
    show();
    await record();
    const p = part(1);
    await act(async () => take.onPart(p));
    expect(h.keepPart).toHaveBeenCalledWith({
      id: expect.stringMatching(UUID_RE),
      takeId: "t1",
      part: 1,
      mimeType: "audio/mp4",
      durationMs: 300_000,
      recordedAt: "2027-07-09T10:01:00.000Z",
      sizeBytes: p.blob.size,
      owner: OWNER,
      itemId: "i1",
      noteId: NOTE,
      blob: p.blob,
    });
    expect(h.flushQueue).toHaveBeenCalledWith(OWNER);
    expect(h.keepPart.mock.invocationCallOrder[0]).toBeLessThan(h.flushQueue.mock.invocationCallOrder[0]);
    // Each part has its own id.
    await act(async () => take.onPart(part(2)));
    expect(h.keepPart.mock.calls[1][0].id).not.toBe(h.keepPart.mock.calls[0][0].id);
  });

  it("stop through the ref waits until the last part is kept on the phone", async () => {
    let kept!: () => void;
    h.keepPart.mockReturnValueOnce(new Promise<void>((resolve) => (kept = resolve)));
    h.startTake.mockImplementation(async (opts: { onPart: (p: RecordedPart) => void; onStopped: (r: StopReason) => void }) => {
      // Stopping delivers the last part, then says it stopped.
      const stop = vi.fn(async () => {
        opts.onPart(part(1));
        opts.onStopped("stopped");
      });
      take = { ...opts, stop };
      return { takeId: "t1", startedAt: Date.now(), stop };
    });
    const { stopRef } = show();
    await record();
    let done = false;
    let stopping!: Promise<{ allKept: boolean }>;
    act(() => {
      stopping = stopRef.current!.stop().then((r) => {
        done = true;
        return r;
      });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(h.keepPart).toHaveBeenCalledTimes(1);
    expect(done).toBe(false);
    await act(async () => {
      kept();
      await stopping;
    });
    expect(done).toBe(true);
    expect(await stopping).toEqual({ allKept: true });
  });

  it("stop through the ref says when the last part couldn't be kept, and shows why", async () => {
    h.keepPart.mockRejectedValueOnce(new Error("NO_STORAGE"));
    h.startTake.mockImplementation(async (opts: { onPart: (p: RecordedPart) => void; onStopped: (r: StopReason) => void }) => {
      const stop = vi.fn(async () => {
        opts.onPart(part(1));
        opts.onStopped("stopped");
      });
      take = { ...opts, stop };
      return { takeId: "t1", startedAt: Date.now(), stop };
    });
    const { stopRef } = show();
    await record();
    let result: { allKept: boolean } | undefined;
    await act(async () => {
      result = await stopRef.current!.stop();
    });
    expect(result).toEqual({ allKept: false });
    expect(screen.getByRole("alert")).toHaveTextContent(NO_STORAGE);
    // Said once: the next stop has nothing new to report.
    await act(async () => {
      result = await stopRef.current!.stop();
    });
    expect(result).toEqual({ allKept: true });
  });

  it("stop through the ref says when a part ended mid-take couldn't be kept", async () => {
    h.keepPart.mockRejectedValueOnce(new Error("NO_STORAGE"));
    const { stopRef } = show();
    await record();
    await act(async () => take.onPart(part(1)));
    let result: { allKept: boolean } | undefined;
    await act(async () => {
      result = await stopRef.current!.stop();
    });
    expect(result).toEqual({ allKept: false });
  });

  it("stop through the ref does nothing when not recording", async () => {
    const { stopRef } = show();
    let result: { allKept: boolean } | undefined;
    await act(async () => {
      result = await stopRef.current!.stop();
    });
    expect(result).toEqual({ allKept: true });
    expect(h.startTake).not.toHaveBeenCalled();
  });

  it("a hidden stop shows the left-the-screen message", async () => {
    const { onRecordingChange } = show();
    await record();
    await act(async () => take.onStopped("hidden"));
    expect(screen.getByRole("alert")).toHaveTextContent(HIDDEN);
    expect(screen.getByRole("button", { name: "Record" })).toBeEnabled();
    expect(onRecordingChange).toHaveBeenLastCalledWith(false);
    // Recording again clears it.
    await record();
    expect(screen.queryByText(HIDDEN)).toBeNull();
  });

  it("denied and unsupported show their messages", async () => {
    h.startTake.mockRejectedValueOnce(new RecorderError("denied"));
    const { onRecordingChange } = show();
    await record();
    expect(screen.getByRole("alert")).toHaveTextContent(DENIED);
    expect(screen.getByRole("button", { name: "Record" })).toBeEnabled();
    h.startTake.mockRejectedValueOnce(new RecorderError("unsupported"));
    await record();
    expect(screen.getByRole("alert")).toHaveTextContent(UNSUPPORTED);
    expect(onRecordingChange).not.toHaveBeenCalledWith(true);
  });

  it("a phone that can't keep the part stops the take and says so", async () => {
    h.keepPart.mockRejectedValue(new Error("NO_STORAGE"));
    show();
    await record();
    await act(async () => take.onPart(part(1)));
    expect(take.stop).toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(NO_STORAGE);
    expect(h.flushQueue).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Record" })).toBeInTheDocument();
  });

  it("at 60 parts Record is off with the 5-hours message", () => {
    show({ partsSoFar: 60 });
    expect(screen.getByRole("button", { name: "Record" })).toBeDisabled();
    expect(screen.getByText(FULL)).toBeInTheDocument();
  });

  it("stops the take when it reaches 60 parts", async () => {
    show({ partsSoFar: 58 });
    await record();
    await act(async () => take.onPart(part(1)));
    expect(take.stop).not.toHaveBeenCalled();
    await act(async () => take.onPart(part(2)));
    expect(take.stop).toHaveBeenCalled();
    expect(screen.getByText(FULL)).toBeInTheDocument();
  });

  it("a part that ends after the owner went away is reported, with a reason", async () => {
    const view = show();
    await record();
    view.rerender(
      <RecordButton owner={null} itemId="i1" noteId={NOTE} partsSoFar={0} surface="calendar" onRecordingChange={view.onRecordingChange} stopRef={view.stopRef} />,
    );
    await act(async () => take.onPart(part(1)));
    expect(h.keepPart).not.toHaveBeenCalled();
    let result: { allKept: boolean } | undefined;
    await act(async () => {
      result = await view.stopRef.current!.stop();
    });
    expect(result).toEqual({ allKept: false });
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Try again, or reload the page.");
  });

  it("with no owner Record is off", async () => {
    show({ owner: null });
    expect(screen.getByRole("button", { name: "Record" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Record" }));
    expect(h.startTake).not.toHaveBeenCalled();
  });

  it("says to keep the screen on while recording without a wake lock, until the take ends", async () => {
    fakeTake(false);
    show();
    expect(screen.queryByText(KEEP_ON)).toBeNull();
    await record();
    expect(screen.getByText(KEEP_ON)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    });
    expect(screen.queryByText(KEEP_ON)).toBeNull();
  });

  it("says nothing about the screen when the wake lock was taken", async () => {
    show();
    await record();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.queryByText(KEEP_ON)).toBeNull();
  });

  it("the keep-the-screen-on line goes when the take ends by itself", async () => {
    fakeTake(false);
    show();
    await record();
    await act(async () => take.onStopped("hidden"));
    expect(screen.queryByText(KEEP_ON)).toBeNull();
  });

  it("a part the recorder never handed over holds the screen once, with a reason", async () => {
    h.startTake.mockImplementation(async (opts: TakeOpts) => {
      const stop = vi.fn(async () => {
        opts.onPartLost?.(1);
        opts.onStopped("stopped");
      });
      take = { ...opts, stop };
      return { takeId: "t1", startedAt: Date.now(), screenAwake: true, stop };
    });
    const { stopRef } = show();
    await record();
    let result: { allKept: boolean } | undefined;
    await act(async () => {
      result = await stopRef.current!.stop();
    });
    expect(result).toEqual({ allKept: false });
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
    await act(async () => {
      result = await stopRef.current!.stop();
    });
    expect(result).toEqual({ allKept: true });
  });

  it("a part lost as the screen was left keeps its reason over the left-the-screen message", async () => {
    show();
    await record();
    await act(async () => {
      take.onPartLost?.(1);
      take.onStopped("hidden");
    });
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
  });

  it("is off while the screen says so (a discard under way)", async () => {
    show({ disabled: true });
    expect(screen.getByRole("button", { name: "Record" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Record" }));
    expect(h.startTake).not.toHaveBeenCalled();
  });

  it("closing the screen mid-take stops it, keeping what was recorded", async () => {
    const view = show();
    await record();
    view.unmount();
    expect(take.stop).toHaveBeenCalled();
  });

  it("uses the trip page's colours on the trip surface", async () => {
    const { container } = show({ surface: "trip" });
    await record();
    expect(container.innerHTML).toContain("it-");
    expect(container.innerHTML).not.toContain("cal-");
  });
});
