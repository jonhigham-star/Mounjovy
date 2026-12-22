-- Forum topics: a member gives a topic a title, and everyone chats inside it.
-- A post with no parent_id is a topic (its body is the first message). A post with a parent_id is a message in it.
alter table public.posts add column if not exists title text check (char_length(title) between 1 and 80);
