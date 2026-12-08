-- 0037 · Organisation wall around every remaining table, uploaded files and the functions that skip row rules.
-- Kalan tablolar, yüklenen dosyalar ve satır kuralını atlayan fonksiyonlar da kuruluş duvarının içine alınır.
--
-- Every table in public is now exactly one of:
--   private  : rows belong to one organisation
--   shared   : reference lists; org_id null = built-in row everyone reads, otherwise private to that organisation
--   personal : rows of one user, already limited by their own rules
--   system   : core tables (their rules are in 0035/0036) and internal counters

-- Which organisation owns a record? (tenant_id where org_id already means "external company" in DCC)
create or replace function public.core_org_of(p_table text, p_key text, p_value text) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  execute format('select to_jsonb(t) from public.%I t where t.%I::text = $1 limit 1', p_table, p_key) into r using p_value;
  return coalesce(r->>'tenant_id', r->>'org_id')::uuid;
end $$;
revoke all on function public.core_org_of(text, text, text) from public, anon, authenticated;

-- Built-in rows of shared lists: editable by the installation admin, or while only one organisation exists.
create or replace function public.core_can_edit_shared() returns boolean
language sql stable security definer set search_path = public as $$
  select current_org() is not null and (is_installation_admin() or (select count(*) from organizations) = 1);
$$;

-- Fill and check the wall column. Arguments: wall column, then 'column:parent_table:parent_key'.
create or replace function public.core_fill_wall() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := to_jsonb(new);
  wall text := tg_argv[0];
  v_org uuid; v_found uuid; v_mine uuid; i int;
begin
  v_mine := (r->>wall)::uuid;
  if tg_op = 'UPDATE' and auth.uid() is not null and to_jsonb(old)->>wall is distinct from r->>wall then
    raise exception 'a record cannot move to another organisation';
  end if;
  for i in 1 .. tg_nargs - 1 loop
    if r->>split_part(tg_argv[i], ':', 1) is null then continue; end if;
    v_found := core_org_of(split_part(tg_argv[i], ':', 2), split_part(tg_argv[i], ':', 3), r->>split_part(tg_argv[i], ':', 1));
    if v_found is null then continue; end if;
    if v_org is not null and v_found <> v_org then raise exception 'reference to another organisation'; end if;
    v_org := v_found;
  end loop;
  if v_mine is not null and v_org is not null and v_mine <> v_org then raise exception 'reference to another organisation'; end if;
  if tg_op = 'INSERT' and v_mine is null then
    v_mine := coalesce(v_org, current_org());
    if v_mine is null and auth.uid() is null and (select count(*) from organizations) = 1 then
      select id into v_mine from organizations;
    end if;
    new := jsonb_populate_record(new, jsonb_build_object(wall, v_mine));
  end if;
  return new;
end $$;

-- ───────────── Classify and wall ─────────────
create temporary table _cls(t text primary key, kind text, col text) on commit preserve rows;

insert into _cls(t, kind)
select c.relname, case
  when c.relname in ('organizations','org_units','org_members','org_modules','modules','permissions','access_profiles','profile_permissions',
                     'member_profiles','member_overrides','work_events','installation_admins','user_active_org','profiles','admin_emails',
                     'qc_counters','eq_counters') then 'system'
  when c.relname in ('notify_prefs','notify_settings','push_subscriptions','tm_stars','tm_views') then 'personal'
  when c.relname in ('category_codes','commodity_codes','divisions','material_groups','stock_codes','cost_codes','units','unit_conversions',
                     'work_items','wps_nodes','budget_cost_codes','approval_matrix','exchange_rates','kpi_definitions','kpi_definition_history',
                     'qc_checklists','qc_root_causes','qc_settings','eq_settings','eq_classes','org_settings','fin_company_settings','fin_cost_types',
                     'notify_rules','dc_mail_types','tm_statuses','tm_workflows','tm_transitions','tm_work_types','tm_levels','access_roles',
                     'role_module_perms','role_field_perms','routine_templates','teams') then 'shared'
  else 'private' end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
  and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'org_wall');

