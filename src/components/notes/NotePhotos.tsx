"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { deletePhotoAction, photoUploadsAction, setTranscriptAction } from "@/app/trips/[key]/note-actions";
import { resizeToJpeg } from "@/lib/notes/resize";
import { uploadNotePhoto } from "@/lib/notes/upload";
import type { NotePhoto, TranscriptStatus } from "@/lib/notes/types";
import { NO_ZOOM, TAP, TONES, type NotesSurface, type Tone } from "./tone";

const MAX_PHOTOS = 10;
const STATUSES: TranscriptStatus[] = ["pending", "done", "failed", "empty"];
/** Storage's upload takes no abort signal, and a dead connection can hang for minutes: after this, it has failed. */
export const UPLOAD_TIMEOUT_MS = 60_000;

function withinTime(work: Promise<void>, ms = UPLOAD_TIMEOUT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("UPLOAD_TIMEOUT")), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export const COPY = {
  add: "Add photos",
  reading: "Reading…",
  failed: "Couldn't read this photo",
  retry: "Try again",
  empty: "No text in this photo",
  limit: "Up to 10 photos per note.",
  noSignal: "No signal? The photo didn't upload. Your text is still here — try again.",
  notAPhoto: "That file isn't a photo this browser can open.",
  offline: "No signal? That didn't go through. Try again.",
  generic: "Something went wrong. Try again, or reload the page.",
};

type Read = { status: TranscriptStatus; transcript: string | null };

const blobUrl = (blob: Blob) => (typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : null);

