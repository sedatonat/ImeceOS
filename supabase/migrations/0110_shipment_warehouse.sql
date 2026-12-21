-- 0110: shipment and warehouse fields and screens.
--   Shipment / voyage / waybill / logistics invoice fields; lot numbers, liquid operations and "updated by" on
--   warehouse records; reserve (inventory item) fields; warehouse flags enforced; custody (debit) transfer;
--   inventory reorganization; transfers between projects; liquid tanks; list views for the search screens.
--   Transfer lines now carry expiry date, serial, section and lot to the destination.
-- Additive: new tables, columns, views and triggers; a few functions and one view are redefined.

-- ───────────── Shipment side ─────────────
alter table public.shipments add column if not exists creation_date date;
alter table public.shipments alter column creation_date set default current_date;
alter table public.shipments add column if not exists job_number_id uuid references public.job_numbers(id) on delete set null;
create index if not exists shipments_job_number on public.shipments(job_number_id);

alter table public.voyages add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.voyages add column if not exists common_project_ids uuid[];
alter table public.voyages add column if not exists updated_by uuid references auth.users(id) on delete set null;
alter table public.voyages add column if not exists updated_at timestamptz;
create index if not exists voyages_project on public.voyages(project_id);

alter table public.consignments add column if not exists waybill_no text;
alter table public.consignments add column if not exists updated_by uuid references auth.users(id) on delete set null;
alter table public.consignments add column if not exists updated_at timestamptz;

alter table public.logistics_costs add column if not exists invoice_type text;
alter table public.logistics_costs add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.logistics_costs alter column created_by set default auth.uid();
alter table public.logistics_costs add column if not exists updated_by uuid references auth.users(id) on delete set null;
alter table public.logistics_costs add column if not exists updated_at timestamptz;

-- ───────────── Warehouse documents and lines ─────────────
alter table public.stock_docs add column if not exists is_liquid boolean not null default false;
alter table public.stock_docs add column if not exists external_wo_code text;
alter table public.stock_docs add column if not exists mass_process boolean not null default false;
alter table public.stock_docs add column if not exists pair_doc_id uuid references public.stock_docs(id) on delete set null;
alter table public.stock_docs add column if not exists updated_by uuid references auth.users(id) on delete set null;
alter table public.stock_docs add column if not exists updated_at timestamptz;
create index if not exists stock_docs_pair on public.stock_docs(pair_doc_id);

alter table public.stock_moves add column if not exists lot_no text;
alter table public.stock_moves add column if not exists external_ref text;
alter table public.stock_moves add column if not exists updated_by uuid references auth.users(id) on delete set null;
alter table public.stock_moves add column if not exists updated_at timestamptz;
create index if not exists stock_moves_doc on public.stock_moves(doc_id);
create index if not exists stock_moves_ref on public.stock_moves(ref_move_id);

-- ───────────── Reserve (inventory item) fields ─────────────
alter table public.inventory_items add column if not exists buyer uuid references auth.users(id) on delete set null;
alter table public.inventory_items add column if not exists material_type text;
alter table public.inventory_items add column if not exists equipment_brand text;
alter table public.inventory_items add column if not exists category_code text;
alter table public.inventory_items add column if not exists third_party_code text;
alter table public.inventory_items add column if not exists classification_1 text;
alter table public.inventory_items add column if not exists classification_2 text;
alter table public.inventory_items add column if not exists supplier_name text;
alter table public.inventory_items add column if not exists group_codes text[];
alter table public.inventory_items add column if not exists from_transfer_id uuid;
alter table public.inventory_items add column if not exists updated_by uuid references auth.users(id) on delete set null;
alter table public.inventory_items add column if not exists updated_at timestamptz;
-- 0049 reads inventory_items column by column: new columns (and the two of 0108) need their own right.
grant select (official_unit, official_qty, buyer, material_type, equipment_brand, category_code, third_party_code, classification_1,
  classification_2, supplier_name, group_codes, from_transfer_id, updated_by, updated_at) on public.inventory_items to authenticated;
do $$
declare d text; n text;
begin
  d := pg_get_viewdef('public.inventory_items_r'::regclass);
  n := regexp_replace(d, '\s+FROM\s+((public\.)?\w+\s+t);', ', t.official_unit, t.official_qty, t.buyer, t.material_type, t.equipment_brand, t.category_code, t.third_party_code, t.classification_1, t.classification_2, t.supplier_name, t.group_codes, t.from_transfer_id, t.updated_by, t.updated_at FROM \1');
  if n = d then raise exception 'view % could not be extended', 'inventory_items_r'; end if;
  execute 'create or replace view public.inventory_items_r with (security_invoker = true) as ' || n;
end $$;

do $$ declare t text; begin
  foreach t in array array['voyages','consignments','logistics_costs','stock_docs','stock_moves','inventory_items'] loop
    execute format('create trigger zz_touch before update on public.%I for each row execute function public.core_touch()', t);
  end loop;
end $$;

-- References of the new columns stay inside the organisation / project.
create or replace function public.lg_shipment_job_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.job_number_id is not null and not exists (select 1 from job_numbers j where j.id = new.job_number_id and j.project_id = new.project_id) then
    raise exception 'The job number belongs to another project.';
  end if;
  return new;
