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

-- Stock of all places for the WMS pages: item lines and issues were each read twice, once more for the A, B, C classes, and line by line. It passed the
-- eight seconds the interface allows a call, and the pages showed an error. Now each is read once. The numbers are the same for a company of its own.
create or replace function public.wms_stock() returns jsonb
language sql stable security invoker set search_path = public set enable_nestloop = off set work_mem = '32MB' as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= (select public.core_today()) order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), il as materialized (
    select l.id, l.abc_override, l.item_key, l.description, l.unit, l.unit_price * r.usd as usd, i.created_at
      from v_wh_item_lines l join inventory_items i on i.id = l.id left join rate r on r.currency = coalesce(i.currency, 'USD')
  ), shelf as materialized (
    select b.warehouse_id, il.item_key, lo.code, sum(b.qty) as qty, sum(b.qty * il.usd) as usd
      from stock_balance b join il on il.id = b.inventory_item_id left join locations lo on lo.id = b.location_id group by 1, 2, 3
  ), use as materialized (
    select warehouse_id, item_key, to_char(doc_date, 'YYYY-MM') as month, sum(qty) as qty, sum(qty) filter (where doc_date > (select public.core_today()) - 90) as q90, max(doc_date) as last,
           sum(value) filter (where doc_date > (select public.core_today()) - 365) as value
      from v_wh_consumption group by 1, 2, 3
  ), used as (
    select warehouse_id, item_key, coalesce(sum(q90), 0) as q90, max(last) as last from use group by 1, 2
  ), held as (
    select q.warehouse_id, il.item_key, sum(q.held_qty) as qty from v_wh_qc_blocked q join il on il.id = q.inventory_item_id group by 1, 2
  ), counted as (
    select cc.warehouse_id, il.item_key, max(cc.count_date) as last
      from cycle_count_items ci join cycle_counts cc on cc.id = ci.count_id join il on il.id = ci.inventory_item_id
     where cc.status = 'closed' and ci.counted_qty is not null group by 1, 2
  ), rule as (
    select warehouse_id, wh_item_key(stock_code, description) as item_key, max(nullif(lead_days, 0)) as lead from min_stock group by 1, 2
  ), place as (
    select s.warehouse_id, s.item_key, sum(s.qty) as qty, sum(s.usd) as usd,
           jsonb_agg(jsonb_build_array(s.code, s.qty) order by s.code nulls last) filter (where s.qty > 0) as shelves
      from shelf s group by 1, 2 having sum(s.qty) > 0
  ), months as (
    select item_key, jsonb_object_agg(month, qty) as m
      from (select item_key, month, sum(qty) as qty from use where month > to_char((select public.core_today()) - interval '12 months', 'YYYY-MM') group by 1, 2) x group by 1
  ), price as (
    select distinct on (item_key) item_key, usd from il where usd is not null order by item_key, created_at desc
  ), item as (
    select item_key, min(description) as description, min(unit) as unit from il group by 1
  )
  -- class A, B or C by the value issued in 365 days, as in v_wh_abc, from the two lists already read
  , worth as (
    select k.item_key, k.override, coalesce(v.value, 0) as value,
           sum(coalesce(v.value, 0)) over (order by coalesce(v.value, 0) desc, k.item_key rows unbounded preceding) - coalesce(v.value, 0) as before, sum(coalesce(v.value, 0)) over () as total
      from (select item_key, max(abc_override) as override from il group by 1) k left join (select item_key, sum(value) as value from use group by 1) v on v.item_key = k.item_key
  ), abc as (
    select item_key, coalesce(override, case when total <= 0 or value <= 0 then 'C' when before < 0.80 * total then 'A' when before < 0.95 * total then 'B' else 'C' end) as abc_class from worth
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('key', i.item_key, 'description', i.description, 'unit', i.unit, 'abc', coalesce(a.abc_class, 'C'),
        'price', round(p.usd, 2), 'months', coalesce(m.m, '{}')) order by i.description)
      from item i left join abc a on a.item_key = i.item_key left join price p on p.item_key = i.item_key left join months m on m.item_key = i.item_key), '[]'),
    'places', coalesce((select jsonb_agg(jsonb_build_object('wh', p.warehouse_id, 'key', p.item_key, 'qty', p.qty, 'held', coalesce(h.qty, 0), 'usd', round(p.usd),
        'q90', coalesce(u.q90, 0), 'issued', u.last, 'counted', c.last, 'lead', r.lead, 'shelves', p.shelves))
      from place p left join held h on h.warehouse_id = p.warehouse_id and h.item_key = p.item_key
      left join used u on u.warehouse_id = p.warehouse_id and u.item_key = p.item_key
      left join counted c on c.warehouse_id = p.warehouse_id and c.item_key = p.item_key
      left join rule r on r.warehouse_id = p.warehouse_id and r.item_key = p.item_key), '[]'))
$$;
alter function public.supply_lines() set enable_nestloop = off;
alter function public.supply_lines() set work_mem = '32MB';

insert into ops.schema_versions(version) values ('0185_min_stock_quick') on conflict do nothing;
