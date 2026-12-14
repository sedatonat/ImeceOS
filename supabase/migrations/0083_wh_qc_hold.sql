-- 0083: QC hold (inspection pending) on received stock.
--   Goods received on an approved receipt can be put on QC hold (by hand, or automatically when the company
--   setting wh_stock_settings.qc_hold_on_receipt is on). Held quantity is physically in the warehouse but is NOT free stock:
--   stock health and minimum stock use free = balance − held. QC releases (accepts) or rejects; a rejection can link an NCR.
--   Blocked quantity = pending hold quantity + rejected quantity not yet disposed (returned to vendor / scrapped).
--   Issues, custody and transfers may not take a warehouse below its blocked quantity (database guard).
-- Additive: new table, new views, one new settings column; v_wh_stock_health and v_min_stock keep every column
-- and gain held_qty at the end.

insert into public.permissions(key, module, name_en, name_tr) values
  ('warehouse.qc_holds.change','warehouse','QC hold: put received stock on hold','Kalite beklemesi: gelen malı beklemeye al'),
  ('qaqc.qc_holds.decide','qaqc','QC hold: release or reject','Kalite beklemesi: kabul et / reddet')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('warehouse.qc_holds.change'), ('qaqc.qc_holds.decide')) k(key)
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

alter table public.wh_stock_settings add column if not exists qc_hold_on_receipt boolean not null default false;

create table public.wh_qc_holds (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null default public.current_org() references public.organizations(id),
  receipt_move_id   uuid not null unique references public.stock_moves(id) on delete cascade,
  doc_id            uuid not null references public.stock_docs(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id),
  warehouse_id      uuid not null references public.warehouses(id),
  location_id       uuid references public.locations(id),
  qty               numeric(18,3) not null check (qty > 0),
  held_at           date not null default current_date,
  status            text not null default 'pending' check (status in ('pending','released','rejected')),
  released_qty      numeric(18,3) not null default 0 check (released_qty >= 0),
  rejected_qty      numeric(18,3) not null default 0 check (rejected_qty >= 0),
  disposed          boolean not null default false,
  ncr_id            uuid references public.ncr(id) on delete set null,
  inspection_ref    text,
  notes             text,
  decided_by        uuid references auth.users(id),
  decided_at        timestamptz,
  created_by        uuid default auth.uid() references auth.users(id),
  created_at        timestamptz not null default now(),
  check (status = 'pending' or released_qty + rejected_qty = qty)
);
create index wh_qc_holds_org on public.wh_qc_holds(org_id);
create index wh_qc_holds_item on public.wh_qc_holds(inventory_item_id, warehouse_id);
create index wh_qc_holds_pending on public.wh_qc_holds(held_at) where status = 'pending';

alter table public.wh_qc_holds enable row level security;
revoke all on public.wh_qc_holds from anon;
create policy org_wall on public.wh_qc_holds as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.wh_qc_holds for select to authenticated using (public.is_org_member(org_id));
create policy add on public.wh_qc_holds for insert to authenticated
  with check (public.has_perm(org_id, 'warehouse.qc_holds.change')
    and exists (select 1 from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
                where m.id = receipt_move_id and d.doc_type = 'receipt' and m.qty > 0));
create policy change on public.wh_qc_holds for update to authenticated
  using (public.has_perm(org_id, 'warehouse.qc_holds.change') or public.has_perm(org_id, 'qaqc.qc_holds.decide'))
  with check (public.has_perm(org_id, 'warehouse.qc_holds.change') or public.has_perm(org_id, 'qaqc.qc_holds.decide'));
create policy remove on public.wh_qc_holds for delete to authenticated
  using (status = 'pending' and public.has_perm(org_id, 'warehouse.qc_holds.change'));

