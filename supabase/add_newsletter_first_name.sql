-- Newsletter signups: store the subscriber's first name for the welcome email.
-- Apply before deploying email-subscribe (the function writes this column).
alter table public.newsletter_subscriptions
  add column if not exists first_name text;
