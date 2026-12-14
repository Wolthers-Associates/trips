# Meeting notes: the page — design

Status: approved by Daniel on 2026-12-13 ("that's it"). What he decided, all that day:

- The note is **a page, not a board** (he picked "a").
- The [mockup](https://claude.ai/artifact/WzvWvya3J2ru8eNwjq1ekM) is right ("that's perfect"): iPad during the meeting, reading back, phone.
- Linking means all three things drawn there.
- Sharing a meeting by QR code and cupping together are wanted, as later pieces ("that's it").
- One device at a time on a note is enough.

A reviewer read this document as a builder would on 2026-12-13; its points are folded in.

Everything else is marked "Claude's call". This document builds on [meeting notes phase 1](2026-12-04-meeting-notes-design.md) and [full screen and recording](2026-12-06-notes-full-screen-and-recording-design.md), both live.

## Why

Daniel, 2026-12-13: "we need to improve the note taking on meetings, it is not functional as is". He wants "an actual note taking app, think of freeform meets notes", with "audio, meeting recordings and typing at same time, or taking pictures and linking it all together", and to "write with pen on ipad".

Today a note is one column of typed text. Its photos and recordings sit in lists under it. Full screen opens only from Add or Edit. Nothing can be drawn, moved or tied to a moment in the recording.

## Three pieces, in this order

1. **The note page.** This document.
2. **Share this meeting.** A QR code lets hosts and guests of guests into one meeting to add their own notes.
3. **Shared cupping.** People cup together, blind, with the QC system's card and flavour wheel.

Pieces 2 and 3 get their own designs. What Daniel has already decided about them is kept at the end, so it isn't lost. Each piece works on its own when it ships.

## Goals (piece 1)

- Tapping a note opens it over the whole screen, on a phone, an iPad and a laptop.
- A note is a page that scrolls. On it you type, draw with a pen, and place photos where you want them.
- A note has a type (the seven templates) and sections you can add, fold, jump between and reorder.
- With an Apple Pencil on an iPad you circle, underline, highlight and handwrite. A finger does the same on a phone.
- Blocks and photos can be dragged to a new place. Image files can be dropped in from a laptop.
- Recording runs while you type, draw and take photos. Every line, stroke and photo made during a recording remembers the moment.
- Afterwards, tapping a line, stroke or photo plays the recording from that moment, with the transcript alongside.
- Two things can be linked, so tapping one jumps to the other.
- No signal loses nothing: text, ink, photos and recordings wait on the device and go up later.
- A note drawn on an iPad still reads correctly on a phone and a laptop.

## Non-goals

- No endless board, and no free placing of text boxes anywhere on the screen.
- No two people typing in the same note at once. Piece 2 gives each person their own page.
- No turning handwriting into typed text. Ink stays ink. (Later, AI could read a drawing as it reads a photo.)
- No shape tools (straight lines, boxes, text boxes), no tables, no video.
- No recording in the background. As today, leaving the screen stops the take.
- No links to other notes or other meetings.
- No version history. Undo covers the session.
- No change to who can read or write a note. "Share with host" stays as it is until piece 2.
- No trip report and no PDF of a note. That is still phase 2 of the first notes design.

## Anti-goals

- Anything typed, drawn, photographed or recorded must never be lost: not by a closed tab, a dead signal, a second device or a failed upload.
- A note written before this change must open and read as it did. No SQL backfill.
- A photo is deleted only on purpose, after a question. Never as a side effect of editing text.
- Nothing is shared with a host that isn't shared today.

## Approaches

| Way | Trade-off | Decision |
|---|---|---|
| **1. Extend today's editor (TipTap). Ink belongs to the thing it is drawn on.** | Existing notes open unchanged. A note drawn on the iPad lines up on a phone and in a report. The most work on the pen. | **Chosen** (Claude's call; Daniel left the how open) |
| 2. One transparent ink sheet over the whole page, strokes stored by page position | Quick. But text wraps differently on a narrower screen, so a circle drawn on the iPad lands on the wrong words on a phone. | Rejected |
| 3. A ready-made whiteboard library with a page laid on it | Good pen from day one. But it is the board Daniel turned down: poor for typing on a phone, existing notes need converting, hard to turn into a report. | Rejected |

## Design

Unless a line says otherwise, the choices below are Claude's calls within what the mockup shows.

### Opening a note

