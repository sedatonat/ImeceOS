-- 0036 · Organisation wall around projects, procurement, warehouse and the user list.
-- Satın alma, ambar, proje ve kullanıcı listesi kuruluş duvarının içine alınır.
-- Existing permissive rules stay; a RESTRICTIVE rule is added on top, so access can only get narrower.
-- Guests (JV partner, consultant) get nothing from these old tables for now.

-- ───────────── Which organisation am I working in? ─────────────
create table public.user_active_org (
  user_id uuid primary key references auth.users(id) on delete cascade,
  org_id  uuid not null references public.organizations(id) on delete cascade
);
alter table public.user_active_org enable row level security;
revoke all on public.user_active_org from anon, authenticated;
grant select on public.user_active_org to authenticated;
create policy read_self on public.user_active_org for select to authenticated using (user_id = auth.uid());

-- One organisation at a time: lists never mix two organisations.
create or replace function public.current_org() returns uuid
language sql stable security definer set search_path = public as $$
  select m.org_id from org_members m
  join organizations o on o.id = m.org_id and o.status = 'active'
  left join user_active_org a on a.user_id = m.user_id
  where m.user_id = auth.uid() and m.status = 'active' and m.kind = 'member' and is_active()
  order by (a.org_id = m.org_id) desc nulls last, m.created_at, m.org_id
  limit 1;
$$;

