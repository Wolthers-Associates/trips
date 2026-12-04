-- Suggested suppliers: no foreign traders on a trip in Brazil.
-- 22 of the 40 sellers in recent contracts have no country in sys, and most of the ones with no state either are
-- traders abroad (Equatorial "London N1C 4PF", COFCO "Stamford, USA", Olam "018936, Singapore", Touton "Bordeaux,
-- France", ...). Until now a supplier with no country was always let through.
-- New rule: on a trip in Brazil, a supplier with no country is suggested only when its state is a Brazilian state
-- code, or its city ends with one ("Patrocínio - MG", "Centro - Guaxupe, MG"). On a trip elsewhere, a supplier with no
-- country is left out. Same signature and return type as 20261204_calendar_redo.sql, so replace in place.

begin;

create or replace function public.trip_is_brazil_uf(p_state text, p_city text) returns boolean
language sql immutable set search_path = public as $$
  select upper(trim(coalesce(p_state, ''))) in
           ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')
      or upper(coalesce(p_city, '')) ~
           '[-,/]\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\s*$';
$$;

create or replace function public.trip_supplier_suggestions(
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
         or public.trip_country_key(c.country) = public.trip_country_key(p_country)
         or (public.trip_country_key(c.country) is null
             and public.trip_country_key(p_country) = 'brazil'
             and public.trip_is_brazil_uf(c.state, c.city)))
  group by c.id
  order by sum(k.volume_bags) desc nulls last
  limit 30;
$$;

revoke execute on function public.trip_is_brazil_uf(text, text) from public, anon, authenticated;
revoke execute on function public.trip_supplier_suggestions(uuid[], date, text) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
