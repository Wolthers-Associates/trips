-- Meeting recordings (spec: docs/superpowers/specs/2026-12-06-notes-full-screen-and-recording-design.md, "Data").
-- Daniel pastes this. No backfill. Safe to run twice.
-- RLS is on with no policies: the app reads and writes through the service role only.

begin;

create table if not exists public.company_visit_note_recordings (
  id uuid primary key, -- the part's id, chosen on the phone
  note_id uuid not null references public.company_visit_notes(id) on delete cascade,
  take_id uuid not null,
  part int not null,
  storage_path text not null, -- {note_id}/{id}.{m4a|webm|ogg}
  mime_type text not null,
  duration_ms int,
  recorded_at timestamptz not null, -- when the part started, from the phone
  size_bytes int,
  transcript text,
  transcript_status text not null default 'pending',
  transcribe_started_at timestamptz, -- when the typing-up last started; "pending" counts as failed 10 minutes after
  created_at timestamptz not null default now(),
  constraint company_visit_note_recordings_part check (part >= 1),
  constraint company_visit_note_recordings_status check (transcript_status in ('pending', 'done', 'failed', 'empty'))
);

-- For a table made before this column was added to the statement above.
alter table public.company_visit_note_recordings add column if not exists transcribe_started_at timestamptz;

create index if not exists company_visit_note_recordings_note_idx
  on public.company_visit_note_recordings (note_id, recorded_at);

alter table public.company_visit_note_recordings enable row level security;
revoke all on public.company_visit_note_recordings from anon, authenticated;

-- Private bucket; paths are {note_id}/{part_id}.{m4a|webm|ogg}.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('visit-note-audio', 'visit-note-audio', false, 26214400, array['audio/mp4', 'audio/webm', 'audio/ogg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

commit;

notify pgrst, 'reload schema';
