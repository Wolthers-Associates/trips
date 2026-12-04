# Handoff: calendar start, finish and stops, right-click menu, drawer (2026-12-04)

**Resume point:** WRITE THE PLAN for the approved spec [`../specs/2026-12-04-calendar-start-finish-stops-design.md`](../specs/2026-12-04-calendar-start-finish-stops-design.md) with `superpowers:writing-plans`. Save it to `docs/superpowers/plans/2026-12-04-calendar-start-finish-stops.md`. Daniel already chose subagent-driven execution, so ask him only to review the plan. Then BUILD it with `superpowers:subagent-driven-development` in a **new** SDD workspace for this plan. No app code has been written for it yet.

**Deadline:** live on trips.wolthers.com, and checked by Daniel, by **Sat 12 Dec 2026**. RIC-DEC26 runs Sun 13 – Fri 18 Dec and **nothing deploys 13–18 Dec**. Aim for Thu 10 / Fri 11 so there is a day to fix what Daniel finds.

## The work

Daniel plans real trips in the staff calendar (`/trips/<key>/calendar`). The route only joins up between sys suppliers. It can't start where the guests are (their hotel, the airport) or end where they leave. This build adds the following (full detail in the spec):
- **Start, finish and stop blocks** on the calendar: "Pick up · Hotel X", "Drop off · GRU", any hotel, town or address.
- **A right-click menu:** a long press on the iPad, and Shift+F10 on the keyboard.
- **"Next destination"**, placed at the time you'd arrive.
- **New route rules** so the route joins up from start to finish. Today the trip's start is used only on its first date, which is why RIC-DEC26's Mon 14 has no morning drive.
- **"N min short" warnings**, for staff only.
- **Any hotel for any night**, found by search.
- **The right-hand column becomes a full-height, foldable drawer.**

## Two sessions share this checkout

This session builds. The session that wrote this handoff stays open to **brainstorm groups** with Daniel: trips that split into groups, merge at shared visits and rejoin, with a view per group. That session only writes `docs/superpowers/specs/*groups*` and commits with a path filter.

So in this session:
- stage only the paths you mean (`git add <paths>`, never `-A` or `.`);
- never `git stash`;
- never commit `.impeccable/`.

If `git commit` hits `index.lock`, wait a few seconds and retry.

## Repo state right now

- **trips** `~/Documents/GitHub/trips` (GitHub `Wolthers-Associates/trips`), branch `feat/trip-planner` at `4de9f15`.
- **`main` = `origin/main` = `26146e9`, which is what's live.** `feat/trip-planner` is 3 commits ahead of it. None of the 3 is pushed, and none touches `src/`:

  | SHA | What |
  |---|---|
  | `cb5a6dd` | `fix(suggestions): no foreign traders on a trip in Brazil (SQL only)`: `supabase/migrations/20261204_suggestions_no_foreign.sql` |
  | `24c7d71` | `docs(spec)`: the start/finish/stops spec |
  | `4de9f15` | `docs(spec)`: approved; group membership read in one place |

- **Only `main` gets pushed.** `origin/feat/trip-planner` is stale; ignore it.
- **Working tree:** clean, apart from `.impeccable/` (untracked on purpose).
- **Dev server:** `npx next dev -p 3100` may still be running from the other session. Reuse it (`curl -s -o /dev/null -w '%{http_code}' localhost:3100/dev/trip`). If it isn't up, start your own.
- **Tests at `26146e9`:** `npx vitest run` gives 69 files and 369 tests passing; `npx tsc --noEmit` is clean; `npx next build` is OK.

## What's live (for context)

- **Slice A (calendar)** and **Slice B (trip page)** of [`../plans/2026-12-04-calendar-and-trip-page-redo.md`](../plans/2026-12-04-calendar-and-trip-page-redo.md) are live.
  - Slice B shipped as `9adb1a0..26146e9`: one-line sticky day headers, the centred phone logo (26px), the slim bar on scroll, opening at today, Light/Dark/Auto, days joined into one list, no box around the trip details on phones, and the town and state on calendar search rows.
  - Screenshots: https://claude.ai/artifact/JEM841YpAGzzsxwEp1ozK7
