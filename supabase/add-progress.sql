-- Run this once in the Supabase SQL editor on a database set up before progress tracking was added.
-- Until it is run, weights and side effects are kept on each member's own phone; afterwards they move to their account.
create table public.checkins (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  noted_at timestamptz not null default now(),
  weight_kg numeric(5,1) check (weight_kg between 30 and 300),
  effects text[] not null default '{}'
);
create index checkins_mine on public.checkins (user_id, noted_at desc);
alter table public.checkins enable row level security;
create policy "own checkins" on public.checkins for all using (user_id = auth.uid()) with check (user_id = auth.uid());
