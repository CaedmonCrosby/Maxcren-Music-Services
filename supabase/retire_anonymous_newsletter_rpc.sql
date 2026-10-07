-- Retire the instant (no confirmation) footer signup.
--
-- The footer and article signup forms now call the email-subscribe Edge
-- Function, which sends a confirmation email first. Apply this after that
-- front end is live so the old RPC can't be used to subscribe someone else's
-- address without their confirmation. Safe to re-run.

revoke execute on function public.subscribe_newsletter_anonymous(text) from public, anon, authenticated;
