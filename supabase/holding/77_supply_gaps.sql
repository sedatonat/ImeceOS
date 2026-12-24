-- 77 · Supply: what carriage cost, the days of the containers, orders that wait to be closed, material between sites, leaves for the workload page.
-- Needs 0150 and the current supabase/demo_daily_feed.sql (its functions continue this data every day). Can be run again: every part looks at what is there.
-- Part 1: delivery terms, freight and customs invoices, containers.
begin;
create function pg_temp.h(k text) returns int language sql immutable as $$ select (hashtext(k) & 2147483647) % 100 $$;
create function pg_temp.day() returns date language sql stable as $$ select coalesce((select max(run_day) from demo_feed.days), (now() at time zone 'Europe/Istanbul')::date) $$;
update voyages set origin_country = 'TR' where origin_country = 'Türkiye';
update voyages set dest_country = 'TR' where dest_country = 'Türkiye';
-- An order measured in per cent never enters a warehouse: it counts by its invoices.
update po_lines set material_type = 'service' where unit = '%' and material_type is distinct from 'service';
-- Quotes of the sites abroad were asked for in lira.
update rfq_vendors v set currency = demo_feed.mr_money(r.mr_id) from rfq r join demo_feed.log g on g.row_id = r.id and g.table_name = 'rfq' where r.id = v.rfq_id and r.status = 'open' and v.currency is distinct from demo_feed.mr_money(r.mr_id);
update rfq_quotes q set currency = demo_feed.mr_money(r.mr_id) from rfq r join demo_feed.log g on g.row_id = r.id and g.table_name = 'rfq' where r.id = q.rfq_id and r.status = 'open' and q.currency is distinct from demo_feed.mr_money(r.mr_id);

-- Who carries: what our own vehicles brought was bought ex works or free carrier; of the rest the supplier carries about half.
create temp table term on commit drop as
  select distinct on (p.id) p.id, case when g.code is not null then 'FCA' when pg_temp.h(p.id::text || 'teslim') < 38 then 'FCA' when pg_temp.h(p.id::text || 'teslim') < 46 then 'EXW' end as term
    from po p join shipments s on s.po_id = p.id left join lg_consignment c on c.shipment_code = s.scn left join lg_trip g on g.code = c.trip_code and g.freight_eur is not null
   where coalesce(p.incoterm_code, p.incoterms, '') ~ '^(CPT|DAP)' order by p.id, g.code nulls last;
update po p set incoterm_code = t.term, incoterms = t.term from term t where t.id = p.id and t.term is not null;
delete from po_change_log l using term t where l.po_id = t.id and t.term is not null and l.field in ('incoterms', 'incoterm_code') and l.new_value = t.term and l.changed_at = now();   -- these rows were written by the line above
update shipments s set incoterm_code = p.incoterm_code, incoterms = coalesce(p.incoterm_code, p.incoterms) from po p join term t on t.id = p.id where s.po_id = p.id;

-- The old invoices (seed 50) get their kind and an amount that fits the road; where the supplier carries, the "freight" was in truth unloading at the site.
create temp table old_cost on commit drop as
  select c.id, c.company like 'Demo Gümrük%' as broker, s.id as shipment, s.scn, s.status, q.ata, q.transport_mode = 'Deniz' as sea, v.origin_country as f, v.dest_country as t, p.currency as cur, p.incoterm_code in ('FCA', 'EXW') as ours, g.freight,
         pg_temp.h(s.id::text || 'navlun') as a, pg_temp.h(s.id::text || 'gumruk') as b
    from logistics_costs c join shipments s on s.id = c.shipment_id join po p on p.id = s.po_id join voyages v on v.id = s.voyage_id join consignments q on q.id = s.consignment_id
    left join lateral (select min(x.freight_eur) as freight from lg_consignment y join lg_trip x on x.code = y.trip_code where y.shipment_code = s.scn) g on true
   where c.invoice_no like 'DEMO-LOG-%' and c.invoice_type is null;
