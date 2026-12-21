-- 0114: in-company messenger (Telegram-like) and position codes.
--   · One company-wide channel and one channel per organisation unit (department, company, branch), created on demand.
--   · Group and direct conversations between users.
--   · Messages are written either by a user (author_user_id = auth.uid()) or, for demo staff without an account,
--     by an employee record (author_employee_id; only the service role writes these, e.g. the daily demo chat job).
--   · Open culture: every member of the organisation reads company, unit and group channels; direct conversations
--     are read only by their members.
-- Messages are English with a PREFIX: ; Turkish in src/locales/tr/messenger.ts.

-- ═════════════ Position code on the employee card ═════════════
alter table public.hr_employees add column if not exists position_code text;
create unique index if not exists hr_employees_position_code on public.hr_employees(org_id, position_code) where position_code is not null;

-- ═════════════ Tables ═════════════
create table public.msg_channels (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  kind        text not null check (kind in ('company', 'unit', 'group', 'direct')),
  code        text,                                   -- stable short name: 'general', 'unit:<id>'; null for groups and direct chats
  name        text not null check (length(btrim(name)) between 1 and 80),
  unit_id     uuid references public.org_units(id) on delete cascade,
  created_by  uuid references auth.users(id),
  created_at  timestamptz not null default now(),
  last_at     timestamptz not null default now()      -- time of the latest message, for ordering the list
);
alter table public.msg_channels add constraint msg_channels_code unique (org_id, code);  -- null codes (groups, direct chats) never collide
create index msg_channels_org_last on public.msg_channels(org_id, last_at desc);

