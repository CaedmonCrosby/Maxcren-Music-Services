-- Open tracking for outbound Maxcren mail (Resend tracking pixel + email.opened).

alter table public.inbox_messages
  add column if not exists opened_at timestamptz;

alter table public.inbox_messages
  add column if not exists open_count integer not null default 0;

alter table public.inbox_messages
  add column if not exists opened_by jsonb not null default '[]'::jsonb;

create index if not exists inbox_messages_resend_email_id_idx
  on public.inbox_messages (resend_email_id);

create table if not exists public.email_open_tracking (
  resend_email_id text primary key,
  to_address text,
  from_address text,
  subject text,
  first_opened_at timestamptz not null,
  last_opened_at timestamptz not null,
  open_count integer not null default 1,
  opened_by jsonb not null default '[]'::jsonb
);

create index if not exists email_open_tracking_last_opened_idx
  on public.email_open_tracking (last_opened_at desc);

alter table public.email_open_tracking enable row level security;

revoke all on table public.email_open_tracking from anon, public;
grant select on table public.email_open_tracking to authenticated;

drop policy if exists "Admins can read email opens" on public.email_open_tracking;
create policy "Admins can read email opens"
  on public.email_open_tracking
  for select
  to authenticated
  using (exists (
    select 1 from public.app_roles
    where user_id = (select auth.uid()) and role = 'admin'
  ));

grant delete on table public.inbox_messages to authenticated;

drop policy if exists "Admins can delete inbox" on public.inbox_messages;
create policy "Admins can delete inbox"
  on public.inbox_messages
  for delete
  to authenticated
  using (exists (
    select 1 from public.app_roles
    where user_id = (select auth.uid()) and role = 'admin'
  ));
