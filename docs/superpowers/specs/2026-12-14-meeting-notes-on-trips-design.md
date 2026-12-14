# Meeting notes on a trip, outside company visits — design

Status: decided by Daniel on 2026-12-14, in chat, during RIC-DEC26:

- "Set up also for me to be able to take random meeting notes, like now, in the car with the clients, or in a dinner or coffee shop. Meetings between meetings, discuss strategies."
- Who reads them: **chosen per note**. Each note says "Wolthers only" (the default) or "Everyone on the trip".
- Where they start: **on the trip page**. A meeting note belongs to the trip and a day, and shows in that day's card.
- Company: **optional**. A meeting note can name a client or supplier, or none (a strategy talk between ourselves).

Everything else is Claude's call. This builds on the [note page](2026-12-13-notes-page-design.md) and the [live transcript](2026-12-14-live-transcript-design.md): a meeting note is written on the same screen, with the same recording, live transcript, photos, sections and types. Visit notes don't change.

## What it does

- Each day card on the trip page gets a **Meetings** part under the day's plan. For staff it has a **Meeting note** button, on today and the days before, and on any day that already has one. A meeting has happened, or is happening, so future days don't offer it.
- During the trip, staff always get today's card, even on a day with nothing planned, so there is somewhere to write. A client sees a Meetings part only on a day with a note they may read.
- If the meeting notes can't be read, the day cards have no Meetings part; the visit notes still show.
- The writer for a meeting note has, above the text:
  - **What was it?**: an optional title, such as "Dinner with the buyers" or "Car to Varginha".
  - **With**: an optional company, found by name as on the planner.
- Where a visit note has "Share with host", a meeting note has **Who can read**: Wolthers only, or Everyone on the trip.
- The list shows each meeting note's title (or "Meeting"), its company, who wrote it and when, and "Wolthers only" when it is.
- Everything else is as for a visit note: the note is kept on the phone at once and sent when there is signal, recordings go up when they can, and the live transcript runs while recording.

## Who can do what

- **Write:** staff only. Daniel asked for this for himself; clients keep writing on visits (Claude's call).
- **Read:**
  - Staff read every meeting note.
  - A signed-in client on the trip reads the meeting notes set to "Everyone on the trip", and no others.
  - Link-only visitors read none, and don't see that any exist.
  - The visit notes' host rule doesn't apply: a company named on a meeting note is who the meeting was with, not a host to hide it from.
- **Edit and delete:** as for visit notes. The author edits; staff can delete any note.
- After the trip is deleted, a meeting note keeps its day, title and company, and only staff can reach it, as for visit notes.

## Non-goals

- Not in the itinerary. A meeting note is not a plan item: the itinerary is public to anyone with the link, and a "Wolthers only" note's title must not show there.
- No meeting notes outside a trip (a "My notes" page). Daniel chose the trip page.
- No meeting notes on the staff calendar view. They live on the trip page, where the days are.
- No moving a meeting note to another day.

## Data

`company_visit_notes` takes meeting notes too (SQL: `supabase/migrations/20261214_meeting_notes.sql`, which Daniel pastes before the code ships):

- `kind` text, `visit` (default) or `meeting`.
- `audience` text, `trip` (default) or `staff`. A visit note is `trip`. A meeting note is `staff` unless set to "Everyone on the trip".
- `company_id` may be null, for meeting notes only (a check keeps every visit note's company).
- A meeting note has no `plan_item_id`. Its `trip_id` and `visit_day` say where it shows; `visit_title` holds its title (empty for none).
- An index on (`trip_id`, `visit_day`) for meeting notes.

## How it is built

- A note is written "at" an anchor, a string the phone keeps its copies, recordings and drafts under: a visit's plan item id, or `meeting:<trip id>:<day>` for a day's meeting notes. The server works out each anchor (`lib/notes/place.ts`): who may write there, and whether a note belongs to it. Everything on the phone (the note kept on the device, recordings waiting for signal, the live transcript) works unchanged.
- The note's share flag carries "Who can read" for a meeting note: on means Everyone on the trip. The server stores it as `audience`, and never as "Share with host".
- The title and company are kept on the device with the note and sent with it, so they survive no signal too.

## Shipping

The SQL goes in first. The new code reads `kind` and `audience` for every note, visit notes too, so without the columns the trip page shows no notes at all (the itinerary itself still loads).
