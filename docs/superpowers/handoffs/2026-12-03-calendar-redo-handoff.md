# Handoff: the calendar redo (2026-12-03)

This follows [`2026-12-03-sign-in-release1-handoff.md`](2026-12-03-sign-in-release1-handoff.md): sign-in release 1 shipped tonight. The calendar items below first appeared in [`2026-12-03-trips-setup-and-calendar-handoff.md`](2026-12-03-trips-setup-and-calendar-handoff.md). Read its "Concrete changes" and "Codebase anchors" sections. This doc is the up-to-date index.

**Resume point: BRAINSTORM the calendar changes with Daniel (`superpowers:brainstorming`), and show him one mockup as a claude.ai artifact before writing any code. He works over SSH, so never send localhost links. Items 1–7 below are his list in his words. Then write a plan (`superpowers:writing-plans`) and build it (`superpowers:subagent-driven-development`). Anything that ships has to be live before Sun 13 Dec, when his RIC-DEC26 trip starts, or wait until after Fri 18 Dec. Nothing deploys 13–18 Dec. First, answer his Hotels.com question in one paragraph (see "Hotels.com points" below), then start the brainstorm.**

## Daniel's request (2026-12-03, verbatim)

> "next session, which is to redo the calendar, I want the footer fixed but tiny, I want the changes spoken about earlier, fantasy names, other companies, search bar, a back button, can I attach my personal hotels.com account so I get the points?"
>
> "also darkmode option everywhere"

He reads "redo" loosely. Earlier today he said: "I like this view here of the calendar setup, with drag and drop feats, and editing" and "I do like this screen here". So **change the screen; don't redesign it**. If a request could mean either, ask.

## The changes (his list, with what each most likely means)

1. **"The footer fixed but tiny."** The footer is the colour legend under the calendar (Visit confirmed · Visit awaiting supplier · Drive · Meal), at [`src/components/calendar/CalendarPage.tsx:34-39`](../../../src/components/calendar/CalendarPage.tsx). Today it sits below the white card and scrolls away. Make it a thin bar fixed to the bottom of the viewport, in small type, and keep it out of the way of `VisitPopover`, which is also `fixed bottom-4 right-4` ([`VisitPopover.tsx:30`](../../../src/components/calendar/VisitPopover.tsx)). Confirm "footer" means the legend in the mockup.
2. **Fantasy names everywhere** (`fantasy_name ?? name`, his standing rule; see memory "always fantasy names"). Places to change:
   - `trip_supplier_suggestions` returns only `c.name`, and `trip_search_companies` returns and orders by `name`. Both are in [`supabase/migrations/20261026_trip_planner.sql:115-150`](../../../supabase/migrations/20261026_trip_planner.sql). Changing them needs a **new migration whose SQL Daniel pastes himself**; give it to him in chat.
   - Then the display: [`src/lib/suppliers/suggest.ts:23`](../../../src/lib/suppliers/suggest.ts), [`SupplierPanel.tsx:63-71, 100-123`](../../../src/components/calendar/SupplierPanel.tsx), calendar blocks (`PlanBlock.tsx`), the popover, the itinerary and the overview email.
   - Planned visits store a `title` string when planned. Decide whether display reads the company's fantasy name live or the title is rebuilt, and say which.
3. **"Other companies."** Most likely this means the add search should find companies that aren't sellers or exporters: today [`src/lib/companies/search.ts:17-32`](../../../src/lib/companies/search.ts) and `/api/companies/search?role=host` only return companies whose `trading_roles` include `seller` or `exporter`. Think cooperatives, warehouses, labs, a client's office. Confirm with him in one line. It could also mean the foreign trading houses that clutter the suggestions (Mitsui Tokyo, Equatorial Traders London, Hamburg Coffee Co., Sucafina S.A.), which aren't places to visit in Brazil.
4. **The search bar** ("+ Add a supplier to introduce"). It already searches as you type (2+ chars, 250 ms), yet "carpec" found nothing. **Find out why first.** Likely Carpec has no seller/exporter role, which overlaps item 3, or its name is spelled differently. Then make it useful: his words were "add new suppliers, maybe suggest some". Creating brand-new companies stays in sys.
5. **A back button.** [`src/components/calendar/CalendarHeader.tsx`](../../../src/components/calendar/CalendarHeader.tsx) has only "Itinerary view". There's no way back to the main page (`/`, the trips dashboard built today). Add a back link at the start of the header.
6. **From earlier, not repeated today but "spoken about earlier":** a hover card with the supplier's stats ("how much we sold from them this year in total, etc"). The source is sys `contracts` (`seller_id`, `volume_bags`, `contract_date`, `buyer_id`, `end_buyer_id`). Proposed contents to confirm: bags this year across all clients, bags to this trip's client(s), contract count, last visit. **Staff-only**: commercial data is never sent to guests or clients, so leave it out of the data rather than hiding it.

