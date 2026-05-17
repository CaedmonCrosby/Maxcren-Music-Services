-- Run in Supabase SQL Editor
-- Creates auth-ready profile + customer/admin portal tables, analytics RPC,
-- notification event storage, and subscription-ready scaffolding with RLS.

create extension if not exists pg_net;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  username text,
  full_name text,
  address text,
  preferred_contact text not null default 'email',
  notify_by_email boolean not null default true
);

create table if not exists public.app_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'customer')) default 'customer',
  created_at timestamptz not null default now()
);

create table if not exists public.service_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text,
  description text not null,
  status text not null default 'pending_approval' check (status in ('pending_payment', 'active', 'pending_approval', 'completed', 'cancelled')),
  notify_by_email boolean not null default true,
  attachment_paths jsonb,
  current_checkpoint integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Migration: add current_checkpoint to existing service_requests tables
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public'
                 and table_name = 'service_requests'
                 and column_name = 'current_checkpoint') then
    alter table public.service_requests add column current_checkpoint integer not null default 0;
  end if;
end $$;

create table if not exists public.notification_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  service_request_id bigint references public.service_requests(id) on delete cascade,
  channel text not null default 'email' check (channel in ('email', 'portal')),
  delivery_status text not null default 'queued' check (delivery_status in ('queued', 'sent', 'failed')),
  payload jsonb,
  sent_at timestamptz not null default now()
);

create table if not exists public.subscription_plans (
  code text primary key,
  name text not null,
  description text,
  monthly_amount_cents integer,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.subscription_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  plan_code text references public.subscription_plans(code),
  notes text,
  updated_at timestamptz not null default now()
);

create table if not exists public.newsletter_subscriptions (
  email text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  subscribed boolean not null default true,
  source text not null default 'account',
  updated_at timestamptz not null default now(),
  unique (user_id)
);

create table if not exists public.dashboard_notes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create index if not exists dashboard_notes_user_id_created_at_idx
  on public.dashboard_notes (user_id, created_at desc);

-- Migration for existing table
do $$
begin
  -- Check if the old primary key exists
  if exists (select 1 from information_schema.table_constraints 
             where table_name = 'newsletter_subscriptions' 
             and constraint_type = 'PRIMARY KEY' 
             and constraint_name like '%user_id%') then
    -- Drop old primary key
    alter table public.newsletter_subscriptions drop constraint newsletter_subscriptions_pkey;
    -- Add new primary key on email
    alter table public.newsletter_subscriptions add constraint newsletter_subscriptions_pkey primary key (email);
    -- Make user_id nullable
    alter table public.newsletter_subscriptions alter column user_id drop not null;
    -- Add unique constraint on user_id
    alter table public.newsletter_subscriptions add constraint newsletter_subscriptions_user_id_key unique (user_id);
  end if;
exception
  when others then
    -- Table might not exist or already migrated, continue
    null;
end $$;

create table if not exists public.customer_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null references public.subscription_plans(code),
  provider_subscription_id text,
  status text not null default 'pending' check (status in ('pending', 'active', 'past_due', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.update_timestamp()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.app_roles ar
    where ar.user_id = auth.uid()
      and ar.role = 'admin'
  );
$$;

create or replace function public.handle_new_service_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_supabase_url text;
  v_service_role_key text;
  v_project_host text;
begin
  -- Never block request creation if notification settings are unavailable.
  v_supabase_url := current_setting('app.settings.supabase_url', true);
  v_service_role_key := current_setting('app.settings.service_role_key', true);

  if v_supabase_url is null or v_service_role_key is null then
    return new;
  end if;

  v_project_host := regexp_replace(v_supabase_url, '^https?://', '');
  v_project_host := split_part(v_project_host, '/', 1);

  if v_project_host = '' then
    return new;
  end if;

  begin
    perform
      net.http_post(
        url := 'https://' || v_project_host || '/functions/v1/notify-new-submission',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || v_service_role_key
        ),
        body := jsonb_build_object('request_id', new.id)
      );
  exception
    when others then
      -- Ignore outbound notification failures to preserve request insert reliability.
      null;
  end;

  return new;
end;
$$;

create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, new.raw_user_meta_data->>'username');
  
  insert into public.app_roles (user_id)
  values (new.id);
  
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user_profile();

drop trigger if exists on_service_request_created on public.service_requests;
create trigger on_service_request_created
  after insert on public.service_requests
  for each row execute function public.handle_new_service_request();

drop trigger if exists service_requests_set_updated_at on public.service_requests;
create trigger service_requests_set_updated_at
  before update on public.service_requests
  for each row
  execute function public.update_timestamp();

