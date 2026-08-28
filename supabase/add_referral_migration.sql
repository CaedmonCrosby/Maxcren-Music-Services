-- Referral Program Migration
-- Run this in Supabase SQL Editor to add referral tracking tables and update profiles.

-- Create referral_codes table
create table if not exists public.referral_codes (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  code text unique not null,
  created_at timestamptz default now() not null
);

-- Create referral_uses table
create table if not exists public.referral_uses (
  id uuid default gen_random_uuid() primary key,
  referral_code_id uuid references public.referral_codes(id) on delete cascade not null,
  referred_user_id uuid references auth.users(id) on delete cascade not null,
  used_at timestamptz default now() not null,
  status text default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  unique(referral_code_id, referred_user_id)
);

-- Add columns to profiles table if they don't exist
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'referrer_id') then
    alter table public.profiles add column referrer_id uuid references auth.users(id);
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'referral_count') then
    alter table public.profiles add column referral_count integer default 0;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'earned_credits') then
    alter table public.profiles add column earned_credits numeric(10,2) default 0.00;
  end if;
end $$;

-- Create index on referral code for fast lookups
create index if not exists idx_referral_codes_code on public.referral_codes(code);

-- Enable RLS
alter table public.referral_codes enable row level security;
alter table public.referral_uses enable row level security;

-- RLS Policies
-- Users can view their own referral codes
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'referral_codes'
      and policyname = 'Users can view own referral codes'
  ) then
    create policy "Users can view own referral codes" on public.referral_codes
      for select using (auth.uid() = user_id);
  end if;
end $$;

-- Users can insert their own referral codes
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'referral_codes'
      and policyname = 'Users can insert own referral codes'
  ) then
    create policy "Users can insert own referral codes" on public.referral_codes
      for insert with check (auth.uid() = user_id);
  end if;
end $$;

-- Users can view referral uses for their codes
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'referral_uses'
      and policyname = 'Users can view referral uses for own codes'
  ) then
    create policy "Users can view referral uses for own codes" on public.referral_uses
      for select using (
        exists (
          select 1 from public.referral_codes
          where id = referral_uses.referral_code_id
          and user_id = auth.uid()
        )
      );
  end if;
end $$;

-- Function to generate unique referral code
create or replace function generate_referral_code()
returns text as $$
declare
  new_code text;
begin
  loop
    new_code := upper(substring(md5(random()::text) from 1 for 8));
    if not exists (select 1 from public.referral_codes where code = new_code) then
      return new_code;
    end if;
  end loop;
end;
$$ language plpgsql;

-- Function to process commission when referred user completes first service
do $$
begin
  if to_regprocedure('public.process_referral_commission(uuid,numeric)') is null then
    execute $migration$
      create function public.process_referral_commission(referred_user_id uuid, service_amount numeric)
      returns numeric
      language plpgsql
      security definer
      as $function$
      declare
        referrer_id uuid;
        commission_amount numeric(10,2);
      begin
        select profiles.referrer_id into referrer_id
        from public.profiles
        where id = referred_user_id;

        if referrer_id is null or coalesce(service_amount, 0) <= 0 then
          return 0;
        end if;

        commission_amount := round((service_amount * 0.20)::numeric, 2);

        update public.profiles
        set earned_credits = round(coalesce(earned_credits, 0) + commission_amount, 2)
        where id = referrer_id;

        update public.referral_uses
        set status = 'completed'
        where referred_user_id = process_referral_commission.referred_user_id
          and status = 'pending';

        return commission_amount;
      end;
      $function$;
    $migration$;
  end if;
end $$;
