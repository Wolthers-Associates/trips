# Notes page, part 1: device tests, full-screen reading, saving without Save, sections — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A note opens over the whole screen for reading and writing, saves itself, waits on the device without signal, and has a type and sections; plus three throwaway pages that settle how the pen, the camera and dragging get built.

**Architecture:** The TipTap editor and the `NoteScreen` dialog stay. `NoteComposer` and `NoteCard` are replaced by a writing screen and a reading screen that share `NoteScreen`. What is typed goes at once into a new IndexedDB store, and a sync function sends it to the existing `saveVisitNoteAction` three seconds after the last change. Sections are computed from the document's level-2 headings; nothing new is stored for them.

**Tech Stack:** Next.js 16, React 19, TipTap 3.35.1, Supabase (service role), IndexedDB (`fake-indexeddb` in tests), `@dnd-kit/core`, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-13-notes-page-design.md`. This plan covers its "Order of work" steps 1, 2 and 3, and the Typing section. Steps 4–7 (photos in the page, the pen, time stamps and the player, the Link button) are planned after Task 1's results are written into the spec.

## Global Constraints

- Nothing deploys to production 13–18 Dec 2026. Do not push to `main`. Push the branch only when Daniel asks.
- No SQL in this part. Never run SQL against the shared database.
- Colours only from the `cal-*` / `it-*` tokens through `TONES` in `src/components/notes/tone.ts`. No new colour tokens in this part.
- Touch targets use `TAP` (`[@media(hover:none)]:min-h-11`); fields use `NO_ZOOM`.
- New package, one only: `@tiptap/extension-highlight` at exactly `3.35.1`. Underline comes from the StarterKit already installed.
- Server actions live in a `"use server"` file; user-facing messages go in `MESSAGES` in `src/app/trips/[key]/action-helpers.ts`. Every Supabase and Storage call checks `{ error }`.
- Companies show as `fantasy_name ?? name`.
- Files stay under about 2,000 lines. Each component named below is its own file.
- Tests make no real Anthropic, Google or Storage calls.
- Both surfaces keep working: `src/components/calendar/VisitPopover.tsx` (`surface="calendar"`) and `src/components/itinerary/ItineraryPage.tsx` (`surface="trip"`).
- A note written before this change must open and read as it did.
- Commit after each task. Commit messages follow the repo's style (`feat(notes): …`, `test(notes): …`).

## Review Focus

Failure modes the spec implies that are most likely to reach a person. Each has a test in the task named.

1. **The tab closes inside the three-second wait.** What was typed is already on the device and uploads on the next open. (Task 3, Task 4)
2. **IndexedDB is blocked or missing** (private mode). Typing still works, the note still saves to the server, and the top bar never claims "Saved on this device". (Task 3, Task 5)
3. **A draft from the old `localStorage` scheme exists when the new code first runs.** It opens in the writing screen with its text, and is moved, not lost. (Task 3)
4. **The note was deleted on the server while this device held unsent changes.** The text is kept and saved as a new note; it does not vanish. (Task 4)
5. **Sign-out with a note not yet uploaded.** It stays on the device, the next person signed in on that device never sees it, and it uploads when its author signs in again. (Task 3)

---

## File structure

| File | Responsibility |
|---|---|
| `src/app/dev/notes/tests/page.tsx` | Index of the three device tests (not in production) |
| `src/components/notes/dev/PencilTest.tsx`, `CameraTest.tsx`, `DragTest.tsx` | The three throwaway tests |
| `src/lib/notes/note-store.ts` | Notes kept on the device (IndexedDB) |
| `src/lib/notes/note-sync.ts` | Sends a kept note to the server; decides saved / waiting / conflict / refused |
| `src/lib/notes/use-note-session.ts` | React hook: one note being written, its save state |
| `src/lib/notes/sections.ts` | Pure functions over a document's sections |
| `src/lib/notes/section-kinds.ts` | What "Add section" offers |
| `src/components/notes/NoteRow.tsx` | One note in a visit's list |
| `src/components/notes/NoteReader.tsx` | The reading screen |
| `src/components/notes/NoteWriter.tsx` | The writing screen (replaces `NoteComposer.tsx`) |
| `src/components/notes/NoteMore.tsx` | The More menu |
| `src/components/notes/SaveState.tsx` | The top bar's save line |
| `src/components/notes/NoteTypeMenu.tsx`, `SectionList.tsx`, `SectionChips.tsx`, `AddSectionMenu.tsx` | Type and sections UI |
| `src/components/notes/section-fold.ts` | TipTap extension: folding a section on the page |
| Modified: `NoteScreen.tsx`, `NoteEditor.tsx`, `VisitNotes.tsx`, `NoteRecordings.tsx` (`WaitingNotice`), `src/lib/notes/doc.ts`, `types.ts`, `load.ts`, `note-actions.ts`, `action-helpers.ts`, `SignOutForm.tsx` |
| Deleted at the end of Task 6: `NoteComposer.tsx`, `NoteCard.tsx` and their tests; `writeDraft` in `drafts.ts` |

---

### Task 1: The three device tests (throwaway)

No unit tests: these pages exist to be tried by hand, and are deleted when steps 4 and 5 are built.

**Files:**
- Create: `src/app/dev/notes/tests/page.tsx`, `src/components/notes/dev/PencilTest.tsx`, `src/components/notes/dev/CameraTest.tsx`, `src/components/notes/dev/DragTest.tsx`
- Modify: `docs/superpowers/specs/2026-12-13-notes-page-design.md` (a "Test results" section, once Daniel reports)

**Interfaces:**
- Produces: nothing other tasks use.

- [ ] **Step 1: The page and its gate.** `page.tsx` renders links to the three tests on one page (tabs by `?test=pencil|camera|drag`). It calls `notFound()` when `process.env.VERCEL_ENV === "production"`, or when `NODE_ENV === "production"` and `VERCEL_ENV` is unset. It must load on a Vercel preview and in `next dev`. `robots: { index: false, follow: false }`. It reads and writes no trip data.

- [ ] **Step 2: `PencilTest`.** A `NoteEditor` (editable, three paragraphs of sample text) with a "Pen" toggle. With Pen on: the editor is set not editable, and a transparent layer over it takes pointer events. A pointer of `pointerType === "pen"` draws a line on a canvas (use `getCoalescedEvents()` where it exists, line width from `pressure`); `"touch"` is left alone so the page scrolls; a touch that begins while a pen is down is ignored. Under the editor, a live read-out: last `pointerType`, last `pressure`, points per second, the count of touches ignored as palm, and whether the editor's text changed while Pen was on (Scribble got through). A second toggle, "Finger draws", makes `"touch"` draw too.

- [ ] **Step 3: `CameraTest`.** A "Record" button using `startTake` from `src/lib/notes/recorder.ts` with `partMs: 20_000` and a running timer. Two buttons: "Phone's camera" (`<input type="file" accept="image/*" capture="environment">`) and "Camera in the page" (`getUserMedia({ video: { facingMode: "environment", width: { ideal: 3840 }, height: { ideal: 2160 } } })` shown in a `<video>`, with a shutter that draws the frame to a canvas). A log lists, with times: take started, each part kept and its `durationMs`, `onStopped(reason)`, each photo taken and its pixel size. Parts and photos are not uploaded or stored.

- [ ] **Step 4: `DragTest`.** Six sample blocks (text, a tinted box standing in for a photo) in a scrolling column, each with a handle in the left margin. `@dnd-kit/core` with a `PointerSensor` for mouse and a `TouchSensor` with `activationConstraint: { delay: 250, tolerance: 8 }` on the handle only. A line shows where the block will land. One block's text is `contentEditable`, to see whether the long press fights text selection.

- [ ] **Step 5: Check it runs.** Run: `npm run typecheck && npm test -- src/components/notes`. Expected: no type errors; existing notes tests pass. Open `http://localhost:3000/dev/notes/tests` and confirm the three tests render.

- [ ] **Step 6: Commit.** `feat(notes): three device tests for the pen, the camera and dragging (throwaway)`

- [ ] **Step 7: Hand over to Daniel (stop here for his results; Tasks 2–10 don't depend on them).** He needs a preview link, which needs the branch pushed: ask him. His checklist:
  - iPad + Pencil, Safari: with Pen on, does the Pencil draw without typed text appearing? Does a finger still scroll? Does a resting palm leave marks? Does the line keep up with the tip?
  - iPhone Safari and an Android phone: while recording, take a photo with each camera. Did the recording stop (the log says)? How large is each photo?
  - iPad and iPhone: long-press a handle and drag a block. Does it lift every time? Does the page scroll instead? Does text get selected?

  Write his answers into the spec under "Test results", and which fallback (if any) applies.

---

### Task 2: The server tells a device when a note changed elsewhere

**Files:**
- Modify: `src/app/trips/[key]/note-actions.ts` (`saveVisitNoteAction`), `src/app/trips/[key]/action-helpers.ts` (`MESSAGES`)
- Test: `src/app/trips/[key]/note-actions.test.ts`

**Interfaces:**
- Produces:
  ```ts
  saveVisitNoteAction(
    itemId: string,
    input: {
      noteId?: string; newId?: string; content: unknown; shareWithHost: boolean;
      template?: string | null; expectPhotos?: boolean;
      /** The note's updated_at this device last loaded or was given; omitted = don't check. */
      baseUpdatedAt?: string | null;
      /** Save over a note changed elsewhere. */
      keepMine?: boolean;
    },
  ): Promise<ActionResult<{ noteId: string; updatedAt: string }>>
  ```
  New `MESSAGES` entry: `NOTE_CHANGED_ELSEWHERE: "This note was changed on another device."`

- [ ] **Step 1: Write the failing tests** in the existing `describe` for `saveVisitNoteAction`, using its Supabase stub:
  - `returns the note's new updatedAt on insert and on update` — `res.value.updatedAt` is an ISO string equal to the `updated_at` written.
  - `refuses with NOTE_CHANGED_ELSEWHERE when baseUpdatedAt is older than the row's updated_at` — row `updated_at: "2026-12-20T10:00:05+00:00"`, input `baseUpdatedAt: "2026-12-20T10:00:00.000Z"` → `{ ok: false, error: MESSAGES.NOTE_CHANGED_ELSEWHERE }`, and no update is sent.
  - `accepts the same instant written two ways` — row `"2026-12-20T10:00:00+00:00"`, base `"2026-12-20T10:00:00.000Z"` → ok.
  - `keepMine saves over a changed note` → ok, update sent.
  - `no baseUpdatedAt means no check` (today's callers) → ok.
  - `a later template replaces the note's template` — row `template: "minutes"`, input `template: "swot"` → update carries `template: "swot"`. An unknown template id leaves it unchanged.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/app/trips/\[key\]/note-actions.test.ts`. Expected: the six new tests fail.

- [ ] **Step 3: Implement.** Select `updated_at` with the note. Compare with `Date.parse` on both sides, never as strings. On update and insert, return the `updated_at` written. The template rule changes from "first one kept" to "any valid id given replaces it". `insertNoteRow` in `src/lib/notes/note-rows.ts` returns `{ id, updatedAt }` (update its other callers).

- [ ] **Step 4: Run.** Same command. Expected: PASS, and the rest of the file still passes.

- [ ] **Step 5: Commit.** `feat(notes): a save says when the note changed on another device`

---

### Task 3: Notes kept on the device

**Files:**
- Create: `src/lib/notes/note-store.ts`
- Modify: `src/components/shell/SignOutForm.tsx`
- Test: `src/lib/notes/note-store.test.ts`, `src/components/shell/SignOutForm.test.tsx`

**Interfaces:**
- Consumes: `readDraft`, `removeDraft`, `newNoteDraftKey`, `editDraftKey` from `src/lib/notes/drafts.ts`; `cleanDoc` from `doc.ts`; `newNoteId` from `ids.ts`.
- Produces:
  ```ts
  export interface StoredNote {
    owner: string;            // the server's draftOwnerOf
    itemId: string;
    noteId: string;           // chosen on the device for a new note
    doc: NoteDoc;
    template: string | null;
    shareWithHost: boolean;
    /** The server has no note under this id as far as this device knows. */
    isNew: boolean;
    /** The server's updated_at this copy is based on; null while isNew. */
    baseUpdatedAt: string | null;
    /** Changed here since the last successful save. */
    dirty: boolean;
    changedAt: number;        // Date.now()
  }
  /** false when the device can't keep it (no IndexedDB, blocked, full). Never throws. */
  export function keepNote(note: StoredNote): Promise<boolean>;
  export function storedNote(owner: string, noteId: string): Promise<StoredNote | null>;
  export function storedNotes(owner: string, filter?: { itemId?: string; dirty?: boolean }): Promise<StoredNote[]>;
  export function dropStoredNote(owner: string, noteId: string): Promise<void>;
  /** Sign-out: removes everyone's copies that are not dirty. Dirty ones stay for their owner. */
  export function clearSavedNotes(): Promise<void>;
  export function subscribeNoteStore(onChange: () => void): () => void;
  /** Moves an old localStorage draft for this visit or note into the store, once. Returns what it made, or null. */
  export function adoptDraft(owner: string, itemId: string, editing: { noteId: string; baseUpdatedAt: string; shareWithHost: boolean } | null): Promise<StoredNote | null>;
  ```
  Database `trips-notes`, version 1, one object store `notes` with key path `["owner", "noteId"]` and an index on `owner`. Opened per call, as `recording-queue.ts` does. Change event name `trips:notes-kept-changed`.

- [ ] **Step 1: Write the failing tests** (`fake-indexeddb/auto`, a fresh database per test):
  - `keeps a note and reads it back by owner and id`.
  - `never returns another owner's note` — keep as owner `aaaa`, `storedNote("bbbb", id)` is null and `storedNotes("bbbb")` is `[]`.
  - `cleans what it reads` — a stored `doc` with a `script` node comes back without it (through `cleanDoc`); an entry whose doc isn't a doc is treated as missing.
  - `filters by itemId and by dirty`.
  - `clearSavedNotes drops clean copies and keeps dirty ones` (Review Focus 5).
  - `keepNote resolves false and nothing throws when indexedDB is missing` — delete `globalThis.indexedDB` for the test; `storedNote` then resolves null (Review Focus 2).
  - `adoptDraft moves a new-note draft` — `writeDraft(newNoteDraftKey(owner, item), { doc, template: "swot", noteId })` first; result has that `noteId`, `isNew: true`, `dirty: true`, `template: "swot"`; the `localStorage` key is gone (Review Focus 3).
  - `adoptDraft moves an edit draft` — result has `isNew: false`, the given `baseUpdatedAt`, `dirty: true`.
  - `adoptDraft leaves the store alone when it already has that note`, and still removes the old draft.
  - `adoptDraft keeps the localStorage draft when the store can't keep it`.
  - `subscribeNoteStore calls back on keep and drop`.
  - In `SignOutForm.test.tsx`: `sign-out calls clearSavedNotes` alongside `clearAllDrafts`.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/lib/notes/note-store.test.ts src/components/shell/SignOutForm.test.tsx`

- [ ] **Step 3: Implement `note-store.ts`** and call `void clearSavedNotes()` in `SignOutForm.tsx` next to `clearAllDrafts()`. `writeDraft` is kept for now (the test above uses it; Task 6 removes its last product caller).

- [ ] **Step 4: Run.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `feat(notes): notes kept on the device in IndexedDB`

---

### Task 4: Sending a kept note

**Files:**
- Create: `src/lib/notes/note-sync.ts`
- Test: `src/lib/notes/note-sync.test.ts`

**Interfaces:**
- Consumes: Task 2's `saveVisitNoteAction`; Task 3's store; `docText` from `doc.ts`; `MESSAGES` text repeated as constants the way `recording-queue.ts` does (`PERMANENT_REFUSALS`), with a test that each is still in `MESSAGES`.
- Produces:
  ```ts
  export type SyncResult =
    | { kind: "saved"; updatedAt: string }
    | { kind: "empty" }                       // no text and no media: nothing is sent
    | { kind: "waiting" }                     // no signal, or a failure that may pass
    | { kind: "conflict" }                    // changed on another device
    | { kind: "refused"; message: string };   // the server will never take it as it is
  /** One at a time per note: a second call while one runs waits for it, then runs once more if the note changed. */
  export function syncNote(owner: string, noteId: string, opts?: { keepMine?: boolean; hasMedia?: boolean; expectPhotos?: boolean }): Promise<SyncResult>;
  /** Every dirty note of this owner, oldest change first. */
  export function syncAllNotes(owner: string): Promise<void>;
  /** After a conflict, take the server's version: drops the device's copy. */
  export function loadTheirs(owner: string, noteId: string): Promise<void>;
  export const SYNC_DELAY_MS = 3_000;
  ```

- [ ] **Step 1: Write the failing tests** (`saveVisitNoteAction` mocked with `vi.mock`, store on `fake-indexeddb`):
  - `saved: clears dirty, records updatedAt as the new base, and isNew becomes false`.
  - `sends newId for a new note and noteId for one the server has`.
  - `sends baseUpdatedAt, and keepMine only when asked`.
  - `empty: a note with no text and hasMedia false is not sent, new or already saved` — the action is not called; result `{ kind: "empty" }`; the entry stays.
  - `an emptied note with media is sent` (`hasMedia: true`).
  - `expectPhotos sends an empty new note and passes expectPhotos: true to the action`.
  - `waiting: the action throwing (no signal) leaves the note dirty`.
  - `conflict: NOTE_CHANGED_ELSEWHERE leaves the note dirty and untouched`.
  - `refused: NOTE_TOO_LONG and NOT_NOTE_AUTHOR keep the note dirty and return the server's message`.
  - `a note deleted elsewhere becomes a new note` — the action answers `MESSAGES.NOTE_NOT_FOUND` for an entry with `isNew: false`; the entry is re-kept under a fresh `noteId` with `isNew: true`, `baseUpdatedAt: null`, the same doc, and is sent again once; result is that second send's (Review Focus 4).
  - `changes typed during a save are not marked clean` — the entry's `changedAt` moves while the action is pending; after it resolves the entry is still dirty with the new base.
  - `two calls at once send one request at a time`.
  - `a kept note is sent by syncAllNotes after a reload` — keep a dirty entry, call nothing else, then `syncAllNotes(owner)` → the action was called with its doc (Review Focus 1).
  - `every message treated as permanent is still in MESSAGES`.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/lib/notes/note-sync.test.ts`

- [ ] **Step 3: Implement `note-sync.ts`.**

- [ ] **Step 4: Run.** Expected: PASS.

- [ ] **Step 5: Commit.** `feat(notes): kept notes upload, and say when they can't`

---

### Task 5: One note being written — the session hook and the save line

**Files:**
- Create: `src/lib/notes/use-note-session.ts`, `src/components/notes/SaveState.tsx`
- Test: `src/lib/notes/use-note-session.test.tsx`, `src/components/notes/SaveState.test.tsx`

**Interfaces:**
- Consumes: Tasks 3 and 4.
- Produces:
  ```ts
  export type SaveStatus = "idle" | "saving" | "saved" | "on-device" | "not-kept" | "empty" | "conflict" | "refused";
  export function useNoteSession(args: {
    owner: string | null;
    itemId: string;
    /** The note as the server has it, or null for a new one. */
    note: VisitNote | null;
    /** The server has photos or recordings for it. */
    hasMedia: boolean;
  }): {
    ready: boolean;                 // the store has been read (and any old draft adopted)
    noteId: string;                 // planned on the device for a new note
    doc: NoteDoc; setDoc(next: NoteDoc): void;
    template: string | null; setTemplate(id: string | null): void;
    shareWithHost: boolean; setShareWithHost(on: boolean): void;
    status: SaveStatus;
    /** The server's words when status is "refused". */
    message: string | null;
    /** The server has the note (from the start, or since a save). */
    onServer: boolean;
    /** Sends now and resolves when the attempt ends: Done and Close call it. */
    flush(opts?: { expectPhotos?: boolean }): Promise<SyncResult>;
    keepMine(): Promise<void>;
    loadTheirs(): Promise<void>;    // then the caller reloads the list
  }
  // SaveState.tsx
  export default function SaveState(props: { status: SaveStatus; message: string | null; surface: NotesSurface; onKeepMine(): void; onLoadTheirs(): void }): JSX.Element | null
  ```
  `VisitNote` gains nothing here; `updatedAt` is already on it.

  Copy for `SaveState` (exact): `saving` → "Saving…"; `saved` → "Saved"; `on-device` → "Saved on this {device} · uploads when there's signal"; `not-kept` → "Not saved yet · no signal"; `empty` → nothing shown; `refused` → the message, as `role="alert"`; `conflict` → "This note was changed on another device." with buttons "Load that version" and "Keep mine". `{device}` is "iPhone", "iPad", "phone" or "computer", from a small `deviceName()` in the same file (user agent and `maxTouchPoints`; "computer" when unsure).

- [ ] **Step 1: Write the failing tests** (fake timers; `syncNote` mocked):
  - `opens a saved note with the server's doc, share and template`.
  - `opens with the device's copy when it is dirty` — and `status` starts `on-device`.
  - `a new note continues the dirty new note kept for this visit, under its id` — `note: null`, the store holds an `isNew` dirty entry for `itemId`; `noteId` and `doc` are that entry's. With none kept, `noteId` is a fresh `newNoteId()`.
  - `ignores a clean device copy older than the server's updatedAt`.
  - `adopts an old localStorage draft on open` (calls `adoptDraft`).
  - `setDoc keeps the note at once and syncs after SYNC_DELAY_MS` — `keepNote` called synchronously in the same tick as the change (awaited microtask), `syncNote` not called at 2,999 ms and called at 3,000 ms.
  - `typing again restarts the wait`.
  - `status follows the result`: saved → `saved`; waiting with the store working → `on-device`; waiting with `keepNote` false → `not-kept` (Review Focus 2); conflict → `conflict`; refused → `refused` with `message`; empty → `empty`.
  - `with no owner nothing is kept and saves go straight to the server` — `status` is never `on-device`.
  - `flush sends immediately and resolves with the result`.
  - `retries when the browser comes back online and every 30 s while waiting` (`RETRY_MS` from `use-recording-queue.ts`), only while the page is visible.
  - `keepMine calls syncNote with keepMine: true`; `loadTheirs` drops the copy and resets `doc` to the server's.
  - `unmount does not cancel what was kept` — after unmount inside the wait, the store still holds the dirty note.
  - `SaveState` renders each status with the copy above, and the two conflict buttons call their handlers.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/lib/notes/use-note-session.test.tsx src/components/notes/SaveState.test.tsx`

- [ ] **Step 3: Implement both files.**

- [ ] **Step 4: Run.** Expected: PASS.

- [ ] **Step 5: Commit.** `feat(notes): a note saves itself and says where it stands`

---

### Task 6: The writing screen and the list of rows

**Files:**
- Create: `src/components/notes/NoteWriter.tsx`, `src/components/notes/NoteRow.tsx`, `src/components/notes/NoteMore.tsx`
- Modify: `src/components/notes/NoteScreen.tsx`, `src/components/notes/VisitNotes.tsx`, `src/components/notes/NoteRecordings.tsx` (`WaitingNotice`), `src/lib/notes/drafts.ts`, `src/app/dev/notes/page.tsx`
- Delete: `src/components/notes/NoteComposer.tsx`, `src/components/notes/NoteCard.tsx` (move `formatNoteTime` and `deletePrompt` to `src/lib/notes/format.ts`, with their tests)
- Test: `src/components/notes/NoteWriter.test.tsx`, `NoteRow.test.tsx`, `NoteMore.test.tsx`; update `NoteScreen.test.tsx`, `VisitNotes.test.tsx`

**Interfaces:**
- Consumes: Task 5's hook and `SaveState`; `NotePhotos`, `NoteRecordings`, `RecordButton`, `LazyNoteEditor` as they are.
- Produces:
  ```ts
  // NoteScreen.tsx: three new optional props; nothing else changes
  strip?: ReactNode;   // a full-width band under the top bar
  side?: ReactNode;    // a 208 px column left of the page, shown at 900 px and wider
  wide?: boolean;      // page column max 860 px (not max-w-3xl) and the body laid out for `side`

  // NoteWriter.tsx
  export default function NoteWriter(props: {
    itemId: string; note: VisitNote | null; visit: { title: string; when: string };
    surface: NotesSurface; draftOwner: string | null; timeZone: string;
    crop?: { visitDay: string; companyName: string };
    onClose(): void;              // after Done or Close; the caller reloads
    onChanged(): void; onLinksExpired?(): void;
    onDeleted(noteId: string): void;
  }): JSX.Element

  // NoteRow.tsx
  export default function NoteRow(props: { note: VisitNote; surface: NotesSurface; timeZone: string; waitingHere: boolean; onOpen(): void }): JSX.Element

  // NoteMore.tsx
  export default function NoteMore(props: { surface: NotesSurface; items: { label: string; danger?: boolean; onSelect(): void }[] }): JSX.Element
  ```
  `WaitingNotice` gains `notes?: number` and reads "{n} note(s) and {m} recording(s) waiting to upload from this {device}" (either half alone when the other is 0).

Behaviour the tests pin (spec sections "Opening a note", "The writing screen", "Saving"):

- **`NoteRow`** is one `<button>`: author, time (`formatNoteTime`), the first non-empty line of `note.text` (or "Photos and recordings only"), "{n} photos · {m} recordings" when there are any, and the "Shared with host" tag. Its accessible name is "Note by {author}, {time}".
- **`NoteWriter`**, in this task, keeps today's body (template select while empty, editor, photos, recordings) and footer (Photo, Record, Share with host). What changes:
  - top bar right end: `<SaveState>` then **Done**; no Save button;
  - no "Discard" button; **More** has "Delete this note" (question from `deletePrompt`), shown once the server has the note or the device has recordings for it;
  - Done and Close: stop a take first (as `NoteComposer.save` and `close` do today, including the "Stop the recording and close?" question on Close), then `flush()`, then `onClose()`. A `waiting` result still closes (the note is on the device). A `conflict` or `refused` result keeps the screen open. With `status === "not-kept"` and a failed flush, Close asks "This note isn't saved yet and this device can't keep it. Close anyway?";
  - a note left `empty` with no media closes without asking: a new one leaves nothing on the device; a saved one drops the device's copy, and the server keeps its last saved text;
  - the first photo on a new note calls `flush({ expectPhotos: true })`, as `ensureNoteId` does today.
- **`VisitNotes`**: lists `NoteRow`s newest first. `open` is `{ mode: "read"; id } | { mode: "write"; id: string | null }`. In this task a row opens the writer when `note.canEdit`, and otherwise the old read-only view inside `NoteScreen` (Task 7 replaces both with the reader). "Add a note" opens the writer with `id: null`; it reads "Continue your note" when `storedNotes(owner, { itemId })` has a dirty new note. The notice counts dirty stored notes for this visit. It calls `syncAllNotes(owner)` on mount, on `online`, and with the recordings flusher.

- [ ] **Step 1: Write the failing tests.** Port every behaviour test of `NoteComposer` in `VisitNotes.test.tsx` that still applies (new note id planned on the device, first photo creates the note, recording stops before closing, delete drops this device's waiting parts first), rewritten against the writer. Add:
  - `NoteScreen renders strip under the top bar and side beside the page at 900 px`.
  - `NoteRow shows author, time, first line, counts and the shared tag`; `a note with no text reads "Photos and recordings only"`.
  - `the writer has no Save and no Discard button`.
  - `Done flushes and closes; a conflict keeps the screen open with the two choices`.
  - `Close with a take running asks, stops it, then closes`.
  - `an empty new note closes and leaves nothing kept`.
  - `Continue your note appears for a dirty new note kept on the device, and opens it with its text`.
  - `the notice counts notes and recordings waiting`.
  - `More → Delete this note asks, deletes, and drops the device's copy`.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/components/notes`

- [ ] **Step 3: Implement.** Then delete `NoteComposer.tsx`, `NoteCard.tsx` and `writeDraft` (drafts are only read and removed from here on); point `src/app/dev/notes/page.tsx` at the new components.

- [ ] **Step 4: Run everything.** `npm run typecheck && npm test`. Expected: PASS.

- [ ] **Step 5: Look at it.** `npm run dev`, open `/dev/notes`, at 390×844 and 1440×900: write a note, watch the save line, close and reopen.

- [ ] **Step 6: Commit.** `feat(notes): the writing screen saves itself; notes list as rows`

---

### Task 7: The reading screen and the crop estimate panel

**Files:**
- Create: `src/components/notes/NoteReader.tsx`
- Modify: `src/components/notes/VisitNotes.tsx`, `src/components/notes/NoteWriter.tsx`, `src/components/notes/CropEstimateBox.tsx`
- Test: `src/components/notes/NoteReader.test.tsx`; update `VisitNotes.test.tsx`, `CropEstimateBox.test.tsx`

**Interfaces:**
- Consumes: `NoteScreen` (`strip`), `NoteMore`, `LazyNoteEditor` (read-only), `NotePhotos`, `NoteRecordings`, `CropEstimateBox`.
- Produces:
  ```ts
  export default function NoteReader(props: {
    note: VisitNote; visit: { title: string; when: string };
    surface: NotesSurface; timeZone: string;
    crop?: { visitDay: string; companyName: string };   // staff only, as today
    onEdit(): void; onClose(): void; onChanged(): void; onLinksExpired?(): void;
    beforeDelete?(): Promise<void>; onDeleted(noteId: string): void;
  }): JSX.Element
  ```

Behaviour (spec "Opening a note", "Crop estimate (staff)"):

- Every row opens the reader. Top bar: Close, the company and the visit's time, then **Edit** when `note.canEdit`, then **More**.
- Under the company in the top bar: "by {authorName}".
- Body: the note read-only, then its photos, then its recordings, as the card showed them.
- More: "Crop estimate" when `crop` is given; "Delete this note" when `note.canDelete`.
- "Crop estimate" opens `CropEstimateBox` in a panel at the top of the body. It works on any note. The writer's More has the same item when `crop` is given, and the Crop and harvest report template opens it, as today.
- When `note.cropEstimate` is set and `crop` is given, the `strip` reads "Added to crop estimates · {date}" (`formatNoteTime` date part). Clients never get `crop`, so never see either.
- Edit closes the reader and opens the writer on the same note; focus goes back to the row when either closes.

- [ ] **Step 1: Write the failing tests:**
  - `a row opens the reader with the note's text, photos and recordings`.
  - `Edit shows only for a note the reader may edit, and opens the writer`.
  - `Delete shows only when canDelete; it asks, runs beforeDelete, deletes, and closes`.
  - `staff see Crop estimate in More on someone else's note, and it opens the box`.
  - `a client never sees Crop estimate or the "Added to crop estimates" line` (no `crop` prop).
  - `a note that sent an estimate shows the line to staff`.
  - `Escape closes the reader and focus returns to its row`.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/components/notes`

- [ ] **Step 3: Implement.** Remove the stop-gap read view from Task 6.

- [ ] **Step 4: Run everything.** `npm run typecheck && npm test`

- [ ] **Step 5: Look at it** on `/dev/notes` at 390×844, 1024×1366 and 1440×900, on both surfaces. Screenshots to Daniel by artifact.

- [ ] **Step 6: Commit.** `feat(notes): a note opens over the whole screen to read; crop estimate as a staff panel`

---

### Task 8: Sections as pure functions, and underline and highlight

**Files:**
- Create: `src/lib/notes/sections.ts`, `src/lib/notes/section-kinds.ts`
- Modify: `src/lib/notes/doc.ts` (`MARKS`), `src/components/notes/NoteEditor.tsx`, `package.json`
- Test: `src/lib/notes/sections.test.ts`, `section-kinds.test.ts`; update `doc.test.ts`, `NoteEditor.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  // sections.ts — a section is a level-2 heading and the blocks after it, up to the next level-2 heading.
  export interface Section { title: string; from: number; to: number }   // block indexes in doc.content, `to` exclusive
  /** Blocks before the first level-2 heading belong to no section and are not listed. */
  export function sectionsOf(doc: NoteDoc): Section[];
  /** Moves section `from` so it sits at position `to` among the sections. Out-of-range or equal indexes return the doc unchanged. */
  export function moveSection(doc: NoteDoc, from: number, to: number): NoteDoc;
  /** Inserts blocks after section `after` (its last block), or at the end when null or out of range. */
  export function insertAfterSection(doc: NoteDoc, blocks: NoteDoc[], after: number | null): NoteDoc;
  /** The index of the section that holds block `blockIndex`, or null. */
  export function sectionAt(doc: NoteDoc, blockIndex: number): number | null;
  /** The template's sections whose title the doc doesn't have (trimmed, case-insensitive), each with its blocks. */
  export function missingSections(doc: NoteDoc, template: NoteTemplate): NoteDoc[];
  /** Empty doc (docText === "") → the template's doc. Otherwise the doc with the missing sections added at the end. Never removes or changes a block. */
  export function applyType(doc: NoteDoc, template: NoteTemplate): NoteDoc;

  // section-kinds.ts
  export interface SectionKind { id: "blank" | "actions" | "cupping" | "swot" | "crop"; label: string; staffOnly?: boolean; blocks: NoteDoc[] | null }
  export const SECTION_KINDS: SectionKind[];
  ```
  `SECTION_KINDS`, in this order (the spec's "Drawing page" arrives with the pen):
  - `blank` "Blank section": a level-2 heading with no text, then an empty paragraph.
  - `actions` "Action items": heading "Action items", then a task list with one empty item.
  - `cupping` "Cupping notes": the two blocks of the Cupping template (`templateById("cupping")!.doc.content`), cloned.
  - `swot` "SWOT": heading "SWOT" (level 2), then level-3 headings Strengths, Weaknesses, Opportunities, Threats, each followed by an empty paragraph.
  - `crop` "Crop estimate", `staffOnly`, `blocks: null` (it opens the panel).
  - Marks: `MARKS` in `doc.ts` becomes `["bold", "italic", "underline", "highlight"]`. The editor enables StarterKit's `underline` and adds `Highlight` (one colour). Two toolbar buttons, "Underline" and "Highlight", after Italic.

- [ ] **Step 1: Write the failing tests:**
  - `sectionsOf lists level-2 headings with their block ranges`; `level-3 headings stay inside their section`; `blocks before the first heading are in no section`; `a doc with no headings has no sections`.
  - `moveSection moves a section and its blocks, both directions`; `keeps the lead blocks first`; `two sections with the same title move by index`.
  - `insertAfterSection puts blocks after the section's last block; null appends`.
  - `missingSections compares titles trimmed and case-insensitively`.
  - `applyType on an empty doc returns the template's doc`; `on a doc with text keeps every existing block identical and in order, and appends only the missing sections` (assert `result.content.slice(0, n)` deep-equals the input's content).
  - `every SECTION_KINDS entry with blocks survives cleanDoc unchanged`.
  - `cleanDoc keeps underline and highlight marks and still drops strike, code and link`.
  - `the toolbar has Underline and Highlight, and they toggle aria-pressed`.
  - `docText is unchanged by the new marks`.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/lib/notes src/components/notes/NoteEditor.test.tsx`

- [ ] **Step 3: Install and implement.** `npm install --save-exact @tiptap/extension-highlight@3.35.1`, then the two library files and the editor change. The editor's highlight colour and the underline are styled in `BODY` with existing tokens (`bg-cal-meal` / `bg-it-review` through a new `tone.highlight` entry in `tone.ts`).

- [ ] **Step 4: Run.** `npm run typecheck && npm test`

- [ ] **Step 5: Commit.** `feat(notes): sections worked out from headings; underline and highlight`

---

### Task 9: The note type menu, the section list and Add section

**Files:**
- Create: `src/components/notes/NoteTypeMenu.tsx`, `SectionList.tsx`, `SectionChips.tsx`, `AddSectionMenu.tsx`
- Modify: `src/components/notes/NoteEditor.tsx`, `LazyNoteEditor.tsx`, `NoteWriter.tsx`, `NoteReader.tsx`
- Test: one test file per new component; update `NoteWriter.test.tsx`, `NoteEditor.test.tsx`

**Interfaces:**
- Consumes: Task 8's functions and `SECTION_KINDS`; `TEMPLATES`.
- Produces:
  ```ts
  // NoteEditor.tsx: a handle, passed through LazyNoteEditor as `handleRef`
  export interface NoteEditorHandle {
    /** Replaces the whole document in one step that Undo reverses, keeping focus. */
    replaceDoc(next: NoteDoc): void;
    /** Scrolls block `index` of doc.content to the top of the page and puts the cursor at its start. */
    goToBlock(index: number): void;
    /** The index in doc.content of the block holding the cursor, or null. */
    cursorBlock(): number | null;
  }
  // NoteTypeMenu.tsx
  export default function NoteTypeMenu(props: { value: string | null; surface: NotesSurface; onPick(id: string): void }): JSX.Element
  // SectionList.tsx (900 px and wider) and SectionChips.tsx (narrower)
  props: { sections: Section[]; current: number | null; surface: NotesSurface; editable: boolean; onGo(index: number): void; onMove(from: number, to: number): void; add: ReactNode }
  // AddSectionMenu.tsx
  export default function AddSectionMenu(props: { surface: NotesSurface; staff: boolean; onAdd(kind: SectionKind): void }): JSX.Element
  ```

Behaviour (spec "Note types and sections", "The writing screen"):

- The writer passes `wide`, puts `SectionList` in `side`, and `SectionChips` in `strip` below 900 px. The template `<select>` on an empty note goes; `NoteTypeMenu` sits in the top bar (on a phone, in More).
- `NoteTypeMenu`'s button reads the current type's name, or "Note type". Picking one calls `handle.replaceDoc(applyType(doc, template))` and `setTemplate(id)`.
- `SectionList`: a heading "Sections", one button per section (an untitled one reads "Untitled section"), the current one marked with `aria-current="true"`, then `add`. With `editable`, each has a drag handle (`@dnd-kit/core`, pointer sensor, and a touch sensor only if Task 1's drag test passed; otherwise no touch drag) and is reorderable from the keyboard with "Move up" / "Move down" in a small menu. A drop calls `onMove`.
- `SectionChips`: the same sections as a row that scrolls sideways, then a "+" (`aria-label="Add section"`). Long-pressing or opening a chip's menu gives "Move up" and "Move down".
- `onMove` → `handle.replaceDoc(moveSection(doc, from, to))`. `onGo` → `handle.goToBlock(sections[i].from)`.
- `AddSectionMenu` lists `SECTION_KINDS`, hiding `staffOnly` ones unless `staff`. A kind with blocks is inserted with `insertAfterSection(doc, structuredClone(kind.blocks), sectionAt(doc, handle.cursorBlock()))`, then the cursor goes to the new heading. `crop` opens the crop estimate panel.
- `current` is `sectionAt(doc, handle.cursorBlock())`, recomputed on selection change.
- The reader shows `SectionList` / `SectionChips` with `editable={false}` and no `add`: they only jump.
- At 900 px and wider, Share with host moves from the footer to the top bar, before the save line. Below 900 px the More menu holds the note type and Share with host. The footer keeps Photo and Record at every width.

- [ ] **Step 1: Write the failing tests:**
  - `replaceDoc swaps the document and one undo restores the old one`; `goToBlock moves the cursor to that block`; `cursorBlock reports the block under the cursor`.
  - `NoteTypeMenu lists the seven types and marks the current one`.
  - `picking a type on an empty note fills it; on a written note it adds only the missing sections and what was written is still there` (writer test, real `applyType`).
  - `SectionList shows one button per section, marks the current one, and Move down calls onMove(i, i + 1)`; `the first section has no Move up and the last no Move down`; `not editable: no handles and no menus`.
  - `SectionChips renders the sections and an Add section button with a 44 px target`.
  - `AddSectionMenu hides Crop estimate from clients`; `adding Action items after the section holding the cursor puts it right after that section`; `with the cursor in the lead text it goes at the end`.
  - `Crop estimate in the menu opens the panel and inserts nothing`.
  - `the writer at 390 px has the chips and the type inside More; at 1024 px it has the side list and the type in the top bar` (stub `matchMedia`).

- [ ] **Step 2: Run to see them fail.** `npm test -- src/components/notes`

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run everything.** `npm run typecheck && npm test`

- [ ] **Step 5: Look at it** on `/dev/notes` at 390×844, 890×626, 1024×1366 and 1440×900. Screenshots to Daniel by artifact.

- [ ] **Step 6: Commit.** `feat(notes): note type menu, a section list, and Add section`

---

### Task 10: Folding a section

**Files:**
- Create: `src/components/notes/section-fold.ts`
- Modify: `src/components/notes/NoteEditor.tsx`
- Test: `src/components/notes/section-fold.test.ts`; update `NoteEditor.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  /** localStorage key for one note's folded sections on this device. */
  export const foldKey = (noteId: string) => `trips:note-fold:${noteId}`;
  /** A section's identity for folding: its trimmed lower-case title and which occurrence of that title it is. */
  export function foldId(sections: Section[], index: number): string;      // e.g. "quality#0"
  export function readFolded(noteId: string): Set<string>;                 // empty when storage is blocked
  export function writeFolded(noteId: string, folded: Set<string>): void;
  /** TipTap extension: a fold button on each level-2 heading, and the blocks of a folded section hidden. */
  export function SectionFold(opts: { noteId: string | null }): Extension;
  ```
  `NoteEditor` takes a new optional prop `noteId?: string | null` and adds `SectionFold` when it is given. Folding works in the reader and the writer.

Behaviour: each level-2 heading gets a button before its text (`aria-expanded`, `aria-label="Fold section"` / `"Unfold section"`). Folding hides the section's other blocks with decorations (they stay in the document, in `docText` and in what is saved). Typing a new block into a folded section unfolds it. Renaming a heading unfolds it (its identity changed). `goToBlock` into a folded section unfolds it first.

- [ ] **Step 1: Write the failing tests:**
  - `foldId tells two sections with the same title apart`.
  - `readFolded and writeFolded round-trip, and a blocked localStorage gives an empty set without throwing`.
  - `the fold button hides the section's blocks and sets aria-expanded="false"`; `the heading stays`.
  - `folding changes neither getJSON() nor docText`.
  - `a folded section is still folded after the editor is made again with the same noteId`.
  - `goToBlock into a folded section unfolds it`.
  - `with no noteId there are no fold buttons`.

- [ ] **Step 2: Run to see them fail.** `npm test -- src/components/notes/section-fold.test.ts src/components/notes/NoteEditor.test.tsx`

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run everything.** `npm run typecheck && npm test && npm run build`. Expected: all pass and the build succeeds.

- [ ] **Step 5: Commit.** `feat(notes): a section folds on the page, remembered on the device`

---

## After this part

- Daniel tries the branch on his iPad and iPhone before anything is pushed to `main`, after 18 Dec.
- Steps 4–7 of the spec are planned next, from Task 1's results. They bring the rest of the approved screen: the tool bar (Type, Pen, Marker, Eraser, Select, Undo, Redo, Link), the phone's bottom bar and recording strip, photos in the page, the player and the transcript.
