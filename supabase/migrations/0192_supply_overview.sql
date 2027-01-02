-- 0192: Supply Chain screens that answer quickly.
-- The pages fetched every line of the chain (12 MB) to show a few sums; the database now returns the sums and only the lines a page shows.
-- Read-only, with the caller's own rights: row security, the organisation wall and the price permission apply as before.

-- jit = off: compiling the plans took longer than running them.
-- Every unfinished line with its station and the estimate of src/lib/supply-chain.ts (tests/supply-overview.test.mjs compares the two).
create or replace function public.supply_rows(p_stages text[] default null)
returns table (line jsonb, job text, station text, vendor_id uuid, usd numeric, late boolean, risk boolean, slack int, urgency int, avg_lead numeric, avg_to_po numeric)
language sql stable security invoker set search_path = public set enable_nestloop = off set work_mem = '32MB' set jit = off as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= public.core_today() order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), perf as materialized (
    select v.vendor_id, avg(v.lead_days) as lead from v_vendor_perf_lines v where v.delivered and v.lead_days >= 0 and v.last_receipt > public.core_today() - 365 group by v.vendor_id
  ), pace as materialized (
    select (select round(avg(lead), 1) from perf) as lead, (select round(avg(x.d), 1) from (
        select extract(epoch from (min(o.created_at) - m.created_at)) / 86400 as d
          from mr m join mr_lines l on l.mr_id = m.id join po_lines p on p.mr_line_id = l.id and not p.deleted join po o on o.id = p.po_id
         where o.created_at > now() - interval '365 days' group by m.id having min(o.created_at) >= m.created_at) x) as to_po
  ), st as materialized (
    select * from v_mr_line_status s
     where s.stage in ('mr_approval', 'mr_approved', 'rfq', 'awarded', 'po_approval', 'ordered', 'shipped', 'qc_hold', 'received') and (p_stages is null or s.stage = any (p_stages))
  ), a as (
    select st.*, case st.stage when 'awarded' then 'po_approval' else st.stage end as at, o.vendor_id as firm, round(st.qty * l.est_unit_price * rate.usd) as amount, round(perf.lead) as own_lead,
           case when o.id is not null then public.core_today() - o.created_at::date end as age, st.ros_date - public.core_today() as due, pace.lead as p_lead, pace.to_po as p_to_po,
           coalesce(pace.lead, 35) as lead0, coalesce(pace.to_po, 25) as to_po0
      from st join mr_lines_r l on l.id = st.mr_line_id cross join pace
      left join po o on o.id = st.po_id left join perf on perf.vendor_id = o.vendor_id left join rate on rate.currency = coalesce(l.currency, 'USD')
  ), b as (
    select a.*, (case a.at when 'mr_approval' then round(to_po0 + lead0) when 'mr_approved' then round(to_po0 * 0.85 + lead0) when 'rfq' then round(to_po0 * 0.5 + lead0)
        when 'po_approval' then round(3 + coalesce(own_lead, lead0)) when 'ordered' then round(greatest(6, coalesce(own_lead, lead0) - coalesce(age, coalesce(own_lead, lead0) / 2)))
        when 'shipped' then 7 when 'qc_hold' then 4 else 0 end)::int as days_left
      from a
  ), c as (
    select b.*, b.due - b.days_left as spare, b.at <> 'received' and coalesce(b.due < 0, false) as is_late from b
  )
  select jsonb_build_object('id', c.mr_line_id, 'mr_id', c.mr_id, 'mr', c.mr_number, 'job', c.job_no, 'description', c.description, 'stage', c.stage, 'ros', c.ros_date,
           'qty', c.qty, 'unit', c.unit, 'buyer_id', c.buyer, 'buyer', c.buyer_name, 'rfq', c.rfq_number, 'po_id', c.po_id, 'po', c.po_number, 'vendor_id', c.firm,
           'vendor', c.vendor_name, 'shipment', c.shipment_number, 'usd', c.amount, 'lead', c.own_lead, 'po_age', c.age),
         c.job_no, c.at, c.firm, c.amount, c.is_late, c.at <> 'received' and not c.is_late and coalesce(c.spare < 0, false), c.spare,
         case when c.is_late then c.due - 10000 else coalesce(c.spare, 10000) end, c.p_lead, c.p_to_po
    from c
$$;

-- Lines of some stages (all when none is named), of one project or all: the same shape as supply_lines().
create or replace function public.supply_lines_of(p_stages text[] default null, p_job text default null)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('lead', max(r.avg_lead), 'to_po', max(r.avg_to_po),
           'lines', coalesce(jsonb_agg(r.line order by r.urgency, r.line ->> 'mr', r.line ->> 'id') filter (where p_job is null or r.job = p_job), '[]'))
    from supply_rows(p_stages) r
$$;

-- Sums per project and station, open and overdue lines per vendor, the lines that fall shortest, and the p_top most urgent lines of every cell.
create or replace function public.supply_overview(p_top int default 0)
returns jsonb language sql stable security invoker set search_path = public set work_mem = '32MB' set jit = off as $$
  with r as materialized (select * from supply_rows()),
  top as (select r.line, r.urgency, row_number() over (partition by r.job, r.station order by r.urgency, r.line ->> 'id') as n from r where p_top > 0)
  select jsonb_build_object(
    'lead', (select max(avg_lead) from r), 'to_po', (select max(avg_to_po) from r),
    'cells', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
        select job, station, count(*) as n, count(*) filter (where late) as late, count(*) filter (where risk) as risk,
               coalesce(sum(usd), 0) as usd, coalesce(sum(usd) filter (where late), 0) as late_usd, coalesce(sum(usd) filter (where risk), 0) as risk_usd from r group by 1, 2) x),
    'vendors', (select coalesce(jsonb_object_agg(x.vendor_id, jsonb_build_object('n', x.n, 'late', x.late)), '{}') from (
        select vendor_id, count(*) as n, count(*) filter (where late) as late from r where vendor_id is not null and station <> 'received' group by 1) x),
    'worst', (select coalesce(jsonb_agg(x.line order by x.slack), '[]') from (select line, slack from r where risk order by slack, line ->> 'id' limit 8) x),
    'lines', (select coalesce(jsonb_agg(top.line order by top.urgency), '[]') from top where top.n <= p_top))
$$;

-- How far orders have been received: all approved orders, or the named ones in any state.
create or replace function public.po_progress(p_pos uuid[] default null)
returns jsonb language sql stable security invoker set search_path = public set work_mem = '32MB' set jit = off as $$
  with o as materialized (select id from po where case when p_pos is null then status = 'approved' else id = any (p_pos) end),
  l as materialized (select p.id, p.po_id, p.qty, p.ros_date from po_lines_r p join o on o.id = p.po_id where not p.deleted),
  got as materialized (select s.po_line_id, sum(s.received) as qty from inventory_summary s where s.po_line_id is not null group by 1)
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
    select l.po_id, count(*) as lines, count(*) filter (where coalesce(got.qty, 0) < l.qty) as open,
           count(*) filter (where coalesce(got.qty, 0) < l.qty and l.ros_date < public.core_today()) as late, min(l.ros_date) as ros, min(l.ros_date) filter (where coalesce(got.qty, 0) < l.qty) as open_ros,
           coalesce(sum(least(coalesce(got.qty, 0), l.qty)) / nullif(sum(l.qty), 0), 0) as share
      from l left join got on got.po_line_id = l.id group by l.po_id) x
$$;

-- Expediting: approved orders with material still to come, their last contact and the vendor documents that are late.
create or replace function public.expediting_board()
returns jsonb language sql stable security invoker set search_path = public set work_mem = '32MB' set jit = off as $$
  with p as materialized (select * from jsonb_to_recordset(public.po_progress()) as x(po_id uuid, ros date, share numeric)),
  last as materialized (select distinct on (po_id) po_id, created_at, risk, next_action_date, left(body, 300) as body from expediting_log order by po_id, created_at desc),
  docs as materialized (select po_id, count(*) as n, count(*) filter (where submitted_date is null and due_date < public.core_today()) as late from vdr_items group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'title', o.title, 'vendor_name', v.name, 'pct', round(coalesce(p.share, 0), 6), 'ros', p.ros,
           'last', case when last.po_id is not null then jsonb_build_object('created_at', last.created_at, 'risk', last.risk, 'next_action_date', last.next_action_date, 'body', last.body) end,
           'v_total', coalesce(docs.n, 0), 'v_late', coalesce(docs.late, 0)) order by o.number), '[]')
    from po o left join p on p.po_id = o.id left join vendors v on v.id = o.vendor_id left join last on last.po_id = o.id left join docs on docs.po_id = o.id
   where o.status = 'approved' and o.po_type is distinct from 'SC' and coalesce(p.share, 0) < 1
$$;

