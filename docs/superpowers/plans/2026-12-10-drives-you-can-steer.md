# Drives You Can See and Steer, and Guests at a Meal: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can see drives while dragging, send a drive somewhere else with the evening following it, add things after a drive, put guests on a meal, and never lose what they typed.

**Architecture:** A drive stays a computed row. Pure functions in `src/lib/planner` work out what a change touches, and one server action applies it. The drag preview runs `layoutDrives` in the browser with the legs the plan already holds and an estimate for the rest. Guests are a JSON list on the meal row. Typed text goes in localStorage beside the note drafts.

**Tech Stack:** Next 16 App Router, React 19, dnd-kit, Tailwind 4 (`cal-*`, `it-*` tokens), Supabase service role, vitest + Testing Library.

**Spec:** [2026-12-10-drives-you-can-steer-design.md](../specs/2026-12-10-drives-you-can-steer-design.md)

## Global Constraints

- Branch `feat/trip-planner`. Stage paths explicitly; never `.impeccable/`. Another session commits here: `EmailOverviewDialog.tsx` and `CalendarPage.test.tsx` are dirty with its work, so never stage its hunks.
- Push only with Daniel's OK. Nothing deploys 13–18 Dec 2026.
- The `guests` column must exist before the code that reads it ships.
- Drive rows are deleted and made again on every replan: never send a drive's id to the server, send `{groupId, day, sort}`.
- Only `blocksOfGroup` reads group membership. Companies show as `companyDisplayName`.
- "Still in the old town" is 15 km (`SAME_TOWN_KM = 15`). Supplier visits never move.
- Copy from the spec: "Change where this goes…", "Add a stop after this drive…", "Add a company visit after this drive…", "{Meal} after this drive", "Move to {town}", "Joining us", "Add a person or company", "Not saved yet", "Discard".
- An estimate keeps the app's existing "≈" mark (the spec wrote "~").
- Every file under ~2000 lines; new UI in new files.
- Checks: `npx vitest run <path>`, `npx tsc --noEmit`.

## Review Focus

1. **The plan changed since the panel opened** (a colleague moved the hotel): the move is refused with "The plan changed meanwhile…", nothing is half-moved. Task 1.
2. **Only a lunch is in the old town** (no stop, no night): the route must still go to the new town rather than lose the drive. Task 1.
3. **A block added after a drive that arrives exactly when the next block starts** must sort before that block. Task 3.
4. **Plan route on a trip with a guest dinner** keeps the dinner and its guests, and no second dinner appears. Task 4.
5. **A draft older than the plan**: a time typed before a colleague moved the block must not undo the move. Task 7.

---

### Task 0: A drive says from where to where

Asked by Daniel on 2026-12-10, on the overview email: "depart from city name to city name (we need that too)".

**Files:** Create `src/lib/planner/drive-titles.ts` + test. Modify `drives.ts`, `load.ts`, `types.ts` (`PlanItem.route?: { from: string; to: string } | null`), `PlanBlock.tsx`.

**Interfaces:**
```ts
/** Every drive's title and route, worked out from the blocks around it: rows saved earlier read the same. */
export function withDriveTitles(items: PlanItem[], trip: { startPlace: Place | null; endPlace: Place | null }): PlanItem[];
```

- [ ] Tests: "Depart from Guaxupe to Carmo do Paranaíba"; into a flight "Depart from Patrocínio to UDI (check-in)"; a restaurant without a town takes the town of a place within 15 km; within one town "Depart for COOXUPE"; walks keep "Walk to …"; a drive whose ends can't be found keeps its stored title; the calendar block shows "Guaxupe → Carmo do Paranaíba".
- [ ] Implement, run, commit.

### Task 1: What moves with a drive, and the action that moves it

**Files:** Create `src/lib/planner/reroute.ts`, `src/app/trips/[key]/reroute-actions.ts`. Modify `action-helpers.ts` (MESSAGES), `actions.ts` (`suggestPlacesAction`). Tests beside each.

**Interfaces (produces):**
```ts
export const SAME_TOWN_KM = 15;
export type DriveRef = { groupId: string; day: string; sort: number };
export type Reroute =
  | { kind: "own"; item: PlanItem }                 // into a visit, flight, train or event
  | { kind: "home"; last: PlanItem; to: Place }     // the drive to the trip's end
  | { kind: "town"; to: Place; lines: PlanItem[]; stays: PlanItem[] };
export function reroute(groupItems: PlanItem[], drive: { day: string; sort: number; kind: "drive" } & PlanItem, trip): Reroute | null;
export function isTownNight(i: PlanItem): boolean;  // a night in a town, hotel still to choose
// reroute-actions.ts
export async function rerouteDriveAction(key: string, ref: DriveRef, was: LatLng, to: BlockPlace & { lodging: boolean }, itemIds: string[]): Promise<ActionResult<{ town: string; night: { day: string; groupId: string } | null; meals: { id: string; day: string; startMin: number }[] }>>;
```

