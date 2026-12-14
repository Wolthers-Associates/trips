// Browser only. The live transcript of the take being recorded on a note: each slice the recorder hands over is sent
// to /api/visit-notes/live, one at a time and in order, and what comes back (the lines, in English too, and the points
// worth noting) is kept on the device (live-store) and shown in the Live panel. Best effort throughout: a slice that
// can't go waits for the next one, the oldest are dropped past MAX_WAITING_SLICES, and nothing here touches the
// recording itself, which is kept and typed up properly after it uploads.
import { useCallback, useEffect, useRef, useState } from "react";
import { audioExtension, baseAudioType } from "./audio-format";
import { newNoteId } from "./ids";
import { BEFORE_LINES, parseLiveReply, SUGGESTED_POINTS, type LiveReply } from "./live";
import { readLive, writeLive, type LiveState } from "./live-store";
import type { LiveSlice } from "./recorder";

export const LIVE_URL = "/api/visit-notes/live";
/** Two minutes of slices wait for signal; older ones are dropped (the full transcript has them). */
export const MAX_WAITING_SLICES = 8;
/** A slice the server couldn't type up is tried this many times, then dropped. */
export const MAX_TRIES = 2;
const SEND_TIMEOUT_MS = 40_000;

export type LiveStatus = "idle" | "listening" | "typing" | "offline" | "failed";

export const LIVE_COPY = {
  listening: "Listening…",
  typing: "Typing up…",
  offline: "Live transcript paused: no signal. The full transcript comes when the recording uploads.",
  failed: "The live transcript isn't working right now. The full transcript comes when the recording uploads.",
};

const EMPTY: LiveState = { lines: [], points: [] };
const norm = (s: string) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

type Sent = { kind: "ok"; reply: LiveReply } | { kind: "offline" } | { kind: "failed" } | { kind: "drop" };

export function useLiveTranscript({
  owner,
  itemId,
  noteId,
  recording,
  sections,
}: {
  /** Whose device copy (the server's draftOwnerOf); without one the panel lives in memory only. */
  owner: string | null;
  itemId: string;
  noteId: string;
  /** A take is running: the status says Listening between slices. */
  recording: boolean;
  /** The note's section titles now, in order: points are sorted under them. */
  sections: string[];
}): {
  lines: LiveState["lines"];
  points: LiveState["points"];
  status: LiveStatus;
  /** For the recorder: each slice of the take. */
  onSlice: (s: LiveSlice) => void;
  /** Points added to the note, or dropped: they leave the panel. */
  remove: (ids: string[]) => void;
} {
  const [state, setState] = useState<LiveState>(EMPTY);
  const [problem, setProblem] = useState<"offline" | "failed" | null>(null);
  const [sending, setSending] = useState(false);
  const current = useRef<LiveState>(EMPTY);
  const queue = useRef<{ slice: LiveSlice; tries: number }[]>([]);
  const busy = useRef(false);
  // Points suggested so far, kept or not, so the same thing isn't suggested twice.
  const suggested = useRef<string[]>([]);
  const latest = useRef({ owner, itemId, noteId, sections });
  useEffect(() => {
    latest.current = { owner, itemId, noteId, sections };
  });

  const update = useCallback((make: (s: LiveState) => LiveState) => {
    const next = make(current.current);
    current.current = next;
    setState(next);
    const { owner, noteId } = latest.current;
    if (owner) void writeLive(owner, noteId, next);
  }, []);

  // What this device kept for the note, read again when the note or the person changes. A slice typed up before
  // the read answers stays after what was kept.
  useEffect(() => {
    let live = true;
    current.current = EMPTY;
    setState(EMPTY);
    suggested.current = [];
    if (owner) {
      void readLive(owner, noteId).then((kept) => {
        if (!live || !kept) return;
        const next = { lines: [...kept.lines, ...current.current.lines], points: [...kept.points, ...current.current.points] };
        current.current = next;
        setState(next);
        suggested.current = [...kept.points.map((p) => p.text), ...suggested.current];
      });
    }
    return () => {
      live = false;
    };
  }, [owner, noteId]);

  const send = useCallback(async (slice: LiveSlice): Promise<Sent> => {
    const { itemId, sections } = latest.current;
    const base = baseAudioType(slice.mimeType);
    const form = new FormData();
    form.append("itemId", itemId);
    form.append("audio", slice.blob, `slice.${base ? audioExtension(base) : "audio"}`);
    form.append("sections", JSON.stringify(sections.slice(0, 30)));
    form.append("before", JSON.stringify(current.current.lines.slice(-BEFORE_LINES).map((l) => l.text)));
    form.append("suggested", JSON.stringify(suggested.current.slice(-SUGGESTED_POINTS)));
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), SEND_TIMEOUT_MS);
    try {
      const res = await fetch(LIVE_URL, { method: "POST", body: form, signal: abort.signal });
      if (res.ok) {
        const reply = parseLiveReply(await res.json().catch(() => null));
        return reply ? { kind: "ok", reply } : { kind: "failed" };
      }
      // Signed out, not allowed, too large: this slice will never go.
      return res.status >= 500 ? { kind: "failed" } : { kind: "drop" };
    } catch {
      // No signal, or too slow to be any use: it waits for the next slice.
      return { kind: "offline" };
    } finally {
      clearTimeout(timer);
    }
  }, []);

  const apply = useCallback(
    (slice: LiveSlice, reply: LiveReply) => {
      const at = slice.startedAt;
      const seen = new Set([...current.current.points.map((p) => norm(p.text)), ...suggested.current.map(norm)]);
      const points = reply.points.filter((p) => {
        const n = norm(p.text);
        if (!n || seen.has(n)) return false;
        seen.add(n);
        return true;
      });
      suggested.current = [...suggested.current, ...points.map((p) => p.text)].slice(-50);
      if (!reply.lines.length && !points.length) return;
      update((s) => ({
        lines: [...s.lines, ...reply.lines.map((l) => ({ id: newNoteId(), at, ...l }))],
        points: [...s.points, ...points.map((p) => ({ id: newNoteId(), at, ...p }))],
      }));
    },
    [update],
  );

  // One slice at a time, oldest first. A slice that can't go stays at the head and the pump stops until the next
  // slice comes in, or the signal comes back.
  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    try {
      while (queue.current.length) {
        const head = queue.current[0];
        const out = await send(head.slice);
        if (out.kind === "ok") {
          queue.current.shift();
          setProblem(null);
          apply(head.slice, out.reply);
          continue;
        }
        if (out.kind === "drop") {
          queue.current.shift();
          setProblem("failed");
          continue;
        }
        setProblem(out.kind);
        // Tried enough: the next slice goes now. Otherwise it all waits for the next slice or the signal.
        if (out.kind === "failed" && ++head.tries >= MAX_TRIES) {
          queue.current.shift();
          continue;
        }
        break;
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [send, apply]);

  const onSlice = useCallback(
    (slice: LiveSlice) => {
      queue.current.push({ slice, tries: 0 });
      while (queue.current.length > MAX_WAITING_SLICES) queue.current.shift();
      void pump();
    },
    [pump],
  );

  // A new take starts with a clean slate: an old problem isn't news.
  useEffect(() => {
    if (recording) setProblem(null);
  }, [recording]);

  useEffect(() => {
    const online = () => void pump();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [pump]);

  const remove = useCallback((ids: string[]) => update((s) => ({ ...s, points: s.points.filter((p) => !ids.includes(p.id)) })), [update]);

  const status: LiveStatus = problem ?? (sending ? "typing" : recording ? "listening" : "idle");
  return { lines: state.lines, points: state.points, status, onSlice, remove };
}
