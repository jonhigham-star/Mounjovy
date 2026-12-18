-- Defence in depth: signed-out visitors get no table access at all, and nobody but the server can touch settings.
-- Row-level security already blocks these; this removes the underlying permission as well.
revoke all on public.settings from anon, authenticated;
revoke all on public.logs, public.checkins, public.blocks, public.posts, public.profiles, public.guides, public.videos, public.reports from anon;
