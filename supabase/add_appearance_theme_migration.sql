-- Migration: Add appearance_theme field to profiles for cross-device theme sync
-- Run this in Supabase SQL Editor before expecting account theme preferences
-- to follow a user across different logged-in devices.

do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'appearance_theme'
  ) then
    alter table public.profiles add column appearance_theme jsonb;
  end if;
end $$;
