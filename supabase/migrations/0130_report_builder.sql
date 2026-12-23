-- Report builder: one flat view per record type (rb_*), totals by group, and saved reports.
-- Every view reads with the rights of the reader, so nobody sees more here than on the screens.

create view public.rb_orders with (security_invoker = true) as
select v.id, v.project_id, v.project_code, v.number, v.title, v.po_type, v.status, v.vendor_name, v.opening_date, v.opened_by,
  v.bidding_type, v.is_blanket, v.country, v.city, v.net_total, v.gross_total, v.currency
from public.v_po_list v;

create view public.rb_order_lines with (security_invoker = true) as
select v.id, v.po_id, v.project_id, v.job_no as project_code, v.po_number, v.po_status, v.vendor_name, v.item_no, v.description, v.stock_code,
  v.material_type, v.category_name, v.cost_code, v.wps_code, v.buyer_name, v.mr_number, v.ros_date, v.current_eta, v.qty, v.unit,
  v.received_qty, v.received_pct, v.unit_price, v.amount, v.currency
from public.v_po_line_list v where not coalesce(v.deleted, false);

create view public.rb_request_lines with (security_invoker = true) as
select v.id, v.mr_id, v.project_id, v.job_no as project_code, v.mr_number, v.mr_status, v.item_no, v.description, v.stock_code, v.material_type,
  v.category_name, v.cost_code, v.wps_code, v.originator_name, v.buyer_name, v.ros_date, v.qty, v.unit, v.ordered_qty, v.rfq_qty,
  v.est_unit_price, v.qty * v.est_unit_price as est_amount, v.currency
from public.v_mr_line_list v where not coalesce(v.deleted, false);

create view public.rb_invoices with (security_invoker = true) as
select i.id, i.project_id, p.job_no as project_code, i.invoice_no, i.invoice_date, i.due_date, i.paid_date, i.status, v.name as vendor_name,
  o.number as po_number, i.net_amount, i.vat_amount, coalesce(i.net_amount, 0) + coalesce(i.vat_amount, 0) as gross_amount, i.currency
from public.invoices i left join public.projects p on p.id = i.project_id left join public.vendors v on v.id = i.vendor_id left join public.po o on o.id = i.po_id;

create view public.rb_payments with (security_invoker = true) as
select f.id, p.id as project_id, p.job_no as project_code, f.paid_on, case when f.hakedis_id is not null then 'progress' else 'invoice' end as kind,
  v.name as vendor_name, i.invoice_no, h.period_no::text as period_no, o.number as po_number, f.note, f.amount, coalesce(i.currency, o.currency) as currency
from public.fin_payments f
  left join public.invoices i on i.id = f.invoice_id left join public.hakedis h on h.id = f.hakedis_id
  left join public.po o on o.id = coalesce(i.po_id, h.po_id)
  left join public.projects p on p.id = coalesce(i.project_id, o.project_id) left join public.vendors v on v.id = coalesce(i.vendor_id, o.vendor_id);

create view public.rb_timesheets with (security_invoker = true) as
select t.id, t.project_id, p.job_no as project_code, t.work_date, t.crew, t.trade, v.name as vendor_name, t.wps_code, t.cost_code,
  t.headcount, t.hours, t.overtime_hours, t.headcount * (coalesce(t.hours, 0) + coalesce(t.overtime_hours, 0)) as man_hours
from public.timesheets t left join public.projects p on p.id = t.project_id left join public.vendors v on v.id = t.vendor_id;

create view public.rb_ncr with (security_invoker = true) as
select n.id, n.project_id, p.job_no as project_code, n.number, n.title, n.status, n.severity, n.category, n.discipline, n.location, v.name as vendor_name,
  n.created_at::date as opened_on, n.due_date, n.closed_date, coalesce(n.closed_date, current_date) - n.created_at::date as open_days, n.backcharge
from public.ncr n left join public.projects p on p.id = n.project_id left join public.vendors v on v.id = n.vendor_id;

create view public.rb_punch with (security_invoker = true) as
select n.id, n.project_id, p.job_no as project_code, n.number, n.title, n.status, n.category, n.discipline, n.location_text, v.name as vendor_name,
  n.created_at::date as opened_on, n.due_date, n.closed_at::date as closed_on, coalesce(n.closed_at::date, current_date) - n.created_at::date as open_days,
  n.cost_est, n.currency
from public.qc_punch n left join public.projects p on p.id = n.project_id left join public.vendors v on v.id = n.vendor_id;

