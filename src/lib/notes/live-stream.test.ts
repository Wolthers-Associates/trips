// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { END_WAIT_MS, LIVE_URL, MAX_REFUSALS, SILENT_MS, SONIOX_URL, startLiveStream, startMessage, type StreamStatus } from "./live-stream";
import type { StreamToken } from "./live-lines";

class FakeRecorder {
  static made: FakeRecorder[] = [];
  static types = ["audio/mp4", "audio/webm;codecs=opus"];
  static failStart = false;
  static isTypeSupported = (t: string) => FakeRecorder.types.includes(t);
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  timeslice = 0;
  constructor(
    public stream: unknown,
    public opts: { mimeType: string },
  ) {
    FakeRecorder.made.push(this);
  }
  start(timeslice: number) {
    if (FakeRecorder.failStart) throw new Error("InvalidStateError");
    this.state = "recording";
    this.timeslice = timeslice;
  }
  hear(text: string) {
    // jsdom's Blob can't be read back: what stands for the sound here is its own label.
    this.ondataavailable?.({ data: { size: 1, label: text } as unknown as Blob });
  }
  stop() {
    this.state = "inactive";
    queueMicrotask(() => {
      this.hear("last");
      this.onstop?.();
    });
  }
}

class FakeSocket {
  static made: FakeSocket[] = [];
  sent: (string | Blob)[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(
    public url: string,
    public protocols: string[],
  ) {
    FakeSocket.made.push(this);
  }
  send(d: string | Blob) {
    this.sent.push(d);
  }
  close() {
    this.closed = true;
  }
  say(reply: unknown) {
    this.onmessage?.({ data: JSON.stringify(reply) });
  }
  /** What went out after the start message and the pings: sound by its label, the end as END. */
  sound() {
    return this.sent
      .slice(1)
      .filter((d) => typeof d !== "string" || !d.includes("ping"))
      .map((d) => (typeof d !== "string" ? (d as unknown as { label: string }).label : d === "" ? "END" : d));
  }
}

const STREAM = { mic: true } as unknown as MediaStream;
let fetchMock: ReturnType<typeof vi.fn>;
let statuses: StreamStatus[];
let heard: { run: string; startedAt: number; tokens: StreamToken[] }[];
let ended: string[];
let overs: number;
const open: { stop(): void }[] = [];
const recorder = () => FakeRecorder.made.at(-1)!;
const socket = () => FakeSocket.made.at(-1)!;
const keyAnswer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
const settle = () => vi.advanceTimersByTimeAsync(0);
const token = (text: string): StreamToken => ({ text, is_final: true, language: "pt" });

function start(into = "en") {
  const live = startLiveStream({
    stream: STREAM,
    itemId: "i1",
    into,
    onTokens: (run, startedAt, tokens) => heard.push({ run, startedAt, tokens }),
    onEnd: (run) => ended.push(run),
    onStatus: (s) => statuses.at(-1) !== s && statuses.push(s),
    onOver: () => void overs++,
  });
  open.push(live);
  return live;
}
async function listening(into?: string) {
  const live = start(into);
  await settle();
  socket().onopen?.();
  socket().say({ tokens: [] });
  return live;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T15:00:00.000Z"));
  FakeRecorder.made = [];
  FakeRecorder.types = ["audio/mp4", "audio/webm;codecs=opus"];
  FakeRecorder.failStart = false;
  FakeSocket.made = [];
  statuses = [];
  heard = [];
  ended = [];
  overs = 0;
  fetchMock = vi.fn(async () => keyAnswer(200, { key: "snx_temp_1" }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  // Every stream is ended after its test, so none keeps listening for the signal in the next one.
  for (const live of open.splice(0)) live.stop();
  await vi.advanceTimersByTimeAsync(END_WAIT_MS);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("live stream", () => {
  it("asks our server for a key, opens Soniox with it, and says what to listen for", async () => {
    await listening("pt");
    expect(fetchMock).toHaveBeenCalledWith(LIVE_URL, expect.objectContaining({ method: "POST", body: JSON.stringify({ itemId: "i1" }) }));
    expect(socket().url).toBe(SONIOX_URL);
    expect(socket().protocols).toEqual(["soniox-api-key", "snx_temp_1"]);
    const first = JSON.parse(socket().sent[0] as string);
    expect(first).toEqual(startMessage("pt"));
    expect(first).toMatchObject({
      model: "stt-rt-v6",
      audio_format: "auto",
      enable_language_identification: true,
      enable_speaker_diarization: true,
      translation: { type: "one_way", target_language: "pt" },
    });
    expect(first).not.toHaveProperty("api_key");
    expect(first).not.toHaveProperty("language_hints");
    expect(statuses).toEqual(["connecting", "listening"]);
  });

  it("records WebM on the take's own microphone, in small pieces", async () => {
    await listening();
    expect(recorder().stream).toBe(STREAM);
    expect(recorder().opts).toEqual({ mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 32_000 });
    expect(recorder().timeslice).toBe(200);
  });

  it("sends what was said before the connection was there, first", async () => {
    start();
    recorder().hear("a");
    await settle();
    recorder().hear("b");
    expect(socket().sent).toEqual([]);
    socket().onopen?.();
    recorder().hear("c");
    expect(socket().sound()).toEqual(["a", "b", "c"]);
  });

  it("hands over the words with when the stream began", async () => {
    await listening();
    socket().say({ tokens: [token("Oi"), { is_final: true }] });
    expect(heard).toEqual([{ run: expect.any(String), startedAt: Date.parse("2026-12-15T15:00:00.000Z"), tokens: [token("Oi")] }]);
  });

  it("Stop sends the last sound and the end, and waits for the last words", async () => {
    const live = await listening();
    live.stop();
    await settle();
    expect(socket().sound()).toEqual(["last", "END"]);
    socket().say({ tokens: [token("fim")] });
    expect(heard.at(-1)?.tokens).toEqual([token("fim")]);
    expect(ended).toEqual([]);
    socket().say({ tokens: [], finished: true });
    expect(ended).toEqual([heard[0].run]);
    expect(socket().closed).toBe(true);
    expect(statuses).toEqual(["connecting", "listening"]);
  });

  it("Stop doesn't wait for ever", async () => {
    const live = await listening();
    live.stop();
    await vi.advanceTimersByTimeAsync(END_WAIT_MS);
    expect(socket().closed).toBe(true);
    expect(ended).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a short take that stopped before the connection was there is still sent", async () => {
    const live = start();
    recorder().hear("a");
    live.stop();
    await settle();
    socket().onopen?.();
    expect(socket().sound()).toEqual(["a", "last", "END"]);
  });

  it("a lost connection is opened again with a new key and a recorder of its own, and nothing said meanwhile is lost", async () => {
    await listening();
    recorder().hear("a");
    const old = socket();
    old.onclose?.({ code: 1006 });
    expect(statuses.at(-1)).toBe("paused");
    expect(ended).toHaveLength(1);
    expect(FakeRecorder.made).toHaveLength(2);
    expect(FakeRecorder.made[0].state).toBe("inactive");
    recorder().hear("b");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.made).toHaveLength(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ itemId: "i1", after: "socket: closed 1006" });
    socket().onopen?.();
    socket().say({ tokens: [token("Oi")] });
    expect(socket().sound()).toEqual(["b"]);
    expect(statuses.at(-1)).toBe("listening");
    expect(heard.at(-1)?.run).not.toBe(ended[0]);
  });

  it("without signal it keeps the same recorder and waits longer each time, up to a minute of sound", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    start();
    recorder().hear("a");
    await settle();
    for (const wait of [1_000, 2_000, 4_000, 8_000, 15_000, 15_000]) {
      const calls = fetchMock.mock.calls.length;
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(fetchMock.mock.calls.length).toBe(calls);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock.mock.calls.length).toBe(calls + 1);
    }
    expect(FakeRecorder.made).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(FakeRecorder.made).toHaveLength(2);
    expect(ended).toEqual([]);
  });

  it("tries at once when the signal is back, and only once", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    start();
    await settle();
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(3_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(FakeSocket.made).toHaveLength(1);
  });

  it("notices a connection that died without saying so", async () => {
    await listening();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(socket().sent.at(-1)).toBe('{"type":"ping"}');
    socket().say({ type: "pong" });
    await vi.advanceTimersByTimeAsync(SILENT_MS);
    expect(statuses.at(-1)).toBe("listening");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(statuses.at(-1)).toBe("paused");
  });

  it("gives up on a connection that never opens, and tries another", async () => {
    start();
    await vi.advanceTimersByTimeAsync(SILENT_MS + 5_000);
    expect(FakeSocket.made[0].closed).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.made).toHaveLength(2);
  });