-- Insert: item, warehouse, location and document come from the receipt line (never from the client); qty ≤ line qty.
-- Update: the line and the quantity are fixed; a decision needs qaqc.qc_holds.decide and is taken once
-- (pending → released / rejected); after a rejection only "disposed" and the NCR link may change.
create or replace function public.wh_qc_hold_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare m record;
begin
  if tg_op = 'INSERT' then
    select sm.doc_id, sm.inventory_item_id, sm.warehouse_id, sm.location_id, sm.qty, d.org_id into m
      from stock_moves sm join stock_docs d on d.id = sm.doc_id where sm.id = new.receipt_move_id;
    new.doc_id := m.doc_id; new.inventory_item_id := m.inventory_item_id; new.warehouse_id := m.warehouse_id;
    new.location_id := m.location_id; new.org_id := coalesce(m.org_id, new.org_id);
    new.qty := least(coalesce(new.qty, m.qty), m.qty);
    new.status := 'pending'; new.released_qty := 0; new.rejected_qty := 0; new.disposed := false;
    new.decided_by := null; new.decided_at := null;
    return new;
  end if;
  new.receipt_move_id := old.receipt_move_id; new.doc_id := old.doc_id; new.inventory_item_id := old.inventory_item_id;
  new.warehouse_id := old.warehouse_id; new.location_id := old.location_id; new.qty := old.qty; new.org_id := old.org_id;
  new.held_at := old.held_at; new.created_by := old.created_by; new.created_at := old.created_at;
  if new.status is distinct from old.status or new.released_qty is distinct from old.released_qty or new.rejected_qty is distinct from old.rejected_qty then
    if auth.uid() is not null and not has_perm(old.org_id, 'qaqc.qc_holds.decide') then
      raise exception 'Not allowed: QC hold release / reject (qaqc.qc_holds.decide)' using errcode = '42501';
    end if;
    if old.status <> 'pending' then raise exception 'This QC hold has already been decided.'; end if;
    if new.status = 'released' then new.released_qty := old.qty; new.rejected_qty := 0;
    elsif new.status = 'rejected' then
      if new.rejected_qty <= 0 or new.rejected_qty > old.qty then new.rejected_qty := old.qty; end if;
      new.released_qty := old.qty - new.rejected_qty;
    end if;
    new.decided_by := auth.uid(); new.decided_at := now();
  end if;
  if new.disposed and new.status <> 'rejected' then new.disposed := false; end if;
  return new;
end $$;
create trigger wh_qc_hold_guard before insert or update on public.wh_qc_holds for each row execute function public.wh_qc_hold_guard();

-- Blocked quantity per item, warehouse and location.
create or replace view public.v_wh_qc_blocked with (security_invoker = true) as
select h.org_id, h.inventory_item_id, h.warehouse_id, h.location_id,
  sum(case when h.status = 'pending' then h.qty when h.status = 'rejected' and not h.disposed then h.rejected_qty else 0 end) as held_qty
from public.wh_qc_holds h
where h.status = 'pending' or (h.status = 'rejected' and not h.disposed)
group by 1, 2, 3, 4;
grant select on public.v_wh_qc_blocked to authenticated, service_role;

-- Balance with the held part split off: qty (physical) = held_qty + free_qty.
create or replace view public.v_stock_free with (security_invoker = true) as
select b.inventory_item_id, b.warehouse_id, b.location_id, b.qty,
  least(coalesce(h.held_qty, 0), greatest(b.qty, 0)) as held_qty,
  greatest(b.qty - coalesce(h.held_qty, 0), 0) as free_qty
from public.stock_balance b
left join public.v_wh_qc_blocked h on h.inventory_item_id = b.inventory_item_id and h.warehouse_id = b.warehouse_id
  and h.location_id is not distinct from b.location_id;
grant select on public.v_stock_free to authenticated, service_role;

-- Lines on hold / decided, with age in days (QC hold list).
create or replace view public.v_wh_qc_holds with (security_invoker = true) as
select h.*, d.number as doc_number, d.doc_date, d.project_id, i.inv_no, i.description, i.unit, i.po_id, o.number as po_number,
  coalesce(i.vendor_id, d.vendor_id) as vendor_id, v.name as vendor_name, w.code as warehouse_code, n.number as ncr_number,
  (coalesce(h.decided_at::date, current_date) - h.held_at) as age_days,
  case when h.status = 'pending' then h.qty when h.status = 'rejected' and not h.disposed then h.rejected_qty else 0 end as blocked_qty
