-- 0153: screens that show a few open lines or a few totals read whole tables for them, and the database gives at most 1,000 rows per answer, so they also counted too little.
-- The database now says itself what is open and how many there are, and the message counter of every page does the same work with fewer steps.

-- What is still open on a line: asked but not ordered, ordered but not received, invoiced but not received. Screens filter on it instead of reading every line.
create or replace view public.v_mr_lines with (security_invoker = true) as
  select l.id, l.mr_id, m.number as mr_number, m.status as mr_status, m.job_no, l.item_no, l.rev, l.description, l.material_type, l.stock_code, l.cost_code, l.wps_code, l.qty, l.unit, l.est_unit_price, l.currency, l.ros_date, l.tag_no, l.drawing_no, l.deleted,
    coalesce((select sum(pl.qty) from po_lines pl where pl.mr_line_id = l.id and not pl.deleted), 0) as ordered_qty,
    coalesce((select sum(r.qty) from rfq_lines r where r.mr_line_id = l.id), 0) as rfq_qty,
    coalesce(nullif(trim(coalesce(b.first_name, '') || ' ' || coalesce(b.last_name, '')), ''), b.email) as buyer_name,
    l.qty - coalesce((select sum(pl.qty) from po_lines pl where pl.mr_line_id = l.id and not pl.deleted), 0) as open_qty
  from mr_lines_r l join mr m on m.id = l.mr_id left join profiles b on b.id = l.buyer;

create or replace view public.v_po_lines with (security_invoker = true) as
  select l.id, l.po_id, o.number as po_number, o.status as po_status, o.job_no, v.name as vendor_name, l.item_no, l.description, l.qty, l.unit, l.unit_price, o.currency, l.vat_pct, l.qty * l.unit_price as amount, l.cost_code, l.wps_code, l.ros_date, l.tag_no, l.stock_code, l.deleted, m.number as mr_number,
    coalesce((select sum(s.received) from inventory_summary s where s.po_line_id = l.id), 0) as received_qty,
    l.qty - coalesce((select sum(s.received) from inventory_summary s where s.po_line_id = l.id), 0) as open_qty, o.created_at as po_created_at
  from po_lines_r l join po o on o.id = l.po_id left join vendors v on v.id = o.vendor_id left join mr_lines ml on ml.id = l.mr_line_id left join mr m on m.id = ml.mr_id;

create or replace view public.v_match with (security_invoker = true) as
  select pl.id as po_line_id, pl.po_id, o.number as po_number, v.name as vendor_name, pl.item_no, pl.description, pl.qty as po_qty, pl.unit_price as po_price,
    coalesce((select sum(s.received - s.vendor_returned) from inventory_summary s where s.po_line_id = pl.id), 0) as received_qty,
    coalesce((select sum(il.qty) from invoice_lines il join invoices i on i.id = il.invoice_id where il.po_line_id = pl.id), 0) as invoiced_qty,
    (select max(il.unit_price) from invoice_lines il where il.po_line_id = pl.id) as invoiced_price, pl.material_type,
    coalesce((select sum(il.qty) from invoice_lines il join invoices i on i.id = il.invoice_id where il.po_line_id = pl.id), 0) - coalesce((select sum(s.received - s.vendor_returned) from inventory_summary s where s.po_line_id = pl.id), 0) as invoiced_ahead
  from po_lines_r pl join po o on o.id = pl.po_id left join vendors v on v.id = o.vendor_id where not pl.deleted;

-- Lines in stock per warehouse, and the inventory in four numbers.
create or replace view public.v_wh_lines with (security_invoker = true) as
  select warehouse_id, count(*) as lines from stock_balance where qty > 0 group by warehouse_id;
create or replace view public.v_inventory_totals with (security_invoker = true) as
  select count(*) as items, count(*) filter (where in_stock > 0) as in_stock, count(*) filter (where in_stock <= 0 and received > 0) as used_up, count(*) filter (where in_stock <= 0 and received <= 0) as not_arrived from inventory_summary;
grant select on public.v_wh_lines, public.v_inventory_totals to authenticated, service_role;

-- Stock value and the value of what was used added dollars, euros and liras as if they were one currency; the A/B/C classes come from that value. Everything is in TRY now, at the latest rate.
create or replace view public.v_fx_now with (security_invoker = true) as
  select distinct on (currency) currency, rate_try from exchange_rates where rate_date <= current_date and rate_try > 0 order by currency, rate_date desc, org_id nulls last;
grant select on public.v_fx_now to authenticated, service_role;

