# Notes: full screen, recording and transcripts — design

Status: Daniel asked for it on 2026-12-06 ("notes should be fullscreen everywhere - mobile and laptop/ipad/fold - with microphone recording, the templates, take picture") and said go ahead the same day: "transcripts go before this trip as well. multiple recordings can be done for the same meeting, thats not a problem". It adds to [meeting notes phase 1](2026-12-04-meeting-notes-design.md), which is built on `feat/trip-planner` and not live yet. Everything here ships with phase 1, live by Thu 10 Dec (hard limit Sat 12). Nothing deploys 13–18 Dec. Choices not made by Daniel are marked "Claude's call".

## Goals

- At a meeting, a note opens on a screen of its own, filling the whole screen on a phone, iPad, laptop and the iPhone Duo (open or closed).
- On that screen: the templates, the editor, Take a photo, Record, and Share with host.
- Record captures the meeting. A meeting can have several recordings.
- Each recording is typed up word for word before the trip, in the language spoken.
- No signal at a farm loses nothing. Recordings wait on the phone and upload when there is signal, as typed text already does.

## Non-goals

- No summary of a transcript into the note's template. That is a later step if Daniel wants it.
- No editing of a recording's transcript in phase 1. Claude's call: photo text is editable, but a meeting transcript is long and is read, not corrected, on the trip.
- No recording in the background. iPhone browsers stop the microphone when you leave the screen. The screen keeps itself awake while recording, and stops cleanly if you leave it.
- Hosts still read nothing until phase 2. Recordings follow the note's "Share with host", as photos do.
- Transcripts don't go into the note's text (`body_text`). Phase 2 decides how search and the report use them.

## Design

### The note screen (Claude's call on the layout)

Add a note, Continue your note and Edit open the same full-screen screen. Notes you are only reading stay as cards in the visit's Notes section, as now.

- A dialog over the page: `role="dialog"`, `aria-modal="true"`, labelled "Note on {company}". The page behind doesn't scroll. Escape works like Close. Focus goes into the screen when it opens and back to the button that opened it when it closes.
- **Top bar:** Close on the left. Next to it, the company (fantasy name, as the visit shows it) and the visit's day and time, e.g. "Tue 6 Jul · 14:00–16:30". Save on the right. Save is the same rule as today: off while nothing is written and nothing is on the server, and off while photos upload. Recordings never hold Save, because they upload on their own.
- **Body:** scrolls. One centred column, at most 768 px wide, so a laptop line doesn't run 1,400 px. It holds:
  - "Start from a template" while the note is empty;
  - the editor, at least the height of the screen less the bars, with its toolbar sticking to the top of the body;
  - the photos;
  - the recordings.
- **Bottom bar:** Photo, Record and Share with host. It sits on the safe area at the bottom of an iPhone. On a phone with the keyboard open it rides on top of the keyboard (the `visualViewport` inset `PhoneSheet` uses).
- **While recording,** the Record button becomes a red dot, the time recorded so far (m:ss, or h:mm:ss after an hour), and Stop.
- **Closing while recording** asks "Stop the recording and close?". Stop keeps everything recorded.
- The screen uses the surface's colours: the calendar's `cal-*` or the trip page's `it-*`. It sits above every sheet and panel.

### Recording (Claude's calls)

- Uses the browser's own recorder (`MediaRecorder`) and the first format the browser can make, in this order:
  - `audio/mp4` (iPhone, iPad, Mac Safari);
  - `audio/webm;codecs=opus`, then `audio/webm` (Chrome, Edge, Android);
  - `audio/ogg;codecs=opus` (Firefox).

  It asks for 64 kbit/s.
- **Takes and parts.** One press of Record, up to Stop, is a *take*. Each take is cut into parts of at most 5 minutes, each a whole audio file. A part is small enough to upload on a weak signal, to send to the transcriber in one request (under Google's 20 MB limit for a request, even at 256 kbit/s), and to transcribe within the time a request may run. A note keeps at most 60 parts, 5 hours. Past that, Record says "This note has 5 hours of recordings. Start a new note to record more."
- **Awake and away.** While recording, the screen asks to stay awake (Wake Lock). If the page is hidden (screen locked, another app opened), the take stops and keeps what it has, with the message "Recording stopped when you left this screen. Tap Record to go on." This matches Daniel's "multiple recordings can be done for the same meeting".
- **Microphone refused.** "Trips can't use the microphone. Allow it for this site in your browser's settings, then try again." A browser with no recorder: "This browser can't record. Try Safari or Chrome."
- **Kept on the phone until uploaded.** Each part is written to the browser's IndexedDB the moment it ends. It is removed only once Storage has it. Parts are kept per person, under the same owner id as drafts, and only upload while that person is signed in. Signing out clears drafts but not waiting recordings: they are a meeting nobody can record again (Claude's call).
- **Uploading.** A waiting part uploads straight to a private Storage bucket, through a one-time link the server gives, as photos do. Uploads are retried:
  - when a part ends;
  - when a note screen or a Notes section appears;
  - when the browser comes back online;
  - every 30 seconds while anything waits and the page is in view;
  - on "Try again".

  One upload runs at a time. An upload that hasn't finished in 3 minutes has failed and is tried again later.
