# Event and overseas trips, phase (a): trains, flights, walks and events

Date: 2026-12-07. Status: **go-ahead from Daniel 2026-12-07**: he applied the section 8 SQL ("applied") and raised no objection to the [my call]s. The mockup is approved ("approved, that's it"): https://claude.ai/artifact/R35FyKa3hyta3SFRmYP8HE
Handoff: [../handoffs/2026-12-07-events-and-overseas-trips-handoff.md](../handoffs/2026-12-07-events-and-overseas-trips-handoff.md)

Daniel answered the handoff's open questions on 2026-12-07:
- **Time zones:** each place keeps its own local time.
- **Go-live:** before 13 Dec. So review is done by Thu 10 Dec, and the SQL is applied before the push.
- **Phases:** (a) first: legs (train, flight, walk) and the event block. (b) comes after: meetings, Talking / Not this time, and the Clients view with "Worth meeting".

The calls marked **[my call]** are not in the mockup or the locked decisions. Daniel can change any of them at review.

## 1. Intent

Today the staff calendar can only plan an origin trip in Brazil: every leg between two places is a drive, and Google works it out. Daniel wants to plan overseas trips (Scandinavia, USA) and trips around coffee events (the SCTA dinner, the NCA convention, World of Coffee). A trip like that mixes:
- flights and trains, with times he types in;
- short walks between meetings in one city;
- drives to and from airports and stations;
- an event (one evening, or several days) that the meetings are planned around.

Phase (a) makes that possible on **any** trip. Phase (b) adds meetings and the Clients view.

## 2. Goals

1. **Flight and train legs.** A leg has From, To, Leaves (day and time, local at From), Lands (day and time, local at To), and an optional flight number or booking code. It is entered by hand from the "Add a leg" sheet in the mockup.
2. **Drives join up around legs on their own.** A drive is added to the airport or station before a leg and from it after the leg, like any drive today. The drive to a flight arrives in time for check-in.
3. **Walks.** Any computed leg between two places can be a walk instead of a drive. Google works out the walking time.
4. **Overnight and cross-zone flights.** GRU 21:40 → ZRH 13:05 the next day shows as one flight. It runs to midnight on the first day and from 00:00 on the landing day, and every time is local where it happens.
5. **Events.** An event block has its own colour, a name, an organiser (optional), a venue (optional), and a first and last day with daily hours. Example: "SCTA dinner, Swiss Coffee Trade Association, Wed 19:00–22:00".
6. Everything a guest sees shows trains, flights and events too: the trip page, the email overview, the calendar file and the read-only calendar.

## 3. Non-goals (phase b or later)

- Meetings, the Agreed / Talking / Not this time states, the Clients view, "Worth meeting" and its SQL. All of that is phase (b).
- Timetable or flight search: legs are typed in (locked decision).
- The events list that proposes trips (decision 6), and a client booking link (decision 2).
- Layovers as one leg: GRU → FRA → ZRH is entered as two flights.
- Changing the check-in buffer per leg (v1 uses fixed buffers, 7.4).
- Plan route laying visits on days that hold a leg or an event (7.8).
- Separate legs per group: like hotels, new blocks go to the trip's first group.
- **Costs and travel documents** come straight after 18 Dec, with their own spec (section 11). Phase (a) needs nothing for them: costs will live in their own table, linked to a plan item when there is one.

## 11. Next: costs and travel documents (Daniel, 2026-12-07, after 18 Dec)

Daniel: "they also add the flight and train costs, car rentals, etc. so these are added as costs / travel costs". His answers:
- **Where costs go:** on the trip only, for now. Staff see a Travel costs total per trip. No sys Finance rows yet: that comes with the receipts piece, whose questions from 2026-12-04 are still open (`../handoffs/2026-12-04-calendar-receipts-notes-handoff.md`, "Piece 2").
- **What carries a cost:** flights, trains, car rentals, hotel nights, events, drivers and transfers, meals, and drinks with clients.
- **Car rental:** a cost line, not calendar blocks.
- **Travel information, beyond the cost**, for staff and travellers:
  - tips (rental fees, train tickets);
  - useful information: where to go, how to get there;
  - QR codes and tickets, which can be shown on the phone and added to the phone's wallet (Apple Wallet, Google Wallet).
