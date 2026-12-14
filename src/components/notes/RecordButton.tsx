"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { MAX_PARTS } from "@/lib/notes/audio-format";
import { newNoteId } from "@/lib/notes/ids";
import { RecorderError, startTake, type LiveSlice, type RecordedPart, type StopReason, type Take } from "@/lib/notes/recorder";
import { flushQueue, keepPart } from "@/lib/notes/recording-queue";
import { TAP, TONES, type NotesSurface } from "./tone";

export const RECORD_COPY = {
  record: "Record",
  stop: "Stop",
  hidden: "Recording stopped when you left this screen. Tap Record to go on.",
  denied: "Trips can't use the microphone. Allow it for this site in your browser's settings, then try again.",
  unsupported: "This browser can't record. Try Safari or Chrome.",
  full: "This note has 5 hours of recordings. Start a new note to record more.",
  noStorage: "This phone can't keep recordings. Free some space, or try another browser.",
  /** The microphone went away mid-take (unplugged, taken by a call). */
  lost: "Recording stopped. Tap Record to go on.",
  /** The microphone couldn't be started for another reason (as NotePhotos' COPY.generic); a part wasn't kept. */
  failed: "Something went wrong. Try again, or reload the page.",
  /** Recording without a wake lock (refused, e.g. Low Power Mode, or none): a locked phone ends the take. */
  keepOn: "Keep the screen on: recording stops if the phone locks.",
};

/** m:ss, or h:mm:ss after an hour. */
export function formatElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

