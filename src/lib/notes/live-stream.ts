// Browser only. One stream of live text (spec 2026-12-15): the take's microphone, as it is heard, to Soniox over a
// WebSocket, and what comes back, words and their translation, to the caller. Best effort throughout: it has its own
// recorder, and nothing that fails here reaches the take.
import type { StreamToken } from "./live-lines";
import { newNoteId } from "./ids";

/** Where our server hands out a key for one stream. */
export const LIVE_URL = "/api/visit-notes/live";
export const SONIOX_URL = "wss://stt-rt.soniox.com/transcribe-websocket";
export const SONIOX_MODEL = "stt-rt-v6";

/** Soniox reads this from the stream's first bytes; Safari makes it since 18.4. */
const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/webm"];
const AUDIO_BITS = 32_000;
/** How often the recorder hands its sound over. */
const CHUNK_MS = 200;
/** Sound kept while there is no connection; past this it starts again from now. */
export const MAX_WAITING_MS = 60_000;
const PING_MS = 5_000;
/** Nothing from Soniox for this long, pings included: the connection is gone, whatever the browser thinks. */
export const SILENT_MS = 15_000;
/** How long the last words have to come after Stop. */
export const END_WAIT_MS = 5_000;
const KEY_TIMEOUT_MS = 10_000;
const RETRY_MS = [1_000, 2_000, 4_000, 8_000, 15_000];
/** A key or a request refused this many times running won't be taken. */
export const MAX_REFUSALS = 3;

export type StreamStatus =
  | "connecting"
  | "listening"
  /** No connection; it tries again by itself. */
  | "paused"
  /** Given up for this take. */
  | "failed"
  /** Our server has no Soniox key. */
  | "unset"
  /** The Soniox account is out of credit. */
  | "credit"
  /** This browser can't make the sound Soniox reads. */
  | "unsupported";

export interface LiveStreamOptions {
  stream: MediaStream;
  itemId: string;
  /** The language to translate into. */
  into: string;
  /** What a message brought, for the stream `run` that began at `startedAt`. */
  onTokens(run: string, startedAt: number, tokens: StreamToken[]): void;
  /** The stream `run` is over: no more words come for it. */
  onEnd(run: string): void;
  onStatus(status: StreamStatus): void;
  /** It is all over, stopped or given up: nothing is called after this. */
  onOver(): void;
}

// What the words are likely to be about, so names and trade terms are heard right whoever says them.
const TERMS = [
  "Arabica", "Conilon", "Robusta", "screen 17/18", "peneira", "fine cup", "strictly soft", "bebida dura", "riado", "bica corrida", "catação",
  "cereja descascado", "pulped natural", "natural", "peaberry", "moca", "sacas", "bags", "FOB Santos", "differential", "ICE New York",
  "Rainforest Alliance", "4C", "EUDR", "Cerrado Mineiro", "Sul de Minas", "Mogiana", "Matas de Minas", "Q-grader", "cupping", "Wolthers",
];
const INTO_ENGLISH = [
  { source: "peneira", target: "screen" },
  { source: "sacas", target: "bags" },
  { source: "safra", target: "crop" },
  { source: "catação", target: "defects" },
  { source: "cereja descascado", target: "pulped natural" },
];

/** The first message of a stream. */
export const startMessage = (into: string) => ({
  model: SONIOX_MODEL,
  audio_format: "auto",
  enable_language_identification: true,
  enable_speaker_diarization: true,
  translation: { type: "one_way", target_language: into },
  context: {
    general: [
      { key: "domain", value: "Green coffee trade" },
      { key: "topic", value: "Meeting of coffee buyers and a coffee supplier" },
    ],
    terms: TERMS,
    ...(into === "en" ? { translation_terms: INTO_ENGLISH } : {}),
  },
});

type Key = { key: string } | { stop: StreamStatus } | { retry: string };

/** A recorder and the sound it made that no connection has taken yet. */
interface Tape {
  run: string;
  startedAt: number;
  recorder: MediaRecorder;
  waiting: Blob[];
  /** Sound from it has gone out: another connection can't pick it up halfway, it needs a recorder of its own. */
  used: boolean;
  /** Its last sound is in `waiting`, or gone. */
  over: boolean;
}

interface Reply {
  tokens?: StreamToken[];
  finished?: boolean;
  error_code?: number;
  error_type?: string;
  error_message?: string;
}

