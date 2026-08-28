-- Shared abuse caps for public Edge Functions (service_role only).

create table if not exists public.edge_rate_limits (
  bucket text not null,
  subject text not null,
  window_started_at timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, subject)
);

alter table public.edge_rate_limits enable row level security;

create or replace function public.claim_edge_rate_limit(
  p_bucket text,
  p_subject text,
  p_max integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.edge_rate_limits;
  now_ts timestamptz := clock_timestamp();
  allowed boolean;
  retry_after integer := 0;
  win integer;
  cap integer;
begin
  if p_bucket is null or length(p_bucket) < 1 or length(p_bucket) > 80 then
    raise exception 'invalid bucket';
  end if;
  if p_subject is null or length(p_subject) < 1 or length(p_subject) > 320 then
    raise exception 'invalid subject';
  end if;

  cap := greatest(1, least(coalesce(p_max, 1), 1000));
  win := greatest(10, least(coalesce(p_window_seconds, 60), 86400));

  insert into public.edge_rate_limits as erl (bucket, subject, window_started_at, hits)
  values (p_bucket, p_subject, now_ts, 1)
  on conflict (bucket, subject) do update
  set
    window_started_at = case
      when erl.window_started_at + (win * interval '1 second') <= now_ts then now_ts
      else erl.window_started_at
    end,
    hits = case
      when erl.window_started_at + (win * interval '1 second') <= now_ts then 1
      else erl.hits + 1
    end
  returning * into rec;

  allowed := rec.hits <= cap;
  if not allowed then
    retry_after := greatest(
      1,
      ceil(extract(epoch from (rec.window_started_at + (win * interval '1 second') - now_ts)))
    );
  end if;

  return jsonb_build_object(
    'allowed', allowed,
    'hits', rec.hits,
    'retry_after', retry_after
  );
end;
$$;

revoke all on function public.claim_edge_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_edge_rate_limit(text, text, integer, integer) to service_role;
