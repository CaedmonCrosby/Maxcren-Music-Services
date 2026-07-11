-- Allow full admin workflow statuses used by the admin panel
alter table public.service_requests
  drop constraint if exists service_requests_status_check;

alter table public.service_requests
  add constraint service_requests_status_check
  check (status in (
    'pending_payment',
    'pending_approval',
    'active',
    'rejected',
    'correction_in_progress',
    'resubmitted',
    'uncorrectable',
    'completed',
    'cancelled'
  ));

-- Finished masters separated from client source uploads
alter table public.service_requests
  add column if not exists deliverable_paths text[] default '{}'::text[];

-- Admin notes require UPDATE RLS
alter table public.notification_events
  add column if not exists admin_note text;

drop policy if exists "Admins can update notifications" on public.notification_events;
create policy "Admins can update notifications"
  on public.notification_events
  for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Admins can upload/update finished masters under any client path
drop policy if exists ""Admins can upload service files"" on storage.objects;
create policy ""Admins can upload service files""
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'service-files'
  and public.is_admin()
);

drop policy if exists ""Admins can update service files"" on storage.objects;
create policy ""Admins can update service files""
on storage.objects
for update
to authenticated
using (bucket_id = 'service-files' and public.is_admin())
with check (bucket_id = 'service-files' and public.is_admin());
