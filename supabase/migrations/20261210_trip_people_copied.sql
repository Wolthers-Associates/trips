-- People on a trip who get its emails but don't travel ("copied"), beside staff and travellers.
-- The role check was written inline in 20261026_trip_planner.sql, so its name was chosen by
-- Postgres: drop whichever check on trip_people is about the role, then add the wider one.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.trip_people'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.trip_people drop constraint %I', c);
  end loop;
end $$;

alter table public.trip_people
  add constraint trip_people_role_check check (role in ('staff', 'traveller', 'copied'));
