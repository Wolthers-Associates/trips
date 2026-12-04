# Linked trips: two clients sharing part of a trip

Date: 2026-12-04. Status: draft for Daniel's approval.
Builds on: [2026-12-04-calendar-start-finish-stops-design.md](2026-12-04-calendar-start-finish-stops-design.md), which is being built now. Its rule 7.6.5 reads a trip's blocks in one place, and this design plugs in there.

## 1. Intent

Once or twice a year, a second client joins part of a trip already planned for another client. Daniel's example:
- A trip with **Blaser** through the interior, after a coffee seminar in Brazil, to visit suppliers.
- **Paragon** asks to see suppliers too. Blaser agrees, Paragon agrees, and Paragon joins the trip.
- They **split**:
  - Blaser goes to a Nespresso event with Bourbon in Poços de Caldas.
  - A hired driver takes Paragon to COFCO's warehouse in Alfenas.
- They **meet up again** in Santos. They might also not rejoin.

His rules:
- Both get **a different trip ID**. For part of the trip the plan is the same for both, and there the trips are connected.
- **Notes, files and pictures** from shared meetings go on both trips. Notes from the Nespresso meeting go only to Blaser, and notes from the Alfenas warehouse visit only to Paragon.
- **Costs are never split.** The trip was Blaser's, so shared costs go to Blaser, and Paragon was tagging along. The driver hired for Paragon is a cost for Paragon.

## 2. Goals

1. A client can **join** an existing trip for chosen dates. That creates the joiner's own trip (key, client, guests, stage, emails, trip page) and shares every block in those dates.
2. A shared block **exists once**. Editing or moving it from either calendar changes it for every trip that shares it.
3. Staff **un-share and re-share** blocks, one at a time or several at once: Cmd-click (Ctrl-click on Windows) to select, then right-click.
4. **What each client sees.** On shared parts each client sees the other: "with Paragon", and the other's guests. Split parts show only their own plan. Staff see everything.
5. Each trip's **route** joins up on its own, and each trip gets its own drive into a rejoin.
6. **Costs and notes follow Daniel's rules**, written down here so that receipts (piece 2) and visit notes (piece 3) are built to them.
7. **Any number of trips** can share a block; a third client works the same way.

## 3. Non-goals

- Showing the other trip's blocks inside a calendar, either as faint outlines or as side-by-side lanes. Daniel chose two calendars with a switch.
- Building receipts or visit notes. This design only sets where their costs and notes land.
- Groups inside one trip. The `trip_groups` table stays as it is, with one "Main" group per trip, and is unused for this.
- Any build before RIC-DEC26. This is rare, so it is built after 18 Dec.

## 4. Anti-goals

- A client seeing anything from the other client's solo parts: where they went, who they met, what they noted.
- Two clients seeing different versions of a visit they're both at.
- A cost split between two clients, or a joiner-only cost charged to the lead.
- Deleting or leaving one trip silently removing blocks from the other.

## 5. Constraints

- The database is shared with sys, and `public.trips` is also a sys table (the trips migration only adds columns to it). New links go in new tables, not more sys columns.
- Daniel pastes all SQL himself.
- Only staff can link, share and edit.
- The start-and-finish build (live by 12 Dec) comes first. This design assumes it: start, finish and stop blocks, Find a place, the right-click menu, the drawer, and the single place where route code reads a trip's blocks.
- Files stay under about 2000 lines.

## 6. Approaches

1. **Each block lives once and is linked to every trip that shares it.** *Chosen by Daniel ("yes, 1").*
   - A small table records the other trips that also have a block.
   - Edits can't drift, and any number of trips works.
   - Cost: the code that loads a trip's blocks must also load blocks shared into it.
2. **Each trip keeps its own copy, kept in step by a common tag.**
   - Pages that only read the plan don't change.
   - But every write needs copy-the-change logic, copies can drift, and notes and costs would attach to the tag.
3. **One trip with a group per client.**
   - Each group would need its own key, stage, guests, emails and costs, so it would rebuild most of a trip.
   - It goes against "a different trip ID".

## 7. The design

### 7.1 Data

**Who joined whom.** New table `trip_links`:

| Column | Meaning |
|---|---|
| `trip_id` | The joining trip. Primary key, so a trip joins at most one lead. |
| `lead_trip_id` | The trip that came first. |
| `created_at` | When the link was made. |

- A third client joins the same lead.
- A lead can't join anything: there are no chains.

**Which blocks are shared.** New table `trip_item_shares` (`item_id`, `trip_id`, primary key on both, `created_at`):
- It holds one row per **other** trip that also has the block.
- The block's own `trip_plan_items.trip_id` is its **home**: the trip it was created in. Existing code that loads by `trip_id` keeps working for blocks that aren't shared.

