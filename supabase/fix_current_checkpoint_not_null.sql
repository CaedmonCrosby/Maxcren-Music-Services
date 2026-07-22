-- Ensure current_checkpoint is never null and has a default.
-- Safe to run multiple times in Supabase SQL Editor.

alter table public.service_requests
  add column if not exists current_checkpoint integer;

update public.service_requests
set current_checkpoint = 0
where current_checkpoint is null;

alter table public.service_requests
  alter column current_checkpoint set default 0;

alter table public.service_requests
  alter column current_checkpoint set not null;
