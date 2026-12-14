"use client";

import { useRef, useState } from "react";
import { deleteRecordingTakeAction } from "@/app/trips/[key]/recording-actions";
import { dropPart, flushSettled, NOTE_GONE, type WaitingPart } from "@/lib/notes/recording-queue";
import type { NoteRecording, TranscriptStatus } from "@/lib/notes/types";
import { deviceName } from "./SaveState";
import { TAP, TONES, type NotesSurface, type Tone } from "./tone";

const STATUSES: TranscriptStatus[] = ["pending", "done", "failed", "empty"];

export const RECORDINGS_COPY = {
  typing: "Typing up…",
  failed: "Couldn't type up this part",
  retry: "Try again",
  empty: "No speech in this part",
  uploading: "Still uploading from the phone it was recorded on",
  remove: "Remove this recording?",
  removeHere: "Remove from this phone",
  removing: "Removing…",
  transcript: "Transcript",
  offline: "No signal? That didn't go through. Try again.",
};

/** In a take's joined transcript, in place of a part that isn't typed up (yet): "[Part 2 not typed up]". */
export const notTypedUp = (n: number) => `[Part ${n} not typed up]`;

/** "1 recording waiting to upload from this iPhone", "2 notes and 1 recording waiting…"; a half that is 0 is left out. */
export function waitingText(recordings: number, notes = 0): string {
  const half = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
  const what = [notes > 0 ? half(notes, "note") : null, recordings > 0 ? half(recordings, "recording") : null].filter(Boolean).join(" and ");
  return `${what} waiting to upload from this ${deviceName()}`;
}

/** One part as shown: the server's, or this phone's while it waits (no link yet), with the server's refusal if any. */
type Part = Omit<NoteRecording, "mimeType"> & { refused: string | null };
type Read = { status: TranscriptStatus; transcript: string | null };

const timeOf = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

/** "14:02" on the trip's clock. */
function clockOf(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const format = (zone: string) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  try {
    return format(timeZone);
  } catch {
    return format("America/Sao_Paulo");
  }
}

/** "Recording · 23 min · 14:02": minutes rounded up (at least one), from the take's first part. */
function takeLabel(parts: Part[], timeZone: string): string {
  const ms = parts.reduce((sum, p) => sum + (p.durationMs ?? 0), 0);
  const clock = clockOf(parts[0].recordedAt, timeZone);
  return `Recording · ${Math.max(1, Math.ceil(ms / 60_000))} min${clock ? ` · ${clock}` : ""}`;
}

/**
 * A take's parts' text joined in order, or "" if none is typed up. A part that failed, is still being typed up or
 * hasn't uploaded is marked in its place (numbered as its player is), so a reader sees the gap; a part with no
 * speech is left out.
 */
function transcriptOf(parts: Part[]): string {
  if (!parts.some((p) => p.status === "done" && (p.transcript ?? "").trim())) return "";
  return parts
    .map((p, i) => (p.status === "done" ? (p.transcript ?? "").trim() : p.status === "empty" ? "" : notTypedUp(i + 1)))
    .filter(Boolean)
    .join("\n\n");
}

/** The takes, oldest first, each with its parts in order. A part uploaded from here plays from the server. */
function takesOf(recordings: NoteRecording[], waiting: WaitingPart[]): { takeId: string; parts: Part[] }[] {
  const parts = new Map<string, Part>(recordings.map((r) => [r.id, { ...r, refused: null }]));
  for (const w of waiting) {
    if (parts.get(w.id)?.url) continue;
    parts.set(w.id, { id: w.id, takeId: w.takeId, part: w.part, url: null, durationMs: w.durationMs, recordedAt: w.recordedAt, transcript: null, status: "pending", refused: w.refused });
  }
  const takes = new Map<string, Part[]>();
  for (const p of parts.values()) takes.set(p.takeId, [...(takes.get(p.takeId) ?? []), p]);
  return [...takes]
    .map(([takeId, list]) => ({ takeId, parts: list.sort((a, b) => a.part - b.part) }))
    .sort((a, b) => timeOf(a.parts[0].recordedAt) - timeOf(b.parts[0].recordedAt));
}