-- The scorecard in two halves, so that neither comes near the time limit of one call; the classes A, B, C are computed from the sums already read.
create or replace function public.supply_score_buying()
returns jsonb language sql stable security invoker set search_path = public set work_mem = '32MB' set jit = off as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= public.core_today() order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), pl as materialized (
    select v.vendor_id, v.otif, v.lead_days, date_trunc('month', v.last_receipt)::date as month from v_vendor_perf_lines v
     where v.delivered and v.last_receipt > (date_trunc('month', public.core_today()) - interval '12 months')::date - 1
  ), vend as (
    select pl.vendor_id as id, ve.name, count(*) as n, round(100.0 * count(*) filter (where otif) / count(*)) as otif, round(avg(lead_days) filter (where lead_days >= 0)) as lead
      from pl join vendors ve on ve.id = pl.vendor_id and ve.scored group by 1, 2 having count(*) >= 20
  ), sav as (
    select to_char(o.created_at, 'YYYY-MM') as month,
           sum(p.qty * ml.est_unit_price * re.usd) as est, sum(p.qty * p.unit_price * ro.usd) as act
      from po o join po_lines_r p on p.po_id = o.id and not p.deleted join mr_lines_r ml on ml.id = p.mr_line_id
      join rate re on re.currency = coalesce(ml.currency, 'USD') join rate ro on ro.currency = coalesce(o.currency, 'USD')
     where o.status in ('approved', 'closed') and o.created_at > now() - interval '365 days' and ml.est_unit_price > 0 and p.unit_price > 0 group by 1
  ), gate as (
    select d.id, d.number, d.warehouse_id, round(extract(epoch from (d.gate_entered_at - d.gate_arrived_at)) / 60) as wait, coalesce(d.free_minutes, 120) as free
      from stock_docs d where d.gate_arrived_at is not null and d.gate_entered_at is not null and d.doc_date > public.core_today() - 90
  )
  select jsonb_build_object(
    'months', (select coalesce(jsonb_agg(to_jsonb(x) order by x.month), '[]') from (
        select to_char(month, 'YYYY-MM') as month, count(*) as n, round(100.0 * count(*) filter (where otif) / count(*), 1) as otif, round(avg(lead_days) filter (where lead_days >= 0), 1) as lead from pl group by month) x),
    'late_vendors', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select * from vend order by otif, n desc limit 8) x),
    'slow_vendors', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select * from vend where lead is not null order by lead desc limit 8) x),
    'savings', (select coalesce(jsonb_agg(jsonb_build_object('month', month, 'est', round(est), 'act', round(act)) order by month), '[]') from sav),
    'gate', (select jsonb_build_object('n', count(*), 'over', count(*) filter (where wait > free)) from gate),
    'gate_worst', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select id, number, warehouse_id, wait, free from gate where wait > free order by wait - free desc limit 8) x))
$$;

create or replace function public.supply_score_stock()
returns jsonb language sql stable security invoker set search_path = public set work_mem = '32MB' set jit = off as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= public.core_today() order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), cons as materialized (
    select warehouse_id, item_key, sum(qty) filter (where doc_date > public.core_today() - 90) as c90, sum(value) filter (where doc_date > public.core_today() - 365) as year, max(doc_date) as last from v_wh_consumption group by 1, 2
  ), il as materialized (select id, item_key, description, unit_price, abc_override from v_wh_item_lines),
  abc as materialized ( -- the rule of v_wh_abc
    select r.item_key, coalesce(r.own, case when r.total <= 0 or r.value <= 0 then 'C' when r.before < 0.80 * r.total then 'A' when r.before < 0.95 * r.total then 'B' else 'C' end) as abc_class
      from (select k.item_key, k.own, coalesce(y.value, 0) as value, sum(coalesce(y.value, 0)) over (order by coalesce(y.value, 0) desc, k.item_key rows unbounded preceding) - coalesce(y.value, 0) as before, sum(coalesce(y.value, 0)) over () as total
              from (select item_key, max(abc_override) as own from il group by 1) k left join (select item_key, sum(year) as value from cons group by 1) y on y.item_key = k.item_key) r
  ),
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
    select s.*, c.last from stock s left join cons c on c.warehouse_id = s.warehouse_id and c.item_key = s.item_key where c.last is null or c.last < public.core_today() - 91
  ), lastc as (
    select cc.warehouse_id, il.item_key, max(cc.count_date) as last
      from cycle_count_items ci join cycle_counts cc on cc.id = ci.count_id join il on il.id = ci.inventory_item_id
     where cc.status = 'closed' and ci.counted_qty is not null group by 1, 2
  ), cnt as (
    select s.warehouse_id, round(avg(public.core_today() - k.last)) as days, count(*) as n, count(*) filter (where k.last is null) as never
      from stock s join abc on abc.item_key = s.item_key and abc.abc_class = 'A'
      left join lastc k on k.warehouse_id = s.warehouse_id and k.item_key = s.item_key group by 1
  )
  select jsonb_build_object(
    'a_stock', (select jsonb_build_object('n', count(*) filter (where cover is not null), 'short', count(*) filter (where cover < lead)) from mins),
    'a_worst', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select warehouse_id, description, round(cover) as cover, lead from mins where cover < lead order by cover - lead limit 8) x),
    'idle', (select jsonb_build_object('usd', round((select sum(usd) from idle)), 'total', round((select sum(usd) from stock)))),
    'idle_worst', (select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select warehouse_id, description, round(usd) as usd, last from idle where usd is not null order by usd desc limit 8) x),
    'counts', (select coalesce(jsonb_agg(to_jsonb(cnt) order by days desc nulls first), '[]') from cnt))
$$;

do $$
declare f text;
begin
  foreach f in array array['supply_rows(text[])', 'supply_lines_of(text[], text)', 'supply_overview(int)', 'po_progress(uuid[])', 'expediting_board()', 'supply_score_buying()', 'supply_score_stock()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0192_supply_overview') on conflict do nothing;
