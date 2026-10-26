# Wolthers Trips rebuild: design

Date: 2026-10-26 · Status: approved by Daniel 2026-10-26

## Why

trips.wolthers.com (`wolthers-travel-app`, Next.js 15) was never really used. It always had bugs, its nine-step wizard blocks on optional data, and it can't plan a route. Now that sys.wolthers.com holds the companies and the contracts in the same database, the trips app can do the part that takes the time: working out which suppliers a visiting client should see, in what order, on which roads, and where everyone sleeps and eats.

A typical trip: Thomas and Roger from Joh Joh come to Brazil. Wolthers looks at who supplies a lot to Joh Joh and who they want to introduce. They plan a route, send Joh Joh a first overview, Joh Joh approves, Wolthers checks each visit with the supplier, and the itinerary keeps being adjusted until the trip.

Success: a staff member creates a multi-day Brazil trip in minutes, sends a clean overview email the same day, and everyone always knows where they are going next.

## Goals

1. **Create a trip in one screen.** Client company and its travellers, Wolthers staff, dates (the number of days follows), and a start point. Usually Santos, Guarulhos airport (GRU) or Uberlândia, but any address works. Saving creates the trip immediately. No wizard.
2. **Suggest suppliers for the client.** Rank hosts by bags shipped to that client, from sys `contracts`. Staff add any supplier they want to introduce by hand. Suggestions are ticked in, never added automatically.
3. **Plan the route automatically.** Given the start point, the end point (defaults to the start) and the chosen visits, order the visits and spread them across the days. Staff then adjust by hand.
4. **Use the best roads, not the shortest.** Distances and times follow the paved main roads a local driver would take, such as Anhanguera or Fernão Dias, not dirt-road shortcuts between farms. Each drive shows its time, distance and road names.
5. **Suggest where to sleep and eat.** Every night has an overnight slot in the town where that day ends, with hotel suggestions. Every day gets lunch suggestions near the midday location.
6. **Calendar for managing the trip.** A Teams-style week grid: one column per trip day, hours down the side. Visits, drives, meals and overnights are blocks. Staff drag blocks to another time or day, resize them, and drag suggested suppliers and hotels in from a side panel. Moving a visit recalculates the drives around it.
7. **Itinerary view as the main view.** Keeps the look and layout of today's trip page (see "Itinerary view" below). Anyone viewing the trip can switch to the calendar view.
8. **Overview email to the client.** Agreed layout below.
9. **Supplier confirmation.** Each visit is Proposed, then Confirmed or Declined. Staff set the status after checking with the supplier, usually on WhatsApp, sometimes by email or phone.
10. **Trip stages.** Draft → Sent to client → Approved → Confirmed.
11. **Drivers, cars and driver costs, later.** Assigned whenever staff are ready. Nothing about them blocks creating, saving, sending or confirming a trip.

## Non-goals (for now)

- Commercial flights. They come later; the data model shouldn't rule them out.
- Syncing driver costs into sys. sys has no trip-cost table yet, and costs are stored ready for that sync.
- Convention-specific setup (event lookup, airport transport). Existing convention trips must still display in the itinerary view.

## Anti-goals: failures even if it technically works

- Any step that blocks saving because optional data (driver, car, hotel, hosts) is missing.
- Routes that send a client's car down dirt roads to save twenty minutes.
- Keeping copies of companies, people or fleet in trips-only tables. sys owns them.
- A wizard.

## The two views

### Itinerary view (main)

Recreate today's trip page in the new app, with its look and layout: colours, header, structure. Reference: `wolthers-travel-app` `src/app/trips/[id]/` and `src/components/trips/TripActivities.tsx`, and the live page at `https://trips.wolthers.com/trips/SCTA-2025`. Top to bottom:

- **Header:** trip key (editable by staff) and description.
- **People:** Wolthers staff, plus the client's travellers.
- **Map:** full-width, showing the whole route.
- **Days in order:** each day lists its activities with time, title, a sub-line, status and notes, plus "Add day to calendar".
- **Drives and hotels:** the drive between visits (time, distance, road names) and the night's hotel at the end of each day are new on this page.
- **Footer:** "End of Coffee Trip", then Comments & Reviews.

This view supersedes the "current colour scheme rejected" line in PRODUCT.md and the Sack Stencil / Linear direction in DESIGN.md and `design/mockup/` for this page.

### Calendar view (manage)