- **When:** after phase (a). Daniel 2026-12-07: "we can also do the costs later, during this week as well". So it may follow this week, once phase (a) is in.

Daniel's answers (2026-12-07):
1. **Tickets:** store the ones the airline or rail company issued (a `.pkpass` file, or a PDF or image with a QR code) and serve them back, with "Add to Wallet" for `.pkpass`. We don't make our own passes.
2. **Who sees costs:** Wolthers only: management and finance staff see every cost. Anyone who travels and spends sees their own expenses. Clients never see costs.
3. **Currencies:** show each cost in the currency it was paid in, at the rate on that day, converted to USD and BRL.

Still open for that spec: where "management and finance staff" is recorded (a sys role?), and where the day's exchange rates come from (sys may already keep rates).

## 4. Anti-goals (failure even if it "works")

- A flight's landing time shown on the wrong clock (13:05 São Paulo time for a Zürich landing).
- A drive laid between a flight's departure and landing airports, or a "drive home" after an overnight flight leaves.
- Nothing past 21:00 visible: a flight leaving at 21:40 or a dinner until 22:00 has to be on the grid.
- Guests who open a public link seeing booking codes.
- Breaking Brazil origin trips: their drives, warnings, Plan route and RIC-DEC26 must not change.

## 5. Constraints

- As in the earlier specs: Next 16 App Router, React 19, Tailwind 4 `cal-*` / `it-*` tokens, Supabase shared with sys (service role on the server only), vitest.
- Daniel applies the SQL himself (section 8). It is safe to apply before the code ships: it only widens a check and adds nullable columns.
- Staff only for every write (`requireStaff()`).
- Every action button in a sheet or panel is pinned to the bottom and never needs a scroll (locked decision 5): `SelectionPanel`'s `actions` slot, or the phone sheet with the button outside the scrolling body.
- The phone layout approved on 2026-12-07 stays (pinned name, day names, hotel row).
- Files stay under about 2000 lines. New panels go in their own files: `DndCalendar.tsx` is about 480 lines.

## 6. Data model

One model for every trip (locked decision 1): **time at a place** (a block), and **legs between places**.

| Kind | What | Place | `to_place` | `day` → `end_day` | Times |
|---|---|---|---|---|---|
| `flight` | A flight | Departure airport | Arrival airport | Leaves → lands (null = same day) | `starts_at` local at From, `ends_at` local at To |
| `train` | A train | Departure station | Arrival station | Leaves → arrives | as flight |
| `event` | An event | Venue (optional) | none | First → last day (null = one day) | Daily hours, local at the venue |

New columns on `trip_plan_items`:
- `to_place jsonb`: `{label, lat, lng, town, placeId}`, the same shape as `trips.start_place` (read with `toPlace()`).
- `end_day date`: the landing day of a leg, or the last day of an event. Null means the same day as `day`.
- `booking_ref text`: a flight or train number, or a booking code. **[my call]** Staff and signed-in clients see it; a visitor with the public link does not (7.10).
- `arrive_by text`: `'walk'` or null (null = drive). It sits on the block a computed leg **arrives at**, because drive rows are deleted and rebuilt on every replan, so a mode stored on them would be lost.

`PlanItem` gains `toPlace: Place | null`, `endDay: string | null`, `bookingRef: string | null` and `arriveBy: "walk" | null`. It also gains `zone` and `toZone`: the IANA zones of `place` and `toPlace`. The server works these out in `load.ts` with `timeZoneAt()`, because tz-lookup stays out of the browser. Every client helper uses `Intl` with these zone ids. `PlanItemKind` gains `flight | train | event`. Helpers in `types.ts`: `LEG_KINDS = ["flight", "train"]` and `isLegKind()`.

Organiser of an event → `subtitle` (the column exists). Event name → `title`.

## 7. Behaviour

### 7.1 Time: local where it happens

