# Handoff: calendar and trip page, receipts, visit notes (2026-12-04)

This supersedes [`2026-12-03-calendar-redo-handoff.md`](2026-12-03-calendar-redo-handoff.md) as the up-to-date index. That file still holds useful anchors; its open questions are answered below. Daniel works on this next week, from Mon 7 Dec.

**Resume point:**
1. **Piece 1 (calendar and trip page):** take the reviewer's questions in "Builder check on piece 1" below to Daniel in **one** message. Put his answers into [`../specs/2026-12-04-calendar-and-trip-page-redo-design.md`](../specs/2026-12-04-calendar-and-trip-page-redo-design.md) and get his approval of that document. Then write the plan (`superpowers:writing-plans`) and build it (`superpowers:subagent-driven-development`). Give him the SQL in section 8 of the spec first.
2. **Pieces 2 and 3:** brainstorm them with Daniel (`superpowers:brainstorming`), one question at a time, starting with the open questions listed below. Each gets its own spec.

**Deadline:** everything in "Before RIC-DEC26" must be live and checked on trips.wolthers.com by **Thu 10 Dec**. RIC-DEC26 runs Sun 13 – Fri 18 Dec, and **nothing deploys 13–18 Dec**.

## The work

Daniel runs RIC-DEC26 on trips.wolthers.com. Today's session turned "redo the calendar" into three pieces:
1. **Calendar and trip page.** The calendar fits the window, so the hotel row is always visible. Companies show their fantasy names. The supplier search is fixed and gains "+ New company in sys". There's a way back to the main page. A staff hover card shows "Hosted by" and sales numbers. Hotel suggestions get a Hotels.com link. Light/Dark/Auto works on every screen. During a trip, the trip page greys past days, opens at today and keeps the day you're reading pinned under a slim bar.
2. **Receipts into sys Finance.** Staff photograph receipts on the trip. The costs land in sys Finance against the trip and its client, split between Wolthers, clients and co-brokers.
3. **A visit note taker.** Tap a visit to take or upload photos, record voice memos and whole meetings, and later build a trip report from them, as the Nespresso field portal in sys does.

## Before RIC-DEC26 vs after (agreed 2026-12-04)

- **Live by Thu 10 Dec:**
  - piece 1, all of it;
  - piece 2: receipt capture, with costs showing in sys Finance during the trip;
  - piece 3: visit capture (photos, voice memos, meeting recordings), saved on the phone first and uploaded when there's signal.
- **From Sat 19 Dec:** the trip report, transcripts of recordings, and matching receipts to card-statement lines.
- **Stretch goal:** Daniel: "we can try and finish the trip report before as well." Attempt it only once everything above is live.

## Repo state right now

- **trips** `~/Documents/GitHub/trips` (GitHub `Wolthers-Associates/trips`): branch `feat/trip-planner`, 1 commit ahead of `origin/feat/trip-planner` (`c8512c1`, the 2026-12-03 calendar-redo handoff, **not pushed**). `main` = `origin/main` = `c054816`, which is what's live.
- **Uncommitted, all docs, nothing in `src/`:**
  - `M docs/superpowers/handoffs/2026-12-03-sign-in-release1-handoff.md`: the P1–P5 results, written into it before this session started;
  - the new spec [`../specs/2026-12-04-calendar-and-trip-page-redo-design.md`](../specs/2026-12-04-calendar-and-trip-page-redo-design.md);
  - the mockup sources in [`design/calendar-redo/`](../../../design/calendar-redo/);
  - this handoff.

  Commit them with `docs(handoff): …` if Daniel hasn't.
- **Untracked on purpose:** `.impeccable/`. Never commit it.
- **Stashes:** none.
- **Production:** sign-in release 1 is live. On 2026-12-04 Daniel confirmed trips `/login` works and `ric-dec26` opens. P1, P2, P3 and P5 passed (results in the release-1 handoff). **P4, the client smoke test on the live site, is still his to run.**
- **Tests on `c054816`:** `npx vitest run` 51 files / 261 tests; `tsc` clean; build OK. No app code changed since.
- **sys data:** Daniel updated CARPEC's address in sys: Av. João Batista da Silva, 398, Bairro JK, Carmo do Paranaíba, MG. The city field used to hold the postcode "38844-014".

## What's done this session

