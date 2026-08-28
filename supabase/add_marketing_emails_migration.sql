-- Migration: Add marketing_emails field to profiles table
-- Run this in Supabase SQL Editor to add marketing email preferences support

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public'
                 and table_name = 'profiles'
                 and column_name = 'marketing_emails') then
    alter table public.profiles add column marketing_emails boolean not null default false;
  end if;
end $$;
