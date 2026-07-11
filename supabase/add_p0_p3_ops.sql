-- P0–P3 ops: preview storage, 48h payment hold, claim-by-email, warnings, admin notes

-- ── Free preview storage buckets ───────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'preview-tracks',
    'preview-tracks',
    false,
    157286400,
    array['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aiff', 'audio/flac', 'audio/mp4', 'audio/x-m4a', 'application/octet-stream']
  ),
  (
    'previews',
    'previews',
    true,
    52428800,
    array['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'application/octet-stream']
  )
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Anon clients upload free-preview source tracks (public lead magnet form)
drop policy if exists "Anon can upload preview tracks" on storage.objects;
create policy "Anon can upload preview tracks"
on storage.objects
for insert
to anon, authenticated
with check (bucket_id = 'preview-tracks');

drop policy if exists "Admins can read preview tracks" on storage.objects;
create policy "Admins can read preview tracks"
on storage.objects
for select
to authenticated
using (bucket_id = 'preview-tracks' and public.is_admin());

drop policy if exists "Admins manage preview tracks" on storage.objects;
create policy "Admins manage preview tracks"
on storage.objects
for all
to authenticated
using (bucket_id = 'preview-tracks' and public.is_admin())
with check (bucket_id = 'preview-tracks' and public.is_admin());

-- Delivered 30s previews are public (tokenized page links)
drop policy if exists "Public can read delivered previews" on storage.objects;
create policy "Public can read delivered previews"
on storage.objects
for select
to anon, authenticated
using (bucket_id = 'previews');

drop policy if exists "Admins manage delivered previews" on storage.objects;
create policy "Admins manage delivered previews"
on storage.objects
for all
to authenticated
using (bucket_id = 'previews' and public.is_admin())
with check (bucket_id = 'previews' and public.is_admin());

-- ── Payment draft hold: 48 hours ───────────────────────────────────────────
alter table public.service_requests
  add column if not exists payment_warning_sent_at timestamptz;

alter table public.service_requests
  add column if not exists contact_email text;

alter table public.service_requests
  add column if not exists claim_token text;

alter table public.service_requests
  add column if not exists showcase_opted boolean;

alter table public.service_requests
  add column if not exists showcase_opted_at timestamptz;

create unique index if not exists service_requests_claim_token_uidx
  on public.service_requests (claim_token)
  where claim_token is not null;

create index if not exists service_requests_contact_email_idx
  on public.service_requests (lower(contact_email))
  where contact_email is not null;

-- Extend open unpaid drafts to at least 48h from creation (do not shorten if already longer)
update public.service_requests
set payment_expires_at = greatest(
  coalesce(payment_expires_at, created_at + interval '48 hours'),
  created_at + interval '48 hours'
)
where status = 'pending_payment'
  and payment_finalized_at is null;

-- ── Shared admin notes on notification events ──────────────────────────────
alter table public.notification_events
  add column if not exists admin_note text;

-- ── Claim guest requests by verified email ─────────────────────────────────
create or replace function public.claim_guest_service_requests()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_count integer := 0;
begin
  if v_uid is null then
    return 0;
  end if;

  select lower(email) into v_email from auth.users where id = v_uid;
  if v_email is null or v_email = '' then
    return 0;
  end if;

  update public.service_requests sr
  set
    user_id = v_uid,
    updated_at = now()
  where sr.user_id is null
    and sr.contact_email is not null
    and lower(sr.contact_email) = v_email;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.claim_guest_service_requests() to authenticated;