// A note's recordings: one row per take ("Recording · 23 min · 14:02"), a player per part, each part's typing-up,
// and the take's transcript behind "Transcript". On the note screen (canEdit) it lists this phone's waiting parts
// too, and the author can remove a take.
export default function NoteRecordings({
  recordings,
  waiting,
  canEdit,
  canRetry,
  noteId,
  surface,
  timeZone,
  onChanged,
  onLinksExpired,
}: {
  recordings: NoteRecording[];
  /** This note's parts waiting on this phone. */
  waiting: WaitingPart[];
  /** The author, on the note screen: may remove a take. */
  canEdit: boolean;
  /** Staff, or the author: may ask for a part to be typed up again. */
  canRetry: boolean;
  noteId: string;
  surface: NotesSurface;
  /** The trip's clock, for when each take started. */
  timeZone: string;
  /** Something changed on the server: reload the notes. */
  onChanged: () => void;
  /** A part's link no longer plays (they expire after an hour): reload the notes with fresh links. */
  onLinksExpired?: () => void;
}) {
  const tone = TONES[surface];
  const [typing, setTyping] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, Read>>({});
  const [gone, setGone] = useState<string[]>([]);
  const [open, setOpen] = useState<string[]>([]);
  // The take being removed: its button says so while its parts leave the phone and the server is asked.
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Parts that asked for fresh links: once each, so a part that can't play doesn't reload the list for ever.
  const asked = useRef(new Set<string>());

  const takes = takesOf(recordings, waiting)
    .filter((t) => !gone.includes(t.takeId))
    .map((t) => ({
      ...t,
      parts: t.parts.map((p): Part => {
        if (typing.includes(p.id)) return { ...p, status: "pending" };
        const r = results[p.id];
        // A typing-up that finished here counts until a reload brings the server's newer word.
        return r && (p.status === "pending" || p.status === "failed") ? { ...p, ...r } : p;
      }),
    }));
  if (takes.length === 0) return error ? <Alert tone={tone} text={error} /> : null;

  async function retype(id: string) {
    setTyping((t) => [...t, id]);
    let result: Read = { status: "failed", transcript: null };
    try {
      const res = await fetch(`/api/visit-notes/recordings/${id}/transcribe`, { method: "POST" });
      if (res.ok) {
        const body = (await res.json()) as Partial<Read>;
        if (body.status && STATUSES.includes(body.status)) result = { status: body.status, transcript: body.transcript ?? null };
      }
    } catch {
      // No signal: shows as failed, with Try again.
    }
    setResults((r) => ({ ...r, [id]: result }));
    setTyping((t) => t.filter((x) => x !== id));
    onChanged();
  }

  // Its parts still on this phone go first, and an upload already under way (it took its parts before they were
  // dropped) ends; only then is the take deleted on the server, so nothing of it goes up after. That is asked even
  // for a take only on this phone, in case a part just went up. A note that isn't there has no take to delete.
  async function remove(takeId: string) {
    if (removing || !window.confirm(RECORDINGS_COPY.remove)) return;
    setError(null);
    setRemoving(takeId);
    try {
      const onServer = recordings.some((r) => r.takeId === takeId);
      const here = waiting.filter((w) => w.takeId === takeId);
      for (const w of here) await dropPart(w.id);
      if (here.length) await flushSettled();
      try {
        const res = await deleteRecordingTakeAction(noteId, takeId);
        if (!res.ok && res.error !== NOTE_GONE) return setError(res.error);
      } catch {
        // No signal, so nothing went up just now: a take known only here is gone already.
        if (onServer) return setError(RECORDINGS_COPY.offline);
      }
      setGone((g) => [...g, takeId]);
      onChanged();
    } finally {
      setRemoving(null);
    }
  }

  function linkFailed(id: string) {
    if (asked.current.has(id)) return;
    asked.current.add(id);
    onLinksExpired?.();
  }

  return (
    <div>
      <ul aria-label="Recordings" className="space-y-2">
        {takes.map((take, k) => {
          const n = take.parts.length;
          const text = transcriptOf(take.parts);
          const shown = open.includes(take.takeId);
          const busy = removing === take.takeId;
          return (
            <li key={take.takeId} className={`rounded-md border p-2 text-xs ${tone.line}`}>
              <div className="flex items-center justify-between gap-2">
                <p className={`font-medium ${tone.ink}`}>{takeLabel(take.parts, timeZone)}</p>
                {canEdit && (
                  <button
                    type="button"
                    aria-label={busy ? undefined : `Remove recording ${k + 1}`}
                    disabled={removing !== null}
                    onClick={() => void remove(take.takeId)}
                    className={`rounded-md px-2 py-1 underline-offset-2 hover:underline disabled:opacity-50 ${tone.dim} ${TAP}`}
                  >
                    {busy ? RECORDINGS_COPY.removing : "Remove"}
                  </button>
                )}
              </div>
              <div className="mt-1.5 space-y-2">
                {take.parts.map((p, i) => {
                  const name = n > 1 ? `Part ${i + 1} of ${n}` : null;
                  return (
                    <div key={p.id}>
                      {name && <p className={tone.dim}>{name}</p>}
                      {p.url ? (
                        // Nothing loads until it is played: a long meeting is many megabytes.
                        <audio
                          controls
                          preload="none"
                          src={p.url}
                          aria-label={name ?? "Recording"}
                          onLoadedMetadata={() => asked.current.delete(p.id)}
                          onError={() => linkFailed(p.id)}
                          className="mt-0.5 h-9 w-full"
                        />
                      ) : p.refused ? (
                        <div className="flex flex-wrap items-center gap-x-2">
                          <p className={tone.error}>{p.refused}</p>
                          <button type="button" onClick={() => void dropPart(p.id)} className={`rounded-md px-2 py-1 font-medium ${tone.secondary} ${TAP}`}>
                            {RECORDINGS_COPY.removeHere}
                          </button>
                        </div>
                      ) : (
                        <p className={tone.dim}>{RECORDINGS_COPY.uploading}</p>
                      )}
                      {p.url && <PartStatus status={p.status} tone={tone} canRetry={canRetry} onRetry={() => void retype(p.id)} />}
                    </div>
                  );
                })}
              </div>
              {text && (
                <div className="mt-1.5">
                  <button
                    type="button"
                    aria-expanded={shown}
                    onClick={() => setOpen((o) => (shown ? o.filter((x) => x !== take.takeId) : [...o, take.takeId]))}
                    className={`rounded-md py-1 font-medium underline-offset-2 hover:underline ${tone.ink2} ${TAP}`}
                  >
                    {RECORDINGS_COPY.transcript}
                  </button>
                  {shown && <p className={`mt-1 max-h-96 overflow-y-auto whitespace-pre-wrap break-words ${tone.ink2}`}>{text}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <Alert tone={tone} text={error} />}
    </div>
  );
}

function PartStatus({ status, tone, canRetry, onRetry }: { status: TranscriptStatus; tone: Tone; canRetry: boolean; onRetry: () => void }) {
  switch (status) {
    case "pending":
      return <p className={`mt-0.5 ${tone.dim}`} aria-live="polite">{RECORDINGS_COPY.typing}</p>;
    case "failed":
      return (
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
          <p className={tone.error}>{RECORDINGS_COPY.failed}</p>
          {canRetry && (
            <button type="button" onClick={onRetry} className={`rounded-md px-2 py-1 font-medium ${tone.secondary} ${TAP}`}>
              {RECORDINGS_COPY.retry}
            </button>
          )}
        </div>
      );
    case "empty":
      return <p className={`mt-0.5 ${tone.faint}`}>{RECORDINGS_COPY.empty}</p>;
    default:
      return null;
  }
}

function Alert({ tone, text }: { tone: Tone; text: string }) {
  return (
    <p role="alert" className={`mt-1 text-xs ${tone.error}`}>
      {text}
    </p>
  );
}

// "{n} note(s) and {m} recording(s) waiting to upload from this {device}" with Try again, counting recordings (takes),
// not parts, and the notes kept on this device (`notes`, given by the Notes section). A part the server refused for
// good never uploads: it shows with the server's reason and Remove from this phone instead.
export function WaitingNotice({ parts, notes = 0, surface, onRetry }: { parts: WaitingPart[]; notes?: number; surface: NotesSurface; onRetry: () => void }) {
  const tone = TONES[surface];
  const count = new Set(parts.filter((p) => !p.refused).map((p) => p.takeId)).size;
  const refused = new Map<string, { reason: string; ids: string[] }>();
  for (const p of parts) {
    if (!p.refused) continue;
    const take = refused.get(p.takeId) ?? { reason: p.refused, ids: [] };
    take.ids.push(p.id);
    refused.set(p.takeId, take);
  }
  if (count === 0 && notes === 0 && refused.size === 0) return null;
  return (
    <div className="space-y-1 text-xs">
      {(count > 0 || notes > 0) && (
        <div className="flex flex-wrap items-center gap-x-2">
          <p role="status" className={tone.dim}>
            {waitingText(count, notes)}
          </p>
          <button type="button" onClick={onRetry} className={`rounded-md px-2 py-1 font-medium ${tone.secondary} ${TAP}`}>
            {RECORDINGS_COPY.retry}
          </button>
        </div>
      )}
      {[...refused].map(([takeId, take]) => (
        <div key={takeId} className="flex flex-wrap items-center gap-x-2">
          <p className={tone.error}>{take.reason}</p>
          <button
            type="button"
            onClick={() => void Promise.all(take.ids.map((id) => dropPart(id)))}
            className={`rounded-md px-2 py-1 font-medium ${tone.secondary} ${TAP}`}
          >
            {RECORDINGS_COPY.removeHere}
          </button>
        </div>
      ))}
    </div>
  );
}