- **No app code.**
- **Mockup**, approved by Daniel: https://claude.ai/artifact/H3RzvwB5hkfvgzC96Hetz7 (a canvas, private to him; sources in `design/calendar-redo/`). It has:
  - the calendar on a laptop (Light and Dark) and on an iPad;
  - the trip page for a link visitor (dark, today's look) and for someone signed in (light, new);
  - the trip page during the trip (slim bar, sticky day header, round Receipt button).
- **Piece 1 spec** written and reviewed by a fresh "builder" subagent. It still needs Daniel's answers and his approval of the document.
- **Carpec mystery solved:** the search did find it. `SupplierPanel.tsx` ~L108 hides a match that's already in the list, and Carpec was already in it under its legal name. The spec fixes this.

## Locked decisions (do NOT relitigate)

From earlier handoffs, still in force:
1. Daniel applies all SQL himself, pasted in chat. Never run SQL against the shared database.
2. sys owns companies, contacts, staff, fleet and Finance (shared Supabase). trips never copies them.
3. Commercial data (bags, contracts, rankings) is staff-only and never reaches what a client or link visitor loads.
4. Companies show `fantasy_name ?? name` everywhere.
5. Before pushing `main`: `npx vitest run`, `npx tsc --noEmit`, `npm run build`. Push `main` only.
6. Files stay under ~2,000 lines. Show mockups as claude.ai artifacts, never localhost (Daniel works over SSH).

New today:

7. **The split above** (before 10 Dec vs from 19 Dec).
8. **The mockup's look is approved.** "perfect, design approved, as long as the header doesnt have many lines … change activities to visits."
9. **Calendar fills the window** on laptops and iPads: "add a fixed footer, or make it fullscreen for laptops and ipad too - so the hotel on bottom is always visible."
10. **Search:** only companies registered in sys, with "+ New company in sys" at the bottom ("remove other companies, only ones registered in our system, if we want to add one, we + new company and register them there"). No "Other companies" section.
11. **Hover card:** "Hosted by" first (chosen per visit from that company's sys contacts), then the numbers. Staff only.
12. **Hotels.com:** a link on each hotel suggestion ("hotels.com link can stay"). Linking his personal account to trips isn't possible (see the 2026-12-03 handoff).
13. **Trip page header:**
    - anyone signed in sees their name and menu;
    - link visitors get the Light/Dark/Auto switch;
    - on scroll, only dates and title stay in a slim bar.
    - **This changes the release-1 rule** "a signed-in client sees the trip page exactly as a link visitor": the content stays identical, and only the header differs.
14. **Day headers on the trip page:**
    - sticky under the slim bar while you scroll that day;
    - one line;
    - they count **visits**, not activities;
    - they show the day's **estimated driving time** ("· 1 visit · 5h 30 drive").
15. **During a trip:** past days are grey, and the page opens scrolled to today.
16. **Receipt button:** round, receipt icon only, staff only, bottom-right of the trip page.
17. **Receipts (piece 2):**
    - Costs show in sys Finance during the trip (Daniel picked "B").
    - Costs can be billed back to a client, shared with clients, or shared with a co-broker who isn't on the trip. Daniel: "Adding driver expenses, gas, hotels, etc."
    - Proposed, not objected to: each trip has a default split, and a receipt can override it.
    - **A co-broker's share comes off what Wolthers owes them** ("A"), on the co-broker payable ledger, the way QC offsets already do.
    - A card receipt and the later card-statement line must count once, linked the way Nespresso receipts are matched to Clara charges.
18. **Note taker (piece 3):** for visits: "take/upload pictures, record voice memos, record meeting, and in the end we can create a nice trip report from it, similar to what we are doing/did with the nespresso agronomists."

## Open questions for Daniel (ask one at a time, most important first)

**Piece 1** (the spec's "Claude's calls" list is for him to check too):
- The builder check's questions: see the next section.
- Not raised yet: the suggestions list includes trading houses abroad (Mitsui & Co. Tokyo, Equatorial Traders London, Hamburg Coffee Company, Sucafina S.A.). Should suppliers based outside the trip's country be left out of the suggestions?

**Piece 2, receipts:**
1. **Asked, not answered:** "When someone pays with cash or their own card on a trip, how do they get paid back today?" This decides whether a receipt also creates a reimbursement for the person.
2. Which cards: the sys `finance_cards` registry, picked on the receipt, or the last four digits read from the photo?
3. Does finance approve each trip receipt before it counts (`finance_transactions.approval_status`), or does it count at once?
4. Who takes receipts: staff only, or drivers too (he listed "driver expenses")?
5. Trips abroad: other currencies. `finance_transactions` has `orig_amount`/`orig_currency`/`amount_brl`.
6. A trip with several clients: which client a shared cost goes to, and in what shares.

**Piece 3, note taker:**
1. Who captures: staff only, or guests too?
2. Meeting recordings: how long? Does the host need to agree to being recorded, and should the screen ask?
3. Transcription: which service, and is it needed before the report? sys's `FIELD_TRANSCRIBE_PROVIDER` is off today ("record now, decide later").
4. The trip report: who reads it (the client? internal only?), its format (a page, a PDF, an email), and whether it's written together live like the Nespresso reports editor.
5. Can photos and recordings from a visit be seen by the client on the trip page, or are they staff-only?

## Builder check on piece 1

A fresh subagent read the spec as a builder. It found the line references, hex values and contacts columns correct. Its four points, sorted:
- **Settled by Claude and written into the spec:**
  - how the hover card works on an iPad: an ⓘ button on supplier rows, and the card's content in the visit popover;
  - shipping in three slices (A: migration and calendar; B: trip page, whole, by Thu 10 Dec or after the trip; C: error page).
- **For Daniel.** They're listed at the end of the spec, under "Questions for Daniel from the builder check". They were put to him on 2026-12-04, and he chose to answer them in the next session ("I take the next questions on the handoff"). Ask them first, in one message:
  1. Which iPad, and upright or sideways? This sets the breakpoints.
  2. If time runs short, what may wait until after the trip?
  3. His approval of the spec, especially call 1 (the search shows any sys company) and call 2 (hosts' names shown to guests and in the email).

## Codebase anchors

**trips, piece 1** (the spec has more):
- [`src/components/calendar/CalendarPage.tsx`](../../../src/components/calendar/CalendarPage.tsx): `data-pinned` main, header, StageControl, DndCalendar/WeekGrid, the legend (L34–39).
- [`src/components/calendar/DndCalendar.tsx`](../../../src/components/calendar/DndCalendar.tsx): `PX_PER_MIN` (L17) from `GRID.pxPerHour`, `onDragEnd`, and the side panel at 256px (`lg:w-64`).
- [`src/lib/planner/layout.ts`](../../../src/lib/planner/layout.ts): `GRID = { fromHour: 6, toHour: 21, pxPerHour: 48 }`, `blockBox`, `minutesAt(offsetPx, opts)`.
- [`src/components/calendar/SupplierPanel.tsx`](../../../src/components/calendar/SupplierPanel.tsx): the search effect (L53–61, `role=host`), and the hiding of matches already listed (L108).
- [`src/components/calendar/VisitPopover.tsx`](../../../src/components/calendar/VisitPopover.tsx): fixed `bottom-4 right-4`, status and note, "Visit another site".
- [`src/components/calendar/PlacesPanel.tsx`](../../../src/components/calendar/PlacesPanel.tsx): `PlaceRow`, where the Hotels.com link goes.
- [`src/components/itinerary/ItineraryPage.tsx`](../../../src/components/itinerary/ItineraryPage.tsx): `data-pinned` dark page, sticky header (L138), `DayCard` with past/current/future colours (L80–126) and the "activities" count (L90, L102).
- [`src/lib/trips/load.ts`](../../../src/lib/trips/load.ts): `loadTripView`; plan items have no company join yet; clients use `companies(name)` (L58, L92).
- [`src/app/trips/[key]/actions.ts`](../../../src/app/trips/[key]/actions.ts): `addVisit` stores `title: c.name` (~L177).
- [`src/lib/planner/plan-trip.ts`](../../../src/lib/planner/plan-trip.ts): `label: c.name` (~L123).
- [`supabase/migrations/20261026_trip_planner.sql`](../../../supabase/migrations/20261026_trip_planner.sql): `trip_plan_items` (L48), `trip_supplier_suggestions` (L115), `trip_search_companies` (L134).
- [`src/app/api/people/route.ts`](../../../src/app/api/people/route.ts): staff-only list of a company's contacts. sys `contacts` has `name, email, phone, role, is_active`.
- [`src/components/shell/AppBar.tsx`](../../../src/components/shell/AppBar.tsx), `UserPanel.tsx`, `ThemeSwitch.tsx` (`applyTheme`); [`src/lib/prefs.ts`](../../../src/lib/prefs.ts) (the `trips_theme` cookie); [`src/app/globals.css`](../../../src/app/globals.css) (`--t-*` names; the `data-pinned` rule at L175–188).

**sys, pieces 2 and 3** (`~/Documents/GitHub/Wolthers-system/wolthers-app`):
- `supabase/migrations/0527_finance_cost_ledger.sql`: the `finance_transactions` table (amount, category, vendor, `source` manual|card_scan|carry_forward, `approval_status`, `possibly_personal`).
- `supabase/migrations/1006_card_statements_abroad.sql`: `finance_cards`, `finance_events` ("trips / events spending can be tagged to"), and on `finance_transactions`: `purpose` (travel|hosting|social), `event_id`, `card_id`, `orig_amount`/`orig_currency`, `amount_brl`.
- `supabase/migrations/0325_card_statement_charge_to.sql`: `charge_to` (wolthers|client), `rebill_status`. A client charge goes onto their next commission invoice through `generate_commission_run`.
- `supabase/migrations/0603_cobroker_payable_ledger.sql`: the running account of what each co-broker is owed, already "net of … QC offsets". That's where a co-broker's share of trip costs goes.
- `supabase/migrations/0926_np_receipts.sql`, `src/lib/np/receipt-read.ts` (one Claude vision call per receipt), `src/lib/np/clara-match.ts`: Nespresso receipts, with the photo read automatically and matched to card charges. These are the model for piece 2.
- `src/lib/np/visit-captures.ts`, the offline queue it imports, `src/lib/np/transcribe.ts` (provider switch, off), and `supabase/migrations/1009_np_reports.sql` (live collaborative reports with an evidence rail). These are the model for piece 3.
- Specs: `docs/superpowers/specs/2026-10-29-nespresso-plan-space-field-capture-addendum.md` (farm check-in, field capture, receipt capture) and `2026-10-29-nespresso-plan-space-reports-design.md`.

## Gotchas

- **Two repos.** trips code and docs live in `~/Documents/GitHub/trips`. sys is a separate repo at `~/Documents/GitHub/Wolthers-system/wolthers-app`, and pieces 2 and 3 will likely change sys too (Finance, and the statement import's matching). They share one Supabase project. Migrations for either go to Daniel as pasted SQL.
- **Push `main` only.** Pushing both `main` and `feat/trip-planner` queued two trips builds next to a sys build on 2026-12-03, and Vercel ran out of concurrent build slots.
- **The trip page is dark today, not light.** The 2026-12-03 handoff said to "keep today's Light look identical"; that applies to the calendar. For the trip page, today's look is its **Dark** look, and its Light look is new.
- Headless Chrome follows macOS dark mode, so pass `--blink-settings=preferredColorScheme=1` for Light. It won't go below 500px wide, so put a 390px iframe on a 500px canvas for phone screenshots.
- Long `&&` chains with pipes are sometimes refused by the permission classifier. Run separate simple commands (e.g. one `git -C … status`, one `git -C … log`).
- **The mockup is a Design canvas.** Edit it with `publish_files` (patch mode, `base_version` from `get_artifact`), files under `project/`. `design/calendar-redo/` is a copy; the canvas is the live one.
- PostgREST returns at most 1,000 rows per request; page longer reads.

## Next

1. Piece 1: builder-check questions → Daniel → spec approved → SQL to Daniel → plan → build → push `main` → Daniel checks on the live site, ideally by Tue 8 Dec.
2. Piece 2 brainstorm (receipts). Start from open question 1.
3. Piece 3 brainstorm (note taker). The capture part must ship by 10 Dec; the report is a stretch goal.
4. Remind Daniel once about P4 (client smoke test) from release 1.
5. Still open from earlier, raise when relevant:
   - the routing rule: Santos → Guaxupé picked a route 27 minutes slower for 3 points more highway;
   - RIC-DEC26's title says "Dec 2027" for a December 2026 trip ("Goodme Brazil Dec 2027" on the live calendar).

## Things Daniel said that should shape the work

- "change the screen; don't redesign it" (he likes the calendar and its drag and drop).
- He answers quickly and often mid-turn, sometimes skipping a question. Re-ask an unanswered question once, briefly, at the end of a later message.
- He prefers making decisions on a mockup, and reacts to screenshots of the live site.
- "I will work on this next week."
