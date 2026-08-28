-- Privilege, storage, backup-code, and public-RPC hardening.
-- Idempotent. Apply in the live SQL editor or via migration.

-- ── app_roles: no client INSERT/UPDATE/DELETE ──────────────────────────────
-- Default customer rows are assigned only by handle_new_user_profile
-- (SECURITY DEFINER, table owner), not by the anon/authenticated keys.

drop policy if exists "Users can insert own app role" on public.app_roles;
drop policy if exists "Users can update own app role" on public.app_roles;
drop policy if exists "Users can delete own app role" on public.app_roles;

revoke insert, update, delete on table public.app_roles from anon, authenticated, public;
grant select on table public.app_roles to authenticated;

create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, new.raw_user_meta_data->>'username')
  on conflict (id) do nothing;

  insert into public.app_roles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- ── service_requests: freeze privileged columns for non-admin clients ──────
-- SECURITY INVOKER so SECURITY DEFINER RPCs (owner role) can still write
-- status. Direct PostgREST updates run as `authenticated` and are frozen.

create or replace function public.protect_service_request_privileged_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;

  -- Admins and non-client roles (service_role / table owner via definer RPC).
  if public.is_admin() then
    return new;
  end if;
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  new.status := old.status;
  new.current_checkpoint := old.current_checkpoint;
  new.deliverable_paths := old.deliverable_paths;
  new.payment_plan_code := old.payment_plan_code;
  new.payment_bundle_requested := old.payment_bundle_requested;
  new.bundle_source_request_id := old.bundle_source_request_id;
  new.payment_amount_cents := old.payment_amount_cents;
  new.payment_currency := old.payment_currency;
  new.payment_intent_id := old.payment_intent_id;
  new.payment_attempt_count := old.payment_attempt_count;
  new.payment_last_error := old.payment_last_error;
  new.payment_expires_at := old.payment_expires_at;
  new.payment_finalized_at := old.payment_finalized_at;
  new.payment_warning_sent_at := old.payment_warning_sent_at;
  new.rejection_reason := old.rejection_reason;
  new.rejection_date := old.rejection_date;
  new.claim_token := old.claim_token;
  new.user_id := old.user_id;
  new.preview_path := old.preview_path;
  new.showcase_library_status := old.showcase_library_status;
  new.contact_email := old.contact_email;

  return new;
end;
$$;

drop trigger if exists service_requests_protect_privileged on public.service_requests;
create trigger service_requests_protect_privileged
  before update on public.service_requests
  for each row
  execute function public.protect_service_request_privileged_columns();

-- Client-owned status transitions (copyright resubmit, mixing revision).
create or replace function public.client_resubmit_request(
  p_id bigint,
  p_description text,
  p_attachment_paths jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.service_requests;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update public.service_requests
  set
    description = p_description,
    attachment_paths = coalesce(p_attachment_paths, attachment_paths),
    status = 'resubmitted'
  where id = p_id
    and user_id = auth.uid()
    and status in ('rejected', 'correction_in_progress', 'uncorrectable')
  returning * into rec;

  if rec.id is null then
    raise exception 'Request not found or cannot be resubmitted';
  end if;

  return to_jsonb(rec);
end;
$$;

create or replace function public.client_reopen_for_revision(
  p_id bigint,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.service_requests;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update public.service_requests
  set
    description = p_description,
    status = 'active'
  where id = p_id
    and user_id = auth.uid()
    and status = 'completed'
  returning * into rec;

  if rec.id is null then
    raise exception 'Request not found or cannot be reopened';
  end if;

  return to_jsonb(rec);
end;
$$;

revoke all on function public.client_resubmit_request(bigint, text, jsonb) from public, anon;
revoke all on function public.client_reopen_for_revision(bigint, text) from public, anon;
grant execute on function public.client_resubmit_request(bigint, text, jsonb) to authenticated;
grant execute on function public.client_reopen_for_revision(bigint, text) to authenticated;

-- ── MFA backup codes: store SHA-256, not the displayed code ────────────────
create extension if not exists pgcrypto with schema extensions;

update public.mfa_backup_codes
set code_hash = encode(
  extensions.digest(convert_to(upper(replace(code_hash, '-', '')), 'UTF8'), 'sha256'),
  'hex'
)
where code_hash is not null
  and code_hash !~ '^[0-9a-f]{64}$';

-- ── preview-tracks: no anon/authenticated INSERT ───────────────────────────
drop policy if exists "Anon can upload preview tracks" on storage.objects;

-- ── Public preview token: status + audio, not source-file PII ──────────────
drop function if exists public.get_preview_by_token(uuid);

create function public.get_preview_by_token(p_token uuid)
returns table (
  id uuid,
  email text,
  name text,
  preview_path text,
  status text,
  created_at timestamptz,
  preview_start_seconds numeric,
  source_is_full_track boolean,
  track_duration_seconds numeric,
  service_request_id bigint
)
language sql
security definer
set search_path = public
as $$
  select
    s.id,
    s.email,
    s.name,
    s.preview_path,
    s.status,
    s.created_at,
    coalesce(s.preview_start_seconds, 0)::numeric,
    coalesce(s.source_is_full_track, false),
    s.track_duration_seconds,
    s.service_request_id
  from public.preview_submissions s
  where s.access_token = p_token
  limit 1;
$$;

grant execute on function public.get_preview_by_token(uuid) to anon, authenticated;