- Storage doesn't change. `day` + `starts_at` was already the wall clock where the block is. It stays that way, and nothing is converted.
- A leg's departure is local at its From, and its arrival is local at its To. Its real duration is worked out with both zones: `legDurationMin(item)` in a new `src/lib/trips/leg-time.ts`, using `timeZoneAt()` from `time-zone.ts`. Saving refuses a leg whose arrival is not after its departure: "Lands before it leaves: check the days and times."
- A leg is labelled with the town and zone: "Leaves 21:40 São Paulo time · lands Wed 13:05 Zürich time · 11 h 25 min". The town comes from the place; failing that, the zone's city (`America/Sao_Paulo` → "São Paulo").
- **Where the trip is on a day** (`dayZone(groupItems, day, trip)`): the zone of the day's first placed block. Failing that, the zone where the previous day ended (its hotel, or a leg's To). Failing that, `tripTimeZone(trip)`.
- **Today** on the calendar and the trip page: the trip day D for which `todayIn(dayZone(D)) === D`. On a day you fly from São Paulo to Zürich, "today" flips at Zürich midnight once you've landed.
- The visit notes (recording times) use the zone of the visit's own place, not the trip's.

### 7.2 Legs over midnight: one row, drawn in pieces

- A leg or event with an `end_day` is **one row**. A pure helper `daySegments(items)` splits it into per-day pieces for drawing:
  - A leg: the first day runs from Leaves to 24:00, middle days run all day, and the last day runs from 00:00 to Lands.
  - An event: the same daily hours on each day from `day` to `end_day`.
- Each piece keeps the row's id. Clicking, the menu and Edit always open the whole row. **[my call]** Flights, trains and events that run over several days don't drag: staff change their days and times in Edit. A one-day event drags like any block.
- The night row under a day that a leg runs through shows "On the flight GRU → ZRH" (or the train) instead of "Choose hotel".

### 7.3 The grid stretches to fit

`GRID` is 05:00–21:00 today. The hours become `gridHours(items)`: from `min(5, earliest start)` to `max(21, latest end)`, in whole hours, capped at 00–24. A flight leaving at 21:40 makes the trip's grid run to 24:00. `fitPxPerHour` and `minutesAt` take the hours instead of reading `GRID`. Every Brazil trip with nothing outside 05–21 looks exactly as it does today.

### 7.4 Drives around legs

`placedBlocks` takes in legs (and events with a venue). Each block has an **entry** and an **exit**:
- `entryPlace(b) = b.place` (where you must be when it starts);
- `exitPlace(b) = b.toPlace ?? b.place` (where you are when it ends).

`neededLegs`, `layoutDrives`, `dayEnds`, `driveEnds` and `driveWarnings` use the exit of the earlier block and the entry of the later one.

Arrive early **[my call]**: a drive into a **flight** arrives 90 min before it leaves, a drive into a **train** 15 min before. `arriveByMin(b) = b.startMin - buffer(b.kind)`, and the "N min short" warning uses it too. The drive row's title says it: "Depart for ZRH (check-in)".

Over midnight:
- On the day a leg leaves, if it lands on a later day, there is **no evening drive**: the day ends on the plane.
- On the day a leg lands, the first piece is that leg. There is **no morning drive**, and the day starts at its To.
- The day after landing starts from that night's hotel as usual. With no hotel, it starts from the leg's To.

A walk changes nothing about timing: it is a leg of its own kind (7.5).

### 7.5 Walks

- A computed leg is a walk when the block it arrives at has `arrive_by = 'walk'`.
- `getLeg(from, to, mode)` asks Google Routes with `travelMode: "WALK"` for walks. It caches under the key `walk:<from_key>` → `<to_key>` in `route_leg_cache`, so the table doesn't change. Drive keys stay as they are.
- `MIN_DRIVE_M` (2 km) doesn't apply to walks. Any walk over 100 m is drawn.
- The row stays `kind = 'drive'`, which keeps "calculated, can't delete" and the delete-and-rebuild. `describe.ts` names it "Walk 8 min" when the block it arrives at walks. **[my call]** Rather than add another column, the drive row's `title` starts "Walk to …", and `driveDetail` reads the mode from the arriving block.
- In the drive's menu: **Walk instead** / **Drive instead**. Each sets `arrive_by` on the block it arrives at and replans that day.
- Walks are grey like drives, with a walking-figure icon.

