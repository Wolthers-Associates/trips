# Calendar start, finish and stops — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can put a pickup, a drop-off and any stop on the calendar from a right-click menu, and the route joins up from start to finish with drive times, "N min short" warnings, any hotel for any night, and a full-height foldable drawer.

**Architecture:** Start, stop and finish are new `trip_plan_items.kind` values, so every reader (trip page, email, .ics, grid) treats them as rows. The route rules live in one pure module (`src/lib/planner/chain.ts`). It decides each day's first and last drive, which neighbours join, which drives fall short, and where each drive goes from and to. A group's blocks are read only through `blocksOfGroup`. Server actions for the new blocks sit in a new `block-actions.ts`, and the calendar gets a context menu, a Find a place panel, an Edit dialog and a drawer, each in its own file, so `DndCalendar.tsx` stays small.

**Tech Stack:** Next 16.1 (App Router, server actions), React 19.2, Tailwind 4 (`cal-*` / `it-*` tokens in `src/app/globals.css`), @dnd-kit/core 6, Supabase (service role via `createAdminClient`), Google Places API (New) and Routes API through `GOOGLE_MAPS_SERVER_KEY`, vitest 4 with @testing-library/react on jsdom 26.

**Spec:** [`../specs/2026-12-04-calendar-start-finish-stops-design.md`](../specs/2026-12-04-calendar-start-finish-stops-design.md), approved by Daniel on 2026-12-04. Read it with this plan; section numbers below (7.6 etc.) refer to it. Handoff: [`../handoffs/2026-12-04-calendar-start-finish-stops-handoff.md`](../handoffs/2026-12-04-calendar-start-finish-stops-handoff.md).

## Global Constraints

- **Deadline:** live on trips.wolthers.com, and checked by Daniel, by Sat 12 Dec 2026. Aim for Thu 10 Dec. **Nothing deploys Sun 13 – Fri 18 Dec.**
- **SQL:** never run SQL against the database. Daniel pastes it. **`supabase/migrations/20261205_plan_item_stop_kinds.sql` (Task 1) is applied:** Daniel ran it on 2026-12-04, and the check query returned `trip_plan_items_kind_check` with all eight kinds. Task 1 still writes the file, with exactly that SQL, so the repo records it.
- **Git:** a second session shares this checkout and commits `docs/superpowers/specs/*groups*`. Stage only your own paths (`git add <paths>`, never `-A` or `.`). Never `git stash`. Never commit `.impeccable/`. If a commit hits `index.lock`, wait a few seconds and retry. One commit per task on `feat/trip-planner`.
- **Shipping:** push `main` only, and only after Daniel says go. Before every push run `npx vitest run`, `npx tsc --noEmit` and `npx next build`, all clean. Merge with `git checkout main && git merge --ff-only feat/trip-planner && git push origin main && git checkout feat/trip-planner`.
- **Live database:** it is shared with sys. Never touch RIC-DEC26 without Daniel's OK. For end-to-end checks, ask Daniel before creating a `TEST-…` trip, and delete it afterwards.
- **Staff only:** every new action calls `requireStaff()`. Menus, warnings, Find a place, the Edit dialog and the drawer exist only in `DndCalendar` (the staff calendar). Guests and clients see the new blocks as rows, never warnings, and never `notes`.
- **Group membership:** route code reads a group's blocks only through `blocksOfGroup(items, groupId)` (Task 2). That covers replanning, drives, warnings, Plan route, mirroring and the hotel search bias. Do not write a new `i.groupId === …` filter for route purposes anywhere else. This was Daniel's approval condition.
- **Numbers from the spec:**
  - Default lengths: start 15 min, stop 30 min, finish 15 min. A visit stays 120 (`DEFAULT_VISIT_MIN`) and lunch is 60.
  - Next destination = previous end + drive, **rounded up to 5 min**, on the same day, and never later than 23:45 (1425).
  - Drives under 2 km are skipped (`MIN_DRIVE_M`).
  - A morning drive starting before 05:00 (300) is an "early start".
  - Long press: 500 ms, cancelled by more than 6 px of movement.
  - Google search: 300 ms after typing stops, at least 3 characters, on both the client and the server.
  - The drawer starts at 1024 px (`lg`). Tap targets are at least 44 px (`[@media(hover:none)]:min-h-11`).
- **Copy, exactly:**
  - Titles: "Pick up · {place}", "Drop off · {place}", "{place}" for a stop.
  - Menu on an empty slot: "Start here (pick up)…", "Add a stop (hotel, town or address)…", "Add a company visit…", "Lunch here", "Finish here (drop off)…", "Hotel for this night…".
  - Menu on a block: "Edit…", "Add next destination…", "Delete", "Change restaurant…", "Open in Google Maps".
  - Menu on a hotel night: "Change hotel…", "Remove".
  - Drawer: "← Suppliers". Find a place tabs: "Hotel", "Town or address", "Company". Heading "Next destination after {title}".
  - Warnings: "{N} min short", "early start".
  - Confirm: "Delete {title}?" and "{name} has confirmed this visit. Delete it anyway?", with the buttons "Cancel" and "Delete".
- **Colours:** use `cal-*` and `it-*` tokens only. Hex values or Tailwind palette colours fail `globals.test.ts` and `ItineraryPage.test.tsx`. Don't add tokens; the token count is pinned at 23.
- **Names:** companies are always `companyDisplayName(name, fantasy_name)`.
- **Files:** stay under about 2000 lines each; `DndCalendar.tsx` should end below about 450.
- **Test mocks:** client components that import a new server-action module need that module mocked in `CalendarPage.test.tsx` and `DndCalendar.test.tsx`, as `@/app/trips/[key]/actions` is today.
- **Baseline at `86649ea`:** 69 files and 369 tests pass, and `tsc` is clean.

## Review Focus

1. **A late next destination.** If the previous block ends at 22:30 and the drive is 3 h, the new block goes on the same day at 23:45, ending 23:59. It never goes at 25:30 or onto the next day, and the drive then shows "N min short". Pinned in Task 4.
2. **Touch: drag versus menu.** A press that moves 7 px before 500 ms is a drag and opens no menu. A long press opens the menu and does **not** also open the visit popover when the finger lifts. Pinned in Tasks 7 and 10.
3. **Blocks after a finish.** Later the same day, there is no drive across the finish. The next morning starts from that night's hotel if one is set, else from the trip's start, and never from the drop-off place. Pinned in Task 2.
4. **What guests see.** The read-only calendar never shows "min short" or "early start", and the trip page never shows a stop's notes to a visitor. Pinned in Tasks 1 and 3.
5. **Search cost and failure.** Fewer than 3 characters, or fast typing, sends no Google request. This holds on the client (debounce) and on the server (the action returns `[]` without calling Google). If Google fails, the panel shows a message and doesn't crash. Pinned in Tasks 6 and 8.

---

### Task 1: New kinds, the SQL, and every reader

**Files:**
- Create: `supabase/migrations/20261205_plan_item_stop_kinds.sql`
- Modify: `src/lib/trips/types.ts:2` (`PlanItemKind`)
- Modify: `src/components/itinerary/ItineraryPage.tsx:16,61-62` and `ItineraryPage.test.tsx`
- Modify: `src/lib/email/overview.ts:37-59` and `overview.test.ts`
- Modify: `src/components/calendar/WeekGrid.tsx:15-19` (`dayRoute`)
- Modify: `src/components/calendar/PlanBlock.tsx:6-12,27-30` and `PlanBlock.test.tsx`
- Modify: `src/components/calendar/CalendarPage.tsx:14-19` (legend)
- Test: `src/lib/trips/ics.test.ts`, `src/lib/trips/describe.test.ts`

