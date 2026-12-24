-- Stock counts were opened, counted and approved by one account, so nobody could approve what waited, and the December counts had no lines.
-- Now the storekeeper opens and counts, cost control approves. Needs the daily flow (demo_feed.counts); safe to run again.
set local session_replication_role = replica;
update cycle_counts set created_by = demo_feed.who('INS-DP1'), submitted_by = case when submitted_by is not null then demo_feed.who('INS-DP1') end, approved_by = case when approved_by is not null then demo_feed.who('PL-02') end
 where created_by = demo_feed.owner() and warehouse_id in (select id from warehouses where code like 'AH-%');
update cycle_counts set status = 'closed', approved_by = demo_feed.who('PL-02'), approved_at = count_date + 3 + time '08:20' where status = 'counted' and count_date < date '2026-12-01' and number like 'CC-%';
-- two counts of the daily flow stood in a state the screen does not know
update cycle_counts c set status = 'open', number = 'CC-' || right(w.code, 2) || '-7' from warehouses w where w.id = c.warehouse_id and c.status = 'draft' and c.number like 'DF-%';
update cycle_counts set count_date = date '2026-12-22' where status = 'open' and number like 'CC-%' and count_date < date '2026-12-22';
set local session_replication_role = origin;
select demo_feed.count_lines(c.id) from cycle_counts c where c.status = 'open' and c.number like 'CC-%' and not exists (select 1 from cycle_count_items i where i.count_id = c.id);
select demo_feed.counts(date '2026-12-24');
select status, count(*) as counts, count(*) filter (where created_by = demo_feed.owner()) as on_the_owner, sum((select count(*) from cycle_count_items i where i.count_id = c.id)) as lines,
  sum((select count(*) from cycle_count_items i where i.count_id = c.id and i.counted_qty <> i.system_qty)) as differences from cycle_counts c group by 1 order by 1;