### 7.6 Events

- An event is a block with its own colour: tokens `cal-event` / `cal-event-ink` for both themes. Dark is taken from the mockup (`#3a2440` / `#ecc8f2`); light gets a pale purple with the same contrast (text at least 4.5:1).
- It shows "Event" in small type, its name, its hours and its organiser.
- With a venue, it is a placed block: drives come to it and leave from it. Without one, it has no place, so the drives ignore it (like lunch today).
- A meeting or visit planned inside an event's hours sits beside it in the day, as overlapping visits already do.

### 7.7 Adding and editing (phone sheet / desktop panel)

The **"Add a leg"** sheet, as in the mockup. It has four tabs: Drive | Train | Flight | Walk.
- **Train / Flight:** From and To are place searches, biased to the airport or station type. Then Leaves (day + time, labelled "(Zürich time)" from the From place once it's picked), Lands (day + time, labelled with To's town), and "Flight number, booking code (optional)". Button "Add flight" / "Add train".
- **Drive / Walk:** To is a place search. It adds a **stop** at that place after the block the sheet was opened from (the same as "Add next destination"). Walk also sets `arrive_by = 'walk'` on it. Button "Add stop".
- The note from the mockup sits under the fields: "The drives to the airport and from it are added for you, like any drive today. A train or flight keeps the times you enter."
- The sheet's subtitle says where it starts: "Thu 16 · after the hotel in Zürich".

The **"Add an event"** sheet has Name, Organiser (optional), Venue (optional place search), First day, Last day (defaults to the first), From and To (daily hours). Button "Add event".

Edit opens the same sheet, filled in, with Save pinned at the bottom.

New server actions go in a new `src/app/trips/[key]/leg-actions.ts`: `addLegAction`, `updateLegAction`, `addEventAction`, `updateEventAction` and `setArriveByAction`. They follow `addBlockAction`'s shape: `requireStaff`, check the days are within the trip, insert or update, `replanFor` the days touched, `touchPlan`, `revalidateTrip`. `deleteItemAction` works as it is.

Menu entries (`menu-entries.ts`):
- An empty slot gains "Add a leg (train, flight, walk)…" and "Add an event…".
- A flight or train block: Edit…, Add next destination…, Delete.
- An event block: Edit…, Delete.
- A drive: adds Walk instead / Drive instead.

### 7.8 Plan route

Legs and events are fixed blocks: Plan route never moves **or deletes** them. Today a replace deletes every row that isn't a kept hotel night or a start, stop or finish (`plan-trip.ts`, `oldIds`), so flights, trains and events must join that keep-list. **[my call]** Plan route leaves any day that holds a flight, train or event as it is and spreads visits over the other days. Its result says which days it skipped ("Wed 15 and Thu 16 have a flight or event, so Plan route left them as they are"). Event trips are planned by hand anyway; this keeps `plan-trip.ts` / `schedule.ts` out of the deadline.

### 7.9 Blocks on the grid (`PlanBlock.tsx`)

| Kind | Look |
|---|---|
| flight | Blue-grey fill (`cal-leg` / `cal-leg-ink`; dark from the mockup `#1d2a38` / `#b9d3f2`), plane icon. "Flight GRU → ZRH" and the times. Its landing piece reads "lands 07:05". |
| train | Same fill family, slightly lighter (`#252f3b` / `#c3d4e8`), train icon. "Train Zürich HB → Basel SBB". |
| walk | Like a drive, walking icon, "Walk 8 min". |
| event | `cal-event`, as 7.6. |

Short titles: an airport shows its IATA code (`shortPlaceName` already does this for airports) and a station shows its name.

### 7.10 What guests and the other views show

