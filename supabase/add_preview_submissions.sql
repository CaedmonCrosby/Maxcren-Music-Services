-- Free preview lead-magnet submissions
create table if not exists public.preview_submissions (
  id uuid primary key default gen_random_uuid(),
  access_token uuid not null default gen_random_uuid(),
  email text not null,
  name text,
  client_notes text,
  track_path text,
  preview_path text,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'delivered', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists preview_submissions_access_token_uidx
  on public.preview_submissions (access_token);

create index if not exists preview_submissions_email_idx
  on public.preview_submissions (lower(email));

create index if not exists preview_submissions_status_created_idx
  on public.preview_submissions (status, created_at desc);

alter table public.preview_submissions enable row level security;

-- Public token lookup for the free-preview page
drop policy if exists "Anyone can read preview by token via rpc" on public.preview_submissions;

-- Admins manage all rows
drop policy if exists "Admins manage preview submissions" on public.preview_submissions;
create policy "Admins manage preview submissions"
on public.preview_submissions
for all
to authenticated
using (public.is_admin())
with check (public.is_admin());

-- Service role / edge functions use service key (bypass RLS).
-- Anon insert is only through the submit-preview-request edge function.

drop function if exists public.get_preview_by_token(uuid);

create function public.get_preview_by_token(p_token uuid)
returns table (
  id uuid,
  email text,
  name text,
  preview_path text,
  status text,
  created_at timestamptz,
  preview_start_seconds numeric,
  source_is_full_track boolean,
  track_duration_seconds numeric,
  service_request_id bigint
)
language sql
security definer
set search_path = public
as $$
  select
    s.id,
    s.email,
    s.name,
    s.preview_path,
    s.status,
    s.created_at,
    coalesce(s.preview_start_seconds, 0)::numeric,
    coalesce(s.source_is_full_track, false),
    s.track_duration_seconds,
    s.service_request_id
  from public.preview_submissions s
  where s.access_token = p_token
  limit 1;
$$;

grant execute on function public.get_preview_by_token(uuid) to anon, authenticated;

-- Keep updated_at fresh
create or replace function public.set_preview_submissions_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists preview_submissions_set_updated_at on public.preview_submissions;
create trigger preview_submissions_set_updated_at
before update on public.preview_submissions
for each row execute function public.set_preview_submissions_updated_at();
