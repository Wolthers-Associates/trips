# Handoff: trips.wolthers.com, an easier trip setup and the calendar screen (2026-12-03)

> **Superseded by [`2026-12-03-dashboard-and-themes-handoff.md`](2026-12-03-dashboard-and-themes-handoff.md).** The direction question below is answered: keep the rebuild. The calendar-screen queue is carried into the new handoff's "Next".

**Resume point: open with ONE question to Daniel. Do we keep the rebuild that is now live (this repo) and give it the old app's visuals, or carry its calendar into the old app? His last words lean towards the first ("Maybe we need this done fresh, but with the visuals of before?"). Then do the small calendar-screen changes he asked for (fantasy names everywhere, a better "add a supplier" search with suggestions, a hover card with the supplier's stats), each as a short design he approves before you build (brainstorming → writing-plans). His trip RIC-DEC26 runs Sun 13 to Fri 18 Dec 2026, so the screen he is using now comes first.**

## The work (one paragraph)

trips.wolthers.com plans coffee-origin trips: a client (buyer) visiting Brazilian suppliers (exporters, cooperatives, farms), driven by Wolthers staff. Until today it ran the old app (`~/Documents/GitHub/wolthers-travel-app`, Next 15, a 9-step wizard). In October a rebuild was designed and built in this repo, then left unpushed. Today it was pushed to `main` and went live. Daniel first said "this is not what I wanted. I need the old layout, I just needed some tweaks there." He then said he likes the rebuild's **calendar screen** (week grid, drag and drop, editing, suggested-suppliers panel). He wants the trip **setup shorter and easier, with fewer steps**. Finally he wondered whether to do it "fresh, but with the visuals of before". He is already using the live rebuild for a real trip (key **RIC-DEC26**, 13–18 Dec 2026, 5 suppliers ticked, route not yet planned).

## Repo state right now

- **This repo (`~/Documents/GitHub/trips`, GitHub `Wolthers-Associates/trips`):** branch `feat/trip-planner`, which tracks `origin/feat/trip-planner`. Only `.impeccable/` (design-tool state) is untracked, so leave it alone.
- **`main` = `76b6480`** on origin, fast-forwarded today from `feat/trip-planner`. `main` and `feat/trip-planner` point to the same commit. **Pushing to `main` deploys to production.** Daniel is the only user and said it's fine to work on production.
- **Vercel:** project `danwoltrs-projects/wolthers-travel-app` (the one serving trips.wolthers.com). At first it was wrongly connected to **`Danwoltrs/trips`**, a different, abandoned repo with one commit from June 2025. Daniel reconnected it, and at ~15:30 UTC trips.wolthers.com served the rebuild (title "Wolthers Trips", `/login` 200). **Check which repo it's connected to before assuming.** The Vercel CLI here is not logged in, so ask Daniel for screenshots.
- **Stashes:** none.
- **Old app (`~/Documents/GitHub/wolthers-travel-app`, GitHub `Danwoltrs/wolthers-travel-app`):** branch `feature/notes-canvas-redesign` @ `6e94d24`, which is what old production was built from (its `main` is older, Sept 2025). There are **uncommitted tweaks from 2026-10-23**: buyer and host lists via sys `trading_roles` (new `src/lib/company-roles.ts`), drivers no longer block saving, a rewritten companies route, plus older uncommitted calendar-step edits from Nov 2025. They are parked. They matter only if the work moves back to the old app.

## What's done

The rebuild (October; spec [`../specs/2026-10-26-trips-rebuild-design.md`](../specs/2026-10-26-trips-rebuild-design.md), plan [`../plans/2026-10-26-trip-planner-v1.md`](../plans/2026-10-26-trip-planner-v1.md)) has 33 commits, `c81570a`…`76b6480`. It covers: one-screen create, supplier suggestions from sys `contracts`, host geocoding with write-back, best-road routing with road names, visit ordering and day split, the itinerary view (ported old look), comments, the overview email with a route map, the calendar week grid with drag, visit status and trip stage, and hotel and lunch suggestions.

Verified today on `84a6fe4`: `npx vitest run` gives **35 files / 121 tests pass**, `npx tsc --noEmit` is clean, and `npm run build` succeeds. `76b6480` only added docs.

Set up today:

