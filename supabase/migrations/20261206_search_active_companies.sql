-- Daniel pastes this. It only hides inactive companies from the trip searches (adds "and c.is_active").
begin;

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
    and c.is_active
    and c.name not ilike '%wolthers%'
  order by coalesce(nullif(trim(c.fantasy_name), ''), c.name)
  limit least(p_limit, 50);
$$;

revoke execute on function public.trip_search_companies(text, text, int) from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
