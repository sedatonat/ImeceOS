-- 0186: what another site has of a needed material. For every open requisition line the whole list of matches was looked through again; with some thousands of
-- open lines this passed the eight seconds a call may take and the page showed an error. Now the lists are joined once. The answer is the same.
create or replace function public.wh_elsewhere(p_mr uuid default null) returns jsonb language sql stable security definer set search_path = public set enable_nestloop = off set work_mem = '32MB' as $$
  with o as materialized (select current_org() as org, (now() at time zone 'Europe/Istanbul')::date as today, can_see_price() as price where is_active() and not core_is_external()),
  b as materialized (
    select w.project_id, m.warehouse_id, i.id as item, nullif(btrim(coalesce(i.stock_code, l.stock_code)), '') as code, lower(btrim(i.description)) as name, coalesce(i.unit, '') as unit, i.unit_price, i.currency, sum(m.qty) as qty, max(d.doc_date) as moved_on, coalesce(-sum(m.qty) filter (where d.doc_type = 'withdrawal' and d.doc_date > o.today - 90), 0) as used
      from o join stock_moves m on m.org_id = o.org join stock_docs d on d.id = m.doc_id and stock_doc_final(d.doc_type, d.status) join inventory_items i on i.id = m.inventory_item_id join warehouses w on w.id = m.warehouse_id and w.project_id is not null and coalesce(w.include_in_stock_totals, true) left join po_lines l on l.id = i.po_line_id group by 1, 2, 3, 4, 5, 6),
  q as (select inventory_item_id as item, warehouse_id, sum(held_qty) as held from o join v_wh_qc_blocked z on z.org_id = o.org group by 1, 2),
  st as materialized (
    select b.project_id, b.name, b.unit, max(b.code) as code, sum(b.qty) - coalesce(sum(q.held), 0) as here, sum(b.used) as used, max(b.moved_on) as moved_on, (array_agg(b.warehouse_id order by b.qty desc))[1] as warehouse_id, (array_agg(b.unit_price order by b.qty desc))[1] as price, (array_agg(b.currency order by b.qty desc))[1] as cur
      from b left join q on q.item = b.item and q.warehouse_id = b.warehouse_id group by 1, 2, 3 having sum(b.qty) > 0),
  need as materialized (
    select l.id, l.mr_id, m.number, l.item_no, m.project_id, l.description, lower(btrim(l.description)) as name, coalesce(l.unit, '') as unit, nullif(btrim(l.stock_code), '') as code, coalesce(l.ros_date, m.ros_date) as need_on, m.status, m.originator, l.est_unit_price, l.currency,
           l.qty - coalesce((select sum(y.qty) from po_lines y join po z on z.id = y.po_id where y.mr_line_id = l.id and not y.deleted and z.status not in ('cancelled', 'declined')), 0) - coalesce((select sum(coalesce(k.given_qty, k.qty)) from wh_asks k where k.mr_line_id = l.id and k.status in ('asked', 'agreed', 'sent', 'received')), 0) as qty, l.qty as whole
      from o join mr m on m.org_id = o.org and (m.status in ('waiting', 'approved') or m.id = p_mr and m.status = 'draft') join mr_lines l on l.mr_id = m.id and not l.deleted
       and not exists (select 1 from po_lines y join po z on z.id = y.po_id where y.mr_line_id = l.id and not y.deleted and z.status not in ('cancelled', 'declined'))),
  own as (select project_id, name, unit, sum(greatest(qty, 0)) as qty from need group by 1, 2, 3),
  given as (select from_project_id as project_id, lower(btrim(description)) as name, unit, sum(coalesce(given_qty, qty)) as qty from o join wh_asks k on k.org_id = o.org and k.status in ('asked', 'agreed') group by 1, 2, 3),
  spare as materialized (select st.*, st.here - st.used - coalesce(own.qty, 0) - coalesce(given.qty, 0) as qty from st left join own on own.project_id = st.project_id and own.name = st.name and own.unit = st.unit left join given on given.project_id = st.project_id and given.name = st.name and given.unit = st.unit),
  hit as (
    select need.id, spare.project_id, spare.name from need join spare on spare.name = need.name and spare.unit = need.unit and spare.project_id <> need.project_id and spare.qty > 0 where need.qty > 0 and (p_mr is null or need.mr_id = p_mr)
    union select need.id, spare.project_id, spare.name from need join spare on spare.code = need.code and spare.unit = need.unit and spare.project_id <> need.project_id and spare.qty > 0 where need.qty > 0 and (p_mr is null or need.mr_id = p_mr)),
  x as (
    select h.id, jsonb_agg(jsonb_build_object('project_id', s.project_id, 'warehouse_id', s.warehouse_id, 'here', s.here, 'spare', round(s.qty, 3), 'moved_on', s.moved_on, 'price', case when (select price from o) then s.price end, 'cur', s.cur)
        order by a.country is distinct from c.country, least(s.qty, n.qty) desc, s.qty desc) as at
      from hit h join need n on n.id = h.id join spare s on s.project_id = h.project_id and s.name = h.name and s.unit = n.unit left join projects a on a.id = s.project_id left join projects c on c.id = n.project_id group by h.id)
  select coalesce(jsonb_agg(jsonb_build_object('id', need.id, 'mr_id', need.mr_id, 'mr', need.number, 'item', need.item_no, 'project_id', need.project_id, 'name', need.description, 'unit', need.unit, 'code', need.code, 'qty', need.qty, 'whole', need.whole, 'need_on', need.need_on, 'status', need.status, 'who', need.originator,
      'price', case when o.price then need.est_unit_price end, 'cur', need.currency, 'at', x.at) order by need.need_on nulls last, need.number, need.item_no), '[]')
    from o cross join need join x on x.id = need.id
$$;

insert into ops.schema_versions(version) values ('0186_elsewhere_quick') on conflict do nothing;
