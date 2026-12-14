-- 0077 · Inventory planning views (all security_invoker: the organisation wall and RLS of the base tables apply).
--   v_wh_consumption   true consumption only: approved/final issues to site / work order (doc_type 'withdrawal').
--                      Excluded: transfers, returns, vendor returns, custody/tool issues ('debit'), count adjustments, receipts.
--   v_wh_abc           ABC by annual (365-day) consumption value, 80/15/5, with manual override.
--   v_min_stock_usage  per minimum-stock rule: 90-day daily usage d and σd (13 weekly buckets), lead time L and σL
--                      (receipt date − PO date), latest unit cost, ABC class and effective planning settings.
--   v_wh_stock_health  per material: free on-hand (project / MR reserved lines excluded), 90/365-day consumption, last issue.
--   v_wh_count_due     per warehouse and material in stock: ABC class and the last closed count date.

create or replace view public.v_wh_consumption with (security_invoker = true) as
select i.org_id, m.warehouse_id, i.id as inventory_item_id,
  coalesce(i.stock_code, pl.stock_code) as stock_code, i.description,
  public.wh_item_key(coalesce(i.stock_code, pl.stock_code), i.description) as item_key,
  d.doc_date, -m.qty as qty,
  -m.qty * coalesce(i.unit_price, pl.unit_price, 0) as value
from public.stock_moves m
join public.stock_docs d on d.id = m.doc_id
join public.inventory_items i on i.id = m.inventory_item_id
left join public.po_lines pl on pl.id = i.po_line_id
where d.doc_type = 'withdrawal' and public.stock_doc_final(d.doc_type, d.status) and m.qty < 0;
grant select on public.v_wh_consumption to authenticated, service_role;

-- A line is reserved for a project when it is permanent (non-consumable) material bought for a project or an MR.
create or replace view public.v_wh_item_lines with (security_invoker = true) as
select i.id, i.org_id, i.description, i.unit, i.abc_override,
  coalesce(i.stock_code, pl.stock_code) as stock_code,
  public.wh_item_key(coalesce(i.stock_code, pl.stock_code), i.description) as item_key,
  coalesce(i.unit_price, pl.unit_price) as unit_price,
  (coalesce(pl.material_type, 'permanent') not in ('consumable', 'service') and (i.project_id is not null or pl.mr_line_id is not null)) as reserved
from public.inventory_items i left join public.po_lines pl on pl.id = i.po_line_id;
grant select on public.v_wh_item_lines to authenticated, service_role;

create or replace view public.v_wh_abc with (security_invoker = true) as
with k as (
  select org_id, item_key, min(description) as description, min(unit) as unit, max(abc_override) as item_override
  from public.v_wh_item_lines group by 1, 2
), v as (
  select org_id, item_key, sum(qty) as qty, sum(value) as value from public.v_wh_consumption
  where doc_date > current_date - 365 group by 1, 2
), r as (
  select k.*, coalesce(v.qty, 0) as annual_qty, coalesce(v.value, 0) as annual_value,
    sum(coalesce(v.value, 0)) over (partition by k.org_id order by coalesce(v.value, 0) desc, k.item_key rows unbounded preceding) - coalesce(v.value, 0) as cum_before,
    sum(coalesce(v.value, 0)) over (partition by k.org_id) as total
  from k left join v on v.org_id is not distinct from k.org_id and v.item_key = k.item_key
)
select org_id, item_key, description, unit, annual_qty, annual_value,
  case when total > 0 then annual_value / total end as share,
  case when total <= 0 or annual_value <= 0 then 'C' when cum_before < 0.80 * total then 'A' when cum_before < 0.95 * total then 'B' else 'C' end as abc_computed,
  item_override,
  coalesce(item_override, case when total <= 0 or annual_value <= 0 then 'C' when cum_before < 0.80 * total then 'A' when cum_before < 0.95 * total then 'B' else 'C' end) as abc_class
from r;
grant select on public.v_wh_abc to authenticated, service_role;

create or replace view public.v_min_stock_usage with (security_invoker = true) as
select r.id, r.org_id,
  u.d90 / 91.0 as d_avg,
  w.sd_week / sqrt(7.0) as d_sd,
  lt.lt_avg, lt.lt_sd, coalesce(lt.lt_n, 0) as lt_n,
  coalesce(rc.price, po.price) as unit_cost,
  coalesce(r.abc_override, a.abc_class, 'C') as abc_class,
  coalesce(r.ordering_cost, s.ordering_cost) as ordering_cost,
  coalesce(r.holding_pct, s.holding_pct) as holding_pct,
  coalesce(s.service_a, 98) as service_a, coalesce(s.service_b, 95) as service_b, coalesce(s.service_c, 90) as service_c
