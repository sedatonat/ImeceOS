-- "Why can't I do this?": which permission an action needs, why it is closed, who has it, and a request to the people who give permissions.
create table public.permission_requests (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  permission  text not null references public.permissions(key) on delete cascade,
  note        text check (length(note) <= 500),
  status      text not null default 'open' check (status in ('open', 'given', 'refused')),
  created_at  timestamptz not null default now(),
  decided_by  uuid references auth.users(id) on delete set null,
  decided_at  timestamptz,
  answer      text check (length(answer) <= 500)
);
create unique index permission_requests_one on public.permission_requests(org_id, user_id, permission) where status = 'open';
create index permission_requests_org on public.permission_requests(org_id, status, created_at desc);
create index permission_requests_user on public.permission_requests(user_id);
create index permission_requests_permission on public.permission_requests(permission);
create index permission_requests_decided_by on public.permission_requests(decided_by);
alter table public.permission_requests enable row level security;
revoke all on public.permission_requests from anon;
revoke insert, update, delete on public.permission_requests from authenticated;      -- written only by the functions below
create policy org_wall on public.permission_requests as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.permission_requests as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
create policy read on public.permission_requests for select to authenticated using (user_id = (select auth.uid()) or public.has_perm(org_id, 'core.access.manage'));

-- Every action of the given modules for the signed-in person: open or closed, and why.
create or replace function public.why_list(p_modules text[]) returns table(key text, module text, name_en text, name_tr text, allowed boolean, reason text, detail text)
language sql stable security definer set search_path = public as $$
  select p.key, p.module, p.name_en, p.name_tr, d.allowed, d.reason, d.detail
    from permissions p cross join lateral _decide(auth.uid(), current_org(), p.key, null, null) d
    where auth.uid() is not null and not p.retired and p.module = any(p_modules) order by p.module, d.allowed, p.name_en;
$$;

-- One action: the same answer, plus who can do it and who gives permissions (names only for people inside the company).
create or replace function public.why_one(p_key text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); org uuid := current_org(); p permissions%rowtype; d record; who uuid[] := '{}'; givers uuid[] := '{}';
begin
  select * into p from permissions x where x.key = p_key;
  if me is null or org is null or p.key is null then return null; end if;
  select * into d from _decide(me, org, p_key, null, null);
  if is_org_member(org) and not core_is_external() then
    who := approval_people(org, null, p_key, me);
    givers := approval_people(org, null, 'core.access.manage', null);
  end if;
  return jsonb_build_object('key', p.key, 'module', p.module, 'name_en', p.name_en, 'name_tr', p.name_tr, 'allowed', d.allowed, 'reason', d.reason, 'detail', d.detail, 'read_only', is_read_only(),
    'people', (select coalesce(jsonb_agg(n order by n), '[]') from (select approval_name(u) n from unnest(who) u order by 1 limit 6) z), 'count', cardinality(who),
    'givers', (select coalesce(jsonb_agg(n order by n), '[]') from (select approval_name(u) n from unnest(givers) u order by 1 limit 6) z),
    'asked', (select jsonb_build_object('status', r.status, 'at', r.created_at, 'answer', r.answer, 'decided_at', r.decided_at, 'by', approval_name(r.decided_by)) from permission_requests r
                where r.org_id = org and r.user_id = me and r.permission = p_key order by r.created_at desc limit 1));
end $$;

create or replace function public.permission_ask(p_key text, p_note text default null) returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); org uuid := current_org(); who uuid[]; v_id uuid; n int;
begin
  if me is null or org is null or not is_org_member(org) or core_is_external() or is_read_only() then raise exception 'not authorized' using errcode = '42501'; end if;
  if not exists (select 1 from permissions where key = p_key) then raise exception 'Unknown permission'; end if;
  if (_decide(me, org, p_key, null, null)).allowed then raise exception 'This action is already open to you'; end if;
  who := approval_people(org, null, 'core.access.manage', null);
  if cardinality(who) = 0 then raise exception 'Nobody in the company can give permissions yet'; end if;
  insert into permission_requests(org_id, user_id, permission, note) values (org, me, p_key, left(nullif(btrim(p_note), ''), 500)) on conflict do nothing returning id into v_id;
  if v_id is null then raise exception 'You have already asked for this permission'; end if;
  insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
    select org, u, 'permission', 'A permission was requested', approval_name(me), '/app/why?p=' || p_key, 'perm-ask:' || v_id || ':' || u, me from unnest(who) u
    on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Giving opens the action for that person only (an exception on top of the profile); the same limits apply as on the members page.
create or replace function public.permission_answer(p_id uuid, p_give boolean, p_until date default null, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r permission_requests%rowtype; m uuid; d record;
begin
  select * into r from permission_requests where id = p_id and org_id = current_org() for update;
  if not found or is_read_only() or not has_perm(r.org_id, 'core.access.manage') then raise exception 'not authorized' using errcode = '42501'; end if;
  if r.status <> 'open' then raise exception 'This request is already answered'; end if;
  if p_give then
    select id into m from org_members where org_id = r.org_id and user_id = r.user_id and status = 'active';
    if m is null or not core_can_manage_member(r.org_id, m) or (r.permission like 'core.%' and not is_org_admin(r.org_id)) then raise exception 'not authorized' using errcode = '42501'; end if;
    if p_until < current_date then raise exception 'The end date is in the past'; end if;
    insert into member_overrides(org_id, member_id, permission, effect, reason, expires_on) values (r.org_id, m, r.permission, 'grant', coalesce(nullif(btrim(p_note), ''), nullif(btrim(r.note), ''), 'Requested'), p_until)
      on conflict (member_id, permission, effect, unit_id, project_id) do update set reason = excluded.reason, expires_on = excluded.expires_on;
    select * into d from _decide(r.user_id, r.org_id, r.permission, null, null);
    if not d.allowed then raise exception 'The action stays closed: the module is off or this person has a separate denial'; end if;
  end if;
  update permission_requests set status = case when p_give then 'given' else 'refused' end, decided_by = me, decided_at = now(), answer = left(nullif(btrim(p_note), ''), 500) where id = p_id;
  if r.user_id <> me then
    insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
      values (r.org_id, r.user_id, 'permission', case when p_give then 'The permission you asked for is open' else 'Your permission request was refused' end, nullif(btrim(p_note), ''), '/app/why?p=' || r.permission, 'perm-answer:' || p_id, me)
      on conflict (dedupe_key) do nothing;
  end if;
end $$;
-- The open requests with the names of the people who asked.
create or replace function public.permission_requests_open() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'who', approval_name(r.user_id), 'permission', r.permission, 'name_en', p.name_en, 'name_tr', p.name_tr, 'note', r.note, 'at', r.created_at) order by r.created_at), '[]')
    from permission_requests r join permissions p on p.key = r.permission
    where r.org_id = current_org() and r.status = 'open' and has_perm(r.org_id, 'core.access.manage') and not core_is_external();
$$;
revoke all on function public.why_list(text[]), public.why_one(text), public.permission_ask(text, text), public.permission_answer(uuid, boolean, date, text), public.permission_requests_open() from public, anon;
grant execute on function public.why_list(text[]), public.why_one(text), public.permission_ask(text, text), public.permission_answer(uuid, boolean, date, text), public.permission_requests_open() to authenticated, service_role;

insert into ops.schema_versions(version) values ('0136_why_not') on conflict do nothing;
