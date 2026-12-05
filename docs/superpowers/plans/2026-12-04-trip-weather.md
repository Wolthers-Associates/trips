# Weather for Each Trip Day Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each trip day shows Google's daily forecast for the town where the day ends: on the staff calendar, the trip page and the email overview.

**Architecture:** A server-only `src/lib/weather/` module fetches Google Weather API daily forecasts. It fetches once per rounded place and caches each place for 3 hours with Next's fetch cache. It returns a plain `Record<day, DayWeather>`. The server pages and the email builder call `tripWeather(trip)` and pass the record down; the components only render it.

**Tech Stack:** Next 16 App Router (server components, fetch cache), React 19, Tailwind 4 (`cal-*`/`it-*` tokens), vitest 4 + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-trip-weather-design.md`

## Global Constraints

- **Request (exact):** `GET https://weather.googleapis.com/v1/forecast/days:lookup?location.latitude={lat}&location.longitude={lng}&days=10&pageSize=10&languageCode=en&unitsSystem=METRIC`.
  - `lat`/`lng` are rounded to 2 decimals.
  - The key goes in the header `X-Goog-Api-Key: process.env.GOOGLE_MAPS_SERVER_KEY`, never in the URL.
  - Fetch options: `next: { revalidate: 10800 }` and `signal: AbortSignal.timeout(3000)`.
- **Response fields used:** for each entry in `forecastDays`:
  - `displayDate {year, month, day}` gives the local date, used as the day key `YYYY-MM-DD`;
  - `maxTemperature.degrees` and `minTemperature.degrees`;
  - `daytimeForecast.weatherCondition.type` and `.description.text`;
  - `daytimeForecast.precipitation.probability.percent` and `nighttimeForecast.precipitation.probability.percent`. The chance of rain is the larger of the two; a missing value counts as 0.
- **Copy (exact):**
  - The line reads `"{high}° / {low}° · {rain}% rain"`, with temperatures rounded to whole degrees. The ` · {rain}% rain` part appears only when rain ≥ 20.
  - The credit reads `"Source: Includes weather data from Google."`. It is required by Google's Weather API policies, and is shown once per surface whenever at least one day has weather.
- **Icons (Daniel: "icons, minimalistic lines"):** five of our own inline SVG line icons, with no new packages and no Google images.
  - The icons are `sun`, `partly` (a sun behind a cloud), `cloud`, `rain` and `storm`. Each is 16 px, with `fill="none"`, `stroke="currentColor"`, `strokeWidth={1.5}` and round caps and joins. They follow the text colour, so they need no light/dark swap.
  - Each has `role="img"` and `aria-label` set to the condition text.
  - The kind comes from Google's `weatherCondition.type`, upper-cased, checked in this order:
    - contains `THUNDER` → `storm`;
    - contains `RAIN`, `SHOWER`, `DRIZZLE`, `SNOW`, `HAIL` or `SLEET` → `rain`;
    - contains `PARTLY` → `partly`;
    - contains `CLEAR` → `sun`;
    - anything else, including a missing type → `cloud`.
  - The email has no icon, because email apps strip SVG. It shows the condition text instead (see Task 3).
- **Which place:** use the main group's items (`blocksOfGroup(trip.items, trip.groups[0].id)`).
  - The day's `overnight` item's place, if it has one.
  - Otherwise, the place of the latest-starting item that day whose kind is `visit` or `isPlaceKind(kind)` and that has a place.
  - Otherwise, no weather for that day.
- **Which days:** only days from `todayIn(tripTimeZone(trip))` to 9 days later, inclusive, that Google returned. Other days get no entry and no placeholder.
- **Failure:** Google not OK, a timeout or a network error gives `{}` for that place, plus one `logPlacesFailure("Weather forecast", …)` line (`src/lib/places/log.ts`). It never throws to the page.
- **Server-only:** `src/lib/weather/forecast.ts` and `trip-weather.ts` start with `import "server-only"`. Their tests use `vi.mock("server-only", () => ({}))`. Only `DayWeather` data reaches client components.
- **Colours:** `cal-*`/`it-*` tokens only. `src/app/globals.test.ts` pins the token count.
- **No SQL**, and no schema change.
- **Git:** stage only your own paths (`git add <paths>`, never `-A` or `.`). Never `git stash`. Never commit `.impeccable/`. One commit per task on `feat/trip-planner`.
- **Live services:** never call Google or the database for real in tests; stub `fetch`.

## Review Focus

1. If Google is down, slow (over 3 s) or refuses the key, the page renders normally with no weather and no error. Pinned in Task 1.
2. Past days and days more than 9 days ahead show nothing. A trip that lies entirely outside the window makes no Google call at all. Pinned in Task 1.
3. Several days in the same town, with coordinates that differ only after the 2nd decimal, make one Google call. Pinned in Task 1.
4. On a day with no place, no weather shows. The overnight hotel beats the day's last visit. A travel day uses its last town. Pinned in Task 1.
5. The key never appears in a URL or a log line, and the browser never receives it. Pinned in Task 1.

