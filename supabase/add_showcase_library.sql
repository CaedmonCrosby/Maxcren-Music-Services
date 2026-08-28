alter table public.service_requests
  add column if not exists showcase_library_status text;

update public.service_requests
set showcase_library_status = 'pending'
where showcase_opted is true
  and coalesce(showcase_library_status, '') = '';

create or replace function public.notify_showcase_consent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.showcase_opted is true and (old.showcase_opted is distinct from true) then
    if coalesce(new.showcase_library_status, '') = '' then
      new.showcase_library_status := 'pending';
    end if;
    insert into public.notification_events (
      service_request_id,
      user_id,
      channel,
      delivery_status,
      payload,
      sent_at
    )
    values (
      new.id,
      new.user_id,
      'feedback',
      'sent',
      jsonb_build_object(
        'kind', 'showcase_consent',
        'type', 'showcase_consent',
        'title', 'Showcase consent',
        'message', coalesce(new.title, 'A completed master')
          || ' — the client approved featuring this in the testimonial library.',
        'request_id', new.id,
        'page', '/admin',
        'url', 'https://maxcren.com/admin'
      ),
      now()
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_showcase_consent on public.service_requests;
create trigger trg_notify_showcase_consent
before update of showcase_opted on public.service_requests
for each row
execute function public.notify_showcase_consent();
