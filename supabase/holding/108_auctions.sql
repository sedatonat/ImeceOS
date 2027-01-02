-- İmece Holding: invitations, talks and auctions of the past half year, and auctions that run by themselves from now on.
-- Needs 0189, 0190 and ../demo_daily_feed.sql (functions demo_feed.desk, invites, talks, auction_new, auction_past, auction_plan, auction_award, bidding).
-- The firms are the demo vendors (vendors.sample): no e-mail goes to them, and their names stand nowhere in this file. Nothing bad is said about any of them: every auction ends with an order, the others were simply higher.
-- Each part can be run again. The portal has been open since 2026-07-01.

-- 0. The daily flow turned the total of a quote in foreign money into that money twice (about 35 times too low). The total is the sum of its lines again.
begin;
set local session_replication_role = replica;
update rfq_vendors v set quote_total = rfq_vendor_total(v.rfq_id, v.vendor_id) from rfq r where r.id = v.rfq_id and demo_feed.ours(r.created_by) and v.currency <> 'TRY' and v.quote_total > 0 and rfq_vendor_total(v.rfq_id, v.vendor_id) > v.quote_total * 5;
commit;

-- 1. A desk for every sample firm, and how far the firms came in the requests of the team.
begin;
update vendors set sample = true, scored = false where status_reason = 'Demo: kayıtlar kurgusaldır' and not (sample and not scored);      -- also the firms the daily flow took in later
select count(demo_feed.desk(id)) from vendors where sample and status in ('active', 'approved');
select demo_feed.invites('2026-07-01', now());
select demo_feed.talks('2026-07-01', now());
commit;

-- 2. Five auctions a week on requests that already have an order: the firm with the order won, at the price of the order. The prices that stood in the request become the last ones; the first ones were a few per cent higher.
begin;
set local session_replication_role = replica;
create temp table pick on commit drop as
  select * from (
    select r.id as rfq_id, r.org_id, o.id as po_id, o.vendor_id, o.created_at as ordered, x.total, row_number() over (partition by date_trunc('week', o.created_at) order by x.total * case x.cur when 'TRY' then 1 else 40 end desc, r.id) as nr
      from rfq r join po o on o.rfq_id = r.id and o.status not in ('cancelled', 'draft')
      cross join lateral (select count(*) as n, min(v.currency) as cur, count(distinct v.currency) as curs, min(v.quote_total) as total, bool_and(f.sample) as ours from rfq_vendors v join vendors f on f.id = v.vendor_id where v.rfq_id = r.id and v.status = 'quoted') x
     where r.status = 'awarded' and r.created_at >= '2026-07-01' and demo_feed.ours(r.created_by) and x.n >= 3 and x.curs = 1 and x.ours and not exists (select 1 from rfq_auctions a where a.rfq_id = r.id)
       and (select count(*) from po z where z.rfq_id = r.id and z.status <> 'cancelled') = 1
       and (select count(distinct q.round) from rfq_quotes q where q.rfq_id = r.id) = 1
       and (select vendor_id from rfq_vendors v where v.rfq_id = r.id and v.status = 'quoted' order by v.quote_total, v.vendor_id limit 1) = o.vendor_id
       and not exists (select 1 from rfq_lines l join rfq_vendors v on v.rfq_id = l.rfq_id and v.status = 'quoted' where l.rfq_id = r.id and not exists (select 1 from rfq_quotes q where q.rfq_line_id = l.id and q.vendor_id = v.vendor_id and q.unit_price > 0))
       and not exists (select 1 from rfq_lines l join rfq_quotes q on q.rfq_line_id = l.id and q.vendor_id = o.vendor_id join po_lines p on p.po_id = o.id and p.mr_line_id = l.mr_line_id where l.rfq_id = r.id and abs(p.unit_price - q.unit_price) > 0.01)
       and (o.created_at at time zone 'Europe/Istanbul')::date > (select max(q.created_at at time zone 'Europe/Istanbul')::date from rfq_quotes q where q.rfq_id = r.id)) y
   where nr <= 5 - (select count(*) from po e where e.bidding_type = 'e_auction' and date_trunc('week', e.created_at) = date_trunc('week', y.ordered));      -- a second run adds nothing
create temp table last_price on commit drop as select p.rfq_id, jsonb_object_agg(q.rfq_line_id, q.unit_price) as units from pick p join rfq_quotes q on q.rfq_id = p.rfq_id and q.vendor_id = p.vendor_id group by 1;
update rfq_quotes q set unit_price = round(q.unit_price * (104 + demo_feed.pct(q.rfq_id::text || q.vendor_id || 'ilk') % 9) / 100.0, 4) from pick p where p.rfq_id = q.rfq_id;
update rfq_vendors v set quote_total = (select round(sum(q.unit_price * l.qty), 2) from rfq_quotes q join rfq_lines l on l.id = q.rfq_line_id where q.rfq_id = v.rfq_id and q.vendor_id = v.vendor_id) from pick p where p.rfq_id = v.rfq_id and v.status = 'quoted';
do $do$ declare x record; a uuid; d date; begin
  for x in select p.*, l.units, row_number() over (order by p.ordered) as k from pick p join last_price l on l.rfq_id = p.rfq_id order by p.ordered loop
    d := (x.ordered at time zone 'Europe/Istanbul')::date - 1;
    while extract(isodow from d) > 5 loop d := d - 1; end loop;
    a := demo_feed.auction_new(x.rfq_id, (d + (array['10:00', '11:15', '13:30', '14:45', '16:00'])[1 + x.k % 5]::time) at time zone 'Europe/Istanbul');
    if a is null then raise exception 'no auction for request %', x.rfq_id; end if;
    perform demo_feed.auction_past(a, x.vendor_id, x.units);
    perform demo_feed.auction_award(x.rfq_id, x.ordered);
  end loop;
end $do$;
update rfq_vendors v set quote_total = (select round(sum(q.unit_price * l.qty), 2) from rfq_quotes q join rfq_lines l on l.id = q.rfq_line_id where q.rfq_id = v.rfq_id and q.vendor_id = v.vendor_id and q.round = a.result_round) from rfq_auctions a join pick p on p.rfq_id = a.rfq_id where v.rfq_id = a.rfq_id and v.status = 'quoted';
update po o set bidding_type = 'e_auction' from pick p where o.id = p.po_id;
commit;

-- 3. What the team decided has also been told to the firms.
begin;
set local session_replication_role = replica;
update rfq r set results_sent_at = greatest(coalesce((select min(o.created_at) from po o where o.rfq_id = r.id and o.status not in ('cancelled', 'draft')), r.created_at + interval '14 days'), (select max(q.created_at) from rfq_quotes q where q.rfq_id = r.id))
 where r.status in ('awarded', 'closed') and r.results_sent_at is null and demo_feed.ours(r.created_by);
commit;

-- 4. Requests that wait for a decision go on as an auction on the next working day, so that there is one to look at.
do $do$ declare f record; d date; n int := 0; begin
  for f in select distinct on (w.rfq_id) w.id, w.rfq_id from demo_feed.flow w where w.stage = 'award' and w.rfq_id is not null and not exists (select 1 from rfq_auctions a where a.rfq_id = w.rfq_id) order by w.rfq_id loop
    exit when n >= 5;
    d := demo_feed.auction_plan((now() at time zone 'Europe/Istanbul')::date, f.rfq_id);
    if d is not null then update demo_feed.flow set due = d + 1 where rfq_id = f.rfq_id and stage = 'award'; n := n + 1; end if;
  end loop;
end $do$;
