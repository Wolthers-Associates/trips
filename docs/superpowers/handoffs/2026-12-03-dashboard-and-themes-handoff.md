# Handoff: trips main page in the old card layout, and light/dark for the whole app (2026-12-03)

Supersedes [`2026-12-03-trips-setup-and-calendar-handoff.md`](2026-12-03-trips-setup-and-calendar-handoff.md). Its direction question is answered (keep the rebuild). Its queue of calendar-screen changes is carried over below under "Next".

**Resume point: first ask Daniel ONE question: what should Fleet, Companies and Files in the new top menu open? (The matching sys.wolthers.com page, a new trips page later, or hidden until built? And is "Files" trip documents, company documents or both?) Then invoke `superpowers:writing-plans` for STEP 1 of the approved design [`../specs/2026-12-03-dashboard-and-themes-design.md`](../specs/2026-12-03-dashboard-and-themes-design.md): the theme foundation, the app bar with its user panel, and the new main page, with weather as step 1b. No app code is written yet.**

## The work (one paragraph)

trips.wolthers.com runs the October rebuild (this repo); Daniel decided today to keep it. Its main page is a bare dark list. He wants the old app's trip cards back with a modern finish, a table view as an alternative (each person picks), weather next to each town, and a narrow dashed "+" bar for New trip just outside the cards, as in the old app. He also wants a new green top menu (Trips, Fleet, Companies, Files) with a user panel that holds Light / Dark / Auto, and a light/dark theme across the **whole app**, delivered screen by screen. On phones the trips run the full width and New trip is a floating "+" button. The approved mockup and the design cover all of it.

## Repo state right now

- **Repo `~/Documents/GitHub/trips`** (GitHub `Wolthers-Associates/trips`): branch `feat/trip-planner`, tracking `origin/feat/trip-planner`. At the end of this session, one docs-only commit sat on top of `76b6480` (= `origin/main`) and was **pushed to `origin/feat/trip-planner` only, not to `main`**. Check with `git log --oneline origin/main..origin/feat/trip-planner`: expect exactly one `docs(dashboard): …` commit.
- **That commit holds:**
  - `design/dashboard/index.html`: the approved desktop mockup, which also has the phone layout.
  - `design/dashboard/phone.html`: the phone preview (iframes of `dashboard.html`, see Gotchas).
  - `docs/superpowers/specs/2026-12-03-dashboard-and-themes-design.md`: the approved design.
  - `docs/superpowers/handoffs/`: this handoff and the earlier calendar one.
