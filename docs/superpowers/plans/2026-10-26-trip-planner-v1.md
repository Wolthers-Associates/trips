# Wolthers Trips Planner v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new Next.js app in this repo where Wolthers staff create an in-land trip on one screen, get supplier suggestions from sys contracts, auto-plan a route on the best roads, and adjust it in a Teams-style calendar. Clients open an itinerary page (current trips.wolthers.com look) and receive an overview email.

**Architecture:** Next.js App Router with server components and server actions. All database access is server-side through the Supabase service role, behind two gates: `getViewer()` (staff = `user_profiles.user_type = 'internal'`) and `loadTripView()` (strips commercial fields for non-staff). Routing, ordering and scheduling are pure functions in `src/lib/planner` and `src/lib/routing`, fed by a thin Google Maps Platform client with a leg cache table. Schema changes are additive, so the old app keeps running.

**Tech Stack:** Next.js 16.1.6, React 19.2.3, Tailwind 4, `@supabase/ssr` ^0.9.0, `@supabase/supabase-js` ^2.99.2, Resend ^6.10.0, Vitest ^4.1.10 + Testing Library (jsdom), `@dnd-kit/core`, `@vis.gl/react-google-maps`, Google Routes API, Route Matrix, Geocoding API, Places API (New), Static Maps.

**Spec:** `docs/superpowers/specs/2026-10-26-trips-rebuild-design.md`

## Global Constraints

- Nothing blocks saving on optional data (driver, car, hotel, hosts, schedule). Only title, client, dates and start point are required to create a trip.
- Commercial data (bags shipped, supplier ranking, the suggestion panel, driver costs, `notes` and `status_note`) is never sent to non-staff. Strip it on the server, not in CSS.
- Staff means a signed-in user whose `user_profiles.user_type = 'internal'`. Everyone else is public.
- Anyone with the trip link can see the trip, and no account is needed.
- Companies are classified by `companies.trading_roles` (jsonb array). Buyers contain `buyer`; hosts contain `seller` or `exporter`. Never filter on `category`. Never fetch all companies to the browser: search on the server.
- DB changes are additive only (new tables, new nullable or defaulted columns). Never alter or drop what the old app reads.
- Daniel applies all SQL himself. Hand him the SQL file contents to paste; never run DDL.
- Keep files under ~2,000 lines.
- Overview email copy is fixed:
  - no emojis anywhere
  - departures render as `Depart Santos (Imigrantes, Bandeirantes, Anhanguera)` for the first drive of a day and `Depart for Varginha (Fernão Dias)` mid-day
  - the line under each departure is `Drive 5h 30 · 440 km`
  - the header has `WOLTHERS ASSOCIATES`, the title, the trip key, an online link and the summary line
  - the full route map sits at the bottom
- Calendar blocks have no left accent bar:
  - confirmed visit: light green fill
  - proposed visit: dashed green outline on white
  - drive: grey
  - meal: light amber
  - overnight: a row under each day
- The itinerary page ports the look and layout of the old `wolthers-travel-app` trip page: dark theme, green header, gold title, day cards with green headers, "End of Coffee Trip", Comments & Reviews.
- Planner defaults:
  - visit length 120 min
  - day start 07:00
  - a visit must end by 18:00
  - lunch 60 min, placed before the first visit arriving at or after 11:30, or at arrival after a drive ending by 15:00
  - drives under 2 km are not shown
- Supplier ranking: contracts from the last 3 years where the client is `buyer_id` or `end_buyer_id`, summed `volume_bags` per `seller_id`.
- Brand green `#2D5A47`. Dates are `YYYY-MM-DD` strings and are formatted without timezone conversion.
- Env vars:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `GOOGLE_MAPS_SERVER_KEY` (Routes, Route Matrix, Geocoding, Places, Static Maps)
  - `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` (Maps JS, referrer-restricted)
  - `RESEND_API_KEY`
  - `EMAIL_FROM`
  - `NEXT_PUBLIC_SITE_URL`

## Review Focus

1. **A host with no coordinates, address or city** (105 hosts). Planning skips it and returns it under `unlocated`, the UI lists it as "needs location", and the rest of the trip still plans. Test: Task 12.
2. **More visits than fit in the trip's days.** The extra stops come back in `unscheduled` and are shown; nothing is silently dropped. Test: Task 11.
3. **Google returns no route or errors.** The leg falls back to a straight-line estimate flagged `isEstimate`, and planning completes. Test: Task 8.
4. **Accented search** (`Pocos` finds "Poços", `cooxupe` finds "Cooxupé"). Test: Task 6.
5. **A date near a timezone boundary** renders on the right day: `2027-07-06` shows "Tue 6 Jul" on a UTC server. Test: Task 5.

---

## File map

```
legacy/                                   old HTML/PHP app, moved as-is (Task 1)
supabase/migrations/20261026_trip_planner.sql      (Task 2)
scripts/check-schema.ts, scripts/prove-legs.ts     (Tasks 2, 9)
src/app/layout.tsx, globals.css, page.tsx          dashboard (Tasks 1, 7)
src/app/login/page.tsx, auth/callback/route.ts     (Task 3)
src/app/trips/new/page.tsx + actions.ts            create screen (Task 7)
src/app/trips/[key]/page.tsx                       itinerary view (Task 13)
src/app/trips/[key]/calendar/page.tsx              calendar (Tasks 16-18)
src/app/trips/[key]/map.png/route.ts               static map proxy (Task 15)
src/app/trips/[key]/day/[date]/route.ts            .ics for "Add day to calendar" (Task 13)
src/app/trips/[key]/actions.ts                     plan/move/status/stage/overnight/comment/send actions
src/lib/supabase/{admin,server,client}.ts          (Task 3)
src/lib/auth/viewer.ts                             getViewer/requireStaff (Task 3)
src/lib/companies/{roles,search}.ts                (Tasks 1, 6)
src/lib/suppliers/suggest.ts                       (Task 6)
src/lib/trips/{types,keys,load,format}.ts          (Tasks 4, 5)
src/lib/geo/locate.ts                              (Task 10)
src/lib/routing/{google,roads,best,legs}.ts        (Task 8)
src/lib/planner/{order,schedule,drives,layout}.ts  (Tasks 11, 16, 17)
src/lib/places/{search,rank}.ts                    (Task 18)
src/lib/email/{overview,static-map,send}.ts        (Task 15)
src/components/itinerary/*                         ported look (Task 13)
src/components/calendar/*                          (Tasks 16-18)
src/components/create/CreateTripForm.tsx          (Task 7)
```

---

### Task 1: Archive the old app and scaffold the new one

**Files:**
- Move: every tracked file at the repo root except `.git*`, `README.md`, `PRODUCT.md`, `DESIGN.md`, `design/`, `docs/`, `.impeccable/` → `legacy/`
- Create: `package.json`, `next.config.ts`, `tsconfig.json`, `postcss.config.mjs`, `vitest.config.ts`, `vitest.setup.ts`, `.env.example`, `.gitignore` (include `.superpowers/`, `.env*.local`, `node_modules`, `.next`), `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` (placeholder)
- Create: `src/lib/companies/roles.ts` (port of `wolthers-travel-app/src/lib/company-roles.ts`)
- Test: `src/lib/companies/roles.test.ts`

**Interfaces:**
- Produces: `isBuyerCompany(c)`, `isHostCompany(c)`, `isWolthersCompany(c)`, each taking `{ name?: string|null; category?: string|null; trading_roles?: string[]|null }` and returning `boolean`

