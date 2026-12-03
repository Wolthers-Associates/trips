# Main page and light/dark, step 1: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the bare dark trip list at `/` with the approved main page (trip cards or a table, search, the green app bar with a user panel) and lay the light/dark foundation that every screen will use, without changing how any other screen looks today.

**Architecture:** Colours become named tokens (`--t-*` CSS variables) in `globals.css`, with light values on `:root`, dark on `:root.dark` and in a `prefers-color-scheme` block for Auto, exposed to Tailwind through `@theme inline`. The root layout reads the `trips_theme` cookie and puts `light`/`dark` on `<html>`, so the first paint is right with no script. The main page is a server component that loads every trip with one paged loader, turns each into a plain `TripCard` model through pure, unit-tested functions, and hands the models to a client `Dashboard` that does search, the Cards/Table switch (cookie `trips_view`) and table sorting in the browser.

**Tech Stack:** Next 16.1 (app router, `cookies()`), React 19.2, Tailwind 4 (`@theme inline`), `next/font` (Inter, JetBrains Mono), Supabase admin client, vitest + Testing Library (jsdom).

**Spec:** [`../specs/2026-12-03-dashboard-and-themes-design.md`](../specs/2026-12-03-dashboard-and-themes-design.md). **Mockup (follow it wherever this plan is silent):** [`../../../design/dashboard/index.html`](../../../design/dashboard/index.html), phone preview `design/dashboard/phone.html`.

## Global Constraints

- Step 1 only. Weather is step 1b (a separate plan); build nothing in `src/lib/weather/` here. The `RouteStop` model carries `days`, `lat` and `lng` so 1b can attach weather without changing it.
- No database changes; no SQL.
- The calendar (`src/components/calendar/**`) and itinerary (`src/components/itinerary/**`) must look and behave exactly as today. The only change allowed in them is adding `[color-scheme:light]` to their outer wrapper (Task 1). Daniel's trip RIC-DEC26 runs 13–18 Dec 2026.
- Cookies: `trips_theme` = `light` | `dark` (absent = Auto); `trips_view` = `cards` | `table` (absent = cards). `Path=/; Max-Age=31536000; SameSite=Lax`.
- Company names are `fantasy_name ?? name`, treating a blank `fantasy_name` as missing.
- No pills on buttons: the menu, ☰ menu, user button, Light/Dark/Auto, Cards/Table, Profile and Sign out have no pill shape, filled background or boxed segmented control. The chosen option is full-strength text, `font-semibold`, with a 2px line under it (`box-shadow: inset 0 -2px 0 …`): `--t-accent` in the page, `--t-on-bar` on the bar. Hover changes only the text colour. Exceptions: the green "+ New trip" button and the round floating "+". Stage chips keep their rounded tint.
- Menu: Trips → `/`; Companies → `https://sys.wolthers.com/companies` (same tab); Fleet and Files are greyed out, not links, `title="Coming soon"`. Profile → `https://sys.wolthers.com/settings` (sys opens its Profile tab there). Sign out → `POST /auth/signout`.
- Countdown wording: ≤14 days → days ("Tomorrow", "In 10 days"); >14 days and before today + 2 calendar months → whole weeks, rounded down ("In 6 weeks"); start ≥ today + 2 calendar months → whole months, rounded down ("In 2 months").
- Breakpoints from the mockup: phone ≤600px; table rows stack and the grid has one column ≤700px; two columns ≤1050px; the "+" bar steps inside ≤1360px. Use Tailwind arbitrary variants (`max-[600px]:` etc.).
- Commercial data (bags, rankings, `status_note`, `notes`) is never selected by the main page.
- Before any push: `npx vitest run`, `npx tsc --noEmit`, `npm run build` all pass. **Ask Daniel before pushing to `main`** (it deploys production).
- Files stay well under ~2,000 lines; each new component file should be a few hundred lines at most.

## Review Focus

1. **A screen not yet converted is opened in Light (or Auto on a light device).** `/trips/new`, `/login`, the calendar, the itinerary and the trip error page must look exactly as they do today. Pinned in Task 1; checked in Task 7's screenshots.
2. **Diacritics and case in search.** Typing "guaxupe" or "COOXUPE" must find "Guaxupé" and "Cooxupé"; several words must all match. Test in Task 2.
3. **More than 1,000 plan items or comments.** PostgREST returns at most 1,000 rows per request, so a silent cut would drop towns and visits from older trips. Test in Task 3 (1,205 items).
4. **Countdown edges.** The month boundary (31 Dec + 2 months = 28 Feb), a trip starting today, and a trip ending today (still ongoing until the day ends where the trip is). Tests in Task 2.
5. **The database read fails.** The page must show an error with "Try again", not "No upcoming trips". The loader throws; `src/app/error.tsx` catches it (Task 5).

---

### Task 1: Theme foundation, preference cookies and pinned screens

**Files:**
- Create: `src/lib/prefs.ts`, `src/lib/prefs.test.ts`, `src/app/globals.test.ts`
- Modify: `src/app/globals.css` (all 11 lines), `src/app/layout.tsx` (all 18 lines), `src/app/login/page.tsx:27`, `src/app/trips/new/page.tsx:11-18`, `src/components/calendar/CalendarPage.tsx:19`, `src/components/itinerary/ItineraryPage.tsx:137`

**Interfaces:**
- Produces (`src/lib/prefs.ts`, client-safe, no `server-only`):
  - `THEME_COOKIE = "trips_theme"`, `VIEW_COOKIE = "trips_view"`
  - `type ThemePref = "light" | "dark" | "auto"`, `type ViewPref = "cards" | "table"`
  - `parseTheme(value: string | undefined): ThemePref`: `"light"`/`"dark"` pass through, anything else is `"auto"`
  - `parseView(value: string | undefined): ViewPref`: `"table"` passes through, anything else is `"cards"`
  - `prefCookie(name: string, value: string | null): string`: the `document.cookie` string; `null` expires it
