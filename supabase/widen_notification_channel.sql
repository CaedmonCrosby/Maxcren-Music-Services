-- Migration: widen notification_events.channel to also allow 'feedback'
-- Run in Supabase SQL Editor

alter table public.notification_events
  drop constraint if exists notification_events_channel_check;

alter table public.notification_events
  add constraint notification_events_channel_check
  check (channel in ('email', 'portal', 'feedback'));
