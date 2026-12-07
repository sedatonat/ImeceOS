-- 0035 · Core: organisations, unit tree, modules, named permissions, work events.
-- Çekirdek: kuruluş duvarı, birim ağacı, modül aç/kapa, adlı yetkiler, iş olayları.
-- Rule: no rule, no access. Eski (0001–0034) tablolar henüz bu duvarın içinde DEĞİL.

-- ───────────── Tables ─────────────
create table public.installation_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (btrim(name) <> ''),
  status     text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);

create table public.org_units (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  parent_id  uuid,
  kind       text not null default 'department' check (kind in ('company','branch','department','site','warehouse')),
  name       text not null check (btrim(name) <> ''),
  unique (org_id, id),
  foreign key (org_id, parent_id) references public.org_units(org_id, id)
);

create table public.org_members (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null default 'member' check (kind in ('member','guest')),  -- guest: JV partner, consultant
  status     text not null default 'active' check (status in ('active','suspended')),
  unit_id    uuid,
  created_at timestamptz not null default now(),
  unique (org_id, user_id),
  unique (org_id, id),
  foreign key (org_id, unit_id) references public.org_units(org_id, id)
);

alter table public.projects add column if not exists org_id uuid references public.organizations(id);
alter table public.projects add column if not exists unit_id uuid;
alter table public.projects add constraint projects_unit_same_org foreign key (org_id, unit_id) references public.org_units(org_id, id);

create table public.modules (
  code       text primary key,
  name_en    text not null,
  name_tr    text not null,
  is_core    boolean not null default false
);

create table public.org_modules (
  org_id     uuid not null references public.organizations(id) on delete cascade,
  module     text not null references public.modules(code),
  enabled    boolean not null default true,
  level      text not null default 'simple' check (level in ('simple','detailed')),
  primary key (org_id, module)
);

create table public.permissions (
  key        text primary key check (key ~ '^[a-z_]+(\.[a-z_]+){2,3}$'),   -- module.record.action
  module     text not null references public.modules(code),
  name_en    text not null,
  name_tr    text not null,
  check (split_part(key, '.', 1) = module)
);

create table public.access_profiles (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  code       text not null,
  name       text not null,
  is_system  boolean not null default false,
  unique (org_id, code),
  unique (org_id, id)
);

create table public.profile_permissions (
  org_id     uuid not null,
  profile_id uuid not null,
  permission text not null references public.permissions(key) on delete cascade,
  primary key (profile_id, permission),
  foreign key (org_id, profile_id) references public.access_profiles(org_id, id) on delete cascade
);

-- Scope: both empty = whole organisation; or one unit (with its children); or one project.
create table public.member_profiles (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null,
  member_id  uuid not null,
  profile_id uuid not null,
  unit_id    uuid,
  project_id uuid references public.projects(id) on delete cascade,
  check (unit_id is null or project_id is null),
  unique nulls not distinct (member_id, profile_id, unit_id, project_id),
  foreign key (org_id, member_id) references public.org_members(org_id, id) on delete cascade,
  foreign key (org_id, profile_id) references public.access_profiles(org_id, id) on delete cascade,
  foreign key (org_id, unit_id) references public.org_units(org_id, id) on delete cascade
);