create table public.msg_members (
  channel_id  uuid not null references public.msg_channels(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  user_id     uuid not null references auth.users(id) on delete cascade,
  added_at    timestamptz not null default now(),
  primary key (channel_id, user_id)
);
create index msg_members_user on public.msg_members(user_id);

create table public.msg_messages (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null default public.current_org() references public.organizations(id),
  channel_id         uuid not null references public.msg_channels(id) on delete cascade,
  author_user_id     uuid references auth.users(id),
  author_employee_id uuid references public.hr_employees(id) on delete set null,
  body               text not null check (length(btrim(body)) between 1 and 4000),
  reply_to           uuid references public.msg_messages(id) on delete set null,
  source             text not null default 'user' check (source in ('user', 'demo')),
  created_at         timestamptz not null default now(),
  edited_at          timestamptz
);
create index msg_messages_channel_time on public.msg_messages(channel_id, created_at desc);

create table public.msg_reads (
  user_id     uuid not null references auth.users(id) on delete cascade,
  channel_id  uuid not null references public.msg_channels(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  read_at     timestamptz not null default now(),
  primary key (user_id, channel_id)
);

-- ═════════════ Access ═════════════
create or replace function public.msg_can_read(p_channel uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from msg_channels c where c.id = p_channel and is_org_member(c.org_id)
    and (c.kind <> 'direct' or c.created_by = auth.uid() or exists (select 1 from msg_members m where m.channel_id = c.id and m.user_id = auth.uid())));
$$;
grant execute on function public.msg_can_read(uuid) to authenticated, service_role;

create or replace function public.msg_is_member(p_channel uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from msg_members m where m.channel_id = p_channel and m.user_id = auth.uid());
$$;
grant execute on function public.msg_is_member(uuid) to authenticated, service_role;

-- Members of a group or direct chat are added by whoever opened it.
create or replace function public.msg_is_creator(p_channel uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from msg_channels c where c.id = p_channel and c.created_by = auth.uid() and c.kind in ('group', 'direct') and is_org_member(c.org_id));
$$;
grant execute on function public.msg_is_creator(uuid) to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['msg_channels', 'msg_members', 'msg_messages', 'msg_reads'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;

-- Policies call definer functions rather than each other's tables, so channel and member rules never loop.
create policy read on public.msg_channels for select to authenticated
  using (is_org_member(org_id) and (kind <> 'direct' or created_by = (select auth.uid()) or msg_is_member(id)));
-- Users open groups and direct chats; company and unit channels come from msg_ensure_channels().
create policy add on public.msg_channels for insert to authenticated
  with check (is_org_member(org_id) and kind in ('group', 'direct') and code is null and created_by = (select auth.uid()));
create policy change on public.msg_channels for update to authenticated
  using (kind = 'group' and created_by = (select auth.uid())) with check (kind = 'group' and created_by = (select auth.uid()));

create policy read on public.msg_members for select to authenticated using (msg_can_read(channel_id));
create policy add on public.msg_members for insert to authenticated with check (msg_is_creator(channel_id));

-- Demo messages are written for the whole working day in the morning; each shows up at its own time.
create policy read on public.msg_messages for select to authenticated using (created_at <= now() and msg_can_read(channel_id));
create policy add on public.msg_messages for insert to authenticated
  with check (author_user_id = (select auth.uid()) and author_employee_id is null and source = 'user' and msg_can_read(channel_id));
create policy change on public.msg_messages for update to authenticated
  using (author_user_id = (select auth.uid())) with check (author_user_id = (select auth.uid()));
create policy remove on public.msg_messages for delete to authenticated using (author_user_id = (select auth.uid()));

create policy own on public.msg_reads for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and msg_can_read(channel_id));

-- A user writes "now": the time and author of a user's message cannot be set by the client; edits keep the original time.
create or replace function public.msg_message_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.created_at := now(); new.edited_at := null; new.source := 'user';
    else
      if new.channel_id <> old.channel_id or new.author_user_id is distinct from old.author_user_id or new.created_at <> old.created_at then
        raise exception 'MSG: only the text of a message can be changed.';
      end if;
      new.edited_at := now();
    end if;
  end if;
  if tg_op = 'INSERT' then
    update msg_channels set last_at = greatest(last_at, least(new.created_at, now())) where id = new.channel_id;
  end if;
  return new;
end $$;
create trigger msg_message_guard before insert or update on public.msg_messages for each row execute function public.msg_message_guard();

-- Company and unit channels, created on demand (idempotent). Unit channels follow the organisation chart.
create or replace function public.msg_ensure_channels() returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if v_org is null or not is_org_member(v_org) then return; end if;
  insert into msg_channels(org_id, kind, code, name)
    values (v_org, 'company', 'general', 'General') on conflict (org_id, code) do nothing;
  insert into msg_channels(org_id, kind, code, name, unit_id)
    select u.org_id, 'unit', 'unit:' || u.id, left(u.name, 80), u.id from org_units u where u.org_id = v_org and u.parent_id is not null
    on conflict (org_id, code) do update set name = excluded.name;
end $$;
revoke all on function public.msg_ensure_channels() from public, anon;
grant execute on function public.msg_ensure_channels() to authenticated, service_role;

-- Who wrote a message: the employee card (demo staff) or the user's profile. Name and title only.
create or replace function public.msg_author(p_employee uuid, p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('name', btrim(coalesce(e.first_name, '') || ' ' || coalesce(e.last_name, '')), 'title', e.title, 'code', e.position_code)
       from hr_employees e where e.id = p_employee),
    (select jsonb_build_object('name', coalesce(nullif(btrim(coalesce(e.first_name, p.first_name, '') || ' ' || coalesce(e.last_name, p.last_name, '')), ''), p.email),
                               'title', coalesce(e.title, p.title), 'code', e.position_code)
       from profiles p left join hr_employees e on e.user_id = p.id and e.end_date is null where p.id = p_user limit 1));
$$;
revoke all on function public.msg_author(uuid, uuid) from public, anon;

-- Channel list with the latest message and the unread count of the signed-in user.
-- Definer, because names come from employee cards the user may not otherwise see; msg_can_read() keeps the wall.
-- A channel the user has never opened counts only the last 2 days as unread, so a new user does not start with thousands.
create or replace function public.msg_inbox() returns table (
  id uuid, kind text, code text, name text, unit_id uuid, last_at timestamptz, unread bigint, last_body text, last_author jsonb)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, c.code, c.name, c.unit_id, coalesce(l.created_at, c.created_at) as last_at,
    (select count(*) from msg_messages m where m.channel_id = c.id and m.created_at <= now()
       and m.created_at > coalesce(r.read_at, now() - interval '2 days')
       and m.author_user_id is distinct from auth.uid()) as unread,
    l.body, msg_author(l.author_employee_id, l.author_user_id)
  from msg_channels c
  left join msg_reads r on r.channel_id = c.id and r.user_id = auth.uid()
  left join lateral (select m.body, m.author_employee_id, m.author_user_id, m.created_at from msg_messages m
    where m.channel_id = c.id and m.created_at <= now() order by m.created_at desc limit 1) l on true
  where c.org_id = current_org() and msg_can_read(c.id)
  order by c.kind = 'company' desc, coalesce(l.created_at, c.created_at) desc;
$$;
revoke all on function public.msg_inbox() from public, anon;
grant execute on function public.msg_inbox() to authenticated, service_role;

-- Messages of one channel, newest first (the screen reverses them), with author name and title.
create or replace function public.msg_thread(p_channel uuid, p_before timestamptz default null, p_limit int default 150) returns table (
  id uuid, body text, created_at timestamptz, edited_at timestamptz, reply_to uuid, source text, mine boolean, author jsonb)
language sql stable security definer set search_path = public as $$
  select m.id, m.body, m.created_at, m.edited_at, m.reply_to, m.source, m.author_user_id = auth.uid(),
    msg_author(m.author_employee_id, m.author_user_id)
  from msg_messages m
  where m.channel_id = p_channel and msg_can_read(p_channel) and m.created_at <= now() and (p_before is null or m.created_at < p_before)
  order by m.created_at desc limit least(greatest(coalesce(p_limit, 150), 1), 500);
$$;
revoke all on function public.msg_thread(uuid, timestamptz, int) from public, anon;
grant execute on function public.msg_thread(uuid, timestamptz, int) to authenticated, service_role;

-- People the user can start a conversation with: active members of the current organisation.
create or replace function public.msg_people() returns table (user_id uuid, name text, title text)
language sql stable security definer set search_path = public as $$
  select m.user_id, msg_author(null, m.user_id)->>'name', msg_author(null, m.user_id)->>'title'
  from org_members m where m.org_id = current_org() and m.status = 'active' and is_org_member(current_org())
  order by 2;
$$;
revoke all on function public.msg_people() from public, anon;
grant execute on function public.msg_people() to authenticated, service_role;

-- Total unread for the menu badge (same rule as msg_inbox).
create or replace function public.msg_unread() returns bigint
language sql stable security invoker set search_path = public as $$
  select count(*) from msg_messages m
  join msg_channels c on c.id = m.channel_id
  left join msg_reads r on r.channel_id = c.id and r.user_id = (select auth.uid())
  where m.created_at <= now() and m.created_at > coalesce(r.read_at, now() - interval '2 days') and m.author_user_id is distinct from (select auth.uid())
    and (c.kind <> 'direct' or c.created_by = (select auth.uid()) or exists (select 1 from msg_members x where x.channel_id = c.id and x.user_id = (select auth.uid())));
$$;
grant execute on function public.msg_unread() to authenticated, service_role;

-- Menu badge for messages in the one-request frame data (0104/0106).
create or replace function public.shell_data() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'uid', (select auth.uid()),
    'org_id', o.id,
    'org', (select jsonb_build_object('name', g.name) from organizations g where g.id = o.id),
    'modules', (select coalesce(jsonb_agg(jsonb_build_object('module', m.module, 'enabled', m.enabled)), '[]') from org_modules m where m.org_id = o.id),
    'sees_price', can_see_price(),
    'user_roles', (select coalesce(jsonb_agg(jsonb_build_object('role_name', r.role_name, 'project_id', r.project_id)), '[]') from user_roles r where r.user_id = (select auth.uid())),
    'module_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_module_perms p),
    'field_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_field_perms p),
    'overrides', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from user_perm_overrides p where p.user_id = (select auth.uid())),
    'my_orgs', (select coalesce(jsonb_agg(m.org_id), '[]') from org_members m where m.user_id = (select auth.uid()) and m.status = 'active' and m.kind = 'member'),
    'org_admin', coalesce(is_org_admin(o.id), false),
    'counts', jsonb_build_object(
      'mrOpen', (select count(*) from mr where status in ('draft', 'waiting', 'approved')),
      'mrWaiting', (select count(*) from mr where status = 'waiting'),
      'poOpen', (select count(*) from po where status in ('draft', 'waiting', 'approved')),
      'rfqOpen', (select count(*) from rfq_r where status = 'open'),
      'pending', (select count(*) from profiles where status = 'pending'),
      'notif', (select count(*) from notifications where read_at is null),
      'dccOpen', (select count(*) from dc_mail_recipients where user_id = (select auth.uid()) and read_at is null),
      'dccTasks', (select count(*) from dc_review_tasks where user_id = (select auth.uid()) and status = 'pending'),
      'msg', msg_unread()))
  from (select current_org() as id) o;
$$;

insert into ops.schema_versions(version) values ('0114_messenger') on conflict do nothing;