**Rules:**
- Only placed blocks are shared: visits, meals, starts, stops, finishes and hotel nights. **Drives are never shared.** Each trip works out its own (7.5).
- A trip's plan is its own blocks plus the blocks shared into it. Both are loaded together in `loadTripView` and in the route code's single "blocks of this trip" function, from start-and-finish rule 7.6.5.
- **Un-sharing the home trip:** the block moves home. Its `trip_id` and `group_id` change to one of the remaining trips (the lead if it's among them), and that trip's share row is deleted. The block never disappears from the trips still sharing it.
- **Deleting a trip** first moves home every shared block it holds, then deletes as today. Its share rows go with it.
- **Order and group:** within a day, **time decides the order**. `sort` only breaks ties, as today, and hotel nights keep `sort` 99.
  - A shared block keeps its home trip's `group_id`.
  - The "blocks of this trip" function includes blocks shared into the trip whatever their group, so no code looks up a shared block's group through the trip being viewed.

### 7.2 Joining

A staff-only header button in the calendar, **"A client joins this trip…"**, opens a short form:
- **Client:** company search, buyers, as on the New trip page.
- **From / to:** dates within the lead trip.
- **Title:** default "{Client} · {lead title}", editable.
- **Guests:** optional now; they can be added later as on any trip.

Saving does the following:
- Creates the joiner's trip:
  - a key in the usual format;
  - its client;
  - the lead's Wolthers staff copied in;
  - dates from the form;
  - a start and finish copied from the first and last shared block's places (else the lead's).
- Writes the `trip_links` row.
- Shares the lead's **visits, meals, stops and hotel nights** dated in that range.
  - It does **not** share the lead's start or finish blocks: each trip begins and ends on its own.
  - The joiner gets no start or finish blocks. Its `trips.start_place` and `end_place` come from the first and last shared block's places.
  - If Paragon sleeps somewhere else on a night, staff un-share that hotel night and set Paragon's own.
- Works out the joiner's drives.
- Opens the joiner's calendar.

If Paragon really joins at a hotel, or leaves from the airport, staff add a **Pick up** or **Drop off** block on Paragon's calendar. That uses the start-and-finish blocks.

### 7.3 The calendar

**Switch.** Both calendars show a switch in the header between linked trips:
```
← Trips   Blaser origin trip   BLA-JUN27  ⇄  PAR-JUN27   Stage: Draft
```
It lists the lead first, then joiners, and it's a link to the other calendar.

**Shared blocks** show a small link mark and the other trips' keys, for example "⛓ PAR". The hover or title gives the full names.

**Selecting several blocks:**
- Cmd-click on Mac or Ctrl-click elsewhere adds a block to the selection or removes it, with a clear highlight.
- Escape or a plain click on empty grid clears it.
- On the iPad, the long-press menu has **Select**. After that, each tap toggles a block until **Done**.

