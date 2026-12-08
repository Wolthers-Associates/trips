-- Other suppliers, shown greyed under the suggested ones (Daniel, 2026-12-08): suppliers that haven't sold to the
-- trip's clients in the last 3 years but are active with us (sold to anyone in the last 12 months), or that we
-- have visited at least twice in the last 3 years (confirmed visits on trips in this app). Same country rule as
-- trip_supplier_suggestions. Commercial data: the server calls it with the service role only.
-- New function, nothing replaced. Until it exists the calendar shows no greyed rows, so the app can ship first.

begin;

create or replace function public.trip_other_suppliers(
  p_client_ids uuid[],
  p_country text default null
) returns table (company_id uuid, name text, fantasy_name text, city text, state text,
                 bags_year numeric, visits bigint, last_visit date)
language sql stable security definer set search_path = public as $$
  with t as (
    select d as today, (d - interval '12 months')::date as year_ago, (d - interval '3 years')::date as since
    from (select (now() at time zone 'America/Sao_Paulo')::date as d) x
  ),
  sold as (
    select k.seller_id as id, sum(k.volume_bags)::numeric as bags
    from public.contracts k, t
    where k.status <> 'cancelled' and k.contract_date >= t.year_ago
    group by k.seller_id
  ),
  seen as (
    select i.company_id as id, count(*) as visits, max(i.day) as last_visit
    from public.trip_plan_items i, t
    where i.kind = 'visit' and i.status = 'confirmed' and i.company_id is not null
      and i.day between t.since and t.today
    group by i.company_id
  )
  select c.id, c.name::text, c.fantasy_name::text, c.city::text, c.state::text,
         coalesce(s.bags, 0)::numeric, coalesce(v.visits, 0), v.last_visit
  from public.companies c
  left join sold s on s.id = c.id
  left join seen v on v.id = c.id
  where (s.id is not null or coalesce(v.visits, 0) >= 2)
    and c.is_active
    and (c.trading_roles ? 'seller' or c.trading_roles ? 'exporter')
    and c.name not ilike '%wolthers%'
    and c.id <> all(p_client_ids)
    and not exists (
      select 1 from public.contracts k, t
      where k.seller_id = c.id
        and (k.buyer_id = any(p_client_ids) or k.end_buyer_id = any(p_client_ids))
        and k.status <> 'cancelled'
        and k.contract_date >= t.since)
    and (public.trip_country_key(p_country) is null
         or public.trip_country_key(c.country) = public.trip_country_key(p_country)
         or (public.trip_country_key(c.country) is null
             and public.trip_country_key(p_country) = 'brazil'
             and public.trip_is_brazil_uf(c.state, c.city)))
  order by coalesce(s.bags, 0) desc, coalesce(v.visits, 0) desc
  limit 60;
$$;

revoke execute on function public.trip_other_suppliers(uuid[], text) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