end $$;
create trigger zy_job_number before insert or update of job_number_id, project_id on public.shipments for each row execute function public.lg_shipment_job_guard();

create or replace function public.lg_voyage_project_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from unnest(array_append(coalesce(new.common_project_ids, '{}'), new.project_id)) x
             where x is not null and not exists (select 1 from projects p where p.id = x and p.org_id = coalesce(new.org_id, current_org()))) then
    raise exception 'reference to another organisation';
  end if;
  return new;
end $$;
create trigger zy_voyage_projects before insert or update of project_id, common_project_ids on public.voyages for each row execute function public.lg_voyage_project_guard();

-- ───────────── Warehouse flag: withdrawal allowed (0108) ─────────────
create or replace function public.wh_withdrawal_allowed_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.qty < 0
     and exists (select 1 from stock_docs d where d.id = new.doc_id and d.doc_type in ('withdrawal', 'debit'))
     and exists (select 1 from warehouses w where w.id = new.warehouse_id and not w.withdrawal_allowed) then
    raise exception 'Withdrawal is not allowed from this warehouse.';
  end if;
  return new;
end $$;
create trigger wh_withdrawal_allowed before insert on public.stock_moves for each row execute function public.wh_withdrawal_allowed_guard();

-- ───────────── Item totals ─────────────
-- Same columns as 0103. "In stock" leaves out warehouses marked "not in stock totals" (default: all are in);
-- material accepted from another project counts as received.
create or replace view public.inventory_summary with (security_invoker = true) as
select i.id, i.inv_no, i.po_id, i.po_line_id, i.description, i.qty, i.unit,
  coalesce(sum(m.qty) filter (where m.doc_type in ('receipt', 'project_in')), 0::numeric) as received,
  - coalesce(sum(m.qty) filter (where m.doc_type = 'withdrawal'), 0::numeric) as withdrawn,
  - coalesce(sum(m.qty) filter (where m.doc_type = 'debit'), 0::numeric) as debited,
  coalesce(sum(m.qty) filter (where m.doc_type = 'return'), 0::numeric) as returned,
  - coalesce(sum(m.qty) filter (where m.doc_type = 'vendor_return'), 0::numeric) as vendor_returned,
  coalesce(sum(m.qty) filter (where m.counted), 0::numeric) as in_stock
from public.inventory_items i
left join (
  select sm.inventory_item_id, sm.qty, sd.doc_type, coalesce(w.include_in_stock_totals, true) as counted
  from public.stock_moves sm join public.stock_docs sd on sd.id = sm.doc_id
  left join public.warehouses w on w.id = sm.warehouse_id
  where public.stock_doc_final(sd.doc_type, sd.status)
) m on m.inventory_item_id = i.id
group by i.id, i.po_id, i.po_line_id, i.inv_no, i.description, i.qty, i.unit;

-- ───────────── Transfer lines keep what identifies the material ─────────────
-- Expiry date, serial, section and lot not given on the line are taken from the stock being moved:
-- serial / section / lot from the latest entry into that place, expiry from the first lot to expire there.
create or replace function public.transfer_line(p_doc uuid, p_line jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  d stock_docs%rowtype;
  v_out uuid;
  v_item uuid := (p_line->>'item')::uuid;
  v_qty numeric := (p_line->>'qty')::numeric;
  v_loc uuid := nullif(p_line->>'location', '')::uuid;
  v_serial text := nullif(p_line->>'serial_no', '');
  v_section text := nullif(p_line->>'section', '');
  v_lot text := nullif(p_line->>'lot_no', '');
  v_exp date := nullif(p_line->>'expiry_date', '')::date;
  src record;
begin
  select * into d from stock_docs where id = p_doc and doc_type = 'transfer';
  if not found then raise exception 'TRANSFER: Transfer document not found.'; end if;
  if v_qty is null or v_qty <= 0 then raise exception 'TRANSFER: Enter a quantity.'; end if;
  select m.serial_no, m.section, m.lot_no into src from stock_moves m join stock_docs s on s.id = m.doc_id
   where m.inventory_item_id = v_item and m.warehouse_id = d.warehouse_id and m.qty > 0 and (v_loc is null or m.location_id = v_loc)
     and stock_doc_final(s.doc_type, s.status)
   order by (m.serial_no is null and m.section is null and m.lot_no is null), m.created_at desc limit 1;
  v_serial := coalesce(v_serial, src.serial_no);
  v_section := coalesce(v_section, src.section);
  v_lot := coalesce(v_lot, src.lot_no);
  if v_exp is null then
    select e.expiry_date into v_exp from v_wh_expiring e
     where e.inventory_item_id = v_item and e.warehouse_id = d.warehouse_id
       and (v_loc is null or exists (select 1 from stock_moves m where m.inventory_item_id = v_item and m.warehouse_id = d.warehouse_id
             and m.location_id = v_loc and m.qty > 0 and m.expiry_date = e.expiry_date))
     order by e.expiry_date limit 1;
  end if;
  insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, serial_no, section, expiry_date, lot_no, notes)
  values (d.id, v_item, d.warehouse_id, v_loc, -v_qty, v_serial, v_section, v_exp, v_lot, p_line->>'notes')
  returning id into v_out;
  insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, ref_move_id, serial_no, section, expiry_date, lot_no, notes)
  values (d.id, v_item, d.to_warehouse_id, nullif(p_line->>'to_location', '')::uuid, v_qty, v_out, v_serial, v_section,
    coalesce(nullif(p_line->>'to_expiry_date', '')::date, v_exp), coalesce(nullif(p_line->>'to_lot_no', ''), v_lot), p_line->>'notes');
