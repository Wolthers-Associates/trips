# Notes: full screen, recording and transcripts — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visit's note opens full screen on every device. On that screen you can record the meeting, the audio waits on the phone until it uploads, and each recording is typed up by Gemini.

**Architecture:** A new note gets its UUID on the phone, so a recording made with no signal already has the note it belongs to. Recording parts (at most 5 minutes each) go to IndexedDB, upload to a private Storage bucket through signed upload links, and are typed up by a server route that sends them to Gemini. The full-screen screen is a portal dialog that wraps the existing composer.

**Tech Stack:** Next 16 App Router, React 19, Tailwind 4, Supabase (service-role admin client, Storage signed uploads), `@google/genai` 3.7.0 (`interactions.create`), `MediaRecorder`, IndexedDB; vitest 4, Testing Library, jsdom, `fake-indexeddb` 6.2.9.

**Spec:** [`../specs/2026-12-06-notes-full-screen-and-recording-design.md`](../specs/2026-12-06-notes-full-screen-and-recording-design.md). It builds on [`../specs/2026-12-04-meeting-notes-design.md`](../specs/2026-12-04-meeting-notes-design.md), which is already built.

## Global Constraints

- Branch `feat/trip-planner`. Commit after each task. Never push. Never `git stash`. Never `git add -A` or `git add .`: add files by name. Never commit `.impeccable/`.
- Every commit message ends with a blank line and then `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never read or grep `.env*` files. Never run SQL against any database. The SQL file is for Daniel to paste.
- Keep every file under about 2,000 lines. New pieces go in their own files, not inline in `NoteComposer`, `VisitNotes` or the pages.
- Companies show as `fantasy_name ?? name` (`companyDisplayName`), never the legal name.
- Touch screens: tap targets use `TAP` and fields use `NO_ZOOM`, both from `src/components/notes/tone.ts`. Colours come from `TONES[surface]`, never hard-coded.
- Copy is exactly as written in the spec and in this plan. Use curly apostrophes in UI copy where the file already does; otherwise straight ones are fine.
- Limits:
  - parts of at most **300,000 ms**;
  - at most **60 parts** per note;
  - at most **25 MB** per stored file;
  - parts over **14 MB** are not sent to Gemini;
  - a `pending` transcript counts as `failed` after **10 minutes**;
  - an upload has failed after **180,000 ms**;
  - while anything waits, retry every **30,000 ms**;
  - record at **64,000 bit/s**.
- Gemini: model `gemini-4-hydrogen`, env `GEMINI_API_KEY`, and the instructions copied verbatim from the spec's "Instructions to Gemini".
- Bucket `visit-note-audio`. Stored base types `audio/mp4` (`.m4a`), `audio/webm` (`.webm`) and `audio/ogg` (`.ogg`). Gemini gets `audio/m4a`, `audio/webm` or `audio/ogg`.
- Commands: one file `npx vitest run <path>`; everything `npx vitest run`; types `npx tsc --noEmit`.

## Review Focus

1. **A phone locked mid-take.** iPhone hides the page and the microphone stops. The part recorded so far must be saved, and the person told. Pinned in Task 3: `recorder: page hidden saves the part and stops with "hidden"`.
2. **A whole meeting with no signal, uploaded hours later from another page.** The parts create the note. The text saved later must land in the same note, not a second one. Pinned in Task 1 (`recordingUploadAction creates the note…`, `saveVisitNoteAction with newId updates the note recordings created`) and Task 4 (`continue reuses the planned id`).
3. **A part the server will never take** (the note was deleted on another device, or the note is full). It must not be retried for ever. It shows with Remove. Pinned in Task 3: `flushQueue marks a refused part and skips it next time`.
4. **Two flushers at once** (the note screen and the Notes section, or two tabs). The same part must not upload twice in a way that breaks: one flush at a time per tab, and the server reuses a part's row. Pinned in Task 3 (`flushQueue runs one flush at a time`) and Task 1 (`recordingUploadAction for a part already there reuses its row`).
5. **Another person signs in on the same phone.** They never upload, see or remove the first person's waiting parts. Pinned in Task 3: `waitingParts and flushQueue only touch the owner's parts`.
6. **Save or Close while recording.** The take stops and keeps its last part first. Pinned in Task 5: `Save while recording stops the take first`.

