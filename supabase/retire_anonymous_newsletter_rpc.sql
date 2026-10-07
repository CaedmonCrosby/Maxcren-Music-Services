-- Retire the old newsletter RPCs that skip confirmation and Resend sync.
--
-- The footer and article signup forms, Account settings and the dashboard now
-- call the email-subscribe Edge Function: signed-out visitors confirm by email
-- first, and every change is synced to the Resend contact. Apply this after
-- that front end is live so the old RPCs can't be used to subscribe someone
-- else's address without their confirmation. Safe to re-run.

revoke execute on function public.subscribe_newsletter_anonymous(text) from public, anon, authenticated;
revoke execute on function public.set_newsletter_subscription(boolean) from public, anon, authenticated;