// The note screen's Record: while recording, a red dot, the time so far and Stop. Each part the recorder hands over
// is kept on this phone at once (recording-queue), under its own id, then sent if there is signal. The screen stops
// a take through stopRef (Save, Close), and that waits until its last part is kept, and says whether every part
// was: if not, the screen stays, with the reason here. Closing the screen any other way stops the take too,
// keeping what it has.
export default function RecordButton({
  owner,
  itemId,
  noteId,
  partsSoFar,
  surface,
  onRecordingChange,
  stopRef,
  onSlice,
  disabled = false,
}: {
  /** Whose parts (the drafts' owner); without one nothing can be kept, so nothing is recorded. */
  owner: string | null;
  itemId: string;
  /** The note the parts belong to: its id on the server, or the id planned for it. */
  noteId: string;
  /** The note's parts already on the server or waiting here: at MAX_PARTS (5 hours) it is full. */
  partsSoFar: number;
  surface: NotesSurface;
  onRecordingChange: (recording: boolean) => void;
  /** Ends the take; `allKept` is false if a part couldn't be kept since the last stop (the reason shows here). */
  stopRef: Ref<{ stop(): Promise<{ allKept: boolean }> }>;
  /** The live transcript: each 15-second slice of a take, as the recorder hands it over. None, no slices. */
  onSlice?: (s: LiveSlice) => void;
  /** Record is off (the note is being discarded). */
  disabled?: boolean;
}) {
  const tone = TONES[surface];
  const [take, setTake] = useState<Take | null>(null);
  const [starting, setStarting] = useState(false);
  const [now, setNow] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  // The take in progress, the parts still being written to the phone, and the note's parts counted so far.
  const live = useRef<Take | null>(null);
  const keeping = useRef(new Set<Promise<void>>());
  const counted = useRef(0);
  // A part was lost (it couldn't be kept) and no stop has said so yet.
  const lost = useRef(false);
  const mounted = useRef(false);
  // The latest props, for parts that end later.
  const latest = useRef({ owner, itemId, noteId, onRecordingChange, onSlice });
  useEffect(() => {
    latest.current = { owner, itemId, noteId, onRecordingChange, onSlice };
  });

  const full = partsSoFar >= MAX_PARTS;

  const stop = useCallback(async () => {
    await live.current?.stop();
    await Promise.all([...keeping.current]);
    const allKept = !lost.current;
    lost.current = false;
    return { allKept };
  }, []);
  useImperativeHandle(stopRef, () => ({ stop }), [stop]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void live.current?.stop();
    };
  }, []);

  useEffect(() => {
    if (!take) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [take]);

  function keep(p: RecordedPart) {
    const { owner, itemId, noteId } = latest.current;
    if (!owner) {
      // Nobody to keep it for (signed out mid-take): it is lost, and the screen says so.
      lost.current = true;
      setMessage(RECORD_COPY.failed);
      return;
    }
    const work = (async () => {
      try {
        await keepPart({
          id: newNoteId(),
          takeId: p.takeId,
          part: p.part,
          mimeType: p.mimeType,
          durationMs: p.durationMs,
          recordedAt: p.recordedAt,
          sizeBytes: p.blob.size,
          owner,
          itemId,
          noteId,
          blob: p.blob,
        });
      } catch {
        // Nowhere to keep the next part either: stop rather than record what would be lost.
        lost.current = true;
        setMessage(RECORD_COPY.noStorage);
        void live.current?.stop();
        return;
      }
      void flushQueue(owner).catch(() => undefined);
    })();
    keeping.current.add(work);
    void work.finally(() => keeping.current.delete(work));
    if (++counted.current >= MAX_PARTS) {
      setMessage(RECORD_COPY.full);
      void live.current?.stop();
    }
  }

  // A part the recorder never handed over (it didn't answer its stop): it is lost, and the screen says so.
  function partLost() {
    lost.current = true;
    setMessage(RECORD_COPY.failed);
  }

  async function record() {
    if (!owner || full || starting || disabled || live.current) return;
    setMessage(null);
    setStarting(true);
    counted.current = partsSoFar;
    lost.current = false;
    let over = false;
    const ended = (reason: StopReason) => {
      over = true;
      live.current = null;
      setTake(null);
      latest.current.onRecordingChange(false);
      // A part that couldn't be kept is the news that matters: its reason stays.
      const unkept = lost.current;
      if (reason === "hidden") setMessage((m) => (unkept && m ? m : RECORD_COPY.hidden));
      else if (reason === "error") setMessage((m) => m ?? RECORD_COPY.lost);
    };
    try {
      const started = await startTake({
        onPart: keep,
        onStopped: ended,
        onPartLost: partLost,
        // Slices only for a screen that shows them; the latest handler, so a re-render doesn't lose them.
        onSlice: onSlice ? (slice) => latest.current.onSlice?.(slice) : undefined,
      });
      if (over) return;
      if (!mounted.current) {
        void started.stop();
        return;
      }
      live.current = started;
      setNow(started.startedAt);
      setTake(started);
      latest.current.onRecordingChange(true);
    } catch (e) {
      const code = e instanceof RecorderError ? e.code : "failed";
      setMessage(code === "denied" ? RECORD_COPY.denied : code === "unsupported" ? RECORD_COPY.unsupported : RECORD_COPY.failed);
    } finally {
      setStarting(false);
    }
  }

  const button = `inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${tone.secondary} ${TAP}`;
  return (
    <>
      {take ? (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full bg-current ${tone.error}`} />
          <span role="timer" className={`text-xs tabular-nums ${tone.ink}`}>
            {formatElapsed((now - take.startedAt) / 1000)}
          </span>
          <button type="button" onClick={() => void stop()} className={button}>
            {RECORD_COPY.stop}
          </button>
        </span>
      ) : (
        <button type="button" disabled={!owner || full || starting || disabled} onClick={() => void record()} className={button}>
          <MicIcon />
          {RECORD_COPY.record}
        </button>
      )}
      {/* Under the bar's buttons, on a line of their own. */}
      {take && !take.screenAwake && <p className={`order-last basis-full text-xs ${tone.dim}`}>{RECORD_COPY.keepOn}</p>}
      {full && <p className={`order-last basis-full text-xs ${tone.dim}`}>{RECORD_COPY.full}</p>}
      {message && !(full && message === RECORD_COPY.full) && (
        <p role="alert" className={`order-last basis-full text-xs ${tone.error}`}>
          {message}
        </p>
      )}
    </>
  );
}

function MicIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );
}
