# Main page in the old card layout, and light/dark for the whole app

**Date:** 2026-12-03 · **Status:** approved by Daniel on 2026-12-03 ("perfect, approved"). The question about Fleet, Companies and Files was answered the same day (see the end).
**Approved mockup:** [`design/dashboard/index.html`](../../../design/dashboard/index.html) (also at https://claude.ai/artifact/XJaNc2FAASdNaHAhs4U3rs, private to Daniel)
**Related:** rebuild spec [`2026-10-26-trips-rebuild-design.md`](2026-10-26-trips-rebuild-design.md), handoff [`../handoffs/2026-12-03-trips-setup-and-calendar-handoff.md`](../handoffs/2026-12-03-trips-setup-and-calendar-handoff.md)

## Why

trips.wolthers.com now runs the October rebuild (this repo). Daniel chose to keep it, but its main page is a bare dark list of trips, and he misses the old app's trip cards. He wants the old cards back with a more modern finish, a table view as an alternative, and each person able to pick their layout. While reviewing the mockup he also chose a light/dark switch for the **whole app**, not just the main page.

## What Daniel said (2026-12-03, in order)

1. "main page I want a similar UI as the previous maybe, can you show me a mockup of how we can make it look? more modern, but similar cards / table - user can change his layout"
2. "add the weather next to the cities"
3. "new trip should be much narrower, and just outside of the box, like it was before"
4. "perfect, that's it" (the mockup at that point)
7. On the phone preview: "the desktop page also should have a different menu on top, on both versions. cleaner table / card, and dark/light mode on the user pannel. We also had other menus before, fleet, files, etc. On mobile, remove the new trip button on the lateral, so we can maybe have the trip going full width instead of in a card/container."
8. "when more than 2 weeks, and less than 2 months, use weeks, more than or equal to 2 months, use months."

9. After approving, on the phone: "too much space here on top. menu on mobile doesnt need icons, have them side by side if they fit. Move trips next to the logo separated by a | add the toggles next to current & upcoming."

10. On the desktop: "do the same on the deskltop version, and the search bar next to current & upcoming, also a lot of wasted space here" (the space between the bar and the cards).
11. Shown that the old app's `OPENWEATHER_API_KEY` is still in Vercel, he chose **"OpenWeatherMap now, Open-Meteo later"**.
12. "no pills on buttons, cleaner", then "move search to the left", "as well as the table/list toggle".

The mockup at `design/dashboard/index.html` (phone preview: `design/dashboard/phone.html`) reflects points 1–10 and 12. It shows the later weather (Open-Meteo averages for far-off trips); see "Weather provider" for what step 1b shows.
5. Light/Dark switch: **whole app** (chosen over "main page only" and "drop the switch").
6. Build order 1–4 below, with the calendar left until after his RIC-DEC26 trip (13–18 Dec 2026): "sounds good".

## Goals

- The main page shows each trip as a card that follows the old app's card from top to bottom: coloured header with title and trip key, a time strip, dates, client, towns with nights, team and guests, and a footer with visits and comments. Look: the mockup's quiet style in Wolthers green (#2D5A47), not the old gold and beige.
- A **Cards / Table** switch. Each person's choice is remembered.
- **Weather** next to each town on the cards and in the table.
- A **narrow dashed "+" bar** for New trip, just outside the card grid on the left, as tall as a card (like the old app).
- A **Light / Dark** switch that every screen follows, delivered screen by screen (see "Build order").

## Non-goals (this job)

- Car and driver on the cards. The old cards had them; the rebuild doesn't record cars or drivers yet. Daniel was told; adding that is a separate job.
- Weather anywhere other than the main page (itinerary, email).
- Fantasy names on the calendar screen, the better supplier search and the supplier stats hover card. These are queued separately in the handoff. This job does show **client** names as `fantasy_name ?? name` on the main page, because that rule applies everywhere.
- A preference that follows a person across devices (see "Approaches").

## Anti-goals (would make this a failure even if it works)

- The page flashes the wrong theme or the wrong view on load.
- The calendar Daniel uses for RIC-DEC26 changes look or behaviour during 13–18 Dec.
- A weather outage or slow weather call breaks or blocks the main page.
- A screen that hasn't been converted yet becomes unreadable when someone switches theme (for example, dark text on a dark background).
- Commercial data (bags, rankings) appears on the main page. It's staff-only, but the page doesn't need that data, so it must not load it.

## Constraints

- Stack: Next 16.1, React 19.2, Tailwind 4 (`@theme` in `src/app/globals.css`), Inter via `next/font`, vitest. Keep files under ~2,000 lines.
- Pushing to `main` deploys production (Daniel is the only user, and that's fine). Before every push: `npx vitest run`, `npx tsc --noEmit`, `npm run build`.
- No database changes in this job. The shared Supabase project belongs to sys; Daniel applies all SQL himself.
- The main page is staff-only (it already redirects others to `/login`).
- PostgREST returns at most 1,000 rows per request. Plan items for many trips can pass that, so page those reads (`.range`) or limit them to the trips on screen.
- "Today" for a trip follows the clock where the trip is: `tripIsOver`, `todayIn` and `timeZoneAt` in `src/lib/trips/time-zone.ts`.

## Approaches

**Theme: how the colours switch.**
- **A. Named colours (picked).** Every colour the app uses gets a name: page, card, line, ink, brand and so on. `globals.css` defines the light and dark value of each name, and Tailwind classes use the names (`bg-card`, `text-ink`, `border-line`). A screen converts once and then works in both themes.
- B. Tailwind `dark:` on every element. Every colour is written twice, the two themes drift apart over time, and it doubles the styling on the calendar. Ruled out.
- C. Two separate stylesheets. Everything would be duplicated with nothing gained. Ruled out.

Claude saw one sensible way (A), and Daniel accepted the plan built on it.

**Remembering the choices.** *Claude's call; Daniel may overrule.*
- **Cookie (picked).** Two cookies, `trips_theme` (`light` or `dark`; absent means "follow the device") and `trips_view` (`cards` or `table`), each lasting one year. The server reads them, so the first paint is already right, and no database change is needed. Trade-off: each browser remembers its own choice, so Daniel's laptop and phone can differ.
- Saved on the person's profile. This follows a person across devices, but it needs a new trips-owned table (SQL for Daniel to paste). Worth doing later if per-device turns out to be annoying.
- localStorage. The page is rendered on the server, so it would flash the default first. Ruled out.

## Design

### 1. Theme foundation

- **Colour names.** Take the light and dark values from the mockup's CSS variables (`:root` and `body[data-theme="dark"]` in `design/dashboard/index.html`): `bg`, `card`, `line`, `line-strong`, `ink`, `ink-2`, `ink-3`, `brand`, `brand-deep`, `brand-tint`, `strip`, `strip-fill`, `strip-ink`, the four stage chip pairs (draft, sent, approved, confirmed: background and text), and the visit square colours (confirmed green, declined red). Define them as CSS variables in `globals.css`: light on `:root`, dark on `:root.dark`, and dark inside `@media (prefers-color-scheme: dark)` for `:root:not(.light)`. Expose them to Tailwind with `@theme inline { --color-card: var(--card); … }`.
- **First paint.** The root layout (`src/app/layout.tsx`) reads `trips_theme` with `cookies()` and puts `class="light"` or `class="dark"` on `<html>` (nothing when absent), plus a matching `color-scheme`. Pure CSS then picks the values. No script runs before paint, so nothing flashes.
- **The switch** lives in the user panel (section 2), not on the page. It has three buttons: Light, Dark and Auto. Auto follows the device's setting and is the default; it's what an absent cookie means. Clicking a button writes the cookie (Auto deletes it) and changes the class on `<html>` straight away, with no reload.
- **Body.** Replace the hard-coded `body { background: #1a1a1a; color: #f3f3f3 }` with the named colours.
- **Screens not converted yet must not break.** Any screen that relies on the body colours today has to pin its current look until its step converts it. The calendar already sets its own light background on `<main>` and the itinerary sets its own dark wrapper, but `/trips/new` relies on the dark body. Step 1 must find every such page (New trip, login, error and not-found pages) and either convert it or wrap it in its current colours.
- **Figures font.** The mockup sets keys, dates and counts in a monospace font (JetBrains Mono). Load it with `next/font` as the mono font. *Claude's call.*

### 2. App bar and user panel (staff screens)

One `AppBar` component, built in step 1 and added to each staff screen as it's converted. It's a full-width bar in Wolthers green (a deeper green in dark), sticky at the top, in place of the old app's floating green bar:
- **Left:** the off-white Wolthers logo (`public/images/logos/wolthers-logo-off-white.svg`); it works on the green bar in both themes. Clicking it goes to the main page.
- **Menu:** right after the logo, behind a thin vertical separator: Trips, Fleet, Companies and Files as plain words, without icons ("wolthers | Trips Fleet Companies Files"). The current section is white and bolder, with a 2px off-white line under it on the bar's bottom edge; the others are dimmer. There is no separate page-title row; the highlighted menu item names the page. What Fleet, Companies and Files open is settled at the end: Companies links to sys, Fleet and Files are greyed out for now.
- **Right:** the person's initials and first name. Clicking them opens the **user panel**: name and "Wolthers staff", **Appearance** (Light / Dark / Auto), Profile and Sign out. It closes on Escape or a click outside.
- **On phones:** the bar shows the logo, a thin vertical separator and the current section ("wolthers | Trips"), then a ☰ button. ☰ opens one full-width panel under the bar. First comes the menu as plain words without icons, side by side (wrapping only if they don't fit), with the current one bolder and underlined in green. Then comes the user panel.

**No pills on buttons** (Daniel: "no pills on buttons, cleaner"). No button gets a pill shape, a filled background or a boxed segmented control: not the menu, the ☰ menu, the user button, the Light / Dark / Auto switch, the Cards / Table switch, or Profile and Sign out. A chosen option is shown by full-strength text, a bolder weight and a 2px line under it (green in the page, off-white on the bar); hover only changes the text colour. Two exceptions stay as they are: the green "+ New trip" button and the round floating "+" on phones, which are actions, not options. Stage tags on the cards (Draft, Sent to client, Approved, Confirmed) are labels, not buttons, and keep their rounded tint.

Guests never see this bar. On the itinerary (step 3) they get only a Light / Dark / Auto switch, in the itinerary's own header.

**No title row.** The page starts right under the bar with the "Current & upcoming" heading. Its line holds, from left to right, all packed on the left (Daniel: "move search to the left, as well as the table/list toggle"):
- the heading and the trip count;
- the search box, right after the count (about 320px wide), which filters trips as you type by title, key, client names, towns and visit titles (host names). It runs in the browser, since the list is small;
- the icons-only Cards / Table switch, right after the search box: two bare icons, the chosen one green and underlined;
- only at the far right, a green "+ New trip" button, in Table view on desktop only. In Cards view the "+" bar does that job; on phones the floating "+" button does it.

On phones the search box takes its own full-width row just above that heading, and the switch sits right after the trip count. Keep the gaps tight; Daniel twice asked for less empty space at the top.

### 3. Main page (`src/app/page.tsx`)

**Data.** A new loader, e.g. `src/lib/trips/dashboard.ts`, reads, for all trips:
- `trips`: `access_code, title, start_date, end_date, stage, start_place`;
- `trip_clients` with `companies(name, fantasy_name)`;
- `trip_people`: role, plus the person's name from `user_profiles(full_name)`, `contacts(name)` or `guest_name`;
- `trip_plan_items`: only `trip_id, kind, day, town, lat, lng, distance_m, status, title, sort` (paged, see Constraints);
- the number of `trip_comments` per trip.

A **pure function** (unit-tested) turns each trip into a card model:
- **When:** ongoing ("Day 3 of 5"), upcoming, or completed, using the trip's own time zone. The strip fill is the share of days done. Upcoming wording (Daniel's rule):
  - 2 weeks or less: days ("Tomorrow", "In 10 days", "In 14 days");
  - more than 2 weeks and less than 2 months: whole weeks, rounded down ("In 6 weeks" for 46 days);
  - 2 months or more (by calendar, start ≥ today + 2 months): whole months, rounded down ("In 2 months").
  Rounding down is *Claude's call*.
- **Route:** the overnight towns in order, with the number of nights in each (count the `overnight` items per town, ordered by first day). Plus the total km from `drive` items.
- **Visits:** total, confirmed and declined, drawn as one small square each (green confirmed, red declined, grey waiting).
- **People:** staff initials as avatars, plus the guest count and first names.
- **Client:** `fantasy_name ?? name`; several clients are joined with commas.
- **Stage** chip and **comment** count.
- **Planned or not:** a trip with no visit or drive items shows "Route not planned yet · Plan route →", linking to its calendar. *Change from the mockup:* the mockup said "5 suppliers picked". The suppliers ticked in the calendar's panel live only in the browser until a route is planned, so the main page can't know about them. The card says just "Route not planned yet".

**Cards / Table switch.** Icons only (grid and list, with "Cards" and "Table" as tooltips), on the "Current & upcoming" line, on desktop and phones. That heading sits above both views, so the table has no "Current & upcoming" group row of its own; it keeps only its "Past" group row.

**Sections.** "Current & upcoming": ongoing trips first, then by start date. "Past": most recent first, greyed out until hovered. Both show every trip. *Claude's call; add "Show more" if the list gets long.*

**Cards view** follows the mockup:
- three columns on wide screens, two on medium, one on phones;
- on phones the cards run the full width of the screen: no side margins, rounded corners or side borders, separated by a thin gap. The table's rows do the same;
- clicking a card opens `/trips/[key]/calendar`, as the current page does;
- the key chip copies the key without opening the trip and briefly shows "Copied".

**Table view** follows the mockup. Its columns are Key, Trip (title over client and guests), Dates, When (a small bar and its words), Route (towns with weather), Visits, Team, Stage and Comments. Rows are grouped into upcoming and past. Clicking a header sorts by that column; dates sort by default. Below about 700px each row stacks into a small block, so no column is lost. *Claude's call.*

**The "+" bar** is in Cards view only:
- On wide screens it's 52px wide, sits 20px outside the grid's left edge, and matches the first card's height.
- Where there isn't room outside the content box (about ≤1360px wide), it steps inside, 40px wide, beside the cards, as the old app did on small screens.
- It's shown even when there are no upcoming trips.
- **Not on phones.** There, a round green "+" button floats at the bottom right (58px, thumb reach) in both views, so the trips can use the full width.

**Empty states.** "No upcoming trips" with the bar still there. Past is hidden when empty.

### 4. Weather on the main page

- Weather appears next to every overnight town, on the cards and in the table's Route column.
- **Within forecast range:** the forecast high and an icon for the first day in that town. Hovering shows each day there, with the high, the conditions and the chance of rain (e.g. "13–14 Dec: high 27°, partly cloudy (30% rain)"). The Route label says "· forecast".
- **Beyond forecast range:** nothing for now; the town shows without a temperature. **Later, with Open-Meteo:** the town's typical high for that month, marked "~" and set lighter, with the Route label reading "· Feb averages" (as in the mockup).
- Past trips and unplanned trips show no weather.
- **Icons:** map the provider's condition codes to six icons: sun, partly cloudy, cloud, showers, rain and storm. The mockup uses emoji, as the old app did.
- **Code shape:** keep it all in `src/lib/weather/`, with one small interface so the provider can be swapped: `forecast(lat, lng, days)` returns day weather or nothing, and `typicalHigh(lat, lng, month)` returns a number or nothing. Unit-test the code mapping and the choice between forecast and averages.
- **Caching:** forecasts for about 3 hours and averages for about 30 days. Round coordinates to 2 decimals so visits in the same town share a cache entry.
- **Failure:** each call gets a short timeout (about 2.5s). On any error or timeout, that town shows no weather and the page renders normally. Log the error once, not per town.
- The weather call runs on the server; no key reaches the browser.

### 5. Steps 2–4

- **Step 2: New trip** (`/trips/new`, `CreateTripForm`). Convert to the named colours and add the AppBar.
- **Step 3: Itinerary** (`ItineraryPage`, comments and route map, used by guests as well as staff). Convert to the named colours, so its light version uses the main page's quiet green palette. It does **not** use the old app's own light mode (white cards with emerald and gold in `TripActivities.tsx`). The layout of the ported old page stays; only the colours become named. Guests get the Light / Dark switch, defaulting to their device's setting. The overview email isn't themed and stays as it is. *Claude's call:* this is the page clients see, so **show Daniel a light and dark mockup before building**, and ship only after he approves. **Not before 19 Dec 2026:** guests and staff on the RIC-DEC26 trip read this page on their phones, and a phone in light mode would change look mid-trip.
- **Step 4: Calendar** (week grid, plan blocks, supplier and places panels, popovers, dialogs, drag states). Build a dark version. As with step 3, show Daniel a mockup of the dark calendar first. **Not before 19 Dec 2026.**

## Build order and shipping

Each step ships to production on its own, after the three checks pass. The AppBar ships in step 1 on the main page; the other screens get it in their own steps.
1. Theme foundation, AppBar and the new main page, plus pinning or converting every page that relies on the body colours (login, errors, New trip).
   - **1b. Weather** on the main page, with OpenWeatherMap (see "Weather provider"). *Claude's call:* step 1 may ship without it if the key turns out not to work. Cards and table then show towns and nights without temperatures until it does.
2. New trip (before or after the trip; it doesn't affect anyone on the road).
3. Itinerary: mockup first, then build, after 18 Dec.
4. Calendar: mockup first, then build, after 18 Dec.

## Weather provider (Daniel's answer)

**Now: OpenWeatherMap, with the key that already exists. Later: Open-Meteo's paid plan.**

- **The key:** `OPENWEATHER_API_KEY` is already in Vercel for all environments; the old app added it on 13 Sep 2025. Vercel flags it **"Needs Attention"**; Daniel should open it in Vercel to see why. Before building on it:
  - make one test call to confirm the key still works;
  - confirm it's in `.env.local` for local work. Ask Daniel; the env files can't be read from here;
  - check OpenWeatherMap's terms allow business use on the free plan. If they don't, tell Daniel before shipping.
- **What it gives:** the free 5-day / 3-hour forecast (`api.openweathermap.org/data/2.5/forecast`). Build each day's high from the 3-hour slots, take the chance of rain from `pop`, and map the condition codes to the six icons. The old app's route `wolthers-travel-app/src/app/api/weather/route.ts` shows how it called the API.
- **So:** weather appears only for town-days within the next 5 days. That means ongoing trips and the last days before a trip; anything further out shows the town without a temperature. Show the credit "Weather: OpenWeather".
- **Later: Open-Meteo paid** adds a forecast up to 16 days ahead plus the monthly averages ("~28°") shown in the mockup. The free plan is for non-commercial use only ([terms](https://open-meteo.com/en/terms), [pricing](https://open-meteo.com/en/pricing)). It's a fixed monthly fee, kept apart from the Google bill. Its key would go in `OPEN_METEO_API_KEY`, and paid customers call separate hosts (e.g. `customer-api.open-meteo.com`). The `src/lib/weather/` interface (`forecast`, `typicalHigh`) exists so this is a swap; with OpenWeatherMap, `typicalHigh` returns nothing.
- **Without a working key** the weather module returns nothing and the page shows no temperatures.

## Fleet, Companies and Files in the menu (answered 2026-12-03)

Daniel chose **"sys where it exists"**:
- **Companies** opens the sys Companies page (`https://sys.wolthers.com/companies`).
- **Fleet** is shown greyed out and can't be clicked. sys has no fleet page yet.
- **Files** is also shown greyed out. Daniel: Files means "trip documents, but also anything the exporters have shared during the meetings, pdf's, powerpoints, notes we have taken too." The sys Documents page (contract and shipment papers) is not that, so Files becomes a **trips-owned feature, as a separate job later**: files attached to a trip and to its meetings, including the notes taken there.
- Order: the main page (step 1) comes before the calendar fixes queued for RIC-DEC26.

## Left to the builder

The exact colour values beyond the mockup's, the spacing at each width, the sort details, the cache durations, the copy for empty and error states, and the component split. Follow `design/dashboard/index.html` wherever this document is silent.
