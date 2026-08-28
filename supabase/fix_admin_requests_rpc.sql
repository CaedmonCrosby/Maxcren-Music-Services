-- Fix get_admin_requests() return types to match the live query exactly.
-- Safe to run in Supabase SQL Editor after schema changes.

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
  created_at timestamptz,
  attachment_paths text[]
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
    sr.created_at::timestamptz,
    ARRAY(SELECT jsonb_array_elements_text(sr.attachment_paths)) AS attachment_paths
  from public.service_requests sr
  left join auth.users au on au.id = sr.user_id
  order by sr.created_at desc
  limit 150;
end;
$$;
