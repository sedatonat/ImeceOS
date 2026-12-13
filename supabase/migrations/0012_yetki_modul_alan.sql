-- M5 · Permissions: access roles, module permissions (view/create/edit/delete/approve/export),
-- field permissions (hidden / read / write), per-user exceptions and the column list for the field catalogue.
-- Rule: a user is "restricted" if they have at least one role with module rows defined; otherwise full access as before.
-- The admin account role always has full access.

create table if not exists public.access_roles (
  code        text primary key,
  name        text not null,
  description text,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.role_module_perms (
  role_code  text not null references public.access_roles(code) on delete cascade on update cascade,
  module     text not null,
  can_view   boolean not null default false,
  can_create boolean not null default false,
  can_edit   boolean not null default false,
  can_delete boolean not null default false,
  can_approve boolean not null default false,
  can_export boolean not null default false,
  primary key (role_code, module)
);

create table if not exists public.role_field_perms (
  role_code text not null references public.access_roles(code) on delete cascade on update cascade,
  module    text not null,
  field     text not null,
  access    text not null check (access in ('hidden','read','write')),
  primary key (role_code, module, field)
);

-- field = '' → module-level exception (hidden: no entry, read: view only, write: view+create+edit)
create table if not exists public.user_perm_overrides (
  user_id    uuid not null references auth.users(id) on delete cascade,
  module     text not null,
  field      text not null default '',
  access     text not null check (access in ('hidden','read','write')),
  note       text,
  expires_on date,
  created_at timestamptz not null default now(),
  primary key (user_id, module, field)
);

do $$ declare t text; begin
  foreach t in array array['access_roles','role_module_perms','role_field_perms','user_perm_overrides'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s_read" on public.%I', t, t);
    execute format('create policy "%s_read" on public.%I for select to authenticated using (true)', t, t);
    execute format('drop policy if exists "%s_admin" on public.%I', t, t);
    execute format('create policy "%s_admin" on public.%I for all to authenticated using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = ''admin'' and p.status = ''active'')) with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = ''admin'' and p.status = ''active''))', t, t);
  end loop;
end $$;

-- Field catalogue: columns of the data entry tables (name and type only; no data)
create or replace function public.perm_columns()
returns table(table_name text, column_name text, data_type text, ord int)
language sql stable security definer set search_path = public as $$
  select c.table_name::text, c.column_name::text, c.data_type::text, c.ordinal_position::int
  from information_schema.columns c
  where c.table_schema = 'public'
  order by c.table_name, c.ordinal_position
$$;
revoke all on function public.perm_columns() from public;
grant execute on function public.perm_columns() to authenticated;

-- Existing approval roles are also defined as access roles (same code as user_roles.role_name)
insert into public.access_roles (code, name, is_system) values
  ('originator','Talep sahibi',true), ('cost_control','Maliyet kontrol',true), ('budget_owner','Bütçe sahibi (BLIO)',true),
  ('materials_manager','Malzeme yöneticisi',true), ('material_code_check','Malzeme kod kontrol',true), ('procurement_manager','Satınalma müdürü',true),
  ('buyer','Alıcı',true), ('project_manager','Proje müdürü',true), ('construction_manager','İnşaat müdürü',true), ('general_manager','Genel müdür',true),
  ('warehouse_manager','Ambar müdürü',true), ('qc_manager','QA/QC müdürü',true), ('hse_manager','İSG müdürü',true), ('finance','Mali işler',true),
  ('design_quality','Tasarım & kalite',true), ('logistics','Lojistik',true)
on conflict (code) do nothing;