- **Still pending from that plan:**
  - Slice C: Tasks 16–18, the New trip page, the error page, retiring `data-pinned`, and shipping it.
  - The plan's final whole-branch review.
  - The ledger is at `.superpowers/sdd/2026-12-04-calendar-and-trip-page-redo/progress.md` (git-ignored). Read it; don't write to it.
  - **Do not start Slice C here.** This build comes first (Daniel's order).

## Locked decisions (do NOT relitigate)

1. **Approach 1:** start, finish and stop are new `trip_plan_items.kind` values ("1, yes"). They are not trip settings, and not plain stops with the first one acting as the start.
2. **Timing:** the next destination is placed at the time you'd arrive (previous end + drive, rounded up to 5 min). Blocks that already have a time keep it. When a drive doesn't fit, the calendar **warns** ("N min short") and never moves a visit. (Daniel: "that's it, yes".)
3. **Drawer:** the right column is a full-height, foldable drawer (Daniel's idea). It pushes the week narrower, never covers it, and shows one view at a time. The Plan route button is pinned at the bottom.
4. **Groups:** route code reads a group's blocks only through one function (`blocksOfGroup(items, groupId)` or similar, in `src/lib/planner/`). This was **Daniel's approval condition**, so that groups merging and splitting later touch one place. Spec 7.6 rule 5.
5. **Daniel approved the 9 "calls I made" in spec section 9** with the document:
   - default lengths 15 / 30 min;
   - rounding up to 5 min;
   - mirroring only when nothing comes before or after;
   - drives open in Google Maps and can't be edited;
   - a morning drive before 05:00 is an "early start";
   - deleting a visit deletes its supplier answer, after a confirm;
   - the drawer pushes the week;
   - Plan route keeps stops but doesn't plan around them;
   - and the mirroring rule.
6. **Order:** this build, then Slice C, then the Cooxupé locations panel, a separate brainstorm. (Cooxupé and EISA branches are separate company rows in sys with no `group_id`, so they can't be grouped yet.)
7. **Shipping:** push `main` only, ask Daniel before every push, and run `npx vitest run`, `npx tsc --noEmit` and `npx next build` first. Merge with `git checkout main && git merge --ff-only feat/trip-planner && git push origin main && git checkout feat/trip-planner`.

## Files the plan will likely touch

The plan decides; this list saves exploring.
- **New SQL** `supabase/migrations/2026120X_plan_item_stop_kinds.sql`, from spec 7.10.
  - First confirm the constraint's real name. The constraint is auto-named from [`20261026_trip_planner.sql:53`](../../../supabase/migrations/20261026_trip_planner.sql#L53).
  - **Give Daniel the SQL in chat. He pastes it.** Never run SQL.
  - The trip page must accept the new kinds **before** any are written: [`ItineraryPage.tsx:16`](../../../src/components/itinerary/ItineraryPage.tsx#L16) `KIND_ORDER`.
- **New calendar files**, to keep `DndCalendar.tsx` (186 lines) small:
  - the context menu with long press;
  - Find a place (tabs: Hotel, Town or address, Company);
  - the Edit dialog for stops;
  - the drawer.
- **New server actions** in a new file next to [`actions.ts`](../../../src/app/trips/[key]/actions.ts) (337 lines), for adding, editing and deleting start, stop and finish blocks, deleting items, and text search.
- **Planner** [`src/lib/planner/`](../../../src/lib/planner/): the membership function; chain rules in `replan.ts` and `drives.ts`; warnings; `plan-trip.ts` and `schedule.ts` for spec 7.9.1.
- **Places:** text search next to [`src/lib/places/search.ts`](../../../src/lib/places/search.ts), which is nearby search only today.
- **Readers of item kinds:**
  - [`describe.ts:28`](../../../src/lib/trips/describe.ts#L28), the day count line;
  - [`ics.ts:13`](../../../src/lib/trips/ics.ts#L13);
  - [`email/overview.ts:27-69`](../../../src/lib/email/overview.ts#L27);
  - [`email/static-map.ts:9`](../../../src/lib/email/static-map.ts#L9);
  - [`WeekGrid.tsx:16`](../../../src/components/calendar/WeekGrid.tsx#L16), the town line;
  - [`PlanBlock.tsx:7-10`](../../../src/components/calendar/PlanBlock.tsx#L7), block colours.

## Codebase anchors

- [`DndCalendar.tsx`](../../../src/components/calendar/DndCalendar.tsx):
  - `DndContext` with `PointerSensor` (activation distance 6px);
  - `onDragEnd` handles `item:` / `supplier:` / `hotel:` drags;
  - `placeTarget` opens `PlacesPanel` in the `<aside>`;
  - `mainGroup = trip.groups[0]`.
- [`WeekGrid.tsx:82`](../../../src/components/calendar/WeekGrid.tsx#L82) are the timed blocks per day, and [`:118`](../../../src/components/calendar/WeekGrid.tsx#L118) is the hotel row. `minutesAt(offsetY, { pxPerHour })` in `src/lib/planner/layout.ts` turns a click height into minutes.
- [`actions.ts`](../../../src/app/trips/[key]/actions.ts) (line numbers approximate):

  | Line | What |
  |---|---|
  | ~104 | `snap15` |
  | ~106 | `replanWithNext` |
  | ~120 | `moveItemAction` |
  | ~156 | `addVisit` (`locateCompany`, `DEFAULT_VISIT_MIN` = 120) |
  | ~274 | `PlaceTarget` |
  | ~277 | `suggestPlacesAction` (returns `[]` when the day has no stop, which is why Sun 13 shows no hotels) |
  | ~305 | `setOvernightAction` |

- [`replan.ts`](../../../src/lib/planner/replan.ts) `replanDay`: `morningFrom = day === trip.startDate ? trip.startPlace : lastBefore(earlier)` is the bug that spec rule 7.6.1 fixes. `eveningTo` is the drive-home rule.
- [`drives.ts`](../../../src/lib/planner/drives.ts) `placed`, `neededLegs`, `layoutDrives`: `MIN_DRIVE_M` = 2000, and a drive leaves when the earlier block ends.
- [`days-around.ts`](../../../src/lib/planner/days-around.ts): a change rebuilds the day plus the next one. Spec 7.6.4 says a start or finish change rebuilds all days.
- [`plan-trip.ts:85-106`](../../../src/lib/planner/plan-trip.ts#L85) keeps hotels, supplier answers and hosts when re-planning. Extend it to keep start, stop and finish. [`schedule.ts:45`](../../../src/lib/planner/schedule.ts#L45) is `LAST_DAY_HOME_BY` (23:00).
- [`PlacesPanel.tsx`](../../../src/components/calendar/PlacesPanel.tsx) (hotel and lunch, with the Hotels.com link) and [`SupplierPanel.tsx`](../../../src/components/calendar/SupplierPanel.tsx) (suggestions and `/api/companies/search`) move into the drawer.
- [`SupplierHover.tsx`](../../../src/components/calendar/SupplierHover.tsx) shows the in-window clamping and ResizeObserver pattern to reuse for the menu.
- `getLeg` in `src/lib/routing/legs.ts`: Google Directions, cached in `route_leg_cache` (`from_key`, `to_key`, `fetched_at`).

## Gotchas

- **SQL:** Daniel pastes all SQL himself ("I prefer pasting the SQL at all times", "I will always apply migrations"). Never run SQL against the shared database.
- **Read-only checks:** run `node --env-file=.env.local script.mjs` from the repo root.
  - Load `@supabase/supabase-js` with `createRequire(process.cwd() + "/package.json")`.
  - Print only non-secret results.
  - Grepping `.env.local` is denied.
- **The database is the live one, shared with sys.** Testing actions on a real trip writes to production:
  - never touch RIC-DEC26 without Daniel's OK;
  - for end-to-end checks, ask Daniel before creating a throwaway trip (for example `TEST-…`), and delete it after.
- **Dev pages:**
  - `/dev/calendar` and `/dev/trip` use sample data. They show the staff view by default; add `?audience=visitor|client` for the others. They return `notFound` in production.
  - Their actions don't hit real rows.
  - `/api/companies/search` is staff-only, so intercept it in Puppeteer, as `scratchpad/shots/slice-b/shoot.cjs` did.
- **Screenshots:**
  - Use Puppeteer from `/Users/danielwolthers/.claude/skills/chrome-devtools/scripts/node_modules/puppeteer` with system Chrome, `setViewport` and `emulateMediaFeatures` for colour scheme. The headless CLI leaves viewport artefacts.
  - **Show Daniel through a claude.ai artifact; he's on SSH.** Never send localhost links.
- **Colours:** calendar files use `cal-*` tokens and itinerary files use `it-*` tokens. Scan tests fail on hex values or Tailwind palette colours ([`globals.test.ts`](../../../src/app/globals.test.ts), `ItineraryPage.test.tsx`).
- **Sticky:** on the trip page, any `overflow-*` on an ancestor of a sticky day header breaks it.
- **Data rules:**
  - Company names are always `fantasy_name ?? name` (`companyDisplayName`).
  - Sales numbers are staff-only.
- **Google:** routing works again; there was a fresh Directions fetch on 2026-12-04 at 20:15 UTC. November's bill came from sys's EUDR Static Maps loop (a sys handoff covers it). Text Search is billed per request, so wait about 300 ms after typing stops and require at least 3 characters.
- **Size:** files stay under about 2000 lines; tell Daniel and split if one would go over.
- **RIC-DEC26 data:**
  - start is "Guarulhos airport (GRU)"; there is no finish;
  - Mon 14 has COOXUPE (Guaxupé) 09:00–11:00, proposed, then a drive to Guarulhos of 3 h 50 and 313 km;
  - there is one group, "Main";
  - the title in sys says "Dec 2027".

## Daniel's open items (not this session's job, but don't be surprised)

- **Paste the London SQL**, `supabase/migrations/20261204_suggestions_no_foreign.sql`, which is also in chat. It isn't confirmed applied. It drops traders abroad (Equatorial "London N1C 4PF", COFCO, Olam, Touton…) from suggested suppliers on Brazil trips. Lasting fix: fill in the country on 17 sys companies.
- **Live checks of Slice B:** RIC-DEC26 on his phone in Light and Dark, the name menu's Light/Dark/Auto, and the day calendar button.
- **Live checks of Slice A:** dragging a visit, searching "carpec", the hover card and the ⓘ on the iPad, picking a host, the Hotels.com link, and Light/Dark.
- **Pieces 2 and 3** from [`2026-12-04-calendar-receipts-notes-handoff.md`](2026-12-04-calendar-receipts-notes-handoff.md) (receipts into sys Finance, the visit note taker) were meant to have their capture parts live by Thu 10 Dec. They haven't been brainstormed yet. That is the other session's business, with Daniel.
- **Not yet raised with Daniel:** "Hosted by" lists only the company's own contacts. sys also has group-shared contacts (the view `company_effective_contacts`, with `contacts.group_id`).

## Things Daniel said that shape this

- "add a right click menu on the calendar, for us to insert, edit, etc. I want to insert a pick up guests from hotel (add hotel address) - then it waits until we add the next destination, or pops up add next destination - can be a city, a hotel, a company. Then it calculates the time and route"
- "I need to add the start and finish, it then starts connecting"
- "london should not be in there amongst the suggested suppliers, maybe we make the suggested suppliers a full height? like a drawer"
- "sometimes we also split the trips in groups … each group would have their unique views, sometimes it is merged together into the same visits, etc, and then splits, and can rejoin or not later". That is being designed separately. This build only keeps the door open (decision 4).
- "ok, approved, handoff for a fresh session to build it now"

## Manual smoke test (once built, on a throwaway trip Daniel OKs, at 1440 and on an iPad-size 1180 touch viewport)

1. **Sunday night hotel:** on an empty first day, right-click the hotel row, choose "Hotel for this night…" and search "Tivoli São Paulo". The hotel is set, even though the day has no stop.
2. **Pickup:** right-click the next day at 05:00 and choose "Start here (pick up)…" with the same hotel. A "Pick up · …" block appears, and the drawer switches to "Next destination after Pick up · …".
3. **Next destination:** pick Company, then COOXUPE. A visit is placed at about 05:15 + drive, rounded up to 5 min, with the drive between the two blocks.
4. **Warning:** drag COOXUPE to 07:00. The drive block shows "N min short", and nothing moves on its own.
5. **Finish:** right-click the last day and choose "Finish here (drop off)…" at GRU. There is no drive after it, and no automatic "drive home" anywhere.
6. **Delete:** right-click a visit and choose Delete; the confirm appears and drives rebuild.
7. **Drives:** right-click a drive and choose "Open in Google Maps".
8. **Drawer:** fold it and the week widens; reload and it stays folded.
9. **iPad:** a long press opens the menu. Dragging a visit still works.
10. **Trip page:** shows the new rows to a guest, with no warnings.
