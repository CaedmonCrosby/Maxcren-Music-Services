-- First-party visit and form events. No IP, user agent, or personal data.
-- Safe to re-run. No automatic deletion.

create table if not exists public.site_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null
    check (event_type in ('page_view', 'form_start', 'form_submit')),
  path text not null
    check (char_length(path) between 1 and 200),
  referrer text
    check (referrer is null or char_length(referrer) <= 500),
  utm_source text
    check (utm_source is null or char_length(utm_source) <= 100),
  utm_medium text
    check (utm_medium is null or char_length(utm_medium) <= 100),
  utm_campaign text
    check (utm_campaign is null or char_length(utm_campaign) <= 100),
  session_id uuid not null,
  created_at timestamptz not null default now()
);

create index if not exists site_events_created_at_idx
  on public.site_events (created_at desc);

create index if not exists site_events_event_type_created_at_idx
  on public.site_events (event_type, created_at desc);

create index if not exists site_events_session_id_idx
  on public.site_events (session_id);

alter table public.site_events enable row level security;

revoke all on table public.site_events from public, anon, authenticated;
grant insert on table public.site_events to anon;
grant select on table public.site_events to authenticated;

drop policy if exists "Anon can insert site events" on public.site_events;
create policy "Anon can insert site events"
on public.site_events
for insert
to anon
with check (
  event_type in ('page_view', 'form_start', 'form_submit')
  and char_length(path) between 1 and 200
  and (referrer is null or char_length(referrer) <= 500)
  and (utm_source is null or char_length(utm_source) <= 100)
  and (utm_medium is null or char_length(utm_medium) <= 100)
  and (utm_campaign is null or char_length(utm_campaign) <= 100)
);

drop policy if exists "Admins can read site events" on public.site_events;
create policy "Admins can read site events"
on public.site_events
for select
to authenticated
using (public.is_admin());