---

### Task 1: Recordings data, and server actions that accept phone-chosen ids

**Files:**
- Create:
  - `supabase/migrations/20261207_visit_note_recordings.sql`
  - `src/lib/notes/audio-format.ts` (client-safe)
  - `src/lib/notes/audio-format.test.ts`
  - `src/lib/notes/recordings.ts` (server-only)
  - `src/lib/notes/note-rows.ts` (server-only)
  - `src/app/trips/[key]/recording-actions.ts`
  - `src/app/trips/[key]/recording-actions.test.ts`
- Modify:
  - `src/lib/notes/types.ts`
  - `src/lib/notes/load.ts`
  - `src/lib/notes/load.test.ts`
  - `src/app/trips/[key]/note-actions.ts`
  - `src/app/trips/[key]/note-actions.test.ts`
  - `src/app/trips/[key]/action-helpers.ts` (MESSAGES)
  - `src/test/fake-admin.ts` (only if a Storage call needs a stub it lacks)

**Interfaces:**
- Produces in `types.ts`:
  ```ts
  export interface NoteRecording { id: string; takeId: string; part: number; url: string | null; mimeType: string; durationMs: number | null; recordedAt: string; transcript: string | null; status: TranscriptStatus }
  // VisitNote gains: recordings: NoteRecording[]
  ```
- Produces in `audio-format.ts`:
  ```ts
  export type AudioBase = "audio/mp4" | "audio/webm" | "audio/ogg";
  export const RECORDER_TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"] as const;
  export function pickRecorderType(isSupported: (type: string) => boolean): string | null; // first supported in RECORDER_TYPES
  export function baseAudioType(mime: string): AudioBase | null; // strips parameters, case-insensitive; "audio/x-m4a" → "audio/mp4"
  export function audioExtension(base: AudioBase): "m4a" | "webm" | "ogg";
  export function geminiAudioType(base: AudioBase): "audio/m4a" | "audio/webm" | "audio/ogg";
  export const MAX_PARTS = 60; export const PART_MS = 300_000; export const MAX_AUDIO_BYTES = 25 * 1024 * 1024; export const MAX_TRANSCRIBE_BYTES = 14 * 1024 * 1024;
  ```
- Produces in `recordings.ts`:
  - `AUDIO_BUCKET = "visit-note-audio"`;
  - `removeAudioObjects(paths: string[]): Promise<void>`, which throws on a Storage error;
  - `signAudioUrls(paths: string[]): Promise<Map<string, string>>`, signing for one hour;
  - `downloadAudio(path: string): Promise<Uint8Array>`.

  They have the same shapes as their counterparts in `photos.ts`.
- Produces in `note-rows.ts`:
  - `insertNoteRow(item: { id: string; trip_id: string; company_id: string; day: string; title: string }, reader: NoteReader, fields: { id?: string; content: NoteDoc; text: string; template: string | null; share: boolean }): Promise<string>` returns the id. It takes the insert that `saveVisitNoteAction` does today.
  - `noteHasMedia(noteId: string): Promise<boolean>`: photos or recordings.
- Produces in `recording-actions.ts` (`"use server"`):
  ```ts
  export type PartMeta = { id: string; takeId: string; part: number; mimeType: string; durationMs: number; recordedAt: string; sizeBytes: number };
  export async function recordingUploadAction(itemId: string, noteId: string, meta: PartMeta): Promise<ActionResult<{ path: string; token: string }>>;
  export async function deleteRecordingTakeAction(noteId: string, takeId: string): Promise<ActionResult>;
  ```
- Changes `saveVisitNoteAction(itemId, input)`: `input` gains `newId?: string`.
- New MESSAGES:
  - `TOO_MANY_RECORDINGS: "This note has 5 hours of recordings. Start a new note to record more."`
  - `BAD_RECORDING: "That recording can't be saved. Try again."`

  `EMPTY_NOTE` becomes `"Write something, or add a photo or a recording."`

