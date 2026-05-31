-- UNDO script for add_rejection_flow_migration.sql
-- Run this in the Supabase SQL Editor to reverse that migration.
--
-- What this undoes:
--   1. Drops the new get_admin_requests() function
--   2. Restores the previous get_admin_requests() (without rejection columns)
--   3. Drops the rejection_reason and rejection_date columns from service_requests
--
-- NOTE: Step 3 is destructive — any rejection data already stored will be lost.
-- Run this only if you are sure you want to roll back the rejection workflow.

-- ── 1. Drop the current (new) function ──────────────────────────────────────
DROP FUNCTION IF EXISTS public.get_admin_requests();

-- ── 2. Restore the previous version of get_admin_requests() ─────────────────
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
    sr.payment_intent_id::text,
    sr.payment_amount_cents::integer
  FROM  public.service_requests sr
  LEFT JOIN auth.users au ON au.id = sr.user_id
  ORDER BY sr.created_at DESC
  LIMIT 150;
END;
$$;

-- ── 3. Remove the rejection columns ─────────────────────────────────────────
-- WARNING: this permanently deletes any stored rejection_reason / rejection_date data.
ALTER TABLE public.service_requests
  DROP COLUMN IF EXISTS rejection_reason,
  DROP COLUMN IF EXISTS rejection_date;
