# Meeting notes and photos per company visit — design

Status: approved by Daniel 2026-12-05, with rich text ("A on notes"), templates and crop estimates added ("and all good"). Builder check done before those additions. This covers Phase 1. Phase 2 gets its own design after the trip.

## Why

Daniel wants every company visit's meeting notes saved: "from now on, all meeting notes get saved, per company too — and all can read it (the company who hosted us, and the ones who were there for these meetings)".

People write on whiteboards and paper, and draw charts. They should be able to photograph those pages. AI reads each photo and types up what's on it. At the end of the trip, everything becomes one combined trip report, in Wolthers' logo and look, that each client can present to their own company.

The notes are the record of what was discussed with a supplier. They must outlast the trip, since a trip can now be deleted.

## Phases (Daniel, 2026-12-05: "split is fine")

- **Phase 1, live by Thu 10 Dec (hard limit Sat 12 Dec), so it can be used on RIC-DEC26 (13–18 Dec):** capture.
  - Staff and signed-in client travellers write notes on a visit and add photos.
  - AI types up each photo.
  - Each note has a "Share with host" checkbox.
  - Nothing deploys 13–18 Dec.
- **Phase 2, after 18 Dec, separate design:**
  - Hosts sign in and read the notes shared with them.
  - A company notes page for staff.
  - AI redraws hand-drawn charts as clean charts in Wolthers' style.
  - The combined, branded trip report.
  - Claude's call: host reading and the company page move here, because capture is what has to work on the trip. The share checkbox is stored from day one, so no data is lost.

## Goals (Phase 1)

- Staff and signed-in client travellers can write notes on any company visit and attach photos.
- AI reads each photo and fills in a typed version of its text: handwriting, whiteboard writing, labels and numbers on a drawn chart. The author can correct it.
- Each note belongs to the **host company** (the company visited). Deleting the trip keeps the note and its photos.
- Each note has a **"Share with host"** checkbox, unticked by default. Its author ticks it, whether staff or client (Daniel: "the clients can share the notes too"). Its photos follow the note.
- Notes are **rich text** (bold, headings, lists, tick-box action items), and a note can start from a **template** (Daniel: "notes can be rich text editors too, add some useful templates for note taking").
- A crop estimate a host shares on a visit can go straight into **sys's crop estimates** as that company's estimate (Daniel: "the crop estimates they share, go to our company estimates on our crop estimates on sys.wolthers.com").

## Non-goals and anti-goals