-- Tables walled by 0035/0036 keep their rules; they only take part as parents of references.
update _cls set col = case when exists (select 1 from information_schema.columns i where i.table_schema = 'public' and i.table_name = _cls.t and i.column_name = 'org_id')
  then 'tenant_id' else 'org_id' end where kind in ('private', 'shared');

do $$
declare w record; v_org uuid; found boolean; args text;
begin
  select id into v_org from organizations order by created_at limit 1;

  for w in select * from _cls where col is not null loop
    execute format('alter table public.%I add column %I uuid references public.organizations(id)', w.t, w.col);
  end loop;

  -- Existing private records belong to the one organisation there is.
  for w in select * from _cls where kind = 'private' loop
    execute format('select exists (select 1 from public.%I)', w.t) into found;
    if not found then continue; end if;
    if (select count(*) from organizations) > 1 then raise exception 'cannot decide which organisation owns the existing records (%)', w.t; end if;
    if v_org is null then
      v_org := core_new_org('My organisation', null);
      insert into org_modules(org_id, module) select v_org, code from modules where not is_core;
    end if;
    execute format('alter table public.%I disable trigger user', w.t);
    execute format('update public.%I set %I = $1', w.t, w.col) using v_org;
    execute format('alter table public.%I enable trigger user', w.t);
  end loop;

  for w in select * from _cls where col is not null loop
    -- Every foreign key that points at an organisation-owned table must stay inside the organisation.
    select string_agg(format('%L', a.attname || ':' || f.relname || ':' || fa.attname), ',' order by a.attname) into args
      from pg_constraint k
      join pg_class f on f.oid = k.confrelid and f.relnamespace = 'public'::regnamespace
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      join pg_attribute fa on fa.attrelid = k.confrelid and fa.attnum = k.confkey[1]
      where k.conrelid = ('public.' || w.t)::regclass and k.contype = 'f' and array_length(k.conkey, 1) = 1
        and f.relname not in ('organizations', 'profiles')
        and (exists (select 1 from _cls c where c.t = f.relname and c.col is not null)
             or exists (select 1 from pg_policy p where p.polrelid = f.oid and p.polname = 'org_wall'));
    execute format('create trigger aa_fill_org before insert or update on public.%I for each row execute function public.core_fill_wall(%L%s)',
      w.t, w.col, coalesce(',' || args, ''));
    execute format('create index %I on public.%I(%I)', left(w.t, 50) || '_wall', w.t, w.col);
    execute format('alter table public.%I enable row level security', w.t);
    if w.kind = 'shared' then
      execute format('create policy org_wall on public.%I as restrictive for select to public using (%I is null or %I = (select public.current_org()))', w.t, w.col, w.col);
      execute format('create policy org_wall_ins on public.%I as restrictive for insert to public with check (%I = (select public.current_org()) or (%I is null and (select public.core_can_edit_shared())))', w.t, w.col, w.col);
      execute format('create policy org_wall_upd on public.%I as restrictive for update to public using (%I = (select public.current_org()) or (%I is null and (select public.core_can_edit_shared())))', w.t, w.col, w.col);
      execute format('create policy org_wall_del on public.%I as restrictive for delete to public using (%I = (select public.current_org()) or (%I is null and (select public.core_can_edit_shared())))', w.t, w.col, w.col);
    else
      execute format('create policy org_wall on public.%I as restrictive for all to public using (%I = (select public.current_org())) with check (%I = (select public.current_org()))', w.t, w.col, w.col);
      -- A notice or a log line may be written by a job before an organisation is known; it then stays invisible.
      if w.t not in ('notifications', 'audit_log') then
        execute format('alter table public.%I alter column %I set not null', w.t, w.col);
      end if;
    end if;
  end loop;
end $$;
drop table _cls;

-- A notice never reaches somebody outside the organisation of the record.
create or replace function public.core_notice_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.org_id is null then
    select org_id into new.org_id from org_members where user_id = new.user_id and status = 'active' order by created_at limit 1;
  elsif not exists (select 1 from org_members where org_id = new.org_id and user_id = new.user_id) then
    return null;
  end if;
  return new;