// A note's photos: thumbnails that open larger, Claude's typed text under each, and (for the author, in the
// composer) Add photos, Remove and editable text. Each photo is resized, uploaded straight to Storage, then read.
// The note screen opens the picker from its own bottom bar (pickerRef), and hides Add photos (hideAdd).
export default function NotePhotos({
  noteId,
  photos,
  canEdit,
  canRetry,
  surface,
  ensureNoteId,
  onChanged,
  onBusyChange,
  onLinksExpired,
  hideAdd = false,
  pickerRef,
}: {
  noteId: string | null;
  photos: NotePhoto[];
  /** The author, in the composer: add and remove photos, and correct their text. */
  canEdit: boolean;
  /** Staff, or the author: may ask Claude to read a photo again. */
  canRetry: boolean;
  surface: NotesSurface;
  /** For a note not saved yet: saves it and gives its id, or null (and shows why) if it can't. */
  ensureNoteId?: () => Promise<string | null>;
  /** Something changed on the server: reload the notes. */
  onChanged: () => void;
  /** A batch of photos started (true) or ended (false): the composer holds Save and Cancel meanwhile. */
  onBusyChange?: (busy: boolean) => void;
  /** A photo's link no longer loads (they expire after an hour): reload the notes with fresh links. */
  onLinksExpired?: () => void;
  /** No Add photos button (nor its Uploading…): the picker opens from outside, through pickerRef. */
  hideAdd?: boolean;
  /** Opens the camera or library, as Add photos does; nothing while photos are going up or the note is full. */
  pickerRef?: Ref<{ open(): void }>;
}) {
  const tone = TONES[surface];
  const [added, setAdded] = useState<NotePhoto[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [reading, setReading] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, Read>>({});
  const [busy, setBusy] = useState(false);
  const [cut, setCut] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // The photo in the larger view, and the thumbnail that opened it (focus goes back there).
  const [viewing, setViewing] = useState<{ id: string; from: HTMLElement } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const objectUrls = useRef<string[]>([]);
  const mounted = useRef(false);
  const closeViewer = useCallback(() => setViewing(null), []);
  // Links that failed to load here, and the photos that asked for fresh links since one of theirs last loaded.
  const [broken, setBroken] = useState<string[]>([]);
  const asked = useRef(new Set<string>());

  // Closed mid-batch (the popover, a page change): the loop stops after the photo in flight, and the previews go.
  useEffect(() => {
    mounted.current = true;
    const urls = objectUrls.current;
    return () => {
      mounted.current = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.length = 0;
    };
  }, []);

  // The server's photos win; photos uploaded here show until the server has them, then theirs replace them.
  const known = new Set(photos.map((p) => p.id));
  const shown = [...photos, ...added.filter((p) => !known.has(p.id))]
    .filter((p) => !gone.includes(p.id))
    .map((p): NotePhoto => {
      if (reading.includes(p.id)) return { ...p, status: "pending" };
      const r = results[p.id];
      // A read that finished here counts until a reload brings the server's newer word.
      return r && (p.status === "pending" || p.status === "failed") ? { ...p, ...r } : p;
    });
  const full = shown.length >= MAX_PHOTOS;
  const canAdd = canEdit && (noteId !== null || !!ensureNoteId);
  useImperativeHandle(
    pickerRef,
    () => ({
      open: () => {
        if (canAdd && !full && !busy) input.current?.click();
      },
    }),
    [canAdd, full, busy],
  );

  const usable = (link: string | null) => (link && !broken.includes(link) ? link : null);
  // A card shows the thumbnail, or the photo itself if there is none or it failed.
  const cardLink = (p: NotePhoto) => usable(p.thumbUrl) ?? usable(p.url);
  // A link that doesn't load: an expired link or a missing object. Once the photo itself can't be shown, fresh
  // links are asked for, once a photo until one of its links loads, so a photo that is really gone can't loop.
  function linkFailed(p: NotePhoto, link: string) {
    setBroken((b) => (b.includes(link) ? b : [...b, link]));
    const photoGone = link === p.url || !usable(p.url);
    if (photoGone && !asked.current.has(p.id)) {
      asked.current.add(p.id);
      onLinksExpired?.();
    }
  }
  const linkLoaded = (p: NotePhoto) => asked.current.delete(p.id);

  async function read(photoId: string) {
    setReading((r) => [...r, photoId]);
    let result: Read = { status: "failed", transcript: null };
    try {
      const res = await fetch(`/api/visit-notes/photos/${photoId}/read`, { method: "POST" });
      if (res.ok) {
        const body = (await res.json()) as Partial<Read>;
        if (body.status && STATUSES.includes(body.status)) result = { status: body.status, transcript: body.transcript ?? null };
      }
    } catch {
      // No signal: shows as failed, with Try again.
    }
    setResults((r) => ({ ...r, [photoId]: result }));
    setReading((r) => r.filter((id) => id !== photoId));
    onChanged();
  }

  async function addFiles(files: File[]) {
    if (working.current || files.length === 0) return;
    working.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setMessage(null);
    const room = MAX_PHOTOS - shown.length;
    setCut(files.length > room);
    let changed = false;
    try {
      const batch = files.slice(0, Math.max(0, room));
      if (batch.length === 0) return;
      const id = noteId ?? (ensureNoteId ? await ensureNoteId() : null);
      if (!id) return;
      for (const file of batch) {
        if (!mounted.current) break;
        let photo: Awaited<ReturnType<typeof resizeToJpeg>>;
        try {
          photo = await resizeToJpeg(file);
        } catch {
          setMessage(COPY.notAPhoto);
          continue;
        }
        // Closed while resizing: no row for a photo that won't be sent.
        if (!mounted.current) break;
        let slots: Awaited<ReturnType<typeof photoUploadsAction>>;
        try {
          slots = await photoUploadsAction(id, [{ width: photo.width, height: photo.height }]);
        } catch {
          setMessage(COPY.noSignal);
          break;
        }
        if (!slots.ok || !slots.value?.length) {
          setMessage(slots.ok ? COPY.generic : slots.error);
          break;
        }
        const slot = slots.value[0];
        changed = true;
        try {
          await withinTime(uploadNotePhoto(slot.path, slot.token, photo.blob));
        } catch {
          // No signal, or none for 60 seconds. No "pending" row left behind for a photo that never arrived. The
          // note's text stays in the composer.
          await deletePhotoAction(slot.photoId).catch(() => undefined);
          setMessage(COPY.noSignal);
          break;
        }
        // Then its thumbnail. Without one the cards show the photo itself, so a failure here fails nothing.
        if (photo.thumb && slot.thumb) {
          await withinTime(uploadNotePhoto(slot.thumb.path, slot.thumb.token, photo.thumb)).catch(() => undefined);
        }
        // The upload in flight always finishes, so its file and row match; it is read even if this has closed.
        if (mounted.current) {
          const url = blobUrl(photo.blob);
          if (url) objectUrls.current.push(url);
          setAdded((a) => [...a, { id: slot.photoId, url, thumbUrl: null, width: photo.width, height: photo.height, transcript: null, status: "pending" }]);
        }
        void read(slot.photoId);
      }
    } finally {
      working.current = false;
      setBusy(false);
      onBusyChange?.(false);
      if (changed) onChanged();
    }
  }

  async function remove(photo: NotePhoto) {
    if (!window.confirm("Remove this photo?")) return;
    setMessage(null);
    try {
      const res = await deletePhotoAction(photo.id);
      if (!res.ok) return setMessage(res.error);
    } catch {
      return setMessage(COPY.offline);
    }
    setGone((g) => [...g, photo.id]);
    if (viewing?.id === photo.id) closeViewer();
    onChanged();
  }

  const open = viewing ? shown.findIndex((p) => p.id === viewing.id) : -1;

  return (
    <div className="mt-2">
      {shown.length > 0 && (
        <ul className="space-y-2">
          {shown.map((p, i) => (
            <li key={p.id} className="flex gap-2.5">
              <button
                type="button"
                aria-label={`Open photo ${i + 1}`}
                onClick={(e) => setViewing({ id: p.id, from: e.currentTarget })}
                className={`grid h-20 w-20 flex-none place-items-center overflow-hidden rounded-md border ${tone.line} ${tone.panel}`}
              >
                {cardLink(p) ? (
                  // Signed Storage links that expire: a plain img, not next/image. Lazy: a trip's photos load as
                  // they scroll into view.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={cardLink(p)!}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onLoad={() => linkLoaded(p)}
                    onError={() => linkFailed(p, cardLink(p)!)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className={`text-[11px] ${tone.faint}`}>Photo {i + 1}</span>
                )}
              </button>
              <div className="min-w-0 flex-1 text-xs">
                <PhotoText photo={p} n={i + 1} tone={tone} canEdit={canEdit} canRetry={canRetry} onRetry={() => void read(p.id)} onSaved={onChanged} />
                {canEdit && (
                  <button
                    type="button"
                    aria-label={`Remove photo ${i + 1}`}
                    onClick={() => void remove(p)}
                    className={`mt-1 text-xs underline-offset-2 hover:underline ${tone.dim} ${TAP}`}
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canAdd && (
        <div className={hideAdd ? "contents" : "mt-2 flex flex-wrap items-center gap-x-3 gap-y-1"}>
          {!hideAdd && (
            <button
              type="button"
              disabled={full || busy}
              onClick={() => input.current?.click()}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${tone.secondary} ${TAP}`}
            >
              <CameraIcon />
              {COPY.add}
            </button>
          )}
          {busy && !hideAdd && <span className={`text-xs ${tone.dim}`} aria-live="polite">Uploading…</span>}
          {/* image/* lets a phone offer the camera as well as the library. */}
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void addFiles(files);
            }}
          />
        </div>
      )}
      {canEdit && (full || cut) && <p className={`mt-1 text-xs ${tone.dim}`}>{COPY.limit}</p>}
      {message && !(message === COPY.limit && (full || cut)) && (
        <p role="alert" className={`mt-1 text-xs ${tone.error}`}>
          {message}
        </p>
      )}

      {open >= 0 && (
        <PhotoViewer
          link={usable(shown[open].url)}
          n={open + 1}
          onClose={closeViewer}
          returnTo={viewing?.from ?? null}
          onLoad={() => linkLoaded(shown[open])}
          onError={(link) => linkFailed(shown[open], link)}
        />
      )}
    </div>
  );
}

export function CameraIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

function PhotoText({ photo, n, tone, canEdit, canRetry, onRetry, onSaved }: {
  photo: NotePhoto; n: number; tone: Tone; canEdit: boolean; canRetry: boolean; onRetry: () => void; onSaved: () => void;
}) {
  switch (photo.status) {
    case "pending":
      return <p className={tone.dim} aria-live="polite">{COPY.reading}</p>;
    case "failed":
      return (
        <div className="flex flex-wrap items-center gap-x-2">
          <p className={tone.error}>{COPY.failed}</p>
          {canRetry && (
            <button type="button" onClick={onRetry} className={`rounded-md px-2 py-1 text-xs font-medium ${tone.secondary} ${TAP}`}>
              {COPY.retry}
            </button>
          )}
        </div>
      );
    case "empty":
      return <p className={tone.faint}>{COPY.empty}</p>;
    default:
      if (photo.transcript === null) return null;
      return canEdit ? (
        // Remounts when the server's text changes (a re-read, or the saved and trimmed text).
        <TranscriptField key={photo.transcript} photoId={photo.id} n={n} text={photo.transcript} tone={tone} onSaved={onSaved} />
      ) : (
        <p className={`max-h-48 overflow-y-auto whitespace-pre-wrap break-words ${tone.ink2}`}>{photo.transcript}</p>
      );
  }
}

function TranscriptField({ photoId, n, text, tone, onSaved }: { photoId: string; n: number; text: string; tone: Tone; onSaved: () => void }) {
  const [value, setValue] = useState(text);
  const [saved, setSaved] = useState(text);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setError(null);
    try {
      const res = await setTranscriptAction(photoId, value);
      if (!res.ok) setError(res.error);
      else {
        setSaved(value);
        onSaved();
      }
    } catch {
      setError(COPY.offline);
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <textarea
        aria-label={`Text of photo ${n}`}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={4}
        className={`block w-full rounded-md border px-2 py-1.5 text-xs leading-relaxed ${tone.field} ${NO_ZOOM}`}
      />
      {value !== saved && (
        <button
          type="button"
          disabled={pending}
          onClick={() => void save()}
          className={`mt-1 rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-60 ${tone.primary} ${TAP}`}
        >
          {pending ? "Saving…" : "Save text"}
        </button>
      )}
      {error && <p role="alert" className={`mt-1 ${tone.error}`}>{error}</p>}
    </div>
  );
}

// On the page body, so a popover or card that clips or transforms can't trap it, and above the note screen (z-70).
// Focus moves in once, when it opens (not on every reload of the list), and goes back to the thumbnail that opened it.
function PhotoViewer({ link, n, onClose, returnTo, onLoad, onError }: {
  /** The photo itself; null while it can't be shown. */
  link: string | null;
  n: number;
  onClose: () => void;
  returnTo: HTMLElement | null;
  onLoad: () => void;
  onError: (link: string) => void;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      returnTo?.focus();
    };
  }, [onClose, returnTo]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Photo ${n}`} className="fixed inset-0 z-[80] flex flex-col bg-black/90 p-2" onClick={onClose}>
      <div className="flex justify-end">
        <button ref={close} type="button" onClick={onClose} className="rounded-md px-3 py-2 text-sm font-medium text-white [@media(hover:none)]:min-h-11">
          Close
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center">
        {link ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={link}
            alt={`Photo ${n}`}
            onLoad={onLoad}
            onError={() => onError(link)}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <p className="text-sm text-white">This photo can&apos;t be shown right now.</p>
        )}
      </div>
    </div>,
    document.body,
  );
}
