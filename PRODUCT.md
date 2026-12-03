# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Fresh rebuild in this repo (`trips`), replacing the live `wolthers-travel-app` (Next.js 15) that serves trips.wolthers.com today. The rebuild uses the same Supabase project as sys.wolthers.com (`Wolthers-system/wolthers-app`, Next.js 16 / React 19 / Tailwind 4). The framework is open, but matching the sys stack is the default assumption. Only working logic gets ported from wolthers-travel-app. Its 9-step wizard, hardcoded colors and mock-data fallbacks stay behind.

## Users

- **Wolthers staff planning** (Daniel, Tom Sullivan, Svenn and Rasmus Wolthers): build itineraries, pick buyer companies and exporter hosts, assign vehicles and drivers, and track trip costs. They work at a desk, usually days or weeks before the trip.
- **Staff on the road**: check today's schedule, the next visit, the car and the driver on a phone between farm and mill visits in Brazil, sometimes with poor signal.
- **Buyer guests**: clients travelling with Wolthers (for example, roasters visiting origin) who view their own itinerary.
- **Drivers and hosts**: external drivers (such as Fabricio and Petter) and exporter or farm hosts who receive the schedule that concerns them.

## Product Purpose

Plan and run coffee-origin trips: in-land buyer visits to exporters and farms, and convention trips (NCA, SCTA, SIC, World of Coffee). A trip brings together dates, Wolthers staff, travelling buyer companies, host companies, vehicles, drivers, hotels, flights and a day-by-day schedule. Success means a staff member can set up a multi-day Brazil trip in minutes, and everyone on it always knows where they are going next.

## Positioning

The trips app is the travel arm of the Wolthers system, not a standalone tool. Companies, contacts, staff and fleet come from the same database as sys.wolthers.com, and trip costs flow back into sys trip costs. Visit history per company is a by-product of that.

## Operating Context

- Two trip types, each with its own setup: **in-land** (multi-company visits, driving routes, own fleet or a rental) and **convention** (event lookup, hotels, flights, airport transport).
- Fleet: company vehicles (for example, Jeep Wrangler 2019 and LR Discovery 4 2015), rentals, staff who can drive, and external drivers.
- Trips are identified by short codes such as `JOH-SEP27`.

## Capabilities and Constraints

- **Companies:** read from the shared `companies` table that sys.wolthers.com owns. Buyers travel with you; exporters, farms and mills act as hosts. The live app filters on `category = 'buyer'` and no longer finds any companies, because sys now classifies companies another way. The new app must use the sys classification: `companies.trading_roles` (jsonb array). Buyers have `buyer`; hosts have `seller` or `exporter`. `category` is `importer_roaster` on almost every row and is meaningless now. About 1,930 companies (458 buyers, 1,055 hosts as of 2026-10-23), so reads must page past PostgREST's 1,000-row cap.
- **Drivers:** a vehicle's driver can be a participating staff member or an external driver. A trip may use a rental instead of a fleet car. Leaving a driver unassigned must never block saving the trip.
- **Driver costs:** each external driver has a default daily rate (BRL). Trip driver cost = rate × days assigned, plus per-trip extras (fuel, tolls, overnight allowance). Both rate and extras can be edited on each trip. Costs are later synced to sys.wolthers.com trip costs. *Open: the target sys table and the sync direction.*
- **Auth:** Microsoft (Azure) sign-in for staff. *Open: how guests, drivers and hosts get access (magic link, shared token, or account).*
- Existing features to keep or re-evaluate: meeting notes, email invitations and host confirmations, route maps, expenses and receipts, and per-trip notes.

## Brand Commitments

- Name and logo: "wolthers ASSOCIATES" wordmark (assets in `images/` and in wolthers-travel-app).
- The current colour scheme was explicitly rejected and must not be carried forward.
- Clean UI, no themed costume. A textured "coffee sack" direction (jute, stencil type) was built and rejected outright on 2026-10-23. Match the polish of **Linear** (crisp, quiet, precise) and **Airbnb** (friendly, generous trip pages). Use the Wolthers green (logo #2D5A47) as the brand accent.
- Keep the redesign's layout: sidebar navigation; trip page with the schedule on the left and readiness, costs, fleet and people panels on the right; no wizard.

## Evidence on Hand

Real trips in the database: World of Coffee San Diego 2026, Swiss Coffee Dinner, First Watch Supplier Summit, and the in-progress "Joh Joh" Brazil trip. There are no testimonials or usage metrics, and none should be invented.

## Product Principles

1. **One source of truth.** Companies, people, fleet and costs live in the sys database. Trips never keep their own copies.
2. **Never block on optional data.** Users can save a draft trip at any point and fill in drivers, hosts and schedule later.
3. **Plan at the desk, use on the road.** Desk-side setup can be dense. Information needed during the trip must be readable on a phone in a moving car.
4. **Each audience sees only its own trip.** Guests, drivers and hosts get only the part of the trip that concerns them.
