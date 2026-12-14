// Browser only. Records the microphone in parts of PART_MS each (a long visit is many short files, each saved on
// its own), on one stream, so a part lost or refused costs minutes, not the visit. The caller keeps each part.
import { PART_MS, pickRecorderType } from "./audio-format";
import { newNoteId } from "./ids";
import { MIN_SLICE_MS, SLICE_MS } from "./live";

/** How long a part's recorder has to hand its audio over once asked to stop, before the part counts as lost. */
export const STOP_WAIT_MS = 5_000;

export interface RecordedPart {
  takeId: string;
  part: number;
  blob: Blob;
  mimeType: string;
  durationMs: number;
  recordedAt: string;
}
export type StopReason = "stopped" | "hidden" | "error";

/** A short file of the last few seconds, for the live transcript: sent and forgotten, never kept. */
export interface LiveSlice {
  blob: Blob;
  mimeType: string;
  /** Date.now() when it started. */
  startedAt: number;
  durationMs: number;
}

export class RecorderError extends Error {
  constructor(readonly code: "unsupported" | "denied" | "failed") {
    super(code);
    this.name = "RecorderError";
  }
}

export interface Take {
  readonly takeId: string;
  readonly startedAt: number;
  /** The phone agreed to keep the screen on (Wake Lock). Without it, a phone that locks stops the take. */
  readonly screenAwake: boolean;
  stop(): Promise<void>;
}

interface WakeLockLike {
  release(): Promise<void>;
}