end $$;

create or replace function public.complete_transfer(p_doc jsonb, p_lines jsonb) returns table(id uuid, number text)
language plpgsql security invoker set search_path = public as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_number text;
  v_line jsonb;
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'TRANSFER: Select at least one line with a quantity.'; end if;
  insert into stock_docs(doc_type, number, warehouse_id, to_warehouse_id, transferred_by, notes, pallets, status, project_id, doc_date, date_reason, mass_process)
  values ('transfer', 'TR-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'transfer') + 1)::text, 5, '0'),
    (p_doc->>'from')::uuid, (p_doc->>'to')::uuid, p_doc->>'by', p_doc->>'notes', greatest(coalesce((p_doc->>'pallets')::int, 1), 1), 'approved',
    nullif(p_doc->>'project_id', '')::uuid, coalesce(nullif(p_doc->>'date', '')::date, current_date), nullif(p_doc->>'date_reason', ''), coalesce((p_doc->>'mass')::boolean, false))
  returning stock_docs.id, stock_docs.number into v_id, v_number;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    perform transfer_line(v_id, v_line);
  end loop;
  return query select v_id, v_number;
end $$;

-- ───────────── Inventory reorganization: new location / lot / expiry inside the same warehouse ─────────────
create or replace function public.reorganize_stock(p_lines jsonb) returns int
language plpgsql security invoker set search_path = public as $$
declare v_wh uuid; v_doc uuid; v_line jsonb; n int := 0;
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'Select at least one stock line.'; end if;
  for v_wh in select distinct (x->>'warehouse')::uuid from jsonb_array_elements(p_lines) x loop
    insert into stock_docs(doc_type, number, warehouse_id, to_warehouse_id, status, notes)
    values ('transfer', 'TR-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'transfer') + 1)::text, 5, '0'), v_wh, v_wh, 'approved', 'Inventory reorganization')
    returning id into v_doc;
    for v_line in select * from jsonb_array_elements(p_lines) x where (x->>'warehouse')::uuid = v_wh loop
      perform transfer_line(v_doc, v_line);
      n := n + 1;
    end loop;
  end loop;
  return n;
end $$;

-- ───────────── Custody (debit) transfer from one person to another ─────────────
-- A return of the old custody and a new custody, saved together. p_lines: [{ref, qty}] (ref = custody line).
create or replace function public.debit_transfer(p_doc jsonb, p_lines jsonb) returns table(id uuid, number text)
language plpgsql security invoker set search_path = public as $$
#variable_conflict use_column
declare
  v_ret uuid; v_new uuid; v_number text; v_line jsonb; m record; v_wh uuid; v_qty numeric;
  v_date date := coalesce(nullif(p_doc->>'date', '')::date, current_date);
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'Select at least one stock line.'; end if;
  if coalesce(p_doc->>'from_user', '') = '' or coalesce(p_doc->>'to_user', '') = '' or p_doc->>'from_user' = p_doc->>'to_user' then
    raise exception 'Choose two different people for a custody transfer.';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    select sm.* into m from stock_moves sm join stock_docs d on d.id = sm.doc_id
     where sm.id = (v_line->>'ref')::uuid and d.doc_type = 'debit' and d.requested_by = p_doc->>'from_user' and sm.qty < 0;
    if not found then raise exception 'The custody line does not belong to this person.'; end if;
    v_qty := (v_line->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'TRANSFER: Enter a quantity.'; end if;
    if v_wh is null then
      v_wh := m.warehouse_id;
      insert into stock_docs(doc_type, number, doc_date, date_reason, warehouse_id, project_id, returned_by, received_by, notes)
      values ('return', 'RT-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'return') + 1)::text, 5, '0'), v_date, nullif(p_doc->>'date_reason', ''),
        v_wh, nullif(p_doc->>'project_id', '')::uuid, p_doc->>'from_user', p_doc->>'issued_by', p_doc->>'notes')
      returning id into v_ret;
      insert into stock_docs(doc_type, number, doc_date, date_reason, warehouse_id, project_id, requested_by, issued_by, notes, pair_doc_id)
      values ('debit', 'DB-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'debit') + 1)::text, 5, '0'), v_date, nullif(p_doc->>'date_reason', ''),
        v_wh, nullif(p_doc->>'project_id', '')::uuid, p_doc->>'to_user', p_doc->>'issued_by', p_doc->>'notes', v_ret)
      returning stock_docs.id, stock_docs.number into v_new, v_number;
      update stock_docs set pair_doc_id = v_new where stock_docs.id = v_ret;
    elsif v_wh <> m.warehouse_id then
      raise exception 'Lines of one transfer must come from the same warehouse.';
    end if;
    insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, ref_move_id, serial_no, section, expiry_date, lot_no)
    values (v_ret, m.inventory_item_id, m.warehouse_id, m.location_id, v_qty, m.id, m.serial_no, m.section, m.expiry_date, m.lot_no);
    insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, serial_no, section, expiry_date, lot_no)
    values (v_new, m.inventory_item_id, m.warehouse_id, m.location_id, -v_qty, m.serial_no, m.section, m.expiry_date, m.lot_no);
  end loop;
  return query select v_new, v_number;
