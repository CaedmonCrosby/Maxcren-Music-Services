-- Where each newsletter signup and free sample request came from.
-- referrer and utm_* are from the visitor's first page in the session.
-- Safe to re-run.

alter table public.newsletter_subscriptions
  add column if not exists signup_path text,
  add column if not exists referrer text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text;

alter table public.preview_submissions
  add column if not exists source_page text,
  add column if not exists referrer text,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text;