create temp table new_cost on commit drop as
  select o.id, x.kind, x.firm, x.no, x.descr, x.amount, x.cur, coalesce(x.day, pg_temp.day()) as day from old_cost o cross join lateral (
    select 'customs', 'Demo Gümrük Müşavirliği', 'GMR-' || o.scn, 'Gümrük müşavirliği', case o.t when 'IQ' then 520 when 'RU' then 640 else 410 end + o.a * 3, case when o.cur in ('USD', 'EUR') then o.cur else 'USD' end, o.ata + 2 + o.b % 3
     where o.broker and o.f <> o.t and o.status = 'at_site' and o.ata + case when o.b < 3 then 60 + o.b * 11 else 4 + o.b % 12 end <= pg_temp.day()
    union all select 'freight', case when o.sea then 'Örnek Forwarder (demo)' else 'Demo Nakliyat' end, 'NAV-' || o.scn, case when o.freight is not null and o.a >= 88 then 'Bekleme ve ek durak farkı dahil' else 'Navlun bedeli' end,
        round(case when o.freight is not null then o.freight * case when o.a < 70 then 1 when o.a < 88 then 1.03 else 1.12 end else demo_feed.road(o.f, o.t) * (0.86 + o.b * 0.003) end, 2), 'EUR', o.ata + 1 + o.a % 3
     where not o.broker and o.ours and o.status = 'at_site' and o.ata + case when o.a < 4 then 70 + o.a * 9 else 3 + o.a % 11 end <= pg_temp.day()) x(kind, firm, no, descr, amount, cur, day);
insert into new_cost   -- the paper did not come yet, or the supplier carries: the row stands for unloading and handling
  select o.id, 'other', case when o.broker then 'Demo Gümrük Müşavirliği' else 'Demo Vinç ve Elleçleme' end, 'IND-' || o.scn || case when o.broker then 'G' else '' end, case when o.broker then 'Evrak ve numune masrafı' else 'İndirme ve elleçleme' end,
         case when o.broker then 60 + o.b else 140 + o.a * 3 end, case when o.cur in ('USD', 'EUR') then o.cur else 'USD' end, coalesce(o.ata, pg_temp.day() - 3) from old_cost o where not exists (select 1 from new_cost n where n.id = o.id);
update logistics_costs c set invoice_type = n.kind, company = n.firm, invoice_no = n.no, description = n.descr, amount = n.amount, currency = n.cur, invoice_date = n.day, created_at = n.day + time '09:00', created_by = demo_feed.who('LJ-01') from new_cost n where n.id = c.id;
update cost_allocations a set amount = n.amount from new_cost n where a.cost_id = n.id;

-- The boxes: a line owns those that came by sea and some of the others; the rest belongs to the supplier. What was agreed with the lines:
update containers c set ownership = case when x.line then 'carrier' else 'shipper' end, line = case when x.line then demo_feed.line(c.id::text) end, allowance_days = case when x.line and pg_temp.h(c.id::text || 'gun') < 8 then 21 end, gate_out = null, site_on = null, emptied_on = null, export_date = null
  from (select k.id, bool_or(q.transport_mode = 'Deniz') or pg_temp.h(k.id::text || 'sahip') < case when min(coalesce(k.ata_port, pg_temp.day())) > pg_temp.day() - 35 then 85 else 35 end and min(v.dest_country) in ('IQ', 'RU') as line from containers k join voyages v on v.id = k.voyage_id left join consignments q on q.voyage_id = v.id where k.ownership = 'rented' group by k.id) x where x.id = c.id;
insert into lg_container_terms(org_id, line, country, size, free_days, steps, currency, since, note, updated_by)
  select o.id, t.line, t.country, t.size, t.free, t.steps::jsonb, t.cur, t.since::date, t.note, demo_feed.who('LJ-02') from organizations o cross join (values
    (null, 'IQ', null, 12, '[{"days":5,"rate":40},{"days":5,"rate":65},{"rate":95}]', 'USD', '2026-01-01', 'Genel tarife'),
    ('Örnek Hat (demo)', 'IQ', null, 14, '[{"days":7,"rate":45},{"days":7,"rate":75},{"rate":110}]', 'USD', '2026-02-01', 'Yıllık anlaşma, 14 gün serbest'),
    ('Numune Konteyner (demo)', 'IQ', '20', 11, '[{"days":5,"rate":35},{"rate":70}]', 'USD', '2026-02-01', '20 fitlik kutular için'),
    (null, 'RU', null, 13, '[{"days":5,"rate":50},{"days":5,"rate":80},{"rate":120}]', 'USD', '2026-01-01', 'Genel tarife'),
    (null, 'TR', null, 7, '[{"days":7,"rate":60},{"days":7,"rate":80},{"rate":110}]', 'USD', '2026-01-01', 'Genel tarife'),
    (null, 'DE', null, 7, '[{"days":5,"rate":45},{"rate":85}]', 'EUR', '2026-01-01', 'Genel tarife')) t(line, country, size, free, steps, cur, since, note)
   where o.id = (select org_id from hr_employees where position_code = 'LJ-MD' limit 1) on conflict do nothing;
