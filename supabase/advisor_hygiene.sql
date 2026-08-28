-- Advisor hygiene applied live as:
--   advisor_hygiene_grants_indexes
--   advisor_hygiene_rls_policies
--   advisor_hygiene_graphql_pgnet_jwt
--
-- Remaining advisor lints are expected:
--   * guest RPCs callable by anon (preview + newsletter)
--   * dashboard/admin RPCs callable by authenticated (SECURITY DEFINER by design)
--   * HaveIBeenPwned leaked-password protection (Pro plan only; this project is Free)
--   * unused-index INFO on FK/lookup indexes (keep; dropping them re-triggers unindexed FK warns)

-- ── 1. Anon cannot touch tables. Authenticated keeps table DML for PostgREST. ──
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke all on table public.subscribers from public, anon, authenticated;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;
alter default privileges in schema public revoke all on functions from public;

-- ── 2. Function execute: no public/anon by default ──
revoke all on all functions in schema public from public;
revoke all on all functions in schema public from anon;
revoke all on all functions in schema public from authenticated;

grant execute on function public.claim_guest_service_requests() to authenticated;
grant execute on function public.get_admin_analytics() to authenticated;
grant execute on function public.get_admin_requests() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.process_referral_signup(uuid, text) to authenticated;
grant execute on function public.set_newsletter_subscription(boolean) to authenticated;
grant execute on function public.set_subscription_preference(boolean, text, text) to authenticated;
grant execute on function public.get_preview_by_token(uuid) to authenticated, anon;
grant execute on function public.claim_preview_by_token(uuid) to authenticated, anon;
grant execute on function public.subscribe_newsletter_anonymous(text) to authenticated, anon;

grant execute on function public.process_referral_commission(uuid, numeric) to service_role;
grant execute on function public.reserve_referral_credits(uuid, integer) to service_role;
grant execute on function public.restore_referral_credits(uuid, integer) to service_role;
grant execute on function public.refresh_referral_count(uuid) to service_role;

alter function public.generate_referral_code() set search_path = public;
alter function public.set_preview_submissions_updated_at() set search_path = public;
alter function public.update_timestamp() set search_path = public;

-- ── 3. Drop GraphQL (app uses PostgREST). Recreate pg_net in extensions. ──
drop extension if exists pg_graphql;

create schema if not exists extensions;
grant usage on schema extensions to postgres, anon, authenticated, service_role;
do $$
begin
  if exists (
    select 1 from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_net' and n.nspname = 'public'
  ) then
    drop extension if exists pg_net cascade;
    begin
      create extension pg_net with schema extensions;
    exception when others then
      create extension if not exists pg_net with schema public;
      raise notice 'pg_net fell back to public: %', sqlerrm;
    end;
  elsif not exists (select 1 from pg_extension where extname = 'pg_net') then
    create extension pg_net with schema extensions;
  end if;
end $$;

-- ── 4. FK indexes ──
create index if not exists customer_subscriptions_plan_code_idx on public.customer_subscriptions (plan_code);
create index if not exists customer_subscriptions_user_id_idx on public.customer_subscriptions (user_id);
create index if not exists feedback_submissions_user_id_idx on public.feedback_submissions (user_id);
create index if not exists inbox_messages_notification_event_id_idx on public.inbox_messages (notification_event_id);
create index if not exists inbox_messages_sent_by_idx on public.inbox_messages (sent_by);
create index if not exists notification_events_service_request_id_idx on public.notification_events (service_request_id);
create index if not exists notification_events_user_id_idx on public.notification_events (user_id);
create index if not exists profiles_referrer_id_idx on public.profiles (referrer_id);
create index if not exists referral_codes_user_id_idx on public.referral_codes (user_id);
create index if not exists referral_uses_referred_user_id_idx on public.referral_uses (referred_user_id);
create index if not exists service_requests_user_id_idx on public.service_requests (user_id);
create index if not exists subscription_preferences_plan_code_idx on public.subscription_preferences (plan_code);

-- ── 5. Drop unused extra / duplicate indexes (keep email/token/user_id lookups) ──
drop index if exists public.delivery_reviews_created_at_idx;
drop index if exists public.delivery_reviews_nps_score_idx;
drop index if exists public.preview_submissions_status_updated_idx;
drop index if exists public.preview_submissions_status_created_idx;
drop index if exists public.feedback_submissions_kind_idx;
drop index if exists public.idx_subscribers_last_notified;
drop index if exists public.idx_subscribers_email;
drop index if exists public.idx_subscribers_unsubscribe_token;