- [ ] Tests for `reroute`: an evening drive to check-in, dinner and hotel in Guaxupé gives those three as `lines`; the next morning's breakfast there is a line and COOXUPE 09:00 is in `stays`; a block after the group leaves town isn't listed; into a visit is `own`; the last day's drive home is `home`; a restaurant 10 km out counts, one 20 km out doesn't.
- [ ] Tests for the action: stop takes place and short name, keeps time and notes; meal becomes "Dinner" with no place, guests untouched; night becomes `Overnight · Varginha` with the town's place id; a hotel pick makes the night that hotel; an unticked id is untouched; an id outside `lines` is ignored; only a lunch ticked keeps "Lunch" with the town as its place (Review Focus 2); `was` more than 1 km from where the drive goes now returns the PLAN_CHANGED message and writes nothing (Review Focus 1); both days are replanned; not staff is refused.
- [ ] Hotel suggestions search near a town night's own place; otherwise as today.
- [ ] Implement, run, commit `feat(calendar): move an evening to another town in one go`.

### Task 2: The panel, and a drive you can click

**Files:** Create `src/components/calendar/ReroutePanel.tsx`. Modify `menu-entries.ts`, `usePlanMenus.tsx`, `SideDrawer.tsx` (DrawerView), `FindPlacePanel.tsx`, `DndCalendar.tsx`. Tests: `ReroutePanel.test.tsx`, `menu-entries.test.ts`, `CalendarPage.test.tsx` only if it can be done without touching the other session's hunk.

**Interfaces:** `MenuAction` gains `"reroute"`. `DrawerView` gains `{ kind: "reroute"; ref: DriveRef }`. `FindPurpose` gains `{ kind: "reroute"; day: string; from: string }`, and `FindPlacePanel` gains `onPickPlace?: (hit: TextHit, lodging: boolean) => void`.

- [ ] Tests: "Change where this goes…" is a drive's first entry; into a visit it opens the visit, into a flight its sheet; after picking Varginha every line is ticked and says what it becomes; unticking one leaves its id out; with none ticked the button is disabled; `stays` are listed; after the move it offers Choose hotel and Choose restaurant; a plain click on a drive opens its menu.
- [ ] The hotel row shows "· choose hotel" after a town night.
- [ ] Implement, run, commit.

### Task 3: Add something after a drive

**Files:** Modify `src/lib/trips/blocks.ts` (BlockAt), `action-helpers.ts` (`resolveAt`), `block-actions.ts` (`addMealAction`, search `near`), `menu-entries.ts`, `usePlanMenus.tsx`, `FindPlacePanel.tsx`.

**Interfaces:**
```ts
export type BlockAt = { day: string; startMin: number } | { afterItemId: string; beforeItemId?: string } | { beforeItemId: string };
// drive with sort 0 -> { beforeItemId: first }; else { afterItemId: prev, beforeItemId: next if any }
export async function addMealAction(key: string, at: BlockAt): Promise<ActionResult<{ id: string; day: string; startMin: number }>>;
```

- [ ] Tests: after a 14:53 arrival a stop starts 14:55; before the day's first block it ends in time for the drive on to it; arriving exactly at the next block's start puts it 5 minutes before (Review Focus 3); the meal entry is named by arrival ("Dinner after this drive" from 18:00); searches look near where the drive arrives.
- [ ] Implement, run, commit.

### Task 4: Guests on a meal, saved and shown

**Files:** Create `supabase/migrations/20261210_meal_guests.sql`, `src/lib/trips/guests.ts`, `src/lib/companies/save-contact.ts` (moved out of `addVisitHostAction`), `src/app/trips/[key]/guest-actions.ts`. Modify `types.ts`, `load.ts`, `plan-trip.ts`, `PlanBlock.tsx`, `ItineraryPage.tsx`, `overview.ts`, `actions.ts`.