- [ ] **Step 1: Write the SQL file** exactly as the spec's "Data" section describes. Follow the layout of `20261206_company_visit_notes.sql`: `begin`, `create table if not exists`, index, RLS on, revoke from anon and authenticated, bucket insert … `on conflict (id) do update`, `commit`, `notify pgrst, 'reload schema';`.
  - Table constraints:
    - `transcript_status in ('pending','done','failed','empty')`;
    - `part >= 1`.
  - Bucket:
    - `file_size_limit` 26214400;
    - `allowed_mime_types` `array['audio/mp4','audio/webm','audio/ogg']`.

- [ ] **Step 2: Write failing tests for `audio-format.ts`:**
  - `pickRecorderType` returns `"audio/mp4"` when everything is supported;
  - it returns `"audio/webm;codecs=opus"` when mp4 isn't;
  - it returns `null` when nothing is;
  - `baseAudioType("audio/webm;codecs=opus")` is `"audio/webm"`;
  - `baseAudioType("audio/MP4")` is `"audio/mp4"`;
  - `baseAudioType("audio/x-m4a")` is `"audio/mp4"`;
  - `baseAudioType("video/mp4")` is `null`;
  - `geminiAudioType("audio/mp4")` is `"audio/m4a"`;
  - `audioExtension("audio/ogg")` is `"ogg"`.

  Run them and see them fail, then implement and see them pass.

- [ ] **Step 3: Write failing action tests** in `recording-actions.test.ts`, with the existing `fakeAdmin` and viewer mocks. Copy the setup from `note-actions.test.ts`.
  - `recordingUploadAction creates the note when it isn't there yet`: there is no note row. An insert into `company_visit_notes` has `id` = noteId, `body_text` `""` and the visit's company. An insert into `company_visit_note_recordings` has `storage_path` `${noteId}/${partId}.m4a`, `mime_type` `"audio/mp4"` and `transcript_status` `"pending"`. `createSignedUploadUrl` is called on bucket `visit-note-audio` with that path and `{ upsert: true }`. It returns `{ path, token }`.
  - `recordingUploadAction for a part already there reuses its row`: there is no second recordings insert, and a token is still returned.
  - `recordingUploadAction refuses a note on another visit` returns `NOTE_NOT_FOUND`, and `…someone else's note` returns `NOT_NOTE_AUTHOR`.
  - `recordingUploadAction refuses the 61st part` returns `TOO_MANY_RECORDINGS`.
  - `recordingUploadAction refuses bad parts` returns `BAD_RECORDING` for each of:
    - a non-UUID id or takeId;
    - part 0;
    - `mimeType` `"video/mp4"`;
    - `sizeBytes` over 25 MB;
    - `durationMs` over 330,000;
    - an unparseable `recordedAt`.
  - `deleteRecordingTakeAction removes the take's files, then its rows`: Storage `remove` is called before the delete; only the author can do it.

- [ ] **Step 4: Write failing tests in `note-actions.test.ts`:**
  - `saveVisitNoteAction with newId creates the note with that id`;
  - `saveVisitNoteAction with newId updates the note recordings created` (a row with that id exists for the same item and author: an update, no insert);
  - `saveVisitNoteAction with newId refuses another visit's note` returns `NOTE_NOT_FOUND`;
  - `saving an empty note is allowed when it has recordings`;
  - `deleteVisitNoteAction removes recordings from Storage too`: `remove` on `visit-note-audio` with the recordings' paths.

- [ ] **Step 5: Write failing tests in `load.test.ts`:**
  - `notesForItems lists each note's recordings, signed, oldest first`;
  - `a recording pending for over 10 minutes is failed`;
  - `a recording not in Storage yet has url null`. A path the signing leaves out gets `url: null`.

- [ ] **Step 6: Implement it** in `audio-format.ts`, `recordings.ts`, `note-rows.ts`, `recording-actions.ts`, then the changes to `note-actions.ts` and `load.ts`. Run the four test files until they pass.
  - Validate UUIDs with a shared regex.
  - `recordingUploadAction` checks the visit the same way `saveVisitNoteAction` does (a visit with a company, and `canWriteOnTrip`).