create table public.member_overrides (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null,
  member_id  uuid not null,
  permission text not null references public.permissions(key) on delete cascade,
  effect     text not null check (effect in ('grant','deny')),
  reason     text not null check (btrim(reason) <> ''),
  expires_on date,
  unit_id    uuid,
  project_id uuid references public.projects(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (unit_id is null or project_id is null),
  unique nulls not distinct (member_id, permission, effect, unit_id, project_id),
  foreign key (org_id, member_id) references public.org_members(org_id, id) on delete cascade,
  foreign key (org_id, unit_id) references public.org_units(org_id, id) on delete cascade
);

-- Append-only: who changed what, and (later) every status change of every record.
create table public.work_events (
  id          bigserial primary key,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  at          timestamptz not null default now(),
  actor       uuid,
  record_type text not null,
  record_id   text,
  event       text not null,
  detail      jsonb
);
create index work_events_org_at on public.work_events(org_id, at desc);

-- ───────────── Decision ─────────────
create or replace function public.is_installation_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select is_active() and exists (select 1 from installation_admins where user_id = auth.uid());
$$;

create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_active() and exists (
    select 1 from org_members m join organizations o on o.id = m.org_id
    where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'active' and o.status = 'active');
$$;

create or replace function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_org_member(p_org) and exists (
    select 1 from org_members m
    join member_profiles mp on mp.member_id = m.id and mp.unit_id is null and mp.project_id is null
    join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin'
    where m.org_id = p_org and m.user_id = auth.uid());
$$;

-- Order: module off → removed from person → added to person → profile → nothing.
create or replace function public._decide(p_user uuid, p_org uuid, p_key text, p_unit uuid, p_project uuid,
  out allowed boolean, out reason text, out detail text)
language plpgsql stable security definer set search_path = public as $$
declare
  m org_members%rowtype;
  v_module text;
  v_unit uuid := p_unit;
  v_chain uuid[] := '{}';
begin
  allowed := false;
  if not exists (select 1 from profiles where id = p_user and status = 'active') then reason := 'account_inactive'; return; end if;
  select om.* into m from org_members om join organizations o on o.id = om.org_id
    where om.org_id = p_org and om.user_id = p_user and om.status = 'active' and o.status = 'active';
  if not found then reason := 'not_member'; return; end if;
  select module into v_module from permissions where key = p_key;
  if v_module is null then reason := 'unknown_permission'; return; end if;
  if not exists (select 1 from modules where code = v_module and is_core)
     and not exists (select 1 from org_modules where org_id = p_org and module = v_module and enabled) then
    reason := 'module_off'; return;
  end if;

  if p_project is not null then
    if not exists (select 1 from projects where id = p_project and org_id = p_org) then reason := 'invalid_scope'; return; end if;
    if v_unit is null then select unit_id into v_unit from projects where id = p_project; end if;
  end if;
  if v_unit is not null then
    if not exists (select 1 from org_units where id = v_unit and org_id = p_org) then reason := 'invalid_scope'; return; end if;
    with recursive up as (
      select id, parent_id from org_units where id = v_unit
      union select u.id, u.parent_id from org_units u join up on u.id = up.parent_id)
    select array_agg(id) into v_chain from up;
  end if;

  select o.reason into detail from member_overrides o
    where o.member_id = m.id and o.permission = p_key and o.effect = 'deny'
      and (o.expires_on is null or o.expires_on >= current_date)
      and ((o.unit_id is null and o.project_id is null) or o.project_id = p_project or o.unit_id = any(v_chain))
      and not (v_module = 'core' and exists (
        select 1 from member_profiles mp join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin'
        where mp.member_id = m.id and mp.unit_id is null and mp.project_id is null))
    limit 1;
  if found then reason := 'denied_to_person'; return; end if;

  select o.reason into detail from member_overrides o
    where o.member_id = m.id and o.permission = p_key and o.effect = 'grant'
      and (o.expires_on is null or o.expires_on >= current_date)
      and ((o.unit_id is null and o.project_id is null) or o.project_id = p_project or o.unit_id = any(v_chain))
    limit 1;
  if found then allowed := true; reason := 'granted_to_person'; return; end if;

  select p.name into detail from member_profiles mp
    join access_profiles p on p.id = mp.profile_id
    join profile_permissions pp on pp.profile_id = p.id and pp.permission = p_key
    where mp.member_id = m.id
      and ((mp.unit_id is null and mp.project_id is null) or mp.project_id = p_project or mp.unit_id = any(v_chain))
    limit 1;
  if found then allowed := true; reason := 'from_profile'; return; end if;

  reason := 'no_rule';
end $$;

create or replace function public.has_perm(p_org uuid, p_key text, p_unit uuid default null, p_project uuid default null) returns boolean
language sql stable security definer set search_path = public as $$
  select (_decide(auth.uid(), p_org, p_key, p_unit, p_project)).allowed;
$$;

-- "Why does this person see this?"
create or replace function public.explain_permission(p_org uuid, p_key text, p_user uuid default null, p_unit uuid default null, p_project uuid default null)
returns table(allowed boolean, reason text, detail text)
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(p_user, auth.uid()) is distinct from auth.uid() and not has_perm(p_org, 'core.access.view') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query select d.allowed, d.reason, d.detail from _decide(coalesce(p_user, auth.uid()), p_org, p_key, p_unit, p_project) d;
end $$;

create or replace function public.create_organization(p_name text, p_owner uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_member uuid; v_profile uuid;
begin
  if not is_installation_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into organizations(name) values (p_name) returning id into v_org;
  insert into org_members(org_id, user_id) values (v_org, p_owner) returning id into v_member;
  insert into access_profiles(org_id, code, name, is_system) values (v_org, 'org_admin', 'Organisation admin', true) returning id into v_profile;
  insert into profile_permissions(org_id, profile_id, permission) select v_org, v_profile, key from permissions where module = 'core';
  insert into member_profiles(org_id, member_id, profile_id) values (v_org, v_member, v_profile);
  return v_org;
end $$;

-- ───────────── Guards ─────────────
create or replace function public.core_guard_unit_tree() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.parent_id is not null and exists (
    with recursive up as (
      select id, parent_id from org_units where id = new.parent_id
      union select u.id, u.parent_id from org_units u join up on u.id = up.parent_id)
    select 1 from up where id = new.id) then
    raise exception 'a unit cannot be inside itself';
  end if;
  return new;
end $$;
create trigger org_units_no_cycle before insert or update on public.org_units
  for each row execute function public.core_guard_unit_tree();

-- Guests get project-scoped profiles only; a scoped project must belong to the organisation.
create or replace function public.core_guard_scope() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.project_id is not null and not exists (select 1 from projects where id = new.project_id and org_id = new.org_id) then
    raise exception 'project belongs to another organisation';
  end if;
  if new.project_id is null and exists (select 1 from org_members where id = new.member_id and kind = 'guest') then
    raise exception 'a guest can only be given access to a project';
  end if;
  return new;
end $$;
create trigger member_profiles_scope before insert or update on public.member_profiles
  for each row execute function public.core_guard_scope();
create trigger member_overrides_scope before insert or update on public.member_overrides
  for each row execute function public.core_guard_scope();

-- An organisation must always keep one active, organisation-wide admin.
create or replace function public.core_guard_last_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from organizations where id = old.org_id)
     and not exists (
       select 1 from member_profiles mp
       join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin'
       join org_members m on m.id = mp.member_id and m.status = 'active'
       where mp.org_id = old.org_id and mp.unit_id is null and mp.project_id is null) then
    raise exception 'an organisation needs at least one admin';
  end if;
  return null;
end $$;
create constraint trigger member_profiles_last_admin after update or delete on public.member_profiles
  deferrable initially deferred for each row execute function public.core_guard_last_admin();
create constraint trigger org_members_last_admin after update or delete on public.org_members
  deferrable initially deferred for each row execute function public.core_guard_last_admin();

-- May the current user change this member's access?
-- Admins may (also their own). Delegates may not touch themselves or an admin.
create or replace function public.core_can_manage_member(p_org uuid, p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm(p_org, 'core.access.manage') and (
    is_org_admin(p_org) or not exists (
      select 1 from org_members m where m.id = p_member and (
        m.user_id = auth.uid() or exists (
          select 1 from member_profiles mp join access_profiles p on p.id = mp.profile_id and p.is_system
          where mp.member_id = m.id))));
$$;

create or replace function public.core_can_edit_profile(p_org uuid, p_profile uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm(p_org, 'core.access.manage')
    and exists (select 1 from access_profiles where id = p_profile and org_id = p_org and not is_system)
    and (is_org_admin(p_org) or not exists (
      select 1 from member_profiles mp join org_members m on m.id = mp.member_id
      where mp.profile_id = p_profile and m.user_id = auth.uid()));
$$;

-- Turning a member into a guest must not keep organisation-wide access.
create or replace function public.core_guard_guest() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'guest' and (
       exists (select 1 from member_profiles where member_id = new.id and project_id is null)
       or exists (select 1 from member_overrides where member_id = new.id and project_id is null and effect = 'grant')) then
    raise exception 'a guest can only be given access to a project';
  end if;
  return new;
end $$;
create trigger org_members_guest before update of kind on public.org_members
  for each row execute function public.core_guard_guest();

-- Moving a project between organisations or units changes who can reach it.
-- Signed-in users need unit management on both sides (database owner is exempt).
create or replace function public.core_guard_project_scope() returns trigger
language plpgsql security definer set search_path = public as $$
declare o_org uuid; o_unit uuid;
begin
  if tg_op = 'UPDATE' then o_org := old.org_id; o_unit := old.unit_id; end if;
  if auth.uid() is not null and (new.org_id, new.unit_id) is distinct from (o_org, o_unit) then
    if (o_org is not null and not has_perm(o_org, 'core.units.manage'))
       or (new.org_id is not null and not has_perm(new.org_id, 'core.units.manage')) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger projects_scope before insert or update on public.projects
  for each row execute function public.core_guard_project_scope();

-- Audit
create or replace function public.core_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
begin
  if exists (select 1 from organizations where id = (r->>'org_id')::uuid) then
    insert into work_events(org_id, actor, record_type, record_id, event, detail)
    values ((r->>'org_id')::uuid, auth.uid(), tg_table_name, coalesce(r->>'id', r->>'profile_id', r->>'module'), lower(tg_op), r);
  end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['org_members','org_units','org_modules','access_profiles','profile_permissions','member_profiles','member_overrides'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.core_audit()', t || '_audit', t);
  end loop;
end $$;

-- ───────────── Row level security ─────────────
do $$ declare t text; begin
  foreach t in array array['installation_admins','organizations','org_units','org_members','modules','org_modules','permissions',
    'access_profiles','profile_permissions','member_profiles','member_overrides','work_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['org_units','org_members','org_modules','access_profiles','profile_permissions','member_profiles','member_overrides'] loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant update (name) on public.organizations to authenticated;
-- A member row can never be re-pointed at another person or organisation.
revoke update on public.org_members from authenticated;
grant update (status, kind, unit_id) on public.org_members to authenticated;

create policy read_self on public.installation_admins for select to authenticated using (user_id = auth.uid());

create policy read on public.organizations for select to authenticated using (is_org_member(id) or is_installation_admin());
create policy rename on public.organizations for update to authenticated using (has_perm(id, 'core.org.manage')) with check (has_perm(id, 'core.org.manage'));

create policy read on public.modules for select to authenticated using (true);
create policy read on public.permissions for select to authenticated using (true);

create policy read on public.org_units for select to authenticated using (is_org_member(org_id));
create policy write on public.org_units for all to authenticated
  using (has_perm(org_id, 'core.units.manage')) with check (has_perm(org_id, 'core.units.manage'));

create policy read on public.org_modules for select to authenticated using (is_org_member(org_id));
create policy write on public.org_modules for all to authenticated
  using (has_perm(org_id, 'core.modules.manage')) with check (has_perm(org_id, 'core.modules.manage'));

create policy read on public.org_members for select to authenticated
  using ((user_id = auth.uid() and is_org_member(org_id)) or has_perm(org_id, 'core.users.view'));
create policy add on public.org_members for insert to authenticated with check (has_perm(org_id, 'core.users.manage'));
create policy change on public.org_members for update to authenticated
  using (has_perm(org_id, 'core.users.manage') and (is_org_admin(org_id) or core_can_manage_member(org_id, id) or not exists
    (select 1 from public.member_profiles mp join public.access_profiles p on p.id = mp.profile_id and p.is_system where mp.member_id = org_members.id)))
  with check (has_perm(org_id, 'core.users.manage'));
create policy remove on public.org_members for delete to authenticated
  using (is_org_admin(org_id));

create policy read on public.access_profiles for select to authenticated using (is_org_member(org_id));
create policy add on public.access_profiles for insert to authenticated
  with check (has_perm(org_id, 'core.access.manage') and not is_system);
create policy change on public.access_profiles for update to authenticated
  using (core_can_edit_profile(org_id, id)) with check (has_perm(org_id, 'core.access.manage') and not is_system);
create policy remove on public.access_profiles for delete to authenticated using (core_can_edit_profile(org_id, id));

create policy read on public.profile_permissions for select to authenticated using (is_org_member(org_id));
create policy write on public.profile_permissions for all to authenticated
  using (core_can_edit_profile(org_id, profile_id) and (is_org_admin(org_id) or permission not like 'core.%'))
  with check (core_can_edit_profile(org_id, profile_id) and (is_org_admin(org_id) or permission not like 'core.%'));

create policy read on public.member_profiles for select to authenticated
  using (has_perm(org_id, 'core.access.view') or exists (select 1 from public.org_members m where m.id = member_id and m.user_id = auth.uid()));
create policy write on public.member_profiles for all to authenticated
  using (core_can_manage_member(org_id, member_id) and (is_org_admin(org_id) or not exists
    (select 1 from public.access_profiles p join public.profile_permissions pp on pp.profile_id = p.id where p.id = member_profiles.profile_id and (p.is_system or pp.permission like 'core.%'))))
  with check (core_can_manage_member(org_id, member_id) and (is_org_admin(org_id) or not exists
    (select 1 from public.access_profiles p left join public.profile_permissions pp on pp.profile_id = p.id where p.id = member_profiles.profile_id and (p.is_system or pp.permission like 'core.%'))));

create policy read on public.member_overrides for select to authenticated
  using (has_perm(org_id, 'core.access.view') or exists (select 1 from public.org_members m where m.id = member_id and m.user_id = auth.uid()));
create policy write on public.member_overrides for all to authenticated
  using (core_can_manage_member(org_id, member_id) and (is_org_admin(org_id) or permission not like 'core.%'))
  with check (core_can_manage_member(org_id, member_id) and (is_org_admin(org_id) or permission not like 'core.%'));

create policy read on public.work_events for select to authenticated using (has_perm(org_id, 'core.events.view'));

revoke all on function public._decide(uuid, uuid, text, uuid, uuid) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['is_installation_admin()','is_org_member(uuid)','is_org_admin(uuid)','has_perm(uuid,text,uuid,uuid)',
    'explain_permission(uuid,text,uuid,uuid,uuid)','create_organization(text,uuid)','core_can_manage_member(uuid,uuid)','core_can_edit_profile(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ───────────── Catalogue ─────────────
insert into public.modules(code, name_en, name_tr, is_core) values
  ('core','Administration','Yönetim',true),
  ('procurement','Procurement','Satın alma',false),
  ('warehouse','Warehouse','Ambar',false);

insert into public.permissions(key, module, name_en, name_tr) values
  ('core.org.manage','core','Manage organisation','Kuruluşu yönet'),
  ('core.units.manage','core','Manage unit tree','Birim ağacını yönet'),
  ('core.modules.manage','core','Turn modules on and off','Modül aç / kapat'),
  ('core.users.view','core','See users','Kullanıcıları gör'),
  ('core.users.manage','core','Add and suspend users','Kullanıcı ekle / askıya al'),
  ('core.access.view','core','See who can do what','Yetkileri gör'),
  ('core.access.manage','core','Change permissions','Yetki değiştir'),
  ('core.events.view','core','See change history','Değişiklik geçmişini gör'),
  ('procurement.mr.create','procurement','Create request','Talep aç'),
  ('procurement.mr.submit','procurement','Send request for approval','Talebi onaya gönder'),
  ('procurement.po.approve','procurement','Approve order','Sipariş onayla'),
  ('procurement.po_line.unit_price.view','procurement','See unit price','Birim fiyatı gör'),
  ('warehouse.receipt.post','warehouse','Post goods receipt','Mal kabulü kesinleştir');