-- Goods that customs kept longer had reached the port earlier.
update consignments q set ata_port = q.ata - 7 - pg_temp.h(q.id::text) % 4 from customs u where u.consignment_id = q.id and q.ata is not null and u.at_out is not null and u.at_out >= q.ata and q.ata - 7 - pg_temp.h(q.id::text) % 4 > q.atd;
update containers c set ata_port = q.ata_port from packs p join shipments s on s.id = p.shipment_id join consignments q on q.id = s.consignment_id where p.container_id = c.id and q.ata_port is not null and c.ata_port is distinct from q.ata_port;
update customs u set at_in = q.ata_port, at_out = least(greatest(u.at_out, q.ata_port + 1), q.ata - 1) from consignments q where q.id = u.consignment_id and q.ata is not null and q.ata_port is not null and u.at_out is not null and (u.at_out >= q.ata or u.at_in is distinct from q.ata_port);
commit;

-- Part 2: the daily functions bring the history up to today.
begin;
do $$ declare d date := coalesce((select max(run_day) from demo_feed.days), (now() at time zone 'Europe/Istanbul')::date); m date; begin
  perform demo_feed.boxes(d, 330);
  perform demo_feed.carriage(d, 330);
  for m in select generate_series(date '2026-03-01', date_trunc('month', d) - interval '1 month', interval '1 month')::date loop perform demo_feed.policy(m, demo_feed.office_day((m + interval '1 month')::date, 2)); end loop;
end $$;
commit;

-- Part 3: finished orders of the past are closed by their buyers; the newest ones, a few rests and the silent ones stay for the page.
begin;
do $$ declare d date := coalesce((select max(run_day) from demo_feed.days), (now() at time zone 'Europe/Istanbul')::date); r record; h int; v_why text; n int := 0; v_boss uuid := demo_feed.who('SA-MD'); begin
  perform demo_feed.act_as(v_boss);
  create temp table o on commit drop as select z.* from jsonb_to_recordset(po_close_list()) as z(id uuid, number text, project_id uuid, buyer uuid, due date, share numeric, open_lines int, unbilled int, waits boolean, open_bills int, moving int, last_on date, service boolean);
  for r in select o.buyer, array_agg(o.id) as ids from o where open_lines = 0 and unbilled = 0 and open_bills = 0 and not waits and coalesce(last_on, due) < d - 25 and demo_feed.pct(id::text || 'acik') >= 12 group by 1 loop
    perform demo_feed.act_as(coalesce(r.buyer, v_boss)); perform po_close_many(r.ids);
  end loop;
  for r in select o.*, p.is_active from o join projects p on p.id = o.project_id where open_lines > 0 and moving = 0 and not waits and open_bills = 0 and (not p.is_active or share >= 0.9 and last_on < d - 30) order by last_on, o.id loop
    n := n + 1; continue when r.is_active and n % 4 = 0;                                                         -- every fourth one is left for the page
    h := demo_feed.pct(r.id::text || 'kalan'); v_why := case when not r.is_active then 'not_needed' when h < 50 then 'measure' when h < 75 then 'vendor' when h < 90 then 'not_needed' else 'elsewhere' end;
    perform demo_feed.act_as(coalesce(r.buyer, v_boss));
    perform po_close_short(r.id, v_why, case when not r.is_active then 'Proje bitti, kesin hesap imzalandı' when v_why = 'measure' then 'Kantar farkı, saha mutabık' when v_why = 'vendor' then 'Tedarikçi kalan miktarı üretmeyeceğini yazdı' when v_why = 'not_needed' then 'Saha artık istemiyor' else 'Acil olduğu için yerel satıcıdan alındı' end);
  end loop;
  perform demo_feed.act_as(null);
end $$;
commit;

