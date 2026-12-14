# Live transcript while recording — design

Status: decided by Daniel on 2026-12-14, in chat, after trying the note page on the trip:

- "recording could be transcribing instantly and translating? Saving and auto organizing into sections as we go"
- Translation: "Translate always into English yes", with the language worked out by itself.
- What the AI picks out: "Ai into side panel". Nothing goes into the note until he taps it.
- A section of suggestions can be hidden: "if in sections, I can click to hide it".
- It goes live as soon as it is ready ("Yes"), for the meetings that week.

Everything else is Claude's call. This builds on the [note page](2026-12-13-notes-page-design.md) and changes none of its rules: the note, its recordings and their transcripts after upload work as they do.

## What it does

While Record runs on the writing screen:

1. Every 15 seconds, the last 15 seconds of audio go to Gemini.
2. What was said comes back line by line, each line in the language spoken, with an English line under it when it wasn't English.
3. Anything worth keeping in the note (a figure, a price, a date, a promise, a problem) comes back as a short point, sorted under one of the note's sections.
4. All of it shows in a **Live** panel beside the page. The points wait there. **Add** puts one in the note at the end of its section; **×** drops it.

The live transcript is a help during the meeting, not the record. The 5-minute parts are still uploaded and typed up with speakers afterwards, as today; that is the transcript that stays with the note on the server.

## Non-goals

- No word-by-word streaming. Fifteen seconds behind is enough to follow a meeting, and needs no new provider.
- Nothing written into the note by itself.
- No live transcript on a device without signal. The take is recorded and kept as always; the full transcript comes once it uploads.
- No storing of the live lines on the server, and no SQL.
- No live transcript for a recording that is already finished.

## Anti-goals

- The live transcript must never stop, slow or endanger the recording. If its slices can't be made or sent, the take carries on as if it didn't exist.
- A point added to the note is ordinary text: it saves, undoes and syncs like typing.

## Design

### Slices

- The recorder gets an optional second loop on the same microphone stream: a short `MediaRecorder` that is stopped and started again every 15 seconds, so each slice is a file that plays on its own (as the parts are). Slices shorter than 2 seconds (the end of a take) are dropped.
- A slice that can't start or fails ends the slices for that take only. The parts carry on.
- Slices are not kept on the device. They are sent and forgotten.

### Sending

- One slice is sent at a time, in order, to `POST /api/visit-notes/live` as a form: the audio, the visit's id, the note's section titles, the last three lines heard (so a sentence cut at the slice's edge can be followed) and the last ten points suggested (so they aren't suggested again).
- A slice that fails waits and goes with the next one. At most 8 wait (2 minutes); older ones are dropped, and the panel says "Live transcript paused: no signal. The full transcript comes when the recording uploads."
- The route needs a signed-in person who may write notes on the visit's trip (as `GET /api/visit-notes`), and a slice under 2 MB. It calls Gemini (`gemini-flash-latest`, minimal thinking, `store: false`, 25 seconds at most, no retry) for JSON in a fixed shape, checks every field and caps its size. It stores nothing.

### What Gemini is asked

- Write out what is said, line by line, in the language spoken. Detect the language of each line.
- For every line not in English, add an English translation. For English lines, none.
- Pick out what a coffee buyer would want in their notes, as short points, each under one of the given section titles, or under a new short title when none fits. Don't repeat the points listed as already suggested. None when nothing is worth keeping.
- No speakers: a 15-second slice is too short to tell them apart reliably. The full transcript has them.

### The Live panel

- **900 px and wider:** a 320 px column at the right of the screen, beside the page, with its own scroll. It shows while recording, and afterwards while it has anything to show, until it is hidden; a **Live** button in the bottom bar brings it back.
- **Narrower:** a sheet from the bottom, over the page, opened from the **Live** button next to Record, and closed with its own Close.
- Two tabs: **Transcript** (open first) and **Suggestions**, with the number waiting.
  - Transcript: the lines in order, the time each slice started, the original line, and the English under it in a quieter colour. It follows the newest line unless you have scrolled up.
  - Suggestions: grouped by section, in the note's section order, then new section titles. Each point has **Add** and **×**. **Add all** per section.
  - Tapping a section's heading folds it (its count stays beside the title) and tapping again unfolds it, as sections fold in the note. What is folded is remembered on the device for that note.
- Under the tabs, one line says where it stands: "Listening…", "Typing up…", the no-signal line, or nothing.

### Adding a point

- A point is added as a bullet at the end of its section. If the section ends in a bullet list, it joins that list.
- If the note has no section of that title, the section is made at the end of the note, with the point under it.
- It goes through the editor, like a new section, so Undo takes it back and the cursor stays where it was.
- An added point leaves the panel; a dropped one too.

### Kept on the device

- The lines and the points still waiting are kept in IndexedDB on the device, per person and note (`trips-live`), as notes are. Closing and reopening the note brings the panel back as it was. Deleting the note on this device removes them.
- Without IndexedDB (private mode) the panel still works, in memory, for as long as the screen is open.

## Constraints

As the note page's: colours from `TONES` only, `TAP` for touch targets, no new packages, server work in a route with every Supabase call checking `{ error }`, no real Google calls in tests, files under about 2,000 lines, both surfaces (calendar and trip page) keep working.

## Testing

- Unit: the reply parser (bad JSON, missing fields, caps, English lines with no translation), the route's checks (signed out, not on the trip, too large, no Gemini key), adding a point to a section (existing list, no list, no section), the device store (with `fake-indexeddb`), the send queue (in order, one at a time, waiting and dropping without signal).
- Component: the panel's tabs, Add, Add all, ×, the status line.
- In a browser at 390×844, 1024×1366 and 1440×900 on `/dev/notes`, with the route answered by a stand-in.
