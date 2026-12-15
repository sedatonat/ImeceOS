-- 0107 · Alert centre and organisation chart: less reading. No figure changes.

-- 1) Timesheets are counted per project on the organisation chart; with this index the table itself is not read.
create index if not exists timesheets_org_project on public.timesheets(org_id, project_id);

-- 2) Actual cost per project, cost code and currency, for the earned value alert. Same rules as buildCost in src/lib/finance.ts:
--    approved direct costs + approved / paid invoices + for orders with progress payments the last approved one instead of the invoices (C-05).
--    The caller's own permissions apply. One JSON value, so the 1,000-row limit of a request does not cut it.
create or replace function public.evm_actuals(p_projects uuid[]) returns jsonb
language sql stable security invoker set search_path = public as $$
  with pl as materialized (
    select l.id, l.po_id, l.wps_code, o.project_id, o.currency
    from po_lines l join po o on o.id = l.po_id
    where o.project_id = any(p_projects) and not l.deleted
  ), hk as materialized (
    select distinct on (h.po_id) h.id, h.po_id, p.project_id, p.currency
    from hakedis h join (select distinct po_id, project_id, currency from pl) p on p.po_id = h.po_id
    where h.status in ('approved', 'paid') order by h.po_id, h.period_no desc
  ), a as (
    select d.project_id, d.wps_code, d.currency, d.amount from fin_direct_costs d
    where d.project_id = any(p_projects) and d.status = 'approved'
    union all
    select i.project_id, coalesce(il.wps_code, pl.wps_code), i.currency, il.qty * il.unit_price
    from invoice_lines il join invoices i on i.id = il.invoice_id
    left join pl on pl.id = il.po_line_id and pl.project_id = i.project_id
    where i.project_id = any(p_projects) and i.status in ('approved', 'paid')
      and not exists (select 1 from hk where hk.po_id = pl.po_id)
    union all
    select hk.project_id, l.wps_code, hk.currency, hl.cum_qty * l.unit_price
    from hk join hakedis_lines hl on hl.hakedis_id = hk.id join po_lines_r l on l.id = hl.po_line_id
  )
  select coalesce(jsonb_agg(x), '[]') from (
    select project_id, wps_code, currency, sum(amount) as amount from a group by 1, 2, 3) x
$$;
revoke all on function public.evm_actuals(uuid[]) from public, anon;
grant execute on function public.evm_actuals(uuid[]) to authenticated;

insert into ops.schema_versions(version) values ('0107_speed_alerts') on conflict do nothing;
