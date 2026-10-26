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
  company_id uuid not null references public.companies(id) on delete cascade,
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
  select c.id, c.name::text, c.city::text, c.state::text,
         sum(k.volume_bags)::numeric, count(*),
         (select max(i.day) from public.trip_plan_items i
           where i.company_id = c.id and i.kind = 'visit' and i.status = 'confirmed' and i.day <= current_date)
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
  select c.id, c.name::text, c.fantasy_name::text, c.city::text, c.state::text, c.country::text, c.address::text,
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
       a.start_time, a.end_time,
       a.title::text, a.description::text, a.company_id,
       case when a.company_id is null then null when a.is_confirmed then 'confirmed' else 'proposed' end,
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

-- Client guests and their companies from the old app's participants.
insert into public.trip_people (trip_id, role, user_profile_id, guest_name, guest_email, company_id)
select p.trip_id, 'traveller', null,
       coalesce(p.guest_name, u.full_name), coalesce(p.guest_email, u.email), coalesce(p.company_id, u.company_id)
from public.trip_participants p
left join public.users u on u.id = p.user_id
where p.role in ('guest', 'representative')
  and coalesce(p.guest_name, u.full_name) is not null
  and not exists (
    select 1 from public.trip_people x
    where x.trip_id = p.trip_id and x.role = 'traveller' and x.guest_name = coalesce(p.guest_name, u.full_name)
  );

insert into public.trip_clients (trip_id, company_id)
select distinct p.trip_id, coalesce(p.company_id, u.company_id)
from public.trip_participants p
left join public.users u on u.id = p.user_id
join public.companies c on c.id = coalesce(p.company_id, u.company_id)
where p.role in ('guest', 'representative') and c.trading_roles ? 'buyer'
on conflict do nothing;
