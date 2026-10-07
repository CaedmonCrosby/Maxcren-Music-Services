-- Newsletter unsubscribe audit columns + trigger.
--
-- Pairs with supabase/functions/resend-webhook/newsletter-optout.ts, which marks
-- rows unsubscribed when someone clicks the Resend hosted unsubscribe link
-- ({{{RESEND_UNSUBSCRIBE_URL}}}) in a newsletter broadcast.
--
-- Run supabase/add_article_subscriptions.sql first (it adds confirmed_at and
-- confirm_token_hash, used by the backfill below). Safe to re-run. The webhook still works before this is applied (it falls back
-- to updating only subscribed/updated_at), but apply it to keep an audit trail
-- of when and how each opt-out happened.

alter table public.newsletter_subscriptions
  add column if not exists unsubscribed_at timestamptz;

alter table public.newsletter_subscriptions
  add column if not exists unsubscribe_source text;

comment on column public.newsletter_subscriptions.unsubscribed_at is
  'When the address last opted out. Null while subscribed.';
comment on column public.newsletter_subscriptions.unsubscribe_source is
  'How the address opted out: resend_unsubscribe, resend_topic_opt_out, or site (Account settings).';

-- Keep the audit columns consistent no matter which path changes the row
-- (set_newsletter_subscription, subscribe_newsletter_anonymous, or the webhook).
create or replace function public.newsletter_subscriptions_track_unsubscribe()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.subscribed then
    new.unsubscribed_at := null;
    new.unsubscribe_source := null;
  elsif tg_op = 'UPDATE' and old.subscribed then
    -- Only a real opt-out counts. New rows start unsubscribed (pending
    -- confirmations, article-only signups) and are not opt-outs.
    new.unsubscribed_at := coalesce(new.unsubscribed_at, now());
    if new.unsubscribe_source is not distinct from old.unsubscribe_source then
      new.unsubscribe_source := coalesce(new.unsubscribe_source, 'site');
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.newsletter_subscriptions_track_unsubscribe() from public, anon, authenticated;

drop trigger if exists newsletter_subscriptions_track_unsubscribe on public.newsletter_subscriptions;
create trigger newsletter_subscriptions_track_unsubscribe
  before insert or update of subscribed on public.newsletter_subscriptions
  for each row
  execute function public.newsletter_subscriptions_track_unsubscribe();

-- Backfill rows that were already unsubscribed before this migration.
-- Skip rows from the email-subscribe flow (supabase/add_article_subscriptions.sql):
-- pending or article-only signups never opted out of the newsletter.
update public.newsletter_subscriptions
set unsubscribed_at = coalesce(unsubscribed_at, updated_at),
    unsubscribe_source = coalesce(unsubscribe_source, 'site')
where subscribed = false
  and unsubscribed_at is null
  and confirmed_at is null
  and confirm_token_hash is null;