**Interfaces:**
```ts
export type MealGuest = { contactId: string | null; name: string; company: string | null };
export const GUEST_LIMITS = { people: 30, name: 80 } as const;
export function parseGuests(json: unknown): MealGuest[];
export function guestsLine(guests: MealGuest[] | undefined): string;   // "with Felipe Souza (COOXUPE), Ana Lima (Expocacer)"
export async function setMealGuestsAction(itemId: string, guests: { contactId: string | null; name: string }[]): Promise<ActionResult>;
export async function addMealContactAction(itemId: string, companyId: string, person: NewContact): Promise<ActionResult<MealGuest>>;
```

- [ ] Tests: the line's wording; bad JSON is left out; names and companies come from sys, not from the browser, for a contact; an inactive contact is refused; only meals take guests; a visitor gets names and companies but no `contactId`; calendar, itinerary and email show the line; Plan route keeps the meal and plans no second one of that name that day (Review Focus 4); the visit host tests still pass unchanged.
- [ ] Implement, run, commit.

### Task 5: "Joining us" in the meal panel

**Files:** Create `src/components/calendar/MealGuests.tsx` + test. Modify `PlacesPanel.tsx` (a `children` slot over the restaurants), `DndCalendar.tsx`.

- [ ] Tests: lists guests with a remove button each; offers the companies visited the day before, that day and the day after, then a search; picking one lists its people, offices headed; two ticks from one company and one from another end in a list of three; a typed name with no company is added; "+ Add someone" saves to sys under the company; a refused save puts the list back and says why.
- [ ] Implement, run, commit.

### Task 6: Drives while dragging

**Files:** Create `src/lib/routing/estimate.ts` (`estimateLeg` moved, re-exported by `legs.ts`), `src/lib/planner/preview.ts`. Modify `DndCalendar.tsx`, `PlanBlock.tsx`. Add `supplierPlaceAction` to `actions.ts`.

**Interfaces:**
```ts
export function knownLegs(trip: TripView): Map<string, Leg>;
export function previewDrives(trip: TripView, items: PlanItem[], days: string[]): PlanItem[]; // items, with those days' drives laid out again
```

- [ ] Tests: dragging a visit an hour later moves its drive in and out by an hour with the same length; to another day both days change; a new pair is an estimate; nothing changed returns the same drives; a plain meal changes nothing; a too-short gap warns through `driveWarnings`; in the component, the carried block's preview drive shows during the drag and stays after the drop until the plan changes.
- [ ] A supplier from the list: its spot is asked for on drag start, and a ghost visit with its drives follows.
- [ ] Implement, run, commit.

### Task 7: Typed text kept: the store, searches, block and visit panels

**Files:** Create `src/lib/drafts/typed.ts`, `src/components/calendar/useTyped.tsx` (hook, owner context, "Not saved yet · Discard" line). Modify `draft-keys.ts` (`clearAllDrafts` clears these too), calendar `page.tsx`, `CalendarPage.tsx`, `FindPlacePanel.tsx`, `PlacesPanel.tsx`, `BlockEditDialog.tsx`, `VisitPopover.tsx`.

**Interfaces:**
```ts
// Each field is kept with what the plan held when it was typed, and comes back only if the plan still holds that.
export function readTyped<T extends object>(key: string | null, saved: T): { value: T; restored: boolean };
export function writeTyped<T extends object>(key: string | null, value: T, saved: T): void; // equal to saved: removed
export function removeTyped(key: string | null): void;
export function rememberPlace(owner, tripKey, kind: "place" | "restaurant", place): void; // newest first, eight
export function recentPlaces(owner, tripKey, kind): RecentPlace[];
```

- [ ] Tests: text comes back after close and reopen; gone after save; Discard puts the plan's values back; a field the plan changed meanwhile takes the plan's value while the others come back (Review Focus 5); no owner keeps nothing; sign-out clears all; storage that throws is harmless; the ninth place drops the first; a recent place can be picked again.
- [ ] Implement, run, commit.

### Task 8: Typed text kept: the rest

**Files:** Modify `LegPanel.tsx`, `EventPanel.tsx`, `NewCompanyDialog.tsx`, `AddressDialog.tsx`, `PeopleDialog.tsx`, `MealGuests.tsx`, `CreateTripForm.tsx` + its page, and `EmailOverviewDialog.tsx` once the other session has committed it.

- [ ] One test each: typed, closed, opened again, still there; gone once saved. The new trip form restores after the first render (it is server-rendered).
- [ ] Implement, run, commit.

### Task 9: Whole check

- [ ] Full `npx vitest run`, `npx tsc --noEmit`, `npx next build`. Look at `/dev/calendar` in headless Chrome on a laptop and a phone width.
- [ ] One fresh reviewer over the branch's diff; fix what is real.
