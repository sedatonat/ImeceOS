-- 0053 · Supply accuracy (Blok 2 · Tedarik doğruluğu)
-- 1) A bidder's quote total is quantity × unit price (latest round per line), kept by the database; old totals are corrected.
-- 2) Stock counts only final stock documents: a goods receipt (and a count adjustment) counts once approved;
--    issues, returns and transfers have no approval step and count unless refused.
-- 3) Three-way match: received = approved receipts minus returns to the vendor; the person who opened an invoice cannot approve it.
-- 4) Closing a cycle count writes an approved adjustment for the differences; a different person approves the count.
-- 5) Minimum stock sees what is on the way (approved orders, not yet received) and open requests.
-- 6) An order with open deliveries, open invoices or received-but-not-invoiced quantities cannot be closed.

-- ───────────── 1 · Quote total = Σ qty × unit price ─────────────
create or replace function public.rfq_vendor_total(p_rfq uuid, p_vendor uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select sum(l.qty * q.unit_price)
  from rfq_lines l
  cross join lateral (select x.unit_price from rfq_quotes x where x.rfq_line_id = l.id and x.vendor_id = p_vendor
                      order by x.round desc limit 1) q
  where l.rfq_id = p_rfq and q.unit_price is not null
$$;
-- prices are behind the price wall: only the database itself calls this
revoke all on function public.rfq_vendor_total(uuid, uuid) from public, anon, authenticated;

create or replace function public.rfq_quote_total_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_table_name = 'rfq_quotes' then
    for r in select distinct x.rfq_id, x.vendor_id from (
        select new.rfq_id, new.vendor_id where tg_op <> 'DELETE'
        union all select old.rfq_id, old.vendor_id where tg_op <> 'INSERT') x loop
      update rfq_vendors set quote_total = rfq_vendor_total(r.rfq_id, r.vendor_id) where rfq_id = r.rfq_id and vendor_id = r.vendor_id;
    end loop;
  else -- rfq_lines: quantity changed
    update rfq_vendors v set quote_total = rfq_vendor_total(v.rfq_id, v.vendor_id)
      where v.rfq_id = new.rfq_id and exists (select 1 from rfq_quotes q where q.rfq_id = v.rfq_id and q.vendor_id = v.vendor_id);
  end if;
  return null;
end $$;
drop trigger if exists zz_quote_total on public.rfq_quotes;
create trigger zz_quote_total after insert or update or delete on public.rfq_quotes for each row execute function public.rfq_quote_total_sync();
drop trigger if exists zz_quote_total on public.rfq_lines;
create trigger zz_quote_total after update of qty on public.rfq_lines for each row when (old.qty is distinct from new.qty) execute function public.rfq_quote_total_sync();

-- data fix: totals written before as the sum of unit prices
update public.rfq_vendors v set quote_total = public.rfq_vendor_total(v.rfq_id, v.vendor_id)
  where exists (select 1 from public.rfq_quotes q where q.rfq_id = v.rfq_id and q.vendor_id = v.vendor_id)
    and v.quote_total is distinct from public.rfq_vendor_total(v.rfq_id, v.vendor_id);

-- ───────────── 2 · Only final stock documents count ─────────────
-- stock_docs.status: draft | waiting | approved | declined (0005). Only receipts (and count adjustments) go through approval.
create or replace function public.stock_doc_final(p_type text, p_status text) returns boolean
language sql immutable as $$
  select case when p_type in ('receipt', 'adjust') then p_status = 'approved'
              else coalesce(p_status, 'draft') <> 'declined' end
$$;

create or replace view public.stock_balance with (security_invoker = true) as
select m.inventory_item_id, m.warehouse_id, m.location_id, sum(m.qty) as qty
from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
where public.stock_doc_final(d.doc_type, d.status)
group by 1,2,3 having sum(m.qty) <> 0;

create or replace view public.inventory_summary with (security_invoker = true) as
select i.id, i.inv_no, i.po_id, i.po_line_id, i.description, i.qty, i.unit,
  coalesce(sum(m.qty) filter (where m.doc_type = 'receipt'),0) as received,
  -coalesce(sum(m.qty) filter (where m.doc_type in ('withdrawal')),0) as withdrawn,
  -coalesce(sum(m.qty) filter (where m.doc_type in ('debit')),0) as debited,
  coalesce(sum(m.qty) filter (where m.doc_type = 'return'),0) as returned,
  -coalesce(sum(m.qty) filter (where m.doc_type = 'vendor_return'),0) as vendor_returned,
  coalesce(sum(m.qty),0) as in_stock
from public.inventory_items i
left join (select sm.inventory_item_id, sm.qty, sd.doc_type
           from public.stock_moves sm join public.stock_docs sd on sd.id = sm.doc_id
           where public.stock_doc_final(sd.doc_type, sd.status)) m on m.inventory_item_id = i.id
group by i.id;

-- Draft receipts no longer show as "received", so the order-quantity limit is kept by the database
-- over every receipt line that is not refused (the screen check alone would let two drafts over-receive).
create or replace function public.wh_receipt_over_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text; v_item record; v_total numeric;
begin
  if auth.uid() is null then return new; end if;
  select doc_type into v_type from stock_docs where id = new.doc_id;
  if v_type is distinct from 'receipt' then return new; end if;
  select id, qty, po_line_id, description into v_item from inventory_items where id = new.inventory_item_id;
  if v_item.po_line_id is null then return new; end if;
  select coalesce(sum(m.qty), 0) into v_total from stock_moves m join stock_docs d on d.id = m.doc_id
    where m.inventory_item_id = new.inventory_item_id and d.doc_type = 'receipt' and d.status <> 'declined'
      and m.id <> new.id;
  if v_total + new.qty > v_item.qty + 1e-9 then
    raise exception 'Sipariş miktarını aşıyor (%): sipariş %, girişlerde %. Fazla gelen için UOS&D açın.', v_item.description, v_item.qty, v_total
      using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists zz_receipt_over on public.stock_moves;
create trigger zz_receipt_over before insert or update of qty, inventory_item_id, doc_id on public.stock_moves
  for each row execute function public.wh_receipt_over_guard();

-- ───────────── 3 · Three-way match ─────────────
-- received = approved receipts − returns to the vendor
create or replace view public.v_match with (security_invoker = true) as
select pl.id as po_line_id, pl.po_id, o.number as po_number, v.name as vendor_name, pl.item_no, pl.description, pl.qty as po_qty, pl.unit_price as po_price,
  coalesce((select sum(s.received - s.vendor_returned) from public.inventory_summary s where s.po_line_id = pl.id),0) as received_qty,
  coalesce((select sum(il.qty) from public.invoice_lines il join public.invoices i on i.id = il.invoice_id where il.po_line_id = pl.id),0) as invoiced_qty,
  (select max(il.unit_price) from public.invoice_lines il where il.po_line_id = pl.id) as invoiced_price, pl.material_type
from public.po_lines_r pl join public.po o on o.id = pl.po_id left join public.vendors v on v.id = o.vendor_id where not pl.deleted;

-- the person who opened the invoice cannot approve it (no exception for administrators)
create or replace function public.fin_invoice_sod() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  if new.status = 'approved' and old.status not in ('approved', 'paid') and new.created_by = auth.uid() then
    raise exception 'Görevler ayrılığı: faturayı açan kişi onaylayamaz.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists zz_invoice_sod on public.invoices;
create trigger zz_invoice_sod before update of status on public.invoices for each row execute function public.fin_invoice_sod();

-- ───────────── 4 · Cycle count: approval by another person, adjustment on close ─────────────
-- cycle_counts.status: open → counted (sent for approval) → closed (approved). counted → open = sent back.
alter table public.cycle_counts add column if not exists created_by uuid default auth.uid() references auth.users(id);
alter table public.cycle_counts add column if not exists submitted_by uuid references auth.users(id);
alter table public.cycle_counts add column if not exists approved_by uuid references auth.users(id);
alter table public.cycle_counts add column if not exists approved_at timestamptz;
alter table public.cycle_counts add column if not exists adjust_doc_id uuid references public.stock_docs(id);

create or replace function public.wh_count_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid();
begin
  new.created_by := old.created_by;
  if old.status = 'closed' and pg_trigger_depth() = 1 and u is not null
     and (new.status, new.adjust_doc_id, new.approved_by) is distinct from (old.status, old.adjust_doc_id, old.approved_by) then
    raise exception 'Kapanmış sayım değiştirilemez.' using errcode = '42501';
  end if;
  if new.status is not distinct from old.status then return new; end if;
  if new.status = 'counted' then
    if old.status <> 'open' then raise exception 'Yalnız açık sayım onaya gönderilir.'; end if;
    new.submitted_by := u;
  elsif new.status = 'open' then
    if old.status <> 'counted' then raise exception 'Sayım geri açılamaz.'; end if;
    new.submitted_by := null;
  elsif new.status = 'closed' then
    if u is not null then
      if old.status <> 'counted' then
        raise exception 'Sayım önce "sayıldı" olarak onaya gönderilir; onaylayan ayrı kişidir.' using errcode = '42501';
      end if;
      if u = old.created_by or u = old.submitted_by then
        raise exception 'Görevler ayrılığı: sayımı açan / sayan kişi onaylayamaz.' using errcode = '42501';
      end if;
      if not has_perm(new.org_id, 'warehouse.stock_doc_approvals.decide') then
        raise exception 'Yetkiniz yok: sayım onayı' using errcode = '42501';
      end if;
    end if;
    new.approved_by := u; new.approved_at := now();
  else
    raise exception 'Geçersiz sayım durumu: %', new.status;
  end if;
  return new;
end $$;
drop trigger if exists zz_count_guard on public.cycle_counts;
create trigger zz_count_guard before update on public.cycle_counts for each row execute function public.wh_count_guard();

-- the approved count writes one approved adjustment document: counted − system quantity per line
create or replace function public.wh_count_adjust() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_doc uuid;
begin
  if not exists (select 1 from cycle_count_items where count_id = new.id and counted_qty is not null and counted_qty <> system_qty) then
    return null;
  end if;
  insert into stock_docs(org_id, doc_type, number, doc_date, warehouse_id, status, notes, created_by)
    values (new.org_id, 'adjust', 'ADJ-' || new.number, current_date, new.warehouse_id, 'approved',
            'Sayım farkı · ' || new.number, coalesce(new.approved_by, auth.uid()))
    returning id into v_doc;
  insert into stock_moves(org_id, doc_id, inventory_item_id, warehouse_id, location_id, qty, notes)
    select new.org_id, v_doc, i.inventory_item_id, new.warehouse_id, i.location_id, i.counted_qty - i.system_qty, 'Sayım farkı'
    from cycle_count_items i where i.count_id = new.id and i.counted_qty is not null and i.counted_qty <> i.system_qty;
  update cycle_counts set adjust_doc_id = v_doc where id = new.id;
  return null;
end $$;
drop trigger if exists zz_count_adjust on public.cycle_counts;
create trigger zz_count_adjust after update of status on public.cycle_counts for each row
  when (new.status = 'closed' and old.status is distinct from 'closed' and new.adjust_doc_id is null)
  execute function public.wh_count_adjust();

-- lines of a count sent for approval (or closed) are fixed
create or replace function public.wh_count_items_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  select status into s from cycle_counts where id = case when tg_op = 'DELETE' then old.count_id else new.count_id end;
  if s is distinct from 'open' then
    raise exception 'Onaya gönderilmiş / kapanmış sayımın kalemleri değiştirilemez.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists zz_count_items_lock on public.cycle_count_items;
create trigger zz_count_items_lock before insert or update or delete on public.cycle_count_items for each row execute function public.wh_count_items_lock();

-- adjustment documents are written only by the count approval, never by hand
create or replace function public.wh_adjust_by_count_only() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_type text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_table_name = 'stock_docs' then
    if (tg_op <> 'INSERT' and old.doc_type = 'adjust') or (tg_op <> 'DELETE' and new.doc_type = 'adjust') then
      raise exception 'Sayım düzeltmesi elle açılamaz / değiştirilemez; sayım onayıyla oluşur.' using errcode = '42501';
    end if;
  else
    select doc_type into v_type from stock_docs where id = case when tg_op = 'DELETE' then old.doc_id else new.doc_id end;
    if v_type = 'adjust' then
      raise exception 'Sayım düzeltmesinin kalemleri değiştirilemez.' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists zz_adjust_only on public.stock_docs;
create trigger zz_adjust_only before insert or update or delete on public.stock_docs for each row execute function public.wh_adjust_by_count_only();
drop trigger if exists zz_adjust_only on public.stock_moves;
create trigger zz_adjust_only before insert or update or delete on public.stock_moves for each row execute function public.wh_adjust_by_count_only();

-- ───────────── 5 · Minimum stock: on hand, on the way, open requests ─────────────
-- A rule with a stock code matches by stock code; without one, by description (contains).
-- on_order = approved order lines not yet received (net of vendor returns);
-- open_req = request lines not yet on an order + lines of orders not yet approved.
-- Orders and requests are counted for the warehouse's project (all projects if the warehouse has none).
create or replace view public.v_min_stock with (security_invoker = true) as
select r.id, r.warehouse_id,
  coalesce((select sum(b.qty) from public.stock_balance b join public.inventory_items i on i.id = b.inventory_item_id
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
                       else strpos(lower(pl.description), lower(r.description)) > 0 end), 0) as open_req
from public.min_stock r join public.warehouses w on w.id = r.warehouse_id;
grant select on public.v_min_stock to authenticated, service_role;

-- ───────────── 6 · An order with open items cannot be closed ─────────────
create or replace function public.po_close_blockers(p_po uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare out text[] := '{}'; n int; v_org uuid;
begin
  select org_id into v_org from po where id = p_po;
  if v_org is null or (auth.uid() is not null and v_org is distinct from current_org()) then return out; end if;
  if exists (select 1 from stock_moves m join stock_docs d on d.id = m.doc_id join inventory_items i on i.id = m.inventory_item_id
             where i.po_id = p_po and d.doc_type = 'receipt' and d.status in ('draft', 'waiting')) then
    out := out || 'onay bekleyen mal kabulü var'::text;
  end if;
  select count(*) into n from invoices where po_id = p_po and status not in ('approved', 'paid');
  if n > 0 then out := out || format('%s onaylanmamış fatura var', n); end if;
  with l as (
    select pl.id, pl.qty,
      coalesce((select sum(s.received - s.vendor_returned) from inventory_summary s where s.po_line_id = pl.id), 0) as rec,
      coalesce((select sum(il.qty) from invoice_lines il where il.po_line_id = pl.id), 0) as inv
    from po_lines pl where pl.po_id = p_po and not pl.deleted and coalesce(pl.material_type, 'permanent') <> 'service')
  select count(*) filter (where qty - rec > 1e-6) into n from l;
  if n > 0 then out := out || format('%s kalemde teslim alınmamış miktar var (kalanı iptal için siparişi revize edip miktarı düşürün)', n); end if;
  with l as (
    select coalesce((select sum(s.received - s.vendor_returned) from inventory_summary s where s.po_line_id = pl.id), 0) as rec,
      coalesce((select sum(il.qty) from invoice_lines il where il.po_line_id = pl.id), 0) as inv
    from po_lines pl where pl.po_id = p_po and not pl.deleted and coalesce(pl.material_type, 'permanent') <> 'service')
  select count(*) filter (where rec - inv > 1e-6) into n from l;
  if n > 0 then out := out || format('%s kalemde teslim alınıp faturalanmamış miktar var', n); end if;
  return out;
end $$;
revoke all on function public.po_close_blockers(uuid) from public, anon;
grant execute on function public.po_close_blockers(uuid) to authenticated, service_role;

create or replace function public.po_close_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare b text[];
begin
  if auth.uid() is null or coalesce(current_setting('role', true), '') <> 'authenticated' then return new; end if;
  b := po_close_blockers(new.id);
  if coalesce(array_length(b, 1), 0) > 0 then
    raise exception 'Sipariş kapatılamaz: %.', array_to_string(b, '; ') using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists zz_po_close_guard on public.po;
create trigger zz_po_close_guard before update of status on public.po for each row
  when (new.status = 'closed' and old.status is distinct from 'closed') execute function public.po_close_guard();