**Interfaces:**
- Produces: `PlanItemKind = "visit" | "drive" | "meal" | "overnight" | "other" | "start" | "finish" | "stop"`.
- Produces: `export const PLACE_KINDS = ["start", "stop", "finish"] as const` and `export type PlaceKind = (typeof PLACE_KINDS)[number]` in `types.ts`.

- [ ] **Step 1: Write the SQL file.** It drops the kind check under whatever name it has, so it doesn't matter that the constraint was created unnamed (`20261026_trip_planner.sql:53`):

```sql
-- Calendar start, finish and stops (spec: docs/superpowers/specs/2026-12-04-calendar-start-finish-stops-design.md, 7.10).
-- Safe before the new code ships: no shipped code writes these kinds, and every reader shows them as plain rows.
begin;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.trip_plan_items'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table public.trip_plan_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.trip_plan_items
  add constraint trip_plan_items_kind_check
  check (kind in ('visit','drive','meal','overnight','other','start','finish','stop'));
commit;
notify pgrst, 'reload schema';

-- Check afterwards (one row, listing the eight kinds):
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.trip_plan_items'::regclass and pg_get_constraintdef(oid) like '%kind%';
```

- [ ] **Step 2: Write the failing tests.**
  - `ItineraryPage.test.tsx`, `"shows a pickup, a stop and a drop-off as rows with their town"`: a day holding `start` "Pick up · Tivoli São Paulo" (town "São Paulo", 05:00), `stop` "Varginha" (town "Varginha") and `finish` "Drop off · Guarulhos airport (GRU)" (town "Guarulhos"). Each title and town is shown, in time order. The day header reads "No visits", because start and finish aren't counted as visits.
  - Same file, `"never shows a stop's notes to a visitor"`: a `stop` with `notes: "gate code 1234"` rendered with `isStaff={false}`. `queryByText("gate code 1234")` is null.
  - `overview.test.ts`: a `start` with title "Pick up · Hotel Unique" and town "São Paulo" renders the line `"05:00 Pick up · Hotel Unique, São Paulo"` in the text body. A `start` titled "Pick up · Tivoli São Paulo" with town "São Paulo" renders `"05:00 Pick up · Tivoli São Paulo"`, without the town repeated.
  - `ics.test.ts`: a `finish` at 15:00–15:15 gives one `VEVENT` with `SUMMARY:Drop off · Guarulhos airport (GRU)`.
  - `PlanBlock.test.tsx`: `blockClass(item({ kind: "start" }))`, `"stop"` and `"finish"` each equal `"bg-cal-card border border-cal-swatch-line text-cal-ink"`. A start block shows its town line.
- [ ] **Step 3: Run them to see them fail.** Run `npx vitest run src/components/itinerary src/lib/email src/lib/trips src/components/calendar/PlanBlock.test.tsx`. Expect FAIL, as type errors and missing town lines.
- [ ] **Step 4: Implement.**
  - `KIND_ORDER` gains `start: 0, stop: 0, finish: 0`.
  - On the trip page, the town line (`subline`) shows `place.town` for visits **and** for the three place kinds.
  - `overview.ts` adds a case for the three place kinds: the title plus `, {town}` when the title doesn't already contain the town (the same rule as `overnight`).
  - `dayRoute` uses the towns of `visit`, `start`, `stop` and `finish`.
  - In `PlanBlock`, the three place kinds get the class above, a semibold title and their town line.
  - The legend gains `{ label: "Pick up, stop, drop off", swatch: \`${swatch} border-cal-swatch-line bg-cal-card\` }`.
  - Leave `.ics` and `describe.ts` as they are; their tests only pin the behaviour.
- [ ] **Step 5: Run the tests.** Same command → PASS. Then `npx vitest run` and `npx tsc --noEmit` → clean.
- [ ] **Step 6: Commit.** Stage the files above, then `git commit -m "feat(plan): start, stop and finish kinds, shown by the trip page, email, .ics and calendar"`. (The SQL is already applied on the live database.)

### Task 2: How the route joins up (spec 7.6)

**Files:**
- Create: `src/lib/planner/membership.ts`, `src/lib/planner/chain.ts`, `src/lib/planner/chain.test.ts`
- Create: `src/lib/planner/replan-scope.ts`, `src/lib/planner/replan-scope.test.ts`
- Modify: `src/lib/planner/drives.ts:37-51,73-80`, `drives.test.ts`
- Modify: `src/lib/planner/replan.ts:12-32`, `replan.test.ts`

