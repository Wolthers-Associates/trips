import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UUID_RE } from "./ids";
import { RecorderError, startTake as start, type LiveSlice, type RecordedPart, type Take } from "./recorder";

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
  onerror: ((e: Event) => void) | null = null;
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
let lost: number[];
const opts = (extra = {}) => ({
  onPart: (p: RecordedPart) => parts.push(p),
  onStopped: (r: string) => stopped.push(r),
  onPartLost: (n: number) => lost.push(n),
  ...extra,
});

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
  lost = [];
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

  it("takes and releases a wake lock when there is one, and says the screen is kept on", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release, addEventListener: vi.fn() });
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    const take = await startTake(opts());
    expect(request).toHaveBeenCalledWith("screen");
    expect(take.screenAwake).toBe(true);
    await take.stop();
    expect(release).toHaveBeenCalled();
  });

  it("says the screen isn't kept on when the phone refuses the wake lock, or has none", async () => {
    const request = vi.fn().mockRejectedValue(Object.assign(new Error("low power"), { name: "NotAllowedError" }));
    Object.defineProperty(navigator, "wakeLock", { value: { request }, configurable: true });
    const refused = await startTake(opts());
    expect(refused.screenAwake).toBe(false);
    await refused.stop();
    Object.defineProperty(navigator, "wakeLock", { value: undefined, configurable: true });
    const none = await startTake(opts());
    expect(none.screenAwake).toBe(false);
  });

  it("measures a part to when its stop was asked for, however late the recorder's stop comes", async () => {
    const take = await startTake(opts());
    await vi.advanceTimersByTimeAsync(400);
    FakeRecorder.held = [];
    // The phone locks: the stop is asked for now, and the recorder answers after the page wakes up.
    const stopping = take.stop();
    await vi.advanceTimersByTimeAsync(3_000);
    FakeRecorder.held.splice(0).forEach((run) => run());
    await stopping;
    expect(parts.map((p) => p.durationMs)).toEqual([400]);
  });

  it("measures a rolled-over part to the rollover, however late its stop comes", async () => {
    const take = await startTake(opts({ partMs: 10_000 }));
    FakeRecorder.held = [];
    await vi.advanceTimersByTimeAsync(10_000); // part 1's stop asked for, part 2 recording
    await vi.advanceTimersByTimeAsync(3_000);
    FakeRecorder.held.splice(0).forEach((run) => run());
    await vi.advanceTimersByTimeAsync(0);
    expect(parts.map((p) => [p.part, p.durationMs])).toEqual([[1, 10_000]]);
    FakeRecorder.held = null;
    await take.stop();
    expect(parts.map((p) => [p.part, p.durationMs])).toEqual([[1, 10_000], [2, 3_000]]);
  });

  it("a recorder error ends the take with \"error\", keeping what it had", async () => {
    await startTake(opts());
    await vi.advanceTimersByTimeAsync(400);
    FakeRecorder.made[0].onerror?.(new Event("error"));
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toEqual(["error"]);
    expect(parts).toHaveLength(1);
    tracks.forEach((t) => expect(t.stop).toHaveBeenCalled());
  });

  it("makes the take's id where crypto.randomUUID is missing (an older iPhone)", async () => {
    vi.stubGlobal("crypto", { getRandomValues: <T extends ArrayBufferView>(a: T) => webcrypto.getRandomValues(a as unknown as Uint8Array) as unknown as T });
    const take = await startTake(opts());
    expect(take.takeId).toMatch(UUID_RE);
  });

  it("doesn't give up on a part while the page is hidden (a locked phone holds the recorder's answer back)", async () => {
    await startTake(opts());
    await vi.advanceTimersByTimeAsync(400);
    FakeRecorder.held = [];
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lost).toEqual([]);
    expect(stopped).toEqual([]);
    // Unlocked: the recorder answers.
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    FakeRecorder.held.splice(0).forEach((run) => run());
    await vi.advanceTimersByTimeAsync(0);
    expect(lost).toEqual([]);
    expect(parts.map((p) => p.durationMs)).toEqual([400]);
    expect(stopped).toEqual(["hidden"]);
  });

  it("doesn't give up on a part when an unlocked phone runs the overdue wait before the recorder answers", async () => {
    await startTake(opts());
    await vi.advanceTimersByTimeAsync(400);
    FakeRecorder.held = [];
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    // Locked: the page is frozen, so no timer runs while the clock moves on 10 minutes.
    vi.setSystemTime(Date.now() + 10 * 60_000);
    // Unlocked: the page is in view and the overdue wait runs first...
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(lost).toEqual([]);
    // ...then the recorder answers.
    FakeRecorder.held.splice(0).forEach((run) => run());
    await vi.advanceTimersByTimeAsync(0);
    expect(lost).toEqual([]);
    expect(parts.map((p) => p.durationMs)).toEqual([400]);
    expect(stopped).toEqual(["hidden"]);
  });

  it("doesn't give up on a part when the phone is unlocked just as the wait ends, before the page hears it's back", async () => {
    await startTake(opts());
    await vi.advanceTimersByTimeAsync(400);
    FakeRecorder.held = [];
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(4_999);
    // Unlocked: the page is in view, the wait runs before the visibilitychange event and the recorder's answer.
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    await vi.advanceTimersByTimeAsync(1);
    expect(lost).toEqual([]);
    FakeRecorder.held.splice(0).forEach((run) => run());
    await vi.advanceTimersByTimeAsync(0);
    expect(lost).toEqual([]);
    expect(parts.map((p) => p.durationMs)).toEqual([400]);
  });

  it("counts the 5 seconds from when the page comes back into view", async () => {
    await startTake(opts());
    FakeRecorder.held = [];
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(4_000);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(lost).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(lost).toEqual([1]);
    expect(stopped).toEqual(["hidden"]);
  });

  it("gives up on a part that still hasn't come 5 seconds after the page is back", async () => {
    await startTake(opts());
    FakeRecorder.held = [];
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(6_000);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(lost).toEqual([1]);
    expect(stopped).toEqual(["hidden"]);
  });

  it("gives up on a part whose stop never comes after 5 seconds: the take ends, and the part is reported lost", async () => {
    const take = await startTake(opts({ partMs: 1000 }));
    FakeRecorder.held = [];
    await vi.advanceTimersByTimeAsync(1000); // part 1 closing, part 2 recording; neither recorder will answer
    let done = false;
    const stopping = take.stop().then(() => (done = true));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await stopping;
    expect(lost.sort()).toEqual([1, 2]);
    expect(parts).toEqual([]);
    expect(stopped).toEqual(["stopped"]);
    tracks.forEach((t) => expect(t.stop).toHaveBeenCalled());
    // A stop that comes after all is still handed over, so nothing that reached the phone is thrown away.
    FakeRecorder.held.splice(0).forEach((run) => run());
    expect(parts.map((p) => p.part).sort()).toEqual([1, 2]);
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

describe("recorder: live slices", () => {
  let slices: LiveSlice[];
  beforeEach(() => {
    slices = [];
  });
  const withSlices = (extra = {}) => opts({ onSlice: (s: LiveSlice) => slices.push(s), sliceMs: 3000, partMs: 60_000, ...extra });

  it("makes no slice recorder unless asked", async () => {
    await startTake(opts());
    expect(FakeRecorder.made).toHaveLength(1);
  });

  it("hands over a slice every sliceMs, each its own file, on the take's stream and type", async () => {
    const take = await startTake(withSlices());
    expect(FakeRecorder.made).toHaveLength(2);
    expect(FakeRecorder.made[1].stream).toBe(FakeRecorder.made[0].stream);
    expect(FakeRecorder.made[1].opts).toEqual({ mimeType: "audio/mp4", audioBitsPerSecond: 64_000 });
    await vi.advanceTimersByTimeAsync(8500);
    await take.stop();
    await vi.advanceTimersByTimeAsync(0);
    // 3 s, 3 s, then 2.5 s at the stop.
    expect(slices.map((s) => s.durationMs)).toEqual([3000, 3000, 2500]);
    expect(slices.map((s) => s.startedAt - Date.parse("2026-12-06T10:00:00.000Z"))).toEqual([0, 3000, 6000]);
    expect(slices[0].mimeType).toBe("audio/mp4");
    expect(slices[0].blob.size).toBeGreaterThan(0);
    // The part is untouched by the slices.
    expect(parts.map((p) => p.durationMs)).toEqual([8500]);
  });

  it("drops a last slice under two seconds", async () => {
    const take = await startTake(withSlices());
    await vi.advanceTimersByTimeAsync(4000);
    await take.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(slices.map((s) => s.durationMs)).toEqual([3000]);
  });

  it("a slice recorder that can't start ends the slices, never the take", async () => {
    FakeRecorder.failStartAt = 2; // the first slice recorder
    const take = await startTake(withSlices({ partMs: 1000 }));
    await vi.advanceTimersByTimeAsync(2500);
    await take.stop();
    expect(slices).toEqual([]);
    expect(parts.map((p) => p.part)).toEqual([1, 2, 3]);
    expect(stopped).toEqual(["stopped"]);
  });

  it("a slice recorder's error ends the slices only", async () => {
    const take = await startTake(withSlices());
    FakeRecorder.made[1].onerror?.(new Event("error"));
    await vi.advanceTimersByTimeAsync(7000);
    expect(FakeRecorder.made).toHaveLength(2);
    await take.stop();
    expect(stopped).toEqual(["stopped"]);
    expect(parts).toHaveLength(1);
  });

  it("an onSlice that throws harms nothing", async () => {
    const take = await startTake(
      withSlices({
        onSlice: () => {
          throw new Error("boom");
        },
      }),
    );
    await vi.advanceTimersByTimeAsync(6500);
    await take.stop();
    expect(stopped).toEqual(["stopped"]);
    expect(parts).toHaveLength(1);
  });

  it("stops slicing when the page is hidden", async () => {
    await startTake(withSlices());
    await vi.advanceTimersByTimeAsync(3500);
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(10_000);
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    expect(slices.map((s) => s.durationMs)).toEqual([3000]);
    expect(stopped).toEqual(["hidden"]);
  });
});
