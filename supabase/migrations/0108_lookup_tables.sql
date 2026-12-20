-- 0108: lookup (definition) tables and their administration.
--   New lists: countries & cities, currencies, buyers, job numbers, material types, reference variables, invoice
--   addresses, sections, warehouse transaction users, document templates and template groups, accounting export
--   settings, MR / PO types, dynamic form templates, companies, equipment brands, material group memberships and
--   scheduled report mails. Existing lists get the missing fields and "updated by / updated date".
-- Additive: new tables and new columns only.

-- ───────────── "Updated by / updated date" shown in the lists ─────────────
create or replace function public.core_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.uid() is not null then new.updated_by := auth.uid(); new.updated_at := now(); end if;
  return new;
end $$;

-- ───────────── Missing fields on existing lists ─────────────
alter table public.units add column if not exists description text;

alter table public.stock_codes add column if not exists min_stock_qty numeric(18,3) check (min_stock_qty >= 0);
alter table public.stock_codes add column if not exists size_info text;
alter table public.stock_codes add column if not exists color text;
alter table public.stock_codes add column if not exists supplier_part_no text;
alter table public.stock_codes add column if not exists official_unit text references public.units(code);
alter table public.stock_codes add column if not exists third_party_code text;
alter table public.stock_codes add column if not exists classification_1 text;
alter table public.stock_codes add column if not exists classification_2 text;
create index if not exists stock_codes_official_unit on public.stock_codes(official_unit);

alter table public.inventory_items add column if not exists official_unit text references public.units(code);
alter table public.inventory_items add column if not exists official_qty numeric(18,3);
create index if not exists inventory_items_official_unit on public.inventory_items(official_unit);

alter table public.category_codes add column if not exists parent_code text references public.category_codes(code);
alter table public.category_codes add column if not exists is_deleted boolean not null default false;
alter table public.category_codes add column if not exists transaction_allowed boolean not null default true;
create index if not exists category_codes_parent on public.category_codes(parent_code);
alter table public.commodity_codes add column if not exists is_deleted boolean not null default false;

-- A deleted code is no longer offered where only active codes are listed.
create or replace function public.core_deleted_is_inactive() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.is_deleted then new.is_active := false; end if;
  return new;
end $$;
create trigger deleted_inactive before insert or update on public.category_codes for each row execute function public.core_deleted_is_inactive();
create trigger deleted_inactive before insert or update on public.commodity_codes for each row execute function public.core_deleted_is_inactive();

alter table public.warehouses add column if not exists description text;
alter table public.warehouses add column if not exists include_in_stock_totals boolean not null default true;
alter table public.warehouses add column if not exists withdrawal_allowed boolean not null default true;

alter table public.fin_cost_types add column if not exists description text;

-- ───────────── New lists ─────────────
create table public.invoice_addresses (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  title      text not null,
  address    text,
  is_deleted boolean not null default false
);

alter table public.divisions add column if not exists country_code text;
alter table public.divisions add column if not exists invoice_address_ids uuid[];
alter table public.divisions add column if not exists authorized_roles text[];
alter table public.divisions add column if not exists logo text check (logo is null or (logo like 'data:image/%' and length(logo) <= 300000));

create table public.countries_cities (
  id      uuid primary key default gen_random_uuid(),
  org_id  uuid not null default public.current_org() references public.organizations(id),
  country text not null,
  city    text,
  code    text
);
create unique index countries_cities_uq on public.countries_cities(org_id, lower(country), lower(coalesce(city, '')));

create table public.currencies (
  id     uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org() references public.organizations(id),
  code   text not null,
  name   text not null,
  unique (org_id, code)
);

create table public.buyers (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  user_id       uuid not null references auth.users(id) on delete cascade,
  display_name  text,
  phone         text,
  fax           text,
  email         text,
  company_title text,
  unique (org_id, user_id)
);
create index buyers_user on public.buyers(user_id);

