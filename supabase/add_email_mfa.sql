alter table public.profiles
  add column if not exists email_mfa_enabled boolean not null default false;

create table if not exists public.email_mfa_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  purpose text not null check (purpose in ('login', 'enable', 'disable')),
  expires_at timestamptz not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists email_mfa_challenges_user_idx
  on public.email_mfa_challenges (user_id, created_at desc);

create table if not exists public.email_mfa_approvals (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

alter table public.email_mfa_challenges enable row level security;
alter table public.email_mfa_approvals enable row level security;

revoke all on table public.email_mfa_challenges from anon, authenticated, public;
revoke all on table public.email_mfa_approvals from anon, authenticated, public;

create or replace function public.email_mfa_session_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select p.email_mfa_enabled
    from public.profiles p
    where p.id = (select auth.uid())
  ), false) = false
  or exists (
    select 1
    from public.email_mfa_approvals a
    where a.user_id = (select auth.uid())
      and a.session_id = coalesce(auth.jwt() ->> 'session_id', '')
      and a.expires_at > now()
  );
$$;

grant execute on function public.email_mfa_session_ok() to authenticated;

alter table public.profiles
  add column if not exists email_mfa_last_sent_at timestamptz;

create table if not exists public.email_mfa_sends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null default 'login',
  created_at timestamptz not null default now()
);

create index if not exists email_mfa_sends_user_created_idx
  on public.email_mfa_sends (user_id, created_at desc);

alter table public.email_mfa_sends enable row level security;
revoke all on table public.email_mfa_sends from anon, authenticated, public;
