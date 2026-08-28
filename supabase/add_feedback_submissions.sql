create table if not exists public.feedback_submissions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('issue', 'idea')),
  source text,
  page text,
  url text,
  title text,
  message text not null,
  report_context jsonb not null default '{}'::jsonb,
  user_id uuid references auth.users(id) on delete set null,
  user_email text,
  user_agent text,
  browser_language text
);

create index if not exists feedback_submissions_created_at_idx
  on public.feedback_submissions (created_at desc);

create index if not exists feedback_submissions_kind_idx
  on public.feedback_submissions (kind);

alter table public.feedback_submissions enable row level security;

drop policy if exists "Admins can read feedback submissions" on public.feedback_submissions;
create policy "Admins can read feedback submissions"
  on public.feedback_submissions
  for select
  using (public.is_admin());