- Produces (Tailwind utilities from `globals.css`): `bg-page`, `bg-card`, `border-line`, `border-line-strong`, `text-ink`, `text-ink-2`, `text-ink-3`, `bg-brand`, `bg-brand-deep`, `bg-brand-tint`, `text-accent`, `bg-bar`, `text-on-bar`, `bg-head`, `border-dot`, `bg-strip`, `bg-strip-fill`, `text-strip-ink`, `bg-draft`/`text-draft-ink`, `bg-sent`/`text-sent-ink`, `bg-approved`/`text-approved-ink`, `bg-confirmed`/`text-confirmed-ink`, `bg-ok`, `bg-no`, `shadow-card`, `shadow-card-hover`, `font-figures`.

- [ ] **Step 1: Write the failing tests**

`src/lib/prefs.test.ts`:

```ts
expect(parseTheme("dark")).toBe("dark");
expect(parseTheme("light")).toBe("light");
expect(parseTheme(undefined)).toBe("auto");
expect(parseTheme("purple")).toBe("auto");
expect(parseView("table")).toBe("table");
expect(parseView(undefined)).toBe("cards");
expect(parseView("grid")).toBe("cards");
expect(prefCookie("trips_view", "table")).toBe("trips_view=table; Path=/; Max-Age=31536000; SameSite=Lax");
expect(prefCookie("trips_theme", null)).toBe("trips_theme=; Path=/; Max-Age=0; SameSite=Lax");
```

`src/app/globals.test.ts` reads `src/app/globals.css` with `fs.readFileSync` and checks the dark values never drift apart:
- `it("declares the same dark values for Dark and for Auto on a dark device")`: the declarations inside `:root.dark { … }` equal those inside `@media (prefers-color-scheme: dark) { :root:not(.light) { … } }` (compare as sorted arrays of trimmed `--t-…: …` lines).
- `it("gives every light token a dark value")`: every `--t-*` name declared in the plain `:root { … }` block also appears in `:root.dark`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/prefs.test.ts src/app/globals.test.ts`
Expected: FAIL (module `./prefs` not found; `:root.dark` block not found).

- [ ] **Step 3: Implement `src/lib/prefs.ts`**

- [ ] **Step 4: Rewrite `src/app/globals.css`**

Raw variables are prefixed `--t-` so they can't collide with Tailwind's own. Values come from the mockup's `:root` and `body[data-theme="dark"]`, plus the mockup's dark-only literals (`#8cc5a9`, `#1d3d30`, `#6fb390`) turned into tokens:

| Token (`--t-…` / utility) | Light | Dark |
|---|---|---|
| `page` | `#f4f5f4` | `#161716` |
| `card` | `#ffffff` | `#1f2120` |
| `line` | `#e4e6e4` | `#2c2f2d` |
| `line-strong` | `#cfd3d0` | `#3a3e3b` |
| `ink` | `#1b1d1c` | `#eef0ee` |
| `ink-2` | `#4a4f4c` | `#b9bfbb` |
| `ink-3` | `#7b817d` | `#868d89` |
| `brand` | `#2D5A47` | `#2D5A47` |
| `brand-deep` | `#234a3a` | `#234a3a` |
| `brand-tint` | `#e3ede8` | `#22352d` |
| `accent` (green text and underlines in the page) | `#2D5A47` | `#8cc5a9` |
| `bar` | `#2D5A47` | `#15291f` |
| `on-bar` | `#f8f5eb` | `#f8f5eb` |
| `head` (card header) | `#2D5A47` | `#1d3d30` |
| `dot` (route dot ring) | `#2D5A47` | `#6fb390` |
| `strip` / `strip-fill` / `strip-ink` | `#dfe8e3` / `#2D5A47` / `#1b3a2e` | `#253029` / `#3d7a60` / `#dfeee6` |
| `draft` / `draft-ink` | `#eceeed` / `#4a4f4c` | `#2a2d2b` / `#b9bfbb` |
| `sent` / `sent-ink` | `#e4ebf5` / `#2a4a7a` | `#1f2b3d` / `#a9c2e8` |
| `approved` / `approved-ink` | `#f3ecdc` / `#7a5a1c` | `#33291a` / `#e2c48a` |
| `confirmed` / `confirmed-ink` | `#e3ede8` / `#234a3a` | `#20342b` / `#a6d6bd` |
| `ok` / `no` (visit squares) | `#3d8a62` / `#c0574c` | same |
| `shadow` | `0 1px 2px rgb(0 0 0 / .04), 0 8px 24px -16px rgb(0 0 0 / .18)` | `0 1px 2px rgb(0 0 0 / .3)` |
| `shadow-hover` | `0 2px 4px rgb(0 0 0 / .05), 0 18px 36px -18px rgb(0 0 0 / .28)` | `0 18px 36px -18px rgb(0 0 0 / .7)` |

Structure: `:root { light values; color-scheme: light }`, `:root.dark { dark values; color-scheme: dark }`, `@media (prefers-color-scheme: dark) { :root:not(.light) { dark values; color-scheme: dark } }`. Then `@theme inline { --color-page: var(--t-page); … --shadow-card: var(--t-shadow); --shadow-card-hover: var(--t-shadow-hover); }`. Keep `@theme { --font-sans: var(--font-inter), system-ui, sans-serif; --font-figures: var(--font-jetbrains), ui-monospace, monospace; }`. Replace the `body` rule with `body { background: var(--t-page); color: var(--t-ink); }`.

Don't redefine `--font-mono`: the calendar and New trip use `font-mono`, and they must not change font in step 1.

- [ ] **Step 5: Update `src/app/layout.tsx`**

