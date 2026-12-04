# Calendar: start, finish and stops, with a right-click menu

Date: 2026-12-04. Status: **approved by Daniel 2026-12-04** ("ok, approved"), with the group rule in 7.6.
Builds on: [2026-12-04-calendar-and-trip-page-redo-design.md](2026-12-04-calendar-and-trip-page-redo-design.md) (Slices A and B are live).

## 1. Intent

Daniel plans real trips in the staff calendar (`/trips/<key>/calendar`). Today the route only joins up between sys suppliers. It can't begin where the guests actually are, such as their hotel or the airport, or end where they leave. So the drive times on the plan are wrong or missing.

His words:
- "add a right click menu on the calendar, for us to insert, edit, etc. I want to insert a pick up guests from hotel (add hotel address) - then it waits until we add the next destination, or pops up add next destination - can be a city, a hotel, a company. Then it calculates the time and route"
- "I need to add the start and finish, it then starts connecting"

The case that started it is RIC-DEC26 (13–18 Dec 2026):
- The trip's start is "Guarulhos airport (GRU)", set when the trip was created, and it has no finish.
- Sun 13 is empty. Mon 14 has COOXUPE at 09:00, then "Depart for Guarulhos".
- Monday has no morning drive into Guaxupé, because the calendar only uses the trip's start on the trip's first date (Sun 13).
- Nobody can change the start or finish after the trip is created. "Choose hotel" on Sun 13 shows nothing, because it only looks near that day's last stop and there is none.

**Deadline:** RIC-DEC26 needs this live by **Sat 12 Dec 2026**. Nothing deploys 13–18 Dec.

## 2. Goals

1. Staff can put a **start** ("Pick up · Hotel X") and a **finish** ("Drop off · GRU") on the calendar. Each has a place, a day and a time.
2. Staff can add a **stop** anywhere: a hotel, a town or an address. A sys company is still added as a visit.
3. After adding a start or a stop, the calendar offers **"Next destination"** straight away. Staff can pick it then or close the offer and add it later.
4. The route **joins up on its own**: start → stops and visits in time order → each night's hotel → the next morning → finish. Every leg gets its drive time and road.
5. Every block is edited from a **right-click menu**: Edit, Add next destination, Delete. On the iPad a long press opens the same menu.
6. Any night can get **any hotel**, found by name, not only hotels near the day's last stop.
7. The right-hand column becomes a **full-height drawer** ("maybe we make the suggested suppliers a full height? like a drawer"). It holds the suggested suppliers, Find a place, and the hotel and lunch suggestions, and can be folded away to give the week the full width.

## 3. Non-goals

- Grouping Cooxupé and EISA branches into one company with several locations. That is the "locations panel", a separate piece after this one.
- Resizing blocks by dragging their edge. Times change in the Edit dialog.
- A separate start and finish per car or group. New blocks go to the trip's first group, as hotels do today.
- Groups splitting, merging and rejoining, with a view per group. That gets its own design, being worked out with Daniel now. Every trip today has one group, "Main", and this design must not get in its way (see the rule at the end of 7.6).
- Undo.
- The New trip page redo (Slice C). It comes after this.

## 4. Anti-goals (failure even if it "works")

- Guests or clients seeing warnings, staff notes, or empty-looking "stop" rows with no meaning.
- The calendar moving a visit that already has a time, on its own, to make a drive fit.
- A Google call on every keystroke or right-click. Search waits for typing to pause and needs at least 3 characters.
- Breaking what exists: dragging visits, Plan route, hotel and lunch suggestions, the trip page, the email overview and the day calendar files.

## 5. Constraints

- Stack and process are as in the redo spec: Next 16 App Router, React 19, Tailwind 4 with `cal-*` / `it-*` colour tokens, @dnd-kit for drag, Supabase shared with sys (service role on the server only), and vitest.
- Daniel applies all SQL himself, pasted in chat. The app must keep working on the live database before and after the SQL is applied.
- Staff only: everything here sits behind `requireStaff()` and is drawn only in the staff calendar. Guests see the resulting blocks on the trip page, as rows.
- Google: Places API (New) and Directions run through the server key (`GOOGLE_MAPS_SERVER_KEY`). Routing works again as of 2026-12-04. Leg results are cached in `route_leg_cache`.
- Files stay under about 2000 lines. `DndCalendar.tsx` is 186 lines and `actions.ts` is 337, so the new work goes in new files rather than growing these much.
- Tap targets are at least 44px. Every menu works with the keyboard.

## 6. Approaches

