-- Daily 12-month retention for first-party visit events.
-- Safe to re-run. Touches only public.site_events.
-- Schedule is 08:00 UTC (3:00 AM ET during EST, 4:00 AM ET during EDT).

create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.unschedule(jobid)
from cron.job
where jobname = 'site-events-retention';

select cron.schedule(
  'site-events-retention',
  '0 8 * * *',
  $cmd$delete from public.site_events where created_at < now() - interval '12 months'$cmd$
);