- **What you see waiting:** on the note screen and in the visit's Notes section, "{n} recording(s) waiting to upload from this phone", with Try again.

### Note ids chosen on the phone

A recording made with no signal needs a note to belong to before the server has seen that note. So a new note gets its id on the phone when its screen first opens, a random UUID kept in its draft. "Continue your note" reuses it.

- Saving text with that id creates the note. If it already exists (its photos or recordings got there first), saving updates it.
- Uploading a recording for that id creates the note, with no text, if it doesn't exist yet.
- An id that belongs to another visit, or to a note this person can't edit, is refused, as today.
- **Cancel** on a new note:
  - with nothing on the server: drops the typed text, after "Discard this note?" if anything was typed;
  - with the note already on the server: "Discard this note, its photos and recordings?" deletes it, and drops this phone's waiting parts for it.
- **Deleting** a note deletes its recordings: the rows, the files in Storage, and this phone's waiting parts.
- **Empty notes.** A note may have no text if it has photos or recordings.

### Transcripts (Daniel: before the trip)

Claude's API takes no audio, so transcripts use Google's Gemini. Daniel's WAQC app already uses a Gemini key.

- **Model:** `gemini-4-hydrogen`, through Google's `@google/genai` SDK (3.7.0). The call is `interactions.create`, with the audio sent inline in base64, and the text read from `output_text`. Google's audio formats include `audio/m4a`, `audio/webm` and `audio/ogg`. A part stored as `audio/mp4` is sent as `audio/m4a`.
- **Key:** `GEMINI_API_KEY`, in the trips project on Vercel. Daniel adds it. Without it a transcript fails and the server logs why. The key's Google project needs billing on: on Google's free tier, what is sent may be used to improve their products.
- **When:** after each part uploads, the phone asks the server to type it up. The server loads the part from Storage, sends it to Gemini, and saves the text. Statuses are as for photos: `pending`, `done`, `failed` or `empty`. A part still `pending` after 10 minutes counts as `failed`, so Try again shows. Staff and the note's author can ask again. A part over 14 MB fails without being sent.
- **Instructions to Gemini** (exact copy):

  > Type up this recording of a meeting with a coffee supplier, word for word, in the language spoken (often Portuguese, English or Spanish). Do not translate, summarise or correct anything. Start a new line each time the speaker changes, beginning with "Speaker 1:", "Speaker 2:" and so on. Write [inaudible] for anything you cannot make out. Reply with the transcript only, with no preamble. If nobody speaks in the recording, reply with exactly: [[EMPTY]]

- **Showing it:** each take is one row: "Recording · 23 min · 14:02" (start time on the trip's clock). It has one player per part, labelled "Part 2 of 5" when a take has several parts. Under them, "Transcript" opens the parts' text joined in order. A part shows "Typing up…", "Couldn't type up this part" (with Try again), "No speech in this part", or "Still uploading from the phone it was recorded on".
- The author removes a take from the note screen ("Remove this recording?"). That deletes its parts' rows and files.

### Data (SQL for Daniel to paste; no backfill)

File `supabase/migrations/20261207_visit_note_recordings.sql`:

- Table `company_visit_note_recordings`:
  - `id` uuid primary key, the part's id, chosen on the phone;
  - `note_id` uuid not null, references `company_visit_notes(id)` on delete cascade;
  - `take_id` uuid not null;
  - `part` int not null, 1 or more;
  - `storage_path` text not null: `{note_id}/{id}.{m4a|webm|ogg}`;
  - `mime_type` text not null;
  - `duration_ms` int;
  - `recorded_at` timestamptz not null: when the part started, from the phone;
  - `size_bytes` int;
  - `transcript` text;
  - `transcript_status` text not null default `'pending'`, checked in (pending, done, failed, empty);
  - `transcribe_started_at` timestamptz: when the latest typing-up began. The 10-minute rule counts from it, or from `created_at` before the first. Added in the final review, because a row is reused when an upload is retried. The file also adds it with `add column if not exists`, so it applies to a table already created;
  - `created_at` timestamptz not null default `now()`.

  It has an index on (`note_id`, `recorded_at`). RLS is on, with no policies, and the table is revoked from anon and authenticated, as for the notes tables.
- Bucket `visit-note-audio`: private, 25 MB per file. Allowed types: `audio/mp4`, `audio/webm`, `audio/ogg`.
- Ends with `notify pgrst, 'reload schema';`. Safe to run twice.

### Files

All files stay under about 2,000 lines. The note screen, the recordings list, the recorder and the waiting queue each get a file of their own. None of them goes inline in `NoteComposer`, `VisitNotes` or the pages.

## Testing

- Unit tests for the server actions, the transcribe route (with Gemini stubbed), the queue (with `fake-indexeddb`) and the recorder (with `MediaRecorder` stubbed).
- Component tests for the note screen: open, Escape, focus, the confirm prompts, the bottom bar while recording, and waiting parts.
- In a browser at 390×844 (phone), 1440×900 (laptop), 1024×1366 (iPad) and 890×626 (Duo open). Screenshots go to Daniel by artifact.
- Daniel tries it on his iPhone before the push: record, lock the phone, unlock, and record again. Then airplane mode for one take, and turn signal back on.
