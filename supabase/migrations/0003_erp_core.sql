-- SOPS008XA · Batch 2: warehouse, shipment, other operations and the generic record engine for all modules

-- ───────── Master data additions ─────────
create table if not exists public.cost_codes (
  code text primary key, name text not null, wps_code text, created_at timestamptz not null default now()
);
create table if not exists public.budget_items (
  code text primary key, name text not null, project_id uuid references public.projects(id)
);
create table if not exists public.budget_cost_codes (
  budget_code text references public.budget_items(code) on delete cascade,
  cost_code   text references public.cost_codes(code) on delete cascade,
  primary key (budget_code, cost_code)
);
create table if not exists public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  rate_date date not null default current_date,
  currency text not null,
  rate_try numeric(18,6) not null,
  unique (rate_date, currency)
);
create table if not exists public.vendor_ratings (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id),
  score int not null check (score between 1 and 10),
  comment text,
  created_at timestamptz not null default now()
);

-- ───────── Warehouse ─────────
create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id),
  code text not null unique,
  name text not null,
  kind text not null default 'closed',          -- closed | open | container | central
  is_active boolean not null default true
);
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  code text not null,
  unique (warehouse_id, code)
);
create table if not exists public.warehouse_users (
  user_id uuid references auth.users(id) on delete cascade,
  warehouse_id uuid references public.warehouses(id) on delete cascade,
  primary key (user_id, warehouse_id)
);

-- Inventory item: created automatically from a PO line, can be split, can also be opened without a PO
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  inv_no bigserial unique,
  po_line_id uuid references public.po_lines(id) on delete set null,
  po_id uuid references public.po(id) on delete set null,
  project_id uuid references public.projects(id),
  vendor_id uuid references public.vendors(id),
  order_no numeric(8,2) not null default 0,
  description text not null,
  weight_coef numeric(12,6) not null default 1,
  qty numeric(18,3) not null,
  unit text not null default 'EA',
  unit_price numeric(18,4),
  currency text,
  item_code text, tag_no text, drawing_no text, supplier_part_no text, manufacturer text,
  info1 text, info2 text, info3 text, info4 text,
  notes text,
  created_at timestamptz not null default now()
);

create or replace function public.po_line_to_inventory() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select project_id, vendor_id, currency into p from po where id = new.po_id;
  insert into inventory_items(po_line_id, po_id, project_id, vendor_id, order_no, description, qty, unit, unit_price, currency, tag_no, drawing_no, supplier_part_no, manufacturer)
  values (new.id, new.po_id, p.project_id, p.vendor_id, new.item_no, new.description, new.qty, new.unit, new.unit_price, p.currency, new.tag_no, new.drawing_no, new.supplier_part_no, new.manufacturer);
  return new;
end $$;
drop trigger if exists po_line_inventory on public.po_lines;
create trigger po_line_inventory after insert on public.po_lines for each row execute function public.po_line_to_inventory();

