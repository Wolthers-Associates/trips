# Meeting notes, phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff and signed-in client travellers write rich-text notes on company visits, from templates, with photos that Claude types up, a "Share with host" checkbox, and (staff) a crop estimate sent to sys.

**Architecture:**
- Two new tables owned by trips (`company_visit_notes`, `company_visit_note_photos`) and a private Storage bucket.
- The pure, client-safe note logic (`src/lib/notes/doc.ts`, `templates.ts`, `types.ts`) is shared by a TipTap editor and the server.
- Server code covers permissions (`access.ts`), loading (`load.ts`), writes (`note-actions.ts`), photo reading (`transcribe.ts` behind a route with a 60 s limit) and the crop estimate (`crop-estimate.ts`).
- One `VisitNotes` client component appears in the calendar's visit popover and under each visit on the trip page.

**Tech Stack:** Next 16.1 App Router, React 19.2, Tailwind 4 (`cal-*`/`it-*` tokens), Supabase service role + Storage, TipTap 3, `@anthropic-ai/sdk`, vitest 4 + Testing Library + `fakeAdmin`.

**Spec:** `docs/superpowers/specs/2026-12-04-meeting-notes-design.md`

## Global Constraints

**Data:**
- Tables `company_visit_notes` and `company_visit_note_photos`, and the private bucket `visit-note-photos`, as in the spec's Data section.
- SQL file `supabase/migrations/20261206_company_visit_notes.sql`, pasted by Daniel. Never run SQL against the shared database.
- Photo paths are `{note_id}/{photo_id}.jpg`. `transcript_status` is one of `pending`, `done`, `failed`, `empty`.
- A note's text (`body_text`) is 0–20,000 characters after trimming. A note needs text or at least one photo.
- Up to 10 photos per note. Each photo is resized in the browser to at most 2,000 px on its longest side and saved as JPEG.

**Permissions (spec "Who writes, who reads"):**
- **Staff** write on any company visit and read everything.
- **Signed-in clients** write and read on the visits of trips in `clientAccess(email).tripIds`.
- **A client whose company is the note's `company_id`** reads only shared notes and their own.
- **Link-only visitors** get nothing: no notes, no photo URLs, not in the HTML either.
- **Editing:** authors edit their own notes, photos and transcripts. Staff delete any note but edit only their own. A client who can no longer see the trip can't edit there.
- A client author is matched by normalised `author_email`; a staff author by `author_profile_id`.

**Visits only:** notes exist only on plan items with `kind === "visit"` and a `company_id`.

**Never delete notes:** deleting a trip, a visit or a person never deletes a note or a photo.

**Exact copy:**
- `"Notes"` (section heading)
- `"Share with host"` (checkbox)
- `"Shared with host"` (tag)
- `"Start from a template"`
- `"Add photos"`
- `"Reading…"`
- `"Couldn't read this photo"`
- `"Try again"`
- `"No text in this photo"` (empty status)
- `"Add crop estimate"`
- `"Add to crop estimates"`
- `"Added to crop estimates · {d Mon yyyy}"`
- `"{company} isn't an estimate source in sys yet. The figures stay in this note."`
- `"No signal? The photo didn't upload. Your text is still here — try again."`
- `"That file isn't a photo this browser can open."`
- `"Up to 10 photos per note."`

**Templates** (ids and headings, exactly):

| id | Name | Headings |
|---|---|---|
| `supplier-visit` | Supplier visit | Attendees; The company; Crop and volumes; Quality; Prices and offers; Logistics and certifications; Next steps (a tick-box list) |
| `minutes` | Meeting minutes | Attendees; Agenda; Discussion; Decisions; Action items (a tick-box list; placeholder item "Who · what · by when") |
| `swot` | SWOT | Strengths; Weaknesses; Opportunities; Threats |
| `crop-report` | Crop and harvest report | Region; Crop estimate; Harvest progress; Weather; Quality; Market and prices |
| `cupping` | Cupping notes | Heading "Lot / sample", then a bullet list: Screen size; Moisture; Defects; Fragrance; Aroma; Body; Acidity; Sweetness; Balance; Finish; Cup quality; Score; Notes |
| `eudr` | Sustainability and EUDR check | Certifications; Traceability; Deforestation-free evidence; Labour; Gaps |
| `5w2h` | Action plan (5W2H) | What; Why; Where; When; Who; How; How much |

