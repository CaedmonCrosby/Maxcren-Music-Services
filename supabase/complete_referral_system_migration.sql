-- Complete referral automation and redemption helpers.
-- Run this after add_referral_migration.sql.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'referral_uses' AND column_name = 'commission_amount'
  ) THEN
    ALTER TABLE public.referral_uses
      ADD COLUMN commission_amount numeric(10,2) DEFAULT 0.00;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'referral_uses' AND column_name = 'rewarded_at'
  ) THEN
    ALTER TABLE public.referral_uses
      ADD COLUMN rewarded_at timestamptz;
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.process_referral_commission(uuid, numeric);

CREATE OR REPLACE FUNCTION public.refresh_referral_count(target_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  next_count integer := 0;
BEGIN
  IF target_user_id IS NULL THEN
    RETURN 0;
  END IF;

  SELECT COUNT(*)::integer INTO next_count
  FROM public.referral_uses referral_use
  INNER JOIN public.referral_codes referral_code
    ON referral_code.id = referral_use.referral_code_id
  WHERE referral_code.user_id = target_user_id
    AND referral_use.status <> 'cancelled';

  UPDATE public.profiles
  SET referral_count = next_count
  WHERE id = target_user_id;

  RETURN next_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.process_referral_signup(referred_user_id uuid, referral_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  normalized_code text := upper(trim(coalesce(referral_code, '')));
  matched_referral_code_id uuid;
  matched_referrer_id uuid;
  existing_referrer_id uuid;
  inserted_count integer := 0;
BEGIN
  IF coalesce(auth.role(), '') IS DISTINCT FROM 'service_role' THEN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM referred_user_id THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'forbidden');
    END IF;
  END IF;

  IF referred_user_id IS NULL OR normalized_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'missing_input');
  END IF;

  SELECT code_row.id, code_row.user_id
  INTO matched_referral_code_id, matched_referrer_id
  FROM public.referral_codes code_row
  WHERE upper(code_row.code) = normalized_code
  LIMIT 1;

  IF matched_referral_code_id IS NULL OR matched_referrer_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
  END IF;

  IF matched_referrer_id = referred_user_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'self_referral');
  END IF;

  INSERT INTO public.profiles (id, referrer_id)
  VALUES (referred_user_id, matched_referrer_id)
  ON CONFLICT (id)
  DO UPDATE SET referrer_id = COALESCE(public.profiles.referrer_id, EXCLUDED.referrer_id);

  SELECT referrer_id INTO existing_referrer_id
  FROM public.profiles
  WHERE id = referred_user_id;

  IF existing_referrer_id IS DISTINCT FROM matched_referrer_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'referrer_already_set');
  END IF;

  INSERT INTO public.referral_uses (referral_code_id, referred_user_id, status)
  VALUES (matched_referral_code_id, referred_user_id, 'pending')
  ON CONFLICT (referral_code_id, referred_user_id) DO NOTHING;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;

  PERFORM public.refresh_referral_count(matched_referrer_id);

  RETURN jsonb_build_object(
    'ok', true,
    'referrer_id', matched_referrer_id,
    'inserted', inserted_count > 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.process_referral_commission(referred_user_id uuid, service_amount numeric)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  matched_referral_use_id uuid;
  matched_referrer_id uuid;
  commission_amount numeric(10,2);
BEGIN
  IF referred_user_id IS NULL OR coalesce(service_amount, 0) <= 0 THEN
    RETURN 0;
  END IF;

  SELECT referral_use.id, referral_code.user_id
  INTO matched_referral_use_id, matched_referrer_id
  FROM public.referral_uses referral_use
  INNER JOIN public.referral_codes referral_code
    ON referral_code.id = referral_use.referral_code_id
  WHERE referral_use.referred_user_id = process_referral_commission.referred_user_id
    AND referral_use.status = 'pending'
  ORDER BY referral_use.used_at ASC
  LIMIT 1
  FOR UPDATE OF referral_use;

  IF matched_referral_use_id IS NULL OR matched_referrer_id IS NULL THEN
    RETURN 0;
  END IF;

  commission_amount := round((service_amount * 0.20)::numeric, 2);
  IF commission_amount <= 0 THEN
    RETURN 0;
  END IF;

  UPDATE public.profiles
  SET earned_credits = round(coalesce(earned_credits, 0) + commission_amount, 2)
  WHERE id = matched_referrer_id;

  UPDATE public.referral_uses
  SET status = 'completed',
      commission_amount = commission_amount,
      rewarded_at = now()
  WHERE id = matched_referral_use_id;

  PERFORM public.refresh_referral_count(matched_referrer_id);

  RETURN commission_amount;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_referral_credits(target_user_id uuid, requested_amount_cents integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance numeric(10,2) := 0;
  applied_cents integer := 0;
BEGIN
  IF target_user_id IS NULL OR coalesce(requested_amount_cents, 0) <= 0 THEN
    RETURN 0;
  END IF;

  SELECT coalesce(earned_credits, 0)
  INTO current_balance
  FROM public.profiles
  WHERE id = target_user_id
  FOR UPDATE;

  IF current_balance <= 0 THEN
    RETURN 0;
  END IF;

  applied_cents := LEAST(floor(current_balance * 100)::integer, requested_amount_cents);
  IF applied_cents <= 0 THEN
    RETURN 0;
  END IF;

  UPDATE public.profiles
  SET earned_credits = round(GREATEST(current_balance - ((applied_cents::numeric) / 100), 0), 2)
  WHERE id = target_user_id;

  RETURN applied_cents;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_referral_credits(target_user_id uuid, amount_cents integer)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  restored_amount numeric(10,2) := round(((GREATEST(coalesce(amount_cents, 0), 0))::numeric) / 100, 2);
BEGIN
  IF target_user_id IS NULL OR restored_amount <= 0 THEN
    RETURN 0;
  END IF;

  UPDATE public.profiles
  SET earned_credits = round(coalesce(earned_credits, 0) + restored_amount, 2)
  WHERE id = target_user_id;

  RETURN restored_amount;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_referral_count(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.process_referral_commission(uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_referral_credits(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_referral_credits(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.process_referral_signup(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_referral_count(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.process_referral_signup(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.process_referral_commission(uuid, numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_referral_credits(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_referral_credits(uuid, integer) TO service_role;