Make `RootLayout` `async`. Read `parseTheme((await cookies()).get(THEME_COOKIE)?.value)`, and add the theme to `<html>`'s `className` when it isn't `"auto"`. Load `JetBrains_Mono` from `next/font/google` (`subsets: ["latin"], weight: "500", variable: "--font-jetbrains"`) and add its `.variable` to `<html>`. Reading cookies here makes every page dynamic. That's fine: the staff pages already are.

- [ ] **Step 6: Pin the screens that aren't converted yet**

Each keeps its current colours whatever the theme is:
- `src/app/trips/new/page.tsx`: wrap the `<main>` in `<div className="min-h-screen bg-[#1a1a1a] text-[#f3f3f3] [color-scheme:light]">`.
- `src/app/login/page.tsx:27`: add `bg-[#1a1a1a] text-[#f3f3f3] [color-scheme:light]` to the `<main>`.
- `src/components/calendar/CalendarPage.tsx:19` and `src/components/itinerary/ItineraryPage.tsx:137`: add only `[color-scheme:light]` to the outer element. They already set their own background and text colour. Today the whole app renders with the browser's default (light) colour scheme, and this keeps their form controls and scrollbars as they are.
- `src/app/trips/[key]/error.tsx` already sets `bg-[#212121] text-white`: no change.
- Don't pin the old `/` list: Task 5 replaces it. It will look wrong in Light until then, and nothing ships between tasks.

