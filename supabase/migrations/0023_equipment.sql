-- M9 · Equipment (plant and machinery) · Board Round 36
-- Independent department split from the Site module. Model: Tenna (mixed fleet, reservation/dispatch), HCSS Equipment360 (work order, PM, mechanic),
-- Trimble Viewpoint Vista Equipment (internal rental revenue → job cost), Hilti ON!Track / ToolWatch (small tool custody, calibration lock).
--
--  Class (eq_classes: default internal rate, PM interval, required documents, checklist)
--   └─ Asset (eq_assets) ─┬─ document (eq_documents → optional DCC document)   → document lock
--                         ├─ inspection (eq_inspections: daily / periodic / mobilisation)
--                         ├─ work order (eq_work_orders ← PM plan eq_pm_plans, fault report)
--                         ├─ external rental (eq_rentals → PO)
--                         └─ custody (eq_tool_checkouts: small tools)
--  Project request (eq_requests) → allocation / dispatch (eq_assignments: rate snapshot) → daily usage (eq_usage) → internal rent (eq_charges, WPS + cost code)
--  Operator documents (eq_operators).
-- Re-runnable.

-- ───────────── Department permission ─────────────
-- Department member: admin or a member of a team whose department is EQUIPMENT (EQP-CENTRAL head office, EQP-<job no> project team; O-01).
create or replace function public.eq_is_dept() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from team_members tm join teams t on t.code = tm.team_code
    where tm.user_id = auth.uid() and t.department = 'EQUIPMENT' and coalesce(t.is_active, true));
$$;

insert into public.teams (code, name, scope, department) values ('EQP-CENTRAL', 'Makina Ekipman · Merkez', 'central', 'EQUIPMENT')
on conflict (code) do nothing;

-- ───────────── Number counter ─────────────
create table if not exists public.eq_counters (prefix text primary key, n int not null default 0);
create or replace function public.eq_next(p text) returns text
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  insert into eq_counters(prefix, n) values (p, 1) on conflict (prefix) do update set n = eq_counters.n + 1 returning n into v;
  return p || '-' || lpad(v::text, 6, '0');
end $$;

-- ───────────── Settings ─────────────
create table if not exists public.eq_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into public.eq_settings(key, value) values
  ('fuel_price', '{"amount": 1.35, "currency": "EUR"}'),
  ('expiry_warn_days', '30'),
  ('standby_pct', '50'),
  ('idle_rule', '{"days": 7, "avg_hours": 2}')
on conflict (key) do nothing;

-- ───────────── Classes ─────────────
create table if not exists public.eq_classes (
  code text primary key,                                  -- EXC, MCR, GEN …
  name text not null,
  grp text not null check (grp in ('HEAVY', 'LIFT', 'POWER', 'TRANSPORT', 'TOOL')),
  charge_basis text not null default 'HOUR' check (charge_basis in ('HOUR', 'DAY', 'MONTH')),
  rate_hour numeric(14,2), rate_standby_hour numeric(14,2), rate_day numeric(14,2), rate_month numeric(14,2),
  currency text not null default 'EUR',
  shift_hours numeric(4,1) not null default 10,           -- utilisation rate denominator
  pm_hours int, pm_days int,                              -- default maintenance interval
  periodic_months int,                                    -- statutory periodic inspection interval (company setting; verify against regulations)
  required_docs text[] not null default '{}',             -- the asset is locked if missing / expired
  operator_cert text,                                     -- document type required of the operator (not required if empty)
  checklist text[] not null default '{}',                 -- pre-use daily check items
  sort int not null default 0
);

-- ───────────── Operators ─────────────
create table if not exists public.eq_operators (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  employer_vendor_id uuid references public.vendors(id) on delete set null,   -- our own staff if empty
  employee_no text, phone text,
  cert_type text,                                         -- MYK level certificate, class G driving licence, operator certificate
  cert_no text, cert_expires date,
  classes text[] not null default '{}',                   -- classes they can operate
  is_active boolean not null default true,
  note text,
  created_at timestamptz not null default now()
);

