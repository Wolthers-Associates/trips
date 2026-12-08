-- A visit's programme: suggested times inside it (09:00 Quality department, 12:00 Lunch, 13:30 Presentations).
-- A list of {at, label, person}: `at` is minutes after the visit starts, so the programme moves with the visit.
-- Everyone who can see the trip sees it, clients too.
-- Apply BEFORE the new code ships: the trip page reads this column.
alter table public.trip_plan_items
  add column if not exists programme jsonb;
alter table public.trip_plan_items drop constraint if exists trip_plan_items_programme_check;
alter table public.trip_plan_items
  add constraint trip_plan_items_programme_check check (programme is null or jsonb_typeof(programme) = 'array');
notify pgrst, 'reload schema';

-- Check afterwards: one row, jsonb.
-- select column_name, data_type from information_schema.columns
--  where table_name = 'trip_plan_items' and column_name = 'programme';