Mockup: `.superpowers/brainstorm/36612-1793023717/content/calendar-week-v3.html`.

- **Week grid:**
  - one column per trip day, hours roughly 06:00–20:00
  - a header with trip title, trip key, stage chip, total km and driving hours, and an "Email overview" button
- **Blocks:** soft fills, no left accent bar.
  - confirmed visit: light green
  - visit awaiting the supplier: dashed green outline
  - drive: grey, showing time, km and road names in brackets
  - meal: light amber
- **Overnight row:** under each day, holding that night's hotel.
- **Side panel:**
  - suggested suppliers for the client, each with bags shipped and last visit
  - "Add a supplier to introduce"
  - hotel suggestions for the selected night
- **Who can edit:** only Wolthers staff can drag or edit. Everyone else sees the calendar read-only.

## Overview email (agreed)

Mockup: `.superpowers/brainstorm/36612-1793023717/content/email-overview-v2.html`, plus the trip key added at the top.

- **Top:**
  - "WOLTHERS ASSOCIATES"
  - the trip title
  - the trip key with a link to the online itinerary
  - a summary line: dates, number of days, number of visits, total km
  - a short personal opening
- **Each day:** a heading such as "Day 1 · Tue 6 Jul", then a timeline:
  - time on the left
  - `Depart Santos (Imigrantes, Bandeirantes, Anhanguera)`, with road names in brackets after each departure
  - the line under it: `Drive 5h 30 · 440 km`, with no road numbers and nothing else
  - visits in bold with duration in brackets
  - lunch
  - `Overnight · <hotel>, <town>`
- **No emojis.**
- **Bottom:** a map of the full route, with total km and driving hours.
- **Sending:** it's a draft that staff review and send. It goes out by email from a Wolthers address.

## Supplier confirmation

Daniel checks visits with suppliers by WhatsApp most of the time, sometimes by email or phone. The app does not email suppliers.

- **Status:** each visit has a status switch (Proposed / Confirmed / Declined) plus an optional note, e.g. "Confirmed by João on WhatsApp".
- **WhatsApp shortcut:** *Claude's call.* A "Message on WhatsApp" button opens WhatsApp with the supplier contact's number and a pre-filled Portuguese message giving date, time and who's coming. Staff send it themselves, then set the status.

## Access (Daniel's answer)

- **The link is the access.** Anyone with the trip link can see the trip. A client forwards it to 20 colleagues and they can all open it. Creating an account is optional, never required.
- **Old links keep working.** Staff can edit the trip key, and keys used before stay valid as aliases. *Claude's call.*
- **Commercial data stays staff-only.** Bags shipped, supplier ranking, the suggestion panel, driver costs and internal notes are shown only to signed-in Wolthers staff. They are left out of the data sent to everyone else, not just hidden on screen. *Claude's call.*
- **Comments & Reviews:** anyone with the link can post by giving their name. Signed-in users post as themselves. *Claude's call.*

## Split days (Daniel's answer)

A trip can split up on the same day. Splits are rare: two cars, or two groups visiting different suppliers.

- **Data model:** every visit, drive, meal and overnight belongs to a group. A trip normally has one group. The data model and the routing work per group from day one.
- **Calendar:** shows one column per day, and that column splits into side-by-side lanes when a day has more than one group.
- **Itinerary and email:** list each group's activities under a group label on the days where the trip splits.
- **Delivery:** the split-day editing screen can land after the first version. The data model can't. *Claude's call.*

## First version: Friday 30 October 2026 (Daniel's deadline)

"At least the first working trip plan". In order of priority, so that if time runs short, items drop from the bottom:

1. One-screen create (client, travellers, staff, dates, start point), saving a draft.
2. Supplier suggestions from contracts, plus adding a supplier to introduce.
3. Host geocoding and automatic route planning on the best roads: ordering, day split, drives with time, km and road names.
4. Itinerary view with the map (main view, current look and layout).
5. Overview email draft.
6. Calendar view with drag-and-drop for visits.
7. Overnight hotel suggestions, and drag for overnights.
8. Lunch suggestions.

After the first version: split-day editing, the WhatsApp shortcut, assigning drivers and cars with driver costs (tables already exist), expenses and receipts, meeting notes, flights, and the sync of costs to sys.

## Data: shared Supabase project (`ojyonxplpmhvcgaycznc`)