drop trigger if exists subscription_preferences_set_updated_at on public.subscription_preferences;
create trigger subscription_preferences_set_updated_at
  before update on public.subscription_preferences
  for each row
  execute function public.update_timestamp();

drop trigger if exists customer_subscriptions_set_updated_at on public.customer_subscriptions;
create trigger customer_subscriptions_set_updated_at
  before update on public.customer_subscriptions
  for each row
  execute function public.update_timestamp();

alter table public.profiles enable row level security;
alter table public.app_roles enable row level security;
alter table public.service_requests enable row level security;
alter table public.notification_events enable row level security;
alter table public.subscription_preferences enable row level security;
alter table public.customer_subscriptions enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.newsletter_subscriptions enable row level security;
alter table public.dashboard_notes enable row level security;

drop policy if exists "Users can read own app role" on public.app_roles;
create policy "Users can read own app role"
  on public.app_roles
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own app role" on public.app_roles;
create policy "Users can insert own app role"
  on public.app_roles
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can read their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles
  for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles
  for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "Users can read own service requests" on public.service_requests;
create policy "Users can read own service requests"
  on public.service_requests
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can create own service requests" on public.service_requests;
create policy "Users can create own service requests"
  on public.service_requests
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own service requests" on public.service_requests;
create policy "Users can update own service requests"
  on public.service_requests
  for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can read own notifications" on public.notification_events;
create policy "Users can read own notifications"
  on public.notification_events
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Admins can insert notifications" on public.notification_events;
create policy "Admins can insert notifications"
  on public.notification_events
  for insert
  with check (public.is_admin());

drop policy if exists "Users can read own subscription preferences" on public.subscription_preferences;
create policy "Users can read own subscription preferences"
  on public.subscription_preferences
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can insert own subscription preferences" on public.subscription_preferences;
create policy "Users can insert own subscription preferences"
  on public.subscription_preferences
  for insert
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can update own subscription preferences" on public.subscription_preferences;
create policy "Users can update own subscription preferences"
  on public.subscription_preferences
  for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can read own newsletter subscription" on public.newsletter_subscriptions;
create policy "Users can read own newsletter subscription"
  on public.newsletter_subscriptions
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can insert own newsletter subscription" on public.newsletter_subscriptions;
create policy "Users can insert own newsletter subscription"
  on public.newsletter_subscriptions
  for insert
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Anonymous can subscribe to newsletter" on public.newsletter_subscriptions;
create policy "Anonymous can subscribe to newsletter"
  on public.newsletter_subscriptions
  for insert
  with check (user_id is null);

drop policy if exists "Users can update own newsletter subscription" on public.newsletter_subscriptions;
create policy "Users can update own newsletter subscription"
  on public.newsletter_subscriptions
  for update
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can read own dashboard notes" on public.dashboard_notes;
create policy "Users can read own dashboard notes"
  on public.dashboard_notes
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can insert own dashboard notes" on public.dashboard_notes;
create policy "Users can insert own dashboard notes"
  on public.dashboard_notes
  for insert
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can delete own dashboard notes" on public.dashboard_notes;
create policy "Users can delete own dashboard notes"
  on public.dashboard_notes
  for delete
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can read own subscriptions" on public.customer_subscriptions;
create policy "Users can read own subscriptions"
  on public.customer_subscriptions
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Admins can manage subscriptions" on public.customer_subscriptions;
create policy "Admins can manage subscriptions"
  on public.customer_subscriptions
  for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Plans readable to authenticated" on public.subscription_plans;
create policy "Plans readable to authenticated"
  on public.subscription_plans
  for select
  to authenticated
  using (true);

drop policy if exists "Admins manage plans" on public.subscription_plans;
create policy "Admins manage plans"
  on public.subscription_plans
  for all
  using (public.is_admin())
  with check (public.is_admin());

drop view if exists public.admin_service_requests;

drop function if exists public.get_admin_requests();

create or replace function public.get_admin_requests()
returns table(
  id bigint,
  user_id uuid,
  user_email text,
  title text,
  category text,
  status text,
  notify_by_email boolean,
  current_checkpoint integer,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;

  return query
  select
    sr.id::bigint,
    sr.user_id::uuid,
    au.email::text as user_email,
    sr.title::text,
    sr.category::text,
    sr.status::text,
    sr.notify_by_email::boolean,
    sr.current_checkpoint::integer,
    sr.created_at::timestamptz
  from public.service_requests sr
  left join auth.users au on au.id = sr.user_id
  order by sr.created_at desc
  limit 150;
end;
$$;

create or replace function public.get_admin_analytics()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;

  with request_counts as (
    select
      count(*)::int as total_requests,
      count(*) filter (where status = 'pending_approval')::int as pending_approval
    from public.service_requests
  ),
  activity as (
    select count(distinct user_id)::int as active_customers
    from public.service_requests
  ),
  repeats as (
    select count(*)::int as repeat_clients
    from (
      select user_id
      from public.service_requests
      group by user_id
      having count(*) > 1
    ) t
  ),
  pattern as (
    select
      coalesce(category, 'uncategorized') as category,
      count(*)::int as request_count
    from public.service_requests
    group by coalesce(category, 'uncategorized')
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'active_customers', (select active_customers from activity),
      'repeat_clients', (select repeat_clients from repeats),
      'total_requests', (select total_requests from request_counts),
      'pending_approval', (select pending_approval from request_counts)
    ),
    'service_patterns', coalesce((select jsonb_agg(pattern) from pattern), '[]'::jsonb)
  )
  into result;

  return result;