Headings are level 2, each followed by an empty paragraph unless stated.

**Photo reading:**
- `@anthropic-ai/sdk` (official SDK; no raw fetch), model `claude-opus-5-5`, `client.beta.messages.create`.
- `betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`, `max_tokens: 16000`, `output_config: { effort: "medium" }`. Non-streaming.
- Request options `{ timeout: 50_000, maxRetries: 1 }`; the route's `maxDuration = 60`.
- One image block (`base64`, `image/jpeg`) then the text "Type up this photo.", with this system prompt, verbatim:

  > You type up photos taken during meetings with coffee suppliers: whiteboards, handwritten pages, printed sheets and hand-drawn charts. Write out every word, number and label you can see, in the language it is written in, keeping its line breaks and the order a reader would follow. For a chart, give its title, the axis labels and every number or label shown. Do not summarise, translate, correct or add anything. Write [unreadable] for anything you cannot read. Reply with the text only, with no preamble. If the photo has no text at all, reply with exactly: [[EMPTY]]

- `stop_reason === "refusal"` → `failed`. A reply that is exactly `[[EMPTY]]` → `empty` (transcript null). Anything else → `done`.
- A missing `ANTHROPIC_API_KEY` → `failed`, with one log line `"Photo reading: ANTHROPIC_API_KEY is not set"`.

**Crop estimate** (spec "Crop estimate to sys"):
- One insert into `bi_crop_estimates`: `{ crop: "NN/NN", source_id, arabica, conilon, given_on: <visit_day>, origin: "call", note: "Given on the visit of {d Mon yyyy}, trip {KEY}", entered_by: <staff profileId>, in_stats: true }`.
- Crops offered: `cropOnIso(visit_day)` and the one after it. The crop flips on 1 April, as in sys's `crop.ts`.
- Figures are million 60-kg bags, each `> 0` and `< 150`, at least one given.
- Staff only. It never creates `bi_estimate_sources` rows.

**Packages:** `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-task-list`, `@tiptap/extension-task-item`, `@tiptap/extension-placeholder` (one 3.x version, peer React 19), and `@anthropic-ai/sdk`. Nothing else new.

**House rules:**
- Colours only from `cal-*`/`it-*` tokens; tap targets `[@media(hover:none)]:min-h-11`; the trip page Notes work one-handed at 375 px.
- Server actions in "use server" files exporting only async functions; failure codes in a `MESSAGES` map.
- Every Supabase and Storage call checks `{ error }`; a failure is never reported as success.
- No real Anthropic, Google, Storage or database calls in tests.
- New components live in their own files (`src/components/notes/`); keep every file under ~2,000 lines.
- Companies show as `fantasy_name ?? name`.

## Review Focus