---

### Task 1: Weather data (server)

**Files:**
- Create: `src/lib/weather/format.ts` (type and formatting; no server-only import, so components can use it), `src/lib/weather/forecast.ts`, `src/lib/weather/trip-weather.ts`
- Test: `src/lib/weather/format.test.ts`, `src/lib/weather/forecast.test.ts`, `src/lib/weather/trip-weather.test.ts`

**Interfaces:**
- Produces:
  - `export type WeatherKind = "sun" | "partly" | "cloud" | "rain" | "storm"`
  - `export interface DayWeather { condition: string; kind: WeatherKind; highC: number; lowC: number; rainPercent: number }`. `highC` and `lowC` are already rounded.
  - `export function weatherKind(type: string | undefined): WeatherKind` (in `format.ts`)
  - `export function formatWeather(w: DayWeather): string`
  - `export const WEATHER_CREDIT = "Source: Includes weather data from Google."`
  - `export function weatherPlaceFor(groupItems: PlanItem[], day: string): Place | null` (in `trip-weather.ts`, exported for tests)
  - `export async function forecastFor(p: { lat: number; lng: number }): Promise<Record<string, DayWeather>>`
  - `export async function tripWeather(trip: Pick<TripView, "startDate" | "endDate" | "items" | "groups" | "startPlace">, now = new Date()): Promise<Record<string, DayWeather>>`

