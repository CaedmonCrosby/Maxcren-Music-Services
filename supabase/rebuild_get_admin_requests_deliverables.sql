drop function if exists public.get_admin_requests();

create or replace function public.get_admin_requests()
returns table (
  id bigint,
  user_id uuid,
  user_email text,
  title text,
  category text,
  description text,
  status text,
  notify_by_email boolean,
  current_checkpoint integer,
  created_at timestamptz,
  attachment_paths text[],
  deliverable_paths text[],
  rejection_reason text,
  rejection_date timestamptz,
  payment_intent_id text,
  payment_amount_cents integer,
  preview_path text,
  showcase_opted boolean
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
    sr.description::text,
    sr.status::text,
    sr.notify_by_email::boolean,
    sr.current_checkpoint::integer,
    sr.created_at::timestamptz,
    case
      when sr.attachment_paths is null then '{}'::text[]
      when jsonb_typeof(sr.attachment_paths::jsonb) = 'array' then coalesce(
        array(select jsonb_array_elements_text(sr.attachment_paths::jsonb)),
        '{}'::text[]
      )
      else '{}'::text[]
    end,
    coalesce(sr.deliverable_paths, '{}'::text[]),
    sr.rejection_reason::text,
    sr.rejection_date::timestamptz,
    sr.payment_intent_id::text,
    sr.payment_amount_cents::integer,
    sr.preview_path::text,
    sr.showcase_opted::boolean
  from public.service_requests sr
  left join auth.users au on au.id = sr.user_id
  order by sr.created_at desc
  limit 150;
end;
$$;

grant execute on function public.get_admin_requests() to authenticated;