end $$;

-- ───────────── Transfers between projects ─────────────
create table public.project_transfers (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null default public.current_org() references public.organizations(id),
  number            text not null,
  transfer_date     date not null default current_date,
  from_project_id   uuid not null references public.projects(id),
  to_project_id     uuid not null references public.projects(id),
  requested_by      text,
  issued_by         text,
  status            text not null default 'pending' check (status in ('pending','accepted','rejected')),
  status_changed_at timestamptz not null default now(),
  decision_note     text,
  withdrawal_doc_id uuid references public.stock_docs(id),
  receipt_doc_id    uuid references public.stock_docs(id),
  created_by        uuid default auth.uid() references auth.users(id),
  created_at        timestamptz not null default now(),
  updated_by        uuid references auth.users(id) on delete set null,
  updated_at        timestamptz,
  unique (org_id, number),
  check (from_project_id <> to_project_id)
);
create table public.project_transfer_items (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null default public.current_org() references public.organizations(id),
  transfer_id       uuid not null references public.project_transfers(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  out_move_id       uuid references public.stock_moves(id) on delete set null,
  new_item_id       uuid references public.inventory_items(id) on delete set null,
  qty               numeric(18,3) not null check (qty > 0)
);
create index project_transfers_org on public.project_transfers(org_id);
create index project_transfers_from on public.project_transfers(from_project_id);
create index project_transfers_to on public.project_transfers(to_project_id);
create index project_transfers_wdoc on public.project_transfers(withdrawal_doc_id);
create index project_transfers_rdoc on public.project_transfers(receipt_doc_id);
create index project_transfer_items_transfer on public.project_transfer_items(transfer_id);
create index project_transfer_items_item on public.project_transfer_items(inventory_item_id);
create index project_transfer_items_org on public.project_transfer_items(org_id);
create index project_transfer_items_move on public.project_transfer_items(out_move_id);
create index project_transfer_items_new on public.project_transfer_items(new_item_id);
create trigger zz_doc_number before insert on public.project_transfers for each row execute function public.core_doc_number('number', '^(PT-)(\d+)$', 'org');
create trigger zz_touch before update on public.project_transfers for each row execute function public.core_touch();

-- ───────────── Liquid tanks: a tank is a warehouse location ─────────────
create table public.liquid_tanks (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  name         text not null,
  warehouse_id uuid not null references public.warehouses(id) on delete cascade,
  location_id  uuid not null unique references public.locations(id) on delete cascade,
  unit         text not null default 'LT',
  capacity     numeric(18,3) not null check (capacity > 0),
  min_level    numeric(18,3) not null default 0 check (min_level >= 0),
  updated_by   uuid references auth.users(id) on delete set null,
  updated_at   timestamptz,
  unique (org_id, name),
  check (min_level <= capacity)
);
create index liquid_tanks_org on public.liquid_tanks(org_id);
create index liquid_tanks_wh on public.liquid_tanks(warehouse_id);
create trigger zz_touch before insert or update on public.liquid_tanks for each row execute function public.core_touch();

-- ───────────── Permissions and organisation wall ─────────────
insert into public.permissions(key, module, name_en, name_tr)
  select 'warehouse.' || t || '.' || a, 'warehouse', en || ': ' || a, tr || ': ' || atr
  from (values ('project_transfers','Transfer between projects','Projeler arası transfer'), ('project_transfer_items','Transfer between projects line','Projeler arası transfer kalemi'),
               ('liquid_tanks','Liquid tank','Sıvı tankı')) v(t, en, tr)
  cross join (values ('create','oluştur'), ('change','değiştir'), ('delete','sil')) x(a, atr)
on conflict do nothing;
insert into public.permissions(key, module, name_en, name_tr) values
  ('warehouse.inventory_items.import','warehouse','Reserves: spreadsheet upload','Rezervler: Excel yükle')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (select 'warehouse.' || t || '.' || a as key from unnest(array['project_transfers','project_transfer_items','liquid_tanks']) t cross join unnest(array['create','change','delete']) a
              union all select 'warehouse.inventory_items.import') k
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

do $$ declare t text; begin
  foreach t in array array['project_transfers','project_transfer_items','liquid_tanks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', t);
    execute format('create policy add on public.%I for insert to authenticated with check (public.has_perm(org_id, %L))', t, 'warehouse.' || t || '.create');
    execute format('create policy change on public.%I for update to authenticated using (public.has_perm(org_id, %L)) with check (public.has_perm(org_id, %L))', t, 'warehouse.' || t || '.change', 'warehouse.' || t || '.change');
    execute format('create policy remove on public.%I for delete to authenticated using (public.has_perm(org_id, %L))', t, 'warehouse.' || t || '.delete');
  end loop;
end $$;
create trigger aa_fill_org before insert or update on public.project_transfers for each row execute function public.core_fill_wall('org_id', 'from_project_id:projects:id', 'to_project_id:projects:id');
create trigger aa_fill_org before insert or update on public.project_transfer_items for each row execute function public.core_fill_wall('org_id', 'transfer_id:project_transfers:id', 'inventory_item_id:inventory_items:id');
create trigger aa_fill_org before insert or update on public.liquid_tanks for each row execute function public.core_fill_wall('org_id', 'warehouse_id:warehouses:id');

-- New transfer: the material leaves the sending project at once (material issue) and waits for the other side.
-- p_lines: [{item, location, qty}] from one warehouse.
create or replace function public.new_project_transfer(p_doc jsonb, p_lines jsonb) returns table(id uuid, number text)
language plpgsql security invoker set search_path = public as $$
#variable_conflict use_column
declare
  v_from uuid := (p_doc->>'from_project')::uuid;
  v_wh uuid := (p_doc->>'warehouse')::uuid;
  v_date date := coalesce(nullif(p_doc->>'date', '')::date, current_date);
  v_id uuid; v_number text; v_wd uuid; v_move uuid; v_line jsonb;
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'Select at least one stock line.'; end if;
  insert into stock_docs(doc_type, number, doc_date, date_reason, warehouse_id, project_id, requested_by, issued_by, notes)
  values ('withdrawal', 'WD-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'withdrawal') + 1)::text, 5, '0'), v_date, nullif(p_doc->>'date_reason', ''),
    v_wh, v_from, p_doc->>'requested_by', p_doc->>'issued_by', 'Transfer between projects')
  returning stock_docs.id into v_wd;
  insert into project_transfers(number, transfer_date, from_project_id, to_project_id, requested_by, issued_by, withdrawal_doc_id)
  values ('PT-' || lpad(((select count(*) from project_transfers) + 1)::text, 5, '0'), v_date, v_from, (p_doc->>'to_project')::uuid,
    p_doc->>'requested_by', p_doc->>'issued_by', v_wd)
  returning project_transfers.id, project_transfers.number into v_id, v_number;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    if not exists (select 1 from inventory_items i where i.id = (v_line->>'item')::uuid and i.project_id = v_from) then
      raise exception 'The stock line does not belong to the sending project.';
    end if;
    if coalesce((v_line->>'qty')::numeric, 0) <= 0 then raise exception 'TRANSFER: Enter a quantity.'; end if;
    insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, serial_no, section, expiry_date, lot_no)
    select v_wd, (v_line->>'item')::uuid, v_wh, nullif(v_line->>'location', '')::uuid, -(v_line->>'qty')::numeric,
      s.serial_no, s.section, s.expiry_date, s.lot_no
    from (select 1) one left join lateral (
      select m.serial_no, m.section, m.expiry_date, m.lot_no from stock_moves m join stock_docs d on d.id = m.doc_id
       where m.inventory_item_id = (v_line->>'item')::uuid and m.warehouse_id = v_wh and m.qty > 0 and stock_doc_final(d.doc_type, d.status)
         and (nullif(v_line->>'location', '') is null or m.location_id = (v_line->>'location')::uuid)
       order by m.expiry_date nulls last, m.created_at desc limit 1) s on true
    returning stock_moves.id into v_move;
    insert into project_transfer_items(transfer_id, inventory_item_id, out_move_id, qty) values (v_id, (v_line->>'item')::uuid, v_move, (v_line->>'qty')::numeric);
  end loop;
  return query select v_id, v_number;
