-- Run this in your Supabase SQL Editor to enable checkpoint tracking.
-- Safe to run multiple times (checks if column exists first).

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name   = 'service_requests'
      and column_name  = 'current_checkpoint'
  ) then
    alter table public.service_requests
      add column current_checkpoint integer not null default 0;
  end if;
end $$;
