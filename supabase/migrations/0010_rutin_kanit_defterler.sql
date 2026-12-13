-- M3 · Routine task booklet (purpose · method · evidence · check) and site/warehouse logs.
alter table public.routine_templates
  add column if not exists purpose text,
  add column if not exists evidence_text text,          -- "how it is submitted for approval": which evidence
  add column if not exists checklist text,              -- one check item per line
  add column if not exists complexity text,             -- A lowest … E highest
  add column if not exists impact text,                 -- A … E
  add column if not exists minutes int,                 -- estimated duration (min)
  add column if not exists due_time text,               -- 07:00
  add column if not exists weekdays text,               -- 1234567 (Mon=1)
  add column if not exists checker_role text,
  add column if not exists needs_check boolean not null default true;
alter table public.routine_runs
  add column if not exists evidence text,               -- evidence note / link
  add column if not exists checked_items text[] not null default '{}',
  add column if not exists verify_status text,          -- ok | returned
  add column if not exists verify_note text,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_at timestamptz;

create table if not exists public.concrete_orders (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  pour_date date not null default current_date, planned_time text, crew text, element text, location text, grade text not null,
  qty_ordered numeric(12,2) not null, vendor_id uuid references public.vendors(id), qty_delivered numeric(12,2), truck_count int,
  ticket_nos text, po_ref text, qty_invoiced numeric(12,2), notes text, status text not null default 'requested', created_at timestamptz not null default now()
);
create table if not exists public.waste_tickets (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  ticket_date date not null default current_date, vendor_id uuid references public.vendors(id), waste_type text not null, container text,
  ticket_no text, qty numeric(12,2), unit text default 'sefer', invoice_no text, so_ref text, notes text, status text not null default 'open', created_at timestamptz not null default now()
);
create table if not exists public.scrap_sales (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  sale_date date not null default current_date, buyer_id uuid references public.vendors(id), material text not null,
  tare_kg numeric(12,1), gross_kg numeric(12,1), net_kg numeric(12,1), weighed_at text, unit_price numeric(14,4), currency text,
  delivery_note text, po_ref text, photos_note text, notes text, status text not null default 'requested', created_at timestamptz not null default now()
);
create table if not exists public.truck_unloadings (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  unload_date date not null default current_date, shipment_ref text, invoice_no text, plate text, customs_ref text,
  description text, packages int, discrepancy text, wh_signed boolean default false, owner_signed boolean default false,
  notes text, status text not null default 'draft', created_at timestamptz not null default now()
);
create table if not exists public.climate_logs (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  log_date date not null default current_date, area text not null, t_min numeric(5,1), t_max numeric(5,1), rh_min numeric(5,1), rh_max numeric(5,1),
  limit_note text, notes text, status text not null default 'ok', created_at timestamptz not null default now()
);
create table if not exists public.subcon_material_moves (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  move_date date not null default current_date, vendor_id uuid references public.vendors(id), direction text not null default 'in',
  list_received boolean default false, items text not null, gate text, plate text, checked_by text, notes text,
  status text not null default 'expected', created_at timestamptz not null default now()
);
create table if not exists public.lessons_learned (
  id uuid primary key default gen_random_uuid(), project_id uuid references public.projects(id), number text not null unique,
  area text, title text not null, what_happened text, root_cause text, impact text, lesson text, action text, owner text,
  ref_doc text, tags text, status text not null default 'draft', created_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['concrete_orders','waste_tickets','scrap_sales','truck_unloadings','climate_logs','subcon_material_moves','lessons_learned'] loop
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
