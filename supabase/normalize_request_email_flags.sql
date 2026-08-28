-- Request-level email opt-outs are deprecated.
-- New request notifications are controlled from the profile preference instead.
-- Run this after deploying the runtime changes so legacy rows match the new behavior.

update public.service_requests
set notify_by_email = true
where notify_by_email = false;
