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