- No notes on drives, meals, hotels, pick-ups, stops or drop-offs: visits only.
- **No offline mode.** With no signal the upload fails with a clear message, and the typed text stays in the box. (Claude's call; offline sync is a project of its own.)
- No automatic emails when a note is written or shared.
- No change to sys.
- **Anti-goal:** a note or photo must never reach a host unless its note is shared. A visitor with only the trip link, who isn't signed in, sees no notes and no photos.
- **Anti-goal:** deleting a trip, a visit or a person must never delete a note or a photo. A photo goes only when its note or the photo itself is deleted on purpose.
- **Anti-goal:** photos are never public files. Every view goes through a permission check.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| New `company_visit_notes` and `company_visit_note_photos` tables owned by trips, photos in a private Supabase Storage bucket, Claude reads the photos | One SQL file and one bucket; trips owns it end to end | **Chosen** |
| Reuse the old app's `meeting_notes` / `note_attachments` | Already exists, but cascades from trips, so the notes would vanish with a trip | Rejected |
| Keep notes in sys on the company record | Notes sit with company history, but two apps change; too slow for 12 Dec | Rejected for now; sys can read the same tables later |
| AI paints a clean chart image | Looks finished, but can invent numbers and can't be corrected | Rejected for Phase 2. Claude extracts the chart's data and the app draws it |
| **A.** Rich-text editor (TipTap) | Formatted as you type, also on phones; notes kept as structured content that the Phase 2 report can lay out. A few new packages, about a day more | **Chosen by Daniel** ("A on notes") |
| B. Plain text with formatting buttons (Markdown) | Cheaper, but shows `**` and `-` while typing on a phone | Rejected |
| C. Templates now, rich text in Phase 2 | No delay, but RIC-DEC26 notes stay plain | Rejected |

## Design

### Data (SQL for Daniel to paste; no backfill)

**`public.company_visit_notes`:**
- `id` uuid pk.
- `company_id` uuid not null, references `companies(id)` **on delete restrict**.
- `trip_id` uuid, references `trips(id)` on delete **set null**.
- `plan_item_id` uuid, references `trip_plan_items(id)` on delete **set null**.
- `visit_day` date not null, and `visit_title` text not null: copied from the visit when the note is written.
- `content` jsonb not null: the note as the editor's document (TipTap JSON). No HTML is stored.
- `body_text` text not null: the same note as plain text, 0 to 20,000 characters, written by the server from `content`. It is what the AI, search and later emails read. A note may be photos only, but it needs text or at least one photo.
- `template` text null: which template the note started from (for example `swot`), kept for the Phase 2 report.
- `crop_estimate_id` uuid null, references `bi_crop_estimates(id)` on delete set null: the sys estimate this note added, if any.
- `share_with_host` boolean not null default false.
- The author: either `author_profile_id` uuid (staff, `user_profiles`) or `author_email` text (client), with a check that exactly one is set. Also `author_name` text not null, copied when the note is written.
- `created_at` and `updated_at` timestamptz.
- Indexes on `(company_id, visit_day desc)` and `(plan_item_id)`.

**`public.company_visit_note_photos`:**
- `id` uuid pk.
- `note_id` uuid not null, references `company_visit_notes(id)` **on delete cascade**.
- `storage_path` text not null.
- `width` and `height` int.
- `sort` int.
- `transcript` text, which the author can edit.
- `transcript_status` text: one of `pending`, `done`, `failed` or `empty` (nothing readable).
- `chart_data` jsonb null: reserved for Phase 2, unused now.
- `created_at`.

**Storage:** a private bucket `visit-note-photos`. The SQL inserts it into `storage.buckets` with `public = false`. Paths are `{note_id}/{photo_id}.jpg`.

RLS is enabled on both tables with no policies. The app reads and writes through the service role only, like every other trips table.

The migration file is `supabase/migrations/20261206_company_visit_notes.sql`. The server action sets `updated_at`; there's no trigger.

### What sys already has (used in Phase 2)

- `company_groups`, `companies.group_id`, `contacts.group_id` and the view `company_effective_contacts` (sys migration `0569_company_groups.sql`).
- Phase 2 decides how host people are matched. Daniel doesn't group companies like Cooxupé, so it will likely follow the "same name" rule from the Cooxupé host-list work.

### Who writes, who reads (Phase 1)

- **Write:**
  - Staff can write on any visit.
  - A signed-in client can write on the visits of trips they can see (the `clientAccess` rule).
  - Authors edit and delete their own notes and photos. Staff can delete any note but not edit someone else's (Claude's call: the words stay the author's).
  - A client author is matched by normalised `author_email`; a staff author by `author_profile_id`.
  - A client who can no longer see the trip can no longer edit or delete their notes on it (Claude's call).
  - Notes can be written at any time, before, during or after the visit, so prep notes work too (Claude's call).
- **Read:**
  - Staff read every note and photo.
  - Signed-in client travellers read every note and photo on the visits of trips they can see. That includes notes by staff and by other client companies on the same trip (Daniel: "all can read it … the ones who were there for these meetings"). Trip groups have no person membership, so "who was there" is everyone who can see the trip.
  - **A traveller from the visited company** counts as the host, not an attendee. They see only notes shared with the host, plus their own. "From the visited company" means their company is the note's `company_id` (Claude's call; wider same-name matching comes with host reading in Phase 2).
  - Link-only visitors read nothing.
  - **After the trip is deleted,** the note keeps its company but loses its trip, so in Phase 1 no client can reach it. Staff can, and Phase 2's company notes page shows it (Claude's call).
- **Hosts** don't read anything until Phase 2. Their notes are marked and waiting.

### Which visits have notes

- Only visits with a `company_id`. A free-text visit shows no Notes section.
- **Plan route** (`plan-trip.ts` with `replace`) deletes and recreates the visit rows. Before it deletes the old rows, it moves each note's `plan_item_id` to the new visit of the same company in the same group, if there is one (the earliest, if the company is visited twice; Claude's call). Otherwise `plan_item_id` becomes null, and the note keeps its `trip_id`, `company_id`, `visit_day` and `visit_title`.