- **Companies:**
  - `companies.trading_roles` (jsonb array) is the classification. Buyers contain `buyer`; hosts contain `seller` or `exporter`. Ignore `category`, which is `importer_roaster` on nearly every row.
  - There are about 1,930 companies (458 buyers, 1,055 hosts).
  - PostgREST caps responses at 1,000 rows, so page through results or search server-side.
- **Supplier ranking:** `contracts` has 32k rows with `buyer_id`, `end_buyer_id`, `seller_id`, `shipper_id`, `volume_bags` and `contract_date`.
- **Locations, the big gap:**
  - only 2 companies have `latitude`/`longitude`
  - 947 hosts have a `city`, 7 have an `address`, and 105 have neither
  - `company_addresses` and `company_locations` (16 rows) also exist; check them first
  - Routing needs coordinates, so hosts must be geocoded (Google, already used by the old app) and the result saved. Where a host only has a city, the visit falls back to the city centre, and staff can pin the exact spot.
- **Trips:**
  - existing tables: `trips`, `activities`, `itinerary_items`, `trip_participants`, `trip_hotels`, `trip_meetings`, `trip_flights`
  - only 3 trips exist, so the builder may reshape these tables
  - the 3 existing trips must keep working in the itinerary view
- **Fleet and drivers:** `vehicles` and `external_drivers` (now with `daily_rate`, `daily_rate_currency`); `trip_vehicles` (now with `external_driver_id`); `trip_driver_costs` (new: days × daily rate + fuel, tolls, overnight allowance, other; generated `total`; `sys_synced_at` and `sys_cost_ref` for a later sync). This SQL is already applied.
- **Migrations:** Daniel applies them himself. Give him the SQL to paste.

## Constraints

- **Stack:** the same as sys: Next.js 16, React 19, Tailwind 4, `@supabase/ssr`, Resend, Vitest. It lives in this repo (`trips`), which still holds the old HTML/PHP app that needs removing or archiving.
- **Staff sign-in:** Microsoft, through Supabase Auth, the same way sys does it (`Wolthers-system/wolthers-app/src/lib/auth`).
- **Client access:** see "Access" above.
- **The old app keeps working until cutover.** Change the existing trips tables only by adding to them, or build new ones alongside. Don't reshape anything the live app reads. *Claude's call.*
- **Phone use:** the itinerary view must read well on a phone; staff check it in the car.
- **File size:** keep files under ~2,000 lines.

## Other calls Claude made (Daniel to check)

- **Staff:** come from the same user table sys signs staff in against. Check whether that is `user_profiles` or `users` before building.
- **Travellers:** a client's travellers are sys contacts where they exist, otherwise guests typed in by hand (`trip_participants` already has guest fields).
- **Clients per trip:** a trip can have more than one client company. Supplier suggestions combine all of them.
- **Geocodes:** saved back into sys `companies.latitude/longitude`, not copied into a trips table.
- **Visit location:** a visit is at the company's main location by default. Staff can pick another of its sites (`company_locations`) or drop a pin, e.g. visiting the mill rather than the Santos office.
- **New suppliers:** creating a brand-new company stays in sys. The trips app only picks from existing ones.
- **Overview email:** sent through Resend from a Wolthers address, with replies going to the staff member who sent it.
- **Approval:** the client replies to approve. Staff then mark the trip Approved. Changing an Approved or Confirmed trip marks it "changed since sent", and the next overview highlights what changed.
- **Routing:** Google first. If the test legs show Google can't keep to main roads, come back to Daniel before adding a separate routing server, since that costs money.

## Left to the builder

- **Best-roads routing:** choose and implement the technique, and prove it on a set of known Brazil legs before building on it. Examples: Santos → Guaxupé, Guaxupé → Varginha, Varginha → Três Pontas, Carmo de Minas → GRU. Note that Google's Routes API has no "avoid unpaved" option.
- **Visit ordering and day-splitting:** the algorithm, plus defaults for visit length (*Claude's call: 2h*), day start (07:00) and latest arrival.
- **Hotel and restaurant sources:** *Claude's call:* Google Places near the end-of-day point. Hotels Wolthers has used on earlier trips come first, then by rating and distance from the route.
- **Ranking window:** *Claude's call:* contracts from the last 3 years, counting a client as `buyer_id` or `end_buyer_id`.
- **Schema details** for visits, drives, meals, overnights and stage, within the "Data" constraints above.
- **Cutover:** when trips.wolthers.com switches from the old app to this one.