create or replace view public.v_wh_item_lines with (security_invoker = true) as
  select i.id, i.org_id, i.description, i.unit, i.abc_override, coalesce(i.stock_code, pl.stock_code) as stock_code, wh_item_key(coalesce(i.stock_code, pl.stock_code), i.description) as item_key,
    coalesce(ip.unit_price, pl.unit_price) as unit_price,
    (coalesce(pl.material_type, 'permanent') not in ('consumable', 'service') and (i.project_id is not null or pl.mr_line_id is not null)) as reserved,
    coalesce(ip.unit_price, pl.unit_price) * coalesce(x.rate_try, 1) as unit_try
  from inventory_items i left join private.inventory_item_price ip on ip.id = i.id left join po_lines_r pl on pl.id = i.po_line_id left join v_fx_now x on x.currency = i.currency;

create or replace view public.v_wh_consumption with (security_invoker = true) as
  select i.org_id, m.warehouse_id, i.id as inventory_item_id, coalesce(i.stock_code, pl.stock_code) as stock_code, i.description, wh_item_key(coalesce(i.stock_code, pl.stock_code), i.description) as item_key,
    d.doc_date, -m.qty as qty, -m.qty * coalesce(ip.unit_price, pl.unit_price, 0) * coalesce(x.rate_try, 1) as value
  from stock_moves m join stock_docs d on d.id = m.doc_id join inventory_items i on i.id = m.inventory_item_id
  left join private.inventory_item_price ip on ip.id = i.id left join po_lines_r pl on pl.id = i.po_line_id left join v_fx_now x on x.currency = i.currency
  where d.doc_type = 'withdrawal' and stock_doc_final(d.doc_type, d.status) and m.qty < 0;

do $$
declare d text := pg_get_viewdef('public.v_wh_stock_health'::regclass); n text := replace(d, 'COALESCE(l.unit_price, (0)::numeric)', 'COALESCE(l.unit_try, (0)::numeric)');
begin
  if n = d and position('l.unit_try' in d) = 0 then raise exception 'v_wh_stock_health could not be changed'; end if;
  execute 'create or replace view public.v_wh_stock_health with (security_invoker = true) as ' || n;
end $$;

