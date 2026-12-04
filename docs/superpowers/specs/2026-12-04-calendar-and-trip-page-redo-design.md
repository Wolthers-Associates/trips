# Calendar and trip page redo (piece 1 of 2)

**Date:** 2026-12-04 · **Status:** look approved by Daniel on 2026-12-04 ("perfect, design approved, as long as the header doesnt have many lines … And also - change activities to visits"). His answers to the builder check (2026-12-04, later) are written in below; this document still needs his approval.
**Approved mockup:** https://claude.ai/artifact/H3RzvwB5hkfvgzC96Hetz7 (a canvas, private to Daniel). Its source files are copied to [`design/calendar-redo/`](../../../design/calendar-redo/) (`Main.dc.html` is the calendar; `TripPage.dc.html` and `TripLive.dc.html` are the trip page; the others import those with a different theme or size). Its names, places and numbers are samples, not real data.
**Related:** handoff [`../handoffs/2026-12-03-calendar-redo-handoff.md`](../handoffs/2026-12-03-calendar-redo-handoff.md), theme spec [`2026-12-03-dashboard-and-themes-design.md`](2026-12-03-dashboard-and-themes-design.md), sign-in spec [`2026-12-03-sign-in-and-client-trips-design.md`](2026-12-03-sign-in-and-client-trips-design.md).
**Piece 2**, receipts into sys Finance, and **piece 3**, a note taker for visits (photos, voice memos, meeting recordings, then a trip report), are being designed separately and get their own specs. Piece 3 will make visit rows on the trip page open a visit screen for staff, so keep the visit row a single element that can later become a button.

## Why

Daniel plans and runs his RIC-DEC26 trip (Sun 13 – Fri 18 Dec 2026) on this calendar and trip page. He likes the calendar screen and its drag and drop ("change the screen; don't redesign it"), but on a laptop or iPad the hotel row at the bottom scrolls out of sight. Companies show their legal names, which he doesn't recognise at a glance: CARPEC sat at the top of the supplier list as "Cooperativa Agropecuária de C…", and his search for "carpec" looked like it found nothing. There is no way back to the main page, and only the main page has Light/Dark. During a trip, the trip page should show where you are in the trip.

## What Daniel said (2026-12-03 and 04, in order)

1. "redo the calendar, I want the footer fixed but tiny, I want the changes spoken about earlier, fantasy names, other companies, search bar, a back button" … "also darkmode option everywhere".
2. Asked when: "we want it all working now, before RIC-Dec26".
3. On the first mockup: "when we have a trip going on, it greys out past days, and scrolls automatically to today. Scrolling down leaves only the trip date and name on top, hiding wolthers logo and the dark/light mode toggle - for those with an account / email, show user name and menu. For wolthers staff, add a receipt button …" (the receipt button is piece 2).
4. "remove other companies, only ones registered in our system, if we want to add one, we + new company and register them there."
5. "The hover card - we add who will be hosting us from that company too." "hotels.com link can stay."
6. On the live calendar: "add a fixed footer, or make it fullscreen for laptops and ipad too - so the hotel on bottom is always visible."
7. On the trip page during a trip: "when scrolling, show the day we are at below the trip … fixed, so it shows the day we are looking and the rest below."
8. "perfect, design approved, as long as the header doesnt have many lines as it has here because of the text. And also - change activities to visits."
9. "add estimate hours drive too" (in the day header, next to the visit count), and "button of receipt can be just a circular receipt icon".
10. Builder-check answers: he holds the iPad **sideways**; if time runs short, the **trip page is a must** (anything else waits first); the search shows **any sys company**; hosts' names are shown to **everyone**; suppliers **outside the trip's country leave the suggestions**.

## Goals

- The calendar fills the window on laptops and iPads: the hotel row and the colour legend are always on screen.
- Companies show `fantasy_name ?? name` on every screen and in the overview email, read live from sys.
- The "add a supplier" search shows every registered sys company it matches, says when a match is already in the list, and offers "+ New company in sys".
- A way back to the main page from the calendar and (for anyone signed in) from the trip page.
- A staff-only hover card with the supplier's sales numbers and who hosts the visit. "Hosted by" is chosen per visit.
- A "Hotels.com" link on each hotel suggestion.
- Light / Dark / Auto on the calendar, New trip, the trip page and the trip error page.
- During a trip, the trip page greys past days, opens at today, keeps the day you're reading pinned under a slim trip bar, and counts **visits**, not activities.

