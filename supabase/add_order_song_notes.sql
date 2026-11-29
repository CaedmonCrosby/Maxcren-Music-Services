-- Optional note from the order-confirmed page, one per paid checkout.
-- Written only by the submit-order-note edge function (service role).
-- Safe to re-run.

create table if not exists public.order_song_notes (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  checkout_session_id text not null,
  request_id bigint,
  customer_email text,
  message text not null,
  constraint order_song_notes_session_len check (char_length(checkout_session_id) between 8 and 255),
  constraint order_song_notes_message_len check (char_length(message) between 1 and 2000),
  constraint order_song_notes_email_len check (customer_email is null or char_length(customer_email) <= 320)
);

create unique index if not exists order_song_notes_checkout_session_id_uidx
  on public.order_song_notes (checkout_session_id);

create index if not exists order_song_notes_created_at_idx
  on public.order_song_notes (created_at desc);

alter table public.order_song_notes enable row level security;
alter table public.order_song_notes force row level security;

revoke all on table public.order_song_notes from public, anon, authenticated;
grant select, insert, update, delete on table public.order_song_notes to service_role;
grant usage, select on sequence public.order_song_notes_id_seq to service_role;
grant select on table public.order_song_notes to authenticated;

drop policy if exists "Admins can read order song notes" on public.order_song_notes;
create policy "Admins can read order song notes"
  on public.order_song_notes
  for select
  to authenticated
  using (public.is_admin());