- [ ] **Step 7: Check the rest.** Run `npx vitest run` and `npx tsc --noEmit`. Both are clean, apart from any existing test that now needs `recordings: []` in a `VisitNote` fixture: add it.

- [ ] **Step 8: Commit** `feat(notes): recordings table and bucket; notes take an id chosen on the phone`.

### Task 2: Gemini types up each recording part

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install @google/genai@3.7.0`), `src/lib/notes/transcribe.ts` (export the `Transcription` type only)
- Create:
  - `src/lib/notes/transcribe-audio.ts`
  - `src/lib/notes/transcribe-audio.test.ts`
  - `src/app/api/visit-notes/recordings/[id]/transcribe/route.ts`
  - `src/app/api/visit-notes/recordings/[id]/transcribe/route.test.ts`

**Interfaces:**
- Consumes: `downloadAudio`, `baseAudioType`, `geminiAudioType` and `MAX_TRANSCRIBE_BYTES` from Task 1, and `Transcription` from `transcribe.ts`.
- Produces: `transcribeAudio(audio: Uint8Array, mimeType: string): Promise<Transcription>` (server-only). It never throws. The route `POST /api/visit-notes/recordings/{id}/transcribe` answers `{ status, transcript }`. It returns 401 without a reader, 404 for an unknown part, 403 for someone who is neither staff nor the author, and 500 with `{ error: "Could not type up the recording" }`.

- [ ] **Step 1: Install the SDK.** Run `npm install @google/genai@3.7.0`. Check `node_modules/@google/genai/dist/genai.d.ts` for `interactions.create` and `output_text` before writing code.
- [ ] **Step 2: Write failing tests for `transcribeAudio`.** Mock `@google/genai` with `vi.mock`, using a `GoogleGenAI` class whose `interactions.create` is a spy.
  - `sends the audio inline to gemini-4-hydrogen with the spec's instructions`: the call has `model: "gemini-4-hydrogen"`, and its input has a text item equal to the spec's exact copy and `{ type: "audio", data: <base64>, mime_type: "audio/m4a" }` for an `audio/mp4` part.
  - `returns done with the trimmed text`.
  - `returns empty for [[EMPTY]]`.
  - `returns failed without GEMINI_API_KEY`, and does not call create.
  - `returns failed when Gemini throws`.
  - `returns failed for a type Gemini can't take` (`video/mp4`).
- [ ] **Step 3: Implement `transcribeAudio`.** Read `process.env.GEMINI_API_KEY` at call time. Construct `new GoogleGenAI({ apiKey })`. Call `client.interactions.create({ model, input: [...] })` and read `output_text`. Log failures with `console.error("Recording transcript: …")`.
- [ ] **Step 4: Write failing route tests.** Copy the setup from `src/app/api/visit-notes/photos/[id]/read/route.test.ts`.
  - `types up a part and saves the text` (status `done`, and the row is updated with transcript and status);
  - `a part over 14 MB fails without calling Gemini`;
  - `a download failure saves failed`;
  - `401 / 404 / 403` as above;
  - `staff may type up anyone's part`.
- [ ] **Step 5: Implement the route,** with `export const maxDuration = 300;`. Read the part row (`id, note_id, storage_path, mime_type`), then the note (`id, trip_id, author_profile_id, author_email`). The access rule is the photos route's. Download, check the size, transcribe, save `{ transcript: done ? text : null, transcript_status: status }`.
- [ ] **Step 6: Run the two test files, then `npx vitest run` and `npx tsc --noEmit`.** Expect all to pass.
- [ ] **Step 7: Commit** `feat(notes): Gemini types up each recording`.

### Task 3: The recorder and the waiting queue (browser libraries)

**Files:**
- Modify: `package.json`, `package-lock.json` (`npm install -D fake-indexeddb@6.2.9`), `src/lib/notes/upload.ts`
- Create:
  - `src/lib/notes/recorder.ts`
  - `src/lib/notes/recorder.test.ts`
  - `src/lib/notes/recording-queue.ts`
  - `src/lib/notes/recording-queue.test.ts`