-- ───────────── External rental (from vendor) ─────────────
create table if not exists public.eq_rentals (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default public.eq_next('ERH'),
  vendor_id uuid references public.vendors(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  class_code text references public.eq_classes(code),
  description text not null,
  wet boolean not null default false,                     -- with operator (wet) / without operator (dry)
  mr_code text, po_code text,                             -- Procurement chain (P-01: MR starts from WPS)
  rate_basis text not null default 'MONTH' check (rate_basis in ('HOUR', 'DAY', 'WEEK', 'MONTH')),
  rate numeric(14,2) not null default 0, currency text not null default 'EUR',
  min_days int not null default 0,                        -- minimum rental period
  markup_pct numeric(6,2) not null default 0,             -- markup when passed on to the project as internal rent
  on_hire date, planned_off_hire date, off_hire date,
  status text not null default 'ON_HIRE' check (status in ('PLANNED', 'ON_HIRE', 'OFF_HIRE_REQ', 'OFF_HIRED', 'CANCELLED')),
  note text,
  created_at timestamptz not null default now()
);

-- ───────────── Asset ─────────────
create table if not exists public.eq_assets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                              -- EQ-EXC-0012
  name text not null,
  class_code text not null references public.eq_classes(code),
  ownership text not null default 'OWN' check (ownership in ('OWN', 'RENT', 'RENT_WET', 'SUBCON')),
  make text, model text, year int, serial_no text, plate text, capacity text,
  vendor_id uuid references public.vendors(id) on delete set null,          -- rented/subcontractor: its owner
  rental_id uuid references public.eq_rentals(id) on delete set null,
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'ASSIGNED', 'IN_TRANSIT', 'BREAKDOWN', 'SERVICE', 'DISPOSED')),
  project_id uuid references public.projects(id) on delete set null,        -- project it is currently on
  yard text, location text,
  hour_meter numeric(12,1), odometer numeric(12,1), meter_at timestamptz,
  telematics_id text, tracker_code text,                  -- may be the same device as lg_tracker
  purchase_date date, purchase_cost numeric(16,2), book_value numeric(16,2),
  rate_hour numeric(14,2), rate_standby_hour numeric(14,2), rate_day numeric(14,2), rate_month numeric(14,2), currency text, -- from class if empty
  qr_token text unique default replace(gen_random_uuid()::text, '-', ''),
  legacy_equipment_id uuid unique,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists eq_assets_project on public.eq_assets(project_id, status);
alter table public.eq_rentals add column if not exists asset_id uuid references public.eq_assets(id) on delete set null;

-- ───────────── Documents ─────────────
create table if not exists public.eq_documents (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid references public.eq_assets(id) on delete cascade,
  operator_id uuid references public.eq_operators(id) on delete cascade,
  doc_type text not null check (doc_type in ('PERIODIC', 'INSURANCE', 'TRAFFIC', 'REGISTRATION', 'VEH_INSPECTION', 'EMISSION', 'CE', 'LOAD_CHART', 'MANUAL', 'CALIBRATION', 'WARRANTY', 'OPERATOR_CERT', 'OTHER')),
  number text, issuer text,
  issued_on date, expires_on date,
  file_path text,                                         -- attachments bucket (equipment/…)
  dcc_document_id uuid references public.dc_documents(id) on delete set null,   -- document submitted to the client is in DCC
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (asset_id is not null or operator_id is not null)
);
create index if not exists eq_documents_asset on public.eq_documents(asset_id, doc_type, expires_on);

-- ───────────── Project request ─────────────
create table if not exists public.eq_requests (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default public.eq_next('EQR'),
  project_id uuid not null references public.projects(id) on delete cascade,
  class_code text not null references public.eq_classes(code),
  qty int not null default 1 check (qty > 0),
  description text,
  wps_code text, cost_code text,
  need_from date not null, need_to date,
  operator_required boolean not null default false,
  priority text not null default 'NORMAL' check (priority in ('LOW', 'NORMAL', 'HIGH', 'URGENT')),
  status text not null default 'REQUESTED' check (status in ('REQUESTED', 'APPROVED', 'PARTIAL', 'FULFILLED', 'REJECTED', 'CANCELLED')),
  source text check (source in ('OWN', 'RENT')),          -- department decision: own fleet or external rental
  mr_code text,                                           -- MR opened for external rental
  decision_note text,
  requested_by uuid default auth.uid(),
  requested_name text,
  created_at timestamptz not null default now()
);

