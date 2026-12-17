-- Run once on a database set up before reporting, blocking and the assistant switch were added.

-- Reports: one per member per post. Written by the server only.
alter table public.posts add column reviewed boolean not null default false;
create table public.reports (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id) on delete cascade,
  reporter_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);
alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;

-- Blocks: each member's own list of people whose posts they don't want to see.
create table public.blocks (
  user_id uuid not null references auth.users on delete cascade,
  blocked_id uuid not null references auth.users on delete cascade,
  blocked_username text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, blocked_id)
);
alter table public.blocks enable row level security;
create policy "own blocks" on public.blocks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, delete on public.blocks to authenticated;

-- The AI assistant tab stays hidden until the owner switches it on.
alter table public.settings add column assistant_enabled boolean not null default false;
create or replace function public.app_flags() returns json language sql stable security definer set search_path = public as
  $$ select json_build_object(
       'free_access', (select free_access from settings where id = 1),
       'assistant_enabled', (select assistant_enabled from settings where id = 1)) $$;