create table public.job_numbers (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org() references public.organizations(id),
  project_id      uuid references public.projects(id) on delete cascade,
  job_no          text not null,
  alias           text,
  description     text,
  currency        text,
  is_default      boolean not null default false,
  for_procurement boolean not null default true,
  for_tnl         boolean not null default true,
  unique (org_id, job_no)
);
create index job_numbers_project on public.job_numbers(project_id);
create unique index job_numbers_one_default on public.job_numbers(project_id) where is_default;

create table public.material_types (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  project_id uuid references public.projects(id) on delete cascade,   -- empty: common to all projects
  name       text not null,
  unique nulls not distinct (org_id, project_id, name)
);
create index material_types_project on public.material_types(project_id);

create table public.reference_variables (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  group_code  text not null,
  description text not null
);
create table public.reference_project_variables (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id) on delete cascade,
  group_code  text not null,
  description text not null
);
create index reference_project_variables_project on public.reference_project_variables(project_id);

create table public.sections (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  job_number_id uuid references public.job_numbers(id) on delete set null,
  name          text not null,
  description   text
);
create index sections_job on public.sections(job_number_id);

create table public.warehouse_transaction_users (
  id     uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org() references public.organizations(id),
  alias  text not null,
  unique (org_id, alias)
);

create table public.template_groups (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null default public.current_org() references public.organizations(id),
  name                text not null,
  template_type_group text,
  template_type       text,
  description         text
);
create table public.doc_templates (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org() references public.organizations(id),
  name            text not null,
  description     text,
  document_type   text,
  template_type   text,
  group_code      text,
  is_confidential boolean not null default false
);

create table public.accounting_export_settings (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null default public.current_org() references public.organizations(id),
  project_id           uuid not null references public.projects(id) on delete cascade,
  export_enabled       boolean not null default false,
  use_division_mapping boolean not null default false,
  use_po_company       boolean not null default false,
  unique (project_id)
);
create index accounting_export_settings_org on public.accounting_export_settings(org_id);

create table public.po_types (
  id                        uuid primary key default gen_random_uuid(),
  org_id                    uuid not null default public.current_org() references public.organizations(id),
  project_id                uuid references public.projects(id) on delete cascade,
  po_type                   text not null,
  description               text,
  type_class                text,
  has_external_integration      boolean not null default false,
  delivery_creation_disabled boolean not null default false,
  is_default                boolean not null default false,
  is_urgent                 boolean not null default false,
  default_subject_type      text,
  in_group_po               boolean not null default false,
  material_main_po          boolean not null default false,
  is_deleted                boolean not null default false,
  unique nulls not distinct (org_id, project_id, po_type)
);
create index po_types_project on public.po_types(project_id);

create table public.mr_types (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null default public.current_org() references public.organizations(id),
  project_id           uuid references public.projects(id) on delete cascade,
  mr_type              text not null,
  description          text,
  type_class           text,
  has_external_integration boolean not null default false,
  is_default           boolean not null default false,
  default_po_type_id   uuid references public.po_types(id) on delete set null,
  is_deleted           boolean not null default false,
  unique nulls not distinct (org_id, project_id, mr_type)
);
create index mr_types_project on public.mr_types(project_id);
create index mr_types_po_type on public.mr_types(default_po_type_id);

create table public.form_templates (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  project_id    uuid references public.projects(id) on delete cascade,
  name          text not null,
  document_type text,
  mr_po_type    text,
  is_active     boolean not null default true,
  is_deleted    boolean not null default false
);
create index form_templates_project on public.form_templates(project_id);

create table public.companies (
  id     uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org() references public.organizations(id),
  name   text not null,
  code   text,
  unique (org_id, name)
);
create table public.equipment_brands (
  id     uuid primary key default gen_random_uuid(),
  org_id uuid not null default public.current_org() references public.organizations(id),
  name   text not null,
  unique (org_id, name)
);

-- A material can belong to more than one group (stock_codes.group_code stays the main one).
create table public.stock_code_groups (
  org_id     uuid not null default public.current_org() references public.organizations(id),
  stock_code text not null references public.stock_codes(code) on delete cascade on update cascade,
  group_code text not null references public.material_groups(code) on delete cascade on update cascade,
  primary key (org_id, stock_code, group_code)
);
create index stock_code_groups_code on public.stock_code_groups(stock_code);
create index stock_code_groups_group on public.stock_code_groups(group_code);