**Right-clicking a selection** (or one block) offers, for staff:
- **Share with {KEY}** (one entry per linked trip it's not on yet);
- **Un-share from {KEY}** (one entry per trip it's on, other than the one you're viewing);
- **Delete…**.

**Delete on a shared block** asks:
- "Remove from {this trip} only", which un-shares it from the trip you're viewing (7.1 rules);
- or "Delete for all {N} trips".

**New blocks:**
- A block added from a calendar belongs to that trip and is **not** shared, including "Next destination" after a shared block.
- The add dialog has a checkbox per linked trip, "Also on PAR-JUN27", **unticked**. Tick it to share straight away, or share later from the right-click menu.
- *(My call, privacy first: a solo stop must never leak to the other client by default. A shared stop that's forgotten is visible to staff and fixed in two clicks.)*

**Moving a shared block** to a day outside the dates of any trip it's on is refused, with a message:
> "PAR-JUN27 runs Tue 15 – Fri 18. Un-share it from PAR-JUN27 first, or move it within those dates."

Changing the lead's dates never changes a joiner's.

**Plan route with N suppliers** works per trip as today. It doesn't create shared blocks; you share them afterwards.

### 7.4 What each client sees (Daniel: "a")

**Trip page, emails and day calendar files** show a trip's own blocks plus the blocks shared into it. Nothing from the other trip's solo parts appears.

**On a shared block:**
- the row adds "with {other client's display name}";
- staff also see the other trip's key, linking to it.

**Guests.** The trip details show the trip's own guests, then a line for each linked trip:
```
Travelling with Paragon, Tue 15 – Fri 18: Ana Souza, Mark Lee
```
The dates are the first and last day that have a shared block.

**Clients** reach a linked trip only through their own trip. A Paragon guest never gets Blaser's key. `clientAccess` is unchanged: it gives each guest their own trip.

**Supplier answers and hosts** belong to the block, so on a shared visit they're shared. A confirmed visit is confirmed for both. Only staff set a supplier's answer, as today; clients can't decline a block.

**What a client sees on a shared block** is exactly what a client sees on any block today (`load.ts` `toItem`): title, time, town, the supplier's answer, and the host's name.
- Staff notes, status notes and the host's role stay staff-only.
- Staff see a shared block's staff notes in **both** trips' calendars. A note about one client belongs in a block only that client's trip has.

### 7.5 Routes

- Each trip's route is built from its own blocks plus the blocks shared into it, through the single "blocks of this trip" function. Drives are stored on each trip as its own items.
- On shared stretches, both trips' drives come out the same, because the stops are the same. Each trip keeps its own copy, so a later split can't leave a drive half-shared.
- On a rejoin, each trip drives in from where it was.
- **Rebuilding:** changing a shared block rebuilds the affected days of **every** trip that has it. Changing a start or finish rebuilds all days of that trip, as in the start-and-finish design.

### 7.6 Changes and "changed since sent"

Editing, moving, sharing or un-sharing a block touches `plan_updated_at` on every trip that has it. Each client's "changed since you sent it" works as today, trip by trip.

**Joining** touches `plan_updated_at` on the **joiner's** trip only. The lead's plan hasn't changed; its trip page simply shows "with Paragon" next time it's opened. Nothing is emailed on its own.

### 7.6.1 Other readers of the plan

- **Includes shared blocks:** the dashboard's trip cards, the trip page, emails and day calendar files of a trip.
- **Unchanged:** company-level numbers (a supplier's last visit, the suggestions, the hover card). They query `trip_plan_items` by company, and a shared block exists once, so it counts once.
- **Unchanged:** the sys activity import (`source_activity_id`). It writes blocks into one trip as today.

### 7.7 Costs and notes: the rules for pieces 2 and 3

Daniel's rules, written as they will be built:

**Costs (receipts, piece 2)**
1. A cost is recorded against a block or a day of a trip, and lands in sys Finance against exactly **one** trip and its client. **Costs are never split.**
2. A cost on a **shared** block, or on a day where the person paying was with the shared group, goes to the **lead** trip: the trip that came first.
3. A cost on a block that only the joiner has goes to the **joiner's** trip. Example: the driver hired to take Paragon to Alfenas.
4. Staff can change a cost's trip by hand. These rules only set the default.

**Notes, files, photos and recordings (visit notes, piece 3)**
1. Anything captured on a **shared** block shows on **every** trip sharing it, on its trip page and in its trip report.
2. Anything captured on a block only one trip has stays with **that** trip only.
3. **Un-sharing a block later** doesn't move existing notes. Notes taken while it was shared stay visible on every trip that had it then. *(My call: a note taken with both clients in the room is both clients' note.)*
4. Trip **comments and reviews** (the guests' "Comments & Reviews" box) stay per trip and are never shared.

### 7.8 Database change (sketch; the builder finalises and Daniel pastes)

```sql
create table if not exists public.trip_links (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  lead_trip_id uuid not null references public.trips(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (trip_id <> lead_trip_id)
);
create table if not exists public.trip_item_shares (
  item_id uuid not null references public.trip_plan_items(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, trip_id)
);
create index if not exists trip_item_shares_trip_idx on public.trip_item_shares(trip_id);
alter table public.trip_links enable row level security;
alter table public.trip_item_shares enable row level security;
-- No policies: the server reads and writes with the service role, like the other trip tables.
```

**Caution:** `on delete cascade` from `trip_plan_items` would drop the shares when the home trip is deleted. The app must move shared blocks home **before** deleting a trip (7.1). The builder checks whether sys can delete trips directly. If it can, a database trigger has to do the moving home instead.

## 8. Left to the builder

- How the "blocks of this trip" function queries own and shared blocks efficiently (one query with a join, or two).
- The selection model's code, and how it coexists with dnd-kit drags. Dragging one block of a selection moves just that block; group drag isn't required.
- The switch's look in the header.
- Wording of the join form, confirms and errors, in the calendar's voice.

## 9. Calls I made (for Daniel to check)

1. **New blocks are not shared by default,** including "Next destination". The add dialog has unticked "Also on …" checkboxes, so privacy comes first (7.3).
2. **No chains:** a trip joins at most one lead, and a lead can't itself be a joiner (7.1).
3. **Drives are never shared:** each trip works out its own, so they're identical on shared stretches (7.1, 7.5).
4. **Moving home:** un-sharing the home trip, or deleting a trip, moves its shared blocks to another trip, preferring the lead, so they never vanish from the others (7.1).
5. **Guest line:** the other trip's guests show as "Travelling with Paragon, Tue 15 – Fri 18: …" (7.4).
6. **Notes stay put:** notes taken while a block was shared stay on both trips even if it's un-shared later (7.7).
7. **Costs on a shared day** default to the lead, even when not tied to a block. Staff can change any cost's trip (7.7).
8. **Timing:** built after RIC-DEC26, from Sat 19 Dec, and after receipts and visit notes capture unless Daniel says otherwise.
9. **What a join shares:** visits, meals, stops and hotel nights in the dates. Never the lead's start or finish (7.2).
10. **Moves:** a shared block can't move outside any of its trips' dates (7.3).
11. **Joining** doesn't mark the lead's trip as changed, and sends nothing on its own (7.6).
