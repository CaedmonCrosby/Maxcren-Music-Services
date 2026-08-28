-- Migration: add dashboard_notes table for cloud-synced portal notes

create table if not exists public.dashboard_notes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create index if not exists dashboard_notes_user_id_created_at_idx
  on public.dashboard_notes (user_id, created_at desc);

alter table public.dashboard_notes enable row level security;

drop policy if exists "Users can read own dashboard notes" on public.dashboard_notes;
create policy "Users can read own dashboard notes"
  on public.dashboard_notes
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can insert own dashboard notes" on public.dashboard_notes;
create policy "Users can insert own dashboard notes"
  on public.dashboard_notes
  for insert
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can delete own dashboard notes" on public.dashboard_notes;
create policy "Users can delete own dashboard notes"
  on public.dashboard_notes
  for delete
  using (auth.uid() = user_id or public.is_admin());