create table public.report_schedules (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org() references public.organizations(id),
  report_key      text not null,
  report_template text,
  mail_subject    text,
  mail_content    text,
  period          text not null,              -- cron expression: minute hour day month weekday
  is_disabled     boolean not null default false,
  recipient_ids   uuid[],                     -- members of the organisation
  last_try_at     timestamptz,
  last_try_status text
);
create index report_schedules_org on public.report_schedules(org_id);

-- ───────────── Touch columns on every list ─────────────
do $$ declare t text; begin
  foreach t in array array['units','stock_codes','material_groups','category_codes','commodity_codes','divisions','warehouses','fin_cost_types',
      'invoice_addresses','countries_cities','currencies','buyers','job_numbers','material_types','reference_variables','reference_project_variables',
      'sections','warehouse_transaction_users','template_groups','doc_templates','accounting_export_settings','po_types','mr_types','form_templates',
      'companies','equipment_brands','report_schedules'] loop
    execute format('alter table public.%I add column if not exists updated_by uuid references auth.users(id) on delete set null', t);
    execute format('alter table public.%I add column if not exists updated_at timestamptz', t);
    execute format('create index if not exists %I on public.%I(updated_by)', t || '_updated_by', t);
    execute format('create trigger zz_touch before insert or update on public.%I for each row execute function public.core_touch()', t);
  end loop;
end $$;

-- ───────────── Permissions ─────────────
create temporary table _new(t text primary key, module text, en text, tr text) on commit preserve rows;
insert into _new values
  ('invoice_addresses','anaveri','Invoice address','Fatura adresi'),
  ('countries_cities','anaveri','Country and city','Ülke ve şehir'),
  ('currencies','anaveri','Currency','Para birimi'),
  ('buyers','anaveri','Buyer','Satın almacı'),
  ('job_numbers','anaveri','Job number','İş numarası'),
  ('material_types','anaveri','Material type','Malzeme tipi'),
  ('reference_variables','anaveri','Reference variable','Referans değişkeni'),
  ('reference_project_variables','anaveri','Project reference variable','Proje referans değişkeni'),
  ('sections','anaveri','Section','Bölüm (saha)'),
  ('warehouse_transaction_users','anaveri','Warehouse transaction user','Ambar işlem kullanıcısı'),
  ('template_groups','anaveri','Template group','Şablon grubu'),
  ('doc_templates','anaveri','Document template','Belge şablonu'),
  ('accounting_export_settings','anaveri','Accounting export setting','Muhasebe aktarım ayarı'),
  ('po_types','anaveri','PO type','Sipariş tipi'),
  ('mr_types','anaveri','MR type','Talep tipi'),
  ('form_templates','anaveri','Dynamic form template','Dinamik form şablonu'),
  ('companies','anaveri','Company','Şirket'),
  ('equipment_brands','anaveri','Equipment brand','Ekipman markası'),
  ('stock_code_groups','anaveri','Material group membership','Malzeme grubu üyeliği'),
  ('report_schedules','rapor','Scheduled report mail','Zamanlanmış rapor e-postası');

insert into public.permissions(key, module, name_en, name_tr)
  select module || '.' || t || '.' || a, module, en || ': ' || a, tr || ': ' || atr
  from _new cross join (values ('create','oluştur'), ('change','değiştir'), ('delete','sil')) v(a, atr)
on conflict do nothing;