| What | State |
|---|---|
| Migration `supabase/migrations/20261026_trip_planner.sql` | Applied (Daniel confirmed all 7 tables exist). |
| Supabase Auth redirect `https://trips.wolthers.com/auth/callback` | Added by Daniel. |
| Google billing (project WolthersAssociates) | Paid by Daniel. It had been suspended because the card was declined. |
| New Google key `GOOGLE_MAPS_SERVER_KEY` ("trips server", restricted to Routes API, Places API (New), Geocoding API, Maps Static API) | In local `.env.local`. All 4 APIs answered 200 at ~15:00 UTC. **Not confirmed in Vercel**: ask Daniel whether he added `GOOGLE_MAPS_SERVER_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` (= old `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, key "GMaps") and `EMAIL_FROM=Wolthers Trips <trips@trips.wolthers.com>` (the Resend sender the old app used). Without the server key, "Plan route" fails on the live site. |

## What Daniel asked for (his words, in order, 2026-12-03)

1. "this is not what I wanted. I need the old layout, I just needed some tweaks there."
2. "we can use some of the things we have here there."
3. "I like this view here of the calendar setup, with drag and drop feats, and editing" (the rebuild's `/trips/[key]/calendar`).
4. "I want to make the setup wizzard more user friendly and shorter, less steps, easier."
5. "Maybe we need this done fresh, but with the visuals of before? but I do like this screen here, I would just change the search bar to add new suppliers, maybe suggest some, and show fantasy names, always show fantasy names." (Screenshot: RIC-DEC26 calendar with the Suggested suppliers panel and "carpec" typed in the search box, which shows no results.)
6. "with mouse over to see the stats of the company too, how much we sold from them this year in total, etc"

## Concrete changes to the calendar screen (small, wanted now)

1. **Always show fantasy names.** sys `companies.fantasy_name` exists (it's the trade name, e.g. "Cooxupé" instead of "Coop. Regional de Cafeicultores em Guaxupé Ltda"). Show `fantasy_name ?? name` everywhere a company appears: the suggestions panel, search hits, calendar blocks, itinerary, overview email, the client picker on create and the dashboard. Today `trip_supplier_suggestions` returns only `c.name` (see anchors). Plan items store a `title` text when planned, so already-planned visits keep the legal name unless the title is rebuilt or display reads the company. Decide which, and say which.
2. **The "+ Add a supplier to introduce" search.** It already searches as you type (2+ chars, 250 ms), but only companies whose `trading_roles` has `seller` or `exporter`, matching `name` or `fantasy_name`. "carpec" found nothing. Find out why first: Carpec may have no seller/exporter role, or a different spelling. Then make the box useful. Daniel's words are "add new suppliers, maybe suggest some". Ask what "suggest some" means: suggestions before typing (e.g. suppliers near the route, or ones Wolthers buys a lot from), or just better matches while typing. Creating brand-new companies stays in sys (spec decision).
3. **Hover card with company stats.** On mouse-over of a supplier (panel row, and likely the calendar block): "how much we sold from them this year in total, etc." The source is sys `contracts` (`seller_id`, `volume_bags`, `contract_date`, `buyer_id`, `end_buyer_id`). Proposed content to confirm with him: bags this year across all clients, bags to this trip's client(s), number of contracts, last visit. It's staff-only data: like bags and rankings, it must **never** be sent to guests (spec "Access": commercial data is left out of the data, not just hidden).

Noticed in his screenshot, **not decided**, so raise it with him: the suggestions include trading houses abroad that aren't places to visit in Brazil (Mitsui & Co. Tokyo, Equatorial Traders London, Hamburg Coffee Company, Sucafina S.A.). One host has a postcode in its city field ("38844-014, MG"). The trip title reads "… Brazil Dec 2027" while the dates are 13–18 Dec **2026**.

## Open questions (bring one at a time; the most important first)

1. **Direction:** keep the live rebuild and restyle it with "the visuals of before", or carry pieces into the old app? If restyle: which visuals exactly? The rebuild's itinerary page already copies the old trip page. The create screen, dashboard and calendar use the rebuild's own quiet green style. Show him side by side before building (the brainstorming skill's visual companion fits here).
2. **Shorter setup:** what's in the way today? The rebuild's create is already one screen, and suppliers are picked in the calendar panel. He leaned towards picking hosts inside the calendar ("I do like this screen here"). Confirm rather than assume.
3. **Routing rule** (asked, not answered). `pickBestRoute` takes a route up to 25% slower if its highway share is more than 2 points higher. Run on 2026-12-03:
   - Santos → Guaxupé picked **387 km / 5h18** (BR-050, Dom Pedro I, Campinas–Mogi Mirim, BR-146) over **372 km / 4h51** (Imigrantes, Campinas–Mogi Mirim), i.e. 27 minutes extra for 94% vs 91% highway. This is probably wrong. A proposed fix (tighten the trade-off) is waiting for his answer.
   - Carmo de Minas → GRU picked 282 km / 4h16 via Dutra (BR-116) over 311 km / 4h21 via Fernão Dias. Ask which he drives.
   - Guaxupé → Varginha (BR-146, BR-491) and Varginha → Três Pontas (MG-167) look right.
   - Re-run with `npx tsx --env-file=.env.local scripts/prove-legs.ts`.

## Locked decisions (do NOT relitigate)

1. Daniel applies all SQL himself and prefers it pasted in chat. Never run SQL against the shared database. Querying it from the shell with the service-role key was refused by the permission classifier today anyway.
2. sys owns companies, contacts, staff and fleet (shared Supabase project `ojyonxplpmhvcgaycznc`). Never copy them into trips tables. Buyers are `trading_roles ? 'buyer'`; hosts are `? 'seller'` or `? 'exporter'`. `trading_roles` is jsonb.
3. Commercial data (bags, rankings, the hover stats) is staff-only and is left out of what guests receive.
4. Working on production is fine (single user). Still verify (`npx vitest run`, `npx tsc --noEmit`, `npm run build`) before pushing to `main`.
5. Keep files under ~2,000 lines (the largest today is `src/app/trips/[key]/actions.ts`, 318 lines).

## Codebase anchors

- [`src/components/calendar/SupplierPanel.tsx:52-61`](../../../src/components/calendar/SupplierPanel.tsx): the debounced search fetch (`/api/companies/search?role=host`). `:63-71`: rows built from `s.name`. `:100-123`: the input and hit list, also by `h.name`.
- [`src/lib/suppliers/suggest.ts:23`](../../../src/lib/suppliers/suggest.ts): maps the suggestions RPC row to `name`.
- [`supabase/migrations/20261026_trip_planner.sql:115-133`](../../../supabase/migrations/20261026_trip_planner.sql): `trip_supplier_suggestions` (contracts in the last 3 years, client as `buyer_id` or `end_buyer_id`) returns `c.name` only. `:134-150`: `trip_search_companies` matches `fantasy_name` but returns and orders by `name`. Changing either means a new migration for Daniel to paste.
- [`src/lib/companies/search.ts:17-32`](../../../src/lib/companies/search.ts): `searchCompanies(query, role)`, which already carries `fantasyName`.
- [`src/app/trips/[key]/actions.ts:147-186`](../../../src/app/trips/[key]/actions.ts): `addVisitAction` (reads `fantasy_name` at `:160`). `:59` `planTripAction`. `:118` `moveItemAction`.
- [`src/lib/planner/plan-trip.ts:26,114`](../../../src/lib/planner/plan-trip.ts): host rows carry `fantasyName`. Check whether the visit title uses it.
- [`src/components/calendar/`](../../../src/components/calendar/): `DndCalendar.tsx` (@dnd-kit), `WeekGrid.tsx`, `PlanBlock.tsx`, `VisitPopover.tsx`, `PlacesPanel.tsx`, `StageControl.tsx`, `EmailOverviewDialog.tsx`.
- [`src/components/create/CreateTripForm.tsx`](../../../src/components/create/CreateTripForm.tsx): one-screen create. [`src/components/itinerary/`](../../../src/components/itinerary/): the itinerary view in the old look.
- [`src/lib/routing/best.ts`](../../../src/lib/routing/best.ts): `pickBestRoute` (the 25% / 0.02 rule).
- Old app, for "visuals of before": `wolthers-travel-app/src/app/trips/[id]/page.tsx`, `src/components/trips/TripActivities.tsx`, `src/components/trips/TripCreationModal.tsx` (9 steps: type, basic info, team, drivers & cars, hosts, start, end, calendar, review), `src/components/dashboard/OutlookCalendar.tsx` (react-dnd, drag and resize).

## Gotchas

- **Two different "trips" repos on GitHub.** `Wolthers-Associates/trips` is this one. `Danwoltrs/trips` is abandoned. Vercel was connected to the wrong one once.
- `NEXT_PUBLIC_SITE_URL` defaults to `https://trips.wolthers.com`, and `EMAIL_FROM` defaults to `trips@wolthers.com`, which Resend probably won't accept. Set `EMAIL_FROM` before sending an overview email.
- **The Google project is shared with sys.** In November, sys's EUDR report cron looped on Static Maps (R$680). That fix is handed off separately: `~/Documents/GitHub/Wolthers-system/wolthers-app/docs/superpowers/handoffs/2026-12-03-eudr-report-static-maps-loop-handoff.md`. If Maps calls fail here, check Google billing and quotas first. Daniel was advised to cap Maps Static API at about 1,000 requests a day.
- The supplier ranking counts contracts from the last 3 years. Foreign trading houses rank because they are `seller` on contracts.
- Bash calls that chain `| head` with `&&` were sometimes refused by the permission classifier here. Single commands went through.

## Next (by value for the 13 Dec trip)

1. Ask the direction question (Open question 1). If it's "keep the rebuild", carry on below. If it's "old app", re-plan around `wolthers-travel-app`.
2. Fantasy names everywhere (small; a migration for the two RPCs plus display changes).
3. The search box: find why "carpec" returns nothing, then make it suggest and add.
4. The hover stats card (confirm its contents first).
5. The routing rule fix once Daniel answers.
6. Confirm the Vercel env vars, then plan RIC-DEC26's route with him on the live site.
7. Restyle with "the visuals of before", after he has seen a side-by-side.

## Things Daniel said that should shape future work

- He reads "redo/upgrade" loosely. Today "redo the starting" meant "make setup easier", not "ship the rebuild". When a request could mean the old app or the rebuild, ask which before acting.
- "always show fantasy names". Make this the rule for every company shown anywhere.
- He likes the calendar screen as it is. Change it, don't redesign it.
- Clean UI. The old colour scheme was rejected in October, yet he now asks for "the visuals of before". Find out exactly which visuals he means before restyling.