1. **Start and finish are blocks on the calendar, like visits.** *Chosen by Daniel ("1, yes").*
   - New block types live in `trip_plan_items`, so dragging, editing, deleting, the trip page, the email and the day calendar file treat them like other stops.
   - A pickup or drop-off in the middle of the trip fits naturally.
   - Cost: one small database change.
2. **Start and finish stay trip settings, given a day and a time.**
   - Less data change, but two kinds of thing on the calendar. Every feature needs a special case.
   - Only one pickup and one drop-off per trip.
3. **No start or finish, only stops; the first stop is the start.**
   - Simplest, but "Plan route with N suppliers" needs a start to plan from. The trip-level start would have to stay alongside, and would compete with the first stop.

## 7. The design

### 7.0 The right-hand drawer

Today the right column is a box that ends partway down. It holds the suggested suppliers, and the hotel and lunch suggestions are stacked above them when open.

- **Size:** from 1024px wide, the column becomes a drawer as tall as the week grid, including the hotel row, from under the trip header to the bottom. It scrolls on its own.
- **One view at a time:** Suggested suppliers is the default. Find a place, Next destination, Hotel for this night and Lunch here replace it, with a "← Suppliers" link at the top to go back. Closing a view returns to the suppliers.
- **Plan route button:** "Plan route with N suppliers" stays pinned to the bottom of the drawer, so it shows even when the list is long.
- **Folding away:** a handle on the drawer's left edge folds it to a thin strip, and the week takes the full width. The handle brings it back. The choice is remembered in this browser.
  - *(My call: the drawer pushes the week narrower rather than sliding over it, so no block is ever hidden behind it.)*
  - Opening a view from the right-click menu unfolds it.
- **Below 1024px:** unchanged. The panels stack under the calendar as today.

### 7.1 New block types

`trip_plan_items.kind` gains three values:

| kind | Default title | Default length | Drive into it | Drive out of it |
|---|---|---|---|---|
| `start` | "Pick up · {place name}" | 15 min | **no**: the route begins here | yes |
| `finish` | "Drop off · {place name}" | 15 min | yes | **no**: the route ends here |
| `stop` | "{place name}" | 30 min | yes | yes |

- Each block stores a place the same way visits and hotels do: `place_name`, `place_id`, `town`, `lat`, `lng` and `location_precision`.
- Each also has `day`, `starts_at`, `ends_at`, and an optional `notes` field (staff only).
- Titles can be edited. "Pick up · " and "Drop off · " are only the defaults.
- A trip may have more than one start or finish. For example, the guests go home on Wed and a second group is picked up on Thu. The route rules in 7.6 handle that.
- **Mirroring (my call):** a start block also writes its place to `trips.start_place`, but only when nothing on the plan comes before it. Likewise, a finish block writes to `trips.end_place` only when nothing comes after it.
  - So a mid-trip pickup (Wed) never becomes the origin of an earlier day (Mon).
  - "Plan route with N suppliers", the email's map pin and the trip list then use the real start.
  - Deleting a block leaves the trip's start or finish as it was.

### 7.2 The right-click menu

**Right-click an empty part of a day column** (staff calendar only). The time comes from where you clicked, snapped to 15 minutes, as drops are today. The menu offers:
- **Start here (pick up)…**
- **Add a stop (hotel, town or address)…**
- **Add a company visit…**: the same search as "+ Add a supplier", placed at the clicked time.
- **Lunch here**: adds a meal block, with lunch suggestions as today.
- **Finish here (drop off)…**
- **Hotel for this night…**: see 7.7.

**Right-click a block:**

