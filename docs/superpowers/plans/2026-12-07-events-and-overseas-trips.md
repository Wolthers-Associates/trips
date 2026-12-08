# Event and Overseas Trips, Phase (a): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can put flights, trains, walks and events on any trip's calendar. Each time is local where it happens, drives to and from airports and stations join up on their own, and guests see it all on the trip page, in the email and in the calendar file.

**Architecture:** Flights, trains and events are rows in `trip_plan_items`. A leg row has a second place (`to_place`); a leg or event can run past its first day (`end_day`). A pure `daySegments()` cuts multi-day rows into one piece per day, and both the grid and the planner read days through it. Walks are computed drives with a mode, which is stored on the block they arrive at (`arrive_by`). Zones are worked out on the server (`load.ts`), so the browser only ever does `Intl` maths.

**Tech Stack:** Next 16 App Router, React 19, Tailwind 4 (`cal-*` / `it-*` tokens in `src/app/globals.css`), Supabase (service role on the server), Google Routes API, vitest + Testing Library.

**Spec:** [docs/superpowers/specs/2026-12-07-events-and-overseas-trips-design.md](../specs/2026-12-07-events-and-overseas-trips-design.md). Read it first: section numbers below (§7.4 etc.) point into it.

## Global Constraints

- **The SQL is already applied** (Daniel, 2026-12-07): `supabase/migrations/20261207_legs_and_events.sql`. It adds kinds `flight`, `train` and `event`, and columns `to_place jsonb`, `end_day date`, `booking_ref text` and `arrive_by text` (`'walk'` or null). Don't write more SQL.
- Branch `feat/trip-planner`. Stage paths explicitly. Never commit `.impeccable/`. Another Claude session pushes to this repo, so fetch first. Push only with Daniel's OK.
- Deadline: reviewed by **Thu 10 Dec 2026**, live before 13 Dec. Nothing deploys 13–18 Dec.
- Every action button in a sheet or panel is pinned to the bottom (`SelectionPanel`'s `actions` prop, or `PhoneSheet` with the button outside the scroll).
- Companies always show as `fantasy_name ?? name` (`companyDisplayName`).
- Files under ~2000 lines. New UI goes in new files; `DndCalendar.tsx` (480 lines) only gets wiring.
- Copy is fixed by the spec: "Add a leg", "Add an event", "Add flight", "Add train", "Add stop", "Add event", "Walk instead", "Drive instead", "On the flight GRU → ZRH", "Lands before it leaves: check the days and times.", and the mockup note "The drives to the airport and from it are added for you, like any drive today. A train or flight keeps the times you enter."
- Buffers: a drive arrives **90 min** before a flight and **15 min** before a train. A walk is drawn from **100 m**; drives keep `MIN_DRIVE_M = 2000`.
- Leg colours (dark theme, from the mockup): flight `#1d2a38` / `#b9d3f2`, train `#252f3b` / `#c3d4e8`, event `#3a2440` / `#ecc8f2`. Light theme: pale versions with ink at least 4.5:1.
- Tests: `npx vitest run <path>`; types: `npx tsc --noEmit -p .`. On a loaded machine, rerun a failing file on its own before you believe it.

## Review Focus

1. **A Brazil trip with no legs** (RIC-DEC26) must give exactly the same drives, warnings, grid hours (05–21) and Plan route result as before. Pinned in Tasks 2, 3 and 9.
2. **An overnight flight** (GRU Mon 21:40 → ZRH Tue 13:05): no evening drive Mon, no morning drive Tue, night row "On the flight GRU → ZRH", the grid runs to 24:00, and 11 h 25 min. Pinned in Tasks 1, 2, 3 and 6.
3. **Plan route with replace on a trip that holds a flight or event** must not delete it. Pinned in Task 9.
4. **A public-link visitor** never receives `bookingRef`. Pinned in Task 1.
5. **A leg saved with the arrival before the departure, or outside the trip's days**, is refused with the spec's message. Pinned in Task 5.

---

### Task 1: Types, loading, zones and leg time

**Files:**
- Modify: `src/lib/trips/types.ts`
- Modify: `src/lib/trips/load.ts` (`ITEM_COLUMNS`, `toItem`)
- Modify: `src/lib/trips/time-zone.ts`
- Create: `src/lib/trips/leg-time.ts`
- Modify: `src/test/trip-fixture.ts` (the `item()` defaults)
- Test: `src/lib/trips/leg-time.test.ts`, `src/lib/trips/time-zone.test.ts` (create or extend), `src/lib/trips/load.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  - `PlanItemKind` gains `"flight" | "train" | "event"`.
  - `export const LEG_KINDS = ["flight", "train"] as const; export type LegKind; export function isLegKind(kind: string): kind is LegKind`.
  - `PlanItem` gains **optional** fields (so existing fixtures still compile): `toPlace?: Place | null; endDay?: string | null; bookingRef?: string | null; arriveBy?: "walk" | null; zone?: string | null; toZone?: string | null`.
- Produces (`leg-time.ts`, client-safe, no tz-lookup):
  - `utcMinutes(day: string, min: number, zone: string): number`: minutes since the epoch for that wall-clock time in `zone`.
  - `legDurationMin(item: Pick<PlanItem, "day" | "startMin" | "endDay" | "endMin" | "zone" | "toZone">): number | null`.
  - `zoneCity(zone: string): string`: `"America/Sao_Paulo"` → `"São Paulo"` (underscores to spaces, plus a small accent map: Sao_Paulo → São Paulo, Zurich → Zürich).
  - `clockLabel(place: Place | null | undefined, zone: string | null | undefined): string`: `"Zürich time"`, from the place's town, else `zoneCity(zone)`, else `""`.
  - `legLine(item: PlanItem): string`: `"Leaves 21:40 São Paulo time · lands <formatShortDate(endDay)> 13:05 Zürich time · <formatDuration(legDurationMin)>"`. When it lands the same day, leave out the day: `"lands 11:05 Copenhagen time"`. The test's literal strings follow whatever `formatShortDate` and `formatDuration` print.
- Produces (`time-zone.ts`):
  - `dayZone(groupItems: PlanItem[], day: string, fallback: string): string` (§7.1).
  - `tripToday(trip: TripView, now?: Date): string` (§7.1). It falls back to `todayIn(tripTimeZone(trip))` when no trip day matches.

- [ ] **Step 1: Write the failing tests**

```ts
// leg-time.test.ts
it("works out an overnight flight across zones", () => {
  const f = item({ kind: "flight", day: "2026-09-14", startMin: 21 * 60 + 40, endDay: "2026-09-15", endMin: 13 * 60 + 5, zone: "America/Sao_Paulo", toZone: "Europe/Zurich" });
  expect(legDurationMin(f)).toBe(11 * 60 + 25);
});
it("is null without zones or times", () => expect(legDurationMin(item({ kind: "flight", startMin: null }))).toBeNull());
it("names the clock by town, else by zone", () => {
  expect(clockLabel({ label: "ZRH", lat: 47.4, lng: 8.5, town: "Zürich" }, "Europe/Zurich")).toBe("Zürich time");
  expect(clockLabel(null, "America/Sao_Paulo")).toBe("São Paulo time");
});
it("writes the leg line", () => {
  // the flight above, place town São Paulo, toPlace town Zürich
  expect(legLine(f)).toBe("Leaves 21:40 São Paulo time · lands Tue 15 Sep 13:05 Zürich time · 11 h 25 min");
});
// time-zone.test.ts
it("a day's zone is where its first block is, else where the day before ended", () => { /* Tue: first block in Zürich → Europe/Zurich; an empty Wed after Tue → Europe/Zurich; nothing → fallback */ });
// load.test.ts (follow the file's fake-admin pattern)
it("reads to_place, end_day, arrive_by and the zones", () => { /* row with to_place {label:"ZRH",lat:47.4582,lng:8.5555} → toPlace, toZone "Europe/Zurich" */ });
it("hides booking_ref from a public viewer but not from staff or a client", () => { /* bookingRef null for {kind:"public"}, "LX 93" for staff and for {kind:"client"} */ });
```

Use the date format `formatShortDate` gives (check `src/lib/trips/format.ts:25`) in the expected `legLine`.

- [ ] **Step 2: Run them and see them fail.** `npx vitest run src/lib/trips/leg-time.test.ts src/lib/trips/time-zone.test.ts src/lib/trips/load.test.ts`. Expect: missing exports, missing fields.

- [ ] **Step 3: Implement.**
  - `utcMinutes`: guess `Date.UTC(...)`, read the offset in `zone` with `Intl.DateTimeFormat(..., { timeZone, hourCycle: "h23", year…second })`, correct once, then re-check (DST).
  - `load.ts`: add `to_place, end_day, booking_ref, arrive_by` to `ITEM_COLUMNS`. Use `toPlace()` for `to_place`. `zone = place ? timeZoneAt(place) : null`, same for `toZone`. `bookingRef` is `viewer.kind === "public" ? null : row.booking_ref ?? null`, so pass the viewer kind into `toItem`.
  - `trip-fixture.ts` `item()`: default the new fields to `null`.

- [ ] **Step 4: Run the tests and `npx tsc --noEmit -p .`.** Both clean.

- [ ] **Step 5: Commit.** `git add` the files above, then `git commit -m "feat(trips): flight, train and event kinds, with zones and leg times"`

---

### Task 2: Day pieces and grid hours

**Files:**
- Create: `src/lib/trips/segments.ts`
- Modify: `src/lib/planner/layout.ts` (`GRID` stays the default; add `gridHours`; `blockBox`, `minutesAt` and `fitPxPerHour` take hours)
- Modify: `src/components/calendar/useHourScale.ts` (take `hours: { fromHour: number; toHour: number }`)
- Modify: `src/components/calendar/WeekGrid.tsx` (hours from `gridHours`; blocks per day from `itemsOnDay`)
- Modify: `src/components/calendar/DndCalendar.tsx` (`minutesAt` and `dropMinutes` get `fromHour`; pass hours to `useHourScale`)
- Test: `src/lib/trips/segments.test.ts`, `src/lib/planner/layout.test.ts`

**Interfaces:**
- Consumes: `PlanItem.endDay` (Task 1).
- Produces (`segments.ts`):
  - `export type Piece = "first" | "middle" | "last"`.
  - `itemsOnDay(items: PlanItem[], day: string): PlanItem[]`. It returns the rows on `day`, plus a copy of each multi-day row that runs through `day`. A copy keeps the row's `id` and has `day` set to that day, and `startMin` / `endMin` set for that piece (leg: first = start..1440, middle = 0..1440, last = 0..endMin; event: its daily hours on every day). It also gets `piece: Piece`.
  - `PlanItem` gains optional `piece?: Piece` (only copies have it).
  - `runsPastDay(item: PlanItem): boolean` (`endDay != null && endDay > day`).
- Produces (`layout.ts`): `gridHours(items: PlanItem[]): { fromHour: number; toHour: number }`, with `fromHour = min(5, floor(earliest start / 60))` and `toHour = max(21, ceil(latest end / 60))`, clamped 0..24. Pieces count: a first piece ends at 1440.

- [ ] **Step 1: Write the failing tests**

```ts
it("cuts an overnight flight into a leaving piece and a landing piece", () => {
  const f = item({ id: "f1", kind: "flight", day: "2026-09-14", startMin: 1300, endDay: "2026-09-15", endMin: 785 });
  expect(itemsOnDay([f], "2026-09-14")).toEqual([expect.objectContaining({ id: "f1", startMin: 1300, endMin: 1440, piece: "first" })]);
  expect(itemsOnDay([f], "2026-09-15")).toEqual([expect.objectContaining({ id: "f1", day: "2026-09-15", startMin: 0, endMin: 785, piece: "last" })]);
});
it("repeats an event's daily hours on each of its days", () => { /* event 09:00–18:00, 3 days → 3 pieces 540..1080 */ });
it("leaves one-day rows alone, with no piece", () => { /* visit → same object, piece undefined */ });
it("keeps 05–21 for a Brazil day and stretches for a late flight", () => {
  expect(gridHours([item({ startMin: 540, endMin: 660 })])).toEqual({ fromHour: 5, toHour: 21 });
  expect(gridHours([item({ kind: "flight", day: "d", startMin: 1300, endDay: "e", endMin: 785 })])).toEqual({ fromHour: 0, toHour: 24 });
});
```

(The flight's landing piece starts at 00:00, so `fromHour` becomes 0. That's intended: the landing is drawn.)

- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** In `WeekGrid`, replace `trip.items.filter((i) => i.day === day …)` with `itemsOnDay(trip.items, day).filter(…)`. Build `HOURS` and the height from `gridHours(trip.items)`, and pass `fromHour`/`toHour` into `blockBox`. `DayLine`'s route is unchanged.
- [ ] **Step 4: Run `npx vitest run src/lib src/components/calendar` and `tsc`.** Existing WeekGrid / CalendarPage tests pass unchanged (Review Focus 1).
- [ ] **Step 5: Commit** `feat(calendar): multi-day legs and events cut into day pieces; the grid stretches to fit`

---

### Task 3: Drives around legs

**Files:**
- Modify: `src/lib/planner/drives.ts`, `src/lib/planner/chain.ts`, `src/lib/planner/replan.ts`
- Test: `src/lib/planner/drives.test.ts`, `src/lib/planner/chain.test.ts`

**Interfaces:**
- Consumes: `itemsOnDay`, `Piece` (Task 2); `isLegKind` (Task 1).
- Produces (`drives.ts`):
  - `entryPlace(b: PlanItem): Place | null` and `exitPlace(b: PlanItem): Place | null` (`toPlace ?? place`).
  - `CHECK_IN_MIN: Record<LegKind, number> = { flight: 90, train: 15 }`.
  - `arriveByMin(b: PlanItem): number` (`startMin - (CHECK_IN_MIN[kind] ?? 0)`).
  - `placedBlocks` now counts flight, train and event-with-a-place. A landing piece (`piece === "last"`) counts as a block whose entry is irrelevant.
- `dayEnds` / `driveEnds` / `driveWarnings` / `neededLegs` / `layoutDrives` read a day with `itemsOnDay(groupItems, day)`. They use `exitPlace` of the earlier block and `entryPlace` of the later block, and `arriveByMin` for the drive's arrival and its "N min short".

Rules (§7.4):
- The last block of the day has `piece === "first"`: `eveningTo = null`.
- The first block of the day has `piece === "last"`: `morningFrom = null`.
- Looking back to an earlier day for `morningFrom`: a leg row is found by its `endDay`, and `exitPlace` is used.
- A drive into a leg gets the title `Depart for <IATA or station> (check-in)` for a flight and `Depart for <station>` for a train. Use `shortPlaceName` on the entry place.

- [ ] **Step 1: Write the failing tests** (build items with `item()` from `src/test/trip-fixture.ts`)

```ts
it("drives to the airport in time for check-in and away from the arrival airport", () => {
  // Thu: hotel Zürich (overnight Wed), flight ZRH 09:10 → CPH 11:05, visit Copenhagen 13:00
  const drives = layoutDrives(thu, hotelZrh, null, legs);
  expect(drives[0]).toMatchObject({ endMin: 9 * 60 + 10 - 90, title: expect.stringContaining("ZRH") });
  expect(drives[1]).toMatchObject({ startMin: 11 * 60 + 5 }); // from CPH airport, leaving when the flight lands
  expect(neededLegs(thu, hotelZrh, null)).toEqual([[hotelZrh, zrhAirport], [cphAirport, roasterCph]]);
});
it("has no evening drive on the day an overnight flight leaves, and no morning drive the day it lands", () => {
  expect(dayEnds(group, "2026-09-14", trip).eveningTo).toBeNull();
  expect(dayEnds(group, "2026-09-15", trip).morningFrom).toBeNull();
});
it("starts the day after landing from the arrival airport when there is no hotel", () => { /* Wed after a Tue landing, no overnight Tue */ });
it("warns when the drive reaches the airport after check-in", () => { /* driveWarnings → "20 min short" against arriveByMin */ });
it("a Brazil day without legs gives the same drives as before", () => { /* reuse an existing drives.test fixture: deep-equal to the old expected output */ });
```

- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** `replan.ts` is unchanged apart from passing `itemsOnDay(groupItems, day)` as `dayItems`. Drive rows are still only written on their own `day`.
- [ ] **Step 4: Run `npx vitest run src/lib/planner` and `tsc`.** All pass, including the old tests unchanged.
- [ ] **Step 5: Commit** `feat(planner): drives join up around flights and trains, with check-in time`

---

### Task 4: Walks

**Files:**
- Modify: `src/lib/routing/google.ts` (`computeAlternatives(from, to, mode: "DRIVE" | "WALK" = "DRIVE")`; for WALK, leave out `routingPreference` and `computeAlternativeRoutes`, which Routes refuses for walking)
- Modify: `src/lib/routing/legs.ts` (`getLeg(from, to, mode: "drive" | "walk" = "drive")`; the cache key for walks is `walk:<legCacheKey(from)>`; `estimateLeg` for a walk is straight line × 1.3 at 4.8 km/h)
- Modify: `src/lib/planner/drives.ts` (`neededLegs` returns `[Place, Place, "drive" | "walk"][]`; the mode is `next.arriveBy === "walk" ? "walk" : "drive"`, and the evening leg is always a drive; a walk is laid from **100 m**; title `Walk to <town or place label>`)
- Modify: `src/lib/planner/replan.ts` (fetch each leg with its mode; key the map with `${mode}:${legKey(a,b)}`)
- Modify: `src/lib/trips/describe.ts` (`driveDetail` says `Walk 8 min` when `item.title.startsWith("Walk to")`; `export const isWalk = (i: PlanItem) => i.kind === "drive" && i.title.startsWith("Walk to")`)
- Test: `src/lib/routing/legs.test.ts`, `src/lib/planner/drives.test.ts`, `src/lib/trips/describe.test.ts`

**Interfaces:**
- Produces: `isWalk(item)`, the `getLeg` mode parameter, and the `neededLegs` triple.

- [ ] **Step 1: Write the failing tests**

```ts
it("caches walks apart from drives", async () => { /* getLeg(a,b,"walk") reads/writes from_key "walk:<key>"; getLeg(a,b) still uses "<key>" */ });
it("lays a 400 m walk that a drive would skip", () => { /* next.arriveBy "walk", leg 400 m → one row, title "Walk to Zürich" */ });
it("words a walk", () => expect(driveDetail(item({ kind: "drive", title: "Walk to Zürich", durationS: 480 }))).toBe("Walk 8 min"));
```

Check `formatDuration` for the exact wording of 8 minutes before you fix the expected string.

- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run `npx vitest run src/lib` and `tsc`.**
- [ ] **Step 5: Commit** `feat(planner): a leg can be a walk, worked out by Google`

---

### Task 5: Server actions for legs, events and walks

**Files:**
- Create: `src/lib/trips/legs.ts` (pure checks, shared by the client and the server)
- Create: `src/app/trips/[key]/leg-actions.ts` (`"use server"`)
- Modify: `src/app/trips/[key]/actions.ts` (`moveItemAction` refuses a row with `end_day` set: `throw new Error("MULTI_DAY_MOVES_IN_EDIT")`)
- Modify: `src/lib/trips/load.ts` only if a select needs the new columns
- Test: `src/lib/trips/legs.test.ts`, `src/app/trips/[key]/leg-actions.test.ts` (follow an existing action test's `fake-admin` pattern, e.g. grep for `addBlockAction` tests)

**Interfaces:**
- Produces (`legs.ts`):
  - `export type LegInput = { kind: LegKind; from: BlockPlace; to: BlockPlace; leaves: { day: string; min: number }; lands: { day: string; min: number }; bookingRef: string | null }`.
  - `export type EventInput = { title: string; organiser: string | null; venue: BlockPlace | null; firstDay: string; lastDay: string; fromMin: number; toMin: number }`.
  - `checkLeg(input: LegInput, zones: { from: string; to: string }, trip: { startDate: string; endDate: string }): string | null`. It returns the user-facing message or null. The messages: `"Lands before it leaves: check the days and times."` and `"Pick days within the trip."`
  - `checkEvent(input: EventInput, trip): string | null`. The messages: `"The last day can't be before the first."`, `"Ends before it starts."` and `"Pick days within the trip."`
- Produces (`leg-actions.ts`), all `Promise<ActionResult<…>>` like `addBlockAction` (`block-actions.ts:19`):
  - `addLegAction(key: string, input: LegInput): ActionResult<{ id: string }>`
  - `updateLegAction(itemId: string, input: LegInput)`
  - `addEventAction(key: string, input: EventInput): ActionResult<{ id: string }>`
  - `updateEventAction(itemId: string, input: EventInput)`
  - `setArriveByAction(itemId: string, mode: "walk" | null)`
  - `addStopByAction(key: string, place: BlockPlace, at: BlockAt, mode: "drive" | "walk")`: it calls `addBlockAction(key, "stop", …)` and then sets `arrive_by` when the mode is walk.

Rows to write:
- A leg: `kind`, `day = leaves.day`, `starts_at`, `end_day = lands.day === leaves.day ? null : lands.day`, `ends_at`, `title = "Flight GRU → ZRH"` / `"Train Zürich HB → Basel SBB"` from `shortPlaceName`, the from place in `place_name`/`place_id`/`town`/`lat`/`lng`, `to_place` as `{label, lat, lng, town, placeId}`, `booking_ref`, `location_precision: "place"`.
- An event: `kind: "event"`, `title`, `subtitle = organiser`, venue columns or null, `day`, `end_day` (null when one day), and the hours.
- Then `replanFor(tripId, groupId, [kind], every day from day..end_day plus the day after)`, `touchPlan` and `revalidateTrip`.
- The zones come from `timeZoneAt()` on the server.
- Errors go through `attempt()` the way the other actions do.

- [ ] **Step 1: Write the failing tests**

```ts
it("refuses a flight that lands before it leaves", () => {
  expect(checkLeg({ ...zrhCph, leaves: { day: "2026-09-16", min: 550 }, lands: { day: "2026-09-16", min: 500 } }, { from: "Europe/Zurich", to: "Europe/Copenhagen" }, trip))
    .toBe("Lands before it leaves: check the days and times.");
});
it("accepts GRU 21:40 → ZRH 13:05 the next day", () => expect(checkLeg(gruZrh, { from: "America/Sao_Paulo", to: "Europe/Zurich" }, trip)).toBeNull());
it("refuses days outside the trip", () => { /* → "Pick days within the trip." */ });
it("addLegAction writes the flight row with to_place and end_day", async () => { /* fake admin captures the insert */ });
it("moveItemAction refuses a multi-day row", async () => { /* end_day set → ok:false */ });
```

- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run the tests and `tsc`.**
- [ ] **Step 5: Commit** `feat(trips): add and edit flights, trains and events; choose walk or drive`

---

### Task 6: Blocks on the grid, and the night row

**Files:**
- Modify: `src/app/globals.css`. Add `--t-cal-flight`, `--t-cal-flight-ink`, `--t-cal-train`, `--t-cal-train-ink`, `--t-cal-event` and `--t-cal-event-ink` to all three theme blocks (light ~l.37, dark ~l.139, media-dark ~l.242), and `--color-cal-*` mappings beside `--color-cal-drive` (~l.350).
- Create: `src/components/calendar/LegIcons.tsx` (`PlaneIcon`, `TrainIcon`, `WalkIcon`: inline stroke SVG, `aria-hidden`; paths from the mockup's plane and train)
- Modify: `src/components/calendar/PlanBlock.tsx` (§7.9)
- Modify: `src/components/calendar/DndCalendar.tsx`: `OvernightSlot` shows `On the flight GRU → ZRH` / `On the train …` when a leg runs past that day (no button). `DraggableBlock`'s `movable` adds `event` when `!item.endDay`. `onOpen` for flight, train or event opens its edit sheet (Task 7: call `menus.editLeg(item)`; until Task 7, `menus.edit`).
- Modify: `src/components/calendar/WeekGrid.tsx`: the default overnight text (read-only) does the same "On the flight …".
- Test: `src/components/calendar/PlanBlock.test.tsx` (create), plus a WeekGrid case in `CalendarPage.test.tsx`

**Interfaces:**
- Consumes: `legLine`/`clockLabel` (Task 1), `Piece` (Task 2), `isWalk` (Task 4).
- Produces: `blockClass(item)` covers the new kinds; `nightOnBoard(items: PlanItem[], day: string): PlanItem | undefined` in `segments.ts` (the leg with `day <= d < endDay`).

PlanBlock content:
- A flight, `piece === "last"`: plane icon, **title**, `lands 07:05`.
- A flight otherwise: icon, **title**, `09:10 – 11:05`.
- A train: the same with the train icon.
- A walk: walk icon plus `driveDetail`.
- An event: small `Event`, **title**, the range, then the subtitle.

- [ ] **Step 1: Write the failing tests**

```ts
it("draws a flight's landing piece as 'lands 07:05'", () => { render(<PlanBlock item={{ ...flight, piece: "last", startMin: 0, endMin: 425 }} />); expect(screen.getByText("lands 07:05")).toBeInTheDocument(); });
it("labels an event", () => { /* "Event", "SCTA dinner", "19:00 – 22:00", "Swiss Coffee Trade Association" */ });
it("gives flights, trains and events their own fills", () => { expect(blockClass(flight)).toContain("bg-cal-flight"); expect(blockClass(ev)).toContain("bg-cal-event"); });
it("shows 'On the flight GRU → ZRH' under a day the flight runs through", () => { /* WeekGrid read-only */ });
```

- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** Check the light-theme contrast with a quick ratio computation; record the hexes in a comment beside the tokens.
- [ ] **Step 4: Run `npx vitest run src/components/calendar` and `tsc`.**
- [ ] **Step 5: Commit** `feat(calendar): flights, trains, walks and events drawn on the grid`

---

### Task 7: The Add a leg and Add an event sheets, and the menus

**Files:**
- Create: `src/components/calendar/LegPanel.tsx` (Add a leg / Edit, mockup screen 3)
- Create: `src/components/calendar/EventPanel.tsx`
- Create: `src/components/calendar/PlaceField.tsx`: one place search box built from `searchPlacesTextAction`, debounced 300 ms, at least 3 letters, as in `FindPlacePanel.tsx:72-95`; `onPick(place: BlockPlace)`. Add `kind?: "airport" | "station"` to `searchPlacesTextAction`'s opts (`block-actions.ts:135`) and to `searchPlacesText` (`src/lib/places/text-search.ts`) as Google `includedType` (`"airport"` / `"train_station"`).
- Modify: `src/components/calendar/SideDrawer.tsx` (`DrawerView` gains `{ kind: "leg"; day: string; afterItemId?: string; item?: PlanItem }` and `{ kind: "event"; day: string; startMin: number; item?: PlanItem }`)
- Modify: `src/components/calendar/menu-entries.ts`:
  - `MenuAction` gains `"add-leg" | "add-event" | "edit-leg" | "edit-event" | "walk-instead" | "drive-instead"`.
  - `slotEntries` adds `{ action: "add-leg", label: "Add a leg (train, flight, walk)…" }` after add-stop, and `{ action: "add-event", label: "Add an event…" }` after add-visit.
  - `blockEntries`: a flight or train → Edit… (`edit-leg`), NEXT, DELETE; an event → Edit… (`edit-event`), DELETE.
  - A drive gets a new opts field `arrivesAt?: PlanItem` (the block the drive runs into, from `driveEnds`' index): it adds "Walk instead" when that block isn't a walk and "Drive instead" when it is. No entry for the evening drive.
- Modify: `src/components/calendar/usePlanMenus.tsx` (wire the actions: `walk-instead` → `run(() => setArriveByAction(arrivesAt.id, "walk"))`; expose `editLeg(item)` that opens the right sheet)
- Modify: `src/components/calendar/DndCalendar.tsx` (render `LegPanel` / `EventPanel` inside `PhoneSheet` for the new views, like the `find` view at l.437)
- Test: `src/components/calendar/LegPanel.test.tsx`, `EventPanel.test.tsx`, `menu-entries.test.ts`

**LegPanel**, built on `SelectionPanel` with `actions` = error line + the main button:
- Heading "Add a leg" (or "Edit flight" / "Edit train"), and the subtitle `"<formatShortDate(day)> · after <afterTitle>"` when opened from a block.
- A segmented control with four `<button aria-pressed>`: Drive, Train, Flight, Walk. It starts on Flight, or on the kind being edited; editing a leg hides Drive and Walk.
- **Train/Flight:** From and To `PlaceField`s (`kind` airport/station). Then Leaves and Lands, each a `<select>` of trip days plus `<input type="time">`; the labels are `Leaves (${clockLabel(from)})` and `Lands (${clockLabel(to)})`, falling back to "Leaves" / "Lands" before a place is picked. Then "Flight number, booking code (optional)" (for a train: "Train number, booking code (optional)"). Then the mockup's note.
  - Button: "Add flight" / "Add train" / "Save". The panel doesn't run `checkLeg` itself, because it needs zones and tz-lookup stays off the client. The server checks, and the panel shows its message on the error line.
- **Drive/Walk:** a To `PlaceField` and the button "Add stop" → `addStopByAction`.

**EventPanel:** Name, Organiser (optional), Venue (optional `PlaceField`), First day, Last day (defaults to First day), From, To. Button "Add event" / "Save".

- [ ] **Step 1: Write the failing tests**

```ts
it("adds a flight with the times typed in", async () => { /* pick From ZRH, To CPH (mock searchPlacesTextAction), Leaves Thu 09:10, Lands Thu 11:05, click "Add flight" → addLegAction called with { kind:"flight", leaves:{day,min:550}, lands:{day,min:665}, bookingRef:null } */ });
it("labels the times with each place's clock", async () => { /* after picking: "Leaves (Zürich time)", "Lands (Copenhagen time)" */ });
it("keeps the button outside the scrolling body", () => { /* the button is inside SelectionPanel's actions slot: follow the existing SelectionPanel.test pattern */ });
it("Walk adds a stop reached on foot", async () => { /* → addStopByAction(key, place, {afterItemId}, "walk") */ });
it("shows the server's message", async () => { /* addLegAction → {ok:false,error:"Lands before it leaves: check the days and times."} shown */ });
it("offers Add a leg and Add an event on an empty slot", () => expect(slotEntries([]).map((e) => e.action)).toEqual(["add-start","add-stop","add-leg","add-visit","add-event","add-lunch","add-finish","hotel-night"]));
it("offers Walk instead on a drive between two blocks", () => { /* blockEntries(drive,{canMap:true, arrivesAt: visit}) includes "Walk instead" */ });
```

- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run `npx vitest run src/components/calendar` and `tsc`.**
- [ ] **Step 5: Commit** `feat(calendar): Add a leg and Add an event sheets, Walk instead`

---

### Task 8: What guests see: trip page, email, calendar file, map

**Files:**
- Modify: `src/components/itinerary/ItineraryPage.tsx`:
  - `KIND_ORDER` gets flight 0, train 0, event 0.
  - Rows per day come from `itemsOnDay`.
  - A leg's first or only piece shows **title** and then `legLine(item)`. A `last` piece shows `Lands 13:05 at ZRH (flight from GRU)`, using `shortPlaceName` on both ends.
  - An event shows the title, `subtitle` and the range.
  - `bookingRef` shows as `· LX 93` when present.
  - `today` = `tripToday(trip)`.
- Modify: `src/lib/email/overview.ts`:
  - `lines()` gets cases for flight / train (`legLine`) and event (title · organiser).
  - Days are built from `itemsOnDay`.
  - The summary adds `· N flights` / `· N trains` when there are any.
- Modify: `src/lib/trips/ics.ts`: a flight or train is written with UTC `DTSTART:…Z` / `DTEND:…Z` from `utcMinutes` with `zone`/`toZone`. It goes in every day's file it touches (filter with `itemsOnDay`, but write the whole row's times), and keeps `UID:${id}@trips.wolthers.com`. Everything else stays floating.
- Modify: `src/lib/email/static-map.ts`: markers for leg endpoints (place and toPlace); no line.
- Modify: `src/lib/trips/describe.ts`: `dayCountLine` doesn't count a walk as drive time; it adds `· 1 flight` when there is one.
- Modify: `src/components/calendar/VisitPopover.tsx` caller in `DndCalendar.tsx:469`: `timeZone={item.zone ?? timeZone}`.
- Test: `ItineraryPage.test.tsx`, `src/lib/email/overview.test.ts`, `src/lib/trips/ics.test.ts`, `describe.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it("lists an overnight flight on the day it leaves and the day it lands", () => { /* Mon: "Flight GRU → ZRH" + "Leaves 21:40 São Paulo time · lands Tue 15 Sep 13:05 Zürich time · 11 h 25 min"; Tue: "Lands 13:05 at ZRH (flight from GRU)" */ });
it("doesn't show the booking code to a public viewer", () => { /* bookingRef null → no "LX 93" */ });
it("writes a flight in UTC in the calendar file", () => {
  const ics = buildDayIcs(tripWith(gruZrh), "2026-09-14");
  expect(ics).toContain("DTSTART:20260915T004000Z"); // 21:40 São Paulo (UTC-3)
  expect(ics).toContain("DTEND:20260915T110500Z");   // 13:05 Zürich (UTC+2 in September)
});
it("emails the flight line and counts flights", () => { /* summary contains "1 flight" */ });
```

- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run `npx vitest run src/components/itinerary src/lib` and `tsc`.**
- [ ] **Step 5: Commit** `feat(trip page): flights, trains and events on the trip page, in the email and the calendar file`

---

### Task 9: Plan route keeps legs and events; weather follows the landing

**Files:**
- Modify: `src/lib/planner/plan-trip.ts`:
  - `oldIds` (l.~147) keeps rows where `isLegKind(r.kind) || r.kind === "event"`.
  - `frame.days` is filtered to days with no leg or event piece (`itemsOnDay(groupBlocks, d).some(...)`).
  - `PlanTripResult` gains `skippedDays: string[]`.
- Modify: wherever the Plan route result is shown (grep `needs_confirm` in `src/components`): add `"${days} have a flight or event, so Plan route left them as they are"`, built from `formatShortDate` joined with " and ".
- Modify: `src/lib/weather/trip-weather.ts` (`weatherPlaceFor`): use `exitPlace` of the day's last block (via `itemsOnDay`).
- Test: `src/lib/planner/plan-trip.test.ts`, `src/lib/weather/trip-weather.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
it("keeps flights, trains and events when it replaces the plan", async () => { /* previous rows include a flight and an event → neither id is in the delete */ });
it("leaves days with a flight or event alone and says so", async () => { /* skippedDays ["2026-09-16"]; no visit scheduled that day */ });
it("plans a trip with no legs exactly as before", async () => { /* existing fixture, skippedDays [] and same rows */ });
it("forecasts the day after landing where the flight landed", () => { /* weatherPlaceFor → CPH */ });
```

- [ ] **Step 2: Run them and see them fail.** **Step 3: Implement.** **Step 4: Run `npx vitest run src/lib` and `tsc`.**
- [ ] **Step 5: Commit** `feat(planner): Plan route keeps flights and events and leaves their days alone`

---

### Task 10: Sample overseas trip, look check, full run

**Files:**
- Modify: `src/app/dev/sample-trip.ts`: add `sampleOverseasTrip()`, the mockup's week (key `SCTA-SEP27`, Mon 14 – Thu 17 Sep 2026). It has: an overnight GRU 21:40 → ZRH 07:05 flight; the drive to the hotel; meetings at the hotel; a Zürich HB → Basel SBB train 11:00–12:00 and back 14:15–15:15; the SCTA dinner event 19:00–22:00 with organiser "Swiss Coffee Trade Association"; a ZRH 09:10 → CPH 11:05 flight; a walk. All hand-built rows, with drives included as the planner would lay them.
- Modify: `src/app/dev/calendar/page.tsx`: `?trip=overseas` picks it.

- [ ] **Step 1:** `npx next dev -p 3100`. Check `/dev/calendar?trip=overseas` and `/dev/calendar` in headless Chrome over CDP at 390×844 and at 1440×900, the same way as the 2026-12-07 phone layout check (see the handoff). Things to check:
  - The Brazil sample looks unchanged.
  - The grid runs to 24:00 on the overseas trip.
  - The landing piece reads "lands 07:05".
  - The night row says "On the flight GRU → ZRH".
  - The Add a leg sheet's button sits at the bottom, without a scroll, at 390×844.
- [ ] **Step 2:** Publish the screenshots as a claude.ai artifact for Daniel (he's on SSH, so localhost doesn't reach him).
- [ ] **Step 3:** `npx tsc --noEmit -p .` is clean and `npx vitest run` passes in full. On a loaded machine, rerun failures one file at a time and report which were load.
- [ ] **Step 4: Commit** `chore(dev): an overseas sample trip for the calendar`
- [ ] **Step 5:** Ask Daniel for the OK to push. Then `git fetch`, `git merge --ff-only origin/main` on main, `git merge --no-ff feat/trip-planner -m "Merge feat/trip-planner: flights, trains, walks and events"`, and push main and the branch.
