-- M4 · v0.4 roadmap: unit lock, BOQ sub-level (common work item), rental duration, Kraljic, pallet label, acceptance photo, vehicle waiting.

-- 1) Unit comes from the material code: the entered quantity/unit is kept as a trace, the line is converted to the code's unit
alter table public.mr_lines add column if not exists entered_qty numeric(18,4), add column if not exists entered_unit text;

-- 2) Common work item catalogue (multi-level): 18 > 18.01 > 18.01.02 — the same work has the same code in every WPS
create table if not exists public.work_items (
  code text primary key, parent_code text references public.work_items(code) on delete set null,
  name text not null, unit text, description text, created_at timestamptz not null default now()
);
alter table public.budget_lines add column if not exists work_code text references public.work_items(code), add column if not exists qty numeric(18,3), add column if not exists unit text;
alter table public.mr_lines add column if not exists work_code text references public.work_items(code);
alter table public.po_lines add column if not exists work_code text references public.work_items(code);

-- 3) Rental: start, planned return, return, rate per time unit
create table if not exists public.rentals (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  item text not null, category text, qty numeric(12,2) not null default 1, unit text, vendor_id uuid references public.vendors(id), po_ref text,
  start_date date not null, planned_end date, returned_date date, rate numeric(14,2), rate_period text not null default 'month', currency text default 'TRY',
  min_period int, location text, owner text, notes text, status text not null default 'on_hire', created_at timestamptz not null default now()
);

-- 4) Supply calendar: Kraljic (supply risk × profit impact, 1–3) and lead time
alter table public.proc_schedule add column if not exists supply_risk int, add column if not exists profit_impact int, add column if not exists lead_weeks int;

-- 5) Transfer pallet and 7) waiting at the gate
alter table public.stock_docs add column if not exists pallets int, add column if not exists gate_arrived_at timestamptz, add column if not exists gate_entered_at timestamptz, add column if not exists free_minutes int;
alter table public.truck_orders add column if not exists gate_arrived_at timestamptz, add column if not exists gate_entered_at timestamptz, add column if not exists free_minutes int default 120, add column if not exists demurrage_note text;

do $$ declare t text; begin
  foreach t in array array['work_items','rentals'] loop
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

-- Sample common work items (generic, not company-specific)
insert into public.work_items(code, parent_code, name, unit) values
('18', null, 'Döşeme kaplamaları', null),
('18.01', '18', 'Yükseltilmiş döşeme sistemleri', 'm2'),
('18.01.01', '18.01', 'Yükseltilmiş döşeme (panel + ayak)', 'm2'),
('18.01.02', '18.01', 'Epoksi kaplama', 'm2'),
('18.02', '18', 'Seramik ve granit kaplama', 'm2'),
('18.02.01', '18.02', 'Granit döşeme', 'm2'),
('18.02.02', '18.02', 'Seramik döşeme', 'm2'),
('22', null, 'Isı ve su yalıtımı', null),
('22.01', '22', 'Temel altı yatay yalıtım', 'm2'),
('22.02', '22', 'Bodrum perdesi düşey yalıtım', 'm2')
on conflict (code) do nothing;