7. **"Also darkmode option everywhere"** (added mid-session, 2026-12-03). Light/Dark/Auto on every screen, not just the main page and sign-in. These screens are still pinned to the old fixed light look with `data-pinned`:
   - [`CalendarPage.tsx:19`](../../../src/components/calendar/CalendarPage.tsx), plus hard-coded hex colours in every calendar component;
   - [`ItineraryPage.tsx`](../../../src/components/itinerary/ItineraryPage.tsx), the trip page `/trips/KEY` that clients and code visitors see;
   - [`src/app/trips/new/page.tsx`](../../../src/app/trips/new/page.tsx), where new trips are created;
   - [`src/app/trips/[key]/error.tsx`](../../../src/app/trips/[key]/error.tsx).

   How the converted screens do it:
   - colour tokens `--t-*` in three blocks of [`src/app/globals.css`](../../../src/app/globals.css) (Light, `:root.dark`, and Auto via `prefers-color-scheme`), mapped to Tailwind classes such as `bg-page`, `bg-card`, `border-line`, `text-ink` and `bg-brand`;
   - `src/app/globals.test.ts` checks that every light token has a dark one;
   - the switch is `ThemeSwitch` in the user panel, with the choice kept in a cookie (`src/lib/prefs.ts`);
   - the pinning rule is at `globals.css:176-185`; delete `data-pinned` from a screen once it's converted.

   Two cautions. The trip page and calendar are what RIC-DEC26 runs on: convert them with screenshots of both themes, and keep today's Light look identical, so Light is a no-op for anyone used to it. Daniel also wants a mockup of each screen before it's built; one artifact with the calendar and itinerary in Light and Dark side by side is enough. **Ask him in one line** whether the dark-mode conversion of the itinerary and calendar should ship before 13 Dec or wait until after the trip. If the answer is before, it needs to be verified on the live site by about 10 Dec. The calendar changes 1–6 can ship either way.

## Hotels.com points (his question; answer it first)

There's no supported way to link a personal Hotels.com / One Key account to another app so that bookings made in that app earn points. Expedia only offers One Key on partner bookings through deals it sets up partner by partner over its Rapid API; Bing is the example. So trips can't book "as him".

The practical way: where trips suggests a hotel (`PlacesPanel.tsx`), add an "Open on Hotels.com" link. It opens Hotels.com with the city or hotel, the dates and the number of guests filled in. He books there while signed in and earns One Key as usual. Check the deep-link URL format in the session; it isn't officially documented. Sources: [Expedia–Bing One Key partnership](https://www.expedia.com/newsroom/expedia-group-and-microsoft-bing-launch-new-strategic-partnership-offering-travelers-additional-loyalty-perks), [Expedia partner: loyalty rewards](https://partner.expediagroup.com/en-us/resources/blog/loyalty-travel-rewards), [One Key terms](https://www.expedia.com/one-key-terms).

## Repo state right now

- trips `~/Documents/GitHub/trips` (GitHub `Wolthers-Associates/trips`): `main` = `feat/trip-planner` = `c054816` (sign-in release 1), both pushed. This handoff is one more local commit on `feat/trip-planner`, not pushed. Pushing `main` deploys trips.wolthers.com (Vercel project `danwoltrs-projects/trips`).
- sys: `main` = `e9fe95ade` (turns away logins with no portal access), pushed. The worktree `.claude/worktrees/reject-no-portal` and its branch can be removed.
- **The deploys were still "Queued" when this was written.** Check first that trips.wolthers.com/login shows "Email or trip code" and sys.wolthers.com/login loads. Why they queued: the Vercel team's concurrent build slots were taken by the sys production build plus two trips builds of the same commit, one for `main` and one for `feat/trip-planner`. Pushing both was a mistake that added a build. Fix: turn on On-Demand Concurrent Builds (team Settings → Billing/Build), and push only `main` when shipping. Daniel also added an environment variable to trips just before; if the production build didn't pick it up, Redeploy.
- Untracked on purpose: `.impeccable/`. Never commit it.
- Tests on `c054816`: `npx vitest run` 51 files / 261 tests; `tsc` clean; build OK.