end $$;

-- Accept: the receiving project gets its own reserve and the material enters the chosen warehouse.
-- Reject: the issue is returned to where it came from.
create or replace function public.decide_project_transfer(p_id uuid, p_decision text, p_warehouse uuid default null, p_location uuid default null, p_note text default null)
returns void language plpgsql security invoker set search_path = public as $$
declare t project_transfers%rowtype; x record; v_doc uuid; v_item uuid; v_src uuid;
begin
  update project_transfers set status = p_decision, status_changed_at = now(), decision_note = p_note
   where id = p_id and status = 'pending' returning * into t;
  if not found then raise exception 'This transfer has already been decided or you are not allowed to decide it.'; end if;
  if p_decision = 'accepted' then
    if p_warehouse is null then raise exception 'Choose the receiving warehouse.'; end if;
    if p_location is not null and not exists (select 1 from locations l where l.id = p_location and l.warehouse_id = p_warehouse) then
      raise exception 'The location does not belong to the receiving warehouse.';
    end if;
    insert into stock_docs(doc_type, number, warehouse_id, project_id, received_by, status, notes)
    values ('project_in', 'PIN-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'project_in') + 1)::text, 5, '0'),
      p_warehouse, t.to_project_id, t.requested_by, 'approved', t.number)
    returning id into v_doc;
    for x in select i.id as line_id, i.qty, m.* from project_transfer_items i join stock_moves m on m.id = i.out_move_id where i.transfer_id = t.id loop
      insert into inventory_items(project_id, vendor_id, description, qty, unit, unit_price, currency, stock_code, item_code, tag_no, drawing_no, supplier_part_no,
          manufacturer, info1, info2, info3, info4, notes, buyer, material_type, equipment_brand, category_code, third_party_code, classification_1, classification_2,
          supplier_name, group_codes, official_unit, from_transfer_id)
        select t.to_project_id, s.vendor_id, s.description, x.qty, s.unit, s.unit_price, s.currency, s.stock_code, s.item_code, s.tag_no, s.drawing_no, s.supplier_part_no,
          s.manufacturer, s.info1, s.info2, s.info3, s.info4, s.notes, s.buyer, s.material_type, s.equipment_brand, s.category_code, s.third_party_code, s.classification_1,
          s.classification_2, s.supplier_name, s.group_codes, s.official_unit, t.id
        from inventory_items_r s where s.id = x.inventory_item_id
      returning id into v_item;
      insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, ref_move_id, serial_no, section, expiry_date, lot_no)
      values (v_doc, v_item, p_warehouse, p_location, x.qty, x.id, x.serial_no, x.section, x.expiry_date, x.lot_no);
      update project_transfer_items set new_item_id = v_item where id = x.line_id;
    end loop;
    update project_transfers set receipt_doc_id = v_doc where id = t.id;
  else
    select warehouse_id into v_src from stock_docs where id = t.withdrawal_doc_id;
    insert into stock_docs(doc_type, number, warehouse_id, project_id, returned_by, notes, pair_doc_id)
    values ('return', 'RT-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'return') + 1)::text, 5, '0'), v_src, t.from_project_id, t.issued_by, t.number, t.withdrawal_doc_id)
    returning id into v_doc;
    insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, ref_move_id, serial_no, section, expiry_date, lot_no)
    select v_doc, m.inventory_item_id, m.warehouse_id, m.location_id, -m.qty, m.id, m.serial_no, m.section, m.expiry_date, m.lot_no
      from project_transfer_items i join stock_moves m on m.id = i.out_move_id where i.transfer_id = t.id;
  end if;