| Block | Menu |
|---|---|
| Visit | Edit… (today's visit popover: status, host), Add next destination…, Delete |
| Start, stop, finish | Edit…, Add next destination… (not on a finish), Delete |
| Meal | Change restaurant…, Delete |
| Drive | Open in Google Maps (directions from A to B in a new tab). Drives are calculated, so they can't be edited or deleted. |
| Hotel night (the row under the day) | Change hotel…, Remove |

How the menu behaves:
- **iPad:** a press and hold of about 500 ms without moving opens the same menu. Moving the finger more than 6 px still starts a drag, as today. The grid suppresses iOS's own long-press callout and text selection.
- **Keyboard:** blocks can already take focus. The context-menu key or Shift+F10 on a focused block opens its menu. Arrow keys move through the menu, Enter picks, and Escape closes.
- The menu stays inside the window, as the supplier hover card does today. It closes on Escape, on a click outside, and when the page scrolls.
- The browser's own right-click menu is suppressed **only** over the calendar grid. Everywhere else it works as normal.

### 7.3 Finding a place

The new "Find a place" view opens in the drawer (7.0).

- **One search box with three tabs: Hotel · Town or address · Company.**
  - **Hotel** and **Town or address** use Google Places Text Search (New) through a new server action. The Hotel tab adds `includedType: lodging`. Results are biased towards the trip's area: the day's previous stop, else the trip's start, else Brazil. Each result shows name, address, rating and town.
  - **Company** uses today's `/api/companies/search`, with rows that show the town and state. Picking one adds a **visit**, exactly as dragging a supplier in does.
- Search waits about 300 ms after typing stops and needs at least 3 characters. No search runs when the panel opens empty.
- For "Hotel for this night", the panel first lists the nearby suggestions as today (with the Hotels.com link), with the search box above them.

### 7.4 "Next destination" and timing that flows forward

- After a **start** or a **stop** is added, the Find a place panel reopens as **"Next destination after {title}"**. Closing it is fine: "Add next destination…" on any block reopens it later.
- **Daniel's choice:** the next destination is placed at the time you'd arrive. Its start = the previous block's end + the drive time (from `getLeg`), rounded **up** to the next 5 minutes. It goes on the same day as the previous block, even past midnight; the Edit dialog can move it.
- Default lengths: a visit is 2 h (as today), a stop 30 min, a finish 15 min.
- After the new block is placed, the day's drives are rebuilt as today. The drive appears between the two blocks.
- **Only the new block is placed by arrival time.** Blocks that already have a time keep it (see 7.6).

### 7.5 Edit and delete

- **Edit dialog for start, stop and finish:** title, place (opens Find a place), day, start time, end time and notes (staff only). Save rebuilds the drives of the old day, the new day, and the day after each.
- **Delete** applies to visits, meals, starts, stops, finishes and hotel nights. It asks first, with "Delete {title}?" and Cancel or Delete. Afterwards it rebuilds the drives as above.
- **Deleting a visit:** its supplier answer (status, note, host) goes with it. The confirm text says so when the visit has an answer: "Cooxupé has confirmed this visit. Delete it anyway?"

### 7.6 How the route joins up (the rules)

For one group, all placed blocks (visits, meals, starts, stops, finishes) are put in time order across the whole trip. Hotel nights sit between days.

1. **Where a day's first drive comes from:**
   - If the day's first block is a **start**, there is no drive into it.
   - Otherwise, the drive comes from the previous night's hotel. Failing that, it comes from the last block on an earlier day.
   - Failing both, it comes from the trip's start (`trips.start_place`), **whatever day this is**. This fixes RIC-DEC26's Monday.
   - If a **finish** ended the previous chain, nothing joins across it. The next day's first drive then follows these same rules as if there were no earlier blocks.
2. **Between two blocks on the same day:** a drive, unless the earlier one is a **finish** or the later one is a **start**. Today's rules stay: legs under 2 km get no drive, and the drive leaves when the earlier block ends.
3. **Where a day's last drive goes:**
   - No drive if the day's last block is a **finish**.
   - No drive if any later day has blocks: the night's hotel carries the chain.
   - Otherwise this is the last day with blocks, and the drive goes to the trip's end (`end_place`, else `start_place`). This is today's rule, but only when the trip has **no** finish block.
   - Once the trip has a finish block, there's no automatic drive "home" from anywhere.
4. **Rebuilding:** adding, moving or deleting a **start** or a **finish** rebuilds **every** day of the group, because the origin of later days can change. Trips are 3–10 days and legs are cached, so this is cheap. Other changes rebuild the day and the day after, as today.

5. **Group membership in one place (Daniel's approval condition).** Route code finds a group's blocks only through one function, for example `blocksOfGroup(items, groupId)` in `src/lib/planner/`. That covers replanDay, layoutDrives, the warnings, Plan route and the mirroring. Nothing else filters on `item.groupId` for route purposes. Later, a block may belong to several groups (groups merging at a shared visit and splitting again), and then only that function changes. Today it returns `items.filter(i => i.groupId === groupId)`.

### 7.7 A hotel for any night

- "Choose hotel" and the menu's "Hotel for this night…" open Find a place on the Hotel tab.
- Nearby suggestions show first, when the day has a stop. The search box always works, even on an empty day.
- Picking a hotel sets the night as today.
- The next morning's first drive starts from that hotel (rule 1), which is how a Sun 13 hotel in São Paulo becomes Monday's starting point.

### 7.8 Warnings when a drive doesn't fit

- If a drive needs to leave before the previous block ends (previous end + drive > next start), the calendar marks the drive block in the error colour with **"{N} min short"**.
  - Example: a 07:00 pickup in São Paulo, then COOXUPE at 09:00, with 3 h 50 of driving.
- The visit isn't moved.
- **Staff calendar only.** The trip page, the email and the day calendar files show the plan as it is, with no warning.
- The morning drive into a day's first block is timed backwards from that block, as today. If it starts before 05:00, the drive block is marked "early start" the same way. *(My call: 05:00 is the line for an early start.)*

### 7.9 Where the new blocks show

| Where | How |
|---|---|
| Trip page (guests, clients, staff) | One row each, like a lunch row: time, title, and the town underneath. Start and finish rows aren't counted as visits in the day header. Staff notes are staff only, as for visits. |
| Email overview | Listed in time order like other items. The map pins the start as "S" (already does, from `trips.start_place`). |
| Day calendar file (.ics) | One event each, like other timed items. |
| Calendar header line "km · driving" | Unchanged: it adds up the drives. |
| Plan route with N suppliers | See 7.9.1. |
| Week grid town line under each date | Also uses the towns of starts, stops and finishes, not only visits. |

#### 7.9.1 Plan route with start, stop and finish blocks (my call)

"Plan route with N suppliers" is the automatic first draft (`plan-trip.ts` → `buildSchedule`). With the new blocks:
- **It keeps them,** as it keeps chosen hotels today. Re-planning never deletes a start, stop or finish.
- **Start block:** if the trip's first block is a start, the plan begins there. Its place is the origin, its day is the first day the planner fills, and visits that day start after the pickup ends. Days before it stay empty.
- **Finish block:** if the trip's last block is a finish, the plan ends there. Its place is the destination, its day is the last day filled, and everyone must reach it by its start time, instead of today's fixed 23:00.
- **Stop blocks:** kept where they are, but the planner does not plan around them. If a planned visit overlaps a stop, both show and 7.8's warnings flag the drives, and staff drag one of them. *(Planning around fixed stops means rewriting `buildSchedule`; not worth it before 12 Dec.)*
- **No blocks:** the planner works as today, from `trips.start_place` to `trips.end_place`.

### 7.10 The database change (Daniel pastes it)

```sql
-- Calendar start, finish and stops (spec: docs/superpowers/specs/2026-12-04-calendar-start-finish-stops-design.md).
-- Safe before the new code ships: today's code never writes these kinds and reads unknown kinds as plain rows.
begin;
alter table public.trip_plan_items drop constraint if exists trip_plan_items_kind_check;
alter table public.trip_plan_items
  add constraint trip_plan_items_kind_check
  check (kind in ('visit','drive','meal','overnight','other','start','finish','stop'));
commit;
notify pgrst, 'reload schema';
```

The builder confirms the constraint's real name before this is handed over. "Reads unknown kinds as plain rows" is also to be checked: the trip page's `KIND_ORDER` map must take the new kinds before any are written.

### 7.11 Google cost

- Text Search (New) is billed per request. It's staff-only, waits for typing to pause, and needs 3 or more characters, so a planning session costs tens of requests, not thousands.
- Directions legs are cached as today.
- No new Static Maps calls.

## 8. Left to the builder

- Component structure: the menu, Find a place and the Edit dialog in new files, so that DndCalendar stays small.
- The exact long-press implementation and how it coexists with dnd-kit's PointerSensor.
- The Text Search location bias radius.
- Wording of empty states and errors, in the same voice as the calendar's existing messages.
- Test layout, following the existing calendar tests.

## 9. Calls I made (for Daniel to check)

1. **Mirroring:** start and finish blocks also update the trip's start and finish, so Plan route and the email use them (7.1).
2. **Default lengths:** pickup and drop-off 15 min, stop 30 min (7.1).
3. **Arrival rounding:** the next destination's time is rounded up to 5 minutes (7.4).
4. **Drives can't be edited:** they offer "Open in Google Maps" instead (7.2).
5. **Warnings:** shown in the staff calendar only; a morning drive before 05:00 counts as an early start (7.8).
6. **Deleting a visit:** deletes its supplier answer too, after a confirm that says so (7.5).
7. **The drawer** pushes the week narrower instead of sliding over it, and remembers whether it is folded (7.0).
8. **Plan route:** starts at a start block, ends at a finish block, and keeps stop blocks without planning around them (7.9.1).
9. **Mirroring:** a start block becomes the trip's start only when nothing comes before it (7.1).

## 10. Shipped separately, before this

**No foreign traders in Suggested suppliers.** Equatorial (city "London N1C 4PF") was suggested on RIC-DEC26 because it has no country in sys, and suppliers with no country were always let through.
- 22 of the 40 sellers in recent contracts have no country in sys.
- The fix is SQL only, `supabase/migrations/20261204_suggestions_no_foreign.sql`. On a trip in Brazil, a supplier with no country is suggested only when its state, or the end of its city, is a Brazilian state code.
- Company search is unchanged and still finds everyone.