-- Warehouse documents: receipt, issue, custody, return to store, transfer, return to vendor (single header table)
create table if not exists public.stock_docs (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null,                    -- receipt | withdrawal | debit | return | transfer | vendor_return
  number text not null unique,
  project_id uuid references public.projects(id),
  doc_date date not null default current_date,
  warehouse_id uuid references public.warehouses(id),
  to_warehouse_id uuid references public.warehouses(id),
  shipment_id uuid,
  vendor_id uuid references public.vendors(id),
  requested_by text, issued_by text, received_by text, returned_by text, transferred_by text,
  invoice_no text, truck_no text, delivery_note_no text,
  work_order text, equipment_code text,
  notes text,
  date_reason text,                           -- reason for backdating
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.stock_moves (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.stock_docs(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  warehouse_id uuid not null references public.warehouses(id),
  location_id uuid references public.locations(id),
  qty numeric(18,3) not null,                 -- receipt +, issue -
  ref_move_id uuid references public.stock_moves(id),   -- return: against which issue / which receipt
  serial_no text, section text, expiry_date date, notes text,
  created_at timestamptz not null default now()
);
create index if not exists stock_moves_item on public.stock_moves(inventory_item_id);

create or replace view public.stock_balance with (security_invoker = true) as
select m.inventory_item_id, m.warehouse_id, m.location_id, sum(m.qty) as qty
from public.stock_moves m group by 1,2,3 having sum(m.qty) <> 0;

create or replace view public.inventory_summary with (security_invoker = true) as
select i.id, i.inv_no, i.po_id, i.po_line_id, i.description, i.qty, i.unit,
  coalesce(sum(m.qty) filter (where d.doc_type = 'receipt'),0) as received,
  -coalesce(sum(m.qty) filter (where d.doc_type in ('withdrawal')),0) as withdrawn,
  -coalesce(sum(m.qty) filter (where d.doc_type in ('debit')),0) as debited,
  coalesce(sum(m.qty) filter (where d.doc_type = 'return'),0) as returned,
  -coalesce(sum(m.qty) filter (where d.doc_type = 'vendor_return'),0) as vendor_returned,
  coalesce(sum(m.qty),0) as in_stock
from public.inventory_items i
left join public.stock_moves m on m.inventory_item_id = i.id
left join public.stock_docs d on d.id = m.doc_id
group by i.id;

-- UOS&D (unsatisfactory, over, short, damaged)
create table if not exists public.uosd (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  receipt_id uuid references public.stock_docs(id),
  opened_by text not null,
  opening_date date not null default current_date,
  status text not null default 'open',
  notes text,
  created_at timestamptz not null default now()
);
create table if not exists public.uosd_items (
  id uuid primary key default gen_random_uuid(),
  uosd_id uuid not null references public.uosd(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  receipt_move_id uuid references public.stock_moves(id),
  uosd_type text not null,                    -- unsatisfactory | over | short | damaged
  qty numeric(18,3) not null,
  notes text
);

-- ───────── Shipment ─────────
create table if not exists public.voyages (
  id uuid primary key default gen_random_uuid(),
  name text not null unique default ('VOY-' || lpad((floor(random()*90000)+10000)::text,5,'0')),
  description text not null, remarks text,
  origin_country text, origin_city text, dest_country text, dest_city text,
  created_at timestamptz not null default now()
);
create table if not exists public.consignments (
  id uuid primary key default gen_random_uuid(),
  voyage_id uuid not null references public.voyages(id) on delete cascade,
  number text not null unique,
  from_place text, to_place text, vehicle_info text, transport_mode text, shipping_agent text,
  shipment_type text, contract_split text,
  etd date, atd date, eta_port date, ata_port date, eta date, ata date,
  is_local_content boolean not null default false,
  has_customs boolean not null default false,
  notes text
);
create table if not exists public.customs (
  id uuid primary key default gen_random_uuid(),
  consignment_id uuid not null unique references public.consignments(id) on delete cascade,
  customs_type text, expiration_date date, declaration_no text, declaration_date date,
  et_in date, et_out date, at_in date, at_out date,
  customs_point text, final_destination text, importer text, custom_duty boolean not null default false,
  notes text,
  import_docs jsonb not null default '{}'::jsonb,   -- submitted_to_site, granted_by_government, sds …
  export_docs jsonb not null default '{}'::jsonb    -- waybill, invoice, packing_list, atr, co, sds, exporter, bank …
);
create table if not exists public.shipments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id),
  seq int,
  scn text unique,
  description text not null, remarks text,
  po_id uuid references public.po(id),
  vendor_id uuid references public.vendors(id),
  sub_supplier text, incoterms text,
  net_weight numeric(14,2), gross_weight numeric(14,2), weight_unit text default 'KG',
  shipper_info text, port_charge_payer text, inland_payer text,
  status text not null default 'ready',            -- ready | on_way | at_port | at_site
  voyage_id uuid references public.voyages(id) on delete set null,
  consignment_id uuid references public.consignments(id) on delete set null,
  special_packing boolean not null default false, vibration boolean not null default false,
  temperature boolean not null default false, humidity boolean not null default false, stackable boolean not null default false,
  created_at timestamptz not null default now()
);
create or replace function public.shipment_scn() returns trigger language plpgsql as $$
declare j text;
begin
  if new.seq is null then select coalesce(max(seq),0)+1 into new.seq from shipments where project_id = new.project_id; end if;
  select job_no into j from projects where id = new.project_id;
  new.scn := j || '-' || lpad(new.seq::text, 5, '0');
  return new;
end $$;
drop trigger if exists shipments_scn on public.shipments;
create trigger shipments_scn before insert or update of project_id on public.shipments for each row execute function public.shipment_scn();
alter table public.stock_docs drop constraint if exists stock_docs_shipment_fk;
alter table public.stock_docs add constraint stock_docs_shipment_fk foreign key (shipment_id) references public.shipments(id);

create table if not exists public.containers (
  id uuid primary key default gen_random_uuid(),
  voyage_id uuid references public.voyages(id) on delete cascade,
  container_no text not null,
  container_type text, tare_weight numeric(12,2),
  ownership text not null default 'carrier',   -- shipper | carrier
  ata_port date, allowance_days int, export_date date,
  at_site boolean not null default false
);
create table if not exists public.packs (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  pack_no text not null, pack_type text not null default 'package', size_info text,
  storage_cond text, gross_weight numeric(12,2), length_cm numeric(10,2), width_cm numeric(10,2), height_cm numeric(10,2),
  volume_m3 numeric(12,3), container_id uuid references public.containers(id)
);
create table if not exists public.pack_items (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references public.packs(id) on delete cascade,
  po_line_id uuid not null references public.po_lines(id),
  qty numeric(18,3) not null
);
create table if not exists public.inspections (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  inspection_type text not null, inspection_no text,
  forecast_date date, actual_date date, report_date date,
  waiver_no text, waiver_date date, remarks text
);
create table if not exists public.logistics_costs (
  id uuid primary key default gen_random_uuid(),
  level text not null,                         -- voyage | shipment
  voyage_id uuid references public.voyages(id) on delete cascade,
  shipment_id uuid references public.shipments(id) on delete cascade,
  consignment_id uuid references public.consignments(id),
  invoice_no text not null, invoice_date date not null,
  company text not null, issued_to text not null,
  description text, amount numeric(18,2) not null, currency text not null default 'USD',
  cost_code text, is_backcharge boolean not null default false, backcharge_date date,
  created_at timestamptz not null default now()
);
create table if not exists public.cost_allocations (
  id uuid primary key default gen_random_uuid(),
  cost_id uuid not null references public.logistics_costs(id) on delete cascade,
  shipment_id uuid not null references public.shipments(id) on delete cascade,
  amount numeric(18,2) not null
);

-- ───────── Generic record engine for all modules ─────────
create table if not exists public.module_records (
  id uuid primary key default gen_random_uuid(),
  module_key text not null,                    -- area code + module name
  domain text not null,
  number bigserial,
  title text not null,
  project_id uuid references public.projects(id),
  wps_code text,
  status text not null default 'open',          -- open | in_progress | waiting | done | cancelled
  owner uuid references auth.users(id),
  due_date date,
  data jsonb not null default '{}'::jsonb,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists module_records_key on public.module_records(module_key);
create table if not exists public.record_comments (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.module_records(id) on delete cascade,
  author uuid default auth.uid() references auth.users(id),
  body text not null,
  created_at timestamptz not null default now()
);

-- RLS
do $$
declare t text;
begin
  foreach t in array array['cost_codes','budget_items','budget_cost_codes','exchange_rates','vendor_ratings','warehouses','locations','warehouse_users','inventory_items','stock_docs','stock_moves','uosd','uosd_items','voyages','consignments','customs','shipments','containers','packs','pack_items','inspections','logistics_costs','cost_allocations','module_records','record_comments']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "aktif okur" on public.%I', t);
    execute format('drop policy if exists "aktif yazar" on public.%I', t);
    execute format('drop policy if exists "aktif günceller" on public.%I', t);
    execute format('drop policy if exists "aktif siler" on public.%I', t);
    execute format('create policy "aktif okur" on public.%I for select using (public.is_active())', t);
    execute format('create policy "aktif yazar" on public.%I for insert with check (public.is_active())', t);
    execute format('create policy "aktif günceller" on public.%I for update using (public.is_active()) with check (public.is_active())', t);
    execute format('create policy "aktif siler" on public.%I for delete using (public.is_active())', t);
  end loop;
end $$;

-- Seed data
insert into public.warehouses(code, name, kind, project_id) select 'ANA', 'Ana ambar', 'closed', id from public.projects where job_no='99997' on conflict do nothing;
insert into public.locations(warehouse_id, code) select id, 'A-01' from public.warehouses where code='ANA' on conflict do nothing;
insert into public.cost_codes(code,name,wps_code) values ('03-100','Beton işleri','03'),('05-020','Tuğla duvar','05.02'),('01-010','Şantiye genel gider','01') on conflict do nothing;
insert into public.budget_items(code,name) values ('BLIO-01','Kaba inşaat'),('BLIO-02','Genel giderler') on conflict do nothing;
insert into public.budget_cost_codes values ('BLIO-01','03-100'),('BLIO-01','05-020'),('BLIO-02','01-010') on conflict do nothing;
insert into public.exchange_rates(currency, rate_try) values ('USD',34.5),('EUR',37.2) on conflict do nothing;
