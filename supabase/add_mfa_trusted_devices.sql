-- Remember a browser as 2FA-verified for 7 days so sign-in on that device
-- does not keep asking for a code. Tokens are hashed; clients never read rows.

create table if not exists public.mfa_trusted_devices (
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null,
  last_used_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, token_hash)
);

create index if not exists mfa_trusted_devices_expires_idx
  on public.mfa_trusted_devices (expires_at);

alter table public.mfa_trusted_devices enable row level security;

revoke all on table public.mfa_trusted_devices from anon, authenticated, public;

drop policy if exists "No client access to mfa_trusted_devices" on public.mfa_trusted_devices;
create policy "No client access to mfa_trusted_devices"
  on public.mfa_trusted_devices
  for all
  to anon, authenticated
  using (false)
  with check (false);

create or replace function public.mfa_device_ok(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
begin
  if auth.uid() is null then
    return false;
  end if;
  if p_token is null or length(p_token) < 24 then
    return false;
  end if;
  h := encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');
  update public.mfa_trusted_devices
     set last_used_at = now()
   where user_id = auth.uid()
     and token_hash = h
     and expires_at > now();
  return found;
end;
$$;

create or replace function public.trust_mfa_device(p_token text, p_days integer default 7)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  h text;
  days integer;
begin
  if auth.uid() is null then
    return false;
  end if;
  if p_token is null or length(p_token) < 24 then
    return false;
  end if;
  days := greatest(1, least(coalesce(p_days, 7), 30));
  h := encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');
  insert into public.mfa_trusted_devices (user_id, token_hash, expires_at)
  values (auth.uid(), h, now() + make_interval(days => days))
  on conflict (user_id, token_hash)
  do update set
    expires_at = excluded.expires_at,
    last_used_at = now();
  return true;
end;
$$;

create or replace function public.revoke_mfa_devices()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  delete from public.mfa_trusted_devices where user_id = auth.uid();
end;
$$;

revoke all on function public.mfa_device_ok(text) from public, anon;
revoke all on function public.trust_mfa_device(text, integer) from public, anon;
revoke all on function public.revoke_mfa_devices() from public, anon;
grant execute on function public.mfa_device_ok(text) to authenticated;
grant execute on function public.trust_mfa_device(text, integer) to authenticated;
grant execute on function public.revoke_mfa_devices() to authenticated;