export async function startTake(opts: {
  onPart: (p: RecordedPart) => void;
  onStopped: (reason: StopReason) => void;
  /** A part whose recorder never handed its audio over (STOP_WAIT_MS after its stop): it isn't kept. */
  onPartLost?: (part: number) => void;
  partMs?: number;
  /**
   * The live transcript: a second recorder on the same microphone, started again every `sliceMs`, hands over each
   * slice as a file of its own. Best effort only: a slice recorder that fails ends the slices, never the take.
   */
  onSlice?: (s: LiveSlice) => void;
  sliceMs?: number;
}): Promise<Take> {
  const partMs = opts.partMs ?? PART_MS;
  const sliceMs = opts.sliceMs ?? SLICE_MS;
  if (typeof MediaRecorder === "undefined" || !MediaRecorder) throw new RecorderError("unsupported");
  const mimeType = pickRecorderType((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) throw new RecorderError("unsupported");

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    throw new RecorderError((e as { name?: string })?.name === "NotAllowedError" ? "denied" : "failed");
  }

  // Not crypto.randomUUID: an older iPhone has none, and throwing here would leave the microphone on.
  const takeId = newNoteId();
  const startedAt = Date.now();
  let partNo = 0;
  // One part's recorder. `stopAskedAt` is when its stop was asked for: its length runs to then, not to when the
  // recorder answers, which a locked phone or a laptop asleep can hold back for minutes.
  type Part = { number: number; recorder: MediaRecorder; done: Promise<void>; stopAskedAt: number | null };
  let current: Part | null = null;
  // Every part's onPart still to come, so a stop right after a rollover waits for the part before it too.
  const pending = new Set<Part>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished: Promise<void> | null = null;
  let wakeLock: WakeLockLike | null = null;

  const close = (part: Part) => {
    if (part.recorder.state === "inactive") return;
    part.stopAskedAt ??= Date.now();
    part.recorder.stop();
  };

  // One recorder for one part. `done` settles after its onPart.
  const begin = () => {
    const number = ++partNo;
    const from = Date.now();
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 });
    const chunks: Blob[] = [];
    const part: Part = { number, recorder, done: Promise.resolve(), stopAskedAt: null };
    part.done = new Promise<void>((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size > 0) {
          const durationMs = Math.max(0, (part.stopAskedAt ?? Date.now()) - from);
          opts.onPart({ takeId, part: number, blob, mimeType, durationMs, recordedAt: new Date(from).toISOString() });
        }
        resolve();
      };
    });
    // The recorder failed (the browser says so, and stops it): end the take, keeping what it has.
    recorder.onerror = () => void finish("error");
    recorder.start();
    current = part;
    pending.add(part);
    void part.done.then(() => pending.delete(part));
  };

  const rollOver = () => {
    const last = current;
    if (!last) return;
    // Close the last part first (it stays under its limit whatever happens next), then start the next at once.
    close(last);
    try {
      begin();
      timer = setTimeout(rollOver, partMs);
    } catch {
      // The next part can't start: end the take, the part just closed is still delivered.
      void finish("error");
    }
  };

  const onVisibility = () => {
    if (document.visibilityState === "hidden") void finish("hidden");
  };
  const onEnded = () => void finish("error");

  // Waits for a part's audio, for STOP_WAIT_MS at most of the page being in view: a locked phone holds the
  // recorder's answer back until it is unlocked, and that part isn't lost. A wait the page was hidden for doesn't
  // count, even when its timer runs once the page is back (a page frozen by the lock runs it the moment the phone is
  // unlocked, before the page hears it's back and before the recorder has answered); nor does one whose timer runs far
  // later than asked (a laptop asleep). The wait starts again when the page comes back into view. A part that doesn't
  // come in time is reported lost; if it comes later after all, it is still handed over.
  const handedOver = (part: Part) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let onVisibilityChange: (() => void) | undefined;
    let hiddenSinceArmed = false;
    const late = new Promise<void>((resolve) => {
      const wait = () => {
        clearTimeout(timeout);
        const armedAt = Date.now();
        hiddenSinceArmed = document.visibilityState === "hidden";
        timeout = setTimeout(() => {
          if (document.visibilityState === "hidden" || hiddenSinceArmed || Date.now() - armedAt >= 2 * STOP_WAIT_MS) return wait();
          opts.onPartLost?.(part.number);
          resolve();
        }, STOP_WAIT_MS);
      };
      onVisibilityChange = () => {
        if (document.visibilityState === "visible") wait();
        else hiddenSinceArmed = true;
      };
      document.addEventListener("visibilitychange", onVisibilityChange);
      wait();
    });
    return Promise.race([part.done, late]).finally(() => {
      clearTimeout(timeout);
      if (onVisibilityChange) document.removeEventListener("visibilitychange", onVisibilityChange);
    });
  };

  // The live slices: one short recorder at a time, beside the part's. Nothing here may end the take.
  let slicesOn = Boolean(opts.onSlice);
  let slice: { recorder: MediaRecorder; endAt: number | null } | null = null;
  let sliceTimer: ReturnType<typeof setTimeout> | undefined;
  const endSlice = () => {
    const s = slice;
    slice = null;
    if (!s || s.recorder.state === "inactive") return;
    s.endAt = Date.now();
    try {
      s.recorder.stop();
    } catch {
      // Already gone: its slice is lost, the take isn't.
    }
  };
  const slicesOff = () => {
    slicesOn = false;
    clearTimeout(sliceTimer);
    endSlice();
  };
  const beginSlice = () => {
    if (!slicesOn || finished) return;
    const from = Date.now();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 });
    } catch {
      return slicesOff();
    }
    const s = { recorder, endAt: null as number | null };
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    recorder.onstop = () => {
      const durationMs = Math.max(0, (s.endAt ?? Date.now()) - from);
      const blob = new Blob(chunks, { type: mimeType });
      if (blob.size === 0 || durationMs < MIN_SLICE_MS) return;
      try {
        opts.onSlice?.({ blob, mimeType, startedAt: from, durationMs });
      } catch {
        // The live transcript's trouble is its own.
      }
    };
    recorder.onerror = () => slicesOff();
    try {
      recorder.start();
    } catch {
      return slicesOff();
    }
    slice = s;
    sliceTimer = setTimeout(() => {
      endSlice();
      beginSlice();
    }, sliceMs);
  };

  const finish = (reason: StopReason): Promise<void> => {
    if (finished) return finished;
    finished = (async () => {
      clearTimeout(timer);
      slicesOff();
      document.removeEventListener("visibilitychange", onVisibility);
      if (current) close(current);
      await Promise.all([...pending].map(handedOver));
      stream.getTracks().forEach((t) => t.stop());
      try {
        await wakeLock?.release();
      } catch {
        // Already released.
      }
      wakeLock = null;
      opts.onStopped(reason);
    })();
    return finished;
  };

  try {
    begin();
  } catch {
    stream.getTracks().forEach((t) => t.stop());
    throw new RecorderError("failed");
  }
  timer = setTimeout(rollOver, partMs);
  beginSlice();
  stream.getTracks().forEach((t) => t.addEventListener("ended", onEnded));
  document.addEventListener("visibilitychange", onVisibility);
  try {
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockLike> } };
    const lock = (await nav.wakeLock?.request("screen")) ?? null;
    // A take that ended while the phone was asked gives the lock straight back.
    if (lock && finished) void lock.release().catch(() => undefined);
    else wakeLock = lock;
  } catch {
    // The phone may refuse (Low Power Mode): recording goes on without it, and the screen says to keep it on.
  }

  return { takeId, startedAt, screenAwake: wakeLock !== null, stop: () => finish("stopped") };
}
