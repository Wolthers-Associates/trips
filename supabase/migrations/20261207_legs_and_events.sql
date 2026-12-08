-- Event and overseas trips, phase (a) (spec: docs/superpowers/specs/2026-12-07-events-and-overseas-trips-design.md, section 6).
-- Safe before the new code ships: no shipped code writes these kinds or columns.
begin;
do $$
declare c record;
begin
  for c in select conname from pg_constraint
           where conrelid = 'public.trip_plan_items'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table public.trip_plan_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.trip_plan_items
  add constraint trip_plan_items_kind_check
  check (kind in ('visit','drive','meal','overnight','other','start','finish','stop','flight','train','event'));

alter table public.trip_plan_items
  add column if not exists to_place jsonb,
  add column if not exists end_day date,
  add column if not exists booking_ref text,
  add column if not exists arrive_by text;

alter table public.trip_plan_items drop constraint if exists trip_plan_items_arrive_by_check;
alter table public.trip_plan_items
  add constraint trip_plan_items_arrive_by_check check (arrive_by is null or arrive_by = 'walk');
alter table public.trip_plan_items drop constraint if exists trip_plan_items_end_day_check;
alter table public.trip_plan_items
  add constraint trip_plan_items_end_day_check check (end_day is null or end_day >= day);
commit;
notify pgrst, 'reload schema';

-- Check afterwards: one kind check listing eleven kinds, and the four new columns.
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.trip_plan_items'::regclass and conname like 'trip_plan_items_%_check';
-- select column_name, data_type from information_schema.columns
--  where table_name = 'trip_plan_items' and column_name in ('to_place','end_day','booking_ref','arrive_by');