**Interfaces:**
- Consumes: `recordingUploadAction` and `PartMeta` (Task 1), and `pickRecorderType`, `baseAudioType` and `PART_MS` (Task 1).
- Produces in `upload.ts`: `uploadNoteAudio(path: string, token: string, blob: Blob, contentType: AudioBase): Promise<void>`. It uses bucket `visit-note-audio` and `uploadToSignedUrl` with `{ contentType, upsert: true }`.
- Produces in `recorder.ts`:
  ```ts
  export interface RecordedPart { takeId: string; part: number; blob: Blob; mimeType: string; durationMs: number; recordedAt: string }
  export type StopReason = "stopped" | "hidden" | "error";
  export class RecorderError extends Error { constructor(readonly code: "unsupported" | "denied" | "failed") }
  export interface Take { readonly takeId: string; readonly startedAt: number; stop(): Promise<void> }
  export async function startTake(opts: { onPart: (p: RecordedPart) => void; onStopped: (reason: StopReason) => void; partMs?: number }): Promise<Take>;
  ```
  It calls `getUserMedia({ audio: true })` and `new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64_000 })`. On rollover it stops the current recorder and starts a new one on the same stream every `partMs` (default `PART_MS`). It asks for a screen wake lock where `navigator.wakeLock` exists and releases it on stop. When `document.visibilityState` becomes `hidden` it stops with `"hidden"`; a track `ended` stops with `"error"`. `stop()` resolves after the last `onPart`. It releases the microphone tracks on every stop. A permission error (`NotAllowedError`) becomes `RecorderError("denied")`. No `MediaRecorder`, or no supported type, becomes `"unsupported"`.
- Produces in `recording-queue.ts`:
  ```ts
  export interface WaitingPart extends PartMeta { owner: string; itemId: string; noteId: string; blob: Blob; refused: string | null }
  export async function keepPart(part: Omit<WaitingPart, "refused">): Promise<void>;
  export async function waitingParts(owner: string, filter?: { itemId?: string; noteId?: string }): Promise<WaitingPart[]>; // oldest recordedAt first
  export async function dropPart(id: string): Promise<void>;
  export async function dropNoteParts(owner: string, noteId: string): Promise<void>;
  export function subscribeQueue(onChange: () => void): () => void; // window event "trips:recordings-changed"
  export async function flushQueue(owner: string): Promise<{ uploaded: number; waiting: number }>;
  export const UPLOAD_TIMEOUT_MS = 180_000;
  ```
  IndexedDB database `trips-recordings`, version 1, store `parts` (keyPath `id`), index `owner`. Every call is guarded, as `drafts.ts` is: if IndexedDB can't be opened, `keepPart` throws `new Error("NO_STORAGE")` so the caller can say so, and reads return `[]`.

  `flushQueue` runs one at a time per tab: a second call while one runs gets the same promise. For each of the owner's parts not refused, in order:
  1. `recordingUploadAction(part.itemId, part.noteId, meta)`.
  2. If the result is not ok: store `refused = error` and go on to the next part.
  3. Otherwise `uploadNoteAudio`, within `UPLOAD_TIMEOUT_MS`.
  4. On success: `dropPart`, then `fetch("/api/visit-notes/recordings/{id}/transcribe", { method: "POST" })`, not awaited.
  5. A thrown error (no signal, or a timeout) stops this flush and keeps every part left.

- [ ] **Step 1: Install fake-indexeddb.** Run `npm install -D fake-indexeddb@6.2.9`. Use `import "fake-indexeddb/auto"` at the top of the queue test, and reset with `new IDBFactory()` between tests.
- [ ] **Step 2: Write failing queue tests.** Mock `@/app/trips/[key]/recording-actions` and `@/lib/notes/upload`, and stub `fetch`.
  - `keepPart then waitingParts returns it, oldest first`.
  - `waitingParts and flushQueue only touch the owner's parts`.
  - `waitingParts filters by itemId and noteId`.
  - `flushQueue uploads, drops the part and asks for its transcript`. The upload gets the content type `baseAudioType(mimeType)`. `fetch` is called with the transcribe URL.
  - `flushQueue keeps parts when the upload throws, and stops`.
  - `flushQueue marks a refused part and skips it next time`. The action returns `{ ok: false, error: "That note is no longer there. Reload the page." }`, so `refused` is set. The next flush doesn't call the action for it.
  - `flushQueue runs one flush at a time`: two calls cause one action call per part.
  - `dropNoteParts drops only that note's parts`.
  - `subscribeQueue hears keep and drop`.