- [ ] **Step 7: Run the tests and the type check**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all tests pass (the 121 existing plus the new ones), no type errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/prefs.ts src/lib/prefs.test.ts src/app/globals.css src/app/globals.test.ts src/app/layout.tsx src/app/login/page.tsx src/app/trips/new/page.tsx src/components/calendar/CalendarPage.tsx src/components/itinerary/ItineraryPage.tsx
git commit -m "feat(theme): colour tokens, theme cookie on <html>, pin unconverted screens"
```

---

### Task 2: The trip card model (pure functions)

**Files:**
- Create: `src/lib/trips/dashboard-model.ts`, `src/lib/trips/dashboard-model.test.ts`, `src/test/dashboard-fixture.ts`
- Modify: `src/lib/trips/format.ts` (add `formatDateRange`), `src/lib/trips/format.test.ts`

**Interfaces:**
- Consumes: `tripDays` (`format.ts:38`), `tripTimeZone` and `todayIn` (`time-zone.ts:16,22`), `TripStage`, `Place`, `VisitStatus` (`types.ts`).
- Produces (`src/lib/trips/dashboard-model.ts`, client-safe):

```ts
export interface DashboardItem { kind: "visit" | "drive" | "overnight"; day: string; title: string; town: string | null; lat: number | null; lng: number | null; distanceM: number | null; status: VisitStatus | null }
export interface DashboardTrip { key: string; title: string; startDate: string; endDate: string; stage: TripStage; startPlace: Place | null; clients: string[]; staff: string[]; guests: string[]; items: DashboardItem[]; comments: number }
export type When = { phase: "ongoing" | "upcoming" | "past"; label: string; fill: number };
export interface RouteStop { town: string; nights: number; days: string[]; lat: number | null; lng: number | null }
export interface TripCard {
  key: string; title: string; startDate: string; endDate: string;
  dates: string; shortDates: string; dayCount: number; stage: TripStage;
  client: string; when: When; route: RouteStop[]; driveM: number; planned: boolean;
  visits: { total: number; confirmed: number; declined: number; label: string };
  staff: { name: string; initials: string }[];
  guests: { count: number; label: string };
  comments: number; search: string;
}
export type SortColumn = "key" | "trip" | "dates" | "when" | "route" | "visits" | "team" | "stage" | "comments";
export function describeWhen(startDate: string, endDate: string, today: string): When;
export function toTripCard(trip: DashboardTrip, now: Date): TripCard;
export function splitCards(cards: TripCard[]): { current: TripCard[]; past: TripCard[] };
export function matchesSearch(card: TripCard, query: string): boolean;
export function sortCards(cards: TripCard[], column: SortColumn, dir: "asc" | "desc"): TripCard[];
export function initials(name: string): string;
```

- `format.ts`: `formatDateRange(start: string, end: string, withYear = true): string`.
- `src/test/dashboard-fixture.ts`: `dashboardTrip(overrides?: Partial<DashboardTrip>): DashboardTrip` (Joh Joh, 13–18 Dec 2026, start Santos; overnights Guaxupé 13 and 14 Dec, Varginha 15, Carmo de Minas 16 and 17; six visits, four confirmed; two drives totalling 1,140,000 m) and `sampleCards(now: Date): TripCard[]`, which builds the mockup's six trips (SWC-DEC26 ongoing, JOH-DEC26, NRD-JAN27 unplanned, BHC-FEB27 with one declined, JOH-SEP26 and FWS-AUG26 past). Tests and Task 7's preview page share these.

- [ ] **Step 1: Write the failing tests**

`format.test.ts`, `formatDateRange`:
```ts
expect(formatDateRange("2026-12-01", "2026-12-05")).toBe("1 – 5 Dec 2026");
expect(formatDateRange("2026-11-28", "2026-12-02")).toBe("28 Nov – 2 Dec 2026");
expect(formatDateRange("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 – 3 Jan 2027");
expect(formatDateRange("2026-12-01", "2026-12-05", false)).toBe("1 – 5 Dec");
expect(formatDateRange("2026-12-28", "2027-01-03", false)).toBe("28 Dec – 3 Jan");
expect(formatDateRange("2026-12-04", "2026-12-04")).toBe("4 Dec 2026");
```

`dashboard-model.test.ts`:

`describeWhen` with today `"2026-12-03"` unless stated:
```ts
expect(describeWhen("2026-12-04", "2026-12-06", T)).toEqual({ phase: "upcoming", label: "Tomorrow", fill: 0 });
expect(describeWhen("2026-12-13", "2026-12-18", T).label).toBe("In 10 days");
expect(describeWhen("2026-12-17", "2026-12-18", T).label).toBe("In 14 days");
expect(describeWhen("2026-12-18", "2026-12-19", T).label).toBe("In 2 weeks");
expect(describeWhen("2027-01-18", "2027-01-22", T).label).toBe("In 6 weeks");
expect(describeWhen("2027-02-02", "2027-02-05", T).label).toBe("In 8 weeks");
expect(describeWhen("2027-02-03", "2027-02-05", T).label).toBe("In 2 months");
expect(describeWhen("2027-02-08", "2027-02-12", T).label).toBe("In 2 months");
expect(describeWhen("2027-02-28", "2027-03-02", "2026-12-31").label).toBe("In 2 months");
expect(describeWhen("2027-02-27", "2027-03-02", "2026-12-31").label).toBe("In 8 weeks");
expect(describeWhen("2026-12-01", "2026-12-05", T)).toEqual({ phase: "ongoing", label: "Day 3 of 5", fill: 0.6 });
expect(describeWhen("2026-12-03", "2026-12-05", T).label).toBe("Day 1 of 3");
expect(describeWhen("2026-11-29", "2026-12-03", T).phase).toBe("ongoing");
expect(describeWhen("2026-11-28", "2026-12-02", T)).toEqual({ phase: "past", label: "Completed", fill: 1 });
```

`toTripCard(dashboardTrip(), new Date("2026-12-03T12:00:00Z"))`:
- `route` is `[{ town: "Guaxupé", nights: 2 }, { town: "Varginha", nights: 1 }, { town: "Carmo de Minas", nights: 2 }]` (check with `toMatchObject`), and Guaxupé's `days` is `["2026-12-13", "2026-12-14"]`.
- An overnight with `town: null` and title `"Overnight · Santos"` counts as "Santos".
- Two overnights on the same day in the same town (two groups) count as one night.
- `driveM` is `1_140_000`; `planned` is `true`; `dates` is `"13 – 18 Dec 2026"`; `shortDates` is `"13 – 18 Dec"`; `dayCount` is `6`.
- `visits` is `{ total: 6, confirmed: 4, declined: 0, label: "4/6 confirmed" }`. With one declined out of five, two confirmed: `"2/5 · 1 declined"`. With no visits: `"No visits yet"`. For a past trip: `"7 visits"`, and `"1 visit"` for one.
- `guests.label`: `["Thomas Smith", "Roger Brown"]` gives `"2 guests · Thomas, Roger"`; one guest gives `"1 guest · Kate"`; four gives `"4 guests"` (names shown only up to three); none gives `"No guests"`.
- `client`: `["Swiss Coffee Co.", "Joh Joh"]` gives `"Swiss Coffee Co., Joh Joh"`; none gives `""`.
- `staff[0]` is `{ name: "Daniel Wolthers", initials: "DW" }`. `initials("Roger")` is `"R"`; `initials("ana maria souza")` is `"AS"`.
- A trip with only `overnight` items (no visit, no drive) has `planned: false`.
- The phase comes from the trip's own time zone: a trip in Amsterdam (`startPlace` 52.37, 4.9) that ends `"2026-10-26"` is `"past"` at `new Date("2026-10-27T01:30:00Z")`, and the same trip starting in Santos is still `"ongoing"`.

`matchesSearch` (on the card above, whose visits include the title "Cooxupé"):
```ts
expect(matchesSearch(card, "")).toBe(true);
expect(matchesSearch(card, "   ")).toBe(true);
expect(matchesSearch(card, "guaxupe")).toBe(true);
expect(matchesSearch(card, "COOXUPE")).toBe(true);
expect(matchesSearch(card, "joh-dec")).toBe(true);
expect(matchesSearch(card, "joh varginha")).toBe(true);
expect(matchesSearch(card, "joh franca")).toBe(false);
```

`splitCards`: ongoing first, then upcoming by start date; past by end date, most recent first.

`sortCards`: `"stage"` orders draft < sent < approved < confirmed; `"comments"` with `"desc"` puts the most comments first; `"dates"` sorts by `startDate`; ties keep their input order.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/trips/format.test.ts src/lib/trips/dashboard-model.test.ts`
Expected: FAIL (`formatDateRange` and `./dashboard-model` don't exist).

- [ ] **Step 3: Implement `formatDateRange` in `format.ts`, using the same UTC date helper the file already uses**

- [ ] **Step 4: Implement `dashboard-model.ts`**

- `describeWhen`: `today` comes from `toTripCard`. A trip is past when `endDate < today`, ongoing when `startDate <= today <= endDate`; otherwise it's upcoming. Ongoing: day N = days from start to today + 1, M = `tripDays(start, end).length`, `fill = N / M`. Upcoming: `days` = whole days from today to start. 1 → "Tomorrow"; ≤14 → "In N days"; otherwise, if `startDate >= addMonths(today, 2)`, count whole calendar months with `addMonths(today, m) <= startDate` and say "In m months"; else "In ⌊days/7⌋ weeks". `addMonths` clamps to the last day of the month, so 31 Dec + 2 months is 28 Feb.
- `toTripCard`: `today = todayIn(tripTimeZone({ startPlace, items: items mapped to { place: lat and lng set ? { label: "", lat, lng } : null } }), now)`. The route takes the overnight items. Its town is `item.town ?? item.title.replace(/^Overnight · /, "")`. Drop duplicate (day, town) pairs, group by town in order of first day, and take `lat`/`lng` from that town's first overnight. `search` joins the title, key, client, route towns and visit titles, lowercased with accents stripped (`normalize("NFD").replace(/\p{Diacritic}/gu, "")`).
- `matchesSearch`: normalise the query the same way, split it on whitespace, and require every word to appear in `card.search`.

- [ ] **Step 5: Run the tests and make sure they pass**

Run: `npx vitest run src/lib/trips/format.test.ts src/lib/trips/dashboard-model.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/trips/format.ts src/lib/trips/format.test.ts src/lib/trips/dashboard-model.ts src/lib/trips/dashboard-model.test.ts src/test/dashboard-fixture.ts
git commit -m "feat(dashboard): trip card model, countdown wording and date ranges"
```

---

### Task 3: Load every trip for the main page

**Files:**
- Create: `src/lib/trips/dashboard.ts`, `src/lib/trips/dashboard.test.ts`
- Modify: `src/test/fake-admin.ts` (add `range`)

**Interfaces:**
- Consumes: `DashboardTrip`, `DashboardItem` (Task 2), `createAdminClient` (`src/lib/supabase/admin.ts`).
- Produces: `loadDashboard(): Promise<DashboardTrip[]>` (`import "server-only"`). It throws on any query error. `fakeAdmin(...)` builders gain `range(from: number, to: number)`, which slices the matched rows like `limit`.

- [ ] **Step 1: Write the failing test**

`dashboard.test.ts`, with the same `vi.hoisted` / `vi.mock("@/lib/supabase/admin")` pattern as `load.test.ts`:
- `it("shows clients by their trade name")`: `trip_clients` rows embed `companies: { name: "Swiss Coffee Company Ltda", fantasy_name: "Swiss Coffee Co." }` and `{ name: "Joh Joh Kaffee GmbH", fantasy_name: "" }`. `clients` equals `["Swiss Coffee Co.", "Joh Joh Kaffee GmbH"]`.
- `it("splits people into staff and guests")`: a `role: "staff"` row with `user_profiles.full_name` "Daniel Wolthers", a traveller with `contacts.name` "Roger Brown", and a traveller with only `guest_name` "Kate". `staff` is `["Daniel Wolthers"]` and `guests` is `["Roger Brown", "Kate"]`.
- `it("reads every plan item past the 1,000-row cap")`: seed 1,205 `trip_plan_items` (kind `visit`) for one trip. That trip's `items` has length 1,205.
- `it("keeps only visits, drives and overnights")`: a `meal` item is not in `items`.
- `it("counts comments per trip")`: three `trip_comments` for t1 and none for t2 give `comments` 3 and 0.
- `it("throws when a read fails")`: `fakeAdmin(tables, {}, { "trips:select": "boom" })` makes `loadDashboard()` reject. The fake's `failures` map is keyed `table:op`, and it already supports `"select"`.

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run src/lib/trips/dashboard.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `loadDashboard` and the fake's `range`**

Read in parallel. Every read goes through one private helper, `readAll(query: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>)`, which calls `.range(from, from + 999)` until a page comes back with fewer than 1,000 rows and throws on `error`. Each query is ordered on a unique key so the pages are stable:
- `trips`: `id, access_code, title, start_date, end_date, stage, start_place`, ordered by `id`.
- `trip_clients`: `trip_id, companies(name, fantasy_name)`, ordered by `trip_id`, then `company_id`.
- `trip_people`: `id, trip_id, role, sort, guest_name, user_profiles(full_name), contacts(name)`, ordered by `id`. Sort by `sort` in memory, as `load.ts` orders by it.
- `trip_plan_items`: `id, trip_id, kind, day, town, lat, lng, distance_m, status, title`, with `.in("kind", ["visit", "drive", "overnight"])`, ordered by `id`.
- `trip_comments`: `id, trip_id`, ordered by `id`.

Map `start_place` with the same rule as `toPlace` in `load.ts:20`; export that function from `load.ts` rather than copying it. Client name: `c.companies?.fantasy_name?.trim() || c.companies?.name || ""`, dropping empty strings. Person name: `user_profiles?.full_name ?? contacts?.name ?? guest_name ?? "Guest"`.

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npx vitest run src/lib/trips/`
Expected: PASS, including the existing `load.test.ts`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/trips/dashboard.ts src/lib/trips/dashboard.test.ts src/lib/trips/load.ts src/test/fake-admin.ts
git commit -m "feat(dashboard): paged loader for all trips, clients by trade name"
```

---

### Task 4: App bar, user panel and theme switch

**Files:**
- Create: `src/components/shell/menu.ts`, `src/components/shell/AppBar.tsx`, `src/components/shell/UserPanel.tsx`, `src/components/shell/ThemeSwitch.tsx`, `src/components/shell/AppBar.test.tsx`

**Interfaces:**
- Consumes: `ThemePref`, `THEME_COOKIE`, `prefCookie` (Task 1); `initials(name: string): string` (Task 2).
- Produces:
  - `menu.ts`: `type MenuId = "trips" | "fleet" | "companies" | "files"`; `MENU: { id: MenuId; label: string; href: string | null }[]` = Trips `/`, Fleet `null`, Companies `https://sys.wolthers.com/companies`, Files `null`; `PROFILE_URL = "https://sys.wolthers.com/settings"`.
  - `AppBar` (default export, `"use client"`): `{ current: MenuId; name: string; theme: ThemePref }`.
  - `ThemeSwitch` (default export, `"use client"`): `{ initial: ThemePref }`. A click applies the theme at once: it removes `light`/`dark` from `document.documentElement` and adds the chosen one unless it's Auto, and it writes `document.cookie = prefCookie(THEME_COOKIE, t === "auto" ? null : t)`.

- [ ] **Step 1: Write the failing tests**

In `AppBar.test.tsx`, render `<AppBar current="trips" name="Daniel Wolthers" theme="auto" />`, and before each test reset `document.documentElement.className` and expire the cookie.
- `it("marks the current section and links Companies to sys")`: `getByRole("link", { name: "Trips" })` has `aria-current="page"`; the Companies link's `href` is `https://sys.wolthers.com/companies`; `getByText("Fleet")` and `getByText("Files")` have `aria-disabled="true"`, aren't links (`queryByRole("link", { name: "Fleet" })` is null) and have `title="Coming soon"`.
- `it("opens the user panel from the initials and closes it on Escape or a click outside")`: click `getByRole("button", { name: /Daniel/ })`. The panel (`getByRole("dialog", { name: "Account" })`) shows "Daniel Wolthers", "Wolthers staff" and "Appearance", and the button has `aria-expanded="true"`. `fireEvent.keyDown(document, { key: "Escape" })` closes it. Reopen it, then `fireEvent.mouseDown(document.body)` closes it.
- `it("switches the theme at once and remembers it")`: open the panel and click "Dark". `document.documentElement` has class `dark`, `document.cookie` contains `trips_theme=dark`, and the "Dark" button has `aria-pressed="true"`. Click "Auto": the class list has neither `light` nor `dark`, and `document.cookie` doesn't contain `trips_theme`.
- `it("links Profile to sys and signs out with a POST")`: "Profile" has href `https://sys.wolthers.com/settings`. "Sign out" is a submit button inside a `form` with `method="post"` and `action="/auth/signout"`.
- `it("shows initials on the button")`: the user button contains "DW".

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/components/shell/`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement the menu, `ThemeSwitch`, `UserPanel` and `AppBar`, following the mockup's `.appbar` / `.panel` / `.themes` / `.p-menu` CSS**

- Bar: `bg-bar text-on-bar`, `sticky top-0 z-20`, full width; inner row `max-w-[1240px] mx-auto px-8 h-[60px]`. The logo `/images/logos/wolthers-logo-off-white.svg` is 30px high and links to `/`. Then a 1.5px × 22px separator at `on-bar` 45% opacity, then `MENU`: each item 60px high, `px-2.5`, `text-[13.5px]`, `on-bar` at 66% opacity. The current item is white and `font-semibold` with `inset 0 -2px 0` in `--t-on-bar`. Disabled items are at about 35% opacity with no hover change.
- On the right, the user button: a 30px off-white circle with the initials in brand green, the first name, and a chevron.
- Phone (≤600px): hide the menu and the user button. Show the separator plus the current label ("Trips", 17px, semibold) and a 44px ☰ button (`aria-label="Menu"`). Both openers toggle the same panel.
- The panel is `role="dialog"` with `aria-label="Account"`: 270px wide, absolute, right-aligned under the bar, `bg-card text-ink border-line rounded-[14px]`. On phones it spans the full width under the bar, has rounded bottom corners, and starts with the `MENU` words side by side (the current one `font-semibold` with a 2px `--t-accent` underline). Then come: the avatar, the name and "Wolthers staff"; "Appearance" with Light / Dark / Auto (`aria-pressed`, no pills, chosen = underline in `--t-accent`); then Profile and a Sign out form. Close on Escape and on a `mousedown` outside the panel and its openers.
- Initials come from `initials()` (Task 2); the button shows the first word of `name`.

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npx vitest run src/components/shell/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/shell/
git commit -m "feat(shell): green app bar with menu, user panel and Light/Dark/Auto"
```

---

### Task 5: The main page in Cards view

**Files:**
- Create: `src/components/dashboard/Dashboard.tsx`, `src/components/dashboard/TripCardView.tsx`, `src/components/dashboard/CardsView.tsx`, `src/components/dashboard/AddTripBar.tsx`, `src/components/dashboard/NewTripFab.tsx`, `src/components/dashboard/bits.tsx` (`StageChip`, `VisitPips`, `Avatars`), `src/components/dashboard/Dashboard.test.tsx`, `src/app/error.tsx`
- Modify: `src/app/page.tsx` (rewrite)

**Interfaces:**
- Consumes: `TripCard`, `splitCards`, `matchesSearch`, `toTripCard` (Task 2); `loadDashboard` (Task 3); `AppBar` (Task 4); `parseView`, `parseTheme`, `VIEW_COOKIE`, `THEME_COOKIE`, `prefCookie`, `ViewPref` (Task 1); `STAGE_LABEL` (`src/components/calendar/CalendarHeader.tsx:5`); `formatKm` (`format.ts:19`).
- Produces: `Dashboard` (default export, `"use client"`): `{ current: TripCard[]; past: TripCard[]; initialView: ViewPref }`. Task 6 adds the table to it.

- [ ] **Step 1: Write the failing tests**

In `Dashboard.test.tsx`, mock `next/navigation` (`useRouter: () => ({ push })`) and use `sampleCards(new Date("2026-12-03T12:00:00Z"))` split with `splitCards`:
- `it("shows current and past trips under their headings")`: the heading "Current & upcoming" with "4 trips", the heading "Past" with "2 trips", and the first card's title "Swiss buyers · Mogiana".
- `it("filters as you type")`: type "varginha" in `getByRole("searchbox", { name: "Search trips" })`. Only JOH-DEC26 remains, the count reads "1 trip", and "Past" is gone.
- `it("copies the key without opening the trip")`: stub `navigator.clipboard.writeText` with `vi.fn().mockResolvedValue(undefined)` and click `getByRole("button", { name: "Copy JOH-DEC26" })`. `writeText` is called with "JOH-DEC26", "Copied" appears, and `push` isn't called.
- `it("links each card to its calendar")`: `getByRole("link", { name: "Joh Joh origin trip" })` has href `/trips/JOH-DEC26/calendar`.
- `it("offers to plan an unplanned trip")`: NRD-JAN27's card shows "Route not planned yet", and the "Plan route →" link goes to `/trips/NRD-JAN27/calendar`.
- `it("keeps the + bar when nothing is upcoming")`: with `current={[]}`, "No upcoming trips" shows, and `getAllByRole("link", { name: "New trip" })` includes one with href `/trips/new`.
- `it("shows the strip wording")`: SWC-DEC26 shows "Day 3 of 5 · on the road", BHC-FEB27 "In 2 months", and the past cards "Completed".

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/components/dashboard/`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement the components, following the mockup's card, `.lane`/`.addbar`, `.sec-head`/`.up-head` and phone CSS**

- **The heading line** (`Dashboard`): everything packed on the left, starting right under the bar (`pt-[22px]`; on phones `pt-3`, no title row). It holds: the "Current & upcoming" `h2` (16px, semibold); the count ("N trips" / "1 trip", `text-ink-3`); the search box (`type="search"`, `aria-label="Search trips"`, placeholder "Search trips, clients, suppliers…", about 320px wide, `bg-card border-line`); and the view switch slot (Task 6). On phones the search box takes its own full-width row above the heading (`order-first basis-full`). `main` is `max-w-[1240px] mx-auto px-8`; on phones it's `px-0 pb-[100px]` and only the headings keep `px-4`.
- **A card** (`TripCardView`): a `relative` `<article>` (`bg-card border-line rounded-[14px] shadow-card`, hover `-translate-y-0.5 shadow-card-hover`). Its title is a `<Link>` with `after:absolute after:inset-0`, so the whole card opens `/trips/[key]/calendar`. The key chip is a `<button aria-label={`Copy ${key}`}>` with `relative z-10`, so it sits above the link: it copies, shows "Copied" for about 1.5 seconds and calls `stopPropagation()`. Its zones, top to bottom:
  - header `bg-head` with the title and key chip;
  - the 22px strip (`bg-strip`, a fill `bg-strip-fill` at `when.fill`, centred uppercase text `text-strip-ink`, white when ongoing or past, "· on the road" added when ongoing);
  - the dates row (`font-figures`, `dates` on the left and "N days" on the right);
  - the client in semibold with a `StageChip`;
  - "Route" with `formatKm(driveM)` on the right when `driveM > 0`, and a list of towns with "N night(s)" each. When `!planned` it shows instead a dashed box: "Route not planned yet" with a "Plan route →" link (`relative z-10`);
  - people: `Avatars` from the staff initials, and `guests.label` on the right;
  - the footer, with a top border: `VisitPips` plus `visits.label` (past cards: the label only), "💬 {comments}", and "Open →" in `text-accent`.
- Past cards are `grayscale opacity-70`, back to full colour on hover. On phones cards have no rounded corners, side borders or shadow, and no hover lift; the gap is 10px.
- **The grid** (`CardsView`): 3 columns, 2 at ≤1050px, 1 at ≤700px, gap 20px. The first grid item is a `relative` wrapper that holds the `AddTripBar` and the first card, so the bar matches that card's height with no measuring: `absolute top-0 bottom-0 right-[calc(100%+20px)] w-[52px]`. At ≤1360px the lane gets `pl-14` and the bar becomes `w-10 right-[calc(100%+16px)]`, so it sits inside the content box. On phones it's hidden. When there are no current trips, the bar attaches the same way to the "No upcoming trips" box. The bar is a `<Link href="/trips/new" aria-label="New trip" title="New trip">`, dashed `border-line-strong`, and turns `--t-brand` with `bg-brand-tint` on hover.
- **`NewTripFab`**: a phone-only (`hidden max-[600px]:grid`) fixed 58px `bg-brand` rounded-[18px] `<Link href="/trips/new" aria-label="New trip">`, 18px from the right and 22px from the bottom.
- **"Past"**: its own heading with a count, `mt-10`, hidden when empty after filtering.
- **`src/app/page.tsx`**: staff check as today (`redirect("/login")`). Then `loadDashboard()`, `toTripCard(t, new Date())` for each trip, and `splitCards`. Read both cookies and render `<AppBar current="trips" name={viewer.name} theme={…} />` and `<Dashboard … initialView={…} />`.
- **`src/app/error.tsx`** (`"use client"`, uses the tokens): "Trips couldn't be loaded." / "Check your connection and try again." and a `bg-brand` "Try again" button that calls `reset`.

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npx vitest run src/components/dashboard/ && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/ src/app/page.tsx src/app/error.tsx
git commit -m "feat(dashboard): main page with trip cards, search, + bar and phone layout"
```

---

### Task 6: Table view, sorting and the remembered Cards/Table switch

**Files:**
- Create: `src/components/dashboard/ViewSwitch.tsx`, `src/components/dashboard/TripTable.tsx`, `src/components/dashboard/TripTable.test.tsx`
- Modify: `src/components/dashboard/Dashboard.tsx`, `src/components/dashboard/Dashboard.test.tsx`

**Interfaces:**
- Consumes: `sortCards`, `SortColumn` (Task 2); `VIEW_COOKIE`, `prefCookie`, `ViewPref` (Task 1); `StageChip`, `VisitPips`, `Avatars` (Task 5).
- Produces: `ViewSwitch` `{ view: ViewPref; onChange(v: ViewPref): void }`; `TripTable` `{ current: TripCard[]; past: TripCard[] }`.

- [ ] **Step 1: Write the failing tests**

Add to `Dashboard.test.tsx`:
- `it("switches to the table and remembers it")`: click `getByRole("button", { name: "Table" })`. A `table` is shown, `document.cookie` contains `trips_view=table`, the Table button has `aria-pressed="true"`, and a "+ New trip" link (`/trips/new`) is visible. Click "Cards": the table is gone and the cookie says `cards`.
- `it("starts in the saved view")`: with `initialView="table"`, the table is there on first render.

In `TripTable.test.tsx` (mock `useRouter` with `push`):
- `it("groups past trips under a Past row")`: a row "Past · 2" is shown; there is no "Current & upcoming" row in the table.
- `it("sorts by a column when its header is clicked")`: click the "Stage" header. The first data row's stage is "Draft". Click it again: "Confirmed" comes first. Sorting applies within each group.
- `it("sorts by dates by default")`: the "Dates" header has `aria-sort="ascending"`.
- `it("opens a trip when its row is clicked")`: clicking the JOH-DEC26 row calls `push("/trips/JOH-DEC26/calendar")`, and the title inside it is a real `<Link>` to the same address.
- `it("shows unplanned trips plainly")`: the NRD-JAN27 row's route cell reads "Route not planned yet".

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/components/dashboard/`
Expected: FAIL.

- [ ] **Step 3: Implement `ViewSwitch` and `TripTable`, and wire them into `Dashboard`, following the mockup's `.viewtog`, table and ≤700px table CSS**

- **`ViewSwitch`**: two bare 30×34 icon buttons (the mockup's grid and list SVGs), `aria-label` and `title` "Cards" / "Table", `aria-pressed`. The chosen one is `text-accent` with a 2px `--t-accent` underline; the other is `text-ink-3`. It sits right after the search box (on phones, right after the count). Changing it writes `prefCookie(VIEW_COOKIE, v)`.
- **"+ New trip"**: a green `bg-brand` button-link pushed to the far right with `ml-auto`, in Table view on desktop only (hidden ≤600px).
- **`TripTable`**: inside a `bg-card border-line rounded-[14px]` wrapper. The columns are Key (mono chip), Trip (title over "client · guests label"), Dates (`shortDates`, mono), When (a 5px mini bar plus `when.label`), Route (towns joined with " · "; italic `text-ink-3` "Route not planned yet" when unplanned), Visits (pips plus "c/t"; past rows show "N visits"), Team (avatars), Stage (chip) and 💬 (count).
  - Header cells are buttons. A click sorts by that column, and a second click flips the direction. The sorted header has `aria-sort` and a "↓"/"↑" mark.
  - The current group comes first, unlabelled; past trips follow under a `colSpan={9}` "Past · N" row and are greyed.
  - A row click does `router.push`. Row hover is `bg-brand-tint`.
  - At ≤700px the header row is hidden and each row becomes the mockup's stacked grid (`grid-template-areas: "key key stage" "trip trip trip" "dates when when" "route route route" "visits team comm"`). If Tailwind arbitrary values get unreadable here, put this block in `TripTable.module.css`.
- **`Dashboard`** keeps the search filter for both views and passes the filtered lists to `CardsView` or `TripTable`.

- [ ] **Step 4: Run the tests and make sure they pass**

Run: `npx vitest run src/components/dashboard/ && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/dashboard/
git commit -m "feat(dashboard): table view with sorting; Cards/Table remembered per browser"
```

---

### Task 7: Preview with sample trips, visual check, full verification

**Files:**
- Create: `src/app/dev/dashboard/page.tsx`

**Interfaces:**
- Consumes: `sampleCards` (Task 2), `splitCards`, `AppBar`, `Dashboard`, `parseTheme`, `parseView`.

- [ ] **Step 1: Add a dev-only preview page**

`src/app/dev/dashboard/page.tsx` calls `notFound()` when `process.env.NODE_ENV === "production"`. Otherwise it renders `AppBar` (name "Daniel Wolthers", theme from the cookie) and `Dashboard` with `sampleCards(new Date("2026-12-03T12:00:00Z"))`. It needs no sign-in and no database, so the page can be screenshotted locally. Steps 3 and 4 reuse it later.

- [ ] **Step 2: Screenshot it and compare with the mockup**

Run `npm run dev`, then headless Chrome (`"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --virtual-time-budget=5000 --window-size=W,H --screenshot=<scratch>/x.png <url>`):
- desktop 1440×1000 and 1200×1000 (the "+" bar inside): `/dev/dashboard`, in Cards and in Table view (set the view by clicking, or temporarily pass `initialView`);
- dark: add `--force-dark-mode` (Auto follows the device);
- phone: headless Chrome won't go below about 500px wide, so copy `design/dashboard/phone.html` to the scratchpad, point its iframes at `http://localhost:3000/dev/dashboard`, and screenshot it at 1780×1000.

Compare each with the same view of `design/dashboard/index.html`: spacing at the top (Daniel asked twice for less), no pills on any button, the "+" bar outside the grid at 1440px and inside at 1200px, edge-to-edge cards and the floating "+" on the phone.

Also screenshot `/login` in light (no `--force-dark-mode`) to confirm it is still dark. Next's default 404 sets its own colours; just check it's readable.

- [ ] **Step 3: Show Daniel**

He works over SSH, so localhost doesn't reach him. Publish the screenshots as a new private artifact ("Trips main page: as built, step 1") with `mcp__claude-artifacts__publish_files`, and ask for his comments. Iterate on them before shipping.

- [ ] **Step 4: Full verification**

Run: `npx vitest run`, then `npx tsc --noEmit`, then `npm run build`.
Expected: all tests pass (121 earlier plus this plan's), no type errors, and a successful build. The build output must show `/dev/dashboard` (it builds; it 404s at runtime in production).

- [ ] **Step 5: Commit, then ask before shipping**

```bash
git add src/app/dev/dashboard/page.tsx
git commit -m "chore(dashboard): dev-only preview with sample trips"
```

Ask Daniel whether to push `feat/trip-planner` to `main` (this deploys trips.wolthers.com). After he says yes and it's live, walk the handoff's "Manual smoke test" list with him: [`../handoffs/2026-12-03-dashboard-and-themes-handoff.md`](../handoffs/2026-12-03-dashboard-and-themes-handoff.md), section "Manual smoke test".
