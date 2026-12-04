-- Calendar start, finish and stops (spec: docs/superpowers/specs/2026-12-04-calendar-start-finish-stops-design.md, 7.10).
-- Safe before the new code ships: no shipped code writes these kinds, and every reader shows them as plain rows.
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
  check (kind in ('visit','drive','meal','overnight','other','start','finish','stop'));
commit;
notify pgrst, 'reload schema';

-- Check afterwards (one row, listing the eight kinds):
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.trip_plan_items'::regclass and pg_get_constraintdef(oid) like '%kind%';
