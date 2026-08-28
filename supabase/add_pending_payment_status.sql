do $$
begin
  alter table public.service_requests
    drop constraint if exists service_requests_status_check;

  alter table public.service_requests
    add constraint service_requests_status_check
    check (status in ('pending_payment', 'active', 'pending_approval', 'completed', 'cancelled'));
end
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
  if new.status is distinct from 'pending_approval' then
    return new;
  end if;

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
      null;
  end;

  return new;
end;
$$;
