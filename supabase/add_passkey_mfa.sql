-- Passkey (WebAuthn) as a second factor after password sign-in.

create table if not exists public.passkey_mfa_credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  credential_id text not null,
  public_key text not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  friendly_name text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (credential_id)
);

create index if not exists passkey_mfa_credentials_user_idx
  on public.passkey_mfa_credentials (user_id);

create table if not exists public.passkey_mfa_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('register', 'auth')),
  challenge text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists passkey_mfa_challenges_user_idx
  on public.passkey_mfa_challenges (user_id, created_at desc);

create table if not exists public.passkey_mfa_approvals (
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

alter table public.passkey_mfa_credentials enable row level security;
alter table public.passkey_mfa_challenges enable row level security;
alter table public.passkey_mfa_approvals enable row level security;

revoke all on table public.passkey_mfa_credentials from anon, authenticated, public;
revoke all on table public.passkey_mfa_challenges from anon, authenticated, public;
revoke all on table public.passkey_mfa_approvals from anon, authenticated, public;

drop policy if exists "No client access to passkey_mfa_credentials" on public.passkey_mfa_credentials;
create policy "No client access to passkey_mfa_credentials"
  on public.passkey_mfa_credentials
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to passkey_mfa_challenges" on public.passkey_mfa_challenges;
create policy "No client access to passkey_mfa_challenges"
  on public.passkey_mfa_challenges
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to passkey_mfa_approvals" on public.passkey_mfa_approvals;
create policy "No client access to passkey_mfa_approvals"
  on public.passkey_mfa_approvals
  for all
  to anon, authenticated
  using (false)
  with check (false);

create or replace function public.passkey_mfa_session_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.passkey_mfa_credentials c
    where c.user_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.passkey_mfa_approvals a
    where a.user_id = (select auth.uid())
      and a.session_id = coalesce(auth.jwt() ->> 'session_id', '')
      and a.expires_at > now()
  );
$$;

revoke all on function public.passkey_mfa_session_ok() from public, anon;
grant execute on function public.passkey_mfa_session_ok() to authenticated;