-- ───────────── Allocation / dispatch ─────────────
create table if not exists public.eq_assignments (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default public.eq_next('EQA'),
  request_id uuid references public.eq_requests(id) on delete set null,
  asset_id uuid not null references public.eq_assets(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  wps_code text, cost_code text,
  start_date date not null, end_date date,                -- planned
  actual_start date, actual_end date,
  status text not null default 'PLANNED' check (status in ('PLANNED', 'MOBILIZING', 'ON_SITE', 'DEMOBILIZING', 'RETURNED', 'CANCELLED')),
  charge_basis text not null default 'HOUR' check (charge_basis in ('HOUR', 'DAY', 'MONTH')),
  rate_hour numeric(14,2), rate_standby_hour numeric(14,2), rate_day numeric(14,2), rate_month numeric(14,2), currency text not null default 'EUR',
  trip_code text,                                          -- Logistics: mobilisation trip (L-03)
  note text,
  created_at timestamptz not null default now()
);
create index if not exists eq_assignments_asset on public.eq_assignments(asset_id, status);

-- ───────────── Daily usage ─────────────
create table if not exists public.eq_usage (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.eq_assets(id) on delete cascade,
  assignment_id uuid references public.eq_assignments(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  work_date date not null,
  work_hours numeric(5,2) not null default 0 check (work_hours between 0 and 24),
  standby_hours numeric(5,2) not null default 0 check (standby_hours between 0 and 24),   -- ready on site, no work (standby)
  breakdown_hours numeric(5,2) not null default 0 check (breakdown_hours between 0 and 24), -- breakdown: not charged to the project
  meter_end numeric(12,1), odometer_end numeric(12,1),
  fuel_lt numeric(10,2) not null default 0,
  operator_id uuid references public.eq_operators(id) on delete set null,
  operator_name text,
  wps_code text, cost_code text,
  source text not null default 'MANUAL' check (source in ('MANUAL', 'OPERATOR', 'TELEMATICS', 'LEGACY')),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists eq_usage_day on public.eq_usage(asset_id, work_date, coalesce(cost_code, ''));
create index if not exists eq_usage_project on public.eq_usage(project_id, work_date);

-- ───────────── Internal rent ─────────────
create table if not exists public.eq_charges (
  id uuid primary key default gen_random_uuid(),
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  project_id uuid not null references public.projects(id) on delete cascade,
  asset_id uuid not null references public.eq_assets(id) on delete cascade,
  assignment_id uuid references public.eq_assignments(id) on delete set null,
  wps_code text, cost_code text,
  basis text not null,
  qty_work numeric(12,2) not null default 0, qty_standby numeric(12,2) not null default 0,
  rate numeric(14,2), rate_standby numeric(14,2),
  fuel_lt numeric(12,2) not null default 0, fuel_amount numeric(16,2) not null default 0,
  amount numeric(16,2) not null default 0,               -- rent + fuel
  currency text not null default 'EUR',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'POSTED')),
  posted_at timestamptz, posted_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists eq_charges_period on public.eq_charges(period, project_id);

-- ───────────── Maintenance ─────────────
create table if not exists public.eq_pm_plans (
  id uuid primary key default gen_random_uuid(),
  class_code text references public.eq_classes(code) on delete cascade,
  asset_id uuid references public.eq_assets(id) on delete cascade,      -- if set, this asset only
  name text not null,                                     -- 250-hour service, annual maintenance
  every_hours int, every_days int,
  tasks text[] not null default '{}',
  is_active boolean not null default true,
  check (class_code is not null or asset_id is not null),
  check (every_hours is not null or every_days is not null)
);

create table if not exists public.eq_inspections (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default public.eq_next('EIN'),
  asset_id uuid not null references public.eq_assets(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  kind text not null check (kind in ('DAILY', 'PERIODIC', 'MOBILIZATION', 'RETURN')),
  insp_date date not null default current_date,
  inspector text, company text,                           -- periodic: authorised person / body
  result text not null check (result in ('PASS', 'PASS_NOTES', 'FAIL')),
  items jsonb not null default '[]',                      -- [{ "item": "...", "ok": true, "note": "" }]
  meter numeric(12,1),
  report_no text, next_due date,
  work_order_id uuid,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists eq_inspections_asset on public.eq_inspections(asset_id, insp_date desc);

create table if not exists public.eq_work_orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default public.eq_next('EWO'),
  asset_id uuid not null references public.eq_assets(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  kind text not null check (kind in ('PM', 'CM', 'BREAKDOWN', 'INSPECTION', 'MODIFICATION')),
  pm_plan_id uuid references public.eq_pm_plans(id) on delete set null,
  inspection_id uuid references public.eq_inspections(id) on delete set null,
  title text not null, description text,
  priority text not null default 'MED' check (priority in ('LOW', 'MED', 'HIGH', 'CRIT')),
  status text not null default 'OPEN' check (status in ('REQUESTED', 'OPEN', 'IN_PROGRESS', 'WAIT_PARTS', 'DONE', 'CANCELLED')),
  requested_by text, mechanic text,
  meter_at numeric(12,1),
  opened_at timestamptz not null default now(), started_at timestamptz, done_at timestamptz,
  down_start timestamptz, down_end timestamptz,           -- downtime (availability KPI)
  labor_hours numeric(8,2) not null default 0, labor_cost numeric(14,2) not null default 0,
  parts_cost numeric(14,2) not null default 0, external_cost numeric(14,2) not null default 0, currency text not null default 'EUR',
  po_code text, warranty boolean not null default false,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists eq_wo_asset on public.eq_work_orders(asset_id, status);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'eq_inspections_wo_fk') then
    alter table public.eq_inspections add constraint eq_inspections_wo_fk foreign key (work_order_id) references public.eq_work_orders(id) on delete set null;
  end if;
end $$;

-- ───────────── Small tool custody ─────────────
create table if not exists public.eq_tool_checkouts (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.eq_assets(id) on delete cascade,
  to_kind text not null default 'PERSON' check (to_kind in ('PERSON', 'PROJECT', 'VENDOR', 'ASSET')),
  to_name text not null,
  project_id uuid references public.projects(id) on delete set null,
  out_at timestamptz not null default now(), due_back date, back_at timestamptz,
  out_condition text, back_condition text,
  status text not null default 'OUT' check (status in ('OUT', 'RETURNED', 'LOST', 'DAMAGED')),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists eq_tool_one_out on public.eq_tool_checkouts(asset_id) where status = 'OUT';

-- ───────────── Compliance (document lock) ─────────────
-- Status: VALID · EXPIRING (within the warning days) · EXPIRED · MISSING (a required class document does not exist at all)
create or replace view public.eq_doc_status with (security_invoker = true) as
with req as (
  select a.id asset_id, unnest(c.required_docs) doc_type from eq_assets a join eq_classes c on c.code = a.class_code where a.status <> 'DISPOSED'
), last as (
  select distinct on (asset_id, doc_type) asset_id, doc_type, id, number, expires_on, issuer, dcc_document_id
  from eq_documents where asset_id is not null order by asset_id, doc_type, expires_on desc nulls first
), warn as (select coalesce((select (value #>> '{}')::int from eq_settings where key = 'expiry_warn_days'), 30) d)
select coalesce(r.asset_id, l.asset_id) asset_id, coalesce(r.doc_type, l.doc_type) doc_type, (r.doc_type is not null) mandatory,
  l.id document_id, l.number, l.issuer, l.expires_on, l.dcc_document_id,
  case when l.id is null then 'MISSING'
       when l.expires_on is null then 'VALID'
       when l.expires_on < current_date then 'EXPIRED'
       when l.expires_on <= current_date + (select d from warn) then 'EXPIRING'
       else 'VALID' end state
from req r full join last l on l.asset_id = r.asset_id and l.doc_type = r.doc_type;

create or replace view public.eq_asset_compliance with (security_invoker = true) as
select a.id asset_id,
  count(*) filter (where d.mandatory and d.state = 'MISSING') missing,
  count(*) filter (where d.mandatory and d.state = 'EXPIRED') expired,
  count(*) filter (where d.state = 'EXPIRING') expiring,
  coalesce((select i.result = 'FAIL' from eq_inspections i where i.asset_id = a.id order by i.insp_date desc, i.created_at desc limit 1), false) last_insp_fail,
  (count(*) filter (where d.mandatory and d.state in ('MISSING', 'EXPIRED')) > 0
    or coalesce((select i.result = 'FAIL' from eq_inspections i where i.asset_id = a.id order by i.insp_date desc, i.created_at desc limit 1), false)) locked
from eq_assets a left join eq_doc_status d on d.asset_id = a.id
group by a.id;

-- A locked asset cannot be mobilised or started on site (ToolWatch/Fabrico "calibration lock" logic).
create or replace function public.eq_assignment_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare lk boolean; why text;
begin
  -- Only migration / demo data (server side) bypasses the lock: set_config('eq.bypass_lock','on', true)
  if new.status in ('MOBILIZING', 'ON_SITE') and (tg_op = 'INSERT' or old.status is distinct from new.status) and coalesce(current_setting('eq.bypass_lock', true), '') <> 'on' then
    select locked, format('%s eksik, %s süresi geçmiş belge%s', missing, expired, case when last_insp_fail then ', son muayene RET' else '' end)
      into lk, why from eq_asset_compliance where asset_id = new.asset_id;
    if coalesce(lk, false) then raise exception 'Ekipman kilitli (%): belgeleri tamamlayın ya da muayeneyi geçirin.', why using errcode = 'P0001'; end if;
  end if;
  if new.status = 'ON_SITE' and new.actual_start is null then new.actual_start := current_date; end if;
  if new.status = 'RETURNED' and new.actual_end is null then new.actual_end := current_date; end if;
  return new;
end $$;
drop trigger if exists eq_assignment_guard on public.eq_assignments;
create trigger eq_assignment_guard before insert or update on public.eq_assignments for each row execute function public.eq_assignment_guard();

-- Allocation status is reflected on the asset card.
create or replace function public.eq_assignment_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('MOBILIZING', 'DEMOBILIZING') then
    update eq_assets set status = 'IN_TRANSIT', updated_at = now() where id = new.asset_id and status not in ('BREAKDOWN', 'SERVICE', 'DISPOSED');
  elsif new.status = 'ON_SITE' then
    update eq_assets set status = case when status in ('BREAKDOWN', 'SERVICE') then status else 'ASSIGNED' end, project_id = new.project_id, updated_at = now() where id = new.asset_id;
  elsif new.status in ('RETURNED', 'CANCELLED') and (tg_op = 'UPDATE' and old.status in ('MOBILIZING', 'ON_SITE', 'DEMOBILIZING')) then
    update eq_assets set status = case when status in ('BREAKDOWN', 'SERVICE', 'DISPOSED') then status else 'AVAILABLE' end, project_id = null, location = null, updated_at = now()
    where id = new.asset_id and not exists (select 1 from eq_assignments x where x.asset_id = new.asset_id and x.id <> new.id and x.status = 'ON_SITE');
  end if;
  return null;
end $$;
drop trigger if exists eq_assignment_sync on public.eq_assignments;
create trigger eq_assignment_sync after insert or update of status on public.eq_assignments for each row execute function public.eq_assignment_sync();

-- An open breakdown work order sets the asset to "Breakdown"; on closing it returns to its previous status.
create or replace function public.eq_wo_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare onsite boolean;
begin
  if new.kind = 'BREAKDOWN' and new.status in ('OPEN', 'IN_PROGRESS', 'WAIT_PARTS') then
    update eq_assets set status = 'BREAKDOWN', updated_at = now() where id = new.asset_id and status <> 'DISPOSED';
    if new.down_start is null then update eq_work_orders set down_start = now() where id = new.id; end if;
  elsif new.status in ('DONE', 'CANCELLED') and tg_op = 'UPDATE' and old.status not in ('DONE', 'CANCELLED') then
    if new.done_at is null then update eq_work_orders set done_at = now(), down_end = coalesce(down_end, now()) where id = new.id; end if;
    if not exists (select 1 from eq_work_orders w where w.asset_id = new.asset_id and w.id <> new.id and w.kind = 'BREAKDOWN' and w.status in ('OPEN', 'IN_PROGRESS', 'WAIT_PARTS')) then
      select exists (select 1 from eq_assignments x where x.asset_id = new.asset_id and x.status = 'ON_SITE') into onsite;
      update eq_assets set status = case when onsite then 'ASSIGNED' else 'AVAILABLE' end, updated_at = now() where id = new.asset_id and status in ('BREAKDOWN', 'SERVICE');
    end if;
  end if;
  return null;
end $$;
drop trigger if exists eq_wo_sync on public.eq_work_orders;
create trigger eq_wo_sync after insert or update of status on public.eq_work_orders for each row execute function public.eq_wo_sync();

-- Usage: the meter is updated; project/WPS/cost code are filled from the active allocation.
create or replace function public.eq_usage_fill() returns trigger
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  if new.assignment_id is null then
    select id, project_id, wps_code, cost_code into a from eq_assignments
    where asset_id = new.asset_id and status in ('ON_SITE', 'DEMOBILIZING', 'RETURNED') and coalesce(actual_start, start_date) <= new.work_date and coalesce(actual_end, new.work_date) >= new.work_date
    order by coalesce(actual_start, start_date) desc limit 1;
    if a.id is not null then
      new.assignment_id := a.id; new.project_id := coalesce(new.project_id, a.project_id);
      new.wps_code := coalesce(new.wps_code, a.wps_code); new.cost_code := coalesce(new.cost_code, a.cost_code);
    end if;
  end if;
  if new.operator_id is not null and new.operator_name is null then select name into new.operator_name from eq_operators where id = new.operator_id; end if;
  return new;
end $$;
drop trigger if exists eq_usage_fill on public.eq_usage;
create trigger eq_usage_fill before insert on public.eq_usage for each row execute function public.eq_usage_fill();

create or replace function public.eq_usage_meter() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update eq_assets set hour_meter = greatest(coalesce(hour_meter, 0), coalesce(new.meter_end, 0)),
    odometer = greatest(coalesce(odometer, 0), coalesce(new.odometer_end, 0)), meter_at = now(), updated_at = now()
  where id = new.asset_id and (new.meter_end is not null or new.odometer_end is not null);
  return null;
end $$;
drop trigger if exists eq_usage_meter on public.eq_usage;
create trigger eq_usage_meter after insert or update of meter_end, odometer_end on public.eq_usage for each row execute function public.eq_usage_meter();

-- ───────────── Internal rent calculation ─────────────
-- HOUR: working hours × hourly + standby hours × standby rate (breakdown hours not charged) · DAY: days on site × daily · MONTH: monthly × days on site / days in month.
-- Fuel: litres × price from settings, on the same line. Lines are broken down by WPS + cost code. Drafts are deleted and recalculated; finalised ones are kept.
create or replace function public.eq_charge_run(p_period text) returns int
language plpgsql security definer set search_path = public as $$
declare d0 date := to_date(p_period || '-01', 'YYYY-MM-DD'); d1 date; fp numeric; n int;
begin
  if not public.eq_is_dept() then raise exception 'Yalnız Makina Ekipman departmanı iç kira hesaplar.' using errcode = '42501'; end if;
  d1 := (d0 + interval '1 month' - interval '1 day')::date;
  select coalesce((value->>'amount')::numeric, 0) into fp from eq_settings where key = 'fuel_price';
  delete from eq_charges where period = p_period and status = 'DRAFT';

  -- Hour-based
  insert into eq_charges(period, project_id, asset_id, assignment_id, wps_code, cost_code, basis, qty_work, qty_standby, rate, rate_standby, fuel_lt, fuel_amount, amount, currency)
  select p_period, x.project_id, x.asset_id, x.id, coalesce(u.wps_code, x.wps_code), coalesce(u.cost_code, x.cost_code), 'HOUR',
    sum(u.work_hours), sum(u.standby_hours), x.rate_hour, x.rate_standby_hour, sum(u.fuel_lt), round(sum(u.fuel_lt) * coalesce(fp, 0), 2),
    round(sum(u.work_hours) * coalesce(x.rate_hour, 0) + sum(u.standby_hours) * coalesce(x.rate_standby_hour, 0) + sum(u.fuel_lt) * coalesce(fp, 0), 2), x.currency
  from eq_assignments x join eq_usage u on u.assignment_id = x.id and u.work_date between d0 and d1
  where x.charge_basis = 'HOUR'
    and not exists (select 1 from eq_charges c where c.period = p_period and c.assignment_id = x.id and c.status = 'POSTED')
  group by x.id, x.project_id, x.asset_id, coalesce(u.wps_code, x.wps_code), coalesce(u.cost_code, x.cost_code), x.rate_hour, x.rate_standby_hour, x.currency;

  -- Day / month based
  insert into eq_charges(period, project_id, asset_id, assignment_id, wps_code, cost_code, basis, qty_work, rate, fuel_lt, fuel_amount, amount, currency)
  select p_period, x.project_id, x.asset_id, x.id, x.wps_code, x.cost_code, x.charge_basis, g.days,
    case x.charge_basis when 'DAY' then x.rate_day else x.rate_month end, coalesce(f.lt, 0), round(coalesce(f.lt, 0) * coalesce(fp, 0), 2),
    round(case x.charge_basis when 'DAY' then g.days * coalesce(x.rate_day, 0) else coalesce(x.rate_month, 0) * g.days / extract(day from d1) end + coalesce(f.lt, 0) * coalesce(fp, 0), 2), x.currency
  from eq_assignments x
  cross join lateral (select greatest(0, (least(coalesce(x.actual_end, current_date, d1), d1) - greatest(coalesce(x.actual_start, x.start_date), d0)) + 1) days) g
  left join lateral (select sum(fuel_lt) lt from eq_usage u where u.assignment_id = x.id and u.work_date between d0 and d1) f on true
  where x.charge_basis in ('DAY', 'MONTH') and x.status in ('ON_SITE', 'DEMOBILIZING', 'RETURNED') and coalesce(x.actual_start, x.start_date) <= d1 and coalesce(x.actual_end, d1) >= d0 and g.days > 0
    and not exists (select 1 from eq_charges c where c.period = p_period and c.assignment_id = x.id and c.status = 'POSTED');

  get diagnostics n = row_count;
  return (select count(*) from eq_charges where period = p_period and status = 'DRAFT');
end $$;

create or replace function public.eq_charge_post(p_period text) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.eq_is_dept() then raise exception 'Yalnız Makina Ekipman departmanı kesinleştirir.' using errcode = '42501'; end if;
  update eq_charges set status = 'POSTED', posted_at = now(), posted_by = auth.uid() where period = p_period and status = 'DRAFT';
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────── Transfer of the old Site › Equipment records ─────────────
insert into public.eq_classes(code, name, grp, charge_basis, rate_hour, rate_standby_hour, rate_day, rate_month, pm_hours, pm_days, periodic_months, required_docs, operator_cert, checklist, sort) values
  ('EXC', 'Ekskavatör', 'HEAVY', 'HOUR', 62, 31, null, null, 250, null, 12, '{PERIODIC,INSURANCE}', 'MYK', '{"Motor yağı / hidrolik seviyesi","Palet / lastik","Kova dişleri ve pimler","Hidrolik hortum kaçağı","Aydınlatma, korna, geri vites alarmı","Yangın söndürücü","Emniyet kemeri"}', 10),
  ('DOZ', 'Dozer', 'HEAVY', 'HOUR', 78, 39, null, null, 250, null, 12, '{PERIODIC,INSURANCE}', 'MYK', '{"Motor yağı / hidrolik seviyesi","Palet gerginliği","Bıçak ve ripper","ROPS / FOPS kabin","Geri vites alarmı","Yangın söndürücü"}', 11),
  ('LDR', 'Yükleyici (loader / beko)', 'HEAVY', 'HOUR', 48, 24, null, null, 250, null, 12, '{PERIODIC,INSURANCE}', 'MYK', '{"Motor yağı / hidrolik seviyesi","Lastik basıncı","Kova ve bağlantılar","Fren testi","Geri vites alarmı"}', 12),
  ('GRD', 'Greyder', 'HEAVY', 'HOUR', 70, 35, null, null, 250, null, 12, '{PERIODIC,INSURANCE}', 'MYK', '{"Motor yağı","Bıçak","Lastikler","Fren testi"}', 13),
  ('RLR', 'Silindir', 'HEAVY', 'HOUR', 40, 20, null, null, 250, null, 12, '{PERIODIC,INSURANCE}', 'MYK', '{"Motor yağı","Tambur / lastik","Vibrasyon sistemi","Fren testi"}', 14),
  ('MCR', 'Mobil vinç', 'LIFT', 'HOUR', 145, 72, null, null, 250, null, 12, '{PERIODIC,INSURANCE,LOAD_CHART,TRAFFIC}', 'MYK', '{"Yük tablosu kabinde","Halat ve kanca emniyet mandalı","Limit şalteri / LMI testi","Destek ayakları ve pabuçlar","Hidrolik kaçak","Rüzgâr ölçer"}', 20),
  ('TCR', 'Kule vinç', 'LIFT', 'MONTH', null, null, null, 9800, null, 30, 12, '{PERIODIC,INSURANCE,LOAD_CHART}', 'MYK', '{"Rüzgâr ölçer","Limit şalterleri","Halat ve kanca","Fren","Ankraj / bağlantı cıvataları"}', 21),
  ('PLT', 'Personel platformu (MEWP)', 'LIFT', 'DAY', null, null, 95, null, 250, null, 12, '{PERIODIC,INSURANCE}', 'MYK', '{"Acil indirme","Sepet kapısı ve korkuluk","Eğim alarmı","Akü / yakıt","Emniyet kemeri bağlantı noktası"}', 22),
  ('TLH', 'Telehandler', 'LIFT', 'HOUR', 55, 27, null, null, 250, null, 12, '{PERIODIC,INSURANCE,LOAD_CHART}', 'MYK', '{"Yük tablosu","Çatal / ataşman kilidi","LMI","Lastikler","Fren"}', 23),
  ('PMP', 'Beton pompası', 'HEAVY', 'DAY', null, null, 640, null, 250, null, 12, '{PERIODIC,INSURANCE,TRAFFIC}', 'MYK', '{"Boru hattı ve kelepçeler","Bom hortumu","Acil stop","Destek ayakları"}', 30),
  ('TRK', 'Damperli kamyon', 'TRANSPORT', 'HOUR', 38, 15, null, null, null, 90, null, '{TRAFFIC,INSURANCE,VEH_INSPECTION,REGISTRATION}', 'DRIVER', '{"Lastikler","Frenler","Aydınlatma","Damper kilidi","Takograf"}', 40),
  ('VEH', 'Hafif ticari araç', 'TRANSPORT', 'MONTH', null, null, null, 1150, null, 180, null, '{TRAFFIC,INSURANCE,VEH_INSPECTION,REGISTRATION}', 'DRIVER', '{"Lastikler","Aydınlatma","İlk yardım çantası","Reflektör"}', 41),
  ('GEN', 'Jeneratör', 'POWER', 'DAY', null, null, 85, null, 500, 180, 12, '{PERIODIC}', null, '{"Yakıt / yağ seviyesi","Topraklama","Kaçak akım rölesi","Kablo bağlantıları"}', 50),
  ('CMP', 'Kompresör', 'POWER', 'DAY', null, null, 60, null, 500, 180, 12, '{PERIODIC}', null, '{"Basınç emniyet valfi","Hortum ve rakorlar","Yağ seviyesi"}', 51),
  ('WLD', 'Kaynak makinesi', 'POWER', 'DAY', null, null, 18, null, null, 180, 12, '{PERIODIC}', null, '{"Kablo ve pens izolasyonu","Topraklama"}', 52),
  ('LTW', 'Işık kulesi', 'POWER', 'DAY', null, null, 25, null, 500, 180, null, '{}', null, '{"Yakıt","Direk kilidi","Topraklama"}', 53),
  ('TOL', 'El aleti / küçük ekipman', 'TOOL', 'DAY', null, null, 4, null, null, 365, null, '{}', null, '{}', 60),
  ('MSR', 'Ölçüm cihazı (kalibrasyonlu)', 'TOOL', 'DAY', null, null, 12, null, null, null, null, '{CALIBRATION}', null, '{}', 61),
  ('OTH', 'Diğer', 'HEAVY', 'DAY', null, null, 50, null, null, 180, null, '{}', null, '{}', 99)
on conflict (code) do nothing;

do $$ begin
  if to_regclass('public.equipment') is not null then
    insert into eq_assets(code, name, class_code, ownership, vendor_id, serial_no, hour_meter, status, project_id, rate_day, currency, note, legacy_equipment_id)
    select e.code, e.name,
      case e.eq_type when 'crane' then 'MCR' when 'excavator' then 'EXC' when 'loader' then 'LDR' when 'truck' then 'TRK' when 'generator' then 'GEN'
        when 'compressor' then 'CMP' when 'platform' then 'PLT' when 'concrete' then 'PMP' else 'OTH' end,
      case e.ownership when 'rental' then 'RENT' when 'subcon' then 'SUBCON' else 'OWN' end,
      e.vendor_id, e.serial_plate, e.hour_meter,
      case e.status when 'breakdown' then 'BREAKDOWN' when 'service' then 'SERVICE' when 'demob' then 'AVAILABLE' else case when e.project_id is null then 'AVAILABLE' else 'ASSIGNED' end end,
      case when e.status = 'demob' then null else e.project_id end, e.daily_rate, e.currency, e.notes, e.id
    from public.equipment e
    where not exists (select 1 from eq_assets a where a.legacy_equipment_id = e.id or a.code = e.code);

    insert into eq_usage(asset_id, project_id, work_date, work_hours, standby_hours, meter_end, fuel_lt, operator_name, wps_code, source, note)
    select a.id, a.project_id, l.log_date, least(coalesce(l.hours, 0), 24), least(coalesce(l.idle_hours, 0), 24), l.meter_reading, coalesce(l.fuel_lt, 0), l.operator, l.wps_code, 'LEGACY', l.notes
    from public.equipment_logs l join eq_assets a on a.legacy_equipment_id = l.equipment_id
    where l.kind = 'usage'
    on conflict do nothing;

    -- Allocation for old records still working on a project (day-based, with the old daily cost)
    perform set_config('eq.bypass_lock', 'on', true);
    insert into eq_assignments(asset_id, project_id, start_date, actual_start, status, charge_basis, rate_day, currency, note)
    select a.id, a.project_id, coalesce((select min(work_date) from eq_usage u where u.asset_id = a.id), current_date), coalesce((select min(work_date) from eq_usage u where u.asset_id = a.id), current_date),
      'ON_SITE', 'DAY', a.rate_day, coalesce(a.currency, 'TRY'), 'Saha › Ekipman kaydından aktarıldı'
    from eq_assets a where a.legacy_equipment_id is not null and a.project_id is not null
      and not exists (select 1 from eq_assignments x where x.asset_id = a.id);
    update eq_usage u set assignment_id = x.id from eq_assignments x where x.asset_id = u.asset_id and u.assignment_id is null and u.source = 'LEGACY';
    perform set_config('eq.bypass_lock', 'off', true);
  end if;
end $$;

-- ───────────── RLS ─────────────
-- A site user changes only records they opened (a request only while "REQUESTED").
create or replace function public.eq_own_row(tbl text, r jsonb) returns boolean
language sql stable as $$
  select case when tbl = 'eq_requests' then (r->>'requested_by')::uuid = auth.uid() and r->>'status' = 'REQUESTED'
              else (r->>'created_by')::uuid = auth.uid() end;
$$;
do $$ declare t text; begin
  foreach t in array array['eq_counters','eq_settings','eq_classes','eq_operators','eq_rentals','eq_assets','eq_documents','eq_requests','eq_assignments','eq_usage','eq_charges','eq_pm_plans','eq_inspections','eq_work_orders','eq_tool_checkouts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists eq_read on public.%I', t);
    execute format('drop policy if exists eq_dept on public.%I', t);
    execute format('create policy eq_read on public.%I for select to authenticated using (public.is_active())', t);
    execute format('create policy eq_dept on public.%I for all to authenticated using (public.eq_is_dept()) with check (public.eq_is_dept())', t);
  end loop;
  -- Anyone on site: opens requests, enters daily usage and inspections, does tool custody.
  foreach t in array array['eq_requests','eq_usage','eq_inspections','eq_tool_checkouts'] loop
    execute format('drop policy if exists eq_field_ins on public.%I', t);
    execute format('drop policy if exists eq_field_upd on public.%I', t);
    execute format('create policy eq_field_ins on public.%I for insert to authenticated with check (public.is_active())', t);
    execute format('create policy eq_field_upd on public.%I for update to authenticated using (public.is_active() and public.eq_own_row(%L, to_jsonb(%I.*))) with check (public.is_active())', t, t, t);
  end loop;
end $$;
-- Fault report: anyone opens a "REQUESTED" work order, the department processes it.
drop policy if exists eq_field_req on public.eq_work_orders;
create policy eq_field_req on public.eq_work_orders for insert to authenticated with check (public.is_active() and status = 'REQUESTED');

grant execute on function public.eq_charge_run(text), public.eq_charge_post(text), public.eq_next(text), public.eq_is_dept() to authenticated;

-- ───────────── Company setup: module enabled ─────────────
update public.org_settings set value = value || '["equipment"]'::jsonb, updated_at = now()
where key = 'enabled_apps' and not (value ? 'equipment');

-- Feedback / roadmap record
insert into public.feedback (module, title, body, kind, status, release_version, release_note)
select 'Equipment', 'Makina Ekipman ayrı departman ve modül', 'Ekipman Saha''dan ayrıldı: filo, talep-tahsis, günlük kullanım, iç kira (WPS + maliyet kodu), bakım, muayene, belge kilidi, operatör, alet zimmeti, dış kiralama.', 'idea', 'released', 'v0.8',
  'v0.8: Equipment modülü · 13 ekran · iç kira hesabı · belge kilidi · eski Saha › Ekipman kayıtları aktarıldı'
where not exists (select 1 from public.feedback where title = 'Makina Ekipman ayrı departman ve modül');
