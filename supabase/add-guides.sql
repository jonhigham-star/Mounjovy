-- Run once on a database set up before the single guides list was added.
-- Guide videos: one list shown to every member on the Guides tab, managed from the admin page.
create table if not exists public.guides (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 120),
  youtube text not null check (youtube ~ '^[A-Za-z0-9_-]{11}$'),
  created_at timestamptz not null default now()
);
alter table public.guides enable row level security;
drop policy if exists "members read guides" on public.guides;
create policy "members read guides" on public.guides for select to authenticated using (true);
revoke insert, update, delete on public.guides from anon, authenticated;
grant select on public.guides to authenticated;
-- Carry over any videos saved under the old per-dose layout.
insert into public.guides (title, youtube)
  select drug || ' ' || dose || ' pen guide', youtube from public.videos
  where not exists (select 1 from public.guides);