from public.wh_qc_holds h
join public.stock_docs d on d.id = h.doc_id
join public.inventory_items i on i.id = h.inventory_item_id
join public.warehouses w on w.id = h.warehouse_id
left join public.po o on o.id = i.po_id
left join public.vendors v on v.id = coalesce(i.vendor_id, d.vendor_id)
left join public.ncr n on n.id = h.ncr_id;
revoke all on public.v_wh_qc_blocked, public.v_stock_free, public.v_wh_qc_holds from anon;
grant select on public.v_wh_qc_holds to authenticated, service_role;

-- Automatic hold when a receipt is approved and the company setting is on.
create or replace function public.wh_qc_hold_on_receipt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.doc_type = 'receipt' and new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved')
     and exists (select 1 from wh_stock_settings s where s.org_id = new.org_id and s.qc_hold_on_receipt) then
    insert into wh_qc_holds(org_id, receipt_move_id, doc_id, inventory_item_id, warehouse_id, location_id, qty, created_by)
      select new.org_id, m.id, m.doc_id, m.inventory_item_id, m.warehouse_id, m.location_id, m.qty, auth.uid()
      from stock_moves m where m.doc_id = new.id and m.qty > 0
    on conflict (receipt_move_id) do nothing;
  end if;
  return new;
end $$;
create trigger wh_qc_hold_on_receipt after insert or update of status on public.stock_docs
  for each row execute function public.wh_qc_hold_on_receipt();

-- Guard: an outgoing move (issue, custody, transfer) may not take free stock below zero in that warehouse.
-- Returns to the vendor are allowed (that is how rejected goods leave).
create or replace function public.wh_qc_hold_issue_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text; v_bal numeric; v_held numeric;
begin
  if new.qty >= 0 or auth.uid() is null then return new; end if;
  select doc_type into v_type from stock_docs where id = new.doc_id;
  if v_type not in ('withdrawal', 'debit', 'transfer') then return new; end if;
  select coalesce(sum(case when status = 'pending' then qty when status = 'rejected' and not disposed then rejected_qty else 0 end), 0) into v_held
    from wh_qc_holds where inventory_item_id = new.inventory_item_id and warehouse_id = new.warehouse_id;
  if v_held <= 0 then return new; end if;
  select coalesce(sum(m.qty), 0) into v_bal from stock_moves m join stock_docs d on d.id = m.doc_id
    where m.inventory_item_id = new.inventory_item_id and m.warehouse_id = new.warehouse_id and public.stock_doc_final(d.doc_type, d.status);
  if v_bal + new.qty < v_held - 1e-9 then
    raise exception 'Quantity on QC hold cannot be issued: free % , on hold %.', greatest(v_bal - v_held, 0), v_held using errcode = '23514';
  end if;
  return new;
end $$;
create trigger wh_qc_hold_issue_guard before insert on public.stock_moves for each row execute function public.wh_qc_hold_issue_guard();

-- Stock health: on_hand is now free of held quantity; held_qty appended.
create or replace view public.v_wh_stock_health with (security_invoker = true) as
with bal as (
  select l.org_id, l.item_key, sum(b.free_qty) filter (where not l.reserved) as free_qty, sum(b.qty) filter (where l.reserved) as reserved_qty,
    sum(b.free_qty * coalesce(l.unit_price, 0)) filter (where not l.reserved) as free_value,
    sum(b.held_qty) as held_qty
  from public.v_stock_free b join public.v_wh_item_lines l on l.id = b.inventory_item_id group by 1, 2
), c as (
  select org_id, item_key, sum(qty) filter (where doc_date > current_date - 90) as cons90, sum(qty) filter (where doc_date > current_date - 365) as cons365, max(doc_date) as last_issue
  from public.v_wh_consumption group by 1, 2
), rc as (
  select l.org_id, l.item_key, max(d.doc_date) as last_receipt
  from public.stock_moves m join public.stock_docs d on d.id = m.doc_id join public.v_wh_item_lines l on l.id = m.inventory_item_id
  where d.doc_type = 'receipt' and public.stock_doc_final(d.doc_type, d.status) group by 1, 2
)
select bal.org_id, bal.item_key, a.description, a.unit, coalesce(a.abc_class, 'C') as abc_class,
  coalesce(bal.free_qty, 0) as on_hand, coalesce(bal.reserved_qty, 0) as reserved_qty, coalesce(bal.free_value, 0) as stock_value,
  coalesce(c.cons90, 0) as cons90, coalesce(c.cons365, 0) as cons365, c.last_issue, rc.last_receipt,
  current_date - c.last_issue as days_since_issue, current_date - rc.last_receipt as days_since_receipt,
  coalesce(bal.held_qty, 0) as held_qty
