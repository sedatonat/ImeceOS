-- 0183: the numbers on the status tabs of a list in one read. The page asked once per status and once more for all rows; with 85,000 order lines
-- those eight reads of the same list ran side by side and the page took over 20 seconds.
create or replace function public.grid_status_counts(p_source text, p_key text)
returns table(status text, n bigint)
language plpgsql stable security invoker set search_path = public set enable_nestloop = off set work_mem = '32MB' as $$
begin
  if not exists (select 1 from pg_attribute a join pg_class c on c.oid = a.attrelid
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'p') and c.relname = p_source and a.attname = p_key and a.attnum > 0 and not a.attisdropped) then
    raise exception 'There is no list % with a column %.', p_source, p_key;
  end if;
  return query execute format('select %1$I::text, count(*) from public.%2$I group by 1', p_key, p_source);
end $$;
revoke all on function public.grid_status_counts(text, text) from public, anon;
grant execute on function public.grid_status_counts(text, text) to authenticated, service_role;

-- The suggestions of the minimum stock page read every receipt, order line and price of the company for the rules of all places (20 seconds; after 8 the
-- page came without them). It shows one place at a time: now only the goods of that place's rules are read. The numbers are those of v_min_stock_usage.
drop function if exists public.min_stock_usage();
create or replace function public.min_stock_usage(p_warehouse uuid default null) returns setof public.v_min_stock_usage
language plpgsql stable security invoker set search_path = public set work_mem = '32MB' as $$
#variable_conflict use_column
begin
  return query
with rules as materialized (select * from min_stock where p_warehouse is null or warehouse_id = p_warehouse
), codes as materialized (select distinct stock_code from rules where stock_code is not null
), phrases as materialized (select distinct lower(description) as words from rules where stock_code is null
), issued as materialized (                         -- the last 13 weeks per place, item and week; a date still to come has no week
  select warehouse_id, stock_code, lower(description) as words, case when doc_date <= (select public.core_today()) then ((select public.core_today()) - doc_date) / 7 end as week, sum(qty) as qty
    from v_wh_consumption where doc_date > (select public.core_today()) - 91 and (stock_code in (select stock_code from codes) or exists (select 1 from phrases f where strpos(lower(description), f.words) > 0)) group by 1, 2, 3, 4
), came as materialized (                             -- final receipts: the price, and for the last two years the days since the order
  select d.id as doc_id, d.doc_date, d.created_at, coalesce(i.stock_code, pl.stock_code) as stock_code, lower(i.description) as words, coalesce(i.unit_price, pl.unit_price) * coalesce(x.rate_try, 1) as price,
    case when d.doc_date > (select public.core_today()) - 730 then greatest(d.doc_date - o.created_at::date, 0) end as days
    from stock_docs d join stock_moves m on m.doc_id = d.id join inventory_items_r i on i.id = m.inventory_item_id left join po o on o.id = i.po_id left join po_lines_r pl on pl.id = i.po_line_id left join v_fx_now x on x.currency = i.currency
   where d.doc_type = 'receipt' and stock_doc_final(d.doc_type, d.status) and (coalesce(i.stock_code, pl.stock_code) in (select stock_code from codes) or exists (select 1 from phrases f where strpos(lower(i.description), f.words) > 0))
), bought as materialized (
  select pl.stock_code, lower(pl.description) as words, pl.unit_price * coalesce(x.rate_try, 1) as price, o.created_at from po_lines_r pl join po o on o.id = pl.po_id left join v_fx_now x on x.currency = o.currency
   where not pl.deleted and pl.unit_price > 0 and o.status in ('approved', 'closed') and (pl.stock_code in (select stock_code from codes) or exists (select 1 from phrases f where strpos(lower(pl.description), f.words) > 0))
), goods as materialized (select stock_code, words from issued union select stock_code, words from came union select stock_code, words from bought
), means as materialized (                            -- what a rule means: its stock code, or without one its words in the description
  select r.id, r.warehouse_id, g.stock_code, g.words from rules r join goods g on g.stock_code = r.stock_code
  union all select r.id, r.warehouse_id, g.stock_code, g.words from rules r join goods g on strpos(g.words, lower(r.description)) > 0 where r.stock_code is null
), weeks as materialized (
  select k.id, x.week, sum(x.qty) as qty from means k join issued x on x.warehouse_id = k.warehouse_id and x.words = k.words and x.stock_code is not distinct from k.stock_code group by 1, 2
), used as (select id, sum(qty) as qty from weeks group by id
), spread as (select r.id, stddev_samp(coalesce(w.qty, 0)) as sd_week from rules r cross join generate_series(0, 12) g left join weeks w on w.id = r.id and w.week = g group by r.id
), waited as (
  select id, avg(days)::numeric as lt_avg, stddev_samp(days)::numeric as lt_sd, count(*) as lt_n from (
    select distinct k.id, c.doc_id, c.days from means k join came c on c.words = k.words and c.stock_code is not distinct from k.stock_code where c.days is not null) t group by id
), paid as (
  select distinct on (k.id) k.id, c.price from means k join came c on c.words = k.words and c.stock_code is not distinct from k.stock_code where c.price > 0 order by k.id, c.doc_date desc, c.created_at desc, c.price desc
), ordered as (
  select distinct on (k.id) k.id, b.price from means k join bought b on b.words = k.words and b.stock_code is not distinct from k.stock_code order by k.id, b.created_at desc, b.price desc
)
select r.id, r.org_id, coalesce(u.qty, 0) / 91.0 as d_avg, d.sd_week / sqrt(7.0) as d_sd, w.lt_avg, w.lt_sd, coalesce(w.lt_n, 0) as lt_n, coalesce(p.price, o.price)::numeric(18,4) as unit_cost,
  coalesce(r.abc_override, a.abc_class, 'C') as abc_class, coalesce(r.ordering_cost, s.ordering_cost) as ordering_cost, coalesce(r.holding_pct, s.holding_pct) as holding_pct,
  coalesce(s.service_a, 98) as service_a, coalesce(s.service_b, 95) as service_b, coalesce(s.service_c, 90) as service_c
from rules r left join wh_stock_settings s on s.org_id = r.org_id
left join v_wh_abc a on a.org_id is not distinct from r.org_id and a.item_key = wh_item_key(r.stock_code, r.description)
left join used u on u.id = r.id left join spread d on d.id = r.id left join waited w on w.id = r.id left join paid p on p.id = r.id left join ordered o on o.id = r.id;
end $$;
revoke all on function public.min_stock_usage(uuid) from public, anon;
grant execute on function public.min_stock_usage(uuid) to authenticated, service_role;

insert into ops.schema_versions(version) values ('0183_list_counts') on conflict do nothing;
