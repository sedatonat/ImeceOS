-- 0185: v_min_stock read every order line, requisition line and stock movement of the company (17 seconds with 86,000 order lines) to answer for some
-- 900 rules. Now only the goods that a rule means are added up: its stock code, or without one its words in the description. The numbers are the same.
create or replace view public.v_min_stock with (security_invoker = true) as
with rules as materialized (
  select r.id, r.warehouse_id, r.stock_code, lower(r.description) as descr, w.project_id from min_stock r join warehouses w on w.id = r.warehouse_id
), codes as materialized (select distinct stock_code from rules where stock_code is not null
), phrases as materialized (select distinct descr from rules where stock_code is null
), goods as materialized (
  select i.id, coalesce(i.stock_code, pl.stock_code) as code, lower(i.description) as descr from inventory_items i left join po_lines pl on pl.id = i.po_line_id
   where coalesce(i.stock_code, pl.stock_code) in (select stock_code from codes) or exists (select 1 from phrases f where strpos(lower(i.description), f.descr) > 0)
), balance as materialized (
  select m.inventory_item_id, m.warehouse_id, m.location_id, sum(m.qty) as qty from stock_moves m join stock_docs d on d.id = m.doc_id
   where m.inventory_item_id in (select id from goods) and stock_doc_final(d.doc_type, d.status) group by 1, 2, 3 having sum(m.qty) <> 0
), stock as materialized (
  select b.warehouse_id, g.code, g.descr, sum(greatest(b.qty - coalesce(h.held_qty, 0), 0)) as free_qty, sum(least(coalesce(h.held_qty, 0), greatest(b.qty, 0))) as held_qty
    from balance b join goods g on g.id = b.inventory_item_id
    left join v_wh_qc_blocked h on h.inventory_item_id = b.inventory_item_id and h.warehouse_id = b.warehouse_id and h.location_id is not distinct from b.location_id
   group by 1, 2, 3
), bought as materialized (
  select pl.id, o.project_id, o.status, pl.stock_code as code, lower(pl.description) as descr, pl.qty from po_lines pl join po o on o.id = pl.po_id
   where not pl.deleted and o.status in ('approved', 'draft', 'waiting')
     and (pl.stock_code in (select stock_code from codes) or exists (select 1 from phrases f where strpos(lower(pl.description), f.descr) > 0))
), received as materialized (
  select i.po_line_id, sum(case d.doc_type when 'vendor_return' then m.qty when 'receipt' then m.qty when 'project_in' then m.qty else 0 end) as qty
    from inventory_items i join stock_moves m on m.inventory_item_id = i.id join stock_docs d on d.id = m.doc_id
   where i.po_line_id in (select id from bought) and stock_doc_final(d.doc_type, d.status) group by 1
), asked as materialized (
  select ml.id, m.project_id, ml.stock_code as code, lower(ml.description) as descr, ml.qty from mr_lines ml join mr m on m.id = ml.mr_id
   where not ml.deleted and m.status in ('draft', 'waiting', 'approved')
     and (ml.stock_code in (select stock_code from codes) or exists (select 1 from phrases f where strpos(lower(ml.description), f.descr) > 0))
), ordered as materialized (
  select x.mr_line_id, sum(x.qty) as qty from po_lines x where x.mr_line_id in (select id from asked) and not x.deleted group by 1
), pipeline as materialized (
  select b.project_id, b.code, b.descr, sum(greatest(b.qty - coalesce(r.qty, 0), 0)) filter (where b.status = 'approved') as on_order, sum(b.qty) filter (where b.status in ('draft', 'waiting')) as open_req
    from bought b left join received r on r.po_line_id = b.id group by 1, 2, 3
  union all
  select a.project_id, a.code, a.descr, null::numeric, sum(greatest(a.qty - coalesce(d.qty, 0), 0)) from asked a left join ordered d on d.mr_line_id = a.id group by 1, 2, 3
), in_stock as (
  select x.id, sum(x.free_qty) as free_qty, sum(x.held_qty) as held_qty from (
    select r.id, s.free_qty, s.held_qty from rules r join stock s on s.warehouse_id = r.warehouse_id and s.code = r.stock_code
    union all select r.id, s.free_qty, s.held_qty from rules r join stock s on s.warehouse_id = r.warehouse_id and strpos(s.descr, r.descr) > 0 where r.stock_code is null) x group by x.id
), coming as (
  select x.id, sum(x.on_order) as on_order, sum(x.open_req) as open_req from (
    select r.id, n.on_order, n.open_req from rules r join pipeline n on n.code = r.stock_code and (r.project_id is null or n.project_id = r.project_id)
    union all select r.id, n.on_order, n.open_req from rules r join pipeline n on strpos(n.descr, r.descr) > 0 and (r.project_id is null or n.project_id = r.project_id) where r.stock_code is null) x group by x.id
)
select r.id, r.warehouse_id, coalesce(s.free_qty, 0::numeric) as on_hand, coalesce(n.on_order, 0::numeric) as on_order, coalesce(n.open_req, 0::numeric) as open_req, coalesce(s.held_qty, 0::numeric) as held_qty
  from rules r left join in_stock s on s.id = r.id left join coming n on n.id = r.id;

insert into ops.schema_versions(version) values ('0185_min_stock_quick') on conflict do nothing;
