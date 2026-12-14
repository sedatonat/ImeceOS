-- 0078: vendor performance facts, computed from existing records (the source of truth for the scorecard and KPIs).
-- Committed date = the ORIGINAL date at first issue: the lowest po_revisions snapshot wins over the current PO value.
-- Issue date = first approval of the PO (fallback: created_at). Receipt = approved warehouse receipt minus returns to the vendor.

create or replace view public.v_vendor_perf_lines with (security_invoker = true) as
with first_rev as (
  select distinct on (r.po_id) r.po_id, r.snapshot from public.po_revisions r order by r.po_id, r.rev, r.created_at
), issued as (
  select a.po_id, min(a.decided_at) as issued_at from public.po_approvals a
  where a.decision = 'approved' and a.decided_at is not null group by a.po_id
), rec as (
  select i.po_line_id,
    coalesce(sum(m.qty) filter (where d.doc_type = 'receipt'), 0) + coalesce(sum(m.qty) filter (where d.doc_type = 'vendor_return'), 0) as received_qty,
    min(d.doc_date) filter (where d.doc_type = 'receipt') as first_receipt,
    max(d.doc_date) filter (where d.doc_type = 'receipt') as last_receipt
  from public.inventory_items i
  join public.stock_moves m on m.inventory_item_id = i.id
  join public.stock_docs d on d.id = m.doc_id
  where i.po_line_id is not null and d.status = 'approved' and d.doc_type in ('receipt', 'vendor_return')
  group by i.po_line_id
), rej as (
  select i.po_line_id, sum(u.qty) as rejected_qty
  from public.uosd_items u join public.inventory_items i on i.id = u.inventory_item_id
  where u.uosd_type in ('unsatisfactory', 'damaged') and i.po_line_id is not null
  group by i.po_line_id
), base as (
  select pl.id as po_line_id, o.id as po_id, o.number as po_number, o.vendor_id, o.project_id, o.org_id,
    pl.description, pl.qty as ordered_qty,
    coalesce(
      nullif(fr.snapshot -> 'po' ->> 'delivery_date', '')::date,
      (select nullif(x ->> 'ros_date', '')::date
         from jsonb_array_elements(case when jsonb_typeof(fr.snapshot -> 'lines') = 'array' then fr.snapshot -> 'lines' else '[]'::jsonb end) x
         where x ->> 'id' = pl.id::text limit 1),
      o.delivery_date, pl.ros_date) as committed_date,
    coalesce(iss.issued_at, o.created_at) as issued_at,
    coalesce(rec.received_qty, 0) as received_qty, coalesce(rej.rejected_qty, 0) as rejected_qty,
    rec.first_receipt, rec.last_receipt
  from public.po_lines_r pl
  join public.po o on o.id = pl.po_id
  left join first_rev fr on fr.po_id = o.id
  left join issued iss on iss.po_id = o.id
  left join rec on rec.po_line_id = pl.id
  left join rej on rej.po_line_id = pl.id
  where not pl.deleted and o.status in ('approved', 'closed') and o.vendor_id is not null
)
select b.*,
  b.received_qty > 0 as delivered,
  b.received_qty >= b.ordered_qty as full_qty,
  (b.last_receipt is not null and b.committed_date is not null and b.last_receipt <= b.committed_date) as on_time,
  (b.last_receipt is not null and b.committed_date is not null and b.last_receipt <= b.committed_date and b.received_qty >= b.ordered_qty) as otif,
  case when b.last_receipt is not null then b.last_receipt - (b.issued_at at time zone 'UTC')::date end as lead_days
from base b;

-- Per vendor and project
create or replace view public.v_vendor_project_perf with (security_invoker = true) as
select l.vendor_id, l.project_id,
  count(*) filter (where l.delivered) as deliveries,
  count(*) filter (where l.delivered and l.committed_date is not null) as dated_deliveries,
  count(*) filter (where l.on_time) as on_time,
  count(*) filter (where l.otif) as otif,
  round(100.0 * count(*) filter (where l.on_time) / nullif(count(*) filter (where l.delivered and l.committed_date is not null), 0), 1) as on_time_pct,
  round(100.0 * count(*) filter (where l.otif) / nullif(count(*) filter (where l.delivered and l.committed_date is not null), 0), 1) as otif_pct,
  sum(l.received_qty) as received_qty, sum(l.rejected_qty) as rejected_qty,
  round(1e6 * sum(l.rejected_qty) / nullif(sum(l.received_qty), 0), 0) as ppm,
  round(avg(l.lead_days), 1) as lead_mean, round(stddev_samp(l.lead_days), 1) as lead_sd
from public.v_vendor_perf_lines l
group by l.vendor_id, l.project_id;

-- Per vendor (all projects) plus the NCR count raised against the vendor
create or replace view public.v_vendor_perf with (security_invoker = true) as
select v.id as vendor_id,
  coalesce(p.deliveries, 0) as deliveries, coalesce(p.dated_deliveries, 0) as dated_deliveries,
  coalesce(p.on_time, 0) as on_time, coalesce(p.otif, 0) as otif, p.on_time_pct, p.otif_pct,
  coalesce(p.received_qty, 0) as received_qty, coalesce(p.rejected_qty, 0) as rejected_qty, p.ppm,
  p.lead_mean, p.lead_sd,
  (select count(*) from public.ncr n where n.vendor_id = v.id and n.status <> 'void') as ncr_count
from public.vendors v
left join (
  select l.vendor_id,
    count(*) filter (where l.delivered) as deliveries,
    count(*) filter (where l.delivered and l.committed_date is not null) as dated_deliveries,
    count(*) filter (where l.on_time) as on_time,
    count(*) filter (where l.otif) as otif,
    round(100.0 * count(*) filter (where l.on_time) / nullif(count(*) filter (where l.delivered and l.committed_date is not null), 0), 1) as on_time_pct,
    round(100.0 * count(*) filter (where l.otif) / nullif(count(*) filter (where l.delivered and l.committed_date is not null), 0), 1) as otif_pct,
    sum(l.received_qty) as received_qty, sum(l.rejected_qty) as rejected_qty,
    round(1e6 * sum(l.rejected_qty) / nullif(sum(l.received_qty), 0), 0) as ppm,
    round(avg(l.lead_days), 1) as lead_mean, round(stddev_samp(l.lead_days), 1) as lead_sd
  from public.v_vendor_perf_lines l group by l.vendor_id
) p on p.vendor_id = v.id;

revoke all on public.v_vendor_perf_lines, public.v_vendor_project_perf, public.v_vendor_perf from anon;
grant select on public.v_vendor_perf_lines, public.v_vendor_project_perf, public.v_vendor_perf to authenticated, service_role;

insert into ops.schema_versions(version) values ('0078_vendor_performance') on conflict do nothing;