- [ ] **Step 3: Implement `recording-queue.ts` and `uploadNoteAudio`.** Run the tests until they pass.
- [ ] **Step 4: Write failing recorder tests.** Use fake `MediaRecorder` and `getUserMedia`: a class that records `start`/`stop` and fires `dataavailable`, then `stop`, with a `Blob`. Use `vi.useFakeTimers()`.
  - `recorder: picks audio/mp4 when the browser makes it, at 64 kbit/s`.
  - `recorder: rolls over to a new part every partMs`: after 2.5 × partMs and a stop there are three parts numbered 1–3, with the same takeId.
  - `recorder: page hidden saves the part and stops with "hidden"`.
  - `recorder: stop resolves after the last part and releases the microphone`: every track's `stop` is called.
  - `recorder: permission refused is RecorderError("denied")`.
  - `recorder: no MediaRecorder is RecorderError("unsupported")`.
  - `recorder: takes and releases a wake lock when there is one`.
- [ ] **Step 5: Implement `recorder.ts`.** Run the tests until they pass. Then run `npx vitest run` and `npx tsc --noEmit`.
- [ ] **Step 6: Commit** `feat(notes): recorder in 5-minute parts, kept on the phone until uploaded`.

### Task 4: The note screen, full screen everywhere, with a note id chosen on the phone

**Files:**
- Create:
  - `src/components/notes/NoteScreen.tsx`
  - `src/components/notes/NoteScreen.test.tsx`
- Modify:
  - `src/components/notes/NoteComposer.tsx`
  - `src/components/notes/NotePhotos.tsx`, which opens its picker from outside
  - `src/components/notes/VisitNotes.tsx`
  - `src/components/notes/VisitNotes.test.tsx`
  - `src/lib/notes/drafts.ts` and `drafts.test.ts`
  - `src/components/calendar/VisitPopover.tsx` and `src/components/itinerary/ItineraryPage.tsx`, which pass `visit`

**Interfaces:**
- Consumes: `saveVisitNoteAction(..., { newId })` (Task 1).
- Produces:
  ```ts
  // NoteScreen.tsx
  export default function NoteScreen(props: { label: string; title: string; when: string; surface: NotesSurface; onClose: () => void; actions: ReactNode; footer: ReactNode; children: ReactNode }): JSX.Element;
  // VisitNotes gains: visit: { title: string; when: string }   (title = the company as the visit shows it; when = "Tue 6 Jul · 14:00–16:30", or the day alone when the visit has no time)
  // NoteDraft gains: noteId: string | null  (the planned id of a new note)
  // NotePhotos gains: hideAdd?: boolean; pickerRef?: React.Ref<{ open(): void }>
  // NoteComposer gains: visit: { title: string; when: string }; plannedId (internal); exposes footerExtra?: (noteId: string) => ReactNode  (Task 5 puts Record there)
  ```
- `NoteScreen` behaviour:
  - It renders through `createPortal` into `document.body`.
  - The outer element is `fixed inset-0 z-[70] flex flex-col`, on `tone.card`, with `role="dialog"`, `aria-modal="true"` and `aria-label={label}`.
  - Top bar: Close button, then title and when, then `actions`. It pads for the safe area at the top.
  - The body (`flex-1 overflow-y-auto overscroll-contain`) holds a `mx-auto w-full max-w-3xl px-4` column with `children`.
  - The footer pads for the safe area at the bottom. It is lifted by the keyboard inset (`innerHeight - vv.height - vv.offsetTop`, as in `PhoneSheet.tsx`).
  - It sets `document.body.style.overflow = "hidden"` while open and puts it back on unmount.
  - Escape calls `onClose`.
  - On mount it focuses the dialog. On unmount it puts focus back on the element that had it.