- **Trip page / itinerary (`ItineraryPage.tsx`):** a flight or train row reads "Flight GRU → ZRH · leaves 21:40 São Paulo time, lands Wed 13:05 Zürich time". It appears on the day it leaves, and on the landing day as "Lands 13:05 at ZRH (flight from GRU)". An event row shows its name, organiser and hours on each of its days. `KIND_ORDER` gets the new kinds.
- **Email overview (`overview.ts`):** the same lines. Totals count flights and trains apart from drive time ("2 flights, 2 trains, 3 h 10 min driving").
- **Calendar file (`ics.ts`):** a flight or train is one VEVENT in UTC (`DTSTART:…Z`, `DTEND:…Z`), worked out from its two zones, so it lands right in any calendar without VTIMEZONE blocks. It goes in the file of every day it touches, with the same UID, so a calendar keeps one copy. Every other block keeps today's floating local time, which is already right for a day spent in one place.
- **Static map:** legs draw no line (no polyline). Their airports and stations show as plain markers.
- **Read-only calendar:** the same blocks and pieces as staff, without menus.
- **`booking_ref`:** sent to staff and signed-in clients. `load.ts` blanks it for public viewers, like `notes`.
- **Weather:** a leg's day uses its To after landing. This is a small change in `trip-weather.ts`, and it can wait if time runs short.

## 8. SQL (Daniel applies; safe before the code ships)

File: `supabase/migrations/20261207_legs_and_events.sql`

```sql
-- Event and overseas trips, phase (a) (spec: docs/superpowers/specs/2026-12-07-events-and-overseas-trips-design.md, section 6).
-- Safe before the new code ships: no shipped code writes these kinds or columns.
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
  check (kind in ('visit','drive','meal','overnight','other','start','finish','stop','flight','train','event'));

alter table public.trip_plan_items
  add column if not exists to_place jsonb,
  add column if not exists end_day date,
  add column if not exists booking_ref text,
  add column if not exists arrive_by text;

alter table public.trip_plan_items drop constraint if exists trip_plan_items_arrive_by_check;
alter table public.trip_plan_items
  add constraint trip_plan_items_arrive_by_check check (arrive_by is null or arrive_by = 'walk');
alter table public.trip_plan_items drop constraint if exists trip_plan_items_end_day_check;
alter table public.trip_plan_items
  add constraint trip_plan_items_end_day_check check (end_day is null or end_day >= day);
commit;
notify pgrst, 'reload schema';

-- Check afterwards: one kind check listing eleven kinds, and the four new columns.
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.trip_plan_items'::regclass and conname like 'trip_plan_items_%_check';
-- select column_name, data_type from information_schema.columns
--  where table_name = 'trip_plan_items' and column_name in ('to_place','end_day','booking_ref','arrive_by');
```

No backfill: old trips need none.

## 9. Testing

- **Pure helpers, with vitest:** `daySegments`, `gridHours`, `legDurationMin` across zones (GRU 21:40 → ZRH 13:05 next day = 11 h 25 min; DST weeks), `dayZone`, `entryPlace` / `exitPlace` in `layoutDrives`, the check-in buffer, no evening or morning drive around an overnight leg, and walks under 2 km still being laid.
- **Brazil regression:** the existing `drives`, `chain`, `plan-trip` and `schedule` tests pass unchanged. A RIC-DEC26-shaped fixture gives the same drives as before.
- **Components:** the new blocks in `PlanBlock`, the Add a leg and Add an event sheets with their buttons pinned, and the menu entries.
- **Readers:** itinerary rows, email lines, ICS with TZID.
- **Look:** `/dev/calendar` gains a sample overseas trip (the mockup's Zürich / Basel / Copenhagen week). It is checked in headless Chrome at 390×844 and at desktop width, and the screenshots go to Daniel as an artifact.
- `npx tsc --noEmit -p .` is clean, and `npx vitest run` passes.

## 10. Order of work (so a cut still ships something whole)

1. SQL, types, `load.ts`, and the pure helpers (segments, grid hours, leg time, day zone).
2. Drives around legs (entry/exit, buffer, overnight rules) and walks (`getLeg` mode).
3. Flight / train / event blocks on the grid, plus the Add a leg and Add an event sheets, with the actions and menu entries.
4. Itinerary, email, ICS, booking-ref privacy.
5. Plan route skipping leg and event days, and weather.

If Thu 10 Dec comes and step 4 isn't done, steps 1–3 don't ship either: guests would see legs as blank rows. Steps 1–4 ship together, and step 5 can follow.
