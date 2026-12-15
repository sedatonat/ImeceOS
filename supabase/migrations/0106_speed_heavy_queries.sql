-- Speed, same rules and same answers.
-- 1) v_min_stock read all stock, orders and requisitions again for every rule (544 rules: always over the 8 second
--    limit, so the screen showed no figures). Now each table is read once and joined to the rules.
create or replace view public.v_min_stock with (security_invoker = true) as
with rules as materialized (
  select r.id, r.warehouse_id, r.stock_code, lower(r.description) as descr, w.project_id
  from public.min_stock r join public.warehouses w on w.id = r.warehouse_id
), stock as materialized (
  select b.warehouse_id, coalesce(i.stock_code, pl.stock_code) as code, lower(i.description) as descr,
    sum(b.free_qty) as free_qty, sum(b.held_qty) as held_qty
  from public.v_stock_free b
  join public.inventory_items i on i.id = b.inventory_item_id
  left join public.po_lines pl on pl.id = i.po_line_id
  group by 1, 2, 3
), received as materialized (
  select s.po_line_id, sum(s.received - s.vendor_returned) as qty
  from public.inventory_summary s where s.po_line_id is not null group by 1
), ordered as materialized (
  select x.mr_line_id, sum(x.qty) as qty from public.po_lines x where x.mr_line_id is not null and not x.deleted group by 1
), pipeline as materialized (
  select o.project_id, pl.stock_code as code, lower(pl.description) as descr,
    sum(greatest(pl.qty - coalesce(r.qty, 0), 0)) filter (where o.status = 'approved') as on_order,
    sum(pl.qty) filter (where o.status in ('draft', 'waiting')) as open_req
  from public.po_lines pl join public.po o on o.id = pl.po_id left join received r on r.po_line_id = pl.id
  where not pl.deleted and o.status in ('approved', 'draft', 'waiting')
  group by 1, 2, 3
  union all
  select m.project_id, ml.stock_code, lower(ml.description), null, sum(greatest(ml.qty - coalesce(d.qty, 0), 0))
  from public.mr_lines ml join public.mr m on m.id = ml.mr_id left join ordered d on d.mr_line_id = ml.id
  where not ml.deleted and m.status in ('draft', 'waiting', 'approved')
  group by 1, 2, 3
), in_stock as ( -- by stock code when the rule has one, otherwise by description
  select x.id, sum(x.free_qty) as free_qty, sum(x.held_qty) as held_qty from (
    select r.id, s.free_qty, s.held_qty from rules r join stock s on s.warehouse_id = r.warehouse_id and s.code = r.stock_code
    union all
    select r.id, s.free_qty, s.held_qty from rules r join stock s on s.warehouse_id = r.warehouse_id and strpos(s.descr, r.descr) > 0
    where r.stock_code is null) x group by x.id
), coming as (
  select x.id, sum(x.on_order) as on_order, sum(x.open_req) as open_req from (
    select r.id, n.on_order, n.open_req from rules r join pipeline n on n.code = r.stock_code and (r.project_id is null or n.project_id = r.project_id)
    union all
    select r.id, n.on_order, n.open_req from rules r join pipeline n on strpos(n.descr, r.descr) > 0 and (r.project_id is null or n.project_id = r.project_id)
    where r.stock_code is null) x group by x.id
)
select r.id, r.warehouse_id, coalesce(s.free_qty, 0) as on_hand, coalesce(n.on_order, 0) as on_order,
  coalesce(n.open_req, 0) as open_req, coalesce(s.held_qty, 0) as held_qty
from rules r left join in_stock s on s.id = r.id left join coming n on n.id = r.id;