create view public.rb_hse with (security_invoker = true) as
select e.id, e.project_id, p.job_no as project_code, e.number, e.event_date, e.event_type, e.severity, e.status, e.location, v.name as vendor_name,
  e.description, e.injured_count, e.lost_days
from public.hse_events e left join public.projects p on p.id = e.project_id left join public.vendors v on v.id = e.vendor_id;

create view public.rb_permits with (security_invoker = true) as
select w.id, w.project_id, p.job_no as project_code, w.number, w.permit_type, w.status, w.location, w.description, w.issuer, w.receiver,
  w.valid_from::date as valid_from, w.valid_to::date as valid_to, w.closed_at::date as closed_on
from public.work_permits w left join public.projects p on p.id = w.project_id;

create view public.rb_equipment with (security_invoker = true) as
select u.id, u.project_id, p.job_no as project_code, u.asset_id, a.code, a.name, a.class_code, a.ownership, v.name as vendor_name, u.work_date,
  u.work_hours, u.standby_hours, u.breakdown_hours, u.fuel_lt, u.operator_name, u.wps_code, u.cost_code
from public.eq_usage u join public.eq_assets a on a.id = u.asset_id left join public.projects p on p.id = u.project_id left join public.vendors v on v.id = a.vendor_id;

create view public.rb_activities with (security_invoker = true) as
select a.id, s.project_id, p.job_no as project_code, s.name as schedule_name, a.code, a.name, a.wps_code, a.responsible, a.start_date, a.finish_date,
  a.bl_finish, a.finish_date - a.bl_finish as slip_days, a.duration, a.progress, a.progress >= 100 as is_done
from public.pl_activities a join public.pl_schedules s on s.id = a.schedule_id left join public.projects p on p.id = s.project_id;

create view public.rb_changes with (security_invoker = true) as
select c.id, c.project_id, p.job_no as project_code, c.number, c.title, c.origin, c.ce_type, c.status, c.aware_date, c.notice_due, c.notice_date,
  c.created_at::date as opened_on, c.eot_days, c.eot_granted_days
from public.fin_change_events c left join public.projects p on p.id = c.project_id;

do $$ declare v text; begin
  for v in select viewname from pg_views where schemaname = 'public' and viewname like 'rb\_%' loop
    execute format('revoke all on public.%I from anon, authenticated', v);
    execute format('grant select on public.%I to authenticated, service_role', v);
  end loop;
end $$;

