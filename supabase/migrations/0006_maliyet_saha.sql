-- SOPS008XA · P4–P5: cost control (budget, invoice 3-way match, forecast, cash), site (progress payment, timesheet, daily report, equipment, quality, HSE, documents)

create table if not exists public.budget_lines (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id),
  wps_code text not null, cost_code text, budget_item text, description text,
  original_amount numeric(18,2) not null default 0, approved_changes numeric(18,2) not null default 0, currency text not null default 'TRY',
  created_at timestamptz not null default now()
);
create table if not exists public.cost_forecasts (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id),
  wps_code text not null, cost_code text, etc_amount numeric(18,2) not null default 0, as_of date not null default current_date, basis text, notes text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), vendor_id uuid references public.vendors(id),
  po_id uuid references public.po(id), invoice_no text not null, invoice_date date not null, due_date date, currency text not null default 'TRY',
  net_amount numeric(18,2) not null default 0, vat_amount numeric(18,2) not null default 0,
  status text not null default 'received',   -- received | matched | exception | approved | paid
  paid_date date, notes text, created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  unique (vendor_id, invoice_no)
);
create table if not exists public.invoice_lines (
  id uuid primary key default gen_random_uuid(), invoice_id uuid not null references public.invoices(id) on delete cascade,
  po_line_id uuid references public.po_lines(id), description text, qty numeric(18,3) not null, unit_price numeric(18,4) not null,
  cost_code text, wps_code text
);
create table if not exists public.hakedis (
  id uuid primary key default gen_random_uuid(), po_id uuid not null references public.po(id), period_no int not null,
  period_start date, period_end date not null, status text not null default 'draft',  -- draft | waiting | approved | paid
  retention_pct numeric(5,2) not null default 0, advance_deduction numeric(18,2) not null default 0,
  price_escalation numeric(18,2) not null default 0, other_deductions numeric(18,2) not null default 0, deduction_note text,
  vat_pct numeric(5,2) not null default 20, notes text, created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  unique (po_id, period_no)
);
create table if not exists public.hakedis_lines (
  id uuid primary key default gen_random_uuid(), hakedis_id uuid not null references public.hakedis(id) on delete cascade,
  po_line_id uuid not null references public.po_lines(id), cum_qty numeric(18,3) not null default 0, notes text,
  unique (hakedis_id, po_line_id)
);
create table if not exists public.timesheets (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id), work_date date not null default current_date,
  crew text not null, trade text, vendor_id uuid references public.vendors(id), wps_code text, cost_code text,
  headcount int not null default 1, hours numeric(6,2) not null default 8, overtime_hours numeric(6,2) not null default 0, notes text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now()
);
create table if not exists public.daily_reports (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id), report_date date not null default current_date,
  weather text, temp_min numeric(4,1), temp_max numeric(4,1), wind text, work_stopped_hours numeric(5,2) not null default 0,
  work_done text, planned_tomorrow text, delays text, incidents text, visitors text, status text not null default 'draft',
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), unique (project_id, report_date)
);
create table if not exists public.daily_report_lines (
  id uuid primary key default gen_random_uuid(), report_id uuid not null references public.daily_reports(id) on delete cascade,
  category text not null, description text not null, qty numeric(12,2), unit text, vendor text, wps_code text
);
create table if not exists public.equipment (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), code text not null unique, name text not null,
  eq_type text, ownership text not null default 'own', vendor_id uuid references public.vendors(id), serial_plate text,
  hour_meter numeric(12,1), status text not null default 'working', daily_rate numeric(14,2), currency text default 'TRY', next_service_hours numeric(12,1), notes text
);
create table if not exists public.equipment_logs (
  id uuid primary key default gen_random_uuid(), equipment_id uuid not null references public.equipment(id) on delete cascade,
  log_date date not null default current_date, meter_reading numeric(12,1), hours numeric(6,2), idle_hours numeric(6,2), fuel_lt numeric(10,2),
  operator text, wps_code text, kind text not null default 'usage', notes text
);
create table if not exists public.ncr (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  title text not null, discipline text, location text, wps_code text, severity text not null default 'minor', raised_by text,
  vendor_id uuid references public.vendors(id), description text, root_cause text, corrective_action text, due_date date,
  status text not null default 'open', closed_date date, created_at timestamptz not null default now()
);
create table if not exists public.inspection_requests (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  discipline text, activity text not null, location text, wps_code text, itp_ref text, requested_date date not null default current_date,
  inspection_date date, inspector text, result text not null default 'pending', notes text, created_at timestamptz not null default now()
);
create table if not exists public.hse_events (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  event_date date not null default current_date, event_type text not null, severity text, location text, description text not null,
  injured_count int not null default 0, lost_days int not null default 0, vendor_id uuid references public.vendors(id),
  root_cause text, actions text, status text not null default 'open', created_at timestamptz not null default now()
);
create table if not exists public.work_permits (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  permit_type text not null, location text, description text, valid_from timestamptz, valid_to timestamptz, issuer text, receiver text,
  status text not null default 'open', created_at timestamptz not null default now()
);
create table if not exists public.documents_register (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null,
  title text not null, discipline text, doc_type text, rev text not null default '00', status text not null default 'IFR',
  review_code text, originator text, transmittal_no text, issued_date date, due_date date, notes text, created_at timestamptz not null default now(),
  unique (number, rev)
);

do $$ declare t text; begin
  foreach t in array array['budget_lines','cost_forecasts','invoices','invoice_lines','hakedis','hakedis_lines','timesheets','daily_reports','daily_report_lines','equipment','equipment_logs','ncr','inspection_requests','hse_events','work_permits','documents_register'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "aktif okur" on public.%I', t);
    execute format('drop policy if exists "aktif yazar" on public.%I', t);
    execute format('drop policy if exists "aktif günceller" on public.%I', t);
    execute format('drop policy if exists "aktif siler" on public.%I', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "aktif siler" on public.%I for delete using (public.is_active())', t);
  end loop; end $$;

-- Invoice 3-way match view: PO item (quantity, price) · received into warehouse · invoiced
create or replace view public.v_match with (security_invoker = true) as
select pl.id as po_line_id, pl.po_id, o.number as po_number, v.name as vendor_name, pl.item_no, pl.description, pl.qty as po_qty, pl.unit_price as po_price,
  coalesce((select sum(s.received) from public.inventory_summary s where s.po_line_id = pl.id),0) as received_qty,
  coalesce((select sum(il.qty) from public.invoice_lines il join public.invoices i on i.id = il.invoice_id where il.po_line_id = pl.id),0) as invoiced_qty,
  (select max(il.unit_price) from public.invoice_lines il where il.po_line_id = pl.id) as invoiced_price, pl.material_type
from public.po_lines pl join public.po o on o.id = pl.po_id left join public.vendors v on v.id = o.vendor_id where not pl.deleted;

-- Progress payment item view: cumulative, previous, this period
create or replace view public.v_hakedis_lines with (security_invoker = true) as
select hl.id, hl.hakedis_id, h.po_id, h.period_no, hl.po_line_id, pl.item_no, pl.description, pl.unit, pl.qty as contract_qty, pl.unit_price,
  hl.cum_qty,
  coalesce((select h2l.cum_qty from public.hakedis_lines h2l join public.hakedis h2 on h2.id = h2l.hakedis_id where h2.po_id = h.po_id and h2.period_no = h.period_no - 1 and h2l.po_line_id = hl.po_line_id),0) as prev_qty,
  pl.cost_code, pl.wps_code
from public.hakedis_lines hl join public.hakedis h on h.id = hl.hakedis_id join public.po_lines pl on pl.id = hl.po_line_id;
