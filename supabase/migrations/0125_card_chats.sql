-- 0125 · Card conversations in the messenger: a card's comments are its conversation, so nothing is stored twice.
--   The messenger lists the cards the person takes part in, with the last comment and the unread count.

create table public.tm_comment_reads (
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id  uuid not null references public.tm_items(id) on delete cascade,
  org_id   uuid not null default public.current_org() references public.organizations(id),
  read_at  timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.tm_comment_reads enable row level security;
create policy org_wall on public.tm_comment_reads as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy own on public.tm_comment_reads for all to authenticated
  using (user_id = (select auth.uid()) and is_active()) with check (user_id = (select auth.uid()) and is_active() and tm_item_visible(item_id));
create index if not exists tm_comments_time on public.tm_comments(created_at desc);
create index if not exists tm_comments_author on public.tm_comments(author_id, item_id);

/* Cards the signed-in person takes part in (assignee, reporter, related, co-assignee, watcher, writer) that have comments, latest first.
   Like the channels, a conversation never opened counts only the last 2 days as unread. */
create or replace function public.tm_card_chats(p_limit int default 30) returns table (
  id uuid, key text, title text, last_at timestamptz, last_body text, last_author uuid, unread bigint)
language sql stable security definer set search_path = public as $$
  with ids as (                                       -- small sets first, so the visibility rule runs on few rows
    select id from tm_items where assignee_id = auth.uid() or reporter_id = auth.uid() or related_ids @> array[auth.uid()]
    union select item_id from tm_item_assignees where user_id = auth.uid()
    union select item_id from tm_watchers where user_id = auth.uid()
    union select item_id from tm_comments where author_id = auth.uid()
  ), talked as materialized (select i from ids join tm_items i on i.id = ids.id where i.org_id = current_org() and i.archived_at is null and exists (select 1 from tm_comments c where c.item_id = i.id)
  ), mine as (select (i).id, (i).key, (i).title from talked where is_active() and tm_can_see(i))
  select m.id, m.key, m.title, l.created_at, l.body, l.author_id,
    (select count(*) from tm_comments c where c.item_id = m.id and c.author_id is distinct from auth.uid() and c.created_at > coalesce(r.read_at, now() - interval '2 days'))
  from mine m
  join lateral (select c.created_at, c.body, c.author_id from tm_comments c where c.item_id = m.id order by c.created_at desc limit 1) l on true
  left join tm_comment_reads r on r.item_id = m.id and r.user_id = auth.uid()
  order by l.created_at desc limit least(greatest(coalesce(p_limit, 30), 1), 200) $$;
revoke all on function public.tm_card_chats(int) from public, anon;
grant execute on function public.tm_card_chats(int) to authenticated;

-- Menu badge: channels and card conversations together.
create or replace function public.msg_unread() returns bigint
language sql stable security invoker set search_path = public as $$
  select (select count(*) from msg_messages m
    join msg_channels c on c.id = m.channel_id
    left join msg_reads r on r.channel_id = c.id and r.user_id = (select auth.uid())
    where m.created_at <= now() and m.created_at > coalesce(r.read_at, now() - interval '2 days') and m.author_user_id is distinct from (select auth.uid())
      and (c.kind <> 'direct' or c.created_by = (select auth.uid()) or exists (select 1 from msg_members x where x.channel_id = c.id and x.user_id = (select auth.uid()))))
    + (select coalesce(sum(unread), 0)::bigint from tm_card_chats(30)) $$;

insert into ops.schema_versions(version) values ('0125_card_chats') on conflict do nothing;
