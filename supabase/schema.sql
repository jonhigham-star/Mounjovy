-- Mounjovy database. Paste this whole file into the Supabase SQL editor and run it once.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  drug text,
  dose text,
  subscribed boolean not null default false,
  approved boolean not null default true,
  is_owner boolean not null default false,
  stripe_customer text,
  created_at timestamptz not null default now()
);

create table public.logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  taken_at timestamptz not null default now(),
  dose text not null,
  site text not null
);

create table public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  username text not null,
  drug text not null,
  topic text not null default 'general',
  body text not null check (char_length(body) <= 1000),
  status text not null check (status in ('ok','hold','flag','removed')),
  reason text,
  created_at timestamptz not null default now()
);
create index posts_feed on public.posts (topic, status, created_at desc);

-- One row of app settings, changed from the admin page. Only the server can read or write it.
create table public.settings (
  id int primary key default 1 check (id = 1),
  require_approval boolean not null default false
);
insert into public.settings (id) values (1);
alter table public.settings enable row level security;

-- Guide videos per medicine and dose, managed from the admin page. Free for all signed-in members.
create table public.videos (
  drug text not null,
  dose text not null,
  youtube text not null check (youtube ~ '^[A-Za-z0-9_-]{11}$'),
  primary key (drug, dose)
);
alter table public.videos enable row level security;
create policy "members read videos" on public.videos for select to authenticated using (true);
revoke insert, update, delete on public.videos from anon, authenticated;

-- A profile is created automatically when someone signs up, using the username they chose.
-- If "new members need approval" is on, they start unapproved.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, approved)
  values (new.id, new.raw_user_meta_data->>'username', not (select require_approval from public.settings where id = 1));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create function public.is_subscribed() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select subscribed and approved from profiles where id = auth.uid()), false) $$;
create function public.is_owner() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select is_owner from profiles where id = auth.uid()), false) $$;

alter table public.profiles enable row level security;
alter table public.logs enable row level security;
alter table public.posts enable row level security;

-- Profiles: people see and edit only their own, and can never change subscribed or is_owner.
create policy "own profile read" on public.profiles for select using (id = auth.uid());
create policy "own profile update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (username, drug, dose) on public.profiles to authenticated;

-- Logs: private to each person.
create policy "own logs" on public.logs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Posts: subscribers read approved posts; the owner reads everything and can approve or remove.
-- New posts are only ever written by the server after the AI check, never from the app directly.
create policy "subscribers read approved" on public.posts for select using (status = 'ok' and public.is_subscribed());
create policy "owner reads all" on public.posts for select using (public.is_owner());
create policy "owner moderates" on public.posts for update using (public.is_owner()) with check (public.is_owner());
revoke insert, delete on public.posts from anon, authenticated;
revoke update on public.posts from anon, authenticated;
grant update (status) on public.posts to authenticated;

-- After you have signed up in the app, make yourself the owner (swap in your username):
-- update public.profiles set is_owner = true, subscribed = true, approved = true where username = 'your_username';

-- Forum threads: a post with a parent_id is a reply inside that post.
alter table public.posts add column parent_id bigint references public.posts(id) on delete cascade;
create index posts_thread on public.posts (parent_id, created_at);

-- Launch switch: while free_access is on, the forum and assistant are open to every approved member.
alter table public.settings add column free_access boolean not null default true;
create or replace function public.is_subscribed() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select (subscribed or (select free_access from settings where id = 1)) and approved from profiles where id = auth.uid()), false) $$;
create function public.app_flags() returns json language sql stable security definer set search_path = public as
  $$ select json_build_object('free_access', (select free_access from settings where id = 1)) $$;

-- Progress check-ins: weight and side effects, private to each person.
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

-- Reporting, blocking and the assistant switch.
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
revoke all on public.settings from anon, authenticated;
revoke all on public.logs, public.checkins, public.blocks, public.posts, public.profiles, public.guides, public.videos, public.reports from anon;

-- AI assistant: members' permission to use the AI, and a daily question limit.
-- Only the number of questions is stored, never the questions.
alter table public.profiles add column if not exists ai_chat_at timestamptz;
alter table public.profiles add column if not exists ai_forum_at timestamptz;
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  used int not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
create or replace function public.ai_take(member uuid, daily int) returns boolean language plpgsql security definer set search_path = public as $$
declare n int; today date := (now() at time zone 'Europe/London')::date;
begin
  insert into ai_usage as u (user_id, day, used) values (member, today, 1)
    on conflict (user_id, day) do update set used = u.used + 1 where u.used < daily
    returning used into n;
  return n is not null;
end $$;
revoke all on function public.ai_take(uuid, int) from public, anon, authenticated;
grant execute on function public.ai_take(uuid, int) to service_role;

-- Phone notifications: replies to a post you started, and new guide videos.
-- One row per phone that has switched them on. Only the server can read or write it.
create table if not exists public.push_devices (
  token text primary key check (token ~ '^[0-9a-f]{64,200}$'),
  user_id uuid not null references public.profiles(id) on delete cascade,
  replies boolean not null default false,
  videos boolean not null default false,
  sandbox boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_user on public.push_devices (user_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;

-- Each reply is announced once at most, however many times it is held and approved.
alter table public.posts add column if not exists notified boolean not null default false;
update public.posts set notified = true where status = 'ok';

-- Forum topics: a member gives a topic a title, and everyone chats inside it.
-- A post with no parent_id is a topic (its body is the first message). A post with a parent_id is a message in it.
alter table public.posts add column if not exists title text check (char_length(title) between 1 and 80);
