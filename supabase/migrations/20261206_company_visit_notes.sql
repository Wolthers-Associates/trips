-- Meeting notes, phase 1 (spec: docs/superpowers/specs/2026-12-04-meeting-notes-design.md, "Data").
-- Daniel pastes this. No backfill: old trips get no notes. Safe to run twice.
-- RLS is on with no policies: the app reads and writes through the service role only.

begin;

create table if not exists public.company_visit_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete restrict,
  trip_id uuid references public.trips(id) on delete set null,
  plan_item_id uuid references public.trip_plan_items(id) on delete set null,
  visit_day date not null,
  visit_title text not null,
  content jsonb not null,
  body_text text not null default '',
  template text,
  crop_estimate_id uuid references public.bi_crop_estimates(id) on delete set null,
  share_with_host boolean not null default false,
  author_profile_id uuid references public.user_profiles(id),
  author_email text,
  author_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_visit_notes_one_author check ((author_profile_id is null) <> (author_email is null)),
  constraint company_visit_notes_body_length check (char_length(btrim(body_text)) <= 20000)
);

create index if not exists company_visit_notes_company_day_idx
  on public.company_visit_notes (company_id, visit_day desc);
create index if not exists company_visit_notes_plan_item_idx
  on public.company_visit_notes (plan_item_id);

create table if not exists public.company_visit_note_photos (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.company_visit_notes(id) on delete cascade,
  storage_path text not null,
  width int,
  height int,
  sort int,
  transcript text,
  transcript_status text not null default 'pending',
  chart_data jsonb, -- reserved for phase 2
  created_at timestamptz not null default now(),
  constraint company_visit_note_photos_status check (transcript_status in ('pending', 'done', 'failed', 'empty'))
);

create index if not exists company_visit_note_photos_note_idx
  on public.company_visit_note_photos (note_id, sort);

alter table public.company_visit_notes enable row level security;
alter table public.company_visit_note_photos enable row level security;
revoke all on public.company_visit_notes from anon, authenticated;
revoke all on public.company_visit_note_photos from anon, authenticated;

-- Private bucket; paths are {note_id}/{photo_id}.jpg.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visit-note-photos', 'visit-note-photos', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

commit;

notify pgrst, 'reload schema';