- [ ] **Step 1: Write the failing tests**
  - `format.test.ts`:
    - `formatWeather({ condition: "Rain", kind: "rain", highC: 27, lowC: 18, rainPercent: 60 })` → `"27° / 18° · 60% rain"`.
    - `weatherKind`: `"THUNDERSHOWER"` → `"storm"`; `"LIGHT_RAIN_SHOWERS"` → `"rain"`; `"PARTLY_CLOUDY"` → `"partly"`; `"MOSTLY_CLEAR"` → `"sun"`; `"CLOUDY"`, `"WINDY"` and `undefined` → `"cloud"`.
    - With `rainPercent: 19` → `"27° / 18°"`. With `20` → `"27° / 18° · 20% rain"`.
  - `forecast.test.ts` (`vi.stubGlobal("fetch", …)`):
    - "asks Google once with the key in a header":
      - The URL equals the exact request, with `-21.47` / `-46.73` for input `-21.4711` / `-46.7349`.
      - It contains no `key=`.
      - The `X-Goog-Api-Key` header equals the env key.
      - `init.next.revalidate === 10800`, and `init.signal` is set.
    - "maps Google's local dates":
      - A `forecastDays` entry with `displayDate {2026,12,14}`, max `26.6`, min `17.5`, a day rain of 40 and a night rain of 70, and condition "Light rain" with type `"LIGHT_RAIN"`…
      - …gives `{"2026-12-14": { condition: "Light rain", kind: "rain", highC: 27, lowC: 18, rainPercent: 70 }}`.
    - "returns nothing and logs once when Google refuses": a 403 with `{error:{status:"PERMISSION_DENIED",message:"blocked"}}` → `{}`. `console.error` is called once, with "Weather forecast", "403" and "PERMISSION_DENIED", and without the key.
    - "returns nothing when Google times out": fetch rejects with `new DOMException("timeout", "TimeoutError")` → `{}`.
  - `trip-weather.test.ts` (mock `./forecast`'s `forecastFor`):
    - "uses the overnight hotel, else the day's last town": on the overnight's day it gives the hotel's place; on a day with a 09:00 visit in Guaxupé and a 15:00 visit in Varginha it gives Varginha; on a day with only a drive it gives `null`.
    - "only today and the next 9 days": with `now` on 2026-12-10 in a Brazil trip running 2026-12-08 to 2026-12-25, the result has no key before "2026-12-10" or after "2026-12-19", even when `forecastFor` returns those dates.
    - "no call for a trip outside the window": a trip running 2027-03-01 to 2027-03-05 → `forecastFor` is not called, and the result is `{}`.
    - "one call per rounded place": two days at `-21.4711,-46.7349` and `-21.4744,-46.7302` → `forecastFor` is called once.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/weather`. Expect FAIL (modules missing).
- [ ] **Step 3: Implement as in Interfaces and Global Constraints.** `tripWeather` groups days by `${lat.toFixed(2)},${lng.toFixed(2)}`, calls `forecastFor` for each group in parallel (`Promise.all`), and keeps only in-window trip days.
- [ ] **Step 4: Run them to see them pass,** then run `npx vitest run` and `npx tsc --noEmit`.
- [ ] **Step 5: Commit.** `feat(weather): daily forecast per trip day from Google`

### Task 2: Show it on the calendar and the trip page

**Files:**
- Create: `src/components/weather/WeatherIcon.tsx`, `src/components/weather/DayWeatherLine.tsx` and `DayWeatherLine.test.tsx`
- Modify:
  - `src/app/trips/[key]/calendar/page.tsx` (fetch `tripWeather(trip)`, in parallel with the suggestions)
  - `src/components/calendar/CalendarPage.tsx` (the `weather` prop, and the credit in the legend row)
  - `src/components/calendar/WeekGrid.tsx:77-81` (the line under the town in the day heading)
  - `src/app/trips/[key]/page.tsx`
  - `src/components/itinerary/ItineraryPage.tsx` (the `DayCard` bar around line 99, and the credit once below the day cards)
- Test: `src/components/calendar/CalendarPage.test.tsx` (it renders WeekGrid's heading), `src/components/itinerary/ItineraryPage.test.tsx`

**Interfaces:**
- Consumes: `DayWeather`, `WeatherKind`, `formatWeather`, `WEATHER_CREDIT` (`@/lib/weather/format`); `tripWeather` (`@/lib/weather/trip-weather`, server pages only).
- Produces:
  - `WeatherIcon({ kind, label }: { kind: WeatherKind; label: string })` in `src/components/weather/WeatherIcon.tsx`.
  - `DayWeatherLine({ weather }: { weather: DayWeather })`: `<WeatherIcon>` plus `formatWeather(weather)`, with `title={weather.condition}`. It inherits the text colour, so it works on the white calendar and on the coloured trip-page bar.
  - The optional prop `weather?: Record<string, DayWeather>` on `CalendarPage`, `WeekGrid` and `ItineraryPage`. When it is absent, nothing renders, so existing callers keep working.

- [ ] **Step 1: Write the failing tests**
  - `DayWeatherLine.test.tsx`:
    - It renders "27° / 18° · 60% rain" and an element with role `img` and name "Light rain".
    - The icon's `svg` has `stroke="currentColor"` and `fill="none"`, and the page has no `<img>` element.
    - Each of the five kinds renders a different `svg` (compare `innerHTML`).
  - CalendarPage (through WeekGrid): with `weather={{ [day1]: w }}`, the day-1 heading shows "27° / 18° · 60% rain", and day 2 shows no "°".
  - ItineraryPage:
    - Day 1's bar shows the line.
    - The credit "Source: Includes weather data from Google." appears once.
    - Without `weather`, neither the line nor the credit appears.
  - CalendarPage: the credit appears when `weather` has an entry, and doesn't when `weather` is `{}`.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/components/weather src/components/calendar src/components/itinerary`.
- [ ] **Step 3: Implement.**
  - In the calendar heading, the line sits under the town, in `text-cal-ink-3`.
  - In the trip page bar, it truncates (`min-w-0 truncate`) so the bar never wraps at 375 px.
- [ ] **Step 4: Run them to see them pass,** then run `npx vitest run`, `npx tsc --noEmit` and `npx next build`.
- [ ] **Step 5: Commit.** `feat(weather): show each day's forecast on the calendar and trip page`

### Task 3: Weather in the email overview

**Files:**
- Modify: `src/lib/email/overview.ts` (`renderOverviewEmail`), `src/lib/email/send.ts`, `src/app/trips/[key]/actions.ts:57` (the preview)
- Test: the existing overview email test file (`src/lib/email/overview.test.ts`)

**Interfaces:**
- Consumes: `DayWeather`, `formatWeather` and `WEATHER_CREDIT` from Task 1; `tripWeather` in `send.ts` and in the preview action.
- Produces: `renderOverviewEmail(trip, opts)`, where `opts` gains `weather?: Record<string, DayWeather>`.

- [ ] **Step 1: Write the failing tests** in `overview.test.ts`:
  - With `weather: { [day1]: w }`:
    - The HTML has no `<img>` or `<svg>` for weather, and has the text "Light rain · 27° / 18° · 60% rain" next to day 1's heading.
    - The plain text has `Light rain · 27° / 18° · 60% rain` on day 1's heading line.
    - Both versions end their day list with the credit.
  - Without `weather`, the output equals today's output exactly: snapshot or string compare with the current render.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/email`.
- [ ] **Step 3: Implement.** `send.ts` and the preview action call `await tripWeather(trip)` and pass the result. Escape the condition text in HTML with the file's existing `esc()`.
- [ ] **Step 4: Run them to see them pass,** then run `npx vitest run`, `npx tsc --noEmit` and `npx next build`.
- [ ] **Step 5: Commit.** `feat(weather): forecast in the email overview`