- [ ] **Step 1: Write failing `NoteScreen` tests:**
  - `renders a labelled modal dialog in document.body`;
  - `Escape calls onClose`;
  - `locks the page scroll and gives it back`;
  - `focus goes in and comes back`;
  - `the footer rides on the keyboard` (stub `visualViewport` the way `PhoneSheet.test.tsx` does, and expect the footer's bottom to equal the inset).

  Implement until they pass.
- [ ] **Step 2: Write failing draft tests:** `a draft keeps its planned note id`, and `an old draft without noteId reads as noteId null`. Implement.
- [ ] **Step 3: Write failing tests in `VisitNotes.test.tsx`:**
  - `Add a note opens the note screen, not an inline composer`: `getByRole("dialog", { name: "Note on Cooxupé" })` with the visit's when.
  - `Edit opens the note screen`.
  - `the planned id goes with the first save`: `saveVisitNoteAction` is called with `newId` equal to a UUID, and no `noteId`.
  - `continue reuses the planned id`: open, type, close with the draft kept, open again, save. The same `newId` both times.
  - `continue opens the note the server already has under the planned id`. The list has a note with that id (recordings went up first). The screen edits it with the typed draft restored, and it isn't listed twice.
  - `Close with typed text keeps the draft`. Close = Cancel, so the existing prompts stay: "Discard this note?" for a new note with nothing on the server, and "Discard this note and its photos?" becomes "Discard this note, its photos and recordings?".
  - `the bottom bar has Photo and Share with host`, and Photo opens the photo picker.
- [ ] **Step 4: Implement it.**
  - `NoteComposer` renders `NoteScreen`:
    - `label` = `Note on ${visit.title}`;
    - `actions` = the Save button;
    - children = template select, editor, `NotePhotos` with `hideAdd`;
    - `footer` = Photo button (calls `pickerRef.current?.open()`), Share with host, and `footerExtra?.(noteId)`.
  - The planned id is `useState(() => restored?.noteId ?? crypto.randomUUID())` for a new note. It is written into the draft. It is passed as `newId` on every save, and on the `ensureNoteId` used for photos, until the note exists.
  - `VisitNotes`:
    - gets `visit` and passes it on;
    - when the new-note draft's `noteId` is in the list, opens that note in the composer;
    - removes the inline composer card.
  - `VisitPopover` and `ItineraryPage` pass `visit`. Use the formatting helpers already used for those visits' day and times; check `src/lib/trips/format.ts`.
- [ ] **Step 5: Run the notes, calendar and itinerary test files, then `npx vitest run` and `npx tsc --noEmit`.**
- [ ] **Step 6: Commit** `feat(notes): a note opens full screen on every device`.

### Task 5: Record on the note screen, recordings on the cards, and the waiting notice

**Files:**
- Create:
  - `src/components/notes/RecordButton.tsx`
  - `src/components/notes/RecordButton.test.tsx`
  - `src/components/notes/NoteRecordings.tsx`
  - `src/components/notes/NoteRecordings.test.tsx`
  - `src/lib/notes/use-recording-queue.ts`
- Modify:
  - `src/components/notes/NoteComposer.tsx`, which puts Record in `footerExtra`, lists recordings, and stops the take on Save or Close
  - `src/components/notes/NoteCard.tsx`
  - `src/components/notes/VisitNotes.tsx`, which shows the waiting notice and runs the flusher
  - the matching tests

**Interfaces:**
- Consumes:
  - from Task 3: `startTake`, `RecorderError`, `keepPart`, `waitingParts`, `dropPart`, `dropNoteParts`, `subscribeQueue`, `flushQueue`;
  - from Task 1: `deleteRecordingTakeAction`, `NoteRecording`, `MAX_PARTS`;
  - the transcribe route from Task 2, for Try again.
- Produces:
  ```ts
  // use-recording-queue.ts
  export function useWaitingParts(owner: string | null, filter: { itemId?: string; noteId?: string }): WaitingPart[];
  export function useQueueFlusher(owner: string | null): { flush: () => void };
  // flush on mount, on "online", every 30_000 ms while parts wait and the page is visible

  // RecordButton.tsx
  export default function RecordButton(props: { owner: string | null; itemId: string; noteId: string; partsSoFar: number; surface: NotesSurface; onRecordingChange: (recording: boolean) => void; stopRef: React.Ref<{ stop(): Promise<void> }> }): JSX.Element;

  // NoteRecordings.tsx
  export default function NoteRecordings(props: { recordings: NoteRecording[]; waiting: WaitingPart[]; canEdit: boolean; canRetry: boolean; noteId: string; surface: NotesSurface; timeZone: string; onChanged: () => void }): JSX.Element | null;
  ```
- Copy, exactly:
  - "Record", "Stop", "Recording · {n} min · {HH:mm}", "Part {i} of {n}", "Transcript", "Typing up…";
  - "Couldn't type up this part", "Try again", "No speech in this part", "Still uploading from the phone it was recorded on";
  - "Remove this recording?", "Stop the recording and close?";
  - "Recording stopped when you left this screen. Tap Record to go on.";
  - "Trips can't use the microphone. Allow it for this site in your browser's settings, then try again.";
  - "This browser can't record. Try Safari or Chrome.";
  - "This note has 5 hours of recordings. Start a new note to record more.";
  - "{n} recording waiting to upload from this phone" (plural "{n} recordings waiting…");
  - for a refused part, the server's message with "Remove from this phone";
  - "This phone can't keep recordings. Free some space, or try another browser." (`keepPart` threw `NO_STORAGE`).

- [ ] **Step 1: Write failing `RecordButton` tests.** Mock `recorder` and `recording-queue`.
  - `Record starts a take and shows the time and Stop`. The time is `0:00`, then `0:05` after 5 s with fake timers.
  - `each part is kept with the owner, item and note, then flushed`.
  - `a hidden stop shows the left-the-screen message`.
  - `denied and unsupported show their messages`.
  - `at 60 parts Record is off with the 5-hours message`.
  - `with no owner Record is off`.
- [ ] **Step 2: Write failing `NoteRecordings` tests:**
  - `groups parts by take, oldest first, with players and Part i of n`;
  - `Transcript shows the parts' text joined in order`;
  - `a failed part offers Try again, which posts to the transcribe route`;
  - `waiting parts show as still uploading`;
  - `Remove asks, then deletes the take and reloads`.
- [ ] **Step 3: Write failing composer and VisitNotes tests:**
  - `Save while recording stops the take first`. The take's `stop` resolves before `saveVisitNoteAction` is called.
  - `Close while recording asks "Stop the recording and close?"`.
  - `the Notes section shows the waiting notice with Try again`, which calls `flushQueue`.
  - `deleting a note drops this phone's waiting parts for it`.
  - `NoteCard shows the note's recordings`.
- [ ] **Step 4: Implement it.**
  - The composer's `Save` stays on when recordings exist on the server or wait on the phone, even with no text.
  - Cancel on a new note that exists on the server deletes it and calls `dropNoteParts`.
  - The flusher runs from `VisitNotes`, and from the composer while it is open.
- [ ] **Step 5: Run the notes test files, then `npx vitest run` and `npx tsc --noEmit`.**
- [ ] **Step 6: Commit** `feat(notes): record a meeting on the note screen and read its transcript`.

### Task 6: Check it in a browser (controller, not a subagent)

- [ ] Run the dev server on port 3123. Use puppeteer with a fake microphone (`--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`).
- [ ] At 390×844, 1440×900, 1024×1366 and 890×626:
  1. Open a visit, then Add a note. The screen fills the window.
  2. Pick a template and type.
  3. Record for a few seconds, then Stop.
  4. The part uploads, or waits if `GEMINI_API_KEY` or the SQL isn't there locally. Note which.
  5. Save. The card shows the recording.
- [ ] Publish screenshots to Daniel's phone-screens artifact. List what he must do:
  1. Paste both SQL files.
  2. Add `GEMINI_API_KEY` to the trips Vercel project, on a Google project with billing on.
  3. On his iPhone: record, lock, unlock, record again. Then one take in airplane mode.