- In a visit's Notes section, each note is a row: author, time, the first line of its text, how many photos and recordings, and the "Shared with host" tag. The cards that showed the whole note go.
- Tapping a row opens the note over the whole screen, for reading.
- The author sees **Edit** there, which turns the same screen into the writing screen. "Add a note" and "Continue your note" open the writing screen directly.
- Delete moves into a **More** menu on the screen. The rules for who may edit and delete don't change.
- The screen is the existing `NoteScreen` dialog: over everything, Escape closes, focus goes in and comes back.

### The writing screen

**iPad and laptop** (page area 900 px wide or more):

- **Top bar:** Close, the company and the visit's day and time, the note type menu, Share with host, the save state, Done.
- **Tool bar:** Type, Pen, Marker, Eraser, Select. Then the ink colours (black, red, blue, green) while a drawing tool is on, or the formatting buttons while Type is on. Then Undo, Redo, Photo, Link. Record sits at the right end; while recording it shows the red dot, the time and Stop, as today.
- **Side list:** the sections, "Add section", and a count of photos and recordings.
- **The page:** one white column, at most 860 px wide, with a narrow margin on the left for time marks.

**Phone** (narrower than that):

- **Top bar:** Close, the company and time, Done.
- **Recording strip** under it, only while recording: red dot, time, Stop.
- **Sections** as a row of chips that scrolls sideways, with a "+" at the end.
- **The page**, full width.
- **Bottom bar,** riding on the keyboard as today: Type, Pen, Photo, Record, More. More holds Marker, Eraser, Select, the colours, Undo, Redo, Link, the note type and Share with host. (The mockup had Link in the bar; Record takes its place because starting a recording must be one tap.)

Every control is at least 44 px on a touch screen.

### Typing

- Bold, italic, heading, bullet list, numbered list and tick boxes, as today.
- New: **underline** and **highlight** as text formatting.
- Pasted text keeps lists, bold, italic, underline and headings, and drops everything else, as today.

### Note types and sections

- **Note type** is today's seven templates, in a menu at the top instead of a select that only shows on an empty note.
  - On an empty note, picking a type fills the page with its sections.
  - On a note with text, picking a type adds the sections the note doesn't have yet, at the end. It never removes or changes anything written.