-- Part 4: material between sites: one arrived, one is on its way, one was promised, one was refused, one waits for an answer.
begin;
do $$ declare d date := coalesce((select max(run_day) from demo_feed.days), (now() at time zone 'Europe/Istanbul')::date); k record; n int := 0; v uuid; v_store uuid := demo_feed.who('INS-DP1'); v_wh uuid; begin
  if exists (select 1 from wh_asks) then return; end if;
  perform demo_feed.act_as(demo_feed.who('SA-MD'));
  create temp table w on commit drop as
    select z.*, (s.site->>'project_id')::uuid as from_id, (s.site->>'warehouse_id')::uuid as wh, (s.site->>'spare')::numeric as spare, row_number() over (partition by z.project_id order by demo_feed.pct(z.id::text), z.id) as rn
      from jsonb_to_recordset(wh_elsewhere()) as z(id uuid, who uuid, name text, unit text, qty numeric, need_on date, project_id uuid, at jsonb) cross join lateral (select q.site from jsonb_array_elements(z.at) q(site) limit 1) s
     where (s.site->>'spare')::numeric >= z.qty and (select country from projects where id = z.project_id) = (select country from projects where id = (s.site->>'project_id')::uuid);
  for k in select distinct on (name) * from w where rn <= 3 order by name, id loop
    n := n + 1; exit when n > 5;
    perform demo_feed.act_as(coalesce(k.who, demo_feed.who('SA-01')));
    v := wh_ask(jsonb_build_object('line', k.id, 'from', k.from_id, 'warehouse', k.wh, 'qty', k.qty, 'needed_on', greatest(k.need_on, d + 7), 'note', 'Yeni sipariş vermeden önce soruyoruz, sizde fazla görünüyor.'));
    update wh_asks set asked_at = d - (array[9, 6, 3, 4, 0])[n] + time '07:40' where id = v;
    continue when n = 5;
    perform demo_feed.act_as(v_store);
    if n = 4 then perform wh_ask_answer(v, false, null, null, 'Ocak programında bizim işte kullanılacak.');
    else perform wh_ask_answer(v, true, case when n = 3 then ceil(k.qty * 0.7) else k.qty end, d - (array[7, 3, -2])[n], case when n = 3 and ceil(k.qty * 0.7) < k.qty then 'Kalanı bizde kullanılacak.' end); end if;
    update wh_asks set answered_at = d - (array[8, 5, 2, 3])[n] + time '08:30' where id = v;
    continue when n > 2;
    set local role authenticated; perform wh_ask_send(v, d - (array[7, 3])[n]); set local role none;
    if n = 1 then
      select s.warehouse_id into v_wh from stock_docs s where s.project_id = k.project_id and s.doc_type = 'receipt' and s.warehouse_id is not null group by 1 order by count(*) desc, 1 limit 1;
      set local role authenticated; perform decide_project_transfer((select transfer_id from wh_asks where id = v), 'accepted', v_wh, null, 'Sayıldı, eksiksiz teslim alındı.'); set local role none;
    end if;
  end loop;
  perform demo_feed.act_as(null);
end $$;
commit;

-- Part 5: approved leaves in January of people who hold cards, so that the workload page shows who is away.
begin;
insert into hr_leaves(id, org_id, employee_id, kind, start_date, end_date, days, status, note, decided_by, decided_at, created_at)
  select md5('77-izin-' || x.code)::uuid, e.org_id, e.id, 'annual', x.a::date, x.b::date, x.n, 'approved', x.note, demo_feed.who('IK-MD'), timestamptz '2026-12-21 10:00+03', timestamptz '2026-12-18 09:00+03'
    from (values ('SA-02', '2027-01-04', '2027-01-08', 5, 'Yıllık izin'), ('MT-02', '2027-01-11', '2027-01-15', 5, 'Yıllık izin'), ('SA-01', '2027-01-07', '2027-01-08', 2, 'Yıllık izin'), ('MT-01', '2026-12-28', '2026-12-31', 4, 'Yıl sonu izni')) x(code, a, b, n, note)
    join hr_employees e on e.position_code = x.code
   where not exists (select 1 from hr_leaves l where l.employee_id = e.id and l.status in ('approved', 'pending') and l.start_date <= x.b::date and l.end_date >= x.a::date) on conflict do nothing;
commit;
