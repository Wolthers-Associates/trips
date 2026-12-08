# Handoff: event and overseas trips (meetings, trains, flights, events) (2026-12-07)

**Resume point:** WRITE the spec and the plan for the approved mockup (`superpowers:brainstorming` is done: the design is approved, so go straight to a short design doc in `docs/superpowers/specs/2026-12-07-events-and-overseas-trips-design.md`, then `superpowers:writing-plans`). Before building, ASK Daniel the two open questions below (time zones; live before or after RIC-DEC26). No app code has been written for this yet.

**Deadline / window:** nothing deploys **13–18 Dec 2026** (RIC-DEC26 trip). Anything not reviewed by Thu 10 Dec waits until after 18 Dec. This feature is not needed on RIC-DEC26, so the default is: build on a branch, ship after 18 Dec, unless Daniel says otherwise.

## The work

Trips can only plan Brazil origin trips today: the staff calendar suggests **suppliers** (ranked by bags shipped to the trip's clients, from sys contracts) and every leg between two places is a **drive** worked out by Google. Daniel wants to plan overseas trips (Scandinavia, USA) and trips around coffee events (the **SCTA dinner** = Swiss Coffee Trade Association dinner, the NCA convention, World of Coffee). At those events they have **a lot of meetings with clients**, in one city over a few days. A trip may mix everything: meeting and lunch slots at one place, plus drives, trains, flights and walks between places.

Approved mockup (Daniel: "approved, that's it"): **https://claude.ai/artifact/R35FyKa3hyta3SFRmYP8HE** (a canvas with three phone screens, sample data):
1. **Calendar**: Tue: flight GRU → ZRH lands 07:05, drive to hotel, two meetings at the hotel, lunch with a client, one meeting "not confirmed" (dashed). Wed: three short meetings back to back, train Zürich HB → Basel SBB, client lunch in Basel, train back, the **SCTA dinner as an event block** (its own colour, 19:00–22:00). Thu: drive to ZRH, flight ZRH → CPH, drive, roaster meeting. Hotel row pinned at the bottom.
2. **Clients** (the second view of the Calendar | Clients switch on these trips): "Meetings on this trip" with chips Agreed / Talking / Not this time, each client with bags and its meeting time and place; "Worth meeting": clients near the trip with no meeting yet, ranked by bags, each with **Add meeting**; "+ Add a client".
3. **Add a leg** (phone sheet): Drive / Train / **Flight** / Walk. A flight: From, To, Leaves (local time there), Lands (local time there), flight number / booking code (optional). Drives to and from the airport are added automatically. Button "Add flight" pinned at the bottom.

## Repo state right now

- **trips** `~/Documents/GitHub/trips` (GitHub `Wolthers-Associates/trips`), branch **`feat/trip-planner`**.
- **`main` = `origin/main` = `feat/trip-planner` = `origin/feat/trip-planner` = `04f82bb`**: everything is pushed and live (Vercel deploys main). Verify with `git log --oneline -1 origin/main`.
- Working tree clean apart from the untracked `.impeccable/`: **never commit it**. Plus this handoff (committed locally, not pushed; see below).
- No stashes. Only main gets pushed, and only with Daniel's explicit OK each time.
- Another Claude session works in this repo too (it pushed `12ac722`, "short block names"). Fetch and merge `origin/main` before you push.

## What's done today (all on main)

| SHA | What |
|---|---|
| `08f6136` | `feat(calendar)`: on a phone (≤600px) the trip's name stays pinned, suppliers get their own screen (Calendar \| Suppliers switch hides on scroll down, day names and hotel row pinned, tight supplier list, Plan route pinned). Merged as `3ede637`. |
| `4eec027` | `fix(calendar)`: no "Start here" (or "Finish here") in the day menu once the trip has one. Merged as `f37c420`. |
| `a82412a` | `fix(calendar)`: Save stays at the bottom of the visit and block panels (`SelectionPanel` `actions` slot). Merged as `04f82bb`. |

Verification: `npx tsc --noEmit` clean; calendar tests 248 + new ones pass; full suite passed (1368) before the machine got loaded. Under heavy load (another session, load avg ~31) a handful of notes/sign-out tests fail on their 1 s `findBy` waits and pass alone: that's load, not a regression. The phone layout was checked in headless Chrome at 390×844 (script: CDP over `--remote-debugging-port`, screenshots).

The event/overseas work itself: **planning only, nothing committed but this handoff.**

## Locked decisions (do NOT relitigate)

1. **One model for every trip:** time at a place (visit, meeting, meal, event, start/stop/finish) and **legs between places, each with a mode**: drive (Google, as today), train and flight (entered by hand with times, no timetable or flight search in v1), walk.
2. **Meetings are arranged by talking to the client** (Daniel). No client booking link, no self-scheduling. Staff enter a meeting once it's agreed; "Talking" = being arranged (shows dashed, like a visit awaiting the supplier).
3. **An event is a block on the trip** (own colour, can be one evening like the SCTA dinner or several days), and meetings are planned around it.
4. **On event / overseas trips the second view is Clients, not Suppliers**: agreed meetings, then "Worth meeting" ranked by bags from sys contracts, filtered to the region of the trip.
5. **Every action button in a sheet or panel is pinned to the bottom and never needs a scroll** (Daniel's one condition on approving). Use `SelectionPanel`'s `actions` prop or the sticky pattern from `SupplierPanel`'s Plan route.
6. **Events list (later phase):** a list we keep by hand (Claude can refresh it with a web search every few months), not a fully automatic worldwide search: small members' events like the SCTA dinner get little coverage online. **Never guess an event's date.** That list proposing trips comes after legs + meetings + Clients.
7. **The phone layout approved this morning applies** (pinned name, day names, hotels; switch hides on scroll down). See `src/app/globals.css` `[data-pins]`.

## Open questions: ask Daniel first

1. **Time zones.** `trip_plan_items.starts_at/ends_at` are `time` without zone, and the trip has one clock (`tripTimeZone(trip)` in `src/app/trips/[key]/calendar/page.tsx`). A GRU → ZRH flight leaves on Brazil time and lands on Swiss time, often the next day. Proposal to put to him: each place carries its time zone (from its lat/lng, like `tripTimeZone` does), the calendar shows each day in the local time of where you are that day, and a leg shows "leaves 21:40 São Paulo time, lands 13:05 Zürich time".
2. **Live before or after RIC-DEC26?** Default: after 18 Dec. He hasn't answered yet.
3. Which phase first if he wants it split: (a) legs (train/flight/walk) + event block, (b) meetings + Clients view. Suggest (a) then (b): (a) is useful on every trip, (b) needs the client-suggestion SQL.

## What the build will touch (expected; confirm while planning)

- **DB (SQL for Daniel to paste; he applies every migration himself, give him the SQL in full):** widen `trip_plan_items_kind_check` (last set in `supabase/migrations/20261205_plan_item_stop_kinds.sql:15`) with the new kinds (e.g. `meeting`, `event`, and leg kinds or a `mode` column on `drive` rows: decide in the spec); leg fields (from/to labels, flight/train number); a client-suggestion RPC beside `trip_supplier_suggestions` (`supabase/migrations/20261204_suggestions_no_foreign.sql`) that ranks buyers by bags for the trip's region.
- `src/lib/trips/types.ts:2`: `PlanItemKind`, `PLACE_KINDS`.
- `src/lib/planner/drives.ts`: `joins`, `neededLegs`, `layoutDrives`: drives must not be laid between two blocks that a train/flight/walk leg already joins, and must still be added to and from a station or airport.
- `src/app/trips/[key]/block-actions.ts:19`: `addBlockAction` (add-a-leg and add-meeting actions go beside it).
- `src/components/calendar/PlanBlock.tsx:9`: block colours (flight/train: a blue grey with an icon; event: its own colour; meeting: like a visit).
- `src/components/calendar/menu-entries.ts`: `slotEntries` gains "Add a meeting…", "Add a leg (drive, train, flight)…", "Event…".
- `DndCalendar.tsx`: a `ClientPanel` beside `SupplierPanel.tsx`. **Update (follow-up A, 2026-12-07):** the phone's Calendar | Suppliers switch is gone; the supplier list is now a pull-up sheet over the calendar (`SupplierSheet.tsx`), so the planned "Clients" label on the switch no longer has a home. Phase (b)'s Clients view needs a new one on phones, e.g. a second list in the supplier sheet (a Suppliers | Clients choice on its line): to be decided with Daniel.
- `src/lib/suppliers/suggest.ts` → a `src/lib/clients/suggest.ts` for "Worth meeting".
- The itinerary view and the email overview (`src/components/itinerary/`, `src/lib/email/overview`) must show trains, flights, meetings and events too.

## Codebase anchors

- [`src/components/calendar/DndCalendar.tsx`](../../../src/components/calendar/DndCalendar.tsx): staff calendar; `SideDrawer` at the bottom with `SupplierSheet` (on phones: the supplier list as a pull-up sheet over the calendar; from 601px: `display: contents`) wrapping `SupplierPanel`. A carried block sets `carrying`, which slides the sheet away.
- [`src/components/calendar/WeekGrid.tsx`](../../../src/components/calendar/WeekGrid.tsx): the grid; on phones `--days` / `--day-min` sit on the OUTER div (a custom property using `var()` resolves where it's declared: putting `--days` on the rows broke the layout once today).
- [`src/components/calendar/SelectionPanel.tsx`](../../../src/components/calendar/SelectionPanel.tsx): phone drawer / desktop corner panel, with the `actions` slot for pinned buttons.
- [`src/components/calendar/PhoneSheet.tsx`](../../../src/components/calendar/PhoneSheet.tsx): the phone sheet for search panels (`useKeyboardInset`, and `useSheetDrag`: the handle drags up to full height and down to normal or closed, shared by `SelectionPanel` and `SupplierSheet`).
- [`src/components/calendar/usePlanMenus.tsx`](../../../src/components/calendar/usePlanMenus.tsx): `openSlot`, `openBlock`, `openNight`.
- [`src/app/trips/[key]/calendar/page.tsx`](../../../src/app/trips/[key]/calendar/page.tsx): server page; `suggestSuppliers(clientIds, tripCountry(...))` at line ~52.
- [`src/app/dev/calendar/page.tsx`](../../../src/app/dev/calendar/page.tsx): the calendar with sample data, no sign-in or DB (dev only): use it to check layouts (`npx next dev -p 3100`, then headless Chrome at 390×844).

## Gotchas

- **Daniel is often on SSH:** localhost links don't reach him. Show mockups and screenshots as claude.ai artifacts.
- **Always fantasy names:** companies show as `fantasy_name ?? name` everywhere.
- **No backfill for old trips:** legacy data needs no migration SQL.
- Keep files under ~2000 lines (2200 max). `DndCalendar.tsx` is 480: put new panels in their own files.
- Run tests with `npx vitest run`; if the machine is loaded, rerun failures alone (`--no-file-parallelism` doesn't help much); `npx tsc --noEmit -p .` must be clean.
- Never commit `.impeccable/`. Stage paths explicitly (another session edits this repo).
- A merge to main is `git merge --no-ff feat/trip-planner -m "Merge feat/trip-planner: …"` after `git merge --ff-only origin/main`; then push main and the branch.

## Shelved / not now

- A client booking link (Decision 2).
- Timetable or flight search for legs (v1 is hand-entered).
- Automatic worldwide event search (Decision 6).
- Still on the roadmap, competing for time: the driver view (next stops with Maps/Waze links) and the iPhone Duo layout (concepts approved 2026-12-06: build A, the book layout, and D, Today on the cover screen, first).
