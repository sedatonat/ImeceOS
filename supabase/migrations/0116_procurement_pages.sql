-- 0116: Procurement pages (flow board, quote comparison, vendor league, category strategy, price tracking, buyer desks).
-- Read-only functions with the caller's own rights: row security, the organisation wall and the price permission apply
-- (no price right → amounts are null and the price list is empty).

-- The board and the desks hand lines to another buyer, so each line also carries the buyer's id.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.supply_lines()'::regprocedure);
  n := replace(d, '''buyer'', st.buyer_name,', '''buyer_id'', st.buyer, ''buyer'', st.buyer_name,');
  if n = d then raise exception 'function % could not be changed', 'supply_lines'; end if;
  execute n;
end $$;

-- Vendors with at least five delivered lines in the last 12 months: delivery record, purchases and open orders.
create or replace function public.procurement_vendors() returns jsonb
language sql stable security invoker set search_path = public as $$
  with fx as (
    select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= current_date order by currency, rate_date desc
  ), rate as (
    select currency, rate_try / nullif((select rate_try from fx where currency = 'USD'), 0) as usd from fx
    union all select 'TRY', 1 / nullif((select rate_try from fx where currency = 'USD'), 0) where not exists (select 1 from fx where currency = 'TRY')
  ), perf as materialized (
    select vendor_id, count(*) as n, round(100.0 * count(*) filter (where otif) / count(*)) as otif,
           round(avg(lead_days) filter (where lead_days >= 0)) as lead, round(stddev_samp(lead_days) filter (where lead_days >= 0)) as spread,
           round(1000000 * sum(rejected_qty) / nullif(sum(received_qty), 0)) as ppm
      from v_vendor_perf_lines where delivered and last_receipt > current_date - 365 group by vendor_id having count(*) >= 5
  ), buy as (
    select o.vendor_id, round(sum(p.qty * p.unit_price * r.usd) filter (where o.status in ('approved', 'closed') and o.created_at > now() - interval '365 days')) as usd,
           count(distinct o.id) filter (where o.status = 'approved') as open
      from po o join po_lines_r p on p.po_id = o.id and not p.deleted left join rate r on r.currency = coalesce(o.currency, 'USD')
     where o.vendor_id in (select vendor_id from perf) group by 1
  )
  select jsonb_build_object(
    'vendors', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'country', v.country, 'city', v.city, 'category', v.category_codes[1],
        'n', p.n, 'otif', p.otif, 'lead', p.lead, 'spread', coalesce(p.spread, 0), 'ppm', p.ppm, 'usd', b.usd, 'open', coalesce(b.open, 0)) order by b.usd desc nulls last, v.name), '[]')
      from perf p join vendors v on v.id = p.vendor_id left join buy b on b.vendor_id = p.vendor_id),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('code', c.code, 'name', c.name) order by c.name), '[]')
      from (select code, min(name) as name from category_codes group by code) c))
$$;

-- Unit prices paid per material and month (last 12 months, USD at the rate of the order date), and the saving against the estimate.
create or replace function public.procurement_prices() returns jsonb
language sql stable security invoker set search_path = public as $$
  with ln as materialized (
    select date_trunc('month', o.created_at)::date as month, coalesce(nullif(trim(p.stock_code), ''), lower(trim(p.description))) || '|' || coalesce(p.unit, '') as key,
           p.description, p.unit, p.qty, p.unit_price * f.usd as price, ml.est_unit_price * e.usd as est
      from po o join po_lines_r p on p.po_id = o.id and not p.deleted
      left join mr_lines_r ml on ml.id = p.mr_line_id
      cross join lateral (select (select rate_try from exchange_rates where currency = 'USD' and rate_date <= o.created_at::date order by rate_date desc limit 1) as t) u
      cross join lateral (select case coalesce(o.currency, 'USD') when 'USD' then 1 when 'TRY' then 1 / nullif(u.t, 0)
        else (select rate_try from exchange_rates where currency = o.currency and rate_date <= o.created_at::date order by rate_date desc limit 1) / nullif(u.t, 0) end as usd) f
      cross join lateral (select case coalesce(ml.currency, 'USD') when 'USD' then 1 when 'TRY' then 1 / nullif(u.t, 0)
        else (select rate_try from exchange_rates where currency = ml.currency and rate_date <= o.created_at::date order by rate_date desc limit 1) / nullif(u.t, 0) end as usd) e
     where o.status in ('approved', 'closed') and o.created_at >= date_trunc('month', current_date) - interval '11 months' and p.unit_price > 0 and p.qty > 0
  ), m as (
    select key, month, sum(price * qty) / sum(qty) as price, sum(price * qty) as usd from ln where price is not null group by 1, 2
  ), mat as (
    select key, jsonb_object_agg(to_char(month, 'YYYY-MM'), round(price, 4)) as months, round(sum(usd)) as usd from m group by key having count(*) >= 5
  ), names as (select distinct on (key) key, description, unit from ln order by key, month desc, description)
  select jsonb_build_object(
    'materials', (select coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'description', n.description, 'unit', n.unit, 'usd', x.usd, 'months', x.months) order by x.usd desc), '[]')
      from (select * from mat order by usd desc limit 300) x join names n on n.key = x.key),
    'savings', (select coalesce(jsonb_agg(jsonb_build_object('month', s.month, 'est', s.est, 'act', s.act) order by s.month), '[]')
      from (select to_char(month, 'YYYY-MM') as month, round(sum(est * qty)) as est, round(sum(price * qty)) as act from ln where est > 0 and price is not null group by 1) s))
$$;

revoke all on function public.procurement_vendors(), public.procurement_prices() from public, anon;
grant execute on function public.procurement_vendors(), public.procurement_prices() to authenticated;

insert into ops.schema_versions(version) values ('0116_procurement_pages') on conflict do nothing;