1. **A traveller from the visited company** (their company is the note's `company_id`) must never receive an unshared note or its photo URLs, on the trip page, in the popover route, or in a signed URL. Pinned in Task 1 (`canReadNote`) and Task 6 (route).
2. **A link-only visitor's HTML holds no note text and no photo URLs.** Pinned in Task 7 (trip page test).
3. **Photos from phones:** a 4,000 px iPhone photo is resized to 2,000 px; a non-image or undecodable file is refused with its message; a failed upload keeps the typed text and shows the no-signal message. Pinned in Task 4.
4. **Re-planning the route or deleting the trip keeps every note.** The plan route moves notes to the new visit of the same company (earliest), and a deleted trip leaves notes with `trip_id` null. Pinned in Task 7.
5. **Claude refuses, times out or has no key:** the photo stays, shows "Couldn't read this photo" with "Try again", and the page never errors. Pinned in Task 5.

---

### Task 1: Tables, types and who may read or write

**Files:**
- Create: `supabase/migrations/20261206_company_visit_notes.sql`, `src/lib/notes/types.ts`, `src/lib/notes/access.ts`, `src/lib/notes/access.test.ts`
- Modify: `src/lib/auth/client-access.ts` (add `companyIds` to `ClientAccess`; `accessFor` already builds the set) and its test

**Interfaces:**
- Produces, in `types.ts` (client-safe):
  - `type TranscriptStatus = "pending" | "done" | "failed" | "empty"`
  - `interface NoteDoc { type: string; attrs?: Record<string, unknown>; content?: NoteDoc[]; text?: string; marks?: { type: string }[] }`
  - `interface NotePhoto { id: string; url: string | null; width: number | null; height: number | null; transcript: string | null; status: TranscriptStatus }`
  - `interface VisitNote { id: string; planItemId: string | null; companyId: string; content: NoteDoc; text: string; template: string | null; shareWithHost: boolean; authorName: string; mine: boolean; canEdit: boolean; canDelete: boolean; createdAt: string; updatedAt: string; photos: NotePhoto[]; cropEstimate: { crop: string; arabica: number | null; conilon: number | null; addedAt: string } | null }`
- Produces, in `access.ts` (server-only):
  - `type NoteReader = { kind: "staff"; profileId: string; name: string } | { kind: "client"; email: string; name: string; tripIds: string[]; companyIds: string[] }`
  - `readerFor(viewer: Viewer): Promise<NoteReader | null>`: null for public, or for a client with no access.
  - `canReadNote(r: NoteReader, n: { trip_id: string | null; company_id: string; share_with_host: boolean; author_email: string | null }): boolean`
  - `canWriteOnTrip(r: NoteReader, tripId: string): boolean`
  - `isAuthor(r: NoteReader, n: { author_profile_id: string | null; author_email: string | null }): boolean`
  - `canEditNote(r, n)` (author, and for a client also `canWriteOnTrip(r, n.trip_id)`)
  - `canDeleteNote(r, n)` (staff, or `canEditNote`)

- [ ] **Step 1: Write the SQL.**
  - Both tables exactly as the spec lists them, with the check constraints:
    - author XOR: `(author_profile_id is null) <> (author_email is null)`
    - `char_length(btrim(body_text)) <= 20000`
    - `transcript_status in (...)`
  - The two indexes.
  - `alter table … enable row level security` and `revoke all … from anon, authenticated` on both tables.
  - `insert into storage.buckets (id, name, public) values ('visit-note-photos', 'visit-note-photos', false) on conflict (id) do nothing`.
  - `crop_estimate_id uuid references public.bi_crop_estimates(id) on delete set null`.
  - Idempotent (`if not exists`), with a header comment: Daniel pastes it; no backfill.

- [ ] **Step 2: Write the failing tests** in `access.test.ts` (no database):
  - **Staff** `canReadNote` is true for everything.
  - **Client on the trip** (tripIds `["t1"]`, companyIds `["buyer"]`) reads an unshared staff note and another client company's note.
  - **Client from the visited company** (companyIds include the note's `company_id` `"host"`):
    - cannot read an unshared note by someone else;
    - can read a shared one;
    - can read their own unshared note (`author_email` equal after normalising).
  - **Client and a note whose `trip_id` is null:** cannot read it; staff can.
  - **Editing:**
    - `canEditNote`: staff on a client's note is false;
    - author on own note is true;
    - a client author whose tripIds no longer include the note's trip is false.
  - **Deleting:** `canDeleteNote` for staff on any note is true.

  In `client-access.test.ts`: `accessFor` returns `companyIds` sorted.

- [ ] **Step 3: Run them to verify they fail.** Run `npx vitest run src/lib/notes/access.test.ts src/lib/auth/client-access.test.ts`. Expected: FAIL.

- [ ] **Step 4: Implement `types.ts`, `access.ts` and the `companyIds` addition.** `readerFor` uses `clientAccess(viewer.email)`.

- [ ] **Step 5: Run the tests to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 6: Commit.** `git add` the files, then `git commit -m "feat(notes): tables, types and who may read or write a note"`.

### Task 2: The note document, its plain text, and the templates

**Files:**
- Create: `src/lib/notes/doc.ts`, `src/lib/notes/doc.test.ts`, `src/lib/notes/templates.ts`, `src/lib/notes/templates.test.ts`

**Interfaces:**
- Consumes: `NoteDoc` (Task 1).
- Produces:
  - `cleanDoc(input: unknown): NoteDoc | null`. It keeps only these nodes:
    - `doc`, `paragraph`, `heading` (attrs.level 2 or 3), `bulletList`, `orderedList`, `listItem`, `taskList`, `taskItem` (attrs.checked boolean), `text` (string), `hardBreak`;
    - and only the marks `bold` and `italic`.

    Unknown nodes are dropped with their children, except unknown block nodes whose text children are kept as a paragraph. A non-object input gives null.
  - `docText(doc: NoteDoc): string`. Blocks are separated by newlines, list items prefixed with `- `, task items with `[x] ` / `[ ] `, and the result is trimmed.
  - `EMPTY_DOC: NoteDoc`
  - `interface NoteTemplate { id: string; name: string; doc: NoteDoc }`
  - `TEMPLATES: NoteTemplate[]`, in the Global Constraints order
  - `templateById(id: string): NoteTemplate | undefined`

- [ ] **Step 1: Write the failing tests.**
  - **`cleanDoc`:**
    - It drops a `{ type: "image", attrs: { src: "javascript:…" } }` node and a `link` mark.
    - It keeps bold and italic.
    - It turns `heading` level 1 into level 2.
    - It returns null for `"<p>hi</p>"`.
  - **`docText`** on a doc with a heading "Strengths", a paragraph "Good cup", a task list with checked "Send samples" and unchecked "Call João" gives exactly `"Strengths\nGood cup\n[x] Send samples\n[ ] Call João"`.
  - **`TEMPLATES`:**
    - The ids are exactly `["supplier-visit","minutes","swot","crop-report","cupping","eudr","5w2h"]`.
    - `docText(templateById("swot")!.doc)` is `"Strengths\nWeaknesses\nOpportunities\nThreats"`.
    - Every template passes `cleanDoc` unchanged.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/lib/notes/doc.test.ts src/lib/notes/templates.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement both files**, pure and client-safe.

- [ ] **Step 4: Run the tests to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(notes): note documents, plain text and templates"`.

### Task 3: Saving and deleting notes

**Files:**
- Create: `src/app/trips/[key]/note-actions.ts` ("use server"), `src/app/trips/[key]/note-actions.test.ts`, `src/lib/notes/load.ts`, `src/lib/notes/load.test.ts`
- Modify: `src/app/trips/[key]/action-helpers.ts` (`MESSAGES`)

**Interfaces:**
- Consumes: Tasks 1–2; `getViewer`, `attempt`, `revalidateTrip`.
- Produces:
  - `saveVisitNoteAction(itemId: string, input: { noteId?: string; content: unknown; shareWithHost: boolean; template?: string | null; expectPhotos?: boolean }): Promise<ActionResult<{ noteId: string }>>`
  - `deleteVisitNoteAction(noteId: string): Promise<ActionResult>`
  - `setTranscriptAction(photoId: string, text: string): Promise<ActionResult>`
  - `notesForItems(itemIds: string[], reader: NoteReader): Promise<Record<string, VisitNote[]>>` (load.ts; photo `url` filled by Task 4's signer, `null` until then; newest first)

- [ ] **Step 1: Write the failing tests** (`fakeAdmin`; mock `getViewer`, `clientAccess` and `next/cache`).
  - **A new staff note:** inserts into `company_visit_notes` with:
    - `company_id`, `trip_id`, `plan_item_id`, `visit_day` and `visit_title` from the item;
    - `content` = cleaned doc, `body_text` = `docText`;
    - `share_with_host`, `template`;
    - `author_profile_id` = staff id, `author_email` null, `author_name` = viewer name.
  - **A client note:** sets `author_email` (normalised) and `author_name` from `clientAccess`.
  - **Refusals:**
    - On a non-visit or company-less item: `"Notes are only for company visits."` (`NOT_A_COMPANY_VISIT`).
    - From a public viewer: `"Sign in to write notes."` (`SIGN_IN_FOR_NOTES`).
    - From a client not on the trip: the same `SIGN_IN_FOR_NOTES`.
    - Empty text with `expectPhotos` false: `"Write something or add a photo."` (`EMPTY_NOTE`).
    - 20,001 characters of text: `"Keep a note under 20,000 characters."` (`NOTE_TOO_LONG`).
  - **Editing:** updates `content`, `body_text`, `share_with_host` and `updated_at`, and leaves author fields alone. Someone else's note: `"Only the author can change this note."` (`NOT_NOTE_AUTHOR`).
  - **Deleting:**
    - staff deleting a client's note removes its photos' storage objects (Task 4 helper; here assert a call to `storage.from("visit-note-photos").remove([...paths])`) and then the row;
    - a client deleting another's note gets `NOT_NOTE_AUTHOR`.
  - **`notesForItems` for a host-company client:** the unshared note is absent, and `mine`/`canEdit` are set per reader.

  Add a `storage` stub to `fakeAdmin` if it has none: `storage.from(bucket)` with `remove`, `createSignedUrls`, `createSignedUploadUrl` and `download`, each recorded in `calls` and failable via `failures["storage:<op>"]`.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/app/trips/[key]/note-actions.test.ts src/lib/notes/load.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** Every write checks `{ error }`. A Storage failure on delete stops before the row is deleted.

- [ ] **Step 4: Run the tests to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(notes): save, edit and delete visit notes"`.

### Task 4: Photos — resize in the browser, upload straight to Storage, view through signed URLs

**Files:**
- Create: `src/lib/notes/resize.ts` (browser), `src/lib/notes/resize.test.ts`, `src/lib/notes/photos.ts` (server-only signer/remover), `src/lib/notes/photos.test.ts`
- Modify: `src/app/trips/[key]/note-actions.ts` (+ test), `src/lib/notes/load.ts` (fill `url`)

**Interfaces:**
- Produces:
  - `resizeToJpeg(file: File, maxSide = 2000): Promise<{ blob: Blob; width: number; height: number }>`. It uses `createImageBitmap` and a canvas, quality 0.85. It throws `Error("NOT_A_PHOTO")` when the file isn't `image/*` or can't be decoded.
  - `photoUploadsAction(noteId: string, photos: { width: number; height: number }[]): Promise<ActionResult<{ photoId: string; path: string; token: string }[]>>`. It inserts photo rows with status `pending` and `sort` continuing the note's photos, and returns `createSignedUploadUrl` tokens. More than 10 photos in total gives `"Up to 10 photos per note."` (`TOO_MANY_PHOTOS`); a non-author gets `NOT_NOTE_AUTHOR`.
  - `deletePhotoAction(photoId: string): Promise<ActionResult>`: removes the object, then the row.
  - `signPhotoUrls(paths: string[]): Promise<Map<string, string>>`: one `createSignedUrls` call, 3,600 s.

- [ ] **Step 1: Write the failing tests.**
  - **`resize.test.ts`** (stub `createImageBitmap` and the canvas):
    - a 4000×3000 bitmap gives width 2000, height 1500, type `image/jpeg`;
    - a 1200×900 one is not upscaled;
    - a `text/plain` file and a decode failure both throw `NOT_A_PHOTO`.
  - **Actions:**
    - `photoUploadsAction` with 2 photos on a note that has 9 gives `TOO_MANY_PHOTOS` and no insert.
    - With 2 on a note with 0: two `pending` rows with paths `{noteId}/{photoId}.jpg`, and two `createSignedUploadUrl` calls.
    - `deletePhotoAction` with a failing Storage remove leaves the row.
  - **`notesForItems`:** fills `url` from one batched `createSignedUrls` call, and never signs photos of notes the reader can't read.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/lib/notes src/app/trips/[key]/note-actions.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.** The browser uploads with the browser Supabase client from `src/lib/supabase/client.ts`: `storage.from("visit-note-photos").uploadToSignedUrl(path, token, blob, { contentType: "image/jpeg" })`.

- [ ] **Step 4: Run the tests to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(notes): photos resized in the browser and stored privately"`.

### Task 5: Claude types up each photo

**Files:**
- Create: `src/lib/notes/transcribe.ts` (server-only), `src/lib/notes/transcribe.test.ts`, `src/app/api/visit-notes/photos/[id]/read/route.ts`, its `route.test.ts`
- Modify: `package.json` (add `@anthropic-ai/sdk`)

**Interfaces:**
- Produces:
  - `transcribePhoto(jpeg: Uint8Array): Promise<{ status: "done"; text: string } | { status: "empty" } | { status: "failed" }>`
  - `POST /api/visit-notes/photos/[id]/read`:
    - Allowed for the note's author or staff; otherwise 403.
    - Downloads the object, calls `transcribePhoto` and saves `transcript` + `transcript_status`.
    - Returns `{ status, transcript }`.
    - `export const maxDuration = 60`.

- [ ] **Step 1: Write the failing tests** (`vi.mock("@anthropic-ai/sdk")`; no network).
  - **The request:**
    - `client.beta.messages.create` is called with model `claude-opus-5-5`, `max_tokens: 16000`, `betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"` and `output_config: { effort: "medium" }`;
    - the system prompt equals the Global Constraints text;
    - the image block is base64 `image/jpeg`;
    - the request options are `{ timeout: 50000, maxRetries: 1 }`.
  - **Results:**
    - The text `"Preço 2027\nArábica 52"` gives `done` with that text.
    - `"[[EMPTY]]"` gives `empty`.
    - `stop_reason: "refusal"` gives `failed`.
    - A thrown `Anthropic.APIError` gives `failed`.
    - A missing `ANTHROPIC_API_KEY` gives `failed`, with the one log line and no SDK call.
  - **The route:**
    - A client who isn't the author gets 403.
    - The author gets 200 and the row updated to `done`.
    - A Storage download error gives `failed` saved, and 200 with `{ status: "failed" }`.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/lib/notes/transcribe.test.ts src/app/api/visit-notes`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Install `@anthropic-ai/sdk`.
  - Write `transcribe.ts` from the skill's TypeScript patterns: typed errors (`Anthropic.APIError`), check `stop_reason` before reading `content`, and join text blocks only.
  - In the route, read the viewer with `readerFor`.

- [ ] **Step 4: Run the tests to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(notes): Claude types up each photo"`.

### Task 6: The editor and the Notes section

**Files:**
- Create: `src/components/notes/NoteEditor.tsx`, `src/components/notes/VisitNotes.tsx`, `src/components/notes/NotePhotos.tsx`, their `.test.tsx`; `src/app/api/visit-notes/route.ts` (GET `?itemId=`) and `route.test.ts`
- Modify: `package.json` (TipTap packages)

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  - `NoteEditor({ value, onChange, editable, placeholder }: { value: NoteDoc; onChange?: (doc: NoteDoc) => void; editable: boolean; placeholder?: string })`. When editable, it shows a toolbar: Bold, Italic, Heading, Bullet list, Numbered list, Tick boxes. The buttons have `aria-label`s with those names and `aria-pressed`.
  - `VisitNotes({ itemId, tripKey, initial, canWrite, surface }: { itemId: string; tripKey: string; initial: VisitNote[]; canWrite: boolean; surface: "calendar" | "trip" })`
  - `GET /api/visit-notes?itemId=` returns `{ notes: VisitNote[]; canWrite: boolean }`; 401 for a public viewer.

- [ ] **Step 1: Write the failing tests.** If ProseMirror can't run in jsdom, mock `NoteEditor` in the other tests and test its toolbar only.
  - **`VisitNotes`:**
    - It lists notes newest first, each with author, time and, if shared, the tag "Shared with host".
    - An empty composer offers "Start from a template". Picking "SWOT" fills the composer with the SWOT doc.
    - The "Share with host" checkbox is unticked by default and is sent as `shareWithHost`.
    - Save calls `saveVisitNoteAction` with the editor doc.
    - Own notes show Edit and Delete. Others' notes show Delete only for staff (`canDelete`).
  - **`NotePhotos`:**
    - The `pending` status shows "Reading…".
    - The `failed` status shows "Couldn't read this photo" and a "Try again" button that POSTs to `/api/visit-notes/photos/{id}/read`.
    - The `empty` status shows "No text in this photo".
    - A `done` transcript is shown and, for the author, editable (saved with `setTranscriptAction`).
    - With 10 photos, "Add photos" is disabled with "Up to 10 photos per note."
    - An upload failure shows the no-signal message and keeps the composer's text.
  - **The route:**
    - A public viewer gets 401.
    - A host-company client gets only shared and own notes.
    - Staff get all notes and `canWrite: true`.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/components/notes src/app/api/visit-notes/route.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **Install** the TipTap packages.
  - **`NoteEditor`:** `useEditor` with StarterKit (headings limited to levels 2–3), TaskList, TaskItem (nested) and Placeholder.
    - Paste keeps bold, italic and lists only. StarterKit's schema does this once other extensions are absent.
    - `immediatelyRender: false` for server rendering.
  - **`VisitNotes`:**
    - **Adding photos:** if the note isn't saved yet, save it first with `expectPhotos: true`, then resize, upload and POST read for each photo in turn.
    - **Mobile:** buttons get `[@media(hover:none)]:min-h-11`.
    - **Surfaces:** `surface` picks the `cal-*` or `it-*` tokens.

- [ ] **Step 4: Run the tests to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(notes): rich-text editor with templates and the Notes section"`.

### Task 7: Notes on the calendar and the trip page; notes survive re-planning and trip deletion

**Files:**
- Modify:
  - `src/components/calendar/VisitPopover.tsx` (a Notes section fetching `/api/visit-notes?itemId=` when `item.companyId`)
  - `src/app/trips/[key]/page.tsx` (load notes for staff and clients only)
  - `src/components/itinerary/ItineraryPage.tsx` (pass notes down; `VisitNotes` under each visit row with a company)
  - `src/lib/planner/plan-trip.ts` (re-point notes before deleting old rows)
  - their tests, and `src/app/trips/[key]/actions.test.ts` (trip deletion)

**Interfaces:**
- Consumes: `notesForItems`, `readerFor`, `VisitNotes`.
- Produces: `ItineraryPage` prop `notes?: Record<string, VisitNote[]>` and `noteWriter?: boolean`. Absent means no Notes section.

- [ ] **Step 1: Write the failing tests.**
  - **Trip page:**
    - Rendered for a public viewer, its HTML contains neither a note's text nor `visit-note-photos`, and `notesForItems` is not called.
    - For a client on the trip, the Notes section shows under the visit with that visit's notes.
  - **`VisitPopover`:** shows "Notes" for a company visit and not for a free-text visit.
  - **`plan-trip.test.ts`:** with `replace: true`, a note on the old Cooxupé visit gets `plan_item_id` = the new Cooxupé visit's id (the earliest when it's visited twice). A note on a company no longer in the plan gets `plan_item_id` null and keeps its other fields.
  - **`actions.test.ts`:** `deleteTripAction` makes no call to `company_visit_notes` or `company_visit_note_photos`. The database's `on delete set null` keeps them.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/app/trips src/components/itinerary src/components/calendar/VisitPopover src/lib/planner/plan-trip.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `plan-trip.ts` inserts the new rows with `.select("id, kind, company_id, day, start_min")`.
  - Before deleting `oldIds`, it reads notes with `plan_item_id in oldIds` and updates each to the earliest new visit with the same `company_id`, else null. It checks `{ error }` on each.

- [ ] **Step 4: Run the tests to verify they pass.** Same command, then `npx vitest run`. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(notes): notes on the calendar and trip page; kept through re-planning"`.

### Task 8: Crop estimate to sys (last; may ship after 18 Dec)

**Files:**
- Create: `src/lib/crop-estimates/crop.ts` (`cropOnIso`, `nextCrop`, copied from sys's `src/lib/bi/estimates/crop.ts`), `src/lib/crop-estimates/source.ts`, `src/components/notes/CropEstimateBox.tsx`, and tests for each
- Modify: `src/app/trips/[key]/note-actions.ts` (+ test), `src/components/notes/VisitNotes.tsx` (+ test), `src/lib/notes/load.ts` (fill `cropEstimate`)

**Interfaces:**
- Consumes: `brandWord`, `sameCompany` from `src/lib/companies/same-company.ts` (hosts plan, Task 1). If that file isn't on the branch yet, match by `company_id` only and leave a ledger note.
- Produces:
  - `estimateSourceFor(companyId: string): Promise<{ id: string; name: string } | null>`
  - `addCropEstimateAction(noteId: string, input: { crop: string; arabica: number | null; conilon: number | null }): Promise<ActionResult<{ addedAt: string }>>`
  - `CropEstimateBox({ note, visitDay, companyName }: …)`

- [ ] **Step 1: Write the failing tests.**
  - **Crop years:** `cropOnIso("2026-12-14")` is `"26/27"`; `nextCrop("26/27")` is `"27/28"`; `cropOnIso("2027-04-01")` is `"27/28"`.
  - **`estimateSourceFor`:**
    - It finds the source whose `company_id` is the visited office.
    - Else it finds one linked to a same-name office (a Cooxupé Santos visit finds Cooxupé's source).
    - Else it returns null.
  - **`addCropEstimateAction`:**
    - It inserts exactly the Global Constraints payload; for trip `RIC-DEC26` and visit day 2026-12-14 the note is `"Given on the visit of 14 Dec 2026, trip RIC-DEC26"`.
    - It sets the note's `crop_estimate_id`.
    - A client gets `STAFF_ONLY`.
    - Both figures null gives `"Give arabica, conilon or both."` (`NO_FIGURES`).
    - 150 gives `"Figures are million bags, between 0 and 150."` (`BAD_FIGURES`).
    - A crop outside the two offered gives `"Pick this crop or the next."` (`BAD_CROP`).
    - No source gives `NO_ESTIMATE_SOURCE` with the "isn't an estimate source" copy, and no insert.
    - A second add on the same note gives `"Already added. Correct it in sys."` (`ALREADY_ADDED`).
  - **`CropEstimateBox`:**
    - It shows for staff only.
    - It offers the two crops and shows the total.
    - After adding, it shows "Added to crop estimates · 14 Dec 2026" and no inputs.
    - Picking the "Crop and harvest report" template opens the box.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/lib/crop-estimates src/components/notes src/app/trips/[key]/note-actions.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the tests to verify they pass.** Same command, then `npx vitest run`, `npx tsc --noEmit`, `npx next build`. Expected: all pass.

- [ ] **Step 5: Commit.** `git commit -m "feat(notes): send a host's crop estimate to sys"`.
