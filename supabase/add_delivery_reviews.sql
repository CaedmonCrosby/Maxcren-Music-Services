-- Post-delivery client review + Net Promoter Score (NPS)
create table if not exists public.delivery_reviews (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  request_id bigint not null references public.service_requests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nps_score smallint not null check (nps_score >= 0 and nps_score <= 10),
  what_worked text not null default '',
  what_to_improve text not null default '',
  unique (request_id)
);

create index if not exists delivery_reviews_user_id_idx
  on public.delivery_reviews (user_id);

create index if not exists delivery_reviews_created_at_idx
  on public.delivery_reviews (created_at desc);

create index if not exists delivery_reviews_nps_score_idx
  on public.delivery_reviews (nps_score);

alter table public.delivery_reviews enable row level security;

drop policy if exists "Users can read own delivery reviews" on public.delivery_reviews;
create policy "Users can read own delivery reviews"
  on public.delivery_reviews
  for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can insert own delivery reviews" on public.delivery_reviews;
create policy "Users can insert own delivery reviews"
  on public.delivery_reviews
  for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.service_requests sr
      where sr.id = request_id
        and sr.user_id = auth.uid()
        and sr.status = 'completed'
    )
  );

drop policy if exists "Users can update own delivery reviews" on public.delivery_reviews;
create policy "Users can update own delivery reviews"
  on public.delivery_reviews
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Admins can read all delivery reviews" on public.delivery_reviews;
create policy "Admins can read all delivery reviews"
  on public.delivery_reviews
  for select
  using (public.is_admin());