**Interfaces:**
- Produces `blocksOfGroup(items: PlanItem[], groupId: string): PlanItem[]` in `membership.ts`. Today it is `items.filter((i) => i.groupId === groupId)`; a comment says it is the one place a group's membership is read (spec 7.6 rule 5).
- Produces, in `drives.ts`:
  - `placedBlocks(dayItems: PlanItem[]): PlanItem[]` (today's `placed`, now exported). It returns non-drive, non-overnight items with a place and a start, sorted by start.
  - **The sort convention, documented at the top of the file:** a drive's `sort` is the index, in `placedBlocks(day)`, of the block it drives into. The morning drive is 0, the drive from block i−1 to block i is i, and the evening drive is the number of blocks. Tasks 3 and 11 rely on it.
- Produces, in `chain.ts`:
  - `joins(a: PlanItem, b: PlanItem): boolean`, which is `a.kind !== "finish" && b.kind !== "start"`.
  - `dayEnds(groupItems: PlanItem[], day: string, trip: { startPlace: Place | null; endPlace: Place | null }): { morningFrom: Place | null; eveningTo: Place | null }`.
- Produces, in `replan-scope.ts`:
  - `replanGroup(tripId: string, groupId: string): Promise<void>` rebuilds every trip day.
  - `replanFor(tripId: string, groupId: string, kinds: PlanItemKind[], days: string[]): Promise<void>` rebuilds every day when `kinds` includes `start` or `finish`, and otherwise `daysAround(days, end_date)`. It reads `start_date` and `end_date` from `trips`, and calls `replanDay` from `./replan` so that tests mocking `@/lib/planner/replan` still see each day.

`dayEnds` is the algorithm the spec states in words. It is written out here because the tests alone don't fix it:

```ts
const blocks = placedBlocks(groupItems.filter((i) => i.day === day));
// Rule 1: where the first drive comes from.
let morningFrom: Place | null = null;
if (blocks[0]?.kind !== "start") {
  const earlier = groupItems.filter((i) => i.day < day && i.place && i.kind !== "drive");
  const lastDay = earlier.map((i) => i.day).sort().pop();
  const onLast = earlier.filter((i) => i.day === lastDay);
  const hotel = onLast.find((i) => i.kind === "overnight");
  const last = placedBlocks(onLast).pop();
  morningFrom = hotel?.place ?? (last && last.kind !== "finish" ? last.place : null) ?? trip.startPlace;
}
// Rule 3: where the last drive goes.
const later = groupItems.some((i) => i.day > day && i.kind !== "drive" && i.kind !== "overnight");
const hasFinish = groupItems.some((i) => i.kind === "finish");
const eveningTo = !blocks.length || blocks.at(-1)!.kind === "finish" || later || hasFinish ? null : (trip.endPlace ?? trip.startPlace);
```

- [ ] **Step 1: Write the failing tests** in `chain.test.ts`. Use `item()` from `@/test/trip-fixture`, with `gru`, `tivoli`, `guaxupe` and `santos` as places.
  - `"gives Monday a morning drive from the trip's start when Sunday is empty"`: the trip starts at `gru`, and COOXUPE is on Mon 14 at 09:00–11:00. `dayEnds([coox], "2026-12-14", trip)` equals `{ morningFrom: gru, eveningTo: gru }`. This is RIC-DEC26.
  - `"starts the morning from the previous night's hotel"`: add an `overnight` on Sun 13 at `tivoli`. `morningFrom` is `tivoli`.
  - `"has no drive into a day that opens with a pickup"`: a `start` at 05:00 at `tivoli`, then COOXUPE. `morningFrom` is null.
  - `"doesn't join across a finish to the next day"` (Review Focus 3): the trip starts at `santos`. Wed has a visit, then a `finish` at `gru` 15:00. Thu has a visit. Thursday's `morningFrom` is `santos`. With a Wed `overnight` at `tivoli` added, it is `tivoli`.
  - `"sends no drive home once the trip has a finish"`: on the last day with blocks, ending in a visit, while a `finish` exists on an earlier day, `eveningTo` is null. A day whose last block is a `finish` also has a null `eveningTo`.
  - `"sends no drive home while later days have blocks"`: `eveningTo` is null.
  - `joins`: finish→visit is false, visit→start is false, stop→visit is true.

  In `drives.test.ts`:
  - `"no drive leaves a finish or enters a start"`: take [visit A 09:00–11:00, `finish` F 12:00–12:15, visit B 15:00] with legs for A→F and F→B. Only A→F comes out, with `sort: 1`. Take [visit A, `start` S 14:00, visit B]: only S→B comes out, with `sort: 2`.

  In `replan-scope.test.ts`, with `replanDay` mocked and a trip from 2026-12-13 to 2026-12-18:
  - `replanFor(t, g, ["start"], ["2026-12-15"])` calls `replanDay` for all six days.
  - `replanFor(t, g, ["stop"], ["2026-12-15"])` calls it for the 15th and 16th.
  - `replanFor(t, g, ["visit"], ["2026-12-18"])` calls it for the 18th only.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/planner`. Expect FAIL (module not found).
- [ ] **Step 3: Implement.**
  - Write `membership.ts` and `chain.ts` as above.
  - In `drives.ts`, export `placedBlocks`. Skip a between-pair when `!joins(prev, next)`, in both `neededLegs` and `layoutDrives`, so legs that aren't needed are never fetched.
  - In `replan.ts`, read `blocksOfGroup(trip.items, groupId)`, take `{ morningFrom, eveningTo }` from `dayEnds(groupItems, day, trip)`, and delete the old inline rules.
  - Write `replan-scope.ts`.
  - Update `replan.test.ts`: its existing case must still pass, and add one case where a Mon visit gets a "Depart Guarulhos" morning drive although Mon isn't the trip's first date.
- [ ] **Step 4: Run the tests.** Same command → PASS. Then the full suite and `tsc` → clean.
- [ ] **Step 5: Commit.** `feat(route): days join up from start to finish; one place reads a group's blocks`

### Task 3: Warnings, drive ends and Google Maps links (spec 7.8)

**Files:**
- Modify: `src/lib/planner/chain.ts` and `chain.test.ts`
- Modify: `src/components/calendar/PlanBlock.tsx` and `PlanBlock.test.tsx`
- Modify: `src/components/calendar/DndCalendar.tsx` (`renderBlock` passes `warning`)
- Test: `src/components/calendar/CalendarPage.test.tsx`

**Interfaces:**
- Consumes: `placedBlocks`, the sort convention and `dayEnds` (Task 2), and `blocksOfGroup`.
- Produces, in `chain.ts`:
  - `driveWarnings(groupItems: PlanItem[]): Map<string, string>`, from drive id to `"{N} min short"` or `"early start"`. It works day by day:
    - a drive with `sort` 0 whose `startMin < 300` is an `"early start"`;
    - a drive with `0 < sort < blocks.length` and `short = drive.endMin - blocks[sort].startMin > 0` is `` `${short} min short` ``.
  - `driveEnds(groupItems: PlanItem[], drive: PlanItem, trip: { startPlace: Place | null; endPlace: Place | null }): { from: Place; to: Place } | null`, following the sort convention:
    - `sort` 0 goes from `morningFrom` to `blocks[0]`;
    - `sort` i goes from `blocks[i-1]` to `blocks[i]`;
    - `sort` equal to the number of blocks goes from the last block to `eveningTo`;
    - anything else is null.
  - `mapsUrl(from: LatLng, to: LatLng): string`, giving `https://www.google.com/maps/dir/?api=1&origin={lat},{lng}&destination={lat},{lng}&travelmode=driving`.
- Produces: `PlanBlock` takes the prop `warning?: string | null`. A drive with a warning gets `bg-cal-error text-cal-error-ink`, and the warning shows as its first, semibold line.

- [ ] **Step 1: Write the failing tests.**

```ts
// chain.test.ts — RIC: 07:00 pickup in São Paulo, COOXUPE 09:00, 3 h 50 of driving
const pickup = item({ id: "p", day: D, kind: "start", startMin: 420, endMin: 435, place: tivoli });
const coox = item({ id: "c", day: D, kind: "visit", startMin: 540, endMin: 660, place: guaxupe });
const drive = item({ id: "d", day: D, kind: "drive", startMin: 435, endMin: 665, sort: 1 });
expect(driveWarnings([pickup, coox, drive]).get("d")).toBe("125 min short");
expect(driveWarnings([pickup, { ...coox, startMin: 665 }, drive]).has("d")).toBe(false); // exactly fits
expect(driveWarnings([coox, item({ id: "m", day: D, kind: "drive", startMin: 290, endMin: 540, sort: 0 })]).get("m")).toBe("early start");
expect(driveEnds([pickup, coox, drive], drive, { startPlace: gru, endPlace: null })).toEqual({ from: tivoli, to: guaxupe });
expect(mapsUrl({ lat: -23.5, lng: -46.6 }, { lat: -21.3, lng: -46.7 })).toBe(
  "https://www.google.com/maps/dir/?api=1&origin=-23.5,-46.6&destination=-21.3,-46.7&travelmode=driving");
```

  Also: `driveEnds` for the evening drive (sort = 2) on a trip with no finish returns `to: trip.endPlace ?? trip.startPlace`. A sort-0 drive on a day with no blocks returns null.
  - `PlanBlock.test.tsx`: `<PlanBlock item={drive} warning="125 min short" />` shows "125 min short" and has class `bg-cal-error`.
  - `CalendarPage.test.tsx`, `"warns staff of a short drive and never shows it to others"` (Review Focus 4): use `johJohTrip` with Exporter moved to start 30 min before the "Depart for Varginha" drive ends. The staff render shows "30 min short"; the `isStaff={false}` render has no "min short" text.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/planner/chain.test.ts src/components/calendar`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.** In `DndCalendar`, build one map, `trip.groups.flatMap((g) => [...driveWarnings(blocksOfGroup(trip.items, g.id))])`, and pass `warning={warnings.get(item.id)}` through `DraggableBlock` to `PlanBlock`. `ReadOnlyCalendar` passes nothing.
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(calendar): staff see "N min short" and "early start" on drives`

> **Optional early ship (ask Daniel):** Tasks 1–3 write no new kinds, so they can go live before the SQL is applied. That gives RIC-DEC26's Monday its morning drive once any change on Sun 13 or Mon 14 rebuilds those days.

### Task 4: Adding start, stop, finish and lunch; next destination timing; mirroring

**Files:**
- Create: `src/lib/trips/blocks.ts`, `src/lib/trips/blocks.test.ts`
- Create: `src/app/trips/[key]/action-helpers.ts`, moving `attempt`, `MESSAGES`, `ActionResult`, `tripForKey`, `touchPlan`, `revalidateTrip` and `snap15` out of `actions.ts`
- Create: `src/app/trips/[key]/block-actions.ts` (`"use server"`), `block-actions.test.ts`
- Modify: `src/app/trips/[key]/actions.ts`, which imports the helpers, re-exports `type ActionResult`, and changes:
  - `addVisitAction` (line ~149), taking `at: BlockAt`;
  - `moveItemAction` (line ~120), now calling `replanFor` with the item's kind.
- Modify: `src/components/calendar/DndCalendar.tsx:119`, where a dragged supplier now calls `addVisitAction(trip.key, id, { day, startMin })`

**Interfaces:**
- Consumes: `replanFor` and `blocksOfGroup` (Task 2), `getLeg`, `ensureGroupId`, `locateCompany`, and `PlaceKind` (Task 1).
- Produces, in `blocks.ts` (pure, shared by client and server):
  - `type BlockPlace = { name: string; placeId: string | null; lat: number; lng: number; town: string | null }`
  - `type BlockAt = { day: string; startMin: number } | { afterItemId: string }`
  - `BLOCK_MINUTES: Record<PlaceKind, number>`, which is `{ start: 15, stop: 30, finish: 15 }`; `LUNCH_BLOCK_MIN = 60`; `LATEST_START_MIN = 1425`
  - `blockTitle(kind: PlaceKind, placeName: string): string`
  - `arrivalMin(prevEndMin: number, driveS: number): number`, which is `Math.ceil((prevEndMin + driveS / 60) / 5) * 5`
  - `timedBlocks(groupItems: PlanItem[]): PlanItem[]`: kinds `visit | meal | start | stop | finish` with a start time, sorted by day and then start. Overnights don't count, because the hotel the night before a pickup is where the pickup happens.
  - `mirrorUpdates(groupItems: PlanItem[]): { startPlace?: Place; endPlace?: Place }`. It sets `startPlace` when the first timed block is a `start`, and `endPlace` when the last is a `finish`. It never clears either one (spec 7.1).
- Produces, in `block-actions.ts`:
  - `addBlockAction(key: string, kind: PlaceKind, place: BlockPlace, at: BlockAt): Promise<ActionResult<{ id: string; title: string }>>`
  - `addLunchAction(key: string, day: string, startMin: number): Promise<ActionResult<{ id: string }>>` inserts a `meal` titled "Lunch", 60 min long, with no place. With no place it changes no drives, so there is no replan.
- Produces, in `actions.ts`: `addVisitAction(key: string, companyId: string, at: BlockAt): Promise<ActionResult>`.
- Produces `mirrorTripEnds(tripId: string, groupId: string): Promise<void>`, exported from `action-helpers.ts` so `actions.ts` and `block-actions.ts` can both use it. It loads the view, applies `mirrorUpdates(blocksOfGroup(...))`, and writes `trips.start_place` / `end_place` as `{ label: place.label, lat, lng, town, placeId }`. `moveItemAction` calls it after moving a `start` or `finish`.

**How `at` turns into a time:**
- `{ day, startMin }` (a right-click) snaps the start to 15 minutes and checks the day is within the trip (`DAY_OUT_OF_RANGE`). The group is `ensureGroupId`.
- `{ afterItemId }` (next destination) reads the previous item. Its day and group are reused.
  - The start is `min(LATEST_START_MIN, arrivalMin(prev.end ?? prev.start, leg.durationS))`, with `leg = getLeg(prev place, new place)`.
  - If the previous item has no place, the start is `ceil5(prev end)`.
  - `ends_at = min(1439, start + length)`.
- Rows are written with:
  - `place_name`, `place_id`, `town`, `lat` and `lng`;
  - `location_precision: "place"` and `sort: 0`.
- After the insert, call `replanFor(..., [kind], [day])`, then `mirrorTripEnds` for a start or finish, then `touchPlan` and `revalidateTrip`.

- [ ] **Step 1: Write the failing tests.**
  - `blocks.test.ts`:
    - `blockTitle("start", "Tivoli São Paulo")` is `"Pick up · Tivoli São Paulo"`, `"finish"` gives `"Drop off · Guarulhos airport (GRU)"`, and a `"stop"` gives the bare name.
    - `arrivalMin(315, 13_820)` is 550.
    - `mirrorUpdates`:
      - [Sun `overnight`, Mon `start` 05:00] gives `{ startPlace: tivoli }`;
      - [Mon visit, Wed `start`] gives `{}`;
      - [Thu visit, Fri `finish`] gives `{ endPlace: gru }`;
      - [Wed `finish`, Thu visit] gives `{}`.
  - `block-actions.test.ts`, using `fakeAdmin`, with `replanDay`, `getLeg` and `requireStaff` mocked as in `actions.test.ts`, on a trip from 2026-12-13 to 2026-12-18:
    - `"adds a pickup at the clicked time, snapped, and makes it the trip's start"`: `addBlockAction("K", "start", tivoliPlace, { day: "2026-12-14", startMin: 307 })` returns `{ ok: true, value: { id, title: "Pick up · Tivoli São Paulo" } }`. The row has `kind: "start"`, `starts_at: "05:00"`, `ends_at: "05:15"` and `place_name: "Tivoli São Paulo"`. `trips.start_place.label` is `"Tivoli São Paulo"`. `replanDay` is called for all six days.
    - `"places the next destination at arrival, rounded up to 5"`: with the previous item ending 05:15 and a leg of 13 820 s, the stop starts at `"09:10"` and ends at `"09:40"`.
    - `"never places a next destination past 23:45"` (Review Focus 1): with the previous item ending 22:30 and a 3 h leg, the result is `starts_at "23:45"`, `ends_at "23:59"`, and the same `day` as the previous item.
    - `"a mid-trip pickup doesn't move the trip's start"`: with a Mon visit present, adding a Wed `start` leaves `start_place` unchanged.
    - `"refuses a day outside the trip"`.
    - `"adds a company as the next destination at arrival"`: `addVisitAction("K", "c1", { afterItemId })` with `locateCompany` mocked starts the visit at `arrivalMin` and keeps its 120 min.
    - `"moving a pickup rebuilds every day"`: `moveItemAction` on a `start` calls `replanDay` for all six days.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/trips/blocks.test.ts "src/app/trips/[key]"`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.**
  - `action-helpers.ts` is a plain server module, not `"use server"`.
  - `actions.ts` keeps every existing export working; `actions.test.ts` must pass unchanged.
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(plan): add a pickup, stop, drop-off or lunch; next destination at arrival time`

### Task 5: Edit and delete

**Files:**
- Modify: `src/lib/trips/blocks.ts` and `blocks.test.ts`
- Modify: `src/app/trips/[key]/block-actions.ts` and `block-actions.test.ts`
- Modify: `src/app/trips/[key]/action-helpers.ts` (`MESSAGES`)

**Interfaces:**
- Produces, in `blocks.ts`:
  - `type BlockPatch = { title?: string; place?: BlockPlace; day?: string; startMin?: number; endMin?: number; notes?: string | null }`
  - `deleteConfirm(item: PlanItem): { text: string; confirmLabel: "Delete" | "Remove" }`. Its output by case:
    - a confirmed visit: `"{title} has confirmed this visit. Delete it anyway?"`;
    - a declined visit: `"{title} has declined this visit. Delete it anyway?"`;
    - a visit with a `statusNote` or a host: `"Delete {title}? Its note and host go with it."`;
    - an `overnight`: `"Remove {hotel name} from {formatShortDate(day)}?"` with the label "Remove", where the hotel name is the title without "Overnight · ";
    - anything else: `"Delete {title}?"`.
- Produces, in `block-actions.ts`:
  - `updateBlockAction(itemId: string, patch: BlockPatch): Promise<ActionResult>` works on `start | stop | finish` only. Anything else throws `BAD_BLOCK`.
  - `deleteItemAction(itemId: string): Promise<ActionResult>` works on any kind except `drive`, which throws `DRIVE_IS_CALCULATED`.
- New `MESSAGES` entries:
  - `BAD_BLOCK`: "Only pick-ups, stops and drop-offs are edited here."
  - `BAD_TIMES`: "The end time must be after the start time."
  - `DRIVE_IS_CALCULATED`: "Drives are calculated from the plan and can't be deleted."

**What `updateBlockAction` does:**
- The day must be inside the trip.
- If only `startMin` changes, the length is kept.
- A trimmed empty title keeps the old title.
- If the place changes and the old title was `blockTitle(kind, old place_name)`, the title becomes `blockTitle(kind, new name)`.
- Afterwards it calls `replanFor(…, [kind], [oldDay, newDay])`, then `mirrorTripEnds` for a start or finish, then `touchPlan` and `revalidateTrip`.

**What `deleteItemAction` does:** it deletes the row, calls `replanFor(…, [kind], [day])`, then `touchPlan` and `revalidateTrip`. It does not mirror, so the trip's start and finish stay as they were.

- [ ] **Step 1: Write the failing tests.**
  - The `deleteConfirm` cases, including `"Cooxupé has confirmed this visit. Delete it anyway?"` and `{ text: "Remove Tivoli São Paulo from Sun 13 Dec?", confirmLabel: "Remove" }`.
  - `"moves a stop to another day and rebuilds both days and the ones after"`: going from the 15th to the 17th calls `replanDay` for the 15th, 16th, 17th and 18th.
  - `"refuses an end before the start"`: `{ startMin: 600, endMin: 540 }` gives the `BAD_TIMES` text and leaves the row unchanged.
  - `"renames a default title when the place changes"`: "Pick up · Tivoli São Paulo" becomes "Pick up · Hotel Unique". A custom title stays as it was.
  - `"deletes a confirmed visit and its answer"`: the row is gone.
  - `"refuses to delete a drive"`: the result is the `DRIVE_IS_CALCULATED` text.
  - `"deleting the finish rebuilds every day and leaves end_place"`.
  - `"refuses to edit a visit here"` gives the `BAD_BLOCK` text.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/trips/blocks.test.ts "src/app/trips/[key]/block-actions.test.ts"`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.**
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(plan): edit and delete pickups, stops, drop-offs, visits, meals and hotel nights`

### Task 6: Finding any place by name (spec 7.3, 7.7)

**Files:**
- Create: `src/lib/places/text-search.ts`, `src/lib/places/text-search.test.ts`
- Modify: `src/app/trips/[key]/block-actions.ts` and its test (`searchPlacesTextAction`)
- Modify: `src/app/trips/[key]/actions.ts:277-321`
  - `suggestPlacesAction` takes its `near` from `blocksOfGroup`.
  - `setOvernightAction` takes `hit: PlaceHit & { town?: string | null }` and uses `hit.town ?? (town from the day's blocks)`.
- Modify: `action-helpers.ts` `MESSAGES`, adding `PLACES_FAILED`: "Google search isn't answering. Try again in a minute."

**Interfaces:**
- Produces: `type TextHit = PlaceHit & { town: string | null }`.
- Produces `searchPlacesText(query: string, opts: { lodging: boolean; bias: LatLng | null }): Promise<TextHit[]>`. It throws `PLACES_FAILED` when the response is not ok or the request throws.
  - It POSTs to `https://places.googleapis.com/v1/places:searchText`.
  - The field mask is `places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.addressComponents`.
  - The body is `{ textQuery, languageCode: "pt-BR", regionCode: "BR", pageSize: 10 }`. When `lodging` is set it adds `includedType: "lodging"`. When there is a bias it adds `locationBias: { circle: { center: { latitude, longitude }, radius: 50000 } }`.
  - A hit's `town` is the address component of type `locality`, else `administrative_area_level_2`.
  - Hits without a location are dropped.
- Produces `searchPlacesTextAction(key: string, query: string, opts: { lodging: boolean; day: string; afterItemId?: string }): Promise<ActionResult<TextHit[]>>`.
  - It checks staff first.
  - If `query.trim().length < 3`, it returns `[]` without calling Google.
  - The bias comes from the main group's `blocksOfGroup`. It is the first of these that exists:
    1. the after-item's place;
    2. the last of `placedBlocks` on `day`;
    3. `dayEnds(...).morningFrom`, which already falls back to the trip's start;
    4. null, meaning only `regionCode` (Brazil) applies.

- [ ] **Step 1: Write the failing tests.**
  - `text-search.test.ts`, with `fetch` stubbed:
    - the body has `includedType: "lodging"` only when `lodging` is set;
    - it has `locationBias.circle.radius === 50000` with the center when there is a bias, and no `locationBias` without one;
    - `regionCode: "BR"` and `pageSize: 10` are always there;
    - `town` comes from `locality`;
    - it throws `PLACES_FAILED` on a 403.
  - In the action test:
    - `"doesn't call Google for fewer than 3 letters"` (Review Focus 5): `searchPlacesTextAction("K", "ti", …)` gives `{ ok: true, value: [] }`, and `fetch` isn't called.
    - `"biases to the day's last block"`.
    - `"says so when Google fails"`: the result is the `PLACES_FAILED` text.
    - `"sets a hotel on a day with no blocks"`: `setOvernightAction` with `{ ..., town: "São Paulo" }` writes `town: "São Paulo"`.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/places "src/app/trips/[key]"`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.**
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(places): find any hotel, town or address by name, biased to the trip`

### Task 7: Menu, long press and confirm (building blocks)

**Files:**
- Create: `src/components/calendar/ContextMenu.tsx` and `ContextMenu.test.tsx`
- Create: `src/components/calendar/useLongPress.ts` and `useLongPress.test.ts`
- Create: `src/components/calendar/ConfirmDialog.tsx` and `ConfirmDialog.test.tsx`

**Interfaces:**
- Produces `ContextMenu({ x, y, label, entries, onClose }: { x: number; y: number; label: string; entries: MenuEntry[]; onClose: () => void })`, with `type MenuEntry = { label: string; onSelect: () => void }`.
  - It renders in a portal to `document.body`, `fixed z-50`, kept inside the window with an 8 px margin. Measure it in `useLayoutEffect`, as `SupplierHover.tsx:61-79` does.
  - The list is `role="menu"` with `aria-label={label}`. Each entry is a `<button role="menuitem">` with `[@media(hover:none)]:min-h-11`.
  - The first entry takes focus. ArrowDown and ArrowUp wrap round, and Home and End jump.
  - Escape, Tab, a pointerdown outside, a scroll (window, capture) or a resize all close it.
  - Picking an entry calls `onClose()` and then `onSelect()`.
  - On close, focus returns to the element that had it before.
- Produces `useLongPress(onLongPress: (at: { x: number; y: number }) => void, opts?: { ms?: number; slop?: number }): { handlers: Pick<React.DOMAttributes<Element>, "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel">; consumeClick: () => boolean }`.
  - The defaults are `ms` 500 and `slop` 6.
  - Only `pointerType` "touch" or "pen" starts the timer.
  - Moving more than `slop`, lifting the finger or cancelling clears it.
  - After it fires, `consumeClick()` returns true **once**.
- Produces `ConfirmDialog({ text, confirmLabel, onConfirm, onCancel }: { text: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void })`.
  - It is `role="alertdialog"` with `aria-modal`.
  - "Cancel" takes focus first. Escape cancels.

- [ ] **Step 1: Write the failing tests.**
  - `ContextMenu`:
    - `"moves through entries with the arrow keys and picks with Enter"`;
    - `"closes on Escape and returns focus"`;
    - `"closes on a click outside and on scroll"`;
    - `"stays inside the window"`: with `innerWidth` set to 800, `offsetWidth` stubbed to 200 and `x` at 750, `style.left` is `"592px"`.
  - `useLongPress`: use `renderHook` and fake timers, calling `result.current.handlers.onPointerDown({ pointerType: "touch", clientX: 10, clientY: 10 } as never)` directly, since jsdom's PointerEvent support doesn't matter that way.
    - `"fires after 500 ms"`;
    - `"doesn't fire if the finger moves 7 px first"` (Review Focus 2);
    - `"doesn't fire when lifted at 400 ms"`;
    - `"ignores a mouse"`;
    - `"swallows exactly one click after firing"`.
  - `ConfirmDialog`:
    - `"focuses Cancel; Escape cancels; Delete confirms"`.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/components/calendar/ContextMenu.test.tsx src/components/calendar/useLongPress.test.ts src/components/calendar/ConfirmDialog.test.tsx`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.**
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite.
- [ ] **Step 5: Commit.** `feat(calendar): context menu, long press and confirm dialog`

### Task 8: Find a place panel and the Edit dialog

**Files:**
- Create: `src/components/calendar/FindPlacePanel.tsx` and `FindPlacePanel.test.tsx`
- Create: `src/components/calendar/BlockEditDialog.tsx` and `BlockEditDialog.test.tsx`

**Interfaces:**
- Consumes:
  - `addBlockAction`, `updateBlockAction` and `searchPlacesTextAction` (Tasks 4–6);
  - `addVisitAction` and `setOvernightAction`;
  - `/api/companies/search`;
  - `hotelsComUrl`, `companyDisplayName` and `companyPlace`.
- Produces `type FindPurpose`:

```ts
type FindPurpose =
  | { kind: "add"; block: PlaceKind; day: string; startMin: number }
  | { kind: "add-visit"; day: string; startMin: number }
  | { kind: "next"; afterItemId: string; afterTitle: string; day: string }
  | { kind: "hotel"; day: string; groupId: string }
  | { kind: "edit-place"; itemId: string; day: string };
```

- Produces `FindPlacePanel({ tripKey, purpose, adults, onDone, children }: { …; onDone: (added: { id: string; title: string; kind: PlaceKind } | null) => void; children?: React.ReactNode })`.
  - **Heading by purpose:**
    - "Start here (pick up) · {Mon 14 Dec}, {05:00}", "Add a stop · …" and "Finish here (drop off) · …";
    - "Add a company visit · …";
    - "Next destination after {afterTitle}";
    - "Hotel for this night · {Sun 13 Dec}";
    - "Change place".
  - **Tabs**, always in the order Hotel · Town or address · Company:
    - `add` shows Hotel and Town or address;
    - `add-visit` shows Company;
    - `next` shows all three and opens on Company;
    - `hotel` shows Hotel;
    - `edit-place` shows Hotel and Town or address.
  - **Search:**
    - It runs 300 ms after the last keystroke, from 3 characters, and again when the tab changes.
    - The Hotel and Town tabs call `searchPlacesTextAction(tripKey, q, { lodging: tab === "hotel", day, afterItemId })`. The Company tab fetches `/api/companies/search?q=`.
    - With fewer than 3 characters it shows `children` (the nearby hotel suggestions, given only for `hotel`), or else "Type at least 3 letters."
    - With no results it shows "Nothing found. Try another name." When the action errors, it shows the error text.
  - **Result rows:** name, then address, town and rating ("4.5 rating"). Hotel rows get the Hotels.com link, as in `PlacesPanel`. Tabs and rows are at least 44 px tall on touch (`[@media(hover:none)]:min-h-11`).
  - `FindPurpose` is exported from `FindPlacePanel.tsx`.
  - **What a pick does:**
    - `add` calls `addBlockAction(key, block, place, { day, startMin })`;
    - `next` with a place calls `addBlockAction(key, "stop", place, { afterItemId })`;
    - `next` or `add-visit` with a company calls `addVisitAction(key, id, at)`;
    - `hotel` calls `setOvernightAction(key, groupId, day, hit)`;
    - `edit-place` calls `updateBlockAction(itemId, { place })`.
    - Afterwards: `router.refresh()`, then `onDone` with `{ id, title, kind }` when a start or stop was added, or `null` otherwise.
  - `BlockPlace` is built from a hit as `{ name, placeId, lat, lng, town }`.
- Produces `BlockEditDialog({ item, days, onChangePlace, onClose }: { item: PlanItem; days: string[]; onChangePlace: () => void; onClose: () => void })`.
  - It is a `role="dialog"` labelled `Edit {title}`.
  - Fields: Title; Place (the place label and a "Change place…" button); Day (a select of `formatShortDate` days); Starts and Ends (`type="time"`); Notes (a textarea with placeholder "Staff only").
  - Save calls `updateBlockAction(item.id, { title, day, startMin, endMin, notes })`. On success: refresh and close. On error: show the text.
  - Escape closes.

- [ ] **Step 1: Write the failing tests**, with fake timers and both server-action modules mocked.
  - `"waits 300 ms and 3 letters before searching"` (Review Focus 5): typing "ti" makes no call. Typing "tiv" makes no call at 299 ms and one call at 300 ms. Typing "tivo" within 300 ms still makes one call in total.
  - `"shows the nearby hotels until you type"`.
  - `"adds a pickup from a hotel result"`: `addBlockAction` is called with `("K", "start", { name: "Tivoli São Paulo", placeId: "p1", lat, lng, town: "São Paulo" }, { day: "2026-12-14", startMin: 300 })`, and `onDone` gets `{ id, title, kind: "start" }`.
  - `"next destination: a company becomes a visit at arrival"`: `addVisitAction("K", "c1", { afterItemId: "p" })`.
  - `"shows Google's failure as text"`: the mock returns `{ ok: false, error: "Google search isn't answering. Try again in a minute." }`.
  - `"heading for next destination"`: "Next destination after Pick up · Tivoli São Paulo".
  - `BlockEditDialog`:
    - `"saves times as minutes"`: 05:30–06:00 is sent as `startMin: 330, endMin: 360`;
    - `"shows the server's error"`;
    - `"Change place… calls onChangePlace"`.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/components/calendar/FindPlacePanel.test.tsx src/components/calendar/BlockEditDialog.test.tsx`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.**
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(calendar): Find a place (hotel, town or address, company) and the Edit dialog`

### Task 9: The drawer (spec 7.0)

**Files:**
- Create: `src/components/calendar/SideDrawer.tsx` and `SideDrawer.test.tsx` (including the `useDrawerFolded` hook)
- Modify: `src/components/calendar/SupplierPanel.tsx`, so the Plan route button is pinned at the bottom, and `SupplierPanel.test.tsx`
- Modify: `src/components/calendar/PlacesPanel.tsx:85`, changing the empty hotel text to "No visits this day to search near. Search by name above."
- Modify: `src/components/calendar/DndCalendar.tsx`, where views replace the `placeTarget` state

**Interfaces:**
- Consumes: `FindPlacePanel` and `FindPurpose` (Task 8), and `PlacesPanel`.
- Produces `useDrawerFolded(): [boolean, (folded: boolean) => void]`.
  - It starts `false` and reads `localStorage["trips.calendar.drawer"] === "folded"` in an effect, so there's no hydration mismatch.
  - The setter writes the value.
- Produces `SideDrawer({ folded, onFold, back, children }: { folded: boolean; onFold: (folded: boolean) => void; back: (() => void) | null; children: React.ReactNode })`.
  - It is an `<aside>`, `lg:h-full lg:flex-none lg:border-l lg:border-cal-border lg:bg-cal-panel`, `lg:w-[300px]` when open and `lg:w-8` folded. It pushes the week; it never overlays it.
  - A handle button sits on the left edge, `hidden lg:flex`, at least 44 px tall, with `aria-expanded={!folded}` and `aria-label` "Fold the side panel" or "Open the side panel".
  - When folded, the content is `lg:hidden`. It is hidden, **not unmounted**, so ticked suppliers survive.
  - The "← Suppliers" button shows when `back` is set.
  - The body is `lg:min-h-0 lg:flex-1 lg:overflow-y-auto`.
  - Below 1024 px it stays a stacked column under the calendar, as today.
- Produces `export type DrawerView`, in `SideDrawer.tsx`, used by `DndCalendar` and Task 10:
  - `{ kind: "suppliers" } | { kind: "find"; purpose: FindPurpose } | { kind: "lunch"; day: string; itemId: string }`
  - `show(view)` sets the view and unfolds the drawer. `SupplierPanel` stays mounted and is hidden when another view shows.
  - The hotel view is `FindPlacePanel` with purpose `hotel`, with `<PlacesPanel target={{ kind: "hotel", … }} />` as its `children`.
  - "Choose hotel" and a meal click open views.
  - `onDone(added)` opens `{ kind: "find", purpose: { kind: "next", afterItemId: added.id, afterTitle: added.title, day } }` (with the `day` of the purpose that added it) when a start or stop was added, and otherwise returns to the suppliers.
- `SupplierPanel` is `flex flex-col lg:h-full lg:min-h-0 lg:rounded-none lg:border-0`. The rows and search sit in a scroller marked `data-scroll`, with `lg:flex-1 lg:overflow-y-auto`. The Plan route button and the report sit in a footer, `flex-none`, outside the scroller.

- [ ] **Step 1: Write the failing tests.**
  - `SideDrawer.test.tsx`:
    - `"folds and remembers it"`: clicking the handle sets `aria-expanded="false"` and `localStorage["trips.calendar.drawer"] === "folded"`. A fresh mount reads it back after its effect runs.
    - `"shows ← Suppliers only in another view"`.
  - `SupplierPanel.test.tsx`: `"pins Plan route outside the scrolling list"`, i.e. `button.closest("[data-scroll]")` is null.
  - `CalendarPage.test.tsx`:
    - `"Choose hotel opens the hotel view in the drawer and ← Suppliers returns"`: the heading "Hotel for this night · Tue 6 Jul" shows, the suppliers list is hidden but still in the DOM, and "← Suppliers" brings it back.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/components/calendar`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.** Keep `PlacesPanel`'s drag-to-night working (the existing tests).
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(calendar): full-height drawer, one view at a time, folds away`

### Task 10: The right-click menu, wired (spec 7.2)

**Files:**
- Create: `src/components/calendar/menu-entries.ts` and `menu-entries.test.ts`
- Create: `src/components/calendar/usePlanMenus.tsx`
- Modify: `src/components/calendar/DndCalendar.tsx`, which handles the column, block and night events
- Test: `src/components/calendar/CalendarPage.test.tsx`

**Interfaces:**
- Consumes:
  - `ContextMenu`, `useLongPress` and `ConfirmDialog` (Task 7);
  - `BlockEditDialog` (Task 8);
  - the drawer's `show` (Task 9);
  - `deleteItemAction` and `addLunchAction` (Tasks 4–5);
  - `deleteConfirm`, `driveEnds`, `mapsUrl` and `blocksOfGroup`;
  - `VisitPopover`.
- Produces in `menu-entries.ts`:
  - `type MenuAction` is one of `"add-start" | "add-stop" | "add-visit" | "add-lunch" | "add-finish" | "hotel-night" | "edit-visit" | "edit-block" | "next" | "delete" | "change-restaurant" | "open-maps" | "change-hotel" | "remove-hotel"`.
  - `slotEntries()` returns the six slot entries, in the order in Global Constraints.
  - `blockEntries(item: PlanItem, opts: { canMap: boolean })`:
    - a visit gets Edit… (`edit-visit`), Add next destination… and Delete;
    - a start or stop gets Edit… (`edit-block`), Add next destination… and Delete;
    - a finish gets Edit… and Delete;
    - a meal gets Change restaurant… and Delete;
    - a drive gets Open in Google Maps when `canMap`, and `[]` otherwise.
  - `nightEntries(overnight: PlanItem | undefined)` gives Change hotel… and Remove, or just Hotel for this night… when there is no hotel.
  - Each entry is `{ action: MenuAction; label: string }`.
- Produces `usePlanMenus(args: { trip: TripView; show: (v: DrawerView) => void; openVisit: (item: PlanItem) => void }): { openSlot(day: string, startMin: number, at: { x: number; y: number }): void; openBlock(item: PlanItem, at: { x: number; y: number }): void; openNight(day: string, overnight: PlanItem | undefined, at: { x: number; y: number }): void; overlays: React.ReactNode }`.
  - It owns the menu, edit and confirm state and the switch from action to behaviour.
  - `open-maps` calls `window.open(mapsUrl(from, to), "_blank", "noopener")`.
  - Delete confirms with `deleteConfirm(item)`, then calls `deleteItemAction` and `router.refresh()`.
  - `add-lunch` calls `addLunchAction`, then shows the lunch view for the new id.
- **In `DndCalendar`:**
  - **Columns:** `DroppableColumn` gets `onContextMenu`, long-press handlers, `tabIndex={0}`, `aria-label="{Mon 14 Dec}: add to this day"` and an `onKeyDown` for the ContextMenu key and Shift+F10, which opens the slot menu at 09:00.
    - The time comes from `minutesAt(clientY - rect.top, { pxPerHour })`, rounded to 15 and kept between 0 and 1425.
    - Events whose target is inside `[data-block]` are left to the block.
  - **Blocks:**
    - `DraggableBlock` has `data-block` and `tabIndex={0}`.
    - Its `onContextMenu` calls `preventDefault` and `stopPropagation`.
    - Long press is composed with dnd-kit: `onPointerDown={(e) => { listeners?.onPointerDown?.(e); lp.handlers.onPointerDown?.(e); }}`.
    - ContextMenu or Shift+F10 opens the menu at the block's rect.
    - `onClick` returns early when `lp.consumeClick()` (Review Focus 2).
    - `start`, `stop` and `finish` become draggable like visits.
  - **Nights:** `OvernightSlot` gets `onContextMenu` and a long press too.
  - **iOS:** the grid wrapper gets `select-none [-webkit-touch-callout:none]`. `preventDefault` only happens in these handlers, so the browser's menu still works outside the grid.

- [ ] **Step 1: Write the failing tests.**
  - `menu-entries.test.ts` checks each list's labels exactly, in order.
  - In `CalendarPage.test.tsx`, as staff, with `block-actions` mocked:
    - `"right-clicking an empty part of a day offers the six slot entries"`: `fireEvent.contextMenu` on the first day column, then `getAllByRole("menuitem")` shows the six labels.
    - `"Shift+F10 on a focused visit opens its menu"`: Edit…, Add next destination… and Delete.
    - `"Start here (pick up)… opens Find a place in the drawer"`: the heading starts with "Start here (pick up) · Tue 6 Jul".
    - `"deleting a confirmed visit asks first"`: Delete on Cooxupé shows "Cooxupé has confirmed this visit. Delete it anyway?". Cancel calls nothing; Delete calls `deleteItemAction`.
    - `"a drive offers Open in Google Maps"`: right-click the "Depart Santos" drive, choose the entry, and `window.open` is called with a `https://www.google.com/maps/dir/?api=1&origin=` URL.
    - `"a long press on a visit opens the menu, and lifting doesn't open the popover"` (Review Focus 2): use pointer events with `pointerType: "touch"` and fake timers, then click. There is a menu and no `dialog` named "Visit Cooxupé".
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/components/calendar`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.** Then check `DndCalendar.tsx` is below about 450 lines.
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(calendar): right-click menu to add, edit and delete; long press on the iPad; Shift+F10`

### Task 11: Plan route with start, stop and finish blocks (spec 7.9.1)

**Files:**
- Create: `src/lib/planner/anchors.ts` and `anchors.test.ts`
- Modify: `src/lib/planner/schedule.ts:28-39,60-66,116` and `schedule.test.ts`
- Modify: `src/lib/planner/plan-trip.ts:47-75,86-115,158-170` and `plan-trip.test.ts`

**Interfaces:**
- Consumes: `blocksOfGroup`, `replanGroup` (Task 2), `loadTripView`, and the sort convention.
- Produces `planFrame(groupItems: PlanItem[], trip: { startDate: string; endDate: string; startPlace: Place | null; endPlace: Place | null }): { origin: Place; destination: Place; days: string[]; firstDayStartMin?: number; arriveByMin?: number } | null`. The anchors are the group's `start`, `stop` and `finish` blocks with a time, sorted.
  - **Origin:** the first anchor's place when it is a `start`, else `trip.startPlace`. With neither, the function returns null.
  - **Destination:** the last anchor's place when it is a `finish`, else `trip.endPlace ?? origin`.
  - **Days:** `tripDays(start ? start.day : startDate, finish ? finish.day : endDate)`.
  - `firstDayStartMin` is `start.endMin`, when there is a start.
  - `arriveByMin` is `finish.startMin`, when there is a finish.
- Produces, in `ScheduleInput`:
  - `firstDayStartMin?: number`: the initial `t`, which defaults to `dayStart`;
  - `lastDayHomeByMin?: number`, replacing `LAST_DAY_HOME_BY` (default 1380).
- **`planTrip` changes:**
  - It builds the frame from `blocksOfGroup((await loadTripView(tripId, { kind: "public" })).items, groupId)`. A null frame throws `TRIP_HAS_NO_START`.
  - It keeps the `start`, `stop` and `finish` rows, which are not in `oldIds`.
  - When the group has any anchor, it ends with `replanGroup(tripId, groupId)`, so the drives join through the kept blocks and the warnings show any clash.
  - In `toRows`, a drive's `sort` is the number of placed blocks (visit or meal with a place and a start) before it on its day, which is the sort convention. Other rows keep their running counter.
  - With no anchors, it plans exactly as today.

- [ ] **Step 1: Write the failing tests.**
  - `anchors.test.ts`:
    - a Mon 05:00–05:15 `start` at `tivoli` and a Fri 15:00 `finish` at `gru` give `{ origin: tivoli, destination: gru, days: [Mon … Fri], firstDayStartMin: 315, arriveByMin: 900 }`;
    - with no anchors and no `startPlace`, the result is null;
    - with only a `stop`, the frame comes from the trip dates and places.
  - `schedule.test.ts`:
    - `firstDayStartMin: 315` puts the first drive at 315;
    - `lastDayHomeByMin: 900` turns a visit that would end at 16:00 plus 2 h home into `unscheduled`.
  - `plan-trip.test.ts`:
    - `"keeps a pickup and plans from it"`: with an existing `start` row on day 2 at 06:00–06:15, the start row survives a replace, no visit lands on day 1, and day 2's first visit starts after 06:15.
    - `"rebuilds the drives through kept blocks"`: `replanGroup` (mock `@/lib/planner/replan-scope`) is called once; with no anchors it isn't called.
    - `"drives carry the sort convention"`: day 1's drives have `sort` 0 for the morning drive and then the number of blocks before each.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/lib/planner`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces.**
- [ ] **Step 4: Run the tests.** Same command → PASS, then the full suite and `tsc`.
- [ ] **Step 5: Commit.** `feat(planner): Plan route starts at a pickup, ends at a drop-off, keeps stops`

### Task 12: Sample data, screenshots, checks and shipping

**Files:**
- Modify: `src/app/dev/sample-trip.ts` and `sample-trip.test.ts`

- [ ] **Step 1: Add sample data.** Add a `start` ("Pick up · Hotel Guaxupé", day 2 at 07:00), a `stop` (Varginha town centre, day 3), a `finish` ("Drop off · Guarulhos airport (GRU)", last day at 15:00) and one drive that is 30 min short. Extend `sample-trip.test.ts` to expect each kind once.
- [ ] **Step 2: Take screenshots.** Use Puppeteer from `/Users/danielwolthers/.claude/skills/chrome-devtools/scripts/node_modules/puppeteer` with system Chrome, `setViewport` and `emulateMediaFeatures`, as `scratchpad/shots/slice-b/shoot.cjs` did. Intercept `/api/companies/search`. Shoot `/dev/calendar` in Light and Dark at 1440 and at 1180 (touch):
  - the slot menu;
  - a block menu;
  - the drawer showing Find a place and showing Next destination;
  - the drawer folded;
  - the Edit dialog;
  - the "30 min short" drive.

  Also shoot `/dev/trip?audience=visitor`, which shows the new rows and no warnings. **Publish them to a claude.ai artifact; Daniel is on SSH.** Never send localhost links.
- [ ] **Step 3: Verify.** Run `npx vitest run`, `npx tsc --noEmit` and `npx next build`, all clean, and quote the counts against the baseline of 69 files and 369 tests.
- [ ] **Step 4: Commit.** `chore(dev): sample trip shows a pickup, a stop, a drop-off and a short drive`
- [ ] **Step 5: Ask Daniel.**
  - The SQL is already applied (2026-12-04).
  - Ask for the go to push.
  - Then merge with the command in Global Constraints.
- [ ] **Step 6: Smoke test.** With Daniel's OK, on a throwaway `TEST-…` trip, run the handoff's 10-step smoke test at 1440 and at 1180 touch. Report each step's result, and delete the trip afterwards.