-- ── 6. RLS policies: authenticated only, (select auth.uid()) ──
drop policy if exists "Users can read own app role" on public.app_roles;
drop policy if exists "Users can insert own app role" on public.app_roles;
drop policy if exists "Users can update own app role" on public.app_roles;
drop policy if exists "Users can delete own app role" on public.app_roles;
create policy "Users can read own app role"
  on public.app_roles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Admins can manage subscriptions" on public.customer_subscriptions;
drop policy if exists "Users can read own subscriptions" on public.customer_subscriptions;
drop policy if exists "Users or admins can read subscriptions" on public.customer_subscriptions;
drop policy if exists "Admins insert subscriptions" on public.customer_subscriptions;
drop policy if exists "Admins update subscriptions" on public.customer_subscriptions;
drop policy if exists "Admins delete subscriptions" on public.customer_subscriptions;
create policy "Users or admins can read subscriptions"
  on public.customer_subscriptions for select to authenticated
  using ((select public.is_admin()) or user_id = (select auth.uid()));
create policy "Admins insert subscriptions"
  on public.customer_subscriptions for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admins update subscriptions"
  on public.customer_subscriptions for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins delete subscriptions"
  on public.customer_subscriptions for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Users can delete own dashboard notes" on public.dashboard_notes;
drop policy if exists "Users can insert own dashboard notes" on public.dashboard_notes;
drop policy if exists "Users can read own dashboard notes" on public.dashboard_notes;
create policy "Users can read own dashboard notes"
  on public.dashboard_notes for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can insert own dashboard notes"
  on public.dashboard_notes for insert to authenticated
  with check ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can delete own dashboard notes"
  on public.dashboard_notes for delete to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

drop policy if exists "Users can insert own delivery reviews" on public.delivery_reviews;
drop policy if exists "Admins can read all delivery reviews" on public.delivery_reviews;
drop policy if exists "Users can read own delivery reviews" on public.delivery_reviews;
drop policy if exists "Users can update own delivery reviews" on public.delivery_reviews;
create policy "Users can read own delivery reviews"
  on public.delivery_reviews for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can insert own delivery reviews"
  on public.delivery_reviews for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.service_requests sr
      where sr.id = delivery_reviews.request_id
        and sr.user_id = (select auth.uid())
        and sr.status = 'completed'
    )
  );
create policy "Users can update own delivery reviews"
  on public.delivery_reviews for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Admins can read feedback submissions" on public.feedback_submissions;
create policy "Admins can read feedback submissions"
  on public.feedback_submissions for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins can insert inbox" on public.inbox_messages;
drop policy if exists "Admins can read inbox" on public.inbox_messages;
drop policy if exists "Admins can update inbox" on public.inbox_messages;
create policy "Admins can read inbox"
  on public.inbox_messages for select to authenticated
  using (exists (
    select 1 from public.app_roles
    where user_id = (select auth.uid()) and role = 'admin'
  ));
create policy "Admins can insert inbox"
  on public.inbox_messages for insert to authenticated
  with check (exists (
    select 1 from public.app_roles
    where user_id = (select auth.uid()) and role = 'admin'
  ));
create policy "Admins can update inbox"
  on public.inbox_messages for update to authenticated
  using (exists (
    select 1 from public.app_roles
    where user_id = (select auth.uid()) and role = 'admin'
  ))
  with check (exists (
    select 1 from public.app_roles
    where user_id = (select auth.uid()) and role = 'admin'
  ));

drop policy if exists "login_events_own" on public.login_events;
create policy "login_events_own"
  on public.login_events for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Anonymous can subscribe to newsletter" on public.newsletter_subscriptions;
drop policy if exists "Users can insert own newsletter subscription" on public.newsletter_subscriptions;
drop policy if exists "Users can read own newsletter subscription" on public.newsletter_subscriptions;
drop policy if exists "Users can update own newsletter subscription" on public.newsletter_subscriptions;
create policy "Users can read own newsletter subscription"
  on public.newsletter_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can insert own newsletter subscription"
  on public.newsletter_subscriptions for insert to authenticated
  with check ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can update own newsletter subscription"
  on public.newsletter_subscriptions for update to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()))
  with check ((select auth.uid()) = user_id or (select public.is_admin()));

drop policy if exists "Admins can delete notifications" on public.notification_events;
drop policy if exists "Admins can insert notifications" on public.notification_events;
drop policy if exists "Users can read own notifications" on public.notification_events;
drop policy if exists "Admins can update notifications" on public.notification_events;
create policy "Users can read own notifications"
  on public.notification_events for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Admins can insert notifications"
  on public.notification_events for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admins can update notifications"
  on public.notification_events for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins can delete notifications"
  on public.notification_events for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins can read payment draft cleanup events" on public.payment_draft_cleanup_events;