from bal
left join public.v_wh_abc a on a.org_id is not distinct from bal.org_id and a.item_key = bal.item_key
left join c on c.org_id is not distinct from bal.org_id and c.item_key = bal.item_key
left join rc on rc.org_id is not distinct from bal.org_id and rc.item_key = bal.item_key
where coalesce(bal.free_qty, 0) > 0;
grant select on public.v_wh_stock_health to authenticated, service_role;

-- Minimum stock: on_hand is free stock (held excluded); held appended.
create or replace view public.v_min_stock with (security_invoker = true) as
select r.id, r.warehouse_id,
  coalesce((select sum(b.free_qty) from public.v_stock_free b join public.inventory_items i on i.id = b.inventory_item_id
            left join public.po_lines pl on pl.id = i.po_line_id
            where b.warehouse_id = r.warehouse_id
              and case when r.stock_code is not null then coalesce(i.stock_code, pl.stock_code) = r.stock_code
                       else strpos(lower(i.description), lower(r.description)) > 0 end), 0) as on_hand,
  coalesce((select sum(greatest(pl.qty - coalesce((select sum(s.received - s.vendor_returned) from public.inventory_summary s where s.po_line_id = pl.id), 0), 0))
            from public.po_lines pl join public.po o on o.id = pl.po_id
            where o.status = 'approved' and not pl.deleted and (w.project_id is null or o.project_id = w.project_id)
              and case when r.stock_code is not null then pl.stock_code = r.stock_code
                       else strpos(lower(pl.description), lower(r.description)) > 0 end), 0) as on_order,
  coalesce((select sum(greatest(ml.qty - coalesce((select sum(x.qty) from public.po_lines x where x.mr_line_id = ml.id and not x.deleted), 0), 0))
            from public.mr_lines ml join public.mr m on m.id = ml.mr_id
            where m.status in ('draft', 'waiting', 'approved') and not ml.deleted and (w.project_id is null or m.project_id = w.project_id)
              and case when r.stock_code is not null then ml.stock_code = r.stock_code
                       else strpos(lower(ml.description), lower(r.description)) > 0 end), 0)
  + coalesce((select sum(pl.qty) from public.po_lines pl join public.po o on o.id = pl.po_id
            where o.status in ('draft', 'waiting') and not pl.deleted and (w.project_id is null or o.project_id = w.project_id)
              and case when r.stock_code is not null then pl.stock_code = r.stock_code
                       else strpos(lower(pl.description), lower(r.description)) > 0 end), 0) as open_req,
  coalesce((select sum(b.held_qty) from public.v_stock_free b join public.inventory_items i on i.id = b.inventory_item_id
            left join public.po_lines pl on pl.id = i.po_line_id
            where b.warehouse_id = r.warehouse_id
              and case when r.stock_code is not null then coalesce(i.stock_code, pl.stock_code) = r.stock_code
                       else strpos(lower(i.description), lower(r.description)) > 0 end), 0) as held_qty
from public.min_stock r join public.warehouses w on w.id = r.warehouse_id;
grant select on public.v_min_stock to authenticated, service_role;

insert into ops.schema_versions(version) values ('0083_wh_qc_hold') on conflict do nothing;