## Still open from release 1 (not calendar work, don't lose them)

- Daniel ran P5: both outside-Wolthers Microsoft sign-ins are confirmed. **P1–P4 haven't been run**:
  - P1: who sys now turns away;
  - P2: unconfirmed logins on traveller emails;
  - P3: Supabase "Confirm email" must be ON, the OTP length must be 6, and public sign-up should be considered;
  - P4: a smoke test on the live site.

  The SQL and steps are in the release-1 handoff. Remind him once, briefly.
- The release-1 follow-ups are listed there too: `.in()` length, `password_set`, a durable code limit, public sign-up, and `openTrip`'s input check.

## Other open items on the calendar screen (raise as they come up)

- **Routing rule.** Asked, not answered. Santos → Guaxupé picked a route 27 minutes slower for 3 points more highway; see the earlier handoff, "Open questions" 3.
- **RIC-DEC26 data.** The title says "… Brazil Dec **2027**" while the dates are 13–18 Dec **2026**. Its itinerary showed "No activities scheduled yet". One host has a postcode in its city field ("38844-014, MG").

## Locked decisions (do NOT relitigate)

1. Daniel applies all SQL himself and wants it pasted in chat. Never run SQL against the shared database.
2. sys owns companies, contacts, staff and fleet (shared Supabase project). Never copy them into trips tables. Hosts are `trading_roles ? 'seller'` or `? 'exporter'`; `trading_roles` is jsonb.
3. Commercial data (bags, rankings, hover stats) is staff-only and is left out of what clients or guests receive.
4. Companies always show `fantasy_name ?? name`.
5. Before pushing `main`: `npx vitest run`, `npx tsc --noEmit`, `npm run build`. Push `main` only, not the feature branch as well.
6. Files stay under ~2,000 lines.
7. Show mockups as claude.ai artifacts, never localhost.
8. A signed-in client sees trip pages exactly as a link visitor does (`isStaff = viewer.kind === "staff"`). The calendar's staff tools (DndCalendar, StageControl, Email overview, suggestions) stay staff-only.

## Codebase anchors (calendar)

- [`src/app/trips/[key]/calendar/page.tsx`](../../../src/app/trips/[key]/calendar/page.tsx) → [`src/components/calendar/CalendarPage.tsx`](../../../src/components/calendar/CalendarPage.tsx) (header, stage control, DndCalendar for staff / WeekGrid for others, the legend, and the email dialog).
- `CalendarHeader.tsx` (title, key, stage, dates, km, "Itinerary view"); `SupplierPanel.tsx` (138 lines: suggestions and search); `DndCalendar.tsx` (@dnd-kit); `WeekGrid.tsx`; `PlanBlock.tsx`; `VisitPopover.tsx`; `PlacesPanel.tsx` (hotel and lunch suggestions); `StageControl.tsx`; `EmailOverviewDialog.tsx`.
- Server actions: [`src/app/trips/[key]/actions.ts`](../../../src/app/trips/[key]/actions.ts) (`addVisitAction` ~L147, which reads `fantasy_name`; `planTripAction`; `moveItemAction`).
- The main page's `AppBar` (`src/components/shell/AppBar.tsx`) is the themed green bar, and the theme switch lives in its user panel. The calendar and itinerary don't use it yet. Putting it on every screen gives the back button (item 5) and the dark-mode switch (item 7) in one move, so propose that in the mockup.

## Gotchas

- Headless Chrome screenshots follow macOS dark mode, so pass `--blink-settings=preferredColorScheme=1` for Light. It won't go below 500px wide, so put a 390px iframe on a 500px canvas for phone shots. In zsh loops never name a variable `path`.
- The dev preview `/dev/dashboard` exists for the main page. The calendar has no sample-data preview; screenshots need a real trip, or a small dev preview like the dashboard's.
- Long `&&` chains with pipes are sometimes refused by the permission classifier; use simpler commands.
- The Google project is shared with sys. If Maps calls fail, check billing and quotas first.