create policy "Admins can read payment draft cleanup events"
  on public.payment_draft_cleanup_events for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins manage preview submissions" on public.preview_submissions;
drop policy if exists "Owners read own preview submissions" on public.preview_submissions;
drop policy if exists "Owners update own preview submissions" on public.preview_submissions;
drop policy if exists "Owners or admins read preview submissions" on public.preview_submissions;
drop policy if exists "Owners or admins update preview submissions" on public.preview_submissions;
drop policy if exists "Admins insert preview submissions" on public.preview_submissions;
drop policy if exists "Admins delete preview submissions" on public.preview_submissions;
create policy "Owners or admins read preview submissions"
  on public.preview_submissions for select to authenticated
  using (
    (select public.is_admin())
    or user_id = (select auth.uid())
    or lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );
create policy "Owners or admins update preview submissions"
  on public.preview_submissions for update to authenticated
  using (
    (select public.is_admin())
    or user_id = (select auth.uid())
    or lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  )
  with check (
    (select public.is_admin())
    or user_id = (select auth.uid())
    or lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  );
create policy "Admins insert preview submissions"
  on public.preview_submissions for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admins delete preview submissions"
  on public.preview_submissions for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Users can insert their own profile" on public.profiles;
drop policy if exists "Users can read their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can read their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id or (select public.is_admin()));
create policy "Users can insert their own profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id or (select public.is_admin()))
  with check ((select auth.uid()) = id or (select public.is_admin()));

drop policy if exists "User can submit own projects" on public.projects;
drop policy if exists "User can view their own projects" on public.projects;
create policy "User can view their own projects"
  on public.projects for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "User can submit own projects"
  on public.projects for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own referral codes" on public.referral_codes;
drop policy if exists "Users can view own referral codes" on public.referral_codes;
create policy "Users can view own referral codes"
  on public.referral_codes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can insert own referral codes"
  on public.referral_codes for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can view referral uses for own codes" on public.referral_uses;
create policy "Users can view referral uses for own codes"
  on public.referral_uses for select to authenticated
  using (exists (
    select 1 from public.referral_codes
    where referral_codes.id = referral_uses.referral_code_id
      and referral_codes.user_id = (select auth.uid())
  ));

drop policy if exists "Users can create own service requests" on public.service_requests;
drop policy if exists "Users can read own service requests" on public.service_requests;
drop policy if exists "Users can update own service requests" on public.service_requests;
create policy "Users can read own service requests"
  on public.service_requests for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can create own service requests"
  on public.service_requests for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update own service requests"
  on public.service_requests for update to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()))
  with check ((select auth.uid()) = user_id or (select public.is_admin()));

drop policy if exists "Admins manage plans" on public.subscription_plans;
drop policy if exists "Plans readable to authenticated" on public.subscription_plans;
drop policy if exists "Admins insert plans" on public.subscription_plans;
drop policy if exists "Admins update plans" on public.subscription_plans;
drop policy if exists "Admins delete plans" on public.subscription_plans;
create policy "Plans readable to authenticated"
  on public.subscription_plans for select to authenticated
  using (true);
create policy "Admins insert plans"
  on public.subscription_plans for insert to authenticated
  with check ((select public.is_admin()));
create policy "Admins update plans"
  on public.subscription_plans for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Admins delete plans"
  on public.subscription_plans for delete to authenticated
  using ((select public.is_admin()));

drop policy if exists "Users can insert own subscription preferences" on public.subscription_preferences;
drop policy if exists "Users can read own subscription preferences" on public.subscription_preferences;
drop policy if exists "Users can update own subscription preferences" on public.subscription_preferences;
create policy "Users can read own subscription preferences"
  on public.subscription_preferences for select to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can insert own subscription preferences"
  on public.subscription_preferences for insert to authenticated
  with check ((select auth.uid()) = user_id or (select public.is_admin()));
create policy "Users can update own subscription preferences"
  on public.subscription_preferences for update to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()))
  with check ((select auth.uid()) = user_id or (select public.is_admin()));

-- Public previews bucket: allow download/signed URL, not directory listing.
drop policy if exists "Public can read delivered previews" on storage.objects;
create policy "Public can read delivered previews"
  on storage.objects
  for select
  to anon, authenticated
  using (
    bucket_id = 'previews'
    and storage.allow_any_operation(array[
      'object.get_authenticated_info',
      'object.get_authenticated'
    ])
  );

notify pgrst, 'reload schema';
