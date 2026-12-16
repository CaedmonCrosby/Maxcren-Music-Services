-- Signed-in free-sample eligibility (mirrors submit-preview-request rules).
-- Unsigned callers are treated as eligible for UI purposes.

create or replace function public.check_free_preview_eligibility()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  user_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  has_preview boolean := false;
  has_booking boolean := false;
begin
  if auth.uid() is null or user_email = '' then
    return jsonb_build_object(
      'ok', true,
      'eligible', true,
      'signed_in', false
    );
  end if;

  select exists (
    select 1
    from public.preview_submissions s
    where lower(s.email) = user_email
      and s.status is distinct from 'cancelled'
    limit 1
  ) into has_preview;

  begin
    select exists (
      select 1
      from public.service_requests r
      where lower(r.contact_email) = user_email
        and r.status not in ('cancelled', 'pending_payment')
      limit 1
    ) into has_booking;
  exception
    when undefined_column then
      has_booking := false;
    when undefined_table then
      has_booking := false;
  end;

  return jsonb_build_object(
    'ok', true,
    'eligible', not (has_preview or has_booking),
    'signed_in', true,
    'reason', case
      when has_preview then 'already_used'
      when has_booking then 'prior_booking'
      else null
    end
  );
end;
$$;

revoke all on function public.check_free_preview_eligibility() from public;
grant execute on function public.check_free_preview_eligibility() to anon, authenticated;
