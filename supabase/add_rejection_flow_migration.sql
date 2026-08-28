-- Rejection workflow migration
-- Run in the Supabase SQL Editor after deploying the updated edge functions.

-- 1. Add rejection columns to service_requests
ALTER TABLE public.service_requests
  ADD COLUMN IF NOT EXISTS rejection_reason    TEXT,
  ADD COLUMN IF NOT EXISTS rejection_date      TIMESTAMPTZ;

-- 2. Rebuild get_admin_requests() to return the new columns.
--    payment_intent_id and payment_amount_cents are assumed to already exist
--    from the Stripe checkout migration. If your schema predates that, run:
--    ALTER TABLE public.service_requests
--      ADD COLUMN IF NOT EXISTS payment_intent_id      TEXT,
--      ADD COLUMN IF NOT EXISTS payment_amount_cents    INTEGER;

DROP FUNCTION IF EXISTS public.get_admin_requests();

CREATE OR REPLACE FUNCTION public.get_admin_requests()
RETURNS TABLE (
  id                    bigint,
  user_id               uuid,
  user_email            text,
  title                 text,
  category              text,
  status                text,
  notify_by_email       boolean,
  current_checkpoint    integer,
  created_at            timestamptz,
  attachment_paths      text[],
  rejection_reason      text,
  rejection_date        timestamptz,
  payment_intent_id     text,
  payment_amount_cents  integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  RETURN QUERY
  SELECT
    sr.id::bigint,
    sr.user_id::uuid,
    au.email::text                                              AS user_email,
    sr.title::text,
    sr.category::text,
    sr.status::text,
    sr.notify_by_email::boolean,
    sr.current_checkpoint::integer,
    sr.created_at::timestamptz,
    ARRAY(SELECT jsonb_array_elements_text(sr.attachment_paths)) AS attachment_paths,
    sr.rejection_reason::text,
    sr.rejection_date::timestamptz,
    sr.payment_intent_id::text,
    sr.payment_amount_cents::integer
  FROM  public.service_requests sr
  LEFT JOIN auth.users au ON au.id = sr.user_id
  ORDER BY sr.created_at DESC
  LIMIT 150;
END;
$$;