end;
$$;

create or replace function public.set_subscription_preference(
  p_enabled boolean,
  p_plan_code text default null,
  p_notes text default null
)
returns public.subscription_preferences
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_row public.subscription_preferences;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'not authenticated';
  end if;

  insert into public.subscription_preferences (user_id, enabled, plan_code, notes)
  values (v_user_id, p_enabled, p_plan_code, p_notes)
  on conflict (user_id)
  do update set
    enabled = excluded.enabled,
    plan_code = excluded.plan_code,
    notes = excluded.notes,
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.set_newsletter_subscription(
  p_subscribed boolean
)
returns public.newsletter_subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_email text;
  v_row public.newsletter_subscriptions;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'not authenticated';
  end if;

  select email into v_email from auth.users where id = v_user_id;
  if v_email is null then
    raise exception 'email not found';
  end if;

  -- If a legacy footer row exists for this email, claim it for the authenticated user.
  update public.newsletter_subscriptions
  set
    user_id = v_user_id,
    subscribed = p_subscribed,
    source = 'account',
    updated_at = now()
  where email = v_email
    and (user_id is null or user_id = v_user_id)
  returning * into v_row;

  if found then
    return v_row;
  end if;

  begin
    insert into public.newsletter_subscriptions (user_id, email, subscribed, source)
    values (v_user_id, v_email, p_subscribed, 'account')
    on conflict (user_id)
    do update set
      email = excluded.email,
      subscribed = excluded.subscribed,
      source = excluded.source,
      updated_at = now()
    returning * into v_row;
  exception
    when unique_violation then
      insert into public.newsletter_subscriptions (user_id, email, subscribed, source)
      values (v_user_id, v_email, p_subscribed, 'account')
      on conflict (email)
      do update set
        user_id = excluded.user_id,
        subscribed = excluded.subscribed,
        source = excluded.source,
        updated_at = now()
      returning * into v_row;
  end;

  return v_row;
end;
$$;

create or replace function public.subscribe_newsletter_anonymous(
  p_email text
)
returns public.newsletter_subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.newsletter_subscriptions;
begin
  -- Validate email format
  if p_email is null or p_email = '' then
    raise exception 'email is required';
  end if;

  if not (p_email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$') then
    raise exception 'invalid email format';
  end if;

  insert into public.newsletter_subscriptions (email, subscribed, source)
  values (lower(p_email), true, 'footer')
  on conflict (email)
  do update set
    subscribed = true,
    source = 'footer',
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.set_newsletter_subscription(boolean) to authenticated;
grant execute on function public.subscribe_newsletter_anonymous(text) to anon, authenticated;

insert into public.subscription_plans (code, name, description, monthly_amount_cents, active)
values
  ('starter', 'Starter', 'Foundational customer account plan', 900, true),
  ('pro', 'Pro', 'Growing artist support plan', 2900, true),
  ('business', 'Business', 'Team and high-volume support plan', 7900, true)
on conflict (code) do nothing;

insert into storage.buckets (id, name, public)
values ('service-files', 'service-files', false)
on conflict (id) do nothing;

drop policy if exists "Users can upload own files" on storage.objects;
create policy "Users can upload own files"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'service-files'
  and auth.uid()::text = split_part(name, '/', 1)
);

drop policy if exists "Users can read own files" on storage.objects;
create policy "Users can read own files"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'service-files'
  and (auth.uid()::text = split_part(name, '/', 1) or public.is_admin())
);

drop policy if exists "Users can update own files" on storage.objects;
create policy "Users can update own files"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'service-files'
  and (auth.uid()::text = split_part(name, '/', 1) or public.is_admin())
)
with check (
  bucket_id = 'service-files'
  and (auth.uid()::text = split_part(name, '/', 1) or public.is_admin())
);

drop policy if exists "Users can delete own files" on storage.objects;
create policy "Users can delete own files"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'service-files'
  and (auth.uid()::text = split_part(name, '/', 1) or public.is_admin())
);