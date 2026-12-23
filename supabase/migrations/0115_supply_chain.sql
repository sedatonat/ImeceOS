-- 0115: Supply Chain module (metro line, map, scorecard, scenario desk).
-- Two read-only functions that gather, in one request, what those pages show. Both run with the caller's own rights:
-- row security, the organisation wall and the price permission apply as on every other screen (no price right → amounts are null).

-- The planning views of 0077 read the raw price columns, which signed-in users may not read since the price wall (0049).
-- They therefore failed for everyone: stock health, ABC classes and counts due came back empty. They now read the masked price
-- (null without the price permission), and the ABC override added in 0076 gets the column right it never had.
grant select (abc_override) on public.inventory_items to authenticated;

create or replace view public.v_wh_item_lines with (security_invoker = true) as
select i.id, i.org_id, i.description, i.unit, i.abc_override,
  coalesce(i.stock_code, pl.stock_code) as stock_code,
  public.wh_item_key(coalesce(i.stock_code, pl.stock_code), i.description) as item_key,
  coalesce(ip.unit_price, pl.unit_price) as unit_price,
  (coalesce(pl.material_type, 'permanent') not in ('consumable', 'service') and (i.project_id is not null or pl.mr_line_id is not null)) as reserved
from public.inventory_items i
left join private.inventory_item_price ip on ip.id = i.id
left join public.po_lines_r pl on pl.id = i.po_line_id;

create or replace view public.v_wh_consumption with (security_invoker = true) as
select i.org_id, m.warehouse_id, i.id as inventory_item_id,
  coalesce(i.stock_code, pl.stock_code) as stock_code, i.description,
  public.wh_item_key(coalesce(i.stock_code, pl.stock_code), i.description) as item_key,
  d.doc_date, -m.qty as qty,
  -m.qty * coalesce(ip.unit_price, pl.unit_price, 0) as value
from public.stock_moves m
join public.stock_docs d on d.id = m.doc_id
join public.inventory_items i on i.id = m.inventory_item_id
left join private.inventory_item_price ip on ip.id = i.id
left join public.po_lines_r pl on pl.id = i.po_line_id
where d.doc_type = 'withdrawal' and public.stock_doc_final(d.doc_type, d.status) and m.qty < 0;

do $$
declare d text; n text;
begin
  d := pg_get_viewdef('public.v_min_stock_usage'::regclass);
  n := regexp_replace(regexp_replace(d, '\minventory_items i\M', 'inventory_items_r i', 'g'), '\mpo_lines pl\M', 'po_lines_r pl', 'g');
  if n = d then raise exception 'view % could not be changed', 'v_min_stock_usage'; end if;
  execute 'create or replace view public.v_min_stock_usage with (security_invoker = true) as ' || n;
end $$;

-- Unfinished requisition lines with their stage, plus the averages used to estimate arrival at site.
create or replace function public.supply_lines() returns jsonb
language sql stable security invoker set search_path = public as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= current_date order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), perf as materialized (
    select vendor_id, avg(lead_days) as lead from v_vendor_perf_lines where delivered and lead_days >= 0 and last_receipt > current_date - 365 group by vendor_id
  ), st as materialized (
    select * from v_mr_line_status
     where stage in ('mr_approval', 'mr_approved', 'rfq', 'awarded', 'po_approval', 'ordered', 'shipped', 'qc_hold', 'received')
  )
  select jsonb_build_object(
    'lead', (select round(avg(lead), 1) from perf),
    'to_po', (select round(avg(x.d), 1) from (
        select extract(epoch from (min(o.created_at) - m.created_at)) / 86400 as d
          from mr m join mr_lines l on l.mr_id = m.id join po_lines p on p.mr_line_id = l.id and not p.deleted join po o on o.id = p.po_id
         where o.created_at > now() - interval '365 days' group by m.id having min(o.created_at) >= m.created_at) x),
    'lines', coalesce((select jsonb_agg(jsonb_build_object(
        'id', st.mr_line_id, 'mr_id', st.mr_id, 'mr', st.mr_number, 'job', st.job_no, 'description', st.description, 'stage', st.stage, 'ros', st.ros_date,
        'qty', st.qty, 'unit', st.unit, 'buyer', st.buyer_name, 'rfq', st.rfq_number, 'po_id', st.po_id, 'po', st.po_number, 'vendor_id', o.vendor_id,
        'vendor', st.vendor_name, 'shipment', st.shipment_number, 'usd', round(st.qty * l.est_unit_price * rate.usd), 'lead', round(perf.lead),
        'po_age', case when o.id is not null then current_date - o.created_at::date end) order by st.ros_date nulls last, st.mr_number, st.item_no)
      from st
      join mr_lines_r l on l.id = st.mr_line_id
      left join po o on o.id = st.po_id
      left join perf on perf.vendor_id = o.vendor_id
      left join rate on rate.currency = coalesce(l.currency, 'USD')), '[]'))
$$;

-- Figures of the scorecard that come from deliveries, gate and stock. Lists hold the worst eight of each.
create or replace function public.supply_scorecard() returns jsonb
language sql stable security invoker set search_path = public as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= current_date order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), pl as materialized (
    select v.*, date_trunc('month', v.last_receipt)::date as month from v_vendor_perf_lines v
     where v.delivered and v.last_receipt > (date_trunc('month', current_date) - interval '12 months')::date - 1
  ), vend as (
    select pl.vendor_id as id, ve.name, count(*) as n, round(100.0 * count(*) filter (where otif) / count(*)) as otif, round(avg(lead_days) filter (where lead_days >= 0)) as lead
      from pl join vendors ve on ve.id = pl.vendor_id group by 1, 2 having count(*) >= 20
  ), sav as (
    select to_char(o.created_at, 'YYYY-MM') as month,
           sum(p.qty * ml.est_unit_price * re.usd) as est, sum(p.qty * p.unit_price * ro.usd) as act
      from po o join po_lines_r p on p.po_id = o.id and not p.deleted join mr_lines_r ml on ml.id = p.mr_line_id
      join rate re on re.currency = coalesce(ml.currency, 'USD') join rate ro on ro.currency = coalesce(o.currency, 'USD')
     where o.status in ('approved', 'closed') and o.created_at > now() - interval '365 days' and ml.est_unit_price > 0 and p.unit_price > 0 group by 1
  ), gate as (
    select d.id, d.number, d.warehouse_id, round(extract(epoch from (d.gate_entered_at - d.gate_arrived_at)) / 60) as wait, coalesce(d.free_minutes, 120) as free
      from stock_docs d where d.gate_arrived_at is not null and d.gate_entered_at is not null and d.doc_date > current_date - 90
  ), cons as materialized (
    select warehouse_id, item_key, sum(qty) filter (where doc_date > current_date - 90) as c90, max(doc_date) as last from v_wh_consumption group by 1, 2
  ), abc as materialized (select item_key, abc_class from v_wh_abc),
  il as materialized (select id, item_key, description, unit_price from v_wh_item_lines),
  mins as (
    select m.warehouse_id, m.description, m.unit, v.on_hand, coalesce(nullif(m.lead_days, 0), 21) as lead, v.on_hand / nullif(c.c90 / 90.0, 0) as cover
      from min_stock m join v_min_stock v on v.id = m.id
      join abc on abc.item_key = wh_item_key(m.stock_code, m.description) and abc.abc_class = 'A'
      left join cons c on c.warehouse_id = m.warehouse_id and c.item_key = abc.item_key
  ), stock as materialized (
    select b.warehouse_id, l.item_key, min(l.description) as description, sum(b.qty * l.unit_price * r.usd) as usd
      from stock_balance b join il l on l.id = b.inventory_item_id join inventory_items i on i.id = b.inventory_item_id
      left join rate r on r.currency = coalesce(i.currency, 'USD') where b.qty > 0 group by 1, 2
  ), idle as (
    select s.*, c.last from stock s left join cons c on c.warehouse_id = s.warehouse_id and c.item_key = s.item_key where c.last is null or c.last < current_date - 91
  ), lastc as (
    select cc.warehouse_id, il.item_key, max(cc.count_date) as last
      from cycle_count_items ci join cycle_counts cc on cc.id = ci.count_id join il on il.id = ci.inventory_item_id
     where cc.status = 'closed' and ci.counted_qty is not null group by 1, 2
  ), cnt as (
    select s.warehouse_id, round(avg(current_date - k.last)) as days, count(*) as n, count(*) filter (where k.last is null) as never
      from stock s join abc on abc.item_key = s.item_key and abc.abc_class = 'A'
      left join lastc k on k.warehouse_id = s.warehouse_id and k.item_key = s.item_key group by 1
  )
  select jsonb_build_object(
    'months', (select coalesce(jsonb_agg(to_jsonb(x) order by x.month), '[]') from (
        select to_char(month, 'YYYY-MM') as month, count(*) as n, round(100.0 * count(*) filter (where otif) / count(*), 1) as otif, round(avg(lead_days) filter (where lead_days >= 0), 1) as lead from pl group by month) x),
    'late_vendors', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select * from vend order by otif, n desc limit 8) x),
    'slow_vendors', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select * from vend where lead is not null order by lead desc limit 8) x),
    'savings', (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'est', round(est), 'act', round(act)) order by month), '[]') from sav),
    'gate', (select jsonb_build_object('n', count(*), 'over', count(*) filter (where wait > free)) from gate),
    'gate_worst', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select id, number, warehouse_id, wait, free from gate where wait > free order by wait - free desc limit 8) x),
    'a_stock', (select jsonb_build_object('n', count(*) filter (where cover is not null), 'short', count(*) filter (where cover < lead)) from mins),
    'a_worst', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select warehouse_id, description, round(cover) as cover, lead from mins where cover < lead order by cover - lead limit 8) x),
    'idle', (select jsonb_build_object('usd', round((select sum(usd) from idle)), 'total', round((select sum(usd) from stock)))),
    'idle_worst', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select warehouse_id, description, round(usd) as usd, last from idle where usd is not null order by usd desc limit 8) x),
    'counts', (select coalesce(jsonb_agg(to_jsonb(cnt) order by days desc nulls first), '[]') from cnt))
$$;

revoke all on function public.supply_lines(), public.supply_scorecard() from public, anon;
grant execute on function public.supply_lines(), public.supply_scorecard() to authenticated;

insert into ops.schema_versions(version) values ('0115_supply_chain') on conflict do nothing;