- **A section** is a heading and everything under it, up to the next heading of the same size. No new structure is stored: today's templates and old notes already work this way.
- The side list (or the chips on a phone) shows the sections. Tapping one scrolls to it. Dragging one in the side list moves the whole section. On a phone, sections are reordered with "Move up" and "Move down" in the chip's menu.
- A section can be folded on the page. Folding is remembered on that device only.
- **Add section** offers:
  - Blank section
  - Action items (a heading and tick boxes)
  - Cupping notes (one lot, the list today's Cupping template uses)
  - SWOT
  - Crop estimate (staff only; opens the crop estimate panel, below)
  - Drawing page (an empty area to draw in)
- A new section goes after the section the cursor is in, or at the end.

### Crop estimate (staff)

- The existing crop estimate box stays outside the note's text. It becomes a staff-only panel on the note screen, in reading and in writing, opened from More, from Add section, or by the Crop and harvest report type as today.
- It works on any note, not only the staff member's own, as today. Clients never see it.
- A note that has already sent an estimate shows "Added to crop estimates · {date}" in a line under the top bar, to staff only.
- It arrives with step 2, when the cards go.

### The pen

**Tools**

- **Pen:** black, red, blue or green. With an Apple Pencil, pressing harder draws thicker.
- **Marker:** wide, yellow, see-through.
- **Eraser:** removes each whole stroke it touches.
- **Select:** draw a loop around strokes to move or delete them.
- **Undo and Redo** act on the tool that is on: strokes while a drawing tool is on, typing while Type is on.

**Who draws**

- With a drawing tool on, an Apple Pencil draws and a finger scrolls.
- On a device where no Pencil has been seen, a finger draws while a drawing tool is on, and two fingers scroll. This covers phones and iPads without a Pencil.
- On a laptop the mouse draws while a drawing tool is on.
- With Type on, nothing draws; taps place the cursor.
- A palm resting on the screen while the Pencil is down is ignored.

**Where a stroke lives.** A stroke belongs to the thing it starts on, and is stored as a share of that thing's width. So it keeps its shape and grows or shrinks with the thing on any screen.

| The stroke starts on | What happens |
|---|---|
| A photo | It belongs to the photo. It stays exactly where it was drawn on the picture, at any size. |
| A drawing area | It belongs to the drawing. The area grows taller when you draw near its bottom edge. |
| Below the end of the page | A new drawing area is made there, and the stroke goes in it. |
| Typed words, with the Marker | The words it passes over are highlighted. It becomes text formatting, so it stays on those words however the line wraps. |
| Typed words, with the Pen, as a flat line under them | Those words are underlined in the pen's colour, drawn to look hand-made. Text formatting, as above. |
| Typed words, with the Pen, as a closed loop around them | Those words are circled in the pen's colour. Text formatting, as above. |
| Typed words, anything else (an arrow, a scribble, a handwritten word in the margin) | It stays ink, belonging to that paragraph. On a screen of another width it keeps its shape and its start, but the words under it may have wrapped differently. This is the one known limit. |

- A stroke that starts on one thing and ends on another (an arrow from a photo to a line) also links the two, as the Link button would. On a phone, where the photo sits under the text and the arrow no longer reaches, the link still works.
- Ink on a block moves with the block when it is dragged.
- **Ink is removed only on purpose:** by the Eraser, by Select and delete, or with a drawing area the author removes after "Remove this drawing?". Nothing else deletes a stroke.
  - When two paragraphs are joined, the second one's ink moves to the paragraph that remains.
  - When a paragraph with ink is deleted or typed over, its strokes are hidden, not deleted. Undo brings the paragraph back with them.
  - A drawing area whose strokes exist but which no page mentions (see "The same note on two devices") shows at the end of the page.

### Photos in the page

- **Adding:** the Photo button (camera or library on a phone, a file picker on a laptop), dropping image files on the page, or pasting an image. The photo lands where the cursor is, or where it was dropped.
- Resizing, the upload link, the private bucket and AI reading stay as they are.
- **Size:** a photo is "beside text" or "full width", switched on the photo itself. Beside text takes the right 40% of the page when the page is 700 px wide or more; on a narrower screen every photo is full width.
- **Under each photo:** when it was taken, and the AI's typed version, folded, editable as today.
- **Limit:** 30 photos per note, up from 10, since the page is now built around them.
- **Removing:** "Remove this photo?" deletes it at once, file included, as today. It can't be undone. Backspace next to a photo selects it first.
- **While recording:** the camera opens inside the page, so the recording doesn't stop. See "Two tests first".
- **No signal:** a photo is kept on the device and shown from there until it uploads, like a recording. AI reading starts once it is up.
- **A photo the page doesn't mention** always shows at the end of the page. This holds for old notes and for any edit that drops a photo's block without the Remove question (a selection typed over, a version kept from another device). A photo's file is never deleted by such an edit.

### Drag and drop

- Every block (paragraph, heading, list, photo, drawing) has a handle in the left margin. Dragging it moves the block; a line shows where it will land.
- On a touch screen, a long press on the handle lifts the block. If that proves unreliable in iPhone or iPad Safari, the handle's menu gets "Move up" and "Move down" instead, and dragging stays a laptop feature.
- Dropped image files become photos.

### Links

1. **Time links** are automatic. See "Recording and time marks".
2. **The Link button:** tap Link, then tap two things (a paragraph, heading, list item, photo or drawing). Each then shows a small link chip. Tapping a chip scrolls to the other and flashes it. A thing can have several links. The chip's menu removes one.
3. **Pen arrows** are ink; one that joins two things links them too.

### Recording and time marks

- Recording works as it does today: takes, five-minute parts, kept on the device until uploaded, the screen kept awake, a take stopped when the screen is left.
- Each thing made is stamped with the time on the clock, whether or not anything is recording:
  - a paragraph, heading or list item when its first character is typed (later edits don't move the stamp);
  - a stroke when it starts;
  - a photo when it is taken.
- A stamp can be played when one of the note's recordings covers that time. Each part already stores when it started and how long it is, so the stamp finds its part. Stamping by the clock, not by the take, means a recording made on one device covers what is written on another, and in piece 2 a guest's page can be tied to the meeting's recording.
- The left margin shows a playable stamp as a time (for example 09:12). That clock is the note's recordings laid end to end, so it matches the player. A stamp no recording covers shows nothing.
- **Transcripts get times.** The instruction to Gemini changes so each line starts with its time within the part, for example `[03:12] Speaker 1: …`. Transcripts made before this have no times: they still show, as one block per part, and tapping one plays that part from its start. "Type up again" (staff and the author) remakes one with times.

### Reading back

- The reading screen has a **player bar** when the note has recordings: play and pause, the position and total, a timeline across all the parts end to end, and speed (1×, 1.5×, 2×). The timeline shows a line at each section and a square at each photo.
- Tapping a line, stroke or photo that has a stamp plays from 5 seconds before it, since people write just after they hear.
- A photo has a corner button for the larger view, because a tap now plays.
- The **transcript** opens beside the page (900 px or more) or as a sheet from the bottom (phone). It follows the playback, with the current line marked. Between its lines it shows "You took a photo" and "You wrote …" at their times. Tapping a transcript line plays it.
- While playing, the thing on the page whose stamp was passed most recently is marked. The page doesn't scroll by itself.
- A part still waiting on another device shows as a grey gap in the timeline.
- In the writing screen, tapping a time in the margin plays from there too.

### Saving

- There is no Save button. Changes are kept on the device as they happen, and sent a few seconds after the last change and again on Done or Close.
- The top bar says where things stand: "Saving…", "Saved", or "Saved on this iPad · uploads when there's signal" (iPhone, phone or computer, as fits).
- What is kept on the device moves from the browser's small text storage to IndexedDB, which the recordings already use, because ink and photos don't fit in the former. It is kept per person, as drafts are today.
- A new note still gets its id on the device when its screen first opens.
- **The same note on two devices:** one device at a time is enough (Daniel, 2026-12-13: "no, one device is enough"). So there is no live syncing between devices and no merging of text. Strokes merge anyway, since each is saved on its own. For the text, if the note changed elsewhere since this device loaded it, the device is told and asks: "This note was changed on another device", with Load that version or Keep mine. Whichever is kept, photos and drawing areas the other version had still show at the end of the page.
- "Discard changes" goes, since there is no unsaved state. "Delete this note" is in More, with today's question.
- The 20,000-character limit on a note's text stays.

### Notes written before this

- They open as they are. Their headings become sections.
- Their photos, which no page mentions yet, show at the end of the page in their order. The first time the author edits the note, they are written into the page there and can be moved.
- Their recordings play in the player. Nothing on the page has a stamp.
- Notes written after this change by typing only, with a recording running, are stamped like any other.

### Data (SQL for Daniel to paste; no backfill)

One new table, file `supabase/migrations/20261213_visit_note_ink.sql`:

- `company_visit_note_ink`, one row per stroke:
  - `id` uuid primary key, chosen on the device;
  - `note_id` uuid not null, references `company_visit_notes(id)` on delete cascade;
  - `block_id` uuid not null: the id of the photo, drawing or paragraph it belongs to;
  - `tool` text not null, checked in (pen, marker);
  - `color` text not null, checked in (black, red, blue, green, yellow);
  - `width` real not null, as a share of the block's width;
  - `points` jsonb not null: a flat list of x, y and pressure, x and y as shares of the block's width;
  - `made_at` timestamptz not null: when the stroke started, from the device's clock;
  - `hidden` boolean not null default false: its paragraph was deleted or typed over;
  - `created_at` timestamptz not null default `now()`.
- An index on (`note_id`, `block_id`). RLS on with no policies, revoked from anon and authenticated, as the other notes tables. Ends with `notify pgrst, 'reload schema';`. Safe to run twice.

No other table changes. The rest lives in the note's `content`, which the server's cleaner (`cleanDoc`) must now let through and check:

- every block has an `id` (uuid), and may have a stamp (`at`, a time on the clock);
- a `photo` block: `photoId` (must be a photo of this note, or the block is dropped) and `size` (side or full);
- a `drawing` block: its height as a share of its width;
- text formatting: underline, highlight, and the pen's underline and circle with their colour;
- the note's links: pairs of block ids, at most 200, dropped when either end is gone.

The server never deletes a stroke because its block left the page; see "Ink is removed only on purpose". `body_text` ignores photos and drawings.

## Two tests first, on real devices

Throwaway pages under `/dev/notes`, tried by Daniel on his iPad and iPhone from a preview link, before the rest is planned in detail. Their results decide details above.

1. **Apple Pencil in Safari.** iPadOS turns Pencil writing into typed text inside a text box (Scribble). The test checks that the Pencil draws cleanly over the page while a drawing tool is on, that a finger scrolls at the same time, that a resting palm is ignored, and that the line keeps up with the tip.
   - **If it fails:** the pen draws on photos and drawing areas only. Typed words get underline and highlight from the formatting buttons, and there is no ink over paragraphs and no pen underline or circle. Daniel is told before step 5 is planned.
2. **A photo during a recording.** Opening the iPhone's own camera can interrupt the microphone. The test compares the phone's camera with a camera inside the page, on iPhone Safari and Android Chrome. If only the in-page camera keeps the take alive, it is used while recording, and the phone's own camera (better pictures) when nothing records.
   - **If neither keeps the take alive:** the take stops for the photo and a new one starts by itself straight after. A meeting can have several recordings, and clock stamps keep everything lined up.
3. **Dragging a block with a finger** in iPhone and iPad Safari, to decide between long-press dragging and the Move up / Move down fallback.

## Constraints

- Nothing deploys to production 13–18 Dec. This ships after RIC-DEC26.
- Colours only from the `cal-*` / `it-*` tokens. The ink colours and the marker need tokens of their own for both themes; `globals.test.ts` pins the token count, so the count changes on purpose.
- New packages, at most: `perfect-freehand` (drawing a stroke's outline), TipTap's underline and highlight extensions at the version already used, and TipTap's unique-id and drag-handle extensions only if their licence is MIT. Otherwise the same is written in the repo.
- Server actions in a "use server" file with messages in `MESSAGES`. Every Supabase and Storage call checks `{ error }`.
- Companies show as `fantasy_name ?? name`.
- SQL goes to Daniel to paste. Never run SQL against the shared database.
- Files stay under about 2,000 lines. The pen, the player, the transcript panel, the side list and the device store each get a file of their own.
- No real Anthropic, Google or Storage calls in tests.
- Both surfaces keep working: the staff calendar's visit panel and the trip page.

## Order of work (Claude's call)

Each step can ship on its own after 18 Dec:

1. The three tests.
2. Notes open full screen for reading; rows in the Notes section; saving without a Save button; the device store.
3. Note type menu, sections, the side list, Add section.
4. Photos in the page, drag and drop, photos kept without signal.
5. The pen.
6. Time stamps, the player, transcripts with times.
7. The Link button.

## Testing

- Unit tests for the cleaner (new blocks, formatting, links, stamps), the stroke maths (shares of width, the underline and circle rules), the device store (with `fake-indexeddb`) and the transcript line parser.
- Component tests for the reading and writing screens, sections, the Add section menu, the player and the transcript panel.
- In a browser at 390×844, 1024×1366, 1440×900 and 890×626 (Duo open). Screenshots go to Daniel by artifact.
- Daniel tries each step on his iPad and iPhone before it is pushed.

## Left to the builder

- How a stroke is captured and drawn while the pen moves (canvas or SVG), within what test 1 finds.
- The exact rule that tells an underline and a circle from other ink.
- How block ids are kept unique when a paragraph is split or pasted.
- The component split, and what is reused from `NoteComposer`, `NotePhotos` and `NoteRecordings`.
- Empty states and button copy, in the app's voice.

## Later pieces: what Daniel has decided so far

**Piece 2, share this meeting** (2026-12-13: "share this meeting, so the ones receiving us, hosting us, or guests of guests who are there, can just go in and add notes to that meeting as well, or add their cupping notes"):

- A visit gets "Share this meeting": a QR code and a link, for that one meeting only. Staff can switch it off.
- Someone who scans it types their name and email, with no account, and sees nothing else of the trip.
- They write their own notes, with the same page. Each person has their own page; the meeting shows one per author.
- A note is seen by its author and Wolthers staff, plus whoever the author shares it with: the trip's travellers, or everyone in the meeting. Notes by people who joined by QR code are always visible to staff and the trip's travellers.
- Afterwards they get an email with the cupping results and the notes shared with the meeting.

**Piece 3, shared cupping** (2026-12-13: "add a sample, and people can cup together, and give their scores blindly too, and find or talk about the notes of the coffee, using the cupping wheel"):

- Built on the QC app's cupping, which shares this database and already has sessions with several cuppers, guest cuppers, the card with the flavour wheel, and blind scoring. No second cupping system.
- New for a trip: adding a sample on the spot, joining from the meeting's QR code, and a "Cup together" button on the visit.
- The results land in the note: the samples, the panel's score and the flavour notes people picked.
- Until then the note page has the plain Cupping notes section for one person's scores.