  it.each([
    ["unset", 503, { code: "unset" }, "unset"],
    ["credit", 503, { code: "credit" }, "credit"],
    ["signed out", 401, { error: "x" }, "failed"],
    ["not allowed", 403, null, "failed"],
  ])("ends for good when our server says %s", async (_n, status, body, shown) => {
    fetchMock.mockResolvedValue(keyAnswer(status, body));
    start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(statuses).toEqual(["connecting", shown]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(recorder().state).toBe("inactive");
  });

  it("tries again when our server has trouble", async () => {
    fetchMock.mockResolvedValueOnce(keyAnswer(502, { error: "x" }));
    start();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(FakeSocket.made).toHaveLength(1);
  });

  it("says when the account is out of credit", async () => {
    await listening();
    socket().say({ tokens: [], error_code: 402, error_type: "organization_balance_exhausted", error_message: "x" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(statuses.at(-1)).toBe("credit");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a request Soniox refuses is tried three times, with the reason for our log, then left", async () => {
    start();
    for (let i = 0; i < MAX_REFUSALS; i++) {
      await vi.advanceTimersByTimeAsync(15_000);
      expect(FakeSocket.made).toHaveLength(i + 1);
      socket().onopen?.();
      socket().say({ tokens: [], error_code: 400, error_type: "invalid_request", error_message: "Bad audio" });
      socket().onclose?.({ code: 1000 });
    }
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.made).toHaveLength(MAX_REFUSALS);
    expect(statuses.at(-1)).toBe("failed");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).after).toBe("400 invalid_request: Bad audio");
  });

