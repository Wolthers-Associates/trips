import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecorderError, startTake as start, type RecordedPart, type Take } from "./recorder";

class FakeRecorder {
  static made: FakeRecorder[] = [];
  static failStartAt = 0; // the nth recorder's start() throws
  static held: (() => void)[] | null = null; // when set, stops finish only when these are run
  static supported = new Set<string>(["audio/mp4", "audio/webm"]);
  static isTypeSupported = (t: string) => FakeRecorder.supported.has(t);
  state: "inactive" | "recording" = "inactive";
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(public stream: unknown, public opts: { mimeType: string; audioBitsPerSecond: number }) {
    this.mimeType = opts.mimeType;
    FakeRecorder.made.push(this);
  }
  start() {
    if (FakeRecorder.failStartAt && FakeRecorder.made.length === FakeRecorder.failStartAt) throw new Error("InvalidStateError");
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    const finish = () => {
      this.ondataavailable?.({ data: new Blob(["audio"], { type: this.mimeType }) });
      this.onstop?.();
    };
    if (FakeRecorder.held) FakeRecorder.held.push(finish);
    else queueMicrotask(finish);
  }
}

// Every take is ended after its test, so none keeps listening to the page for the next one.
const takes: Take[] = [];
async function startTake(...args: Parameters<typeof start>) {
  const take = await start(...args);
  takes.push(take);
  return take;
}

const tracks = [{ stop: vi.fn(), addEventListener: vi.fn() }, { stop: vi.fn(), addEventListener: vi.fn() }];
let getUserMedia: ReturnType<typeof vi.fn>;
let parts: RecordedPart[];
let stopped: string[];
const opts = (extra = {}) => ({ onPart: (p: RecordedPart) => parts.push(p), onStopped: (r: string) => stopped.push(r), ...extra });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-06T10:00:00.000Z"));
  FakeRecorder.made = [];
  FakeRecorder.failStartAt = 0;
  FakeRecorder.held = null;
  FakeRecorder.supported = new Set(["audio/mp4", "audio/webm"]);
  tracks.forEach((t) => { t.stop.mockClear(); t.addEventListener.mockClear(); });
  parts = [];
  stopped = [];
  getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => tracks });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
});
afterEach(async () => {
  await Promise.all(takes.splice(0).map((t) => t.stop()));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, "wakeLock", { value: undefined, configurable: true });
});

describe("recorder", () => {
  it("picks audio/mp4 when the browser makes it, at 64 kbit/s", async () => {
    await startTake(opts());
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(FakeRecorder.made[0].opts).toEqual({ mimeType: "audio/mp4", audioBitsPerSecond: 64_000 });
  });

  it("rolls over to a new part every partMs", async () => {
    const take = await startTake(opts({ partMs: 1000 }));
    await vi.advanceTimersByTimeAsync(2500);
    await take.stop();
    expect(parts.map((p) => p.part)).toEqual([1, 2, 3]);
    expect(new Set(parts.map((p) => p.takeId)).size).toBe(1);
    expect(parts.map((p) => p.durationMs)).toEqual([1000, 1000, 500]);
    expect(parts.map((p) => p.recordedAt)).toEqual(["2026-12-06T10:00:00.000Z", "2026-12-06T10:00:01.000Z", "2026-12-06T10:00:02.000Z"]);
    expect(parts[0].mimeType).toBe("audio/mp4");
    expect(stopped).toEqual(["stopped"]);
  });

  it("page hidden saves the part and stops with \"hidden\"", async () => {
    await startTake(opts());
    await vi.advanceTimersByTimeAsync(400);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    expect(parts).toHaveLength(1);
    expect(parts[0].durationMs).toBe(400);
    expect(stopped).toEqual(["hidden"]);
  });

  it("a track that ends stops with \"error\"", async () => {
    await startTake(opts());
    const onEnded = tracks[0].addEventListener.mock.calls.find((c) => c[0] === "ended")?.[1];
    onEnded();
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toEqual(["error"]);
    expect(parts).toHaveLength(1);
  });

  it("stop resolves after the last part and releases the microphone", async () => {
    const take = await startTake(opts());
    await take.stop();
    expect(parts).toHaveLength(1);
    tracks.forEach((t) => expect(t.stop).toHaveBeenCalled());
  });

  it("permission refused is RecorderError(\"denied\")", async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" }));
    await expect(startTake(opts())).rejects.toMatchObject({ name: "RecorderError", code: "denied" });
  });

  it("no MediaRecorder is RecorderError(\"unsupported\")", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    const err = await startTake(opts()).catch((e) => e);
    expect(err).toBeInstanceOf(RecorderError);
    expect(err.code).toBe("unsupported");
    FakeRecorder.supported = new Set();
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    await expect(startTake(opts())).rejects.toMatchObject({ code: "unsupported" });
  });

  it("takes and releases a wake lock when there is one", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release, addEventListener: vi.fn() });
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    const take = await startTake(opts());
    expect(request).toHaveBeenCalledWith("screen");
    await take.stop();
    expect(release).toHaveBeenCalled();
  });

  it("a next part that can't start ends the take with \"error\" and keeps the part before it", async () => {
    FakeRecorder.failStartAt = 2;
    await startTake(opts({ partMs: 1000 }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(parts.map((p) => p.part)).toEqual([1]);
    expect(parts[0].durationMs).toBe(1000);
    expect(stopped).toEqual(["error"]);
    tracks.forEach((t) => expect(t.stop).toHaveBeenCalled());
  });

  it("a stop right after a rollover waits for the part before it", async () => {
    const take = await startTake(opts({ partMs: 1000 }));
    FakeRecorder.held = [];
    await vi.advanceTimersByTimeAsync(1000); // part 1 is closing, its onstop held back; part 2 is recording
    let resolved = false;
    const stopping = take.stop().then(() => (resolved = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(resolved).toBe(false);
    expect(stopped).toEqual([]);
    FakeRecorder.held.splice(0).forEach((run) => run());
    await stopping;
    expect(parts.map((p) => p.part)).toEqual([1, 2]);
    expect(stopped).toEqual(["stopped"]);
  });
});