end $$;

revoke all on function public.reorganize_stock(jsonb), public.debit_transfer(jsonb, jsonb), public.new_project_transfer(jsonb, jsonb),
  public.decide_project_transfer(uuid, text, uuid, uuid, text) from public, anon;
grant execute on function public.reorganize_stock(jsonb), public.debit_transfer(jsonb, jsonb), public.new_project_transfer(jsonb, jsonb),
  public.decide_project_transfer(uuid, text, uuid, uuid, text) to authenticated;

-- ───────────── List views ─────────────
create view public.v_shipment_list with (security_invoker = true) as
select s.id, s.scn, s.description, s.remarks, s.status, s.gross_weight, s.project_id, coalesce(j.job_no, pr.job_no) as job_no,
  coalesce(s.creation_date, s.created_at::date) as creation_date, s.created_at,
  o.number as po_number, case when o.blanket_id is not null then o.number end as po_release, b.number as po_agreement,
  v.name as vendor_name, y.name as voyage_name, c.number as consignment_number
from public.shipments s
left join public.projects pr on pr.id = s.project_id left join public.job_numbers j on j.id = s.job_number_id
left join public.po o on o.id = s.po_id left join public.po b on b.id = o.blanket_id
left join public.vendors v on v.id = s.vendor_id left join public.voyages y on y.id = s.voyage_id
left join public.consignments c on c.id = s.consignment_id;

create view public.v_voyage_list with (security_invoker = true) as
select y.id, y.name, y.description, y.remarks, y.origin_country, y.origin_city, y.dest_country, y.dest_city, y.created_at,
  (select string_agg(distinct p.job_no, ', ') from public.projects p
    where p.id = y.project_id or p.id = any(y.common_project_ids) or p.id in (select s.project_id from public.shipments s where s.voyage_id = y.id)) as projects,
  (select count(*) from public.shipments s where s.voyage_id = y.id) as shipment_count,
  (select count(*) from public.consignments c where c.voyage_id = y.id) as consignment_count
from public.voyages y;

create view public.v_waybill_list with (security_invoker = true) as
select c.id, c.voyage_id, coalesce(c.waybill_no, c.number) as waybill_no, c.number, y.name as voyage_name,
  (select string_agg(distinct p.job_no, ', ') from public.projects p
    where p.id = y.project_id or p.id = any(y.common_project_ids) or p.id in (select s.project_id from public.shipments s where s.consignment_id = c.id)) as projects,
  c.transport_mode, c.vehicle_info, c.notes, c.shipping_agent, c.shipment_type, c.etd, c.atd, c.eta_port, c.ata_port, c.eta, c.ata
from public.consignments c join public.voyages y on y.id = c.voyage_id;

create view public.v_logistics_invoice_list with (security_invoker = true) as
select l.id, l.level, l.voyage_id, l.shipment_id, s.scn, y.name as voyage_name, l.invoice_type, l.invoice_no, l.invoice_date, l.company, l.issued_to,
  l.description, l.amount, l.currency, l.cost_code, l.is_backcharge, l.backcharge_date,
  coalesce(nullif(trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),''), p.email) as created_by_name, l.created_at
from public.logistics_costs l
left join public.shipments s on s.id = l.shipment_id
left join public.voyages y on y.id = coalesce(l.voyage_id, s.voyage_id)
left join public.profiles p on p.id = l.created_by;

create view public.v_stock_doc_list with (security_invoker = true) as
select d.id, d.number, d.doc_type, d.status, d.doc_date, d.project_id, pr.job_no, w.code as warehouse_code, tw.code as to_warehouse_code,
  s.scn, d.invoice_no, d.delivery_note_no, d.truck_no, d.notes, d.received_by, d.returned_by, d.requested_by, d.issued_by, d.transferred_by,
  d.work_order, d.equipment_code, d.external_wo_code, d.is_liquid, d.mass_process, v.name as vendor_name,
  (select count(*) from public.stock_moves m where m.doc_id = d.id) as line_count,
  coalesce(nullif(trim(coalesce(u.first_name,'')||' '||coalesce(u.last_name,'')),''), u.email) as updated_by_name, coalesce(d.updated_at, d.created_at) as updated_at, d.created_at