-- ───────────── Totals by group ─────────────
-- Runs with the rights of the caller. Only rb_* views and their own columns are accepted, every value is quoted.
-- p_currency: the currency column; amounts of different currencies are never added together.
create or replace function public.rb_summary(p_source text, p_group text, p_grain text default 'month', p_split text default null,
  p_measures text[] default '{}', p_agg text default 'sum', p_currency text default null, p_rules jsonb default '[]', p_op text default 'and',
  p_date text default null, p_from date default null, p_to date default null, p_project uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  cols jsonb; r jsonb; conds text[] := '{}'; cond text; w text := 'true'; g text; s text := 'null::text'; c text := 'null::text'; m text := '';
  k text; typ text; val text; res jsonb;
begin
  if p_source !~ '^rb_[a-z_]+$' or p_agg not in ('sum', 'avg', 'min', 'max') or p_grain not in ('day', 'month', 'quarter', 'year') or p_op not in ('and', 'or') then
    raise exception 'This report cannot be built.' using errcode = '22023';
  end if;
  select jsonb_object_agg(column_name, data_type) into cols from information_schema.columns where table_schema = 'public' and table_name = p_source;
  if cols is null or not cols ? p_group or (p_split is not null and not cols ? p_split) or (p_currency is not null and not cols ? p_currency) or (p_date is not null and cols->>p_date is distinct from 'date') then
    raise exception 'This report cannot be built.' using errcode = '22023';
  end if;
  g := case when cols->>p_group = 'date' then format('date_trunc(%L, %I)::date::text', p_grain, p_group) else format('%I::text', p_group) end;
  if p_split is not null then s := case when cols->>p_split = 'date' then format('date_trunc(%L, %I)::date::text', p_grain, p_split) else format('%I::text', p_split) end; end if;
  if p_currency is not null then c := format('%I::text', p_currency); end if;
  foreach k in array p_measures loop
    if cols->>k is null or cols->>k not in ('numeric', 'integer', 'bigint', 'double precision') then raise exception 'This report cannot be built.' using errcode = '22023'; end if;
    m := m || format(', %L, round(%s(%I)::numeric, 4)', k, p_agg, k);
  end loop;

  for r in select * from jsonb_array_elements(p_rules) loop
    k := r->>'c'; typ := cols->>k; val := coalesce(r->>'v', '');
    if typ is null then raise exception 'This report cannot be built.' using errcode = '22023'; end if;
    cond := case r->>'o'
      when 'cs' then format('%I::text ilike %L', k, '%' || replace(replace(replace(val, '\', '\\'), '%', '\%'), '_', '\_') || '%')
      when 'bw' then format('%I::text ilike %L', k, replace(replace(replace(val, '\', '\\'), '%', '\%'), '_', '\_') || '%')
      when 'eq' then format('%I = %L::%s', k, val, typ)
      when 'ne' then format('%I is distinct from %L::%s', k, val, typ)
      when 'gt' then format('%I > %L::%s', k, val, typ)
      when 'lt' then format('%I < %L::%s', k, val, typ)
      when 'nu' then format('%I is null', k)
      when 'nn' then format('%I is not null', k) end;
    if cond is null then raise exception 'This report cannot be built.' using errcode = '22023'; end if;
    conds := conds || cond;
  end loop;
  if cardinality(conds) > 0 then w := '(' || array_to_string(conds, ' ' || p_op || ' ') || ')'; end if;
  if p_project is not null then w := w || format(' and project_id = %L::uuid', p_project); end if;
  if p_date is not null and p_from is not null then w := w || format(' and %I >= %L::date', p_date, p_from); end if;
  if p_date is not null and p_to is not null then w := w || format(' and %I <= %L::date', p_date, p_to); end if;

  execute format($q$
    with x as materialized (select %1$s as g, %2$s as s, %3$s as cur, t.* from %4$I t where %5$s),
    a as (select g, s, cur, count(*) as n, jsonb_build_object(%6$s) as v from x group by 1, 2, 3 order by count(*) desc, 1, 2, 3 limit 3000),
    tot as (select cur, count(*) as n, jsonb_build_object(%6$s) as v from x group by 1)
    select jsonb_build_object('rows', coalesce((select jsonb_agg(to_jsonb(a)) from a), '[]'), 'totals', coalesce((select jsonb_agg(to_jsonb(tot) order by n desc) from tot), '[]'),
      'cut', (select count(*) from (select 1 from x group by g, s, cur) z) > 3000)$q$,
    g, s, c, p_source, w, ltrim(m, ', ')) into res;
  return res;
end $$;
revoke all on function public.rb_summary(text, text, text, text, text[], text, text, jsonb, text, text, date, date, uuid) from public, anon;
grant execute on function public.rb_summary(text, text, text, text, text[], text, text, jsonb, text, text, date, date, uuid) to authenticated, service_role;

-- ───────────── Saved reports ─────────────
create table public.saved_reports (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  name        text not null check (length(trim(name)) between 1 and 120),
  source      text not null check (source ~ '^rb_[a-z_]+$'),
  config      jsonb not null default '{}',
  shared      boolean not null default false,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz
);
create index saved_reports_org on public.saved_reports(org_id);
create index saved_reports_created_by on public.saved_reports(created_by);
create index saved_reports_updated_by on public.saved_reports(updated_by);
create trigger zz_touch before insert or update on public.saved_reports for each row execute function public.core_touch();

insert into public.permissions(key, module, name_en, name_tr) values
  ('rapor.saved_reports.create', 'rapor', 'Own report: save new', 'Kendi raporu: yeni kaydet'),
  ('rapor.saved_reports.share', 'rapor', 'Own report: share with the company', 'Kendi raporu: şirketle paylaş')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p cross join (values ('rapor.saved_reports.create'), ('rapor.saved_reports.share')) k(key)
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

alter table public.saved_reports enable row level security;
revoke all on public.saved_reports from anon;
create policy org_wall on public.saved_reports as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.saved_reports as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
create policy read on public.saved_reports for select to authenticated using (created_by = (select auth.uid()) or (shared and public.is_org_member(org_id)));
create policy add on public.saved_reports for insert to authenticated
  with check (created_by = (select auth.uid()) and public.has_perm(org_id, 'rapor.saved_reports.create') and (not shared or public.has_perm(org_id, 'rapor.saved_reports.share')));
create policy change on public.saved_reports for update to authenticated using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()) and public.has_perm(org_id, 'rapor.saved_reports.create') and (not shared or public.has_perm(org_id, 'rapor.saved_reports.share')));
create policy remove on public.saved_reports for delete to authenticated using (created_by = (select auth.uid()));

insert into ops.schema_versions(version) values ('0130_report_builder') on conflict do nothing;