### The editor
- A TipTap editor with a small toolbar: bold, italic, heading, bullet list, numbered list and tick-box list. Pasted text keeps lists and bold, and drops everything else.
- The same editor shows a note read-only, so nothing is rendered from raw HTML.
- Staff and clients use the same editor. It must work one-handed at 375 px, with the iPhone keyboard open.
- Photo transcripts stay plain text under each photo; they're not part of the rich text.

### Templates
An empty note offers "Start from a template". Picking one fills the note with its headings; the author writes under them and can delete any heading. Templates are fixed in the app for now (Claude's call); staff-editable templates can come in Phase 2.

| Template | Headings |
|---|---|
| Supplier visit | Attendees · The company · Crop and volumes · Quality · Prices and offers · Logistics and certifications · Next steps (tick boxes) |
| Meeting minutes | Attendees · Agenda · Discussion · Decisions · Action items (tick boxes: who, what, by when) |
| SWOT | Strengths · Weaknesses · Opportunities · Threats (stacked, not a 2×2 grid, so it reads on a phone) |
| Crop and harvest report | Region · Crop estimate · Harvest progress · Weather · Quality · Market and prices |
| Cupping notes | One section per lot: Lot / sample · Screen size · Moisture · Defects · Fragrance · Aroma · Body · Acidity · Sweetness · Balance · Finish · Cup quality (e.g. strictly soft, soft, rio) · Score · Notes |
| Sustainability and EUDR check | Certifications · Traceability · Deforestation-free evidence · Labour · Gaps |
| Action plan (5W2H) | What · Why · Where · When · Who · How · How much |

- Cupping uses the attribute names and order of the qc.wolthers.com cupping card (Fragrance, Aroma, Body, Acidity, Sweetness, Balance, Finish) and the fields its certificates use (screen size, moisture, defects, cup quality). It has no link to the QC app (Claude's call; Daniel: "maybe not really needed").

### Crop estimate to sys
- **Where:** a "Crop estimate" box on a visit note: crop year (current and next, as sys lists them, e.g. 26/27 and 27/28), Arabica and Conilon in million 60-kg bags, and the total, worked out. The Crop and harvest report template opens the box; on other notes it's behind "Add crop estimate".
- **Who:** staff only. Clients can write figures in their note's text, but only staff can send them to sys (Claude's call: sys's estimates are internal data).
- **Sending:** "Add to crop estimates" inserts one row into `bi_crop_estimates`, as sys's own "Add estimate" does:
  - `crop` as `NN/NN`;
  - `source_id` = the visited company's estimate source;
  - `arabica` and `conilon`, at least one;
  - `given_on` = the visit day;
  - `origin` = `call` (sys allows only excel, call or online; a visit is part of the round of calls, so no change to sys);
  - `note` = "Given on the visit of {day}, trip {key}";
  - `entered_by` = the staff member's user id;
  - `in_stats` true.

  The note keeps the row's id and shows "Added to crop estimates · {date}".
- **Which source:** the `bi_estimate_sources` row whose `company_id` is the visited company. Failing that, one linked to a company with the same name under the host-list rule (so Cooxupé Santos finds Cooxupé's source). If there's none, the box says the company isn't an estimate source in sys yet, and the figures stay in the note. Trips never creates sources (Claude's call: sys manages its list of 17 shippers).
- **Corrections:** sys keeps every estimate as a revision and withdraws mistakes. Once sent, an estimate is corrected in sys, not from the note. The note shows the figures that were sent.
- **Timing:** this is the last piece of Phase 1. If it isn't built and reviewed by Thu 10 Dec, it ships after 18 Dec, and estimates from RIC-DEC26 go into sys by hand as today (Claude's call).

### Photos

- **Adding photos:** "Add photos" accepts several images. On a phone it offers the camera too (`accept="image/*"`). iPhone photos must work.
- **In the browser:** each image is resized to at most 2,000 px on its longest side and saved as JPEG, roughly under 1 MB. It is then uploaded **straight to Supabase Storage** with a signed upload URL that the server issues after checking permission. This keeps large files away from the server's request limit.
- **Limits:** up to 10 photos per note. A file that isn't an image, or that the browser can't decode, is refused with a message.
- **Viewing:** photos are shown through short-lived signed URLs, which the server creates only for someone allowed to read the note. A thumbnail opens a larger view.
- **Deleting:** deleting a photo or its note also deletes the stored file.

### AI reading (Claude)

- After a photo uploads, the server sends it to Claude, the same AI provider sys already uses, and asks for a faithful typed version of the photo:
  - every word of handwriting or whiteboard writing, in its own language and line breaks;
  - for a drawn chart, its title, axis labels and every number or label shown;
  - nothing invented. Anything unreadable is marked "[unreadable]". A photo with no text gets status `empty`.
- The result is saved as the photo's `transcript`, under the photo. The author can edit it; it's not a separate note. While it's reading, the photo shows "Reading…". If reading fails, it shows "Couldn't read this photo" with a "Try again" button. The photo is always kept.
- The photo goes to Anthropic for reading. It is business data, the same kind sys already sends.
- **One photo per request:** after a photo uploads, the browser asks the server to read it, and "Try again" sends the same request. Each request stays well inside Vercel's time limit, even when ten photos go up at once (Claude's call).
- It needs `ANTHROPIC_API_KEY` on the trips Vercel project (Daniel adds it). Until the key is in, photos save and show "Couldn't read this photo", and "Try again" works once it is. The plan picks the model and whether to use Anthropic's SDK.