-- Buttons on the older lists (bulk actions, spreadsheet upload) and on the authorised-users screen.
insert into public.permissions(key, module, name_en, name_tr) values
  ('anaveri.stock_codes.change','anaveri','Materials: assign to groups','Malzemeler: gruba ata'),
  ('anaveri.stock_codes.delete','anaveri','Materials: delete selected','Malzemeler: seçilenleri sil'),
  ('anaveri.stock_codes.import','anaveri','Materials: spreadsheet upload','Malzemeler: Excel yükle'),
  ('anaveri.commodity_codes.import','anaveri','Commodities: spreadsheet upload','Emtia kodları: Excel yükle'),
  ('anaveri.warehouses.import','anaveri','Warehouses and locations: spreadsheet upload','Ambar ve lokasyonlar: Excel yükle'),
  ('anaveri.warehouse_transaction_users.import','anaveri','Warehouse transaction users: spreadsheet upload','Ambar işlem kullanıcıları: Excel yükle'),
  ('warehouse.warehouse_users.create','warehouse','Warehouse authorised user: add','Ambar yetkilisi: ekle'),
  ('warehouse.warehouse_users.delete','warehouse','Warehouse authorised user: remove','Ambar yetkilisi: çıkar')
on conflict do nothing;

insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (
    select module || '.' || t || '.' || a as key from _new cross join (values ('create'), ('change'), ('delete')) v(a)
    union all select unnest(array['anaveri.stock_codes.change','anaveri.stock_codes.delete','anaveri.stock_codes.import',
      'anaveri.commodity_codes.import','anaveri.warehouses.import','anaveri.warehouse_transaction_users.import',
      'warehouse.warehouse_users.create','warehouse.warehouse_users.delete'])) k
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

create trigger ac_perm before insert or update or delete on public.warehouse_users
  for each row execute function public.core_check_action('warehouse');

-- ───────────── Organisation wall ─────────────
do $$ declare r record; begin
  for r in select t, module from _new loop
    execute format('alter table public.%I enable row level security', r.t);
    execute format('revoke all on public.%I from anon', r.t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', r.t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', r.t);
    execute format('create policy add on public.%I for insert to authenticated with check (public.has_perm(org_id, %L))', r.t, r.module || '.' || r.t || '.create');
    execute format('create policy change on public.%I for update to authenticated using (public.has_perm(org_id, %L)) with check (public.has_perm(org_id, %L))', r.t, r.module || '.' || r.t || '.change', r.module || '.' || r.t || '.change');
    execute format('create policy remove on public.%I for delete to authenticated using (public.has_perm(org_id, %L))', r.t, r.module || '.' || r.t || '.delete');
  end loop;
end $$;

-- References must stay inside the organisation.
do $$ declare r record; begin
  for r in select * from (values
    ('job_numbers', '''project_id:projects:id'''),
    ('material_types', '''project_id:projects:id'''),
    ('reference_project_variables', '''project_id:projects:id'''),
    ('sections', '''job_number_id:job_numbers:id'''),
    ('accounting_export_settings', '''project_id:projects:id'''),
    ('po_types', '''project_id:projects:id'''),
    ('mr_types', '''project_id:projects:id'',''default_po_type_id:po_types:id'''),
    ('form_templates', '''project_id:projects:id'''),
    ('stock_code_groups', '''stock_code:stock_codes:code'',''group_code:material_groups:code''')) v(t, refs) loop
    execute format('create trigger aa_fill_org before insert or update on public.%I for each row execute function public.core_fill_wall(''org_id'', %s)', r.t, r.refs);
  end loop;
end $$;
drop table _new;

-- ───────────── Starting rows ─────────────
-- Every project has its own job number as the default one (and a new project gets it too).
insert into public.job_numbers(org_id, project_id, job_no, description, is_default)
  select org_id, id, job_no, name, true from public.projects where org_id is not null
on conflict do nothing;

create or replace function public.core_project_job_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.org_id is not null then
    insert into job_numbers(org_id, project_id, job_no, description, is_default)
      values (new.org_id, new.id, new.job_no, new.name, true) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger projects_job_number after insert on public.projects for each row execute function public.core_project_job_number();

insert into public.currencies(org_id, code, name)
  select o.id, c.code, c.name from public.organizations o
  cross join (values ('TRY','Türk lirası'), ('USD','US Dollar'), ('EUR','Euro'), ('GBP','Pound Sterling')) c(code, name)
on conflict do nothing;

insert into ops.schema_versions(version) values ('0108_lookup_tables') on conflict do nothing;
