-- 0188: a vendor can be left out of scoring. Its orders, receipts and invoices stay and count in the company figures,
-- but no score, band or place in a "worst" list is worked out for it. Used where the records of a real firm are demo data.
alter table public.vendors add column if not exists scored boolean not null default true;
comment on column public.vendors.scored is 'false: no score, band or ranking is shown for this vendor';

-- The figures behind the score: rows of scored vendors only (otherwise as in 0078 and 0084).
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
from public.v_vendor_perf_lines l join public.vendors v on v.id = l.vendor_id and v.scored
group by l.vendor_id, l.project_id;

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
) p on p.vendor_id = v.id
where v.scored;

create or replace view public.v_vendor_otd_adj with (security_invoker = true) as
select l.vendor_id,
  count(*) filter (where l.delivered and l.committed_date is not null) as dated_deliveries,
  count(*) filter (where l.on_time) as on_time,
  count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time) as late,
  count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time and c.cause is null) as late_no_cause,
  count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time and c.cause is not null and c.cause <> 'vendor') as excused,
  round(100.0 * count(*) filter (where l.on_time)
    / nullif(count(*) filter (where l.delivered and l.committed_date is not null)
             - count(*) filter (where l.delivered and l.committed_date is not null and not l.on_time and c.cause is not null and c.cause <> 'vendor'), 0), 1) as otd_ex_pct
from public.v_vendor_perf_lines l join public.vendors v on v.id = l.vendor_id and v.scored
left join public.po_delay_causes c on c.po_line_id = l.po_line_id
group by l.vendor_id;


-- "Worst eight" of the supply scorecard: scored vendors only; the vendor league learns who is not scored.
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.supply_scorecard()'::regprocedure);
  if d not like '%ve.scored%' then
    n := replace(d, 'join vendors ve on ve.id = pl.vendor_id', 'join vendors ve on ve.id = pl.vendor_id and ve.scored');
    if n = d then raise exception 'supply_scorecard could not be changed'; end if;
    execute n;
  end if;
  d := pg_get_functiondef('public.procurement_vendors()'::regprocedure);
  if d not like '%v.scored%' then
    n := replace(d, '''name'', v.name, ''country''', '''name'', v.name, ''scored'', v.scored, ''country''');
    if n = d then raise exception 'procurement_vendors could not be changed'; end if;
    execute n;
  end if;
end $do$;

insert into ops.schema_versions(version) values ('0188_vendor_not_scored') on conflict do nothing;