create or replace function public.set_active_org(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_org_member(p_org) then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into user_active_org(user_id, org_id) values (auth.uid(), p_org)
  on conflict (user_id) do update set org_id = excluded.org_id;
end $$;

create or replace function public.shares_current_org(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from org_members where user_id = p_user and org_id = current_org());
$$;

-- ───────────── Fill and check org_id ─────────────
-- Arguments: 'column:parent_table'. All referenced records must be in the same organisation.
create or replace function public.core_fill_org() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := to_jsonb(new);
  arg text; v_col text; v_parent text; v_found uuid; v_org uuid; i int;
begin
  if tg_op = 'UPDATE' and old.org_id is not null and new.org_id is distinct from old.org_id and auth.uid() is not null then
    raise exception 'a record cannot move to another organisation';
  end if;
  for i in 0 .. tg_nargs - 1 loop
    arg := tg_argv[i]; v_col := split_part(arg, ':', 1); v_parent := split_part(arg, ':', 2);
    if r->>v_col is null then continue; end if;
    execute format('select org_id from public.%I where id = $1', v_parent) into v_found using (r->>v_col)::uuid;
    if v_found is null then continue; end if;
    if v_org is not null and v_found <> v_org then raise exception 'reference to another organisation (%)', v_col; end if;
    v_org := v_found;
  end loop;
  if new.org_id is not null and v_org is not null and new.org_id <> v_org then
    raise exception 'reference to another organisation';
  end if;
  new.org_id := coalesce(new.org_id, v_org, current_org());
  -- Database scripts (seeds, jobs) with a single organisation.
  if new.org_id is null and auth.uid() is null and (select count(*) from organizations) = 1 then
    select id into new.org_id from organizations;
  end if;
  return new;
end $$;

-- Tables that point to a record by (doc_type, doc_id).
create or replace function public.core_fill_org_doc() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if tg_op = 'UPDATE' and old.org_id is not null and new.org_id is distinct from old.org_id and auth.uid() is not null then
    raise exception 'a record cannot move to another organisation';
  end if;
  select org_id into v_org from (
    select id, org_id from mr union all select id, org_id from po union all select id, org_id from rfq
    union all select id, org_id from vendors union all select id, org_id from stock_docs
    union all select id, org_id from inventory_items union all select id, org_id from projects) d
  where d.id = new.doc_id limit 1;
  if new.org_id is not null and v_org is not null and new.org_id <> v_org then raise exception 'reference to another organisation'; end if;
  new.org_id := coalesce(new.org_id, v_org, current_org());
  if new.org_id is null and auth.uid() is null and (select count(*) from organizations) = 1 then
    select id into new.org_id from organizations;
  end if;
  return new;
end $$;

-- ───────────── First organisation ─────────────
create or replace function public.core_new_org(p_name text, p_owner uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_member uuid; v_profile uuid;
begin
  insert into organizations(name) values (p_name) returning id into v_org;
  insert into access_profiles(org_id, code, name, is_system) values (v_org, 'org_admin', 'Organisation admin', true) returning id into v_profile;
  insert into profile_permissions(org_id, profile_id, permission) select v_org, v_profile, key from permissions where module = 'core';
  if p_owner is not null then
    insert into org_members(org_id, user_id) values (v_org, p_owner) returning id into v_member;
    insert into member_profiles(org_id, member_id, profile_id) values (v_org, v_member, v_profile);
  end if;
  return v_org;
end $$;
revoke all on function public.core_new_org(text, uuid) from public, anon, authenticated;

create or replace function public.create_organization(p_name text, p_owner uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if not is_installation_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return core_new_org(p_name, p_owner);
end $$;

-- Single-organisation installs need no setup: the first admin gets one, approved users join it.
create or replace function public.core_join_single_org() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.status <> 'active' or exists (select 1 from org_members where user_id = new.id) then return null; end if;
  select count(*) into n from organizations;
  if n = 0 and new.role = 'admin' then
    insert into org_modules(org_id, module) select core_new_org('My organisation', new.id), code from modules where not is_core;
    insert into installation_admins(user_id) values (new.id) on conflict do nothing;
  elsif n = 1 then
    insert into org_members(org_id, user_id) select id, new.id from organizations;
    -- A fresh install may already hold sample records in an organisation without an admin.
    if new.role = 'admin' and not exists (
         select 1 from member_profiles mp join access_profiles p on p.id = mp.profile_id and p.is_system and p.code = 'org_admin') then
      insert into member_profiles(org_id, member_id, profile_id)
        select m.org_id, m.id, p.id from org_members m
        join access_profiles p on p.org_id = m.org_id and p.is_system and p.code = 'org_admin'
        where m.user_id = new.id;
      insert into installation_admins(user_id) values (new.id) on conflict do nothing;
    end if;
  end if;
  return null;
end $$;
create trigger profiles_join_org after insert or update of status on public.profiles
  for each row execute function public.core_join_single_org();

-- ───────────── Add the column, fill existing data, raise the wall ─────────────
create temporary table _wall(t text primary key, refs text) on commit preserve rows;
insert into _wall values
  ('projects', null),
  ('vendors', null),
  ('warehouses', '''project_id:projects'''),
  ('mr', '''project_id:projects'''),
  ('mr_lines', '''mr_id:mr'''),
  ('mr_approvals', '''mr_id:mr'''),
  ('rfq', '''project_id:projects'',''mr_id:mr'''),
  ('rfq_lines', '''rfq_id:rfq'''),
  ('rfq_members', '''rfq_id:rfq'''),
  ('rfq_messages', '''rfq_id:rfq'',''vendor_id:vendors'''),
  ('rfq_quotes', '''rfq_id:rfq'',''vendor_id:vendors'''),
  ('rfq_vendors', '''rfq_id:rfq'',''vendor_id:vendors'''),
  ('rfq_awards', '''vendor_id:vendors'''),
  ('po', '''project_id:projects'',''vendor_id:vendors'',''rfq_id:rfq'''),
  ('po_lines', '''po_id:po'''),
  ('po_approvals', '''po_id:po'''),
  ('po_pack_items', '''po_id:po'''),
  ('po_payment_plan', '''po_id:po'''),
  ('po_revisions', '''po_id:po'''),
  ('expediting_log', '''po_id:po'''),
  ('proc_schedule', '''project_id:projects'',''mr_id:mr'',''po_id:po'''),
  ('vendor_ratings', '''vendor_id:vendors'''),
  ('vendor_merges', '''from_id:vendors'',''to_id:vendors'''),
  ('warehouse_users', '''warehouse_id:warehouses'''),
  ('locations', '''warehouse_id:warehouses'''),
  ('min_stock', '''warehouse_id:warehouses'',''last_mr_id:mr'''),
  ('inventory_items', '''project_id:projects'',''po_id:po'',''vendor_id:vendors'''),
  ('stock_docs', '''warehouse_id:warehouses'',''to_warehouse_id:warehouses'',''project_id:projects'',''vendor_id:vendors'''),
  ('stock_doc_approvals', '''doc_id:stock_docs'''),
  ('stock_moves', '''warehouse_id:warehouses'',''doc_id:stock_docs'',''inventory_item_id:inventory_items'''),
  ('cycle_counts', '''warehouse_id:warehouses'''),
  ('cycle_count_items', '''inventory_item_id:inventory_items'''),
  ('uosd', '''receipt_id:stock_docs'''),
  ('uosd_items', '''inventory_item_id:inventory_items'''),
  ('subcon_material_moves', '''project_id:projects'',''vendor_id:vendors'''),
  ('line_history', 'doc'),
  ('milestones', 'doc'),
  ('attachments', 'doc');

do $$
declare w record; has_data boolean := false; found boolean; v_org uuid; p record;
begin
  for w in select * from _wall loop
    execute format('alter table public.%I add column if not exists org_id uuid references public.organizations(id)', w.t);
    execute format('select exists (select 1 from public.%I)', w.t) into found;
    has_data := has_data or found;
  end loop;

  -- Upgrading an install that already has users or records: everything goes into one organisation.
  if not exists (select 1 from organizations) and (has_data or exists (select 1 from profiles where status = 'active')) then
    v_org := core_new_org('My organisation', (select id from profiles where status = 'active' and role = 'admin' order by created_at limit 1));
    insert into org_modules(org_id, module) select v_org, code from modules where not is_core;
    insert into org_members(org_id, user_id)
      select v_org, id from profiles pr where status = 'active' and not exists (select 1 from org_members m where m.user_id = pr.id);
    insert into installation_admins(user_id) select id from profiles where status = 'active' and role = 'admin' on conflict do nothing;
  end if;

  if has_data then
    if (select count(*) from organizations) <> 1 then raise exception 'cannot decide which organisation owns the existing records'; end if;
    select id into v_org from organizations;
    for w in select * from _wall loop
      execute format('alter table public.%I disable trigger user', w.t);
      execute format('update public.%I set org_id = $1 where org_id is null', w.t) using v_org;
      execute format('alter table public.%I enable trigger user', w.t);
    end loop;
  end if;

  for w in select * from _wall loop
    execute format('alter table public.%I alter column org_id set not null', w.t);
    execute format('create index if not exists %I on public.%I(org_id)', w.t || '_org', w.t);
    if w.refs = 'doc' then
      execute format('create trigger aa_fill_org before insert or update on public.%I for each row execute function public.core_fill_org_doc()', w.t);
    else
      execute format('create trigger aa_fill_org before insert or update on public.%I for each row execute function public.core_fill_org(%s)', w.t, coalesce(w.refs, ''));
    end if;
    execute format('alter table public.%I enable row level security', w.t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', w.t);
  end loop;
end $$;
drop table _wall;

-- ───────────── Numbers and codes are unique inside an organisation ─────────────
do $$
declare u record; c text;
begin
  for u in select * from (values ('projects','job_no'), ('vendors','tax_no'), ('warehouses','code'), ('po','number'), ('rfq','number'),
      ('stock_docs','number'), ('inventory_items','inv_no'), ('cycle_counts','number'), ('uosd','number')) v(t, col) loop
    for c in select i.relname from pg_index x join pg_class i on i.oid = x.indexrelid
        join pg_attribute a on a.attrelid = x.indrelid and a.attnum = x.indkey[0]
        where x.indrelid = ('public.' || u.t)::regclass and x.indisunique and not x.indisprimary and x.indnatts = 1 and a.attname = u.col loop
      if exists (select 1 from pg_constraint where conname = c and conrelid = ('public.' || u.t)::regclass) then
        execute format('alter table public.%I drop constraint %I', u.t, c);
      else
        execute format('drop index public.%I', c);
      end if;
    end loop;
    execute format('create unique index %I on public.%I(org_id, %I)', u.t || '_org_' || u.col, u.t, u.col);
  end loop;
end $$;

-- A new project in my own organisation needs no unit-management right (moving it still does).
create or replace function public.core_guard_project_scope() returns trigger
language plpgsql security definer set search_path = public as $$
declare o_org uuid; o_unit uuid;
begin
  if tg_op = 'UPDATE' then o_org := old.org_id; o_unit := old.unit_id;
  elsif new.unit_id is null and new.org_id = current_org() then return new;
  end if;
  if auth.uid() is not null and (new.org_id, new.unit_id) is distinct from (o_org, o_unit) then
    if (o_org is not null and not has_perm(o_org, 'core.units.manage'))
       or (new.org_id is not null and not has_perm(new.org_id, 'core.units.manage')) then
      raise exception 'not allowed' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- ───────────── User list: only people of my organisation ─────────────
drop policy if exists "profil: aktifler isim listesi" on public.profiles;
create policy "profil: kuruluş isim listesi" on public.profiles for select
  using (public.is_active() and public.shares_current_org(id));

do $$ declare f text; begin
  foreach f in array array['current_org()','set_active_org(uuid)','shares_current_org(uuid)'] loop
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
