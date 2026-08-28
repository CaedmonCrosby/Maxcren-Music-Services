-- Grant admin role to a user after they sign up
-- Replace with real user UUID from auth.users

update public.app_roles
set role = 'admin'
where user_id = '00000000-0000-0000-0000-000000000000';