from public.stock_docs d
left join public.projects pr on pr.id = d.project_id left join public.warehouses w on w.id = d.warehouse_id
left join public.warehouses tw on tw.id = d.to_warehouse_id left join public.shipments s on s.id = d.shipment_id
left join public.vendors v on v.id = d.vendor_id left join public.profiles u on u.id = coalesce(d.updated_by, d.created_by);

-- One row per document line, with the reserve's and the document's fields.
create view public.v_stock_move_list with (security_invoker = true) as
select m.id, m.doc_id, d.number, d.doc_type, d.status, d.doc_date, d.is_liquid, d.external_wo_code, d.invoice_no, d.delivery_note_no, d.truck_no,
  d.requested_by, d.issued_by, d.received_by, d.returned_by, i.id as item_id, i.inv_no, o.number as po_number, pl.item_no as po_item_no, s.scn,
  v.name as vendor_name, coalesce(i.stock_code, pl.stock_code) as stock_code, i.description, abs(m.qty) as qty, i.unit,
  i.official_unit, i.official_qty, m.section, m.serial_no, w.code as warehouse_code, lc.code as location_code, m.expiry_date, m.lot_no,
  m.notes, m.external_ref, coalesce(i.classification_1, pl.classification_1) as classification_1,
  coalesce(i.classification_2, pl.classification_2) as classification_2, rd.number as ref_number,
  case when d.doc_type = 'receipt' then
    (select -sum(x.qty) from public.stock_moves x join public.stock_docs xd on xd.id = x.doc_id
      where xd.doc_type = 'vendor_return' and x.inventory_item_id = m.inventory_item_id and x.warehouse_id = m.warehouse_id) end as vendor_returned_qty,
  coalesce(nullif(trim(coalesce(u.first_name,'')||' '||coalesce(u.last_name,'')),''), u.email) as updated_by_name, coalesce(m.updated_at, m.created_at) as updated_at, m.created_at
from public.stock_moves m
join public.stock_docs d on d.id = m.doc_id
join public.inventory_items_r i on i.id = m.inventory_item_id
left join public.po_lines pl on pl.id = i.po_line_id left join public.po o on o.id = i.po_id
left join public.shipments s on s.id = d.shipment_id left join public.vendors v on v.id = coalesce(d.vendor_id, i.vendor_id)
left join public.warehouses w on w.id = m.warehouse_id left join public.locations lc on lc.id = m.location_id
left join public.stock_moves rm on rm.id = m.ref_move_id left join public.stock_docs rd on rd.id = rm.doc_id
left join public.profiles u on u.id = coalesce(m.updated_by, d.created_by);

-- One row per transferred line: where it left and where it arrived.
create view public.v_transfer_item_list with (security_invoker = true) as
select o.id, d.id as doc_id, d.number, d.status, d.transferred_by, d.doc_date, d.notes,
  coalesce(fp.job_no, ip.job_no) as from_project, fw.code as from_warehouse, fl.code as from_location, o.expiry_date as from_expiry, o.lot_no as from_lot,
  coalesce(fp.job_no, ip.job_no) as to_project, tw.code as to_warehouse, tl.code as to_location, n.expiry_date as to_expiry, n.lot_no as to_lot,
  i.description, -o.qty as qty, su.in_stock, su.debited, i.unit, o.notes as item_notes, i.stock_code, i.inv_no
from public.stock_moves o
join public.stock_docs d on d.id = o.doc_id and d.doc_type = 'transfer'
join public.inventory_items_r i on i.id = o.inventory_item_id
join public.inventory_summary su on su.id = i.id
left join public.stock_moves n on n.ref_move_id = o.id and n.doc_id = o.doc_id
left join public.projects fp on fp.id = d.project_id left join public.projects ip on ip.id = i.project_id
left join public.warehouses fw on fw.id = o.warehouse_id left join public.locations fl on fl.id = o.location_id
left join public.warehouses tw on tw.id = n.warehouse_id left join public.locations tl on tl.id = n.location_id
where o.qty < 0;

create view public.v_uosd_list with (security_invoker = true) as
select u.id, (select count(*) from public.attachments a where a.doc_type = 'uosd' and a.doc_id = u.id)
    + (select count(*) from public.attachments a where a.doc_type = 'stock_doc' and a.doc_id = u.receipt_id) as attachment_count,
  u.number, d.number as receipt_number, u.status, u.notes, u.opened_by, u.opening_date, (select count(*) from public.uosd_items x where x.uosd_id = u.id) as item_count
from public.uosd u left join public.stock_docs d on d.id = u.receipt_id;

