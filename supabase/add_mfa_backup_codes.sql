-- Migration: MFA backup codes table
-- Run this in the Supabase SQL editor to enable backup code support.

create table if not exists public.mfa_backup_codes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  code_hash   text not null,           -- stored WITHOUT dash, compared against input stripped of dashes
  used        boolean not null default false,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- Prevent duplicate codes per user
create unique index if not exists mfa_backup_codes_user_code_idx
  on public.mfa_backup_codes (user_id, code_hash);

-- Only the owning user can read/write their own codes
alter table public.mfa_backup_codes enable row level security;

grant select, insert, update, delete on table public.mfa_backup_codes to authenticated;

drop policy if exists "Users can manage their own backup codes" on public.mfa_backup_codes;
create policy "Users can manage their own backup codes"
  on public.mfa_backup_codes
  for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