### Where it shows (Phase 1)

- **Staff calendar:** the visit popover (`VisitPopover`) gets a Notes section. It lists the notes, newest first, each with:
  - its author and time;
  - a "Shared with host" tag;
  - photo thumbnails, with transcripts.

  Below them is a box to add a note: text, "Add photos", and the "Share with host" checkbox, unticked.
- **Trip page** (signed-in clients and staff): the same Notes section under each visit. Link-only visitors don't see the section.
- Phones come first: the trip page Notes section must work one-handed at 375 px.

## Constraints

- Colours only from the `cal-*`/`it-*` tokens (`globals.test.ts` pins the count). Tap targets `[@media(hover:none)]:min-h-11`.
- New packages: TipTap (its React package, ProseMirror bundle, starter kit, task list and placeholder extensions), on a version that supports React 19. Nothing else new.
- Server actions go in a "use server" file, with messages in `MESSAGES`. Every Supabase and Storage call checks `{ error }`, and a failure is never reported as success.
- Companies show as `fantasy_name ?? name` everywhere.
- SQL and the bucket go to Daniel to paste. Never run SQL against the shared DB.
- Files stay under about 2,000 lines. The new `VisitNotes` component and its photo pieces live in their own files, not inline in `VisitPopover` or the trip page.
- No real Anthropic, Google or Storage calls in tests, and no writes to `bi_crop_estimates` outside the staff action.

## Left to the builder

- The component split, and whether the popover and the trip page share one `VisitNotes`.
- Empty states and button copy, in the app's voice.
- Whether editing is inline or reopens the same box.
- How the resize is done (canvas or `createImageBitmap`), within the limits above.
