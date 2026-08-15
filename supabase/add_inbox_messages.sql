-- Admin inbox for Resend inbound + outbound replies.

create table if not exists public.inbox_messages (
  id bigint generated always as identity primary key,
  direction text not null check (direction in ('in', 'out')),
  thread_key text not null,
  resend_email_id text,
  message_id text,
  in_reply_to text,
  from_address text not null,
  to_address text not null,
  subject text,
  body_text text,
  body_html text,
  attachments jsonb not null default '[]'::jsonb,
  notification_event_id bigint references public.notification_events(id) on delete set null,
  sent_by uuid references auth.users(id) on delete set null,
  read_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists inbox_messages_thread_key_idx
  on public.inbox_messages (thread_key, created_at desc);

create index if not exists inbox_messages_created_idx
  on public.inbox_messages (created_at desc);

create unique index if not exists inbox_messages_inbound_resend_id_uidx
  on public.inbox_messages (resend_email_id)
  where direction = 'in' and resend_email_id is not null and resend_email_id <> '';

alter table public.inbox_messages enable row level security;

drop policy if exists "Admins can read inbox" on public.inbox_messages;
create policy "Admins can read inbox"
  on public.inbox_messages
  for select
  to authenticated
  using (
    exists (
      select 1 from public.app_roles
      where user_id = auth.uid() and role = 'admin'
    )
  );

drop policy if exists "Admins can insert inbox" on public.inbox_messages;
create policy "Admins can insert inbox"
  on public.inbox_messages
  for insert
  to authenticated
  with check (
    exists (
      select 1 from public.app_roles
      where user_id = auth.uid() and role = 'admin'
    )
  );

drop policy if exists "Admins can update inbox" on public.inbox_messages;
create policy "Admins can update inbox"
  on public.inbox_messages
  for update
  to authenticated
  using (
    exists (
      select 1 from public.app_roles
      where user_id = auth.uid() and role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.app_roles
      where user_id = auth.uid() and role = 'admin'
    )
  );

-- Backfill inbound rows already stored as notifications.
insert into public.inbox_messages (
  direction,
  thread_key,
  resend_email_id,
  message_id,
  from_address,
  to_address,
  subject,
  body_text,
  attachments,
  notification_event_id,
  created_at
)
select
  'in',
  coalesce(
    nullif(lower(trim(both '<>' from coalesce(ne.payload->>'message_id', ''))), ''),
    case
      when nullif(trim(ne.payload->>'email_id'), '') is not null
        then 'resend:' || trim(ne.payload->>'email_id')
      else 'notif:' || ne.id::text
    end
  ),
  nullif(trim(ne.payload->>'email_id'), ''),
  nullif(trim(ne.payload->>'message_id'), ''),
  coalesce(nullif(trim(ne.payload->>'from'), ''), nullif(trim(ne.payload->>'email'), ''), 'unknown'),
  coalesce(nullif(trim(ne.payload->>'to'), ''), 'support@maxcren.com'),
  nullif(trim(coalesce(ne.payload->>'subject', ne.payload->>'title')), ''),
  coalesce(nullif(trim(ne.payload->>'body_text'), ''), nullif(trim(ne.payload->>'preview'), '')),
  case
    when jsonb_typeof(ne.payload->'attachments') = 'array' then ne.payload->'attachments'
    else '[]'::jsonb
  end,
  ne.id,
  ne.sent_at
from public.notification_events ne
where
  coalesce(ne.payload->>'kind', ne.payload->>'type', '') = 'inbound_email'
  or coalesce(ne.payload->>'source', '') = 'resend-webhook'
  and not exists (
    select 1 from public.inbox_messages im
    where im.direction = 'in'
      and im.resend_email_id is not null
      and im.resend_email_id = nullif(trim(ne.payload->>'email_id'), '')
  );

grant select, insert, update on table public.inbox_messages to authenticated;
grant usage, select on sequence public.inbox_messages_id_seq to authenticated;

create or replace function public.sync_inbound_to_inbox()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p jsonb;
  email_id text;
  thread text;
begin
  p := coalesce(new.payload, '{}'::jsonb);
  if coalesce(p->>'kind', p->>'type', '') <> 'inbound_email'
     and coalesce(p->>'source', '') <> 'resend-webhook' then
    return new;
  end if;

  email_id := nullif(trim(p->>'email_id'), '');
  thread := coalesce(
    nullif(lower(trim(both '<>' from coalesce(p->>'message_id', ''))), ''),
    case when email_id is not null then 'resend:' || email_id else 'notif:' || new.id::text end
  );

  begin
    insert into public.inbox_messages (
      direction, thread_key, resend_email_id, message_id,
      from_address, to_address, subject, body_text, attachments,
      notification_event_id, created_at
    ) values (
      'in',
      thread,
      email_id,
      nullif(trim(p->>'message_id'), ''),
      coalesce(nullif(trim(p->>'from'), ''), nullif(trim(p->>'email'), ''), 'unknown'),
      coalesce(nullif(trim(p->>'to'), ''), 'support@maxcren.com'),
      nullif(trim(coalesce(p->>'subject', p->>'title')), ''),
      coalesce(nullif(trim(p->>'body_text'), ''), nullif(trim(p->>'preview'), '')),
      case when jsonb_typeof(p->'attachments') = 'array' then p->'attachments' else '[]'::jsonb end,
      new.id,
      new.sent_at
    );
  exception when unique_violation then
    null;
  end;

  return new;
end;
$$;

drop trigger if exists trg_sync_inbound_to_inbox on public.notification_events;
create trigger trg_sync_inbound_to_inbox
  after insert on public.notification_events
  for each row
  execute function public.sync_inbound_to_inbox();