create view public.v_reserve_list with (security_invoker = true) as
select i.id, i.inv_no, i.project_id, pr.job_no, o.number as po_number, o.status as po_status, pl.item_no as po_item_no, i.description,
  pl.cost_code, v.name as vendor_name, i.qty, su.received, su.withdrawn, su.debited, su.in_stock, i.unit, i.official_unit, i.official_qty,
  i.tag_no, coalesce(i.stock_code, pl.stock_code) as stock_code, coalesce(i.third_party_code, pl.third_party_code) as third_party_code,
  coalesce(i.category_code, pl.category_code) as category_code, coalesce(i.material_type, pl.material_type) as material_type,
  coalesce(i.classification_1, pl.classification_1) as classification_1, coalesce(i.classification_2, pl.classification_2) as classification_2,
  (select string_agg(g.name, ', ' order by g.name) from public.material_groups g
    where g.org_id = i.org_id and (g.code = any(i.group_codes)
      or g.code in (select x.group_code from public.stock_code_groups x where x.org_id = i.org_id and x.stock_code = coalesce(i.stock_code, pl.stock_code))
      or g.code in (select c.group_code from public.stock_codes c where c.org_id = i.org_id and c.code = coalesce(i.stock_code, pl.stock_code)))) as groups,
  i.manufacturer, i.drawing_no, i.supplier_part_no, coalesce(i.equipment_brand, pl.equipment_brand) as equipment_brand,
  coalesce(i.supplier_name, i.manufacturer) as supplier_name,
  coalesce(nullif(trim(coalesce(b.first_name,'')||' '||coalesce(b.last_name,'')),''), b.email) as buyer_name,
  i.info1, i.info2, i.info3, i.info4, i.notes
from public.inventory_items_r i
join public.inventory_summary su on su.id = i.id
left join public.projects pr on pr.id = i.project_id
left join public.po o on o.id = i.po_id left join public.po_lines pl on pl.id = i.po_line_id
left join public.vendors v on v.id = i.vendor_id
left join public.profiles b on b.id = coalesce(i.buyer, pl.buyer);

-- Stock by place, for inventory reorganization. Lot and expiry are those of the latest entry into that place
-- (first to expire when several): the balance itself is not kept per lot.
create view public.v_stock_place with (security_invoker = true) as
select b.inventory_item_id::text || '|' || b.warehouse_id::text || '|' || coalesce(b.location_id::text, '') as id,
  b.inventory_item_id, b.warehouse_id, b.location_id, i.project_id, i.inv_no, coalesce(i.stock_code, pl.stock_code) as stock_code, i.description,
  l.lot_no, l.expiry_date, w.code as warehouse_code, lc.code as location_code, b.qty,
  (select -coalesce(sum(m.qty), 0) from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
    where d.doc_type = 'debit' and m.inventory_item_id = b.inventory_item_id and m.warehouse_id = b.warehouse_id and m.location_id is not distinct from b.location_id)
  - (select coalesce(sum(m.qty), 0) from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
      join public.stock_moves r on r.id = m.ref_move_id join public.stock_docs rd on rd.id = r.doc_id
    where d.doc_type = 'return' and rd.doc_type = 'debit' and m.inventory_item_id = b.inventory_item_id and r.warehouse_id = b.warehouse_id and r.location_id is not distinct from b.location_id) as debit_qty,
  i.unit, (select count(*) from public.attachments a where a.doc_type = 'inv' and a.doc_id = i.id) as attachment_count,
  coalesce(nullif(trim(coalesce(u.first_name,'')||' '||coalesce(u.last_name,'')),''), u.email) as updated_by_name
from public.stock_balance b
join public.inventory_items_r i on i.id = b.inventory_item_id
left join public.po_lines pl on pl.id = i.po_line_id
join public.warehouses w on w.id = b.warehouse_id
left join public.locations lc on lc.id = b.location_id
left join lateral (
  select m.lot_no, m.expiry_date, m.updated_by from public.stock_moves m
   where m.inventory_item_id = b.inventory_item_id and m.warehouse_id = b.warehouse_id and m.location_id is not distinct from b.location_id and m.qty > 0
   order by m.expiry_date nulls last, m.created_at desc limit 1) l on true
left join public.profiles u on u.id = coalesce(l.updated_by, i.updated_by)
where b.qty > 0;

create view public.v_project_transfer_list with (security_invoker = true) as
select t.id, t.number, t.transfer_date, t.from_project_id, f.job_no as from_project, f.name as from_project_name,
  t.to_project_id, p.job_no as to_project, p.name as to_project_name, t.requested_by, t.issued_by,
  (select count(*) from public.project_transfer_items x where x.transfer_id = t.id) as item_count,
  t.status, t.status_changed_at, d.number as withdrawal_number, t.withdrawal_doc_id, t.decision_note,
  coalesce(nullif(trim(coalesce(u.first_name,'')||' '||coalesce(u.last_name,'')),''), u.email) as updated_by_name, t.updated_at
from public.project_transfers t
join public.projects f on f.id = t.from_project_id join public.projects p on p.id = t.to_project_id
left join public.stock_docs d on d.id = t.withdrawal_doc_id
left join public.profiles u on u.id = coalesce(t.updated_by, t.created_by);

do $$ declare v text; begin
  foreach v in array array['v_shipment_list','v_voyage_list','v_waybill_list','v_logistics_invoice_list','v_stock_doc_list','v_stock_move_list',
      'v_transfer_item_list','v_uosd_list','v_reserve_list','v_stock_place','v_project_transfer_list'] loop
    execute format('revoke all on public.%I from anon', v);
    execute format('grant select on public.%I to authenticated, service_role', v);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0110_shipment_warehouse') on conflict do nothing;
