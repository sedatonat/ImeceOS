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
