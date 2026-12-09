-- 0049: money is visible only with the "See prices" right.
-- Two kinds of lock:
--   1) tables that are nothing but money (invoices, quotes, payment plan, budget ...): rows are hidden;
--   2) tables people need without prices (order / request lines, stock, bids): only the money column is
--      closed. The app reads those through "<table>_r", which returns the price or null.
-- A new column added to a table of kind 2 must also be granted here and added to its "_r" view.
-- Everyone who has it today keeps it; external users do not get it. An administrator removes it per person.

update public.permissions set name_tr = 'Fiyat ve tutarları gör', name_en = 'See prices and amounts'
  where key = 'procurement.po_line.unit_price.view';
insert into public.profile_permissions(org_id, profile_id, permission)
  select org_id, id, 'procurement.po_line.unit_price.view' from public.access_profiles where code <> 'external'
  on conflict do nothing;

create or replace function public.core_standard_profile(p_org uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from access_profiles where org_id = p_org and code = 'standard';
  if v is null then
    insert into access_profiles(org_id, code, name) values (p_org, 'standard', 'Standart') returning id into v;
    insert into profile_permissions(org_id, profile_id, permission)
      select p_org, v, key from permissions
      where (module not in ('core','hr','it') and key ~ '\.(create|change|delete|decide)$'
             and key not in ('maliyet.invoices.decide','maliyet.hakedis.decide'))
         or key in ('it.tickets.create', 'procurement.po_line.unit_price.view');
  end if;
  return v;
end $$;
revoke all on function public.core_standard_profile(uuid) from public, anon, authenticated;

-- true for the system itself (imports, scheduled jobs) and for people holding the right
create or replace function public.can_see_price() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is null or public.has_perm(public.current_org(), 'procurement.po_line.unit_price.view');
$$;
revoke all on function public.can_see_price() from public, anon;
grant execute on function public.can_see_price() to authenticated, service_role;

do $$ declare t text; begin
  foreach t in array array['po_payment_plan','rfq_quotes','invoices','invoice_lines','hakedis','line_history','budget_lines',
    'fin_budget_change_lines','fin_change_event_lines','fin_client_billings','fin_commitment_co_lines','fin_cvr_adjustments',
    'fin_direct_costs','fin_forecast','fin_forecast_snapshots','fin_payments','fin_prime_co_lines','fin_prime_contracts','fin_prime_sov'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists price_wall on public.%I', t);
    execute format('create policy price_wall on public.%I as restrictive for select to authenticated using ((select public.can_see_price()))', t);
  end loop;
end $$;

do $$
declare r record; cols text; view_cols text; keys text;
begin
  for r in select * from (values
      ('po_lines', 'unit_price', array['id']),
      ('mr_lines', 'est_unit_price', array['id']),
      ('inventory_items', 'unit_price', array['id']),
      ('rfq', 'budget', array['id']),
      ('rfq_vendors', 'quote_total', array['rfq_id','vendor_id'])) v(t, c, k) loop
    execute format($f$
      create or replace function public.price_%1$s(%3$s) returns numeric
      language sql stable security definer set search_path = public as
      'select %2$I from public.%1$I where %4$s and public.can_see_price() and (auth.uid() is null or org_id = public.current_org())'
    $f$, r.t, r.c,
      (select string_agg('p_' || x || ' uuid', ', ') from unnest(r.k) x),
      (select string_agg(x || ' = p_' || x, ' and ') from unnest(r.k) x));
    keys := (select string_agg('t.' || x, ', ') from unnest(r.k) x);
    execute format('revoke all on function public.price_%s(%s) from public, anon', r.t, (select string_agg('uuid', ',') from unnest(r.k)));
    execute format('grant execute on function public.price_%s(%s) to authenticated, service_role', r.t, (select string_agg('uuid', ',') from unnest(r.k)));
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) filter (where column_name <> r.c),
           string_agg(case when column_name = r.c then format('public.price_%s(%s)::%s as %I', r.t, keys,
             (select format_type(atttypid, atttypmod) from pg_attribute where attrelid = format('public.%I', r.t)::regclass and attname = r.c), r.c) else 't.' || quote_ident(column_name) end, ', ' order by ordinal_position)
      into cols, view_cols from information_schema.columns where table_schema = 'public' and table_name = r.t;
    execute format('revoke select on public.%I from anon, authenticated', r.t);
    execute format('grant select (%s) on public.%I to authenticated', cols, r.t);
    execute format('create or replace view public.%I with (security_invoker = true) as select %s from public.%I t', r.t || '_r', view_cols, r.t);
    execute format('grant select on public.%I to authenticated, service_role', r.t || '_r');
  end loop;
end $$;

-- The grid views read the locked columns through the "_r" views; totals are empty without the right.
create or replace view public.v_mr with (security_invoker = true) as
select m.id, m.number, m.job_no, m.title, m.status, m.rev, m.division, m.commodity, m.mr_type, m.budget_item, m.wps_code, m.ros_date, m.urgency,
  m.created_at, m.updated_at, m.originator, coalesce(nullif(trim(coalesce(p.first_name,'')||' '||coalesce(p.last_name,'')),''), p.email) as originator_name,
  (select count(*) from public.mr_lines l where l.mr_id = m.id and not l.deleted) as line_count,
  case when public.can_see_price() then (select coalesce(sum(l.qty*coalesce(l.est_unit_price,0)),0) from public.mr_lines_r l where l.mr_id = m.id and not l.deleted) end as est_total
from public.mr m left join public.profiles p on p.id = m.originator;

create or replace view public.v_mr_lines with (security_invoker = true) as
select l.id, l.mr_id, m.number as mr_number, m.status as mr_status, m.job_no, l.item_no, l.rev, l.description, l.material_type, l.stock_code, l.cost_code, l.wps_code,
  l.qty, l.unit, l.est_unit_price, l.currency, l.ros_date, l.tag_no, l.drawing_no, l.deleted,
  coalesce((select sum(pl.qty) from public.po_lines pl where pl.mr_line_id = l.id and not pl.deleted),0) as ordered_qty,
  coalesce((select sum(r.qty) from public.rfq_lines r where r.mr_line_id = l.id),0) as rfq_qty,
  coalesce(nullif(trim(coalesce(b.first_name,'')||' '||coalesce(b.last_name,'')),''), b.email) as buyer_name
from public.mr_lines_r l join public.mr m on m.id = l.mr_id left join public.profiles b on b.id = l.buyer;

create or replace view public.v_po with (security_invoker = true) as
select o.id, o.number, o.job_no, o.po_type, o.title, o.status, o.rev, o.currency, o.is_blanket, o.blanket_id, o.bidding_type, o.created_at,
  v.name as vendor_name, o.vendor_id,
  case when public.can_see_price() then (select coalesce(sum(l.qty*l.unit_price),0) from public.po_lines_r l where l.po_id = o.id and not l.deleted) end as net_total,
  case when public.can_see_price() then (select coalesce(sum(l.qty*l.unit_price*(1+l.vat_pct/100)),0) from public.po_lines_r l where l.po_id = o.id and not l.deleted) end as gross_total,
  case when public.can_see_price() then (select coalesce(sum(p.amount),0) from public.po_payment_plan p where p.po_id = o.id) end as plan_total
from public.po o left join public.vendors v on v.id = o.vendor_id;

create or replace view public.v_po_lines with (security_invoker = true) as
select l.id, l.po_id, o.number as po_number, o.status as po_status, o.job_no, v.name as vendor_name, l.item_no, l.description, l.qty, l.unit, l.unit_price, o.currency,
  l.vat_pct, l.qty*l.unit_price as amount, l.cost_code, l.wps_code, l.ros_date, l.tag_no, l.stock_code, l.deleted, m.number as mr_number,
  coalesce((select sum(s.received) from public.inventory_summary s where s.po_line_id = l.id),0) as received_qty
from public.po_lines_r l join public.po o on o.id = l.po_id left join public.vendors v on v.id = o.vendor_id
left join public.mr_lines ml on ml.id = l.mr_line_id left join public.mr m on m.id = ml.mr_id;

create or replace view public.v_match with (security_invoker = true) as
select pl.id as po_line_id, pl.po_id, o.number as po_number, v.name as vendor_name, pl.item_no, pl.description, pl.qty as po_qty, pl.unit_price as po_price,
  coalesce((select sum(s.received) from public.inventory_summary s where s.po_line_id = pl.id),0) as received_qty,
  coalesce((select sum(il.qty) from public.invoice_lines il join public.invoices i on i.id = il.invoice_id where il.po_line_id = pl.id),0) as invoiced_qty,
  (select max(il.unit_price) from public.invoice_lines il where il.po_line_id = pl.id) as invoiced_price, pl.material_type
from public.po_lines_r pl join public.po o on o.id = pl.po_id left join public.vendors v on v.id = o.vendor_id where not pl.deleted;

create or replace view public.v_hakedis_lines with (security_invoker = true) as
select hl.id, hl.hakedis_id, h.po_id, h.period_no, hl.po_line_id, pl.item_no, pl.description, pl.unit, pl.qty as contract_qty, pl.unit_price,
  hl.cum_qty,
  coalesce((select h2l.cum_qty from public.hakedis_lines h2l join public.hakedis h2 on h2.id = h2l.hakedis_id where h2.po_id = h.po_id and h2.period_no = h.period_no - 1 and h2l.po_line_id = hl.po_line_id),0) as prev_qty,
  pl.cost_code, pl.wps_code
from public.hakedis_lines hl join public.hakedis h on h.id = hl.hakedis_id join public.po_lines_r pl on pl.id = hl.po_line_id;

-- The work overview reads whole rows; for requests for quotation it must use the "_r" view.
do $$ declare d text := pg_get_functiondef('public.work_overview()'::regprocedure); n text;
begin
  n := replace(d, '$q$, a.t, a.m, a.l, a.t, a.t)', '$q$, a.t, a.m, a.l, case when a.t = ''rfq'' then ''rfq_r'' else a.t end, a.t)');
  if n = d then raise exception 'work_overview not patched'; end if;
  execute n;
end $$;
