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
