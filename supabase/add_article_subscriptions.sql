-- Article and newsletter email subscriptions with double opt-in.
--
-- Pairs with supabase/functions/email-subscribe. Signed-out signups get a
-- pending row (pending_lists + confirm_token_hash) and one confirmation email.
-- Nothing is turned on until the link is used: then confirmed_at is set and
-- subscribed (Newsletter) and/or articles (New articles) become true.
--
-- Compatible with supabase/add_newsletter_unsubscribe_sync.sql (PR #13): this
-- file does not touch unsubscribed_at, unsubscribe_source, or that trigger.
-- Safe to re-run.

alter table public.newsletter_subscriptions
  add column if not exists articles boolean not null default false,
  add column if not exists created_at timestamptz default now(),
  add column if not exists confirmed_at timestamptz,
  add column if not exists welcome_sent_at timestamptz,
  add column if not exists pending_lists text[],
  add column if not exists confirm_token_hash text,
  add column if not exists confirm_sent_at timestamptz;

comment on column public.newsletter_subscriptions.subscribed is
  'Newsletter list (Resend topic "Newsletter").';
comment on column public.newsletter_subscriptions.articles is
  'New-article emails (Resend topic "New articles"). Only true after a confirmed opt-in.';
comment on column public.newsletter_subscriptions.confirmed_at is
  'When the address last confirmed an opt-in (confirmation link, or a signed-in account with a verified email).';
comment on column public.newsletter_subscriptions.welcome_sent_at is
  'Reserved for a welcome email. Nothing sends one yet.';
comment on column public.newsletter_subscriptions.pending_lists is
  'Lists requested but not yet confirmed: newsletter, articles.';
comment on column public.newsletter_subscriptions.confirm_token_hash is
  'SHA-256 hex of the emailed confirmation token. Cleared once used.';
comment on column public.newsletter_subscriptions.confirm_sent_at is
  'When the last confirmation email was sent. Links expire 7 days after this.';

-- created_at was just added with now() for existing rows; use their last update instead.
update public.newsletter_subscriptions
set created_at = updated_at
where created_at is null or created_at > updated_at;

-- A new row should never start subscribed by accident.
alter table public.newsletter_subscriptions
  alter column subscribed set default false;

create unique index if not exists newsletter_subscriptions_confirm_token_hash_key
  on public.newsletter_subscriptions (confirm_token_hash)
  where confirm_token_hash is not null;

-- Writes go through security-definer RPCs and the email-subscribe Edge Function
-- (service role). Signed-in users keep read access to their own row.
revoke insert, update, delete on public.newsletter_subscriptions from anon, authenticated;
