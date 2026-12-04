-- Calendar and trip page redo (spec: docs/superpowers/specs/2026-12-04-calendar-and-trip-page-redo-design.md, section 8).
-- Safe to apply before the new code ships: today's code calls trip_supplier_suggestions with p_client_ids only,
-- which the new version still answers, and it ignores the extra fantasy_name column.

begin;

-- 1. Hosted by: the sys contact who receives us at a visit.
alter table public.trip_plan_items
  add column if not exists host_contact_id uuid references public.contacts(id) on delete set null;

create index if not exists trip_plan_items_host_contact_id_idx
  on public.trip_plan_items (host_contact_id) where host_contact_id is not null;

-- 2. Countries compared without case, accents or spaces; "Brasil" and "BR" count as "Brazil". Empty -> null.
create or replace function public.trip_country_key(p text) returns text
language sql stable set search_path = public, extensions as $$
  select case k when '' then null when 'brasil' then 'brazil' when 'br' then 'brazil' else k end
  from (select lower(unaccent(trim(p))) as k) s;
$$;

-- 3. Suggestions: fantasy names, no cancelled contracts, and (when p_country is given) only suppliers in the
--    trip's country or with no country in sys. The return type and arguments change, so drop and create.
drop function if exists public.trip_supplier_suggestions(uuid[], date);
drop function if exists public.trip_supplier_suggestions(uuid[], date, text);

create function public.trip_supplier_suggestions(
  p_client_ids uuid[],
  p_since date default (current_date - interval '3 years')::date,
  p_country text default null
) returns table (company_id uuid, name text, fantasy_name text, city text, state text,
                 bags numeric, contracts bigint, last_visit date)
language sql stable security definer set search_path = public as $$
  select c.id, c.name::text, c.fantasy_name::text, c.city::text, c.state::text,
         sum(k.volume_bags)::numeric, count(*),
         (select max(i.day) from public.trip_plan_items i
           where i.company_id = c.id and i.kind = 'visit' and i.status = 'confirmed' and i.day <= current_date)
  from public.contracts k
  join public.companies c on c.id = k.seller_id
  where (k.buyer_id = any(p_client_ids) or k.end_buyer_id = any(p_client_ids))
    and k.contract_date >= p_since
    and k.status <> 'cancelled'
    and (c.trading_roles ? 'seller' or c.trading_roles ? 'exporter')
    and (public.trip_country_key(p_country) is null
         or public.trip_country_key(c.country) is null
         or public.trip_country_key(c.country) = public.trip_country_key(p_country))
  group by c.id
  order by sum(k.volume_bags) desc nulls last
  limit 30;
$$;

-- 4. Search: ordered by the name people know (fantasy name, else legal name). Same signature, so replace.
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
  order by coalesce(nullif(trim(c.fantasy_name), ''), c.name)
  limit least(p_limit, 50);
$$;

-- 5. Hover card numbers for one supplier (staff only, through the server). "This year" is the calendar year in
--    São Paulo. Contracts counted as in the suggestions: the company as seller, cancelled ones left out.
create or replace function public.trip_supplier_stats(p_company_id uuid, p_client_ids uuid[])
returns table (bags_year_all numeric, contracts_year_all bigint,
               bags_year_clients numeric, contracts_year_clients bigint,
               bags_3y_clients numeric, last_visit date)
language sql stable security definer set search_path = public as $$
  with t as (
    select d as today, make_date(extract(year from d)::int, 1, 1) as jan1, (d - interval '3 years')::date as since
    from (select (now() at time zone 'America/Sao_Paulo')::date as d) x
  ),
  k as (
    select ct.volume_bags as bags,
           ct.contract_date >= t.jan1 as this_year,
           coalesce(ct.buyer_id = any(p_client_ids) or ct.end_buyer_id = any(p_client_ids), false) as for_clients
    from public.contracts ct, t
    where ct.seller_id = p_company_id
      and ct.status <> 'cancelled'
      and ct.contract_date >= t.since
  )
  select coalesce(sum(bags) filter (where this_year), 0)::numeric,
         count(*) filter (where this_year),
         coalesce(sum(bags) filter (where this_year and for_clients), 0)::numeric,
         count(*) filter (where this_year and for_clients),
         coalesce(sum(bags) filter (where for_clients), 0)::numeric,
         (select max(i.day) from public.trip_plan_items i, t
           where i.company_id = p_company_id and i.kind = 'visit' and i.status = 'confirmed' and i.day <= t.today)
  from k;
$$;

-- Server uses the service role only.
revoke execute on function public.trip_country_key(text) from public, anon, authenticated;
revoke execute on function public.trip_supplier_suggestions(uuid[], date, text) from public, anon, authenticated;
revoke execute on function public.trip_search_companies(text, text, int) from public, anon, authenticated;
revoke execute on function public.trip_supplier_stats(uuid, uuid[]) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