- **Still untracked, on purpose:** `.impeccable/`, design-tool state from October. Leave it alone; don't commit it.
- Since `main` has no new commits, the branch is just `main` plus the docs. Build step 1 on this branch, and merge or push to `main` only when Daniel says to.
- `.superpowers/` (the local mockup server's files) is in `.gitignore`.
- **Stashes:** none.
- **Pushing to `main` deploys production** (Vercel project `danwoltrs-projects/wolthers-travel-app` serves trips.wolthers.com).

## What's done (planning only; no app code)

| What | Where |
|---|---|
| Direction: keep the rebuild; the old app (`wolthers-travel-app`) stays parked | memory `keep-old-trips-app` |
| Mockup approved: cards and table, light and dark, app bar, user panel, phone layout. The final round (no pills on buttons; search and Cards/Table packed on the left of "Current & upcoming") was approved with "approved, push, and handoff for a fres session" | `design/dashboard/index.html`, `design/dashboard/phone.html` |
| Same mockup published for Daniel (he works over SSH) | https://claude.ai/artifact/XJaNc2FAASdNaHAhs4U3rs (slug `f5665ed3-4111-45a5-a58c-e82140fc4ebc`, live version `1796335219-7921`, private). Its `index.html` is the phone preview and `dashboard.html` is the desktop page. |
| Design written, checked by a builder subagent, then approved by Daniel ("perfect, approved") | `docs/superpowers/specs/2026-12-03-dashboard-and-themes-design.md` |

Verification was not re-run this session (no code changed). The last run was on `84a6fe4`: `npx vitest run` 35 files / 121 tests passing, `npx tsc --noEmit` clean, `npm run build` OK.

## Locked decisions (do NOT relitigate)

1. **Keep the rebuild** in this repo. Build nothing in the old app.
2. **Main page:** the old card structure (header with title and key, time strip, dates, client, towns with nights, team and guests, a footer with visits and comments) in the quiet look and Wolthers green `#2D5A47`. **Not** the old gold and beige, and not the October "coffee sack" look; both were rejected.
3. **Light/dark for the whole app**, in four steps, each shipped alone:
   - step 1: the foundation, the app bar and the main page (1b: weather);
   - step 2: New trip;
   - step 3: the itinerary, mockup first, **after 18 Dec**;
   - step 4: the dark calendar, mockup first, **after 18 Dec**.
   Daniel's trip RIC-DEC26 runs 13–18 Dec, so the calendar and the itinerary must not change during it.
4. **How the theme works:** named colour tokens in `globals.css`, exposed through `@theme inline`. A `light` or `dark` class on `<html>` comes from a cookie read on the server. No cookie means Auto, which follows the device through a `prefers-color-scheme` media query. No script runs before paint, so nothing flashes.
5. **Preferences** are the cookies `trips_theme` and `trips_view`, one year each, per browser and not synced across devices. This was Claude's call; Daniel saw it and didn't object.
6. **The theme switch lives only in the user panel**, with three buttons: Light / Dark / Auto.
7. **App bar:**
   - full width, Wolthers green (deeper green in dark), sticky;
   - the off-white logo, a thin vertical separator, then the menu as plain words without icons: "wolthers | Trips Fleet Companies Files", the current one white and bolder with a 2px line under it on the bar's bottom edge;
   - initials and first name on the right, opening the user panel: name, "Wolthers staff", Appearance, Profile, Sign out;
   - on phones the bar reads "wolthers | Trips" (logo, thin separator, current section) plus ☰. ☰ opens one full-width panel: the menu as plain words side by side (no icons, no pills), then the user panel;
   - guests never see the bar.
   - **No pills on buttons** ("no pills on buttons, cleaner"): no pill shapes, filled backgrounds or boxed segmented controls on the menu, ☰ menu, user button, Light/Dark/Auto, Cards/Table, Profile or Sign out. The chosen option is full-strength, bolder and underlined 2px (green in the page, off-white on the bar); hover only changes the text colour. The green "+ New trip" button and the floating "+" stay. Stage tags on cards are labels and keep their rounded tint.
8. **No title row, no toolbar.** The page starts right under the bar with the **"Current & upcoming" line**, everything packed on the left: the heading and count, then the search box (~320px; filters in the browser by title, key, client, towns and visit titles), then the icons-only Cards/Table switch. Only "+ New trip" (Table view, desktop only) sits at the far right. Daniel: "move search to the left, as well as the table/list toggle". That heading is shared by both views, so the table has only a "Past" group row. On phones the search box sits on its own row just above the heading, and the switch sits right after the count. Daniel twice asked for less empty space at the top: keep it tight.
9. **"+" bar:**
   - in Cards view, 52px wide and 20px outside the grid on the left, as tall as a card;
   - at ≤1360px it steps inside at 40px;
   - **none on phones**: there, a round green "+" floats bottom right (58px), and cards and table rows run edge to edge with no container.
10. **Countdown wording** (Daniel's rule):
    - 2 weeks or less: days;
    - over 2 weeks and under 2 months: whole weeks, rounded down;
    - 2 months or more (by calendar): whole months, rounded down.
11. **Weather: OpenWeatherMap now, Open-Meteo later** (Daniel's choice, after the earlier pick of Open-Meteo paid).
    - Use the existing `OPENWEATHER_API_KEY`: in Vercel for all environments since 13 Sep 2025, flagged "Needs Attention" (Daniel to check why).
    - **Before building:** make one test call to confirm the key works, ask Daniel whether it's in `.env.local` (reading env files is blocked here), and check that OpenWeatherMap's free terms allow business use.
    - The free 5-day / 3-hour forecast: daily high from the 3-hour slots, chance of rain from `pop`, condition codes mapped to the six icons. The old app's `wolthers-travel-app/src/app/api/weather/route.ts` shows the calls.
    - Only town-days within 5 days get weather. Further out: no temperature for now. **Later, Open-Meteo paid** (`OPEN_METEO_API_KEY`) adds 16 days ahead plus the "~28°" monthly averages the mockup shows. The `src/lib/weather/` interface (`forecast`, `typicalHigh`) makes that a swap.
    - Past and unplanned trips: no weather.
    - A failure or timeout (about 2.5s) means no weather and never breaks the page.
    - Show the credit "Weather: OpenWeather".
12. **Unplanned trips** say "Route not planned yet · Plan route →". Suppliers ticked in the calendar panel are not saved until a route is planned, so the main page can't count them.
13. **No car or driver on the cards**, because the rebuild doesn't record them.
14. **Company names are always `fantasy_name ?? name`**, including clients on the main page.
15. Carried over:
    - Daniel applies all SQL himself, pasted in chat. This job needs none.
    - sys owns companies, contacts, staff and fleet.
    - Commercial data is staff-only.
    - Working on production is fine, but run vitest, tsc and build before pushing.
    - Keep files under ~2,000 lines.

## Open question (ask first)

**What do Fleet, Companies and Files open?** The rebuild has none of these pages, and sys owns the companies and fleet data. In the old app (`wolthers-travel-app/src/components/layout/Header.tsx:43`), the menu was Home, Fleet and Companies; files lived under Companies as documents. Daniel asked for "fleet, files, etc." but didn't answer this before approving. It decides whether step 1's menu links point to sys URLs or are hidden or disabled.

## Files the step-1 plan will likely touch (from the design)

- **Modify:**
  - `src/app/globals.css` (11 lines): the tokens. Replace the hard-coded dark `body`.
  - `src/app/layout.tsx` (18 lines): read the cookie, set the class on `<html>`, load the mono font.
  - `src/app/page.tsx` (62 lines): rewrite as the new main page.
  - `src/app/login/page.tsx`, `src/app/trips/new/page.tsx`, `src/app/trips/[key]/error.tsx`: pin their current colours or convert them (see Gotchas).
- **New (exact split is the plan's call):**
  - `src/components/shell/` (AppBar, UserPanel, ThemeSwitch);
  - `src/components/dashboard/` (TripCard, TripTable, AddTripBar, ViewSwitch, NewTripFab);
  - `src/lib/trips/dashboard.ts` with a test: the loader plus a pure card-model function covering when, route, km, visits, people, client and planned-or-not;
  - `src/lib/weather/` with tests: the OpenWeatherMap client behind a swappable interface, the code-to-icon mapping, and building daily highs from 3-hour slots;
  - a small module for the cookie names.

## Codebase anchors

- [`src/app/page.tsx`](../../../src/app/page.tsx): today's dashboard. It's staff-only (redirects to `/login`), reads `trips` and splits upcoming from past with `tripIsOver`.
- [`src/lib/trips/time-zone.ts:22`](../../../src/lib/trips/time-zone.ts): `todayIn`. `:27`: `tripIsOver`. `:6`: `timeZoneAt`. Use these for the countdown.
- [`src/lib/trips/format.ts:19`](../../../src/lib/trips/format.ts): `formatKm`. `:23`: `formatShortDate`. `:38`: `tripDays`.
- [`src/components/calendar/CalendarHeader.tsx:5`](../../../src/components/calendar/CalendarHeader.tsx): `STAGE_LABEL`. Reuse it for the stage chips.
- [`src/lib/trips/load.ts:58`](../../../src/lib/trips/load.ts): `trip_clients` → `companies(name)`, which lacks `fantasy_name`. `:61`: the `trip_people` select, the pattern for names. `:5-9`: explicit column lists, so commercial columns never leak.
- [`src/components/calendar/CalendarPage.tsx:19`](../../../src/components/calendar/CalendarPage.tsx): the calendar sets its own light background, so it is safe until step 4.
- [`src/components/itinerary/ItineraryPage.tsx:137`](../../../src/components/itinerary/ItineraryPage.tsx): the itinerary sets its own dark wrapper, so it is safe until step 3.
- [`src/app/trips/new/page.tsx:11`](../../../src/app/trips/new/page.tsx): no background of its own, so it relies on the dark body. Pin or convert it in step 1.
- `public/images/logos/wolthers-logo-off-white.svg`: the logo for the app bar. The mockup embeds it as base64.
- Old app, for reference only: `wolthers-travel-app/src/components/dashboard/TripCard.tsx` (the card zones), `src/components/layout/Header.tsx` (the old green bar and user dropdown).

## Gotchas

- **Body colours.** Once `body` uses tokens, any page that has no background of its own turns light in Light mode. `/trips/new`, `/login` and the error pages must be pinned or converted in step 1. Check every route.
- **Row cap.** PostgREST returns at most 1,000 rows per request. Page `trip_plan_items` with `.range` or limit it to the trips on screen.
- **Daniel works over SSH.** Localhost links, such as the brainstorming visual companion, don't reach him. Show mockups by republishing the artifact with `mcp__claude-artifacts__publish_files`: `design/dashboard/phone.html` as `index.html` and `design/dashboard/index.html` as `dashboard.html`, with `base_version` set to the live version (`1796335219-7921` now).
- **Checking the phone layout locally.** Headless Chrome won't render narrower than about 500px. Copy `index.html` to `<scratch>/dashboard.html` and `phone.html` to `<scratch>/index.html`, then screenshot `<scratch>/index.html` at 1780×1000; the iframes are exactly 380px. `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --virtual-time-budget=5000 --window-size=1780,1000 --screenshot=out.png file://…`. The desktop mockup takes start states from the URL hash: `#desk-table`, `#desk-menu`, `#…-dark`.
- **Weather key.** `OPENWEATHER_API_KEY` is flagged "Needs Attention" in Vercel, and it's unknown whether it still works or is in `.env.local`. Test it first; without a working key the module must return nothing. (Later, for Open-Meteo: paid customers use different hosts, e.g. `customer-api.open-meteo.com`.)
- **Unconfirmed Vercel variables.** From the earlier handoff: `GOOGLE_MAPS_SERVER_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` and `EMAIL_FROM` were never confirmed in Vercel. Without the server key, "Plan route" fails on the live site. Ask Daniel.
- **Two repos named "trips" on GitHub.** `Danwoltrs/trips` is abandoned; Vercel was once wired to it by mistake.
- **Shared Google project.** It is shared with sys; the EUDR Static Maps loop ran up the November bill. See memory `eudr-static-maps-loop`.
- **Refused shell commands.** Bash commands chaining `&&` with pipes were sometimes refused by the permission classifier; single commands go through.

## Next (in order)

1. Ask the open question (Fleet, Companies, Files).
2. `superpowers:writing-plans` for step 1, then execute it. Run `npx vitest run`, `npx tsc --noEmit` and `npm run build`, and **ask Daniel before pushing to `main`**.
3. Step 1b: weather with the existing OpenWeatherMap key, after testing it.
4. Step 2: New trip in both themes.
5. **The calendar queue carried from the earlier handoff.** These matter for RIC-DEC26 and can land **before 13 Dec** (not during 13–18 Dec), so ask Daniel whether any should come before step 1:
   - fantasy names on the calendar screen (a migration for the `trip_supplier_suggestions` and `trip_search_companies` RPCs, plus display; decide whether planned visit titles get rebuilt or the display reads the company);
   - the "+ Add a supplier" search ("carpec" found nothing; find out why first, then add suggestions);
   - the hover card with supplier stats (staff-only; confirm its contents);
   - the routing-rule question (Santos → Guaxupé took 27 minutes more for 3 points more highway);
   - confirm the Vercel variables and plan RIC-DEC26's route with him.
6. After 18 Dec: step 3 (itinerary) and step 4 (calendar), each with a mockup first.

## Things Daniel said that should shape future work

- "main page I want a similar UI as the previous maybe … more modern, but similar cards / table - user can change his layout"
- "add the weather next to the cities"
- "new trip should be much narrower, and just outside of the box, like it was before"
- "the desktop page also should have a different menu on top, on both versions. cleaner table / card, and dark/light mode on the user pannel. We also had other menus before, fleet, files, etc."
- "On mobile, remove the new trip button on the lateral, so we can maybe have the trip going full width instead of in a card/container."
- "when more than 2 weeks, and less than 2 months, use weeks, more than or equal to 2 months, use months."
- "too much space here on top. menu on mobile doesnt need icons, have them side by side if they fit. Move trips next to the logo separated by a | add the toggles next to current & upcoming."
- "do the same on the deskltop version, and the search bar next to current & upcoming, also a lot of wasted space here"
- "no pills on buttons, cleaner", then "move search to the left", "as well as the table/list toggle"
- Weather: "OpenWeatherMap now, Open-Meteo later".
- Earlier today: "always show fantasy names". He likes the calendar screen as it is: change it, don't redesign it.
- He reacts best to things he can see. Show a mockup, then iterate on his one-line comments. He approves quickly once it looks right.

## Manual smoke test (after step 1 ships)

1. Signed in at trips.wolthers.com: the green bar shows the logo, Trips (bold and underlined), Fleet, Companies and Files, and your initials.
2. Click the initials: the panel opens. Light, Dark and Auto each switch the page at once. Reload: the choice stays and nothing flashes. Escape or a click outside closes the panel.
3. Toggle Cards and Table, then reload: the view stays. In Table view the "+ New trip" button shows.
4. Desktop: in Cards view the dashed "+" sits outside the grid. Make the window narrower than 1360px and it steps inside. At phone width: no side bar, a floating "+", and edge-to-edge cards and table rows.
5. Countdown: a trip 10 days out says "In 10 days", one 46 days out "In 6 weeks", one 67 days out "In 2 months". An ongoing trip says "Day N of M".
6. RIC-DEC26 (if still unplanned) says "Route not planned yet", and "Plan route →" opens its calendar.
7. Switch to Light, then open `/trips/new`, `/login`, a calendar and an itinerary. All look as they do today and are readable.
8. Past trips are greyed out until hovered. Client names show their trade names.
