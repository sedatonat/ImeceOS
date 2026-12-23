-- WMS pages (warehouse plan, stock health, count programme, in and out pulse, search and find).
-- Two read-only functions that gather, in one request, what those pages show. Both run with the caller's own rights:
-- row security, the organisation wall and the price permission apply as on every other screen (no price right → amounts are null).

-- Every material in stock: per warehouse the quantity, what quality control holds, value, use, last count and shelves.
create or replace function public.wms_stock() returns jsonb
language sql stable security invoker set search_path = public as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= current_date order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), il as materialized (
    select l.id, l.item_key, l.description, l.unit, l.unit_price * r.usd as usd, i.created_at
      from v_wh_item_lines l join inventory_items i on i.id = l.id left join rate r on r.currency = coalesce(i.currency, 'USD')
  ), shelf as materialized (
    select b.warehouse_id, il.item_key, lo.code, sum(b.qty) as qty, sum(b.qty * il.usd) as usd
      from stock_balance b join il on il.id = b.inventory_item_id left join locations lo on lo.id = b.location_id group by 1, 2, 3
  ), use as materialized (
    select warehouse_id, item_key, to_char(doc_date, 'YYYY-MM') as month, sum(qty) as qty, sum(qty) filter (where doc_date > current_date - 90) as q90, max(doc_date) as last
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
      from (select item_key, month, sum(qty) as qty from use where month > to_char(current_date - interval '12 months', 'YYYY-MM') group by 1, 2) x group by 1
  ), price as (
    select distinct on (item_key) item_key, usd from il where usd is not null order by item_key, created_at desc
  ), item as (
    select item_key, min(description) as description, min(unit) as unit from il group by 1
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('key', i.item_key, 'description', i.description, 'unit', i.unit, 'abc', coalesce(a.abc_class, 'C'),
        'price', round(p.usd, 2), 'months', coalesce(m.m, '{}')) order by i.description)
      from item i left join v_wh_abc a on a.item_key = i.item_key left join price p on p.item_key = i.item_key left join months m on m.item_key = i.item_key), '[]'),
    'places', coalesce((select jsonb_agg(jsonb_build_object('wh', p.warehouse_id, 'key', p.item_key, 'qty', p.qty, 'held', coalesce(h.qty, 0), 'usd', round(p.usd),
        'q90', coalesce(u.q90, 0), 'issued', u.last, 'counted', c.last, 'lead', r.lead, 'shelves', p.shelves))
      from place p left join held h on h.warehouse_id = p.warehouse_id and h.item_key = p.item_key
      left join used u on u.warehouse_id = p.warehouse_id and u.item_key = p.item_key
      left join counted c on c.warehouse_id = p.warehouse_id and c.item_key = p.item_key
      left join rule r on r.warehouse_id = p.warehouse_id and r.item_key = p.item_key), '[]'))
$$;

-- Warehouse documents of the last days that count towards stock, one row each, with their number of lines and materials.
create or replace function public.wms_moves(p_days int default 44) returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'number', d.number, 'day', d.doc_date, 'type', d.doc_type, 'wh', d.warehouse_id, 'to', d.to_warehouse_id,
      'lines', m.n, 'items', m.items, 'vendor', v.name, 'arrived', d.gate_arrived_at, 'entered', d.gate_entered_at) order by d.doc_date desc, d.number desc), '[]')
    from stock_docs d
    cross join lateral (select count(*) as n, to_jsonb((array_agg(distinct i.description))[1:4]) as items
                          from stock_moves s join inventory_items i on i.id = s.inventory_item_id where s.doc_id = d.id) m
    left join vendors v on v.id = d.vendor_id
   where d.doc_date > current_date - least(greatest(p_days, 1), 366) and d.doc_date <= current_date and m.n > 0 and stock_doc_final(d.doc_type, d.status)
$$;

revoke all on function public.wms_stock(), public.wms_moves(int) from public, anon;
grant execute on function public.wms_stock(), public.wms_moves(int) to authenticated;

insert into ops.schema_versions(version) values ('0118_wms_pages') on conflict do nothing;