- [ ] **Step 1:** `git switch -c feat/trip-planner`, then `git mv` the legacy files into `legacy/`.
- [ ] **Step 2:** Create the Next.js app files with the versions in Tech Stack, plus `@testing-library/react`, `@testing-library/jest-dom` and `jsdom`. Set the Vitest environment to `jsdom`. Use the `@/` path alias for `src/`. Font: Inter (the old app's font).
- [ ] **Step 3: Write the failing test**

```ts
import { isBuyerCompany, isHostCompany } from './roles'
it('classifies by trading_roles', () => {
  expect(isBuyerCompany({ name: 'Joh Joh', trading_roles: ['buyer'] })).toBe(true)
  expect(isHostCompany({ name: 'Cooxupé', trading_roles: ['seller'] })).toBe(true)
  expect(isHostCompany({ name: 'X', trading_roles: ['exporter', 'shipper'] })).toBe(true)
  expect(isHostCompany({ name: 'X', category: 'importer_roaster', trading_roles: [] })).toBe(false)
  expect(isBuyerCompany({ name: 'Wolthers & Associates', trading_roles: ['buyer'] })).toBe(false)
})
```

- [ ] **Step 4:** `npx vitest run src/lib/companies` → FAIL (module missing).
- [ ] **Step 5:** Port `roles.ts`.
- [ ] **Step 6:** Run `npx vitest run` → PASS, then `npm run build` → success.
- [ ] **Step 7:** Commit: `chore: archive legacy app and scaffold Next.js trips app`.

---

### Task 2: Database schema (Daniel applies)

**Files:**
- Create: `supabase/migrations/20261026_trip_planner.sql` (contents below)
- Create: `scripts/check-schema.ts`. Using the service role, it selects `limit 0` from each new table and calls both RPCs with harmless arguments. It prints `OK <name>` or `MISSING <name>` and exits non-zero on any missing.

**Interfaces:**
- Produces:
  - tables `trip_key_aliases`, `trip_clients`, `trip_people`, `trip_groups`, `trip_plan_items`, `trip_comments`, `route_leg_cache`
  - new `trips` columns `stage`, `start_place`, `end_place`, `planned_by`, `plan_updated_at`, `last_sent_at`
  - RPCs `trip_supplier_suggestions(p_client_ids uuid[], p_since date)` and `trip_search_companies(p_query text, p_role text, p_limit int)`

- [ ] **Step 1:** Write the SQL file:

```sql
-- Wolthers Trips planner v1. Additive only: the live app keeps working.
create extension if not exists unaccent with schema extensions;

alter table public.trips
  add column if not exists stage text not null default 'draft'
    check (stage in ('draft','sent','approved','confirmed')),
  add column if not exists start_place jsonb,
  add column if not exists end_place jsonb,
  add column if not exists planned_by uuid references public.user_profiles(id) on delete set null,
  add column if not exists plan_updated_at timestamptz,
  add column if not exists last_sent_at timestamptz;

create table if not exists public.trip_key_aliases (
  key text primary key,
  trip_id uuid not null references public.trips(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.trip_clients (
  trip_id uuid not null references public.trips(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  primary key (trip_id, company_id)
);

create table if not exists public.trip_people (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  role text not null check (role in ('staff','traveller')),
  user_profile_id uuid references public.user_profiles(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  guest_name text,
  guest_email text,
  company_id uuid references public.companies(id) on delete set null,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  constraint trip_people_identity check (num_nonnulls(user_profile_id, contact_id, guest_name) >= 1)
);
create index if not exists trip_people_trip_idx on public.trip_people(trip_id);

create table if not exists public.trip_groups (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null default 'Main',
  sort int not null default 0
);
create index if not exists trip_groups_trip_idx on public.trip_groups(trip_id);

create table if not exists public.trip_plan_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  group_id uuid not null references public.trip_groups(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('visit','drive','meal','overnight','other')),
  starts_at time,
  ends_at time,
  title text not null,
  subtitle text,
  company_id uuid references public.companies(id) on delete set null,
  company_location_id uuid references public.company_locations(id) on delete set null,
  place_id text,
  place_name text,
  town text,
  lat double precision,
  lng double precision,
  location_precision text check (location_precision in ('address','city','pin','place')),
  status text check (status in ('proposed','confirmed','declined')),
  status_note text,
  notes text,
  distance_m integer,
  duration_s integer,
  road_names text[] not null default '{}',
  polyline text,
  is_estimate boolean not null default false,
  sort int not null default 0,
  source_activity_id uuid unique references public.activities(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists trip_plan_items_trip_day_idx on public.trip_plan_items(trip_id, day, sort);
create index if not exists trip_plan_items_overnight_place_idx on public.trip_plan_items(place_id) where kind = 'overnight';
create index if not exists trip_plan_items_company_visit_idx on public.trip_plan_items(company_id) where kind = 'visit';

create table if not exists public.trip_comments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 80),
  author_profile_id uuid references public.user_profiles(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  rating smallint check (rating between 1 and 5),
  created_at timestamptz not null default now()
);
create index if not exists trip_comments_trip_idx on public.trip_comments(trip_id, created_at);

create table if not exists public.route_leg_cache (
  from_key text not null,
  to_key text not null,
  distance_m integer not null,
  duration_s integer not null,
  road_names text[] not null default '{}',
  polyline text not null,
  highway_share real not null,
  fetched_at timestamptz not null default now(),
  primary key (from_key, to_key)
);

-- Server uses the service role only; no client policies.
alter table public.trip_key_aliases enable row level security;
alter table public.trip_clients enable row level security;
alter table public.trip_people enable row level security;
alter table public.trip_groups enable row level security;
alter table public.trip_plan_items enable row level security;
alter table public.trip_comments enable row level security;
alter table public.route_leg_cache enable row level security;

create or replace function public.trip_supplier_suggestions(
  p_client_ids uuid[],
  p_since date default (current_date - interval '3 years')::date
) returns table (company_id uuid, name text, city text, state text, bags numeric, contracts bigint, last_visit date)
language sql stable security definer set search_path = public as $$
  select c.id, c.name, c.city, c.state,
         sum(k.volume_bags)::numeric, count(*),
         (select max(i.day) from public.trip_plan_items i where i.company_id = c.id and i.kind = 'visit')
  from public.contracts k
  join public.companies c on c.id = k.seller_id
  where (k.buyer_id = any(p_client_ids) or k.end_buyer_id = any(p_client_ids))
    and k.contract_date >= p_since
    and (c.trading_roles ? 'seller' or c.trading_roles ? 'exporter')
  group by c.id
  order by 5 desc nulls last
  limit 30;
$$;

create or replace function public.trip_search_companies(p_query text, p_role text, p_limit int default 20)
returns table (id uuid, name text, fantasy_name text, city text, state text, country text, address text,
               latitude double precision, longitude double precision)
language sql stable security definer set search_path = public, extensions as $$
  select c.id, c.name, c.fantasy_name, c.city, c.state, c.country, c.address,
         c.latitude::double precision, c.longitude::double precision
  from public.companies c
  where (unaccent(c.name) ilike '%' || unaccent(p_query) || '%'
         or unaccent(coalesce(c.fantasy_name, '')) ilike '%' || unaccent(p_query) || '%')
    and case p_role
          when 'buyer' then c.trading_roles ? 'buyer'
          when 'host'  then (c.trading_roles ? 'seller' or c.trading_roles ? 'exporter')
          else true end
    and c.name not ilike '%wolthers%'
  order by c.name
  limit least(p_limit, 50);
$$;

revoke execute on function public.trip_supplier_suggestions(uuid[], date) from public, anon, authenticated;
revoke execute on function public.trip_search_companies(text, text, int) from public, anon, authenticated;

-- Carry the 3 existing trips into the new model (idempotent).
insert into public.trip_groups (trip_id)
select t.id from public.trips t
where not exists (select 1 from public.trip_groups g where g.trip_id = t.id);

insert into public.trip_plan_items
  (trip_id, group_id, day, kind, starts_at, ends_at, title, subtitle, company_id, status, notes, sort, source_activity_id)
select a.trip_id, g.id, a.activity_date,
       case when a.company_id is not null then 'visit' else 'other' end,
       nullif(a.start_time::text, '')::time, nullif(a.end_time::text, '')::time,
       a.title, a.description, a.company_id,
       case when a.is_confirmed then 'confirmed' else 'proposed' end,
       a.notes,
       row_number() over (partition by a.trip_id, a.activity_date order by a.start_time),
       a.id
from public.activities a
join lateral (select id from public.trip_groups g where g.trip_id = a.trip_id order by sort limit 1) g on true
where a.activity_date is not null
on conflict (source_activity_id) do nothing;

insert into public.trip_people (trip_id, role, user_profile_id)
select distinct p.trip_id, 'staff', up.id
from public.trip_participants p
join public.users u on u.id = p.user_id
join public.user_profiles up on lower(up.email) = lower(u.email) and up.user_type = 'internal'
where not exists (select 1 from public.trip_people x where x.trip_id = p.trip_id and x.user_profile_id = up.id);
```

- [ ] **Step 2:** Paste the full SQL to Daniel and wait for him to confirm it's applied. If it errors, fix the SQL and hand it back.
- [ ] **Step 3:** Run `npx tsx scripts/check-schema.ts` → every line `OK`, exit 0.
- [ ] **Step 4:** Commit: `feat(db): trip planner schema`.

---

### Task 3: Supabase clients and staff sign-in

**Files:**
- Create:
  - `src/lib/supabase/admin.ts` (service role, `import 'server-only'`)
  - `src/lib/supabase/server.ts` (cookie session, `@supabase/ssr`)
  - `src/lib/supabase/client.ts`
  - mirror `Wolthers-system/wolthers-app/src/lib/supabase/{admin,server,client}.ts`
- Create: `src/lib/auth/viewer.ts`, `src/app/login/page.tsx` (Microsoft button: `signInWithOAuth({ provider: 'azure', options: { redirectTo: origin + '/auth/callback', scopes: 'openid profile email' } })`, as in sys `src/app/login/page.tsx:126`), `src/app/auth/callback/route.ts` (exchange code, redirect to `/`)
- Test: `src/lib/auth/viewer.test.ts`

**Interfaces:**
- Produces: `type Viewer = { kind: 'staff'; profileId: string; name: string; email: string } | { kind: 'public' }`
- Produces: `getViewer(): Promise<Viewer>`. It reads the session user, then `user_profiles` by id with the admin client.
- Produces: `requireStaff(): Promise<Extract<Viewer, {kind:'staff'}>>`. It throws `new Error('STAFF_ONLY')` when the viewer is not staff.

- [ ] **Step 1: Write the failing tests.** Mock both supabase modules.
  - no session → `{ kind: 'public' }`
  - profile `user_type: 'internal'` → staff, with `name` taken from `full_name`
  - `user_type: 'external'` → public
  - `requireStaff()` for public rejects with `STAFF_ONLY`
- [ ] **Step 2:** Run `npx vitest run src/lib/auth` → FAIL.
- [ ] **Step 3:** Implement `viewer.ts` and the three clients.
- [ ] **Step 4:** Run `npx vitest run src/lib/auth` → PASS.
- [ ] **Step 5:** Ask Daniel to add `http://localhost:3000/auth/callback` and `https://<preview host>/auth/callback` to Supabase Auth redirect URLs. Then run `npm run dev`, sign in, and confirm `/` shows the signed-in name.
- [ ] **Step 6:** Commit: `feat(auth): staff sign-in via Microsoft`.

---

### Task 4: Trip keys and the trip view loader

**Files:**
- Create: `src/lib/trips/types.ts`, `src/lib/trips/keys.ts`, `src/lib/trips/load.ts`
- Test: `src/lib/trips/keys.test.ts`, `src/lib/trips/load.test.ts`

**Interfaces:**
- Produces (`types.ts`):

```ts
export type TripStage = 'draft' | 'sent' | 'approved' | 'confirmed'
export type PlanItemKind = 'visit' | 'drive' | 'meal' | 'overnight' | 'other'
export type VisitStatus = 'proposed' | 'confirmed' | 'declined'
export interface Place { label: string; lat: number; lng: number; town?: string | null; placeId?: string | null }
export interface PlanItem {
  id: string; groupId: string; day: string; kind: PlanItemKind
  startMin: number | null; endMin: number | null
  title: string; subtitle: string | null; companyId: string | null
  place: Place | null; locationPrecision: 'address' | 'city' | 'pin' | 'place' | null
  status: VisitStatus | null; statusNote: string | null; notes: string | null
  distanceM: number | null; durationS: number | null; roadNames: string[]; polyline: string | null
  isEstimate: boolean; sort: number
}
export interface TripView {
  id: string; key: string; title: string; description: string | null; tripType: string
  startDate: string; endDate: string; stage: TripStage; changedSinceSent: boolean
  startPlace: Place | null; endPlace: Place | null
  clients: { id: string; name: string }[]
  staff: { id: string; name: string; email: string | null }[]
  travellers: { id: string; name: string; email: string | null; companyName: string | null }[]
  groups: { id: string; name: string }[]
  items: PlanItem[]
}
```

- Produces (`keys.ts`):
  - `makeTripKey(clientName: string, startDate: string): string`. Take the first 3 letters A–Z of the unaccented, uppercased client name (pad with `X`), then `-`, then the 3-letter English month uppercased and a 2-digit year.
  - `nextFreeKey(base: string, taken: (k: string) => Promise<boolean>): Promise<string>`. Returns `base`, then `base-2`, `base-3` and so on.
  - `resolveTripKey(key: string): Promise<{ tripId: string; canonicalKey: string; isAlias: boolean } | null>`. Matches `trips.access_code` case-insensitively, then `trip_key_aliases.key`.
- Produces (`load.ts`): `loadTripView(tripId: string, viewer: Viewer): Promise<TripView>`. For a public viewer:
  - every item's `notes` and `statusNote` are `null`
  - every staff and traveller `email` is `null`
  - `changedSinceSent` is `last_sent_at != null && plan_updated_at > last_sent_at`

- [ ] **Step 1: Write the failing tests:**

```ts
expect(makeTripKey('Joh Joh Kaffe', '2027-07-06')).toBe('JOH-JUL27')
expect(makeTripKey('Ölfabrik', '2026-11-02')).toBe('OLF-NOV26')
expect(makeTripKey('Q', '2026-01-10')).toBe('QXX-JAN26')
expect(await nextFreeKey('JOH-JUL27', async k => k === 'JOH-JUL27')).toBe('JOH-JUL27-2')
```

  `load.test.ts` builds a fake admin client returning one trip with an item where `notes: 'call João'` and `status_note: 'ok on WhatsApp'`, and checks:
  - public view → `items[0].notes === null`, `statusNote === null`, `staff[0].email === null`
  - staff view keeps all three
  - `starts_at '14:00:00'` becomes `startMin === 840`
- [ ] **Step 2:** Run `npx vitest run src/lib/trips` → FAIL.
- [ ] **Step 3:** Implement `keys.ts` and `load.ts`. `load.ts` uses explicit column lists, not `*`, so that new commercial columns never leak by default.
- [ ] **Step 4:** Run `npx vitest run src/lib/trips` → PASS.
- [ ] **Step 5:** Commit: `feat(trips): trip keys and viewer-aware trip loader`.

---

### Task 5: Formatting helpers

**Files:**
- Create: `src/lib/trips/format.ts`
- Test: `src/lib/trips/format.test.ts`

**Interfaces:**
- Produces:
  - `formatDuration(minutes: number): string`
  - `formatKm(meters: number): string`
  - `formatDayHeading(day: string, index: number): string`
  - `formatShortDate(day: string): string`
  - `formatClock(min: number): string`
  - `tripDays(startDate: string, endDate: string): string[]`

- [ ] **Step 1: Write the failing tests:**

```ts
expect(formatDuration(330)).toBe('5h 30')
expect(formatDuration(165)).toBe('2h 45')
expect(formatDuration(120)).toBe('2h')
expect(formatDuration(40)).toBe('40 min')
expect(formatKm(440_400)).toBe('440 km')
expect(formatKm(1_050_000)).toBe('1,050 km')
expect(formatDayHeading('2027-07-06', 0)).toBe('Day 1 · Tue 6 Jul')
expect(formatShortDate('2027-07-09')).toBe('Fri 9 Jul')
expect(formatClock(450)).toBe('07:30')
expect(tripDays('2027-07-06', '2027-07-09')).toEqual(['2027-07-06','2027-07-07','2027-07-08','2027-07-09'])
```

  Also add a test that sets `process.env.TZ = 'America/Sao_Paulo'` and then `'UTC'`, and asserts `formatShortDate('2027-07-06') === 'Tue 6 Jul'` both times. Implement with `Date.UTC` plus `getUTC*`, never `new Date('YYYY-MM-DD')` with local getters.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit: `feat(trips): duration, distance and date formatting`.

---

### Task 6: Company search and supplier suggestions

**Files:**
- Create: `src/lib/companies/search.ts`, `src/lib/suppliers/suggest.ts`
- Test: `src/lib/companies/search.test.ts`, `src/lib/suppliers/suggest.test.ts`

**Interfaces:**
- Produces: `searchCompanies(query: string, role: 'buyer' | 'host' | 'any', limit = 20): Promise<CompanyHit[]>`, calling RPC `trip_search_companies`. Returns `[]` for a query shorter than 2 characters without calling the RPC.
- Produces: `CompanyHit = { id; name; fantasyName; city; state; country; address; lat: number|null; lng: number|null }`
- Produces: `suggestSuppliers(clientIds: string[]): Promise<SupplierSuggestion[]>`, calling RPC `trip_supplier_suggestions`. Returns `[]` for empty `clientIds`.
- Produces: `SupplierSuggestion = { companyId; name; town: string|null; bags: number; contracts: number; lastVisit: string|null }`. `town` is `city` + `, ` + `state` when both are present.

- [ ] **Step 1: Write the failing tests** with a mocked admin `rpc`:
  - `searchCompanies('Po', 'host')` calls `rpc('trip_search_companies', { p_query: 'Po', p_role: 'host', p_limit: 20 })`
  - `searchCompanies('P', 'host')` returns `[]` with no call
  - `suggestSuppliers(['a'])` maps `{ bags: '8200' }` to `bags: 8200`, and `city 'Patrocínio', state 'MG'` to `town 'Patrocínio, MG'`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5 (live check, Review Focus 4):** Run `npx tsx -e` calling `searchCompanies('cooxupe','host')` and `searchCompanies('pocos','any')` against the real DB. Both return a hit with an accented name. Then call `suggestSuppliers([<Joh Joh id from searchCompanies('joh joh','buyer')>])` and confirm it returns rows sorted by bags. Paste the output to Daniel.
- [ ] **Step 6:** Commit: `feat(companies): server-side search and supplier suggestions`.

---

### Task 7: One-screen create and the staff dashboard

**Files:**
- Create: `src/components/create/CreateTripForm.tsx` (client component), `src/app/trips/new/page.tsx`, `src/app/trips/new/actions.ts`, `src/app/api/companies/search/route.ts` (GET, staff only, wraps `searchCompanies`), `src/app/api/people/route.ts` (GET, staff only: internal `user_profiles`, plus `contacts` for given company ids)
- Modify: `src/app/page.tsx`. Staff see trips ordered by `start_date` with upcoming first, showing key, title, dates and stage, plus a "New trip" button. Public visitors are redirected to `/login`.
- Test: `src/app/trips/new/validate.test.ts` for `src/app/trips/new/validate.ts`

**Interfaces:**
- Consumes: `searchCompanies`, `makeTripKey`, `nextFreeKey`, `requireStaff`
- Produces: `validateCreateTrip(input: CreateTripInput): { ok: true; value: CreateTripInput } | { ok: false; errors: Record<string,string> }`
- Produces: `CreateTripInput = { title: string; clientIds: string[]; staffIds: string[]; travellers: { contactId?: string; name?: string; email?: string; companyId?: string }[]; startDate: string; endDate: string; startPlace: Place; endPlace: Place | null; key?: string }`
- Produces: `createTrip(input): Promise<{ key: string }>` (server action). It inserts:
  - a `trips` row: `trip_type 'client_visit'`, `status 'planning'`, `stage 'draft'`, `access_code = key`, `planned_by`, `is_draft false`
  - `trip_clients`, `trip_people` and one `trip_groups` row named `Main`
  - then redirects to `/trips/<key>/calendar`
- Start-point presets:
  - `Santos` (-23.9608, -46.3336)
  - `Guarulhos airport (GRU)` (-23.4356, -46.4731)
  - `Uberlândia` (-18.9186, -48.2772)
  - "Other address" uses Places Autocomplete via `@vis.gl/react-google-maps`
- The end point defaults to the start point.

- [ ] **Step 1: Write the failing tests.** `validateCreateTrip` returns these errors:
  - missing title → `errors.title`
  - no clients → `errors.clientIds`
  - `endDate < startDate` → `errors.endDate`
  - missing start place → `errors.startPlace`

  A valid input with empty `staffIds`, `travellers` and `endPlace` returns `ok: true`, because none of those block.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `validate.ts`, the action and the form:
  - the form shows the generated key live (`makeTripKey(firstClient.name, startDate)`), editable, made unique with `nextFreeKey` on save
  - client and traveller pickers search through the API route with a 250 ms debounce
- [ ] **Step 4:** Run `npx vitest run src/app/trips/new` → PASS.
- [ ] **Step 5:** Manual check: `npm run dev`, create "Joh Joh origin trip" for Joh Joh, 2027-07-06 → 2027-07-09, from Santos. You land on `/trips/JOH-JUL27/calendar` (a 404 is fine until Task 16), and the rows exist in Supabase.
- [ ] **Step 6:** Commit: `feat(create): one-screen trip creation and dashboard`.

---

### Task 8: Routing core (best roads, road names, leg cache)

**Files:**
- Create:
  - `src/lib/routing/google.ts` (HTTP client)
  - `src/lib/routing/roads.ts`
  - `src/lib/routing/best.ts`
  - `src/lib/routing/legs.ts` (cache + fallback)
  - `src/lib/routing/fixtures/*.json`
- Test: `roads.test.ts`, `best.test.ts`, `legs.test.ts`

**Interfaces:**
- Produces:
  - `type LatLng = { lat: number; lng: number }`
  - `type RouteStep = { distanceM: number; instruction: string }`
  - `type RouteAlt = { distanceM: number; durationS: number; polyline: string; steps: RouteStep[] }`
  - `type Leg = { distanceM: number; durationS: number; roadNames: string[]; polyline: string; isEstimate: boolean }`
- Produces (`google.ts`):
  - `computeAlternatives(from: LatLng, to: LatLng): Promise<RouteAlt[]>`. POST `https://routes.googleapis.com/directions/v2:computeRoutes` with `travelMode DRIVE`, `routingPreference TRAFFIC_UNAWARE`, `computeAlternativeRoutes true`, `languageCode 'pt-BR'`, `regionCode 'BR'`, and field mask `routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction.instructions`.
  - `computeDurationMatrix(points: LatLng[]): Promise<number[][]>`. POST `https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix`. Returns seconds, with `Infinity` where there's no route.
- Produces (`roads.ts`): `extractRoadNames(steps: RouteStep[]): string[]`, plus `highwayShare(steps: RouteStep[]): number` (0..1).
- Produces (`best.ts`): `pickBestRoute(alts: RouteAlt[]): RouteAlt | null`
- Produces (`legs.ts`): `getLeg(from: LatLng, to: LatLng): Promise<Leg>`. Cache key `lat.toFixed(4)+','+lng.toFixed(4)`; it reads and writes `route_leg_cache`.

Rules the tests pin:
- **Highway step:** the instruction matches `/\b(Rod\.|Rodovia|Via |BR-\d+|[A-Z]{2}-\d+)/`. `highwayShare` is highway-step metres over total metres.
- **`extractRoadNames`:**
  - take the text after `Rod.`/`Rodovia`/`Via ` up to `/`, `,` or end of string
  - strip a leading `do|da|dos|das|de`
  - when a step has only a code, map it with `ROAD_NAMES = { 'SP-160':'Imigrantes', 'SP-150':'Anchieta', 'SP-348':'Bandeirantes', 'SP-330':'Anhanguera', 'BR-381':'Fernão Dias', 'SP-340':'Campinas–Mogi Mirim', 'BR-050':'BR-050' }`, otherwise keep the code
  - sum metres per name and keep names with ≥10% of the leg's metres and ≥5 km
  - order by first appearance, at most 4
- **`pickBestRoute`:**
  - drop alternatives with `durationS > 1.25 × fastest`
  - pick the highest `highwayShare`
  - if two are within 0.02 of each other, the shorter duration wins
- **`getLeg` fallback:** on fetch error, an empty result or `pickBestRoute` returning `null`, use haversine km × 1.35 at 70 km/h, `roadNames []`, `polyline ''`, `isEstimate true`. Never cache an estimate.

- [ ] **Step 1: Write the failing tests:**

```ts
// roads.test.ts: fixture santos-guaxupe.json has steps on "Rod. dos Imigrantes/SP-160" 60 km,
// "Rod. dos Bandeirantes/SP-348" 95 km, "Rod. Anhanguera/SP-330" 150 km, local streets 2 km, "SP-340" 120 km
expect(extractRoadNames(fixture.steps)).toEqual(['Imigrantes', 'Bandeirantes', 'Anhanguera', 'Campinas–Mogi Mirim'])
expect(extractRoadNames([{ distanceM: 190_000, instruction: 'Continue na Rodovia Fernão Dias/BR-381' }])).toEqual(['Fernão Dias'])
// best.test.ts
const fast = alt({ durationS: 3600, steps: [{ distanceM: 50_000, instruction: 'Estrada Municipal' }] })
const paved = alt({ durationS: 4200, steps: [{ distanceM: 70_000, instruction: 'Rod. Fernão Dias/BR-381' }] })
const slow = alt({ durationS: 6000, steps: [{ distanceM: 90_000, instruction: 'Rodovia X' }] })
expect(pickBestRoute([fast, paved, slow])).toBe(paved)   // slow > 1.25× fastest
expect(pickBestRoute([])).toBeNull()
// legs.test.ts (mock google.ts + admin client)
// computeAlternatives rejects → getLeg resolves { isEstimate: true, roadNames: [] }, distanceM ≈ haversine*1.35, no cache insert
// cache hit → computeAlternatives not called
```

- [ ] **Step 2:** Run `npx vitest run src/lib/routing` → FAIL.
- [ ] **Step 3:** Implement the four modules.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit: `feat(routing): best-road leg selection, road names, cache and fallback`.

---

### Task 9: Prove routing on real legs (checkpoint with Daniel)

**Files:**
- Create: `scripts/prove-legs.ts`

- [ ] **Step 1:** Write the script. It calls `computeAlternatives`, `pickBestRoute` and `extractRoadNames` for each leg below and prints one line per alternative: `km`, `duration`, `highwayShare`, `roadNames`, with the chosen one marked. Legs:
  - Santos (-23.9608,-46.3336) → Guaxupé (-21.3050,-46.7128)
  - Guaxupé → Varginha (-21.5514,-45.4303)
  - Varginha → Três Pontas (-21.3667,-45.5128)
  - Carmo de Minas (-22.1222,-45.1289) → GRU (-23.4356,-46.4731)
- [ ] **Step 2:** Run `npx tsx scripts/prove-legs.ts` and paste the output to Daniel. Ask: "Are these the roads you'd drive?"
- [ ] **Step 3: Gate.**
  - If Daniel confirms, continue.
  - If any chosen leg uses roads he wouldn't take, stop and bring him the options. The spec says to come back to him before paying for a routing server.
  - Record his answer in the spec under "Left to the builder".
- [ ] **Step 4:** Commit: `chore(routing): leg proof script`.

---

### Task 10: Locating hosts

**Files:**
- Create: `src/lib/geo/locate.ts`
- Test: `src/lib/geo/locate.test.ts`

**Interfaces:**
- Consumes: `CompanyHit` (Task 6)
- Produces: `locateCompany(c: CompanyHit, opts?: { locationId?: string }): Promise<{ lat: number; lng: number; town: string | null; precision: 'address' | 'city' } | null>`. It tries, in order:
  1. the `company_locations` row with `opts.locationId`, or the headquarters row with lat/lng → `address`
  2. the company's own `lat/lng` → `address`
  3. `address` geocoded (Geocoding API, `region=br`) → `address`, and it writes `companies.latitude/longitude`
  4. `city, state, Brasil` geocoded → `city`, with no write-back
  5. otherwise `null`
- `town` is the company's `city`.

- [ ] **Step 1: Write the failing tests** with mocked fetch and admin client:
  - a company with lat/lng → no fetch, `precision 'address'`
  - address only → geocode fetched with `region=br`, and `companies.update({ latitude, longitude })` called
  - city only → `precision 'city'`, no `update`
  - neither → `null`, no fetch
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit: `feat(geo): locate hosts with write-back for exact addresses`.

---

### Task 11: Visit ordering and day scheduling (pure)

**Files:**
- Create: `src/lib/planner/order.ts`, `src/lib/planner/schedule.ts`
- Test: `order.test.ts`, `schedule.test.ts`

**Interfaces:**
- Consumes: `Leg` (Task 8), `tripDays` (Task 5)
- Produces: `orderStops(matrix: number[][]): number[]`. The matrix covers points `[start, ...stops, end]`. It returns stop indexes into `stops` (0-based) in visiting order, starting from nearest neighbour and improved by 2-opt with the start and end fixed.
- Produces:
  - `type Stop = { id: string; label: string; town: string | null; lat: number; lng: number; visitMin: number; companyId: string | null }`
  - `buildSchedule(input: { days: string[]; start: Place; end: Place; stops: Stop[]; legs: Leg[]; dayStartMin?: number; latestVisitEndMin?: number }): { items: ScheduledItem[]; unscheduled: Stop[] }`
  - `legs[i]` goes from point `i` to point `i+1` of `[start, ...stops, end]`
- Produces: `type ScheduledItem = { day: string; kind: 'visit'|'drive'|'meal'|'overnight'; startMin: number|null; endMin: number|null; title: string; stopId?: string; leg?: Leg; place?: Place }`

Schedule algorithm (not fully determined by the tests):

```
t = dayStart (420), d = 0, pos = start, lunch = false, firstDriveOfDay = true
for each stop s with leg L (to s):
  arrive = t + L.durationS/60; visitStart = roundUpTo15(arrive)
  if visitStart (+60 if lunch would be inserted) + s.visitMin > latestVisitEnd (1080):
     emit overnight at pos (title `Overnight · ${pos.town ?? pos.label}`, startMin null); d++; if d == days.length: this and remaining stops → unscheduled, stop
     t = dayStart; lunch = false; firstDriveOfDay = true; recompute arrive/visitStart from t
  if L.distanceM >= 2000: emit drive t..arrive, title firstDriveOfDay ? `Depart ${pos.town ?? pos.label}` : `Depart for ${s.town ?? s.label}`
  firstDriveOfDay = false
  if !lunch and 690 <= visitStart <= 900: emit meal 'Lunch' at visitStart..+60; visitStart += 60; lunch = true
  emit visit visitStart..+visitMin, title s.label; t = visit end; pos = s
final leg to end: if t + dur > 1260 (21:00) → overnight at pos, next day at dayStart (if no day left, emit it on the last day anyway); emit drive `Depart for ${end.label}`
```

Overnights are emitted only when a day is closed. A trip that finishes early leaves the later days empty.

- [ ] **Step 1: Write the failing tests:**

```ts
// order: 4 collinear points start(0) a(1) b(2) end(3) with matrix by |i-j|*600 → [0, 1]
// schedule with legs Santos→Guaxupé 330 min/440 km, Guaxupé→Varginha 165 min/190 km, Varginha→Santos 330 min
const r = buildSchedule({ days: ['2027-07-06','2027-07-07'], start: santos, end: santos, stops: [guaxupe, varginha], legs })
expect(r.items[0]).toMatchObject({ day: '2027-07-06', kind: 'drive', startMin: 420, endMin: 750, title: 'Depart Santos' })
expect(r.items[1]).toMatchObject({ kind: 'meal', startMin: 750, endMin: 810, title: 'Lunch' })
expect(r.items[2]).toMatchObject({ kind: 'visit', startMin: 810, endMin: 930, title: 'Cooxupé' })
expect(r.items.find(i => i.kind === 'overnight')).toMatchObject({ day: '2027-07-06', title: 'Overnight · Guaxupé' })
expect(r.items.find(i => i.day === '2027-07-07' && i.kind === 'drive')!.title).toBe('Depart Guaxupé')
// overflow (Review Focus 2): 1 day, 6 stops each 120 min with 60-min legs → unscheduled.length > 0 and every stop appears exactly once across items + unscheduled
// short hop: leg of 800 m → no drive item emitted
```

- [ ] **Step 2:** Run `npx vitest run src/lib/planner` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit: `feat(planner): visit ordering and day scheduling`.

---

### Task 12: Plan-trip action

**Files:**
- Create: `src/lib/planner/plan-trip.ts`, `src/app/trips/[key]/actions.ts` (start the file with `planTripAction`)
- Test: `src/lib/planner/plan-trip.test.ts`

**Interfaces:**
- Consumes: `locateCompany`, `computeDurationMatrix`, `orderStops`, `getLeg`, `buildSchedule`, `tripDays`, `requireStaff`
- Produces: `planTrip(args: { tripId: string; groupId: string; companyIds: string[]; replace: boolean }): Promise<{ status: 'planned' | 'needs_confirm'; unlocated: { companyId: string; name: string }[]; unscheduled: { companyId: string; name: string }[] }>`
  - It returns `needs_confirm` without writing when the group already has items and `replace` is false.
  - It writes `trip_plan_items` with visits `status 'proposed'`, drive fields and `town`, then sets `trips.plan_updated_at = now()`.
- Produces: `planTripAction(key: string, companyIds: string[], replace: boolean)`. It resolves the key, uses the first group, then calls `planTrip`.

- [ ] **Step 1: Write the failing tests** with all lib modules mocked:
  - two located companies and one where `locateCompany` returns `null` → `unlocated` has that one, and an insert happens with the other two visits (Review Focus 1)
  - existing items with `replace false` → `needs_confirm`, no delete, no insert
  - `replace true` → items of that group are deleted before the insert
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Fetch the legs for consecutive points in parallel with `Promise.all`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit: `feat(planner): plan a trip from selected suppliers`.

---

### Task 13: Itinerary view (ported look)

**Files:**
- Create:
  - `src/app/trips/[key]/page.tsx` (server)
  - `src/components/itinerary/{ItineraryPage,TripHeaderBar,TripKeyCard,RouteMap,DayCard,ItemRow,DriveRow,OvernightRow}.tsx`
  - `public/images/` (copy the logo assets used by `wolthers-travel-app/src/components/trips/WolthersLogo.tsx`)
  - `src/app/trips/[key]/day/[date]/route.ts`
  - `src/lib/trips/ics.ts`
- Test: `src/components/itinerary/ItineraryPage.test.tsx`, `src/lib/trips/ics.test.ts`

**Port sources** (copy Tailwind classes and hex values, replace data with `TripView`), all in `wolthers-travel-app/src/components/trips/`:
- `TripInterface.tsx`
- `TripHeader.tsx`
- `TripActivities.tsx`
- `RouteMap.tsx` (rewrite the map with `@vis.gl/react-google-maps`, drawing the drive polylines)
- `WolthersLogo.tsx`

Target is the screenshot of `trips.wolthers.com/trips/SCTA-2025`, top to bottom:
1. green top bar with the logo and "TRIP ITINERARY"
2. navy sub-bar: `dates | title`
3. trip key card: key, description, "Wolthers Staff: …", plus "Travelling: …" for travellers
4. full-width map
5. day cards: green header with "Day N", date, count and "Add Day to Calendar"; rows show time, title, sub-line and status
6. "End of Coffee Trip"

**Interfaces:**
- Consumes: `resolveTripKey`, `getViewer`, `loadTripView`, `format*`
- Behaviour:
  - an unknown key gives `notFound()`
  - an alias key gives `redirect('/trips/' + canonicalKey)`
  - a "Calendar view" link goes to `/trips/[key]/calendar`
- Drive rows: `Depart Santos (Imigrantes, Bandeirantes, Anhanguera)`, with `Drive 5h 30 · 440 km` under it. Estimates show `Drive ≈ 5h 30 · 440 km`.
- Overnight rows: `Overnight · <hotel or town>`.
- Visit status shows "Confirmed", "Pending" (for proposed) or "Declined".
- Staff also see notes. Public viewers never see notes, because they're null from the loader.
- Produces: `buildDayIcs(trip: TripView, day: string): string` (VCALENDAR with one VEVENT per visit, meal or drive, times as floating local time `YYYYMMDDTHHMMSS`)

- [ ] **Step 1: Write the failing tests.** Render `ItineraryPage` with a fixture trip that has a drive, a visit and an overnight, and check:
  - the text `Depart Santos (Imigrantes, Bandeirantes, Anhanguera)` and `Drive 5h 30 · 440 km` are present
  - `End of Coffee Trip` is present
  - with a public fixture (`notes: null`), no "note" text renders
  - an old-trip fixture with items without `place`/`polyline` renders with the map hidden and no throw

  `ics.test.ts`: one visit at 840–960 on `2027-07-06` → contains `DTSTART:20270706T140000` and `SUMMARY:Cooxupé`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual check:
  - `npm run dev` and open `/trips/SCTA-2025` signed out: it matches the screenshot's structure, with no notes visible
  - signed in as staff, notes appear
  - open `/trips/JOH-JUL27` after running a plan (Task 12 via `npx tsx`), and check the phone width in devtools at 390 px
- [ ] **Step 6:** Commit: `feat(itinerary): ported itinerary view with drives and overnights`.

---

### Task 14: Comments & Reviews

**Files:**
- Create: `src/components/itinerary/CommentsSection.tsx` (port the look from `wolthers-travel-app/src/components/trips/CommentsSection.tsx`), `src/lib/trips/comments.ts`
- Modify: `src/app/trips/[key]/actions.ts` (add `addCommentAction`), `src/app/trips/[key]/page.tsx` (render it under the days)
- Test: `src/lib/trips/comments.test.ts`

**Interfaces:**
- Produces:
  - `validateComment(input: { name: string; body: string; rating?: number; website?: string }): { ok: true } | { ok: false; error: string }`. Trims; `website` is a honeypot and must be empty.
  - `addComment(tripId: string, input, viewer: Viewer): Promise<void>`. A staff viewer posts as `viewer.name` with `author_profile_id`.
  - `listComments(tripId: string)`: newest first, `{ name, body, rating, createdAt }`, never ids.

- [ ] **Step 1: Write the failing tests:**
  - `validateComment` rejects an empty name, an 81-character name, a 2001-character body, `rating: 6`, and a non-empty `website`
  - it accepts `{ name: 'Roger', body: 'Great plan' }`
  - `addComment` as staff stores `author_name: viewer.name`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit: `feat(itinerary): comments and reviews`.

---

### Task 15: Overview email and route map image

**Files:**
- Create: `src/lib/email/overview.ts`, `src/lib/email/static-map.ts`, `src/lib/email/send.ts`, `src/app/trips/[key]/map.png/route.ts`, `src/components/calendar/EmailOverviewDialog.tsx`
- Modify: `src/app/trips/[key]/actions.ts` (add `sendOverviewAction`)
- Test: `src/lib/email/overview.test.ts`, `src/lib/email/static-map.test.ts`, `src/lib/email/send.test.ts`

**Interfaces:**
- Consumes: `TripView`, `format*`
- Produces: `makeDefaultIntro(firstNames: string[]): string`
- Produces: `renderOverviewEmail(trip: TripView, opts: { intro: string; onlineUrl: string; mapUrl: string }): { subject: string; html: string; text: string }`
  - The HTML is table-based with inline styles and no external CSS.
  - Subject: `${trip.title} · draft itinerary`.
  - Top to bottom:
    1. `WOLTHERS ASSOCIATES` header
    2. title
    3. `Trip key <key>` linking to `onlineUrl`
    4. summary line `Tue 6 – Fri 9 Jul · 4 days · 5 visits · ~1,050 km by road`
    5. intro
    6. per day: `Day N · Tue 6 Jul` and a timeline
    7. `<img src=mapUrl>` with `Full route · 1,050 km · about 14h driving`
  - When a trip has more than one group, each day lists the group name above that group's rows.
- Produces: `buildStaticMapUrl(trip: TripView, key: string): string`
  - `https://maps.googleapis.com/maps/api/staticmap?size=640x360&scale=2`, one `path=weight:4|color:0x2D5A47ff|enc:<polyline>` per drive, and `markers` for visits and the start
  - if the URL exceeds 15,000 characters, drop the polylines and use one straight `path` through the visit coordinates
- Produces: the `GET /trips/[key]/map.png` route. It fetches `buildStaticMapUrl` with `GOOGLE_MAPS_SERVER_KEY` server-side and returns `image/png` with `Cache-Control: public, max-age=86400`. The key is never in the email.
- Produces: `sendOverview(args: { trip: TripView; to: string[]; intro: string; sender: { name: string; email: string } }): Promise<void>`
  - Sends with Resend: `from: EMAIL_FROM`, `replyTo: sender.email`.
  - Then sets `last_sent_at = now()`, and sets `stage = 'sent'` if it was `draft`.

- [ ] **Step 1: Write the failing tests:**

```ts
expect(makeDefaultIntro(['Thomas', 'Roger'])).toBe("Hi Thomas, hi Roger. Here's a first proposal. Tell us what you'd like to change before we confirm with the suppliers.")
expect(makeDefaultIntro(['Thomas'])).toBe("Hi Thomas. Here's a first proposal. Tell us what you'd like to change before we confirm with the suppliers.")
expect(makeDefaultIntro([])).toBe("Hi all. Here's a first proposal. Tell us what you'd like to change before we confirm with the suppliers.")
const { html, text, subject } = renderOverviewEmail(fixtureTrip, { intro: 'Hi', onlineUrl: 'https://trips.wolthers.com/trips/JOH-JUL27', mapUrl: 'https://trips.wolthers.com/trips/JOH-JUL27/map.png' })
expect(subject).toBe('Joh Joh origin trip · draft itinerary')
expect(html).toContain('WOLTHERS ASSOCIATES')
expect(html).toContain('JOH-JUL27')
expect(html.indexOf('JOH-JUL27')).toBeLessThan(html.indexOf('Day 1 · Tue 6 Jul'))
expect(text).toContain('Depart Santos (Imigrantes, Bandeirantes, Anhanguera)')
expect(text).toContain('Drive 5h 30 · 440 km')
expect(text).toContain('Depart for Varginha (Fernão Dias)')
expect(html).not.toMatch(/\p{Extended_Pictographic}/u)
expect(html.lastIndexOf('map.png')).toBeGreaterThan(html.lastIndexOf('Day '))
expect(html).not.toContain('call João')        // staff notes never in the email
```

  Also test that a title containing `<script>` is escaped. `static-map.test.ts`: a trip whose polylines total 20,000 characters → URL length < 16,000 and contains no `enc:`. `send.test.ts`, with Resend and the admin client mocked: `replyTo` is the sender email, and a `draft` stage becomes `sent`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement the libs, the map route and the dialog:
  - the dialog has To (prefilled with traveller emails), an intro textarea prefilled with `makeDefaultIntro(traveller first names)`, an iframe `srcDoc` preview and a Send button
  - `sendOverviewAction` calls `requireStaff`, then loads the trip as **public** (so internal notes can't leak), then sends
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual check: send the Joh Joh draft to Daniel's own address. The email shows the map image and matches the agreed mockup (`.superpowers/brainstorm/36612-1793023717/content/email-overview-v2.html` plus the key at the top).
- [ ] **Step 6:** Commit: `feat(email): client overview email with route map`.

---

### Task 16: Calendar view (read-only grid)

**Files:**
- Create: `src/lib/planner/layout.ts`, `src/app/trips/[key]/calendar/page.tsx`, `src/components/calendar/{CalendarPage,WeekGrid,PlanBlock,OvernightRow,CalendarHeader}.tsx`
- Test: `src/lib/planner/layout.test.ts`, `src/components/calendar/PlanBlock.test.tsx`

**Interfaces:**
- Consumes: `TripView`, `loadTripView`, `getViewer`
- Produces: `blockBox(startMin: number, endMin: number, opts?: { fromHour?: number; toHour?: number; pxPerHour?: number }): { top: number; height: number }`. Defaults are 6, 21 and 48. Values are clamped to the window, with a minimum height of 18.
- Produces: `laneBox(groupIndex: number, groupCount: number): { leftPct: number; widthPct: number }`
- Header contents: title, key pill, stage chip, "Changed since sent" chip when `changedSinceSent`, total km and driving hours, and an "Itinerary view" link. Staff also see an "Email overview" button.
- Block classes (exact):

| Block | Classes |
|---|---|
| visit confirmed | `bg-[#e3eee8]` |
| visit proposed | `bg-white border border-dashed border-[#2D5A47]` |
| visit declined | `bg-[#f4e4e2] line-through` |
| drive | `bg-[#f1f1f1] text-[#555]` |
| meal | `bg-[#fdf3e1] text-[#6b5320]` |

  No `border-l-*` classes are used anywhere.
- A drive block shows `Drive 5h 30 · 440 km` and the road names in brackets on the next line.
- The overnight row under each day shows `Overnight: <name>`, or "Choose hotel" for staff.

- [ ] **Step 1: Write the failing tests:**

```ts
expect(blockBox(420, 750)).toEqual({ top: 48, height: 264 })
expect(blockBox(300, 400)).toEqual({ top: 0, height: 80 })   // clamped at 06:00
expect(laneBox(1, 2)).toEqual({ leftPct: 50, widthPct: 50 })
```

  `PlanBlock.test.tsx`:
  - a proposed visit's element has the `border-dashed` class
  - no rendered block's class list matches `/border-l-/`
  - a drive renders `(Imigrantes, Bandeirantes, Anhanguera)`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Public viewers get the same grid with no editing controls and no side panel.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual check: `/trips/JOH-JUL27/calendar` matches the agreed mockup (`calendar-week-v3.html`).
- [ ] **Step 6:** Commit: `feat(calendar): week grid view`.

---

### Task 17: Calendar editing (drag, status, stage, supplier panel)

**Files:**
- Create: `src/lib/planner/drives.ts`, `src/components/calendar/{DndCalendar,SupplierPanel,VisitPopover,StageControl}.tsx`
- Modify: `src/app/trips/[key]/actions.ts`
- Test: `src/lib/planner/drives.test.ts`, `src/app/trips/[key]/actions.test.ts`

**Interfaces:**
- Consumes: `getLeg`, `locateCompany`, `suggestSuppliers`, `planTrip`
- Produces: `layoutDrives(dayItems: PlanItem[], morningFrom: Place | null, legs: Map<string, Leg>, firstDriveTitle: (from: Place) => string): Omit<PlanItem,'id'>[]`. Pure:
  - takes the day's non-drive items sorted by `startMin`
  - between consecutive placed items, adds a drive starting at the previous item's `endMin`
  - adds a morning drive ending at the first item's `startMin` when `morningFrom` is set
  - leaves out legs under 2 km
  - keys legs by `${fromKey}>${toKey}`, using the Task 8 cache keys
- Produces (server actions; all call `requireStaff`, all set `plan_updated_at`):
  - `moveItemAction(itemId, day, startMin)`: snaps to 15 min, keeps the duration, rejects days outside the trip, then replans drives on the old and new days
  - `addVisitAction(key, companyId, day, startMin)`: locates the company, inserts a proposed visit with 120 min, then replans the day
  - `setVisitStatusAction(itemId, status, note)`
  - `setStageAction(key, stage)`
  - `renameTripKeyAction(key, newKey)`: uppercases the key and validates it against `/^[A-Z0-9][A-Z0-9_-]{1,19}$/`. It rejects a key already used by another trip or alias with `KEY_TAKEN`, inserts the old key into `trip_key_aliases`, then updates `trips.access_code`.
  - `setVisitLocationAction(itemId, locationId)`: re-locates the visit at that `company_locations` row (`locateCompany(c, { locationId })`), then replans the day. Dropping a pin on the map is deferred.
  - `planTripAction` (from Task 12): the supplier panel's "Plan route" button, which asks to confirm when `needs_confirm` comes back
- UI:
  - `@dnd-kit/core` drag on visit and meal blocks, and drop onto day columns at a 15-minute grid
  - drag from `SupplierPanel` into a day
  - `SupplierPanel`: suggestions with checkboxes, plus "Add a supplier to introduce" (host search)
  - `unlocated` results show as "Needs location"
  - `VisitPopover`: the status switch (Proposed / Confirmed / Declined) and a note field

- [ ] **Step 1: Write the failing tests.** For `layoutDrives`, with visits A 08:00–10:00 and B 13:30–16:30 and an A→B leg of 165 min:
  - one drive from 600 to 765, titled `Depart for <B.town>`
  - `morningFrom` set with a 30-min leg to A → a first drive 450–480 titled `Depart <from.town>`
  - a 500 m leg → no drive

  For `actions.test.ts` (mocked):
  - `moveItemAction` to a day outside the trip throws `DAY_OUT_OF_RANGE`
  - `moveItemAction(…, 607)` stores `starts_at '10:00'`, because it snaps down to 600
  - a public viewer gets `STAFF_ONLY`
  - `renameTripKeyAction('JOH-JUL27', 'joh-2027')` writes alias `JOH-JUL27` and sets `access_code 'JOH-2027'`
  - renaming to a key that already exists throws `KEY_TAKEN`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual check:
  - drag the Varginha visit to the next morning: drives recompute on both days
  - mark a visit Confirmed: its block turns solid green and the itinerary shows "Confirmed"
  - after sending the email, edit something: the "Changed since sent" chip appears
- [ ] **Step 6:** Commit: `feat(calendar): drag to plan, visit status, stage`.

---

### Task 18: Hotel and lunch suggestions

**Files:**
- Create: `src/lib/places/search.ts`, `src/lib/places/rank.ts`, `src/components/calendar/PlacesPanel.tsx`
- Modify: `src/app/trips/[key]/actions.ts` (add `setOvernightAction`, `setMealPlaceAction`, `suggestPlacesAction`)
- Test: `src/lib/places/rank.test.ts`, `src/lib/places/search.test.ts`

**Interfaces:**
- Produces: `searchPlaces(kind: 'hotel' | 'lunch', near: LatLng): Promise<PlaceHit[]>`. It POSTs to `https://places.googleapis.com/v1/places:searchNearby` with:
  - `includedTypes`: `['lodging']` for hotels, `['restaurant']` for lunch
  - radius: 15,000 m for hotels, 8,000 m for lunch
  - `maxResultCount 10`, `languageCode 'pt-BR'`
  - field mask `places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount`
- Produces: `PlaceHit = { placeId; name; address; lat; lng; rating: number|null; ratingCount: number }`
- Produces: `rankPlaces(hits: PlaceHit[], usedCounts: Record<string, number>, near: LatLng): (PlaceHit & { usedCount: number; distanceKm: number })[]`. Sort by `usedCount` desc, then `rating` desc (null last), then distance asc.
  - `usedCounts` comes from `trip_plan_items` where `kind = 'overnight'` (hotels) or `kind = 'meal'` (lunch), grouped by `place_id` across all trips.
- Produces:
  - `setOvernightAction(key, groupId, day, hit)`: upserts the day's overnight item with title `Overnight · ${hit.name}` and the place fields
  - `setMealPlaceAction(itemId, hit)`: sets the meal's title to `Lunch · ${hit.name}`
  - `suggestPlacesAction(key, kind, day)`: hotels near the day's last placed item; lunch near the item before the meal
- UI:
  - clicking an overnight row or a meal opens `PlacesPanel` with the ranked list ("Used N times by Wolthers" when N > 0, otherwise "4.6 rating · 1 km")
  - hotels are draggable onto overnight rows, and clicking one also sets it

- [ ] **Step 1: Write the failing tests:**
  - `rankPlaces`: hit A (rating 4.8, used 0), B (rating 4.1, used 6), C (rating null, used 0, nearer) → order B, A, C
  - `searchPlaces('hotel', p)` posts `includedTypes: ['lodging']` and `radius: 15000`
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Manual check: on the Joh Joh trip, set "Overnight · <hotel>, Guaxupé" for night 1 by dragging. It shows in the calendar, the itinerary and the email.
- [ ] **Step 6:** Commit: `feat(places): hotel and lunch suggestions`.

---

### Task 19: Finish and verify

- [ ] **Step 1:** Run `npx vitest run` → all pass. Run `npm run build` → success. Run `npx tsc --noEmit` → no errors.
- [ ] **Step 2:** End-to-end on a dev server, as staff:
  1. create the Joh Joh trip from Santos
  2. pick 3 suggested suppliers and plan the route
  3. drag one visit to another day
  4. set hotels for each night
  5. mark one visit Confirmed
  6. send the overview to Daniel
  7. sign out, open the itinerary link: no notes, no bags, no supplier panel, and the calendar is read-only
  8. post a comment
- [ ] **Step 3:** Run `superpowers:requesting-code-review` on the branch.
- [ ] **Step 4:** Report to Daniel what works, what was deferred (split-day editing, WhatsApp shortcut, dropping a pin for a visit location, drivers and cars, costs, expenses, meeting notes, flights, client accounts, "what changed" highlighting in the re-sent email), and the cutover question for trips.wolthers.com.
