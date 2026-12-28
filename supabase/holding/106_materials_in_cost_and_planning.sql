-- 106: the new materials in cost, planning and minimum stock. Run after the play has bought them (105, then demo_feed.back_start).
-- Every statement can run again: ids come from the content, and money moves from a budget line only once.

-- The orders of the past were opened on the day of the play, not on the day they were typed in.
update public.po o set opening_date = g.run_day from demo_feed.log g where g.table_name = 'po' and g.row_id = o.id and o.opening_date is distinct from g.run_day;

-- What each site asked for since the materials came: one row per kind of material ("Dikişsiz çelik boru") under its budget code.
create temp table _kind on commit drop as
select l.org_id, m.project_id, l.wps_code, left(split_part(l.description, ',', 1), 90) as kind, min(l.unit) as unit, sum(l.qty) as qty, count(distinct l.stock_code) as codes,
       sum(l.qty * l.est_unit_price * case l.currency when 'USD' then 40 when 'EUR' then 45 else 1 end) as worth
  from public.mr_lines l join public.mr m on m.id = l.mr_id join demo_feed.mat t on t.code = l.stock_code
 group by 1, 2, 3, 4;

-- Cost: a material budget line is split into the twelve largest kinds. The total of the budget stays: what the details get leaves the line they come from.
-- A locked budget is left alone.
create temp table _part on commit drop as
select md5('butce:' || b.id || k.kind)::uuid as id, b.id as parent, b.project_id, b.org_id, b.wps_code, b.cost_type, b.currency, b.cost_code, b.budget_item, b.work_code, k.kind, k.unit, k.qty,
       round(b.original_amount * 0.45 * k.worth / sum(k.worth) over (partition by b.id), 2) as amount
  from (select x.*, row_number() over (partition by x.project_id, x.wps_code order by x.worth desc, x.kind) as n from _kind x) k
  join lateral (select y.* from public.budget_lines y where y.project_id = k.project_id and y.wps_code = k.wps_code and y.description not like 'Malzeme: %' order by y.original_amount desc, y.id limit 1) b on true
 where k.n <= 12 and not exists (select 1 from public.fin_settings f where f.project_id = k.project_id and f.budget_locked);
delete from _part p where exists (select 1 from public.budget_lines b where b.project_id = p.project_id and b.wps_code = p.wps_code and b.description like 'Malzeme: %');
insert into public.budget_lines (id, org_id, project_id, wps_code, cost_type, description, original_amount, currency, cost_code, budget_item, work_code, qty, unit, approved_changes)
select id, org_id, project_id, wps_code, cost_type, 'Malzeme: ' || kind, amount, currency, cost_code, budget_item, work_code, qty, unit, 0 from _part;
update public.budget_lines b set original_amount = b.original_amount - x.amount from (select parent, sum(amount) as amount from _part group by 1) x where x.parent = b.id;

-- Planning: the largest orders of each site as packages of the procurement plan, with their eleven stages.
create temp table _pkg on commit drop as
select o.*, md5('paket:' || o.id)::uuid as sid from (
  select p.id, p.org_id, p.project_id, m.id as mr_id, p.title, coalesce(p.opening_date, p.created_at::date) as po_date, p.delivery_date, m.wps_code, m.category_code,
         row_number() over (partition by p.project_id order by v.worth desc, p.id) as n
    from public.po p
    join lateral (select x.mr_id from public.po_lines l join public.mr_lines x on x.id = l.mr_line_id where l.po_id = p.id order by l.item_no, l.id limit 1) f on true join public.mr m on m.id = f.mr_id
    join lateral (select sum(l.qty * l.unit_price) as worth from public.po_lines l where l.po_id = p.id and exists (select 1 from demo_feed.mat t where t.code = l.stock_code)) v on v.worth > 0
   where p.delivery_date > coalesce(p.opening_date, p.created_at::date) and not exists (select 1 from public.proc_schedule s where s.po_id = p.id)) o
 where o.n <= 50;
insert into public.proc_schedule (id, org_id, project_id, package_code, title, wps_code, po_id, mr_id, criticality, supply_risk, profit_impact, lead_weeks, lead_weeks_opt, lead_weeks_pess, approval_weeks, inspection_weeks, ros_date, expected_delivery, category_code)
select k.sid, k.org_id, k.project_id, 'MLZ-' || pr.job_no || '-' || lpad(k.n::text, 3, '0'), k.title, k.wps_code, k.id, k.mr_id, case when k.n <= 8 then 'long_lead' when k.n <= 20 then 'critical' else 'normal' end,
       1 + k.n % 3, 1 + k.n % 3, w.w, greatest(1, w.w - 1), w.w + 3, 2, 1, k.delivery_date + 10, k.delivery_date, k.category_code
  from _pkg k join public.projects pr on pr.id = k.project_id cross join lateral (select greatest(1, (k.delivery_date - k.po_date) / 7) as w) w
on conflict do nothing;
insert into public.proc_schedule_stages (schedule_id, org_id, stage, baseline, forecast, actual, notes)
select k.sid, k.org_id, g, x.d, x.d, case when x.d < public.core_today() then x.d end, 'İş programına göre'
  from _pkg k join public.proc_schedule s on s.id = k.sid cross join generate_series(1, 11) g
  cross join lateral (select case when g <= 7 then k.po_date - 30 + g * 4 else k.po_date + (k.delivery_date - k.po_date) * (g - 7) / 4 end as d) x
on conflict do nothing;

-- Warehouse: a minimum for the materials that came in most often, below what lies there, so that no false warning comes.
insert into public.min_stock (id, org_id, warehouse_id, stock_code, description, unit, min_qty, reorder_qty, notes, lead_days, daily_usage, policy, cover_days, material_group, status, ordering_cost, holding_pct)
select md5('asgari:' || q.warehouse_id || q.stock_code)::uuid, q.org_id, q.warehouse_id, q.stock_code, q.description, q.unit, greatest(1, floor(q.bal * 0.15)), greatest(1, floor(q.bal * 0.3)), 'Son altı ayın kullanımına göre',
       10 + demo_feed.pct(q.stock_code) % 30, round(q.bal / 200.0, 3), 'fixed', 20, g.label, 'approved', 1500, 20
  from (select i.org_id, m.warehouse_id, t.code as stock_code, max(i.description) as description, max(i.unit) as unit, sum(m.qty) as bal,
               row_number() over (partition by m.warehouse_id order by count(*) desc, md5(t.code)) as n
          from public.stock_moves m join public.stock_docs d on d.id = m.doc_id and d.status = 'approved' join public.inventory_items i on i.id = m.inventory_item_id
          join public.po_lines l on l.id = i.po_line_id join demo_feed.mat t on t.code = coalesce(i.stock_code, l.stock_code)
         group by 1, 2, 3 having sum(m.qty) >= 10) q
  join demo_feed.mat t on t.code = q.stock_code join demo_feed.mat_group g on g.c = t.c
 where q.n <= 40 and not exists (select 1 from public.min_stock x where x.warehouse_id = q.warehouse_id and x.stock_code = q.stock_code)
on conflict do nothing;
