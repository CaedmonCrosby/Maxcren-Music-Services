-- Freeze money and 2FA flags on profiles, and stop referral RPCs from being
-- called for somebody else's account. Idempotent. Apply in the SQL editor.

create or replace function public.protect_profile_privileged_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Service role and SECURITY DEFINER functions (table owner) may write these.
  -- Direct PostgREST updates run as authenticated or anon and must not.
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.earned_credits := 0;
      new.referral_count := 0;
      new.referrer_id := null;
      new.email_mfa_enabled := false;
      new.email_mfa_last_sent_at := null;
    elsif tg_op = 'UPDATE' then
      new.earned_credits := old.earned_credits;
      new.referral_count := old.referral_count;
      new.referrer_id := old.referrer_id;
      new.email_mfa_enabled := old.email_mfa_enabled;
      new.email_mfa_last_sent_at := old.email_mfa_last_sent_at;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_privileged on public.profiles;
create trigger profiles_protect_privileged
  before insert or update on public.profiles
  for each row
  execute function public.protect_profile_privileged_columns();

create or replace function public.process_referral_signup(referred_user_id uuid, referral_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_code text := upper(trim(coalesce(referral_code, '')));
  matched_referral_code_id uuid;
  matched_referrer_id uuid;
  existing_referrer_id uuid;
  inserted_count integer := 0;
begin
  if coalesce(auth.role(), '') is distinct from 'service_role' then
    if auth.uid() is null or auth.uid() is distinct from referred_user_id then
      return jsonb_build_object('ok', false, 'reason', 'forbidden');
    end if;
  end if;

  if referred_user_id is null or normalized_code = '' then
    return jsonb_build_object('ok', false, 'reason', 'missing_input');
  end if;

  select code_row.id, code_row.user_id
  into matched_referral_code_id, matched_referrer_id
  from public.referral_codes code_row
  where upper(code_row.code) = normalized_code
  limit 1;

  if matched_referral_code_id is null or matched_referrer_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
  end if;

  if matched_referrer_id = referred_user_id then
    return jsonb_build_object('ok', false, 'reason', 'self_referral');
  end if;

  insert into public.profiles (id, referrer_id)
  values (referred_user_id, matched_referrer_id)
  on conflict (id)
  do update set referrer_id = coalesce(public.profiles.referrer_id, excluded.referrer_id);

  select referrer_id into existing_referrer_id
  from public.profiles
  where id = referred_user_id;

  if existing_referrer_id is distinct from matched_referrer_id then
    return jsonb_build_object('ok', false, 'reason', 'referrer_already_set');
  end if;

  insert into public.referral_uses (referral_code_id, referred_user_id, status)
  values (matched_referral_code_id, referred_user_id, 'pending')
  on conflict (referral_code_id, referred_user_id) do nothing;

  get diagnostics inserted_count = row_count;

  perform public.refresh_referral_count(matched_referrer_id);

  return jsonb_build_object(
    'ok', true,
    'referrer_id', matched_referrer_id,
    'inserted', inserted_count > 0
  );
end;
$$;

revoke all on function public.refresh_referral_count(uuid) from public, anon, authenticated;
revoke all on function public.process_referral_commission(uuid, numeric) from public, anon, authenticated;
revoke all on function public.reserve_referral_credits(uuid, integer) from public, anon, authenticated;
revoke all on function public.restore_referral_credits(uuid, integer) from public, anon, authenticated;
revoke all on function public.process_referral_signup(uuid, text) from public, anon;

grant execute on function public.refresh_referral_count(uuid) to service_role;
grant execute on function public.process_referral_commission(uuid, numeric) to service_role;
grant execute on function public.reserve_referral_credits(uuid, integer) to service_role;
grant execute on function public.restore_referral_credits(uuid, integer) to service_role;
grant execute on function public.process_referral_signup(uuid, text) to authenticated, service_role;
