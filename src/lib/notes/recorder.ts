// Browser only. Records the microphone in parts of PART_MS each (a long visit is many short files, each saved on
// its own), on one stream, so a part lost or refused costs minutes, not the visit. The caller keeps each part.
import { PART_MS, pickRecorderType } from "./audio-format";

export interface RecordedPart {
  takeId: string;
  part: number;
  blob: Blob;
  mimeType: string;
  durationMs: number;
  recordedAt: string;
}
export type StopReason = "stopped" | "hidden" | "error";

export class RecorderError extends Error {
  constructor(readonly code: "unsupported" | "denied" | "failed") {
    super(code);
    this.name = "RecorderError";
  }
}

export interface Take {
  readonly takeId: string;
  readonly startedAt: number;
  stop(): Promise<void>;
}

interface WakeLockLike {
  release(): Promise<void>;
}

export async function startTake(opts: { onPart: (p: RecordedPart) => void; onStopped: (reason: StopReason) => void; partMs?: number }): Promise<Take> {
  const partMs = opts.partMs ?? PART_MS;
  if (typeof MediaRecorder === "undefined" || !MediaRecorder) throw new RecorderError("unsupported");
  const mimeType = pickRecorderType((t) => MediaRecorder.isTypeSupported(t));
  if (!mimeType) throw new RecorderError("unsupported");

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    throw new RecorderError((e as { name?: string })?.name === "NotAllowedError" ? "denied" : "failed");
  }

  const takeId = crypto.randomUUID();
  const startedAt = Date.now();
  let partNo = 0;
  let current: { recorder: MediaRecorder; done: Promise<void> } | null = null;
  // Every part's onPart still to come, so a stop right after a rollover waits for the part before it too.
  const pending = new Set<Promise<void>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished: Promise<void> | null = null;
  let wakeLock: WakeLockLike | null = null;

  // One recorder for one part. `done` settles after its onPart.
  const begin = () => {
    const number = ++partNo;
    const from = Date.now();
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 });
    const chunks: Blob[] = [];
    const done = new Promise<void>((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        if (blob.size > 0) {
          opts.onPart({ takeId, part: number, blob, mimeType, durationMs: Date.now() - from, recordedAt: new Date(from).toISOString() });
        }
        resolve();
      };
    });
    recorder.start();
    current = { recorder, done };
    pending.add(done);
    void done.then(() => pending.delete(done));
  };

  const rollOver = () => {
    const last = current;
    if (!last) return;
    // Close the last part first (it stays under its limit whatever happens next), then start the next at once.
    if (last.recorder.state !== "inactive") last.recorder.stop();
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

  const finish = (reason: StopReason): Promise<void> => {
    if (finished) return finished;
    finished = (async () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      const last = current;
      if (last && last.recorder.state !== "inactive") last.recorder.stop();
      await Promise.all([...pending]);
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
  stream.getTracks().forEach((t) => t.addEventListener("ended", onEnded));
  document.addEventListener("visibilitychange", onVisibility);
  try {
    const nav = navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockLike> } };
    wakeLock = (await nav.wakeLock?.request("screen")) ?? null;
  } catch {
    // The phone may refuse (low battery): recording goes on without it.
  }

  return { takeId, startedAt, stop: () => finish("stopped") };
}