from public.min_stock r
left join public.wh_stock_settings s on s.org_id = r.org_id
left join public.v_wh_abc a on a.org_id is not distinct from r.org_id and a.item_key = public.wh_item_key(r.stock_code, r.description)
left join lateral (
  select coalesce(sum(c.qty), 0) as d90 from public.v_wh_consumption c
  where c.warehouse_id = r.warehouse_id and c.doc_date > current_date - 91
    and case when r.stock_code is not null then c.stock_code = r.stock_code else strpos(lower(c.description), lower(r.description)) > 0 end
) u on true
left join lateral (
  select stddev_samp(coalesce(b.q, 0)) as sd_week from generate_series(0, 12) g
  left join lateral (
    select sum(c.qty) as q from public.v_wh_consumption c
    where c.warehouse_id = r.warehouse_id and c.doc_date > current_date - 7 * (g + 1) and c.doc_date <= current_date - 7 * g
      and case when r.stock_code is not null then c.stock_code = r.stock_code else strpos(lower(c.description), lower(r.description)) > 0 end
  ) b on true
) w on true
left join lateral (
  select avg(x.days)::numeric as lt_avg, stddev_samp(x.days)::numeric as lt_sd, count(*) as lt_n from (
    select distinct d.id, greatest(d.doc_date - o.created_at::date, 0) as days
    from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
    join public.inventory_items i on i.id = m.inventory_item_id join public.po o on o.id = i.po_id
    left join public.po_lines pl on pl.id = i.po_line_id
    where d.doc_type = 'receipt' and public.stock_doc_final(d.doc_type, d.status) and d.doc_date > current_date - 730
      and case when r.stock_code is not null then coalesce(i.stock_code, pl.stock_code) = r.stock_code else strpos(lower(i.description), lower(r.description)) > 0 end
  ) x
) lt on true
left join lateral (
  select coalesce(i.unit_price, pl.unit_price) as price
  from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
  join public.inventory_items i on i.id = m.inventory_item_id left join public.po_lines pl on pl.id = i.po_line_id
  where d.doc_type = 'receipt' and public.stock_doc_final(d.doc_type, d.status) and coalesce(i.unit_price, pl.unit_price) > 0
    and case when r.stock_code is not null then coalesce(i.stock_code, pl.stock_code) = r.stock_code else strpos(lower(i.description), lower(r.description)) > 0 end
  order by d.doc_date desc, d.created_at desc limit 1
) rc on true
left join lateral (
  select pl.unit_price as price from public.po_lines pl join public.po o on o.id = pl.po_id
  where not pl.deleted and pl.unit_price > 0 and o.status in ('approved', 'closed')
    and case when r.stock_code is not null then pl.stock_code = r.stock_code else strpos(lower(pl.description), lower(r.description)) > 0 end
  order by o.created_at desc limit 1
) po on true;
grant select on public.v_min_stock_usage to authenticated, service_role;

create or replace view public.v_wh_stock_health with (security_invoker = true) as
with bal as (
  select l.org_id, l.item_key, sum(b.qty) filter (where not l.reserved) as free_qty, sum(b.qty) filter (where l.reserved) as reserved_qty,
    sum(b.qty * coalesce(l.unit_price, 0)) filter (where not l.reserved) as free_value
  from public.stock_balance b join public.v_wh_item_lines l on l.id = b.inventory_item_id group by 1, 2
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
  current_date - c.last_issue as days_since_issue, current_date - rc.last_receipt as days_since_receipt
from bal
left join public.v_wh_abc a on a.org_id is not distinct from bal.org_id and a.item_key = bal.item_key
left join c on c.org_id is not distinct from bal.org_id and c.item_key = bal.item_key
left join rc on rc.org_id is not distinct from bal.org_id and rc.item_key = bal.item_key
where coalesce(bal.free_qty, 0) > 0;
grant select on public.v_wh_stock_health to authenticated, service_role;

create or replace view public.v_wh_count_due with (security_invoker = true) as
with st as (
  select l.org_id, b.warehouse_id, l.item_key, sum(b.qty) as qty, min(l.description) as description, min(l.unit) as unit
  from public.stock_balance b join public.v_wh_item_lines l on l.id = b.inventory_item_id group by 1, 2, 3 having sum(b.qty) > 0
), cnt as (
  select cc.warehouse_id, l.item_key, max(cc.count_date) as last_count
  from public.cycle_count_items ci join public.cycle_counts cc on cc.id = ci.count_id join public.v_wh_item_lines l on l.id = ci.inventory_item_id
  where cc.status = 'closed' and ci.counted_qty is not null group by 1, 2
)
select st.org_id, st.warehouse_id, st.item_key, st.description, st.unit, st.qty, coalesce(a.abc_class, 'C') as abc_class,
  cnt.last_count, current_date - cnt.last_count as days_since_count
from st
left join public.v_wh_abc a on a.org_id is not distinct from st.org_id and a.item_key = st.item_key
left join cnt on cnt.warehouse_id = st.warehouse_id and cnt.item_key = st.item_key;
grant select on public.v_wh_count_due to authenticated, service_role;

insert into ops.schema_versions(version) values ('0077_inventory_planning_views') on conflict do nothing;
