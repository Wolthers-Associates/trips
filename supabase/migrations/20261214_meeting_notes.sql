-- Meeting notes on a trip, not on a visit (spec: docs/superpowers/specs/2026-12-14-meeting-notes-on-trips-design.md, "Data").
-- Daniel pastes this BEFORE the code ships: the new code reads the new columns. Safe to run twice.
-- Safe with the code that runs now: it writes only visit notes, which keep their company and default to kind 'visit'
-- and audience 'trip' (everyone on the trip, as today).

begin;

alter table public.company_visit_notes add column if not exists kind text not null default 'visit';
alter table public.company_visit_notes add column if not exists audience text not null default 'trip';
alter table public.company_visit_notes alter column company_id drop not null;

alter table public.company_visit_notes drop constraint if exists company_visit_notes_kind;
alter table public.company_visit_notes add constraint company_visit_notes_kind check (kind in ('visit', 'meeting'));

alter table public.company_visit_notes drop constraint if exists company_visit_notes_audience;
alter table public.company_visit_notes add constraint company_visit_notes_audience check (audience in ('trip', 'staff'));

-- Only a meeting note may have no company.
alter table public.company_visit_notes drop constraint if exists company_visit_notes_visit_company;
alter table public.company_visit_notes add constraint company_visit_notes_visit_company check (kind = 'meeting' or company_id is not null);

create index if not exists company_visit_notes_trip_meetings_idx
  on public.company_visit_notes (trip_id, visit_day)
  where kind = 'meeting';

commit;

notify pgrst, 'reload schema';

-- Check afterwards: two new columns, and every existing note a visit note open to the trip.
-- select kind, audience, count(*) from public.company_visit_notes group by 1, 2;
