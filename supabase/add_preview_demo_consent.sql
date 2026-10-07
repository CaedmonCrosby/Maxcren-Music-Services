-- Optional demo-consent on free preview submissions (issue #6)
alter table public.preview_submissions
  add column if not exists demo_consent boolean not null default false;