end $$;
create trigger ab_notice_guard before insert on public.notifications for each row execute function public.core_notice_guard();

-- ───────────── Codes people choose themselves are unique inside an organisation ─────────────
drop index if exists public.dc_orgs_one_home;
create unique index dc_orgs_one_home on public.dc_orgs (org_id) where is_home;
do $$
declare u record; c text;
begin
  for u in select * from (values ('dc_orgs','code'), ('equipment','code'), ('eq_assets','code'), ('qc_instruments','code'), ('voyages','name'), ('shipments','scn')) v(t, col) loop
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

-- Every organisation has its own "home" company in document control (needed before anything can be written there).
create or replace function public.core_home_company() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into dc_orgs(org_id, code, name, kind, is_home) values (new.id, 'ANA', 'Ana firma', 'home', true)
  on conflict do nothing;
  return null;
end $$;
create trigger organizations_home after insert on public.organizations for each row execute function public.core_home_company();
insert into public.dc_orgs(org_id, code, name, kind, is_home)
  select id, 'ANA', 'Ana firma', 'home', true from public.organizations o
  where not exists (select 1 from public.dc_orgs d where d.org_id = o.id and d.is_home)
on conflict do nothing;

-- ───────────── Functions that skip row rules ─────────────
-- Patch one piece of an existing function; stops the migration if the piece is not there.
create function pg_temp.patch(p_fn text, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_fn::regproc);
begin
  if position(p_old in d) = 0 then raise exception 'patch: % does not contain %', p_fn, p_old; end if;
  execute replace(d, p_old, p_new);
end $$;

-- Departments: membership counts only in the organisation I am working in.
do $$ declare f text; begin
  foreach f in array array['eq_is_dept', 'qc_is_dept', 'qc_is_manager'] loop
    perform pg_temp.patch('public.' || f, 'tm.user_id = auth.uid()', 'tm.user_id = auth.uid() and tm.org_id = public.current_org()');
  end loop;
end $$;
select pg_temp.patch('public.dc_ensure_home', 'where is_home limit 1', 'where is_home and org_id = public.current_org() limit 1');
select pg_temp.patch('public.dc_ensure_home', 'on conflict (code)', 'on conflict (org_id, code)');
select pg_temp.patch('public.dc_my_orgs', 'where is_home', 'where org_id = public.current_org() and is_home');
select pg_temp.patch('public.user_invite_org', 'where lower(o.name)', 'where o.org_id = public.current_org() and lower(o.name)');
select pg_temp.patch('public.user_invite_org', 'from dc_orgs where code =', 'from dc_orgs where org_id = public.current_org() and code =');
select pg_temp.patch('public.eq_charge_run', 'where period = p_period and status = ''DRAFT'';', 'where period = p_period and status = ''DRAFT'' and org_id = public.current_org();');
select pg_temp.patch('public.eq_charge_run', 'where x.charge_basis = ''HOUR''', 'where x.org_id = public.current_org() and x.charge_basis = ''HOUR''');
select pg_temp.patch('public.eq_charge_run', 'where x.charge_basis in', 'where x.org_id = public.current_org() and x.charge_basis in');
select pg_temp.patch('public.eq_charge_post', 'where period = p_period', 'where org_id = public.current_org() and period = p_period');