  it("a busy Soniox is tried for as long as the take runs", async () => {
    start();
    for (let i = 0; i < 6; i++) {
      await vi.advanceTimersByTimeAsync(15_000);
      socket().onopen?.();
      socket().say({ tokens: [], error_code: 429, error_type: "limit_exceeded", error_message: "x" });
    }
    expect(statuses.at(-1)).toBe("paused");
  });

  it("says so on a browser that can't make WebM, and asks nobody", async () => {
    FakeRecorder.types = ["audio/mp4"];
    start().stop();
    await settle();
    expect(statuses).toEqual(["unsupported"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a recorder that can't start, or fails, ends live text and throws nothing", async () => {
    FakeRecorder.failStart = true;
    start().stop();
    expect(statuses).toEqual(["connecting", "failed"]);
    FakeRecorder.failStart = false;
    statuses = [];
    await listening();
    recorder().onerror?.();
    expect(statuses.at(-1)).toBe("failed");
    expect(socket().closed).toBe(true);
  });

  it("says once that it is over: after Stop, when it gives up, and where it can't start at all", async () => {
    const live = await listening();
    expect(overs).toBe(0);
    live.stop();
    await settle();
    expect(overs).toBe(0);
    socket().say({ tokens: [], finished: true });
    expect(overs).toBe(1);
    live.stop();
    await vi.advanceTimersByTimeAsync(END_WAIT_MS);
    expect(overs).toBe(1);

    fetchMock.mockResolvedValue(keyAnswer(503, { code: "credit" }));
    start();
    await settle();
    expect(overs).toBe(2);

    FakeRecorder.types = ["audio/mp4"];
    start();
    expect(overs).toBe(3);
  });
});
