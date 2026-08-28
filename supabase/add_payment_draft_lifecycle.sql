alter table public.service_requests
  add column if not exists payment_plan_code text;

alter table public.service_requests
  add column if not exists payment_bundle_requested boolean not null default false;

alter table public.service_requests
  add column if not exists bundle_source_request_id bigint references public.service_requests(id) on delete set null;

alter table public.service_requests
  add column if not exists payment_amount_cents integer;

alter table public.service_requests
  add column if not exists payment_currency text not null default 'usd';

alter table public.service_requests
  add column if not exists payment_intent_id text;

alter table public.service_requests
  add column if not exists payment_attempt_count integer not null default 0;

alter table public.service_requests
  add column if not exists payment_last_error text;

alter table public.service_requests
  add column if not exists payment_expires_at timestamptz;

alter table public.service_requests
  add column if not exists payment_finalized_at timestamptz;

create index if not exists service_requests_pending_payment_expires_at_idx
  on public.service_requests (payment_expires_at)
  where status = 'pending_payment';

create index if not exists service_requests_bundle_source_request_id_idx
  on public.service_requests (bundle_source_request_id)
  where bundle_source_request_id is not null;

create table if not exists public.payment_draft_cleanup_events (
  id bigint generated always as identity primary key,
  service_request_id bigint not null,
  user_id uuid references auth.users(id) on delete set null,
  category text,
  title text,
  reason text not null,
  attachment_paths jsonb,
  snapshot jsonb not null default '{}'::jsonb,
  cleaned_at timestamptz not null default now()
);

create index if not exists payment_draft_cleanup_events_user_id_cleaned_at_idx
  on public.payment_draft_cleanup_events (user_id, cleaned_at desc);

alter table public.payment_draft_cleanup_events enable row level security;

drop policy if exists "Admins can read payment draft cleanup events" on public.payment_draft_cleanup_events;
create policy "Admins can read payment draft cleanup events"
  on public.payment_draft_cleanup_events
  for select
  using (public.is_admin());

update public.service_requests
set payment_expires_at = coalesce(payment_expires_at, created_at + interval '24 hours')
where status = 'pending_payment';