-- The minimum stock page looked through all issues and receipts again for every rule and every week. With some 500 rules that never finished in time, and the page came without its suggestions.
-- Now each list is read once and handed to the rules that mean it. The figures are the same, apart from the unit cost, which is in TRY as well.
create or replace view public.v_min_stock_usage with (security_invoker = true) as
with issued as materialized (                         -- the last 13 weeks per place, item and week; a date still to come has no week
  select warehouse_id, stock_code, lower(description) as words, case when doc_date <= current_date then (current_date - doc_date) / 7 end as week, sum(qty) as qty
    from v_wh_consumption where doc_date > current_date - 91 group by 1, 2, 3, 4
), came as materialized (                             -- final receipts: the price, and for the last two years the days since the order
  select d.id as doc_id, d.doc_date, d.created_at, coalesce(i.stock_code, pl.stock_code) as stock_code, lower(i.description) as words, coalesce(i.unit_price, pl.unit_price) * coalesce(x.rate_try, 1) as price,
    case when d.doc_date > current_date - 730 then greatest(d.doc_date - o.created_at::date, 0) end as days
    from stock_docs d join stock_moves m on m.doc_id = d.id join inventory_items_r i on i.id = m.inventory_item_id left join po o on o.id = i.po_id left join po_lines_r pl on pl.id = i.po_line_id left join v_fx_now x on x.currency = i.currency
   where d.doc_type = 'receipt' and stock_doc_final(d.doc_type, d.status)
), bought as materialized (
  select pl.stock_code, lower(pl.description) as words, pl.unit_price * coalesce(x.rate_try, 1) as price, o.created_at from po_lines_r pl join po o on o.id = pl.po_id left join v_fx_now x on x.currency = o.currency
   where not pl.deleted and pl.unit_price > 0 and o.status in ('approved', 'closed')
), goods as materialized (select stock_code, words from issued union select stock_code, words from came union select stock_code, words from bought
), means as materialized (                            -- what a rule means: its stock code, or without one its words in the description
  select r.id, r.warehouse_id, g.stock_code, g.words from min_stock r join goods g on g.stock_code = r.stock_code
  union all select r.id, r.warehouse_id, g.stock_code, g.words from min_stock r join goods g on strpos(g.words, lower(r.description)) > 0 where r.stock_code is null
), weeks as materialized (
  select k.id, x.week, sum(x.qty) as qty from means k join issued x on x.warehouse_id = k.warehouse_id and x.words = k.words and x.stock_code is not distinct from k.stock_code group by 1, 2
), used as (select id, sum(qty) as qty from weeks group by id
), spread as (select r.id, stddev_samp(coalesce(w.qty, 0)) as sd_week from min_stock r cross join generate_series(0, 12) g left join weeks w on w.id = r.id and w.week = g group by r.id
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
from min_stock r left join wh_stock_settings s on s.org_id = r.org_id
left join v_wh_abc a on a.org_id is not distinct from r.org_id and a.item_key = wh_item_key(r.stock_code, r.description)
left join used u on u.id = r.id left join spread d on d.id = r.id left join waited w on w.id = r.id left join paid p on p.id = r.id left join ordered o on o.id = r.id;

-- Runs on every page. The right to read a channel was asked again for every new message; now once per channel, with the same rule as msg_can_read.
create or replace function public.msg_unread() returns bigint
language sql stable security definer set search_path = public as $$
  with ch as materialized (
    select c.id, coalesce(r.read_at, now() - interval '2 days') as since from msg_channels c left join msg_reads r on r.channel_id = c.id and r.user_id = (select auth.uid())
     where c.org_id = (select current_org()) and (select is_org_member(current_org()))
       and (c.kind <> 'direct' or c.created_by = (select auth.uid()) or exists (select 1 from msg_members x where x.channel_id = c.id and x.user_id = (select auth.uid()))))
  select (select count(*) from ch join msg_messages m on m.channel_id = ch.id and m.created_at > ch.since where m.created_at <= now() and m.author_user_id is distinct from (select auth.uid()))
    + (select coalesce(sum(unread), 0)::bigint from tm_card_chats(30)) $$;

-- The same list of card conversations; who is asking is looked up once instead of for every card.
create or replace function public.tm_card_chats(p_limit int default 30) returns table (
  id uuid, key text, title text, last_at timestamptz, last_body text, last_author uuid, unread bigint)
language sql stable security definer set search_path = public as $$
  with ids as (                                       -- small sets first
    select id from tm_items where assignee_id = (select auth.uid()) or reporter_id = (select auth.uid()) or related_ids @> array[(select auth.uid())]
    union select item_id from tm_item_assignees where user_id = (select auth.uid())
    union select item_id from tm_watchers where user_id = (select auth.uid())
    union select item_id from tm_comments where author_id = (select auth.uid())
  ), talked as materialized (select c.item_id, max(c.created_at) as last from ids join tm_comments c on c.item_id = ids.id group by c.item_id
  ), mine as materialized (                           -- newest first: the visibility rule runs only until the list is full
    select (t.i).id, (t.i).key, (t.i).title from (
      select i, talked.last from talked join tm_items i on i.id = talked.item_id where i.org_id = (select current_org()) and i.archived_at is null order by talked.last desc, i.id offset 0) t
    where (select is_active()) and tm_can_see(t.i) limit least(greatest(coalesce(p_limit, 30), 1), 200))
  select m.id, m.key, m.title, l.created_at, l.body, l.author_id,
    (select count(*) from tm_comments c where c.item_id = m.id and c.author_id is distinct from (select auth.uid()) and c.created_at > coalesce(r.read_at, now() - interval '2 days'))
  from mine m
  join lateral (select c.created_at, c.body, c.author_id from tm_comments c where c.item_id = m.id order by c.created_at desc limit 1) l on true
  left join tm_comment_reads r on r.item_id = m.id and r.user_id = (select auth.uid())
  order by l.created_at desc, m.id $$;

-- The list of people to hand an item to: people of the same name stand in a fixed order, so the list can be read in pages.
create or replace function public.hr_employee_picker() returns table (id uuid, reg_no text, name text)
language sql stable security definer set search_path = public as $$
  select e.id, e.reg_no, e.first_name || ' ' || e.last_name from hr_employees e
  where e.org_id = current_org() and (e.end_date is null or e.end_date >= current_date)
    and (has_perm(current_org(), 'hr.employees.view') or has_perm(current_org(), 'it.assets.change') or has_perm(current_org(), 'it.assets.create'))
  order by e.last_name, e.first_name, e.id $$;

insert into ops.schema_versions(version) values ('0153_light_reads') on conflict do nothing;

-- The organisation chart counted the open coordination cards and meeting actions of the old lists. All of these are cards in Task Management now, so it counts those: open, and past their due date.
do $$
declare d text := pg_get_functiondef('public.org_module_counts'::regproc); a int := position('  select g.project_id, ''gorev''' in d); z int := position('  select g.project_id, ''hse''' in d);
begin
  if position('tm_items' in d) > 0 then return; end if;
  if a = 0 or z < a then raise exception 'org_module_counts could not be changed'; end if;
  execute left(d, a - 1) || $q$  select g.project_id, 'gorev', v.pos, v.label, v.n
  from (select s.project_id, count(*) as n3, count(*) filter (where i.due_date < current_date) as n4 from public.tm_items i join public.tm_spaces s on s.id = i.space_id
         where s.project_id is not null and i.resolved_at is null and i.archived_at is null group by s.project_id) g
  cross join lateral (values (3, 'Açık görev', g.n3), (4, 'Geciken görev', g.n4)) v(pos, label, n) where v.n > 0
  union all
$q$ || substr(d, z);
end $$;
