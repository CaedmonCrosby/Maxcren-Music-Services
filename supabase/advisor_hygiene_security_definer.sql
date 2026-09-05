-- Silence INFO "RLS enabled, no policy" on service-role-only tables
-- by stating there is no client access. RLS still blocks anon/authenticated.

drop policy if exists "No client access to edge_rate_limits" on public.edge_rate_limits;
create policy "No client access to edge_rate_limits"
  on public.edge_rate_limits
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to email_mfa_approvals" on public.email_mfa_approvals;
create policy "No client access to email_mfa_approvals"
  on public.email_mfa_approvals
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to email_mfa_challenges" on public.email_mfa_challenges;
create policy "No client access to email_mfa_challenges"
  on public.email_mfa_challenges
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to email_mfa_sends" on public.email_mfa_sends;
create policy "No client access to email_mfa_sends"
  on public.email_mfa_sends
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to mfa_trusted_devices" on public.mfa_trusted_devices;
create policy "No client access to mfa_trusted_devices"
  on public.mfa_trusted_devices
  for all
  to anon, authenticated
  using (false)
  with check (false);

-- Trigger-only: clients must not call this over PostgREST.
revoke all on function public.notify_showcase_consent() from public, anon, authenticated;

-- Guests never need this RPC.
revoke all on function public.email_mfa_session_ok() from public, anon;
grant execute on function public.email_mfa_session_ok() to authenticated;

revoke all on function public.mfa_device_ok(text) from public, anon;
revoke all on function public.trust_mfa_device(text, integer) from public, anon;
revoke all on function public.revoke_mfa_devices() from public, anon;
grant execute on function public.mfa_device_ok(text) to authenticated;
grant execute on function public.trust_mfa_device(text, integer) to authenticated;
grant execute on function public.revoke_mfa_devices() to authenticated;

drop policy if exists "No client access to passkey_mfa_credentials" on public.passkey_mfa_credentials;
create policy "No client access to passkey_mfa_credentials"
  on public.passkey_mfa_credentials
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to passkey_mfa_challenges" on public.passkey_mfa_challenges;
create policy "No client access to passkey_mfa_challenges"
  on public.passkey_mfa_challenges
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "No client access to passkey_mfa_approvals" on public.passkey_mfa_approvals;
create policy "No client access to passkey_mfa_approvals"
  on public.passkey_mfa_approvals
  for all
  to anon, authenticated
  using (false)
  with check (false);

revoke all on function public.passkey_mfa_session_ok() from public, anon;
grant execute on function public.passkey_mfa_session_ok() to authenticated;