/** Starts live text on a take's microphone. `stop` ends it, with the last words still coming for a few seconds. */
export function startLiveStream(o: LiveStreamOptions): { stop(): void } {
  const mimeType = typeof MediaRecorder === "undefined" ? undefined : AUDIO_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) {
    o.onStatus("unsupported");
    o.onOver();
    return { stop: () => undefined };
  }

  let tape: Tape | null = null;
  let socket: WebSocket | null = null;
  let ready = false;
  let ending = false;
  let over = false;
  let tries = 0;
  let refusals = 0;
  /** Why the last connection ended, for our server's log. */
  let after = "";
  let heardAt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  let pingTimer: ReturnType<typeof setInterval> | undefined;

  function newTape(): Tape {
    const t: Tape = {
      run: newNoteId(),
      startedAt: Date.now(),
      recorder: new MediaRecorder(o.stream, { mimeType, audioBitsPerSecond: AUDIO_BITS }),
      waiting: [],
      used: false,
      over: false,
    };
    t.recorder.ondataavailable = (e) => {
      if (!e.data || e.data.size === 0 || t !== tape) return;
      t.waiting.push(e.data);
      flush();
    };
    t.recorder.onstop = () => {
      t.over = true;
      if (t === tape) flush();
    };
    // The microphone may be gone, or only this recorder: either way live text ends and the take is left alone.
    t.recorder.onerror = () => {
      if (t === tape && !ending) finish("failed");
    };
    t.recorder.start(CHUNK_MS);
    return t;
  }

  function dropTape() {
    const t = tape;
    tape = null;
    if (!t) return;
    try {
      if (t.recorder.state !== "inactive") t.recorder.stop();
    } catch {
      // Already gone.
    }
    if (t.used) o.onEnd(t.run);
  }

  // Everything made so far goes out, oldest first; an empty text message after the last of it ends the stream.
  function flush() {
    if (!tape || !ready || !socket) return;
    for (const blob of tape.waiting.splice(0)) {
      tape.used = true;
      socket.send(blob);
    }
    if (ending && tape.over) socket.send("");
  }

  function hangUp() {
    clearInterval(pingTimer);
    ready = false;
    const s = socket;
    socket = null;
    if (!s) return;
    s.onopen = s.onmessage = s.onclose = s.onerror = null;
    try {
      s.close();
    } catch {
      // Never opened.
    }
  }

  /** The end, for good: `status` says why, when it isn't Stop. */
  function finish(status?: StreamStatus) {
    if (over) return;
    over = true;
    clearTimeout(retryTimer);
    clearTimeout(endTimer);
    window.removeEventListener("online", atOnce);
    hangUp();
    dropTape();
    if (status) o.onStatus(status);
    o.onOver();
  }

  function again(why: string, refused = false) {
    if (over) return;
    after = why.slice(0, 300);
    hangUp();
    // Stopped already: what was heard is what there is.
    if (ending) return finish();
    if (refused && ++refusals >= MAX_REFUSALS) return finish("failed");
    if (!tape || tape.used || Date.now() - tape.startedAt > MAX_WAITING_MS) {
      dropTape();
      try {
        tape = newTape();
      } catch {
        return finish("failed");
      }
    }
    o.onStatus("paused");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(atOnce, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
  }

  async function getKey(): Promise<Key> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), KEY_TIMEOUT_MS);
    try {
      const res = await fetch(LIVE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: o.itemId, ...(after ? { after } : {}) }),
        signal: abort.signal,
      });
      const body = (await res.json().catch(() => null)) as { key?: unknown; code?: unknown } | null;
      if (res.ok && typeof body?.key === "string" && body.key) return { key: body.key };
      if (body?.code === "unset" || body?.code === "credit") return { stop: body.code };
      // Signed out, or not allowed here: asking again changes nothing.
      if (res.status >= 400 && res.status < 500) return { stop: "failed" };
      return { retry: `key: ${res.status}` };
    } catch {
      return { retry: "key: no answer" };
    } finally {
      clearTimeout(timer);
    }
  }

  async function connect() {
    if (over) return;
    const got = await getKey();
    if (over) return;
    if ("stop" in got) return finish(got.stop);
    if ("retry" in got) return again(got.retry);
    if (!tape) return;

    let s: WebSocket;
    try {
      s = new WebSocket(SONIOX_URL, ["soniox-api-key", got.key]);
    } catch {
      return again("socket: refused by the browser", true);
    }
    socket = s;
    heardAt = Date.now();
    s.onopen = () => {
      s.send(JSON.stringify(startMessage(o.into)));
      ready = true;
      flush();
    };
    // Also while it is still opening: a connection on a weak signal can hang there.
    pingTimer = setInterval(() => {
      if (Date.now() - heardAt > SILENT_MS) return again("socket: silent");
      if (ready) s.send(JSON.stringify({ type: "ping" }));
    }, PING_MS);
    s.onmessage = (e) => {
      heardAt = Date.now();
      let reply: Reply;
      try {
        reply = JSON.parse(String(e.data)) as Reply;
      } catch {
        return;
      }
      if (reply.error_code) return refused(reply);
      if (!Array.isArray(reply.tokens)) return;
      tries = 0;
      refusals = 0;
      if (!ending) o.onStatus("listening");
      if (tape && reply.tokens.length) o.onTokens(tape.run, tape.startedAt, reply.tokens.filter((t) => typeof t?.text === "string"));
      if (reply.finished) {
        if (ending) finish();
        else again("finished early");
      }
    };
    s.onclose = (e) => again(`socket: closed ${e.code}`);
    s.onerror = () => again("socket: error");
  }

  function refused(reply: Reply) {
    const code = reply.error_code ?? 0;
    const why = `${code} ${reply.error_type ?? ""}: ${reply.error_message ?? ""}`;
    console.error("Live text:", why);
    if (code === 402) return finish("credit");
    // Too slow, too busy, too long, or down: not our doing.
    again(why, code >= 400 && code < 500 && ![408, 413, 429].includes(code));
  }

  // The wait for the next try is over, or cut short: the signal is back, or Stop was pressed.
  function atOnce() {
    if (over || retryTimer === undefined) return;
    clearTimeout(retryTimer);
    retryTimer = undefined;
    void connect();
  }

  o.onStatus("connecting");
  try {
    tape = newTape();
  } catch {
    finish("failed");
    return { stop: () => undefined };
  }
  window.addEventListener("online", atOnce);
  void connect();

  return {
    stop() {
      if (over || ending) return;
      ending = true;
      // Between two tries: the next one is now, so the sound still waiting can go.
      atOnce();
      endTimer = setTimeout(() => finish(), END_WAIT_MS);
      try {
        if (tape && tape.recorder.state !== "inactive") tape.recorder.stop();
        else if (tape) tape.over = true;
      } catch {
        if (tape) tape.over = true;
      }
      flush();
    },
  };
}
