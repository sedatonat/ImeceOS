-- 0124 · My to-dos (structure of the owner's Taakkul app): personal lists and list groups, My Day, Important, Planned, steps, reminder,
--   repeat, 30-day trash. Cards assigned to the person appear in the same panes; tm_item_marks keeps the person's own marks on a card.
--   Personal: only the owner reads or writes these rows, administrators included.

create table public.tm_todo_lists (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null default 'list' check (kind in ('list', 'group')),
  group_id   uuid references public.tm_todo_lists(id) on delete set null,
  name       text not null check (length(btrim(name)) between 1 and 80),
  sort       double precision not null default extract(epoch from now()),
  created_at timestamptz not null default now()
);
create index tm_todo_lists_owner on public.tm_todo_lists(owner_id, org_id);

create table public.tm_todos (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  list_id     uuid references public.tm_todo_lists(id) on delete set null,
  title       text not null check (length(btrim(title)) between 1 and 500),
  note        text,
  status      text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  important   boolean not null default false,
  my_day      date,                                  -- in My Day only on this date
  due_date    date,
  remind_at   timestamptz,
  reminded_at timestamptz,
  repeat      text not null default 'none' check (repeat in ('none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly')),
  steps       jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),   -- [{ "t": text, "d": done }]
  sort        double precision,                      -- hand-made order; null = never dragged
  source_link text check (source_link is null or source_link like '/app/%'),        -- the page it was added from
  item_key    text,                                  -- the card it was turned into
  done_at     timestamptz,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index tm_todos_owner on public.tm_todos(owner_id, org_id) where deleted_at is null;
create index tm_todos_remind on public.tm_todos(remind_at) where remind_at is not null and reminded_at is null;

create table public.tm_item_marks (
  user_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id   uuid not null references public.tm_items(id) on delete cascade,
  org_id    uuid not null default public.current_org() references public.organizations(id),
  my_day    date,
  important boolean not null default false,
  list_id   uuid references public.tm_todo_lists(id) on delete set null,
  sort      double precision,
  primary key (user_id, item_id)
);

/* A list or group a row points at must be the same person's. */
create or replace function public.tm_my_list(p_list uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_list is null or exists (select 1 from tm_todo_lists where id = p_list and owner_id = auth.uid() and kind = p_kind and org_id = current_org()) $$;
revoke all on function public.tm_my_list(uuid, text) from public, anon;
grant execute on function public.tm_my_list(uuid, text) to authenticated;

do $$ declare t text; begin
  foreach t in array array['tm_todo_lists', 'tm_todos', 'tm_item_marks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;
create policy own on public.tm_todo_lists for all to authenticated using (owner_id = (select auth.uid()) and is_active())
  with check (owner_id = (select auth.uid()) and is_active() and (group_id is null or (kind = 'list' and tm_my_list(group_id, 'group'))));
create policy own on public.tm_todos for all to authenticated using (owner_id = (select auth.uid()) and is_active())
  with check (owner_id = (select auth.uid()) and is_active() and tm_my_list(list_id, 'list'));
create policy own on public.tm_item_marks for all to authenticated using (user_id = (select auth.uid()) and is_active())
  with check (user_id = (select auth.uid()) and is_active() and tm_my_list(list_id, 'list') and tm_item_visible(item_id));

create or replace function public.tm_todo_next(d date, rule text) returns date language sql immutable set search_path = public as $$
  select case rule
    when 'daily' then d + 1
    when 'weekdays' then d + case extract(isodow from d)::int when 5 then 3 when 6 then 2 else 1 end
    when 'weekly' then d + 7
    when 'monthly' then (d + interval '1 month')::date
    when 'yearly' then (d + interval '1 year')::date end $$;

/* Finishing a repeating to-do moves its date on and starts it again; any other one is closed and leaves My Day. */
create or replace function public.tm_todo_guard() returns trigger
language plpgsql set search_path = public as $$
declare v_next date; v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
  new.updated_at := now();
  if new.repeat <> 'none' and new.due_date is null then new.due_date := v_today; end if;
  if tg_op = 'UPDATE' then
    if new.remind_at is distinct from old.remind_at then new.reminded_at := null; end if;
    if new.status = 'done' and old.status <> 'done' and new.repeat <> 'none' then
      v_next := tm_todo_next(new.due_date, new.repeat);
      while v_next < v_today loop v_next := tm_todo_next(v_next, new.repeat); end loop;
      if new.remind_at is not null then new.remind_at := new.remind_at + make_interval(days => v_next - new.due_date); new.reminded_at := null; end if;
      new.due_date := v_next; new.status := 'todo'; new.my_day := null;
      new.steps := (select coalesce(jsonb_agg(s || '{"d": false}'), '[]') from jsonb_array_elements(new.steps) s);
    end if;
  end if;
  if new.status = 'done' then new.done_at := coalesce(new.done_at, now()); new.my_day := null; else new.done_at := null; end if;
  return new;
end $$;
create trigger tm_todo_guard before insert or update on public.tm_todos for each row execute function public.tm_todo_guard();

/* Turns a to-do into a card in a space: note, date and steps go with it; the to-do goes to the trash and the card keeps its place in the person's lists. */
create or replace function public.tm_todo_to_card(p_todo uuid, p_space uuid) returns text
language plpgsql security invoker set search_path = public as $$
declare t tm_todos; v_id uuid; v_key text;
begin
  select * into t from tm_todos where id = p_todo and owner_id = auth.uid() and deleted_at is null;
  if t.id is null then raise exception 'Not found'; end if;
  insert into tm_items (space_id, type_code, title, description, status, priority, assignee_id, reporter_id, due_date)
    values (p_space, 'TSK', t.title, t.note, 'TODO', case when t.important then 'high' else 'normal' end, auth.uid(), auth.uid(), coalesce(t.due_date, (now() at time zone 'Europe/Istanbul')::date))
    returning id, key into v_id, v_key;
  insert into tm_checklist (item_id, text, sort, done) select v_id, s ->> 't', o - 1, coalesce((s ->> 'd')::boolean, false) from jsonb_array_elements(t.steps) with ordinality u(s, o);
  insert into tm_item_marks (item_id, my_day, important, list_id, sort) values (v_id, t.my_day, t.important, t.list_id, t.sort);
  update tm_todos set item_key = v_key, deleted_at = now() where id = t.id;
  return v_key;
end $$;
revoke all on function public.tm_todo_to_card(uuid, uuid) from public, anon;
grant execute on function public.tm_todo_to_card(uuid, uuid) to authenticated;

/* Every 5 minutes: due reminders become notifications; the trash is emptied after 30 days. */
create or replace function public.tm_run_todos() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with r as (update tm_todos set reminded_at = now() where remind_at <= now() and reminded_at is null and deleted_at is null and status <> 'done' returning id, owner_id, title, remind_at)
  insert into notifications (user_id, event, title, body, link, dedupe_key)
    select owner_id, 'task_due', 'Reminder: ' || title, null, '/app/tasks/my?id=' || id, 'todo-' || id || '-' || extract(epoch from remind_at)::bigint from r on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  delete from tm_todos where deleted_at < now() - interval '30 days';
  return n;
end $$;
revoke all on function public.tm_run_todos(), public.tm_todo_guard() from public, anon, authenticated;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'tm-todos';
    perform cron.schedule('tm-todos', '*/5 * * * *', 'select public.tm_run_todos()');
  end if;
end $$;

insert into ops.schema_versions(version) values ('0124_my_todos') on conflict do nothing;