-- 2) org_module_counts: one read per table (was 22 reads of 19 tables).
create or replace function public.org_module_counts()
returns table (project_id uuid, module text, pos int, label text, n bigint)
language sql stable security invoker set search_path = public as $$
  select g.project_id, 'wms', v.pos, v.label, v.n
  from (select project_id, count(*) as n0 from public.warehouses where project_id is not null group by project_id) g
  cross join lateral (values (0, 'Depo', g.n0)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'wms', v.pos, v.label, v.n
  from (select project_id, count(*) as n1, count(*) filter (where status = 'draft') as n2 from public.stock_docs where project_id is not null group by project_id) g
  cross join lateral (values (1, 'Ambar belgesi', g.n1), (2, 'Taslak belge', g.n2)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'gorev', v.pos, v.label, v.n
  from (select project_id, count(*) filter (where closed_at is null and status <> 'done') as n3 from public.coord_items where project_id is not null group by project_id) g
  cross join lateral (values (3, 'Açık koordinasyon işi', g.n3)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'gorev', v.pos, v.label, v.n
  from (select project_id, count(*) filter (where status = 'open') as n4 from public.meeting_actions where project_id is not null group by project_id) g
  cross join lateral (values (4, 'Açık aksiyon', g.n4)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'hse', v.pos, v.label, v.n
  from (select project_id, count(*) filter (where status <> 'closed') as n5 from public.hse_events where project_id is not null group by project_id) g
  cross join lateral (values (5, 'Açık İSG olayı', g.n5)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'hse', v.pos, v.label, v.n
  from (select project_id, count(*) filter (where closed_at is null) as n6 from public.work_permits where project_id is not null group by project_id) g
  cross join lateral (values (6, 'Açık iş izni', g.n6)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'hse', v.pos, v.label, v.n
  from (select project_id, count(*) as n7 from public.hse_risk_assessments where project_id is not null group by project_id) g
  cross join lateral (values (7, 'Risk değerlendirmesi', g.n7)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'saha', v.pos, v.label, v.n
  from (select project_id, count(*) as n8 from public.daily_reports where project_id is not null group by project_id) g
  cross join lateral (values (8, 'Günlük rapor', g.n8)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'saha', v.pos, v.label, v.n
  from (select project_id, count(*) as n9 from public.concrete_orders where project_id is not null group by project_id) g
  cross join lateral (values (9, 'Beton siparişi', g.n9)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'saha', v.pos, v.label, v.n
  from (select project_id, count(*) filter (where status = 'open') as n10 from public.walkdowns where project_id is not null group by project_id) g
  cross join lateral (values (10, 'Açık saha turu', g.n10)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'equipment', v.pos, v.label, v.n
  from (select project_id, count(*) as n11, count(*) filter (where status = 'BREAKDOWN') as n12 from public.eq_assets where project_id is not null group by project_id) g
  cross join lateral (values (11, 'Ekipman', g.n11), (12, 'Arızalı ekipman', g.n12)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'equipment', v.pos, v.label, v.n
  from (select project_id, count(*) filter (where status not in ('DONE', 'CANCELLED')) as n13 from public.eq_work_orders where project_id is not null group by project_id) g
  cross join lateral (values (13, 'Açık iş emri', g.n13)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'equipment', v.pos, v.label, v.n
  from (select project_id, count(*) filter (where status = 'REQUESTED') as n14 from public.eq_requests where project_id is not null group by project_id) g
  cross join lateral (values (14, 'Bekleyen talep', g.n14)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'dokuman', v.pos, v.label, v.n
  from (select project_id, count(*) as n15 from public.dc_documents where project_id is not null group by project_id) g
  cross join lateral (values (15, 'Doküman', g.n15)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'dokuman', v.pos, v.label, v.n
  from (select project_id, count(*) as n16 from public.dc_mail where project_id is not null group by project_id) g
  cross join lateral (values (16, 'Yazışma', g.n16)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'acc', v.pos, v.label, v.n
  from (select project_id, count(*) as n17, count(*) filter (where status = 'issued') as n18 from public.acc_sales_invoices where project_id is not null group by project_id) g
  cross join lateral (values (17, 'Satış faturası', g.n17), (18, 'Tahsil edilmemiş', g.n18)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'payroll', v.pos, v.label, v.n
  from (select project_id, count(*) as n19 from public.timesheets where project_id is not null group by project_id) g
  cross join lateral (values (19, 'Puantaj kaydı', g.n19)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'hr', v.pos, v.label, v.n
  from (select project_id, count(*) as n20 from public.member_profiles where project_id is not null group by project_id) g
  cross join lateral (values (20, 'Personel kaydı', g.n20)) v(pos, label, n) where v.n > 0
  union all
  select g.project_id, 'hr', v.pos, v.label, v.n
  from (select project_id, count(*) as n21 from public.teams where project_id is not null group by project_id) g
  cross join lateral (values (21, 'Ekip', g.n21)) v(pos, label, n) where v.n > 0;
$$;

-- 3) "Is the caller in the equipment department" is asked once per query, not once per row (method of 0100).
do $m$
declare p record;
begin
  for p in select tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public' and (qual = 'eq_is_dept()' or with_check = 'eq_is_dept()') loop
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || case when p.qual = 'eq_is_dept()' then ' using ((select public.eq_is_dept()))' else '' end
      || case when p.with_check = 'eq_is_dept()' then ' with check ((select public.eq_is_dept()))' else '' end;
  end loop;
end $m$;

-- 4) The frame request (0104) also carries what the organisation strip asked in five more requests.
create or replace function public.shell_data() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'uid', (select auth.uid()),
    'org_id', o.id,
    'org', (select jsonb_build_object('name', g.name) from organizations g where g.id = o.id),
    'modules', (select coalesce(jsonb_agg(jsonb_build_object('module', m.module, 'enabled', m.enabled)), '[]') from org_modules m where m.org_id = o.id),
    'sees_price', can_see_price(),
    'user_roles', (select coalesce(jsonb_agg(jsonb_build_object('role_name', r.role_name, 'project_id', r.project_id)), '[]') from user_roles r where r.user_id = (select auth.uid())),
    'module_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_module_perms p),
    'field_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_field_perms p),
    'overrides', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from user_perm_overrides p where p.user_id = (select auth.uid())),
    'my_orgs', (select coalesce(jsonb_agg(m.org_id), '[]') from org_members m where m.user_id = (select auth.uid()) and m.status = 'active' and m.kind = 'member'),
    'org_admin', coalesce(is_org_admin(o.id), false),
    'counts', jsonb_build_object(
      'mrOpen', (select count(*) from mr where status in ('draft', 'waiting', 'approved')),
      'mrWaiting', (select count(*) from mr where status = 'waiting'),
      'poOpen', (select count(*) from po where status in ('draft', 'waiting', 'approved')),
      'rfqOpen', (select count(*) from rfq_r where status = 'open'),
      'pending', (select count(*) from profiles where status = 'pending'),
      'notif', (select count(*) from notifications where read_at is null),
      'dccOpen', (select count(*) from dc_mail_recipients where user_id = (select auth.uid()) and read_at is null),
      'dccTasks', (select count(*) from dc_review_tasks where user_id = (select auth.uid()) and status = 'pending')))
  from (select current_org() as id) o;
$$;

insert into ops.schema_versions(version) values ('0106_speed_heavy_queries') on conflict do nothing;