## Non-goals (this job)

- Receipts, the Receipt button, and anything in sys Finance (piece 2).
- Creating companies or contacts inside trips. sys owns them; trips only links to sys.
- Changing how routes are picked (the open "routing rule" question in the handoff).
- A "Visited" label on past visits. The mockup showed one; nobody asked for it. Past rows are only greyed.
- Car and driver on the trip.

## Anti-goals (a failure even if it works)

- The calendar's Light look changes beyond what the mockup shows. Today's colours stay exactly.
- A guest whose phone is in dark mode sees any change on the trip page, other than the new header behaviour, sticky day headers, "visits" and "Hosted by".
- Sales numbers (bags, contracts, rankings) reach a client or a link visitor in any form, including the page's data. They're fetched only for staff.
- A host's email or phone reaches a client or a link visitor. Only the host's name is shown to them.
- After the resize, dragging a visit drops it at a different time from the one under the pointer.
- Anything deploys from Sun 13 to Fri 18 Dec.

## Constraints

- Stack: Next 16.1, React 19.2, Tailwind 4 (`@theme` in `src/app/globals.css`), @dnd-kit, vitest. Files stay under ~2,000 lines.
- The Supabase project is shared with sys. trips reads `companies`, `contacts` and `contracts` and never copies them. Daniel applies all SQL himself, pasted in chat; never run SQL against the database.
- Before every push to `main` (which deploys trips.wolthers.com): `npx vitest run`, `npx tsc --noEmit`, `npm run build`. Push `main` only, not the feature branch too.
- Everything in this job must be live and checked on the real site by **Thu 10 Dec**, so piece 2 can follow before 13 Dec.
- Server code uses the service role (`createAdminClient`); staff checks go through `getViewer()` / `requireStaff()`.
- "Today" for a trip follows the trip's clock: `todayIn(tripTimeZone(trip))` in `src/lib/trips/time-zone.ts`.

## Approaches

Daniel described outcomes and left the how to Claude. For each part there was one sensible way:

- **Theme:** the named-colour system the main page already uses (`--t-*` in `globals.css`, Tailwind classes such as `bg-card`). Tailwind `dark:` classes or a second stylesheet were ruled out by the theme spec, for the same reasons.
- **Fitting the calendar:** measure the hours area and set pixels-per-hour from it. Drawing blocks in percentages instead was ruled out: the drag maths (`PX_PER_MIN` in `DndCalendar.tsx`, `minutesAt` in `layout.ts`) converts pixels to minutes, and a measured scale keeps one source of truth.
- **Fantasy names:** read them live when a page or email is built, rather than rewriting the stored visit titles. A stored title goes stale the next time sys renames a company.
- **Hover numbers:** fetched on hover through a staff-only route, rather than sent with the page, so no client or guest can ever receive them.

## Design

### 1. Calendar layout (`/trips/KEY/calendar`)

Mockup: the **Calendar · laptop** and **Calendar · iPad** artboards.

- **Whole-window layout from 1024px wide** (Tailwind `lg`, where the side panel already moves beside the calendar today). Daniel holds his iPad sideways (about 1180px), so laptops and his iPad both get it. The page is exactly the window's height (`h-dvh`, flex column, nothing scrolls the page):
  1. **App bar** (`AppBar`, `current="trips"`), for anyone signed in. Its user panel holds the theme switch, as on the main page. A link visitor (not signed in) gets the trip page's green header instead: logo and Light / Dark / Auto switch.
  2. **Header line:** "← Trips" (to `/`), title, trip key, **Stage** select, dates · km · driving, then on the right "Rename key", "Itinerary view" and (staff) "Email overview". The Stage control moves here from its own row (`StageControl.tsx`), to give the hours more room. "Rename key" opens the same inline key form as today.
  3. **Body:** the calendar on the left, the side panel (hotels, suppliers) on the right at 268px. The side panel scrolls by itself.
  4. **Calendar:** the day names on top, the hours in the middle, the **hotel row** at the bottom, with a small bed icon in the hour column. Day names and hotel row never scroll away.
  5. **Legend:** a 24px bar at the very bottom of the window, small type (Visit, confirmed · Visit, awaiting supplier · Drive · Meal). Swatches get a thin border so the pale ones show; on the live site today they're almost invisible.
