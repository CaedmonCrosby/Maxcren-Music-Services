-- Preferred 2FA challenge order at sign-in. Login uses the first method
-- that is actually enabled on the account.

alter table public.profiles
  add column if not exists mfa_method_priority text[] not null default array['passkey','totp','email']::text[];
