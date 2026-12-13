-- SOPS008XA · P3: MRR approval flow, stock count, minimum stock, inventory stock code, shipment package item

alter table public.stock_docs add column if not exists status text not null default 'draft';   -- draft | waiting | approved | declined
alter table public.inventory_items add column if not exists stock_code text;
alter table public.inventory_items add column if not exists location_hint text;
create table if not exists public.stock_doc_approvals (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.stock_docs(id) on delete cascade,
  step int not null, role_name text not null, approver uuid references auth.users(id),
  decision text not null default 'waiting', decided_at timestamptz, remarks text
);
create table if not exists public.cycle_counts (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id),
  number text not null unique, count_date date not null default current_date,
  counted_by text, status text not null default 'open', target_pct numeric(5,2) not null default 85,
  created_at timestamptz not null default now()
);
create table if not exists public.cycle_count_items (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.cycle_counts(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  location_id uuid references public.locations(id),
  system_qty numeric(18,3) not null, counted_qty numeric(18,3),
  location_ok boolean, label_ok boolean, notes text
);
create table if not exists public.min_stock (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  stock_code text, description text not null, unit text not null default 'EA',
  min_qty numeric(18,3) not null, reorder_qty numeric(18,3), notes text
);
alter table public.inspections add column if not exists result text;           -- passed | failed | waived | pending
alter table public.inspections add column if not exists inspector text;
alter table public.inspections add column if not exists location text;

do $$ declare t text; begin
  foreach t in array array['stock_doc_approvals','cycle_counts','cycle_count_items','min_stock'] loop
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

create or replace view public.v_stock with (security_invoker = true) as
select b.inventory_item_id, b.warehouse_id, b.location_id, b.qty, i.inv_no, i.description, i.unit, i.stock_code, i.po_id, i.po_line_id,
  w.code as warehouse_code, l.code as location_code, o.number as po_number, pl.item_no as po_item_no
from public.stock_balance b join public.inventory_items i on i.id = b.inventory_item_id
join public.warehouses w on w.id = b.warehouse_id left join public.locations l on l.id = b.location_id
left join public.po o on o.id = i.po_id left join public.po_lines pl on pl.id = i.po_line_id;

insert into public.approval_matrix(doc_type, step, role_name, min_amount)
select * from (values ('receipt',1,'warehouse_manager',0),('receipt',2,'buyer',0),('receipt',3,'qc_manager',0)) v(a,b,c,d)
where not exists (select 1 from public.approval_matrix where doc_type = 'receipt');