- **Hours fill the space.** A `ResizeObserver` on the hours area sets `pxPerHour = max(28, height / 15)` (06:00–21:00, `GRID` in `src/lib/planner/layout.ts`). Below 28px per hour the hours area scrolls inside, while day names and hotel row stay put. `blockBox`, `minutesAt`, the hour lines and `DndCalendar`'s drag maths all take the measured value. Today they use the constant `GRID.pxPerHour`. Blocks keep their 18px minimum height.
- **Under 1024px wide (phones, an iPad held upright):** today's behaviour. The page scrolls, 48px per hour, and the side panel stacks below the calendar.
- **Visit popover** (`VisitPopover.tsx`, fixed bottom-right) moves up so it never covers the legend.
- **Read-only calendar** (clients and link visitors, `WeekGrid` without editing) gets the same layout, without the side panel and staff controls.

### 2. Fantasy names everywhere

Rule: a company's display name is `fantasy_name` (trimmed, if not empty), otherwise `name`. Add one helper for it (e.g. `companyDisplayName` in `src/lib/companies/`) and use it everywhere below.

- **Visits:** `loadTripView` (`src/lib/trips/load.ts`) joins `companies(name, fantasy_name)` on plan items and, for a visit with a `company_id`, uses the display name as its title. The stored `title` is kept as the fallback when the company is gone. New visits store the display name as their title (`addVisit` in `src/app/trips/[key]/actions.ts` ~L177, the planner's `label` in `src/lib/planner/plan-trip.ts` ~L123), so stored titles agree going forward.
- Because the calendar blocks, trip page, popover, side panel's "in the plan" rows and the overview email (`src/lib/email/overview.ts`) all read the trip view, they all follow.
- **Clients and travellers' companies** in `loadTripView` (`trip_clients` → `companies(name)`, `trip_people` → `companies(name)`): display name.
- **Suggestions:** `trip_supplier_suggestions` returns `fantasy_name` too (database change, section 8); `suggestSuppliers` uses the display name.
- **Suggestions stay in the trip's country.** Daniel: leave out suppliers outside the trip's country (trading houses abroad such as Mitsui & Co. Tokyo or Sucafina S.A. showed up for RIC-DEC26). The search still finds them.
  - **The trip's country** is the country most of the trip's visits' companies have in sys; with no visit that has a country, Brazil. *Claude's call: trips has no country of its own (a `Place` is a label and coordinates).*
  - Countries are compared without case, accents or surrounding spaces, with "Brasil" and "BR" counted as "Brazil". A supplier with **no country** in sys stays in the list, since nothing says it's abroad.
- **Search results:** show the display name, with the legal name small under it when the two differ, so a search for part of the legal name still makes sense.
- Planner messages ("X: needs location", "X: didn't fit"): display name.

### 3. The supplier search

Mockup: the side panel of **Calendar · laptop**.

- Placeholder "+ Add a supplier". It still searches after 2 characters with a 250 ms pause.
- It searches **every company registered in sys** (role `any`, Wolthers itself excluded as today), not only sellers and exporters. Daniel confirmed this on 2026-12-04. Results are ordered by display name (database change, section 8).
- A match that is **already in the list** is no longer hidden. It shows "in the list ↑". Clicking it scrolls the side panel to that row and highlights it for a moment, without adding it twice. This was the "carpec found nothing" bug: `SupplierPanel.tsx` ~L108 dropped such matches without a word.
- The last line of the results, and the only line when nothing matches, is **"+ New company in sys ↗"**. It opens sys Companies (`https://sys.wolthers.com/companies`) in a new tab. After the company is registered there, searching again finds it.

### 4. Hosted by

- **Data:** a new column `trip_plan_items.host_contact_id` → `contacts(id)`, `on delete set null` (section 8).
- **Choosing:** the visit popover (`VisitPopover.tsx`) gets a "Hosted by" select: "No host yet", then the active contacts of that visit's company (from `contacts`, `is_active`, ordered by name, with the role in brackets when set). It's saved with the existing Save button, through a server action next to `setVisitStatusAction`.
- **Showing:**
  - **Hover card** (section 5): name and role.
  - **Trip page:** each visit's subline ends "· Hosted by João Silva", for everyone. This is the name only, never the email or phone. Daniel confirmed on 2026-12-04 that everyone sees it.
  - **Overview email:** the same "Hosted by João Silva" after the visit's town.
- `loadTripView` reads the host's name for every viewer, and the host's role only for staff.

### 5. Supplier hover card (staff only)

Mockup: the card beside the side panel in **Calendar · laptop**.

- **Where:** on hover or keyboard focus of a supplier row in the side panel, and of a visit block on the calendar. It appears after about 200 ms, beside the row or block, and closes when the pointer leaves or on Escape.
- **On touch screens (iPad), which have no hover:** each supplier row gets a small ⓘ button that opens the same card, and closes on a tap outside. Pressing the row itself still starts a drag. For a visit block, the card's content appears at the top of the visit popover, which a tap already opens. *Claude's call, from the builder check.*
- **What, top to bottom:**
  1. Display name, then the legal name and town.
  2. **Hosted by.** On a visit block, that visit's host. On a supplier row, the host of that company's visit on this trip, if one is planned. Otherwise "No host chosen yet".
  3. Four figures:
     - "2026, all clients": bags and contract count;
     - "2026, this client": bags and contract count, for the trip's client or clients;
     - "3 years, this client": bags;
     - "Last visit": month and year of the last confirmed visit, as the suggestions already work it out.
  4. Footer "Staff only · from sys contracts".
- **Data:** a new function `trip_supplier_stats(p_company_id uuid, p_client_ids uuid[])` (section 8) behind a staff-only route, e.g. `GET /api/suppliers/[id]/stats?trip=KEY`. It answers 403 to anyone else and works out the client ids from the trip on the server. The browser keeps each company's answer for as long as the page is open. "This year" is the current calendar year in São Paulo. Count contracts the way `trip_supplier_suggestions` does (the company as seller, the same tables and filters, cancelled contracts left out in both), so the numbers agree with the side panel.

### 6. Hotels.com link

- Each hotel suggestion in `PlacesPanel.tsx` gets a small "Hotels.com ↗" link on its right. It opens Hotels.com in a new tab, searching for that hotel by name and town, checking in on that night's date, checking out the next day, for the number of people on the trip (travellers plus staff). Daniel books there while signed in and earns One Key points as usual.
- Clicking the link doesn't choose the hotel. Choosing stays a click or drag on the row.

### 7. Light / Dark / Auto everywhere

- **Calendar** (`src/components/calendar/*`): replace every hard-coded hex with named colours. Add the names the calendar needs to the three blocks in `globals.css`: block fills and inks for visit, proposed visit (dashed line), declined visit, drive and meal; hour lines; and the drop highlight. **Light values are today's exact hex values**, read from `PlanBlock.tsx`, `WeekGrid.tsx`, `DndCalendar.tsx`, `CalendarPage.tsx`, `SupplierPanel.tsx`, `PlacesPanel.tsx` and `VisitPopover.tsx`. **Dark values** come from the mockup's Dark artboard (`design/calendar-redo/CalendarDark.dc.html` imports `Main.dc.html`; the palette is the `c` and `look` objects in Main's script). `globals.test.ts` keeps every light name paired with a dark one. Remove `data-pinned` from `CalendarPage`.
- **New trip** (`src/app/trips/new/page.tsx`, `src/components/create/CreateTripForm.tsx`): convert to named colours and add the `AppBar`, as on the main page. Remove `data-pinned`.
- **Trip error page** (`src/app/trips/[key]/error.tsx`): convert. Remove `data-pinned`.
- **Trip page** (`ItineraryPage.tsx`, `CommentsSection.tsx`, `RouteMap.tsx` if it has colours): its **dark look is today's look, unchanged**. Its **light look is new**, from the mockup's light trip page (`design/calendar-redo/TripPage.dc.html` with `theme="light"`; palette `p` in its script). Today's dark colours (`#212121`, `#1a1a1a`, emerald, the navy sub-bar, amber) differ from the app's dark names, so the trip page gets its own set of named colours (for example `--t-it-page`, `--t-it-card`, `--t-it-head`), whose dark values are exactly today's. Remove `data-pinned`.
- When every screen is converted, the `:root:has([data-pinned])` rule in `globals.css` (~L176–188) can go.
- Before shipping, take screenshots of each converted screen in Light and Dark, at laptop, iPad and phone sizes. Headless Chrome follows macOS dark mode, so pass `--blink-settings=preferredColorScheme=1` for Light.

### 8. Database change (one migration; Daniel pastes it)

`supabase/migrations/20261204_calendar_redo.sql`, given to Daniel in chat before the code that needs it ships:

1. `alter table public.trip_plan_items add column if not exists host_contact_id uuid references public.contacts(id) on delete set null;`
2. `trip_supplier_suggestions`: also return `fantasy_name`, and take a new `p_country text default null`. When it's given, keep only suppliers whose country matches it (compared as in section 2) or who have no country. The return type and arguments change, so `drop function` the old `(uuid[], date)` one, then `create function`. Same body and limits otherwise. Re-apply the `revoke execute … from public, anon, authenticated`.
3. `trip_search_companies`: order by `coalesce(nullif(trim(c.fantasy_name), ''), c.name)` instead of `c.name`. Otherwise unchanged; the client now calls it with role `any`.
4. New `trip_supplier_stats(p_company_id uuid, p_client_ids uuid[])`, `security definer`, `stable`, returning one row: `bags_year_all, contracts_year_all, bags_year_clients, contracts_year_clients, bags_3y_clients, last_visit`. Revoke execute from `public, anon, authenticated`, like the others.
5. `trip_supplier_suggestions` and `trip_supplier_stats` both leave out cancelled contracts (`status <> 'cancelled'`). A small helper, `trip_country_key(text)`, does the country comparison.

Code that reads `host_contact_id` or `fantasy_name` from these functions must not ship before Daniel confirms the migration ran.

### 9. Trip page header and the trip in progress

Mockups: **Trip page · link visitor** (dark), **Trip page · signed in** (light) and **Trip page · during the trip**.

- **Full header** (at the top of the page): the green bar with the logo, and "Trip Itinerary" in the middle on wider screens. On the right:
  - **anyone signed in** (staff or client): their name and a menu. It reuses the main page's `UserPanel` (Appearance, Profile for staff, Sign out). A client's name comes from `clientAccess`, as on the main page.
  - **a link visitor:** a Light / Dark / Auto switch, three icon buttons at least 44px tall, using `applyTheme` from `ThemeSwitch.tsx`. Auto is the default.
  - Under the bar is today's sub-bar: dates | title.
- **This changes a release-1 rule.** "A signed-in client sees trip pages exactly as a link visitor does" now covers the trip's **content** only. The header differs, at Daniel's request.
- **"← All trips"** above the trip key card, for anyone signed in. It goes to `/`.
- **Slim bar on scroll.** Once the full header has scrolled out of view, a 44px bar stays at the top with only "13 – 18 Dec | trip title" (no logo, no switch, no name). Scrolling back to the top brings the full header back.
- **Sticky day headers.** Each day card's header sticks just under the slim bar while you scroll through that day, and the next day's header pushes it up. The day cards lose `overflow-hidden`, which stops sticky from working.
- **Day headers are one line**, on a phone too:
  - a pill: "Day 2", or "Today";
  - the date, "Mon, 14 Dec";
  - the visit count: "· 1 visit", "· 3 visits" or "· No visits";
  - the day's estimated driving time: "· 5h 30 drive". This is the sum of that day's drive items' `durationS`, formatted like the calendar header's driving total (`formatDuration`), and left out on a day with no driving;
  - "Add Day to Calendar" becomes a 44px calendar icon button on the right, labelled "Add this day to your calendar", so the line fits on a phone. *Claude's call.*
- **Visits, not activities.** The count is visits only (`kind === "visit"`), not meals or other items. Daniel: "change activities to visits", then "add estimate hours drive too".
- **While the trip is running** (today between the start and end dates, in the trip's time zone):
  - **past days:** a grey header and greyed text in every row;
  - **today:** an amber header with the pill "Today";
  - **opening the page:** it scrolls to today's day card, placed just under the slim bar. It does that once, on the first load of the page, not after a refresh that restores a scroll position.
  - Before and after the trip, the page opens at the top as today.
- **Hosted by** in each visit's subline (section 4).
- Leave room bottom-right for piece 2's floating Receipt button, a 56px round button with only a receipt icon (Daniel: "button of receipt can be just a circular receipt icon"). Nothing else goes fixed in that corner.

## Build order and shipping

1. Hand Daniel the migration (section 8). He applies it and says so.
2. Calendar: layout and fit (1), names (2), search (3), Hosted by in the popover (4), hover card (5), Hotels.com (6), calendar colours (7).
3. Trip page: colours (7), header and the trip in progress (9), Hosted by (4).
4. New trip, then the trip error page (7).
5. **Ship in slices, each pushed to `main` on its own once it passes the checks.** There's no staging site, so whatever Daniel checks is already live.
   - **Slice A:** the migration, then the calendar (step 2). Staff-only screens; low risk.
   - **Slice B:** the trip page (step 3). **It must be live and checked by Daniel by Thu 10 Dec** (Daniel, 2026-12-04: "trip page is a must"). Guests see it, so screenshot it in Light and Dark on a phone and a laptop before pushing. A half-converted trip page must not go out.
   - **Slice C:** New trip and the trip error page (step 4).
   - **If time runs short, what waits until Sat 19 Dec, in this order:** the trip error page, then New trip. Anything beyond that goes back to Daniel before it's dropped.

## Left to the builder

- The exact Hotels.com URL and its parameters. It isn't officially documented; check it by opening the link.
- Whether sys Companies can open straight to its "new company" form from a URL. If it can, link there; otherwise link to the list.
- How the slim bar notices the full header has gone (an `IntersectionObserver` on a sentinel is the obvious way).
- The exact minimum of 28px per hour, if blocks turn out too cramped on an iPad.
- Splitting files: `DndCalendar.tsx`, `ItineraryPage.tsx` and `SupplierPanel.tsx` grow. Split by part, and keep every file under ~2,000 lines.

## Claude's calls, for Daniel to check

1. ~~The search shows any registered sys company, not only sellers and exporters.~~ Confirmed by Daniel.
2. ~~"Hosted by" (name only) is shown to guests on the trip page and in the overview email.~~ Confirmed by Daniel.
3. Link visitors' theme switch starts on Auto (follow the phone).
4. Past visits are only greyed: no "Visited" label.
5. On the calendar, Stage moved into the header line, and "Rename key" moved to the right of it.
6. Link visitors on the calendar get the trip page's green header instead of the app bar.
7. "Add Day to Calendar" on the trip page becomes an icon button, so a day header fits on one line on a phone.
8. "Estimate hours drive" is read as each day's driving time in the trip page's day header.
9. On an iPad, the hover card opens from an ⓘ button on supplier rows, and its content sits in the visit popover for visit blocks.
10. Shipping in three slices: calendar, trip page, then New trip and the error page.
11. The trip's country, for the suggestions, is the country most of its visits' companies have in sys, else Brazil. Suppliers with no country stay in.
12. Cancelled contracts (`contracts.status = 'cancelled'`) no longer count, in the suggestions or the hover card. Today's suggestions counted them.

## Questions for Daniel from the builder check (answered 2026-12-04)

1. **The iPad:** he holds it sideways. The whole-window layout starts at 1024px; the side panel doesn't fold away.
2. **If time runs short:** the trip page is a must. The trip error page waits first, then New trip.
3. **Calls 1 and 2:** both confirmed. Search shows any sys company; hosts' names are shown to everyone, name only.
4. **Not from the builder check, asked the same day:** suppliers outside the trip's country leave the suggestions (section 2).