-- Functions that take a record: the record must be in my organisation. Jobs (no user) are not limited.
create or replace function public.core_require_mine(p_table text, p_key text, p_value text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is not null and p_value is not null and core_org_of(p_table, p_key, p_value) is distinct from current_org() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

do $$
declare g record; d text; head text; names text; body text;
begin
  for g in select * from (values
      ('qc_generate_units', 'projects', 'id', 1), ('qc_system_blockers', 'qc_systems', 'id', 1), ('qc_wet_needed', 'projects', 'id', 1),
      ('qc_punch_deduct', 'qc_punch', 'number', 1), ('qc_punch_deduct', 'hakedis', 'id', 2), ('qc_punch_undeduct', 'qc_punch', 'number', 1),
      ('qc_wet_attach', 'attachments', 'id', 3), ('fin_next', 'projects', 'id', 1)) v(fn, t, col, pos) loop
    d := pg_get_functiondef(('public.' || g.fn)::regproc);
    select (p.proargnames)[g.pos] into names from pg_proc p where p.oid = ('public.' || g.fn)::regproc;
    body := format('perform public.core_require_mine(%L, %L, %I::text);', g.t, g.col, names);
    if d ~* '\mlanguage plpgsql\M' then
      -- first "begin" of the body
      d := regexp_replace(d, '\mbegin\M', 'begin ' || body, 'i');
    else
      -- plain SQL function: turn it into plpgsql around the same statement
      select format('create or replace function public.%I(%s) returns %s language plpgsql %s security definer set search_path = public as $fn$ begin %s return (%s); end $fn$',
          p.proname, pg_get_function_arguments(p.oid), pg_get_function_result(p.oid),
          case p.provolatile when 's' then 'stable' when 'i' then 'immutable' else 'volatile' end,
          body, regexp_replace(btrim(p.prosrc, E' \n\r\t'), ';$', ''))
        into d from pg_proc p where p.oid = ('public.' || g.fn)::regproc;
    end if;
    execute d;
  end loop;
end $$;

create or replace function public.dc_next(p_project uuid, p_org uuid, p_code text) returns integer
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  perform core_require_mine('projects', 'id', p_project::text);
  insert into dc_counters (project_id, org_id, code, last) values (p_project, p_org, p_code, 1)
  on conflict (project_id, org_id, code) do update set last = dc_counters.last + 1 returning last into v;
  return v;
end $$;

-- Two views were running with the owner's rights and ignored row rules.
alter view public.qc_instrument_status set (security_invoker = true);
alter view public.qc_activity_status set (security_invoker = true);

-- ───────────── Accounts ─────────────
-- The old global "admin" role now manages only people of its own organisation.
create policy org_wall_sel on public.profiles as restrictive for select to public
  using (id = auth.uid() or public.shares_current_org(id) or public.is_installation_admin());
create policy org_wall_upd on public.profiles as restrictive for update to public
  using (id = auth.uid() or public.shares_current_org(id) or public.is_installation_admin());
create policy org_wall_del on public.profiles as restrictive for delete to public
  using (public.shares_current_org(id) or public.is_installation_admin());
create policy org_wall on public.admin_emails as restrictive for all to public
  using (public.is_installation_admin()) with check (public.is_installation_admin());

-- ───────────── Uploaded files ─────────────
-- New files are stored as '<organisation id>/...'. Older paths stay readable only while there is one organisation.
create or replace function public.core_file_is_mine(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select current_org() is not null and (
    split_part(p_name, '/', 1) = current_org()::text
    or (split_part(p_name, '/', 1) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and (select count(*) from organizations) = 1));
$$;
create policy org_wall on storage.objects as restrictive for all to public
  using (bucket_id <> 'attachments' or public.core_file_is_mine(name))
  with check (bucket_id <> 'attachments' or public.core_file_is_mine(name));

-- A record may not point at a file stored under another organisation.
create or replace function public.core_check_path() returns trigger
language plpgsql security definer set search_path = public as $$
declare p text := to_jsonb(new)->>tg_argv[0]; o text := to_jsonb(new)->>'org_id';
begin
  if p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/' and split_part(p, '/', 1) is distinct from o then
    raise exception 'reference to another organisation';
  end if;
  return new;
end $$;
do $$
declare c record;
begin
  for c in select table_name t, column_name col from information_schema.columns
      where table_schema = 'public' and column_name in ('storage_path', 'file_path')
        and table_name in (select tablename from pg_tables where schemaname = 'public')
        and exists (select 1 from information_schema.columns x where x.table_schema = 'public' and x.table_name = columns.table_name and x.column_name = 'org_id') loop
    execute format('create trigger bb_check_path before insert or update on public.%I for each row execute function public.core_check_path(%L)', c.t, c.col);
  end loop;
end $$;

grant execute on function public.core_can_edit_shared(), public.core_file_is_mine(text), public.core_require_mine(text, text, text) to anon, authenticated;
