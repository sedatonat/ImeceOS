-- Daily demo flow. Demo installations only, NOT a migration.
-- Purchasing chain, site, equipment, planning, documents, engineering, quality, HSE, logistics and vehicles,
-- shops and cranes, scaffolds, changed drawings, land and neighbours, occupancy permits, customs permits of machines, warehouse, finance, accounting, bank, taxes, cheques, property, suppliers, goods that go back, material at the subcontractors, fuel, e-documents (simulated, nothing is transmitted), exchange rates, payroll, HR, IT, tasks, meetings, tenders.
-- One day: select demo_feed.step();  Inserts are listed in demo_feed.log, failures in demo_feed.errors.
-- Sundays and public holidays: only vehicles move. Month-end runs happen on the first office day.

create schema if not exists demo_feed;
revoke all on schema demo_feed from public, anon, authenticated;
create table if not exists demo_feed.log (run_day date not null, project_id uuid, table_name text not null, row_id uuid not null, created_at timestamptz not null default now());
create table if not exists demo_feed.errors (run_day date not null, project_id uuid, table_name text not null, message text, created_at timestamptz not null default now());

create table if not exists demo_feed.days (run_day date primary key);
create table if not exists demo_feed.flow (
  id uuid primary key default gen_random_uuid(), project_id uuid not null, kind text not null, stage text not null, due date not null,
  mr_id uuid, rfq_id uuid, po_id uuid, shipment_id uuid, doc_id uuid, insp_id uuid, invoice_id uuid, share numeric not null default 1, part int not null default 1);
alter table demo_feed.flow add column if not exists inbox_id uuid, add column if not exists tries int not null default 0;
alter table demo_feed.flow add column if not exists vendor_id uuid;                                                    -- a firm that won a part of an auction and gets an order of its own
alter table demo_feed.flow add column if not exists grp uuid, add column if not exists ask_on date;      -- several sites that wait for one price request
create index if not exists flow_due on demo_feed.flow(project_id, due);
create index if not exists log_row on demo_feed.log(row_id);
set check_function_bodies = off;

-- Older records that nobody moves: requisitions and orders waiting for approval, invoices waiting for a decision.
CREATE OR REPLACE FUNCTION demo_feed.adopt(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  insert into demo_feed.flow(project_id, kind, stage, due, mr_id)
    select m.project_id, 'buy', 'mr_approval', p_day + demo_feed.pct(m.id::text) % 10, m.id from mr m
     where m.status = 'waiting' and exists (select 1 from mr_approvals a where a.mr_id = m.id and a.decision = 'waiting')
       and exists (select 1 from mr_lines l where l.mr_id = m.id)
       and not exists (select 1 from mr_lines l where l.mr_id = m.id and (l.est_unit_price is null or l.qty <= 0 or coalesce(l.deleted, false)))
       and not exists (select 1 from rfq r where r.mr_id = m.id) and not exists (select 1 from demo_feed.flow f where f.mr_id = m.id);
  insert into demo_feed.flow(project_id, kind, stage, due, mr_id, po_id)
    select o.project_id, 'buy', 'po_approval', p_day + demo_feed.pct(o.id::text) % 4, null, o.id from po o
     where o.status = 'waiting' and coalesce(o.po_type, '') <> 'SC' and exists (select 1 from po_approvals a where a.po_id = o.id and a.decision = 'waiting')
       and exists (select 1 from po_lines l where l.po_id = o.id) and not exists (select 1 from demo_feed.flow f where f.po_id = o.id);
  insert into demo_feed.flow(project_id, kind, stage, due, po_id, invoice_id)
    select v.project_id, 'dlv', 'approve_invoice', p_day + demo_feed.pct(v.id::text) % 10, v.po_id, v.id from invoices v
     where v.status = 'received' and v.po_id is not null and exists (select 1 from invoice_lines il where il.invoice_id = v.id)
       and not exists (select 1 from demo_feed.flow f where f.invoice_id = v.id)
       and not exists (select 1 from invoice_lines il where il.invoice_id = v.id and il.qty > (
             select coalesce(sum(m.qty), 0) from inventory_items ii join stock_moves m on m.inventory_item_id = ii.id join stock_docs d on d.id = m.doc_id
              where ii.po_line_id = il.po_line_id and d.doc_type = 'receipt' and d.status = 'approved') + 0.001);
end $function$
;

-- The person who decides for a role: the one of the project's own company first, buyers in turn.
CREATE OR REPLACE FUNCTION demo_feed.holder(p_role text, p_project uuid, p_key text)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select r.user_id from user_roles r join hr_employees e on e.user_id = r.user_id left join projects p on p.id = p_project where r.role_name = p_role
   order by (e.unit_id is not distinct from p.unit_id) desc, case when p_role in ('budget_owner', 'project_manager') then (e.position_code like 'INS%')::int else demo_feed.pct(p_key || e.position_code) end desc limit 1 $function$
;

-- The next person signs, sometimes two on the same day. True when nobody is left.
CREATE OR REPLACE FUNCTION demo_feed.sign(p_table text, p_col text, p_id uuid, p_project uuid, p_day date, p_all boolean default false)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v uuid; n int := 0;
begin
  loop
    execute format('select id from public.%I where %I = $1 and decision = ''waiting'' order by step limit 1', p_table, p_col) into v using p_id;
    if v is null then return true; end if;
    if n >= (case when p_all then 99 when demo_feed.pct(p_id::text || p_day) < 40 then 2 else 1 end) then return false; end if;
    execute format('update public.%I set decision = ''approved'', decided_at = $2, approver = coalesce(demo_feed.holder(role_name, $3, $4), approver) where id = $1', p_table)
      using v, p_day + time '04:00' + make_interval(mins => demo_feed.pct(v::text) / 2), p_project, p_id::text;
    n := n + 1;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.mr_money(p_mr uuid)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select coalesce((select l.currency from mr_lines l where l.mr_id = p_mr and l.currency is not null order by l.item_no limit 1), 'TRY') $function$
;
CREATE OR REPLACE FUNCTION demo_feed.advance(p_day date, f demo_feed.flow)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare m mr%rowtype; o po%rowtype; t po%rowtype; v record; l record; bid record; i int; v_id uuid; v_doc uuid; v_wh uuid; v_loc uuid;
        v_net numeric := 0; v_qty numeric; v_key text := f.id::text; v_no text; v_leave date;
begin
  v_no := 'DF-' || to_char(p_day, 'YYMMDD') || '-' || substr(replace(f.id::text, '-', ''), 1, 6);
  if f.mr_id is not null then select * into m from mr where id = f.mr_id; end if;
  if f.po_id is not null then select * into o from po where id = f.po_id; end if;
  if f.stage = 'mr_approval' then
    if demo_feed.pct(f.mr_id::text || 'no') < 4 and exists (select 1 from mr_approvals where mr_id = f.mr_id and role_name = 'cost_control' and decision = 'waiting') then
      update mr_approvals set decision = 'declined', decided_at = p_day + time '04:30', approver = demo_feed.holder('cost_control', f.project_id, f.mr_id::text), remarks = 'Bu kalem için bütçe kalmadı. Miktarı düşürüp yeniden gönderin.' where mr_id = f.mr_id and role_name = 'cost_control' and decision = 'waiting';
      update mr set status = 'declined', updated_at = p_day where id = f.mr_id;
      delete from demo_feed.flow where id = f.id;
      return;
    end if;
    if not demo_feed.sign('mr_approvals', 'mr_id', f.mr_id, f.project_id, p_day) then
      update demo_feed.flow set due = p_day + 1 where id = f.id;
      return;
    end if;
    update mr set status = 'approved', issued_once = true, updated_at = p_day where id = f.mr_id;
    update demo_feed.flow set stage = 'rfq', due = greatest(p_day + 1, coalesce(f.ask_on, p_day + 1)) where id = f.id;
  elsif f.stage = 'rfq' then
    -- somebody has asked for these prices by hand in the meantime: the purchase leaves the play and goes on with that person
    delete from demo_feed.flow y where (y.id = f.id or y.grp = f.grp and y.stage = 'rfq') and exists (select 1 from rfq_lines k join mr_lines c on c.id = k.mr_line_id join rfq q on q.id = k.rfq_id and q.status = 'open' where c.mr_id = y.mr_id);
    if not exists (select 1 from demo_feed.flow y where y.id = f.id) then return; end if;
    if f.grp is not null then
      if demo_feed.ask_together(p_day, f.grp) then return; end if;
      update demo_feed.flow set grp = null, ask_on = null where id = f.id;                             -- it came too late for the others and goes alone
    end if;
    v_id := demo_feed.ins(p_day, f.project_id, 'rfq', jsonb_build_object('mr_id', f.mr_id, 'project_id', f.project_id, 'org_id', m.org_id, 'number', v_no || '-RFQ',
       'title', m.title, 'status', 'open', 'category_code', m.category_code, 'due_date', p_day + 5, 'buyer', m.originator, 'created_by', m.originator));
    for l in select * from mr_lines where mr_id = f.mr_id order by item_no loop
      perform demo_feed.ins(p_day, f.project_id, 'rfq_lines', jsonb_build_object('rfq_id', v_id, 'mr_line_id', l.id, 'item_no', l.item_no, 'description', l.description, 'qty', l.qty, 'unit', l.unit, 'org_id', l.org_id, 'mr_line_rev', l.rev));
    end loop;
    for v in select x.vendor_id from (
               select p.vendor_id, min(case when p.commodity = m.commodity then 0 when p.project_id = f.project_id then 1 else 2 end) rnk
                 from po p where p.org_id = m.org_id and p.vendor_id is not null group by 1) x
              order by x.rnk, demo_feed.pct(x.vendor_id::text || v_id::text) limit 4 loop
      insert into rfq_vendors (rfq_id, vendor_id, status, currency, invited_at, org_id) values (v_id, v.vendor_id, 'invited', demo_feed.mr_money(f.mr_id), p_day, m.org_id);
    end loop;
    update demo_feed.flow set stage = 'quotes', due = p_day + 2 + demo_feed.pct(v_key || 'q') % 4, rfq_id = v_id where id = f.id;
  elsif f.stage = 'quotes' then
    if f.grp is not null and exists (select 1 from rfq_quotes where rfq_id = f.rfq_id) then update demo_feed.flow set stage = 'award', due = p_day + 1 where id = f.id; return; end if;     -- the offers for all sites are in
    i := 0;
    for v in select vendor_id from rfq_vendors where rfq_id = f.rfq_id order by demo_feed.pct(vendor_id::text || f.rfq_id::text || 'd') loop
      i := i + 1;
      if i > 1 and demo_feed.pct(v.vendor_id::text || f.rfq_id::text || 'x') < 15 then
        update rfq_vendors set status = 'declined', no_bid_reason = 'no_capacity' where rfq_id = f.rfq_id and vendor_id = v.vendor_id;
      else
        for l in select r.id, r.org_id, case when f.grp is null then r.id::text else coalesce(r.stock_code, r.id::text) end as same, case when f.grp is null then ml.est_unit_price else min(ml.est_unit_price) over (partition by r.stock_code) * 0.97 end as est_unit_price from rfq_lines r join mr_lines ml on ml.id = r.mr_line_id where r.rfq_id = f.rfq_id loop
          perform demo_feed.ins(p_day, f.project_id, 'rfq_quotes', jsonb_build_object('rfq_id', f.rfq_id, 'rfq_line_id', l.id, 'vendor_id', v.vendor_id,
             'unit_price', round(l.est_unit_price * (85 + demo_feed.pct(v.vendor_id::text || l.same) % 31) / 100.0, 2), 'currency', demo_feed.mr_money(f.mr_id), 'lead_days', 7 + demo_feed.pct(v.vendor_id::text) % 24, 'compliant', true, 'round', 1, 'org_id', l.org_id));
        end loop;
        update rfq_vendors set status = 'quoted', currency = demo_feed.mr_money(f.mr_id), lead_days = 7 + demo_feed.pct(v.vendor_id::text) % 24,
           quote_total = (select round(sum(q.unit_price * r.qty), 2) from rfq_quotes q join rfq_lines r on r.id = q.rfq_line_id where q.rfq_id = f.rfq_id and q.vendor_id = v.vendor_id)
         where rfq_id = f.rfq_id and vendor_id = v.vendor_id;
      end if;
    end loop;
    update demo_feed.flow set stage = 'award', due = coalesce(demo_feed.auction_plan(p_day, f.rfq_id) + 1, p_day + 1 + demo_feed.pct(v_key || 'w') % 2) where id = f.id;
  elsif f.stage = 'award' then
    -- an auction decides: first it has to be over, and its winner gets the order
    select a.id, a.status, i.winner_id into bid from rfq_auctions a join rfq_auction_items i on i.auction_id = a.id where a.rfq_id = f.rfq_id and a.status <> 'cancelled' and a.given_up_at is null order by a.no desc, i.no limit 1;
    if bid.status <> 'ended' then update demo_feed.flow set due = p_day + 1 where id = f.id; return; end if;
    -- several firms share the result: the first one is ordered from here, every other one gets a file of its own
    if f.vendor_id is null then
      select w.vendor_id into f.vendor_id from demo_feed.auction_won(f.rfq_id, case when f.grp is not null then f.mr_id end) w group by 1 order by sum(w.qty) desc, 1 limit 1;
      insert into demo_feed.flow(project_id, kind, stage, due, mr_id, rfq_id, grp, vendor_id) select f.project_id, f.kind, 'award', p_day, f.mr_id, f.rfq_id, f.grp, w.vendor_id
        from demo_feed.auction_won(f.rfq_id, case when f.grp is not null then f.mr_id end) w where w.vendor_id <> f.vendor_id group by w.vendor_id;
      i := 1;
    else i := 0; end if;
    select vendor_id, coalesce(lead_days, 14) lead into v from rfq_vendors where rfq_id = f.rfq_id and status = 'quoted' order by vendor_id is distinct from f.vendor_id, quote_total limit 1;
    select p.* into t from po p where p.project_id = f.project_id and p.blanket_id is null and not coalesce(p.is_blanket, false)
       and not exists (select 1 from demo_feed.log g where g.row_id = p.id) order by (p.commodity = m.commodity) desc, p.id limit 1;
    if v.vendor_id is null or t.id is null then raise exception 'no vendor or template order for file %', f.id; end if;
    v_id := demo_feed.ins(p_day, f.project_id, 'po', jsonb_build_object('project_id', f.project_id, 'org_id', m.org_id, 'vendor_id', v.vendor_id, 'rfq_id', f.rfq_id,
       'title', m.title, 'currency', coalesce((select max(q.currency) from rfq_quotes q where q.rfq_id = f.rfq_id), 'TRY'), 'status', 'waiting', 'opening_date', p_day, 'rev', 0, 'division', t.division, 'po_type', t.po_type, 'commodity', m.commodity,
       'incoterms', t.incoterms, 'incoterm_code', t.incoterm_code, 'incoterm_place', t.incoterm_place, 'delivery_place', t.delivery_place,
       'delivery_date', p_day + v.lead, 'created_by', m.originator, 'originator', m.originator) || case when bid.winner_id is null then '{}' else '{"bidding_type": "e_auction"}' end::jsonb);
    if bid.winner_id is not null then perform demo_feed.auction_award(f.rfq_id, p_day + time '05:00'); end if;
    -- its own part; what nobody won goes to the first firm
    for l in select r.item_no, r.description, w.qty, r.unit, r.mr_line_id, q.unit_price, ml.cost_code, ml.wps_code, ml.stock_code, ml.material_type, ml.drawing_no, r.org_id
               from rfq_lines r join lateral (select y.unit_price from rfq_quotes y where y.rfq_line_id = r.id and y.vendor_id = v.vendor_id order by y.round desc limit 1) q on true join mr_lines ml on ml.id = r.mr_line_id and (f.grp is null or ml.mr_id = f.mr_id)
                    cross join lateral (select coalesce(sum(z.qty) filter (where z.vendor_id = v.vendor_id), 0) + case when i = 1 then r.qty - coalesce(sum(z.qty), 0) else 0 end as qty from demo_feed.auction_won(f.rfq_id, null) z where z.rfq_line_id = r.id) w
              where r.rfq_id = f.rfq_id and w.qty > 0 order by r.item_no loop
      perform demo_feed.ins(p_day, f.project_id, 'po_lines', jsonb_build_object('po_id', v_id, 'mr_line_id', l.mr_line_id, 'item_no', l.item_no, 'description', l.description,
         'qty', l.qty, 'unit', l.unit, 'unit_price', l.unit_price, 'vat_pct', 20, 'cost_code', l.cost_code, 'wps_code', l.wps_code, 'stock_code', l.stock_code, 'material_type', l.material_type, 'drawing_no', l.drawing_no, 'ros_date', p_day + 45, 'org_id', l.org_id));
    end loop;
    perform demo_feed.approvals('po_approvals', 'po_id', v_id, m.org_id, array['originator', 'procurement_manager', 'cost_control', 'project_manager', 'general_manager']);
    update rfq set status = 'awarded', results_sent_at = coalesce(results_sent_at, p_day + time '05:00') where id = f.rfq_id;
    update demo_feed.flow set stage = 'po_approval', due = p_day + 1 + demo_feed.pct(v_key || 'p') % 2, po_id = v_id where id = f.id;
  elsif f.stage = 'po_approval' then
    if not demo_feed.sign('po_approvals', 'po_id', f.po_id, f.project_id, p_day) then
      update demo_feed.flow set due = p_day + 1 where id = f.id;
      return;
    end if;
    update po set status = 'approved', vendor_ack_at = p_day, vendor_ack_ref = v_no where id = f.po_id;
    perform demo_feed.ins(p_day, f.project_id, 'expediting_log', jsonb_build_object('po_id', f.po_id, 'org_id', o.org_id, 'kind', 'note', 'body', 'Tedarikçi siparişi ve termini teyit etti.', 'next_action_date', p_day + 7, 'author', o.created_by));
    -- the goods leave the vendor only as many days before the promised day as the road takes
    v_leave := greatest(p_day + 1, o.delivery_date - case when (select country from projects where id = f.project_id) = 'TR' then 3 + demo_feed.pct(o.id::text || 'road') % 4 else 8 + demo_feed.pct(o.id::text || 'road') % 6 end);
    if demo_feed.pct(o.id::text || 'split') < 25 then
      insert into demo_feed.flow(project_id, kind, stage, due, mr_id, rfq_id, po_id, share, part) values
        (f.project_id, 'dlv', 'ship', v_leave, f.mr_id, f.rfq_id, f.po_id, 0.6, 1),
        (f.project_id, 'dlv', 'ship', v_leave + 7, f.mr_id, f.rfq_id, f.po_id, 0.4, 2);
    else
      insert into demo_feed.flow(project_id, kind, stage, due, mr_id, rfq_id, po_id) values (f.project_id, 'dlv', 'ship', v_leave, f.mr_id, f.rfq_id, f.po_id);
    end if;
    delete from demo_feed.flow where id = f.id;
  elsif f.stage = 'ship' then
    v_id := demo_feed.ins(p_day, f.project_id, 'shipments', jsonb_build_object('project_id', f.project_id, 'org_id', o.org_id, 'po_id', o.id, 'vendor_id', o.vendor_id,
       'scn', v_no || '-' || f.part, 'description', o.title || ' · ' || o.number, 'status', 'on_way', 'incoterms', o.incoterms, 'incoterm_code', o.incoterm_code, 'gross_weight', round((5200 + demo_feed.pct(o.id::text || 'kg') * 170) * f.share)));
    update demo_feed.flow set stage = 'arrive', shipment_id = v_id,
       due = greatest(p_day + case when (select country from projects where id = f.project_id) = 'TR' then 3 else 7 end, o.delivery_date + 7 * (f.part - 1) + case when demo_feed.pct(o.id::text || 'late') < 15 then 7 else 0 end) where id = f.id;
  elsif f.stage = 'arrive' then
    select d.warehouse_id into v_wh from stock_docs d where d.project_id = f.project_id and d.doc_type = 'receipt' and d.warehouse_id is not null order by d.id limit 1;
    if v_wh is null then raise exception 'no warehouse for project'; end if;
    select mv.location_id into v_loc from stock_moves mv where mv.warehouse_id = v_wh and mv.location_id is not null and not exists (select 1 from liquid_tanks tank where tank.location_id = mv.location_id) order by mv.id limit 1;
    update shipments set status = 'at_site' where id = f.shipment_id;
    v_doc := demo_feed.ins(p_day, f.project_id, 'stock_docs', jsonb_build_object('doc_type', 'receipt', 'number', v_no || '-GR', 'project_id', f.project_id, 'org_id', o.org_id,
       'doc_date', p_day, 'warehouse_id', v_wh, 'shipment_id', f.shipment_id, 'vendor_id', o.vendor_id, 'status', 'waiting', 'created_by', o.created_by));
    for l in select ii.id, ii.qty from inventory_items ii where ii.po_id = o.id order by ii.order_no loop
      v_qty := case when f.share = 1 then l.qty when f.part = 1 then round(l.qty * 0.6, 3) else l.qty - round(l.qty * 0.6, 3) end;
      continue when v_qty <= 0;
      perform demo_feed.ins(p_day, f.project_id, 'stock_moves', jsonb_build_object('doc_id', v_doc, 'inventory_item_id', l.id, 'warehouse_id', v_wh, 'location_id', v_loc, 'qty', v_qty, 'org_id', o.org_id));
    end loop;
    perform demo_feed.approvals('stock_doc_approvals', 'doc_id', v_doc, o.org_id, array['originator', 'warehouse_manager', 'buyer', 'qc_manager']);
    v_id := demo_feed.ins(p_day, f.project_id, 'qc_inspections', jsonb_build_object('number', v_no || '-MIR', 'kind', 'MIR', 'project_id', f.project_id, 'org_id', o.org_id,
       'title', 'Malzeme kabul: ' || o.title, 'vendor_id', o.vendor_id, 'po_id', o.id, 'status', 'SUBMITTED', 'submitted_at', p_day, 'planned_at', p_day + 1, 'attempt', 1, 'requested_by', o.created_by));
    update demo_feed.flow set stage = 'inspect', due = p_day + 1, doc_id = v_doc, insp_id = v_id where id = f.id;
  elsif f.stage = 'inspect' then
    if demo_feed.pct(v_key || 'ncr') < 3 then
      update stock_moves set qty = qty - greatest(1, round(qty * 0.1)) where id = (select id from stock_moves where doc_id = f.doc_id and qty > 1 order by id limit 1);
      v_id := demo_feed.ins(p_day, f.project_id, 'ncr', jsonb_build_object('project_id', f.project_id, 'org_id', o.org_id, 'number', v_no || '-NCR', 'title', 'Kabulde uygunsuz malzeme: ' || o.title,
         'vendor_id', o.vendor_id, 'status', 'open', 'due_date', p_day + 14, 'description', o.number || ' siparişinin teslimatında bir kalemin bir bölümü reddedildi.'));
      update qc_inspections set status = 'INSPECTED', result = 'B', inspected_at = p_day, ncr_id = v_id where id = f.insp_id;
    else
      update qc_inspections set status = 'CLOSED', result = 'A', inspected_at = p_day where id = f.insp_id;
    end if;
    perform demo_feed.sign('stock_doc_approvals', 'doc_id', f.doc_id, f.project_id, p_day, true);
    update stock_docs set status = 'approved' where id = f.doc_id;
    insert into demo_feed.flow(project_id, kind, stage, due, mr_id, po_id, doc_id) values (f.project_id, 'dlv', 'issue', p_day + 2 + demo_feed.pct(v_key || 'i') % 5, f.mr_id, f.po_id, f.doc_id);
    update demo_feed.flow set stage = 'invoice', due = p_day + 1 + demo_feed.pct(v_key || 'f') % 5 where id = f.id;
  elsif f.stage = 'issue' then
    select d.warehouse_id into v_wh from stock_docs d where d.id = f.doc_id;
    v_doc := demo_feed.ins(p_day, f.project_id, 'stock_docs', jsonb_build_object('doc_type', 'withdrawal', 'number', v_no || '-MIV', 'project_id', f.project_id, 'org_id', o.org_id,
       'doc_date', p_day, 'warehouse_id', v_wh, 'status', 'approved', 'created_by', o.created_by, 'requested_by', 'Saha ekibi'));
    for l in select inventory_item_id, location_id, qty from stock_moves where doc_id = f.doc_id and qty > 0 loop
      v_qty := floor(l.qty * 0.6);
      continue when v_qty <= 0;
      perform demo_feed.ins(p_day, f.project_id, 'stock_moves', jsonb_build_object('doc_id', v_doc, 'inventory_item_id', l.inventory_item_id, 'warehouse_id', v_wh, 'location_id', l.location_id, 'qty', -v_qty, 'org_id', o.org_id));
    end loop;
    delete from demo_feed.flow where id = f.id;
  elsif f.stage = 'invoice' and (select v2.country = 'TR' from vendors v2 where v2.id = o.vendor_id) then
    -- the e-invoice arrives; some ask for more than what was agreed
    select round(sum(sm.qty * ii.unit_price), 2) * case when f.tries = 0 and demo_feed.pct(v_key || 'high') < 7 then 1.06 else 1 end into v_net from stock_moves sm join inventory_items ii on ii.id = sm.inventory_item_id where sm.doc_id = f.doc_id;
    v_id := demo_feed.e_invoice(p_day, o.vendor_id, v_no || '-INV' || case when f.tries > 0 then '-' || f.tries + 1 else '' end, o.currency, round(v_net, 2), 0.2, case when demo_feed.pct(v_key || 'ref') < 85 then o.number end);
    update demo_feed.flow set stage = 'take', due = p_day + 1 + demo_feed.pct(v_key || 'take') % 4, inbox_id = v_id where id = f.id;
  elsif f.stage in ('invoice', 'take') then
    select round(sum(sm.qty * ii.unit_price), 2) into v_net from stock_moves sm join inventory_items ii on ii.id = sm.inventory_item_id where sm.doc_id = f.doc_id;
    select x.id, x.number, x.net_amount, x.received_at, x.status into v from edoc_inbox x where x.id = f.inbox_id;
    if v.id is not null and v.status <> 'received' then delete from demo_feed.flow where id = f.id; return; end if;   -- a person has already decided on the screen
    if v.net_amount > v_net * 1.02 then
      update edoc_inbox set status = 'rejected', by_letter = scenario <> 'TICARI', answered_by = demo_feed.who('MI-01'), answered_at = p_day + time '14:00',
        answer_note = 'Sahamıza teslim edilen maldan %' || to_char(round((v.net_amount / v_net - 1) * 100), 'FM990') || ' fazla fatura edilmiş. Sipariş fiyatı geçerlidir.' where id = v.id;
      update demo_feed.flow set stage = 'invoice', due = p_day + 4, inbox_id = null, tries = f.tries + 1 where id = f.id;
      return;
    end if;
    v_id := demo_feed.ins(p_day, f.project_id, 'invoices', jsonb_build_object('project_id', f.project_id, 'org_id', o.org_id, 'po_id', o.id, 'vendor_id', o.vendor_id, 'invoice_no', coalesce(v.number, v_no || '-INV'),
       'invoice_date', coalesce((select x.issue_date from edoc_inbox x where x.id = v.id), p_day), 'due_date', p_day + 30, 'currency', o.currency, 'net_amount', v_net, 'vat_amount', round(v_net * 0.2, 2), 'status', 'received', 'received_at', coalesce(v.received_at, p_day + time '09:00'), 'created_by', demo_feed.who('MI-01')));
    update edoc_inbox set status = 'accepted', invoice_id = v_id, vendor_id = o.vendor_id, po_id = o.id, answered_by = demo_feed.who('MI-01'), answered_at = p_day + time '11:00' where id = v.id;
    for l in select ii.po_line_id, ii.description, sm.qty, ii.unit_price, pl.cost_code, pl.wps_code, pl.org_id from stock_moves sm
               join inventory_items ii on ii.id = sm.inventory_item_id join po_lines pl on pl.id = ii.po_line_id where sm.doc_id = f.doc_id loop
      perform demo_feed.ins(p_day, f.project_id, 'invoice_lines', jsonb_build_object('invoice_id', v_id, 'po_line_id', l.po_line_id, 'description', l.description, 'qty', l.qty, 'unit_price', l.unit_price, 'cost_code', l.cost_code, 'wps_code', l.wps_code, 'org_id', l.org_id));
    end loop;
    if demo_feed.pct(v_key || 'mis') < 5 then
      update invoices set status = 'exception', notes = 'Fiyat uyuşmazlığı: tedarikçiden düzeltme istendi.' where id = v_id;
    end if;
    update demo_feed.flow set stage = 'approve_invoice', due = p_day + case when demo_feed.pct(v_key || 'mis') < 5 then 7 else 3 end, invoice_id = v_id where id = f.id;
  elsif f.stage = 'approve_invoice' then
    update invoices set status = 'approved', approved_at = p_day where id = f.invoice_id and status in ('received', 'matched', 'exception');
    delete from demo_feed.flow where id = f.id;                                                      -- paid by the payment run on a Tuesday or a Friday
  elsif f.stage = 'pay' then
    delete from demo_feed.flow where id = f.id;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.approvals(p_table text, p_col text, p_id uuid, p_org uuid, p_roles text[])
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare i int; v_who uuid;
begin
  v_who := case p_table when 'mr_approvals' then (select originator from mr where id = p_id) when 'po_approvals' then (select coalesce(originator, created_by) from po where id = p_id) else (select created_by from stock_docs where id = p_id) end;
  for i in 1..array_length(p_roles, 1) loop
    execute format('insert into public.%I (%I, step, role_name, approver, decision, decided_at, org_id) values ($1,$2,$3,$4,$5,$6,$7)', p_table, p_col)
      using p_id, i - 1, p_roles[i], case when i = 1 then v_who end, case when i = 1 then 'approved' else 'waiting' end, case when i = 1 then now() end, p_org;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.check_all()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'received_over_ordered', (select count(*) from (select ii.id from inventory_items ii join stock_moves m on m.inventory_item_id = ii.id join stock_docs d on d.id = m.doc_id and d.doc_type = 'receipt'
        where ii.po_id in (select row_id from demo_feed.log where table_name = 'po') group by ii.id, ii.qty having sum(m.qty) > ii.qty + 0.001) x),
    'negative_stock', (select count(*) from (select m.inventory_item_id from stock_moves m join stock_docs d on d.id = m.doc_id
        where d.status = 'approved' and m.inventory_item_id in (select id from inventory_items where po_id in (select row_id from demo_feed.log where table_name = 'po'))
        group by 1 having sum(m.qty) < -0.001) x),
    'invoiced_over_accepted', (select count(*) from (select il.po_line_id, sum(il.qty) q from invoice_lines il where il.id in (select row_id from demo_feed.log where table_name = 'invoice_lines') group by 1) a
        where a.q > (select coalesce(sum(m.qty), 0) from inventory_items ii join stock_moves m on m.inventory_item_id = ii.id join stock_docs d on d.id = m.doc_id where ii.po_line_id = a.po_line_id and d.doc_type = 'receipt' and d.status = 'approved') + 0.001),
    'unbalanced_journals', (select count(*) from (select journal_id from acc_journal_lines where journal_id in (select id from acc_journals where source_table in ('invoices', 'fin_payments')) group by 1 having sum(debit) <> sum(credit)) x))
$function$
;

CREATE OR REPLACE FUNCTION demo_feed.echo(p_day date, p_project uuid, p_table text, p_where text, p_set jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v jsonb; v_cols text; v_id uuid := gen_random_uuid(); v_anchor date; c record;
begin
  execute format('select to_jsonb(t) from public.%I t where %s and t.id not in (select row_id from demo_feed.log where table_name = %L) order by demo_feed.pct(t.id::text || %L), t.id limit 1', p_table, p_where, p_table, p_day::text) into v using p_project;
  if v is null then return null; end if;
  for c in select a.attname, a.atttypid from pg_attribute a where a.attrelid = format('public.%I', p_table)::regclass and a.attnum > 0 and a.atttypid in ('date'::regtype, 'timestamptz'::regtype) order by (a.attname = 'created_at'), a.attnum loop
    continue when v->>c.attname is null;
    if v_anchor is null then v_anchor := (v->>c.attname)::date; end if;
    v := v || jsonb_build_object(c.attname, case when c.atttypid = 'date'::regtype then to_jsonb((v->>c.attname)::date + (p_day - v_anchor)) else to_jsonb((v->>c.attname)::timestamptz + make_interval(days => p_day - v_anchor)) end);
  end loop;
  v := demo_feed.signed(p_table, p_project, v || jsonb_build_object('id', v_id) || p_set);
  if v ? 'number' and not p_set ? 'number' then v := v || jsonb_build_object('number', 'DF-' || to_char(p_day, 'YYMMDD') || '-' || substr(replace(v_id::text, '-', ''), 1, 6)); end if;
  select string_agg(quote_ident(attname), ',') into v_cols from pg_attribute where attrelid = format('public.%I', p_table)::regclass and attnum > 0 and not attisdropped and attgenerated = '' and attidentity = '';
  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)', p_table, v_cols, v_cols, p_table) using v;
  insert into demo_feed.log(run_day, project_id, table_name, row_id) values (p_day, p_project, p_table, v_id);
  return v_id;
exception when others then
  insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p_project, p_table, sqlerrm);
  return null;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.enrich(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; r record;
begin
  for r in select * from (values
    ('walkdowns', 'observation', array['Kablo tavasında eksik kapak görüldü.','Platform korkuluğunda gevşek bağlantı var.','İskele etiketi güncel değil.','Boru desteğinde boya hasarı mevcut.','Geçiş yolunda malzeme istifi var.','Flanş cıvatalarında eksik var.','Drenaj kanalı tıkalı.','Aydınlatma armatürü yanmıyor.']),
    ('walkdowns', 'recommendation', array['İlgili ekip tarafından bir hafta içinde giderilsin.','Alan sorumlusu kontrol edip kapatsın.','Taşerona bildirilip fotoğrafla teyit alınsın.','Sonraki saha turunda tekrar bakılsın.']),
    ('rfq_messages', 'body', array['Teslim süresi teyidi rica edildi.','Teknik föy ve sertifika örnekleri istendi.','Ambalaj ve sevk koşulları soruldu.','Alternatif marka kabul edilip edilmeyeceği soruldu.','Teklif geçerlilik süresinin uzatılması istendi.','Ödeme koşulu netleştirilmesi istendi.']),
    ('tm_comments', 'body', array['İş alındı, takip ediliyor.','Tedarikçiyle görüşüldü, yanıt bekleniyor.','Sahada kontrol edildi, devam ediyor.','Gerekli belge istendi.','Yarınki toplantıda ele alınacak.']),
    ('tm_meetings', 'notes', array['Açık işler ve terminler gözden geçirildi.','Geciken teslimatlar için aksiyon dağıtıldı.','Saha ilerlemesi ve kaynak ihtiyacı konuşuldu.','Kalite bulguları ve kapanış tarihleri netleştirildi.','Gelecek iki haftanın planı onaylandı.']),
    ('coord_notes', 'body', array['Durum güncellemesi istendi.','Satın almadan yeni termin bekleniyor.','Mühendislik onayı hatırlatıldı.','Saha teyidi alındı.','Konu bir üst seviyeye iletildi.']),
    ('lg_shipment_exceptions', 'action', array['Nakliyeciden yeni varış tarihi alınacak.','Gümrük evrakı tamamlanacak.','Saha teslim planı güncellenecek.']),
    ('ncr_entries', 'body', array['İlk inceleme yapıldı.','Sorumlu ekibe bildirildi.','Fotoğraflar eklendi, kök neden araştırılıyor.'])
  ) v(tbl, col, texts) loop
    execute format('update public.%I t set %I = ($1::text[])[1 + demo_feed.pct(t.id::text || %L) %% array_length($1::text[], 1)] from demo_feed.log g where g.row_id = t.id and g.table_name = %L and g.run_day = $2', r.tbl, r.col, r.col, r.tbl) using r.texts, p_day;
  end loop;

  -- e-documents of yesterday and earlier are accepted by the demo provider; no outbox row is ever created
  for x in select d.id from edoc_documents d join demo_feed.log g on g.row_id = d.id and g.table_name = 'edoc_documents' where g.run_day < p_day and d.status = 'draft' loop
    begin
      update edoc_documents set status = 'queued', queued_at = p_day, xml = coalesce(xml, '<Demo note="not transmitted"/>'), provider = 'demo', number = coalesce(number, 'DMO' || to_char(p_day, 'YYYY') || lpad((abs(hashtext(x.id::text)::bigint) % 1000000000)::text, 9, '0')) where id = x.id;
      update edoc_documents set status = 'sent', sent_at = p_day, provider_ref = 'demo-' || substr(md5(x.id::text), 1, 12) where id = x.id;
      update edoc_documents set status = 'accepted', answered_at = p_day, answer_note = 'Demo: gerçek gönderim yapılmadı.' where id = x.id;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'edoc', sqlerrm); end;
  end loop;

  -- every second Monday the company starts to work with another firm of the TradeArtery directory (no vendor is invented)
  if extract(isodow from p_day) = 1 and extract(week from p_day)::int % 2 = 0 then
    update vendors set status = 'active', status_date = p_day, status_reason = 'Demo: kayıtlar kurgusaldır', sample = true, scored = false
     where id = (select v.id from vendors v where v.source = 'tradeartery' and v.status = 'candidate' and v.phone is not null and v.website is not null and v.org_id in (select org_id from demo_feed.flow f join projects p on p.id = f.project_id)
                  order by demo_feed.pct(v.id::text || p_day), v.id limit 1);
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.extra(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; e record; p record; s record; v_id uuid; v_step uuid; w text := 't.project_id = $1';
begin
  -- vehicles: driver report, note and, when late, a shipment exception
  for x in select k.code, k.status, k.ros, k.org_id, s2.id shipment_id, s2.po_id, s2.project_id from lg_trip k join shipments s2 on 'DF-TRP-' || s2.scn = k.code where k.code like 'DF-%' and k.status <> 'UNLOADED' loop
    select * into e from lg_driver_report order by demo_feed.pct(id::text || x.code || p_day), id limit 1;
    if e.id is not null and demo_feed.pct(x.code || p_day || 'rep') < 30 then
      insert into lg_driver_report (trip_code, ts, kind, text, org_id) values (x.code, p_day + time '06:00', e.kind, e.text, x.org_id);
    end if;
    if x.status = 'DELAYED' and not exists (select 1 from lg_shipment_exceptions q where q.shipment_id = x.shipment_id) then
      select exc_type, status into s from lg_shipment_exceptions where closed_at is null order by created_at desc limit 1;
      if s.exc_type is not null then
        perform demo_feed.ins(p_day, x.project_id, 'lg_shipment_exceptions', jsonb_build_object('org_id', x.org_id, 'shipment_id', x.shipment_id, 'po_id', x.po_id, 'project_id', x.project_id, 'exc_type', s.exc_type, 'title', 'Sevkiyat termini geçti: ' || x.code, 'action', 'Nakliyeciden yeni varış tarihi alınacak', 'due_date', p_day + 2, 'status', s.status, 'created_by', (select created_by from po where id = x.po_id)));
        insert into lg_trip_note (trip_code, ts, author, text, org_id) values (x.code, p_day + time '07:00', 'Lojistik', 'Gecikme takibe alındı.', x.org_id);
      end if;
    end if;
  end loop;
  if extract(isodow from p_day) > 5 then return; end if;

  -- comments on new tasks
  for x in select t.id, t.org_id, t.assignee_id from tm_items t join demo_feed.log g on g.row_id = t.id and g.table_name = 'tm_items' and g.run_day = p_day loop
    perform demo_feed.ins(p_day, null, 'tm_comments', jsonb_build_object('item_id', x.id, 'org_id', x.org_id, 'author_id', x.assignee_id, 'body', 'İş alındı, takip ediliyor.'));
  end loop;
  -- weekly meeting per task space
  if extract(isodow from p_day) = 3 then
    for x in select id, org_id, name, created_by from tm_spaces where archived_at is null order by demo_feed.pct(id::text || p_day), id limit 6 loop
      perform demo_feed.ins(p_day, null, 'tm_meetings', jsonb_build_object('space_id', x.id, 'org_id', x.org_id, 'title', x.name || ' haftalık toplantısı', 'number', 'DF-' || to_char(p_day, 'YYMMDD') || '-' || substr(md5(x.id::text), 1, 6), 'meeting_date', p_day, 'created_by', x.created_by, 'attendees', (select attendees from tm_meetings m where m.space_id = x.id order by meeting_date desc limit 1), 'notes', 'Açık işler ve terminler gözden geçirildi.'));
    end loop;
  end if;
  if p_day = demo_feed.office_day(p_day, 2) then
    for p in select id from projects where is_active loop
      perform demo_feed.echo(p_day, p.id, 'lessons_learned', w, jsonb_build_object('source', null, 'source_ref', null));
      perform demo_feed.echo(p_day, p.id, 'scrap_sales', w);
      perform demo_feed.echo(p_day, p.id, 'eq_charges', w, jsonb_build_object('period', to_char(p_day - 2, 'YYYY-MM'), 'posted_at', null, 'posted_by', null));
    end loop;
    perform demo_feed.echo(p_day, null, 'uosd', '$1::uuid is null', jsonb_build_object('receipt_id', (select d.id from stock_docs d join demo_feed.log g on g.row_id = d.id where d.doc_type = 'receipt' order by d.doc_date desc limit 1), 'opening_date', p_day));
    perform demo_feed.echo(p_day, null, 'vendor_period_ratings', '$1::uuid is null', jsonb_build_object('period', to_char(p_day - 2, 'YYYY-MM')));
  end if;
  -- client progress claim on the 2nd, from the contract's previous claim
  if p_day = demo_feed.office_day(p_day, 2) then
    for x in select distinct on (b.contract_id) b.*, c.project_id from fin_client_billings b join fin_prime_contracts c on c.id = b.contract_id order by b.contract_id, b.period_no desc loop
      continue when x.period_end >= p_day - 25;
      begin
        continue when not exists (select 1 from fin_client_billing_lines l where l.billing_id = x.id and l.cum_pct < 100);
        v_id := demo_feed.ins(p_day, x.project_id, 'fin_client_billings', jsonb_build_object('contract_id', x.contract_id, 'org_id', x.org_id, 'period_no', x.period_no + 1, 'period_end', date_trunc('month', p_day)::date - 1, 'status', 'submitted', 'retention_pct', x.retention_pct, 'advance_recovery', 0, 'other_deductions', 0, 'vat_pct', x.vat_pct, 'escalation_amount', 0, 'escalation_manual', false, 'withholding_amount', 0, 'vat_withheld_amount', 0, 'created_by', x.created_by));
        insert into fin_client_billing_lines (billing_id, sov_id, cum_pct, org_id) select v_id, l.sov_id, least(100, l.cum_pct + 4), l.org_id from fin_client_billing_lines l where l.billing_id = x.id;
        insert into fin_client_billing_lines (billing_id, sov_id, cum_pct, org_id) select v_id, sov.id, 100, x.org_id from fin_prime_sov sov join fin_prime_cos co on co.id = sov.co_id and co.status = 'approved' and co.approved_at < p_day - 30
          where sov.contract_id = x.contract_id and demo_feed.pct(sov.id::text || p_day) < 55 and not exists (select 1 from fin_client_billing_lines l where l.billing_id = v_id and l.sov_id = sov.id);
        -- price adjustment of the lira contracts: the indices rise a little every month, F = An × B × (Pn − 1)
        update fin_client_billings b set escalation_indices = n.idx, escalation_amount = round(g.work * c.escalation_b * (n.pn - 1), 2) from fin_prime_contracts c,
          lateral (select jsonb_object_agg(q.item->>'code', i.v) as idx, sum((q.item->>'weight')::numeric * i.v / (q.item->>'base')::numeric) as pn from jsonb_array_elements(c.escalation_weights) q(item),
            lateral (select round((x.escalation_indices->>(q.item->>'code'))::numeric * (1.006 + demo_feed.pct(to_char(p_day, 'YYYY-MM') || (q.item->>'code')) / 12500.0), 2) as v) i) n,
          lateral (select sum(sov.amount * (l.cum_pct - coalesce(o.cum_pct, 0)) / 100) as work from fin_client_billing_lines l join fin_prime_sov sov on sov.id = l.sov_id left join fin_client_billing_lines o on o.billing_id = x.id and o.sov_id = l.sov_id where l.billing_id = v_id) g
         where b.id = v_id and c.id = x.contract_id and c.escalation_enabled and jsonb_typeof(c.escalation_weights) = 'array' and n.pn > 0;
      exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, x.project_id, 'client_billing', sqlerrm); end;
    end loop;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.finance(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; e record; p record; v_id uuid; v_rate numeric; v_hour numeric; v_amt numeric; v_net numeric; v_from date; v_wps text;
begin
  -- exchange rates: a small daily move from the last rate
  for x in select distinct on (org_id, currency) org_id, currency, rate_try, rate_date from exchange_rates where rate_date <= p_day order by org_id, currency, rate_date desc loop
    continue when extract(isodow from p_day) > 5 or exists (select 1 from exchange_rates r where r.rate_date = p_day and r.currency = x.currency);
    perform demo_feed.ins(p_day, null, 'exchange_rates', jsonb_build_object('org_id', x.org_id, 'currency', x.currency, 'rate_date', p_day, 'rate_try', round(x.rate_try * (1 + (demo_feed.pct(x.currency || p_day) - 45) / 20000.0), 4)));
  end loop;

  -- about one request for quotation in five is an import: today's quotes turn into USD or EUR
  for x in select distinct q.rfq_id, q.org_id from rfq_quotes q join demo_feed.log g on g.row_id = q.id and g.table_name = 'rfq_quotes' and g.run_day = p_day
            where q.currency = 'TRY' and demo_feed.pct(q.rfq_id::text || 'fx') < 20 loop
    select currency, rate_try into e from exchange_rates where org_id = x.org_id and currency = case when demo_feed.pct(x.rfq_id::text) < 60 then 'USD' else 'EUR' end and rate_date <= p_day order by rate_date desc limit 1;
    continue when e.currency is null;
    update rfq_quotes set currency = e.currency, unit_price = round(unit_price / e.rate_try, 4) where rfq_id = x.rfq_id;
    update rfq_vendors set currency = e.currency where rfq_id = x.rfq_id and quote_total is not null;                                     -- the total follows its lines by itself
  end loop;

  -- e-despatch drafts for material sent to site (nothing is transmitted)
  for x in select d.id, d.number, d.org_id, d.created_by, pr.job_no from stock_docs d join demo_feed.log g on g.row_id = d.id and g.table_name = 'stock_docs' and g.run_day = p_day
             join projects pr on pr.id = d.project_id where d.doc_type = 'withdrawal' and d.created_by is not null loop
    perform demo_feed.ins(p_day, null, 'edoc_documents', jsonb_build_object('org_id', x.org_id, 'kind', 'eirsaliye', 'scenario', 'TEMEL', 'type_code', 'SEVK', 'status', 'draft', 'ettn', gen_random_uuid(),
       'issue_date', p_day, 'currency', 'TRY', 'fx_rate', 1, 'receiver_vkn', '1111111111', 'receiver_name', 'Şantiye sevk alıcısı ' || x.job_no, 'line_total', 0, 'tax_total', 0, 'withheld_total', 0, 'payable_amount', 0,
       'data', jsonb_build_object('note', 'Ambar çıkışı ' || x.number), 'source_type', 'manual', 'created_by', x.created_by));
  end loop;

  -- payroll approval a few days after it was entered
  update fin_direct_costs c set status = 'approved', approved_at = p_day, approved_by = (select user_id from hr_employees where position_code = 'PL-02')
    from demo_feed.log g where g.row_id = c.id and g.table_name = 'fin_direct_costs' and g.run_day <= p_day - 3 and c.status = 'pending';

  -- month start: labour cost from last month's timesheets
  if p_day <> demo_feed.office_day(p_day, 1) then return; end if;
  v_from := (date_trunc('month', p_day) - interval '1 month')::date;
  for p in select id, job_no from projects loop
    begin
      select round(avg(wage)) / 225 into v_hour from hr_employee_pay where wage_kind = 'gross';
      select sum(t.headcount * (t.hours + t.overtime_hours)), mode() within group (order by t.wps_code) into v_amt, v_wps from timesheets t join demo_feed.log g on g.row_id = t.id and g.table_name = 'timesheets'
       where t.project_id = p.id and t.work_date >= v_from and t.work_date < p_day;
      if v_amt > 0 and v_wps is not null and v_hour > 0 then
        v_amt := round(v_amt * v_hour, 2);
        select org_id, created_by into e from fin_direct_costs where project_id = p.id order by id limit 1;
        if e.org_id is not null then
          perform demo_feed.ins(p_day, p.id, 'fin_direct_costs', jsonb_build_object('project_id', p.id, 'org_id', e.org_id, 'number', 'DF-' || to_char(v_from, 'YYMM') || '-' || p.job_no || '-PAY', 'cost_date', p_day - 1,
             'dc_type', 'PAYROLL', 'wps_code', v_wps, 'description', to_char(v_from, 'MM/YYYY') || ' bordro: puantaj saatlerinden', 'amount', v_amt, 'currency', 'TRY', 'status', 'pending', 'created_by', e.created_by));
        end if;
      end if;
    exception when others then
      insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p.id, 'month_end', sqlerrm);
    end;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.holiday(p_day date)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select exists (select 1 from hr_holidays where day = p_day and not half_day) $function$
;

-- The account of the person who installed the system: an administrator without a position. Demo records never carry it.
CREATE OR REPLACE FUNCTION demo_feed.owner()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select p.id from profiles p where p.role = 'admin' and not exists (select 1 from hr_employees e where e.user_id = p.id and e.position_code is not null) order by p.created_at limit 1 $function$
;

-- Whose work a record of this table is; somebody of the project's own company when there is one.
CREATE OR REPLACE FUNCTION demo_feed.someone(p_table text, p_project uuid, p_key text)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with w as (select case
      when p_table ~ '^(acc_|edoc_|fin_direct|fin_client|invoice)' then array['MI-01', 'MI-02']
      when p_table ~ '^(fin_|hakedis)' then array['PL-01', 'PL-02']
      when p_table ~ '^(pr_|hr_)' then array['IK-01', 'IK-02']
      when p_table ~ '^crm_' then array['TK-01', 'TK-02']
      when p_table ~ '^(coord_|po|mr|rfq|supply_|vendor_|proc_)' then array['SA-01', 'SA-02', 'SA-03']
      when p_table ~ '^(cycle_|stock_)' then array['INS-DP1']
      when p_table ~ '^eq_' then array['MAK-01']
      when p_table ~ '^hse_' then array['ISG-01', 'ISG-02']
      when p_table ~ '^(qc_|ncr|inspection|concrete|walkdowns)' then array['KL-01', 'KL-02']
      when p_table ~ '^(kpi_|pl_|tm_meetings|meeting)' then array['PL-MD', 'PL-01']
      when p_table ~ '^(dc_|documents)' then array['MT-01', 'MT-02', 'MT-03']
      when p_table ~ '^(lg_|shipments|truck_|voyages|consignments|logistics)' then array['LJ-01', 'LJ-02']
      when p_table ~ '^(daily_|timesheets|work_permits)' then array['INS-SS1', 'ALT-SS1'] end as pos)
  select e.user_id from hr_employees e cross join w left join projects p on p.id = p_project
   where e.user_id is not null and e.position_code !~ '^(YK|YON|GM)-' and (w.pos is null or e.position_code = any(w.pos))
   order by (e.unit_id is not distinct from p.unit_id) desc, demo_feed.pct(p_key || e.position_code), e.position_code limit 1 $function$
;

CREATE OR REPLACE FUNCTION demo_feed.signed(p_table text, p_project uuid, p_row jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select p_row || coalesce((select jsonb_object_agg(k.key, demo_feed.someone(p_table, p_project, coalesce(p_row->>'id', '') || k.key)) from jsonb_each_text(p_row) k where k.value = (select demo_feed.owner())::text), '{}') $function$
;

CREATE OR REPLACE FUNCTION demo_feed.ins(p_day date, p_project uuid, p_table text, p_row jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid := gen_random_uuid(); v_row jsonb; v_cols text;
begin
  v_row := demo_feed.signed(p_table, p_project, p_row || jsonb_build_object('id', v_id));
  if exists (select 1 from pg_attribute where attrelid = format('public.%I', p_table)::regclass and attname = 'created_at' and not attisdropped) then
    v_row := v_row || jsonb_build_object('created_at', p_day + time '05:00');
  end if;
  select string_agg(quote_ident(k), ',') into v_cols from jsonb_object_keys(v_row) k;
  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)', p_table, v_cols, v_cols, p_table) using v_row;
  insert into demo_feed.log(run_day, project_id, table_name, row_id) values (p_day, p_project, p_table, v_id);
  return v_id;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.logistics(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; t record; tr record; l record; v_code text; v_veh text; v_drv text; v_trk text; v_eta date; v_frac numeric; v_voy uuid; v_con uuid; a record; v_no text; v_from text; v_city text; v_abroad boolean; v_sea boolean; v_box uuid;
begin
  for x in select s.id, s.scn, s.org_id, s.project_id, s.gross_weight, p.id po_id, p.number po_no, p.title, p.currency, p.delivery_date, pr.job_no, coalesce(pr.country, 'TR') country, v.name vendor, f.due
             from shipments s join demo_feed.log g on g.row_id = s.id and g.table_name = 'shipments' and g.run_day = p_day
             join po p on p.id = s.po_id join projects pr on pr.id = s.project_id join vendors v on v.id = p.vendor_id
             left join demo_feed.flow f on f.shipment_id = s.id and f.stage = 'arrive' loop
    begin
      select * into t from lg_trip k where k.code not like 'DF-%' and exists (select 1 from lg_trip_leg q where q.trip_code = k.code) order by (k.project_code = x.job_no) desc, demo_feed.pct(k.code || x.scn), k.code limit 1;
      if t.code is not null then
        v_code := 'DF-TRP-' || x.scn;
        select id into v_veh from lg_vehicle h where h.org_id = x.org_id and h.type <> 'TRAILER' and h.id not in (select vehicle_id from lg_trip where code like 'DF-%' and status <> 'UNLOADED' and vehicle_id is not null) order by demo_feed.pct(h.id || x.scn), h.id limit 1;
        select id into v_drv from lg_driver h where h.org_id = x.org_id and h.id not in (select driver_id from lg_trip where code like 'DF-%' and status <> 'UNLOADED' and driver_id is not null) order by demo_feed.pct(h.id || x.scn), h.id limit 1;
        select code into v_trk from lg_tracker where vehicle_id = v_veh limit 1;
        v_eta := coalesce(x.due, p_day + 5);
        select lat, lng, name into a from lg_trip_leg where trip_code = t.code order by seq limit 1;
        insert into lg_trip (code, project_code, corridor, corridor_name, route_km, km_done, vehicle_id, trailer_id, driver_id, load_type, status, origin, destination, lat, lng, place, next_point, last_ping, last_src, departed_at, eta_contract, eta_carrier, eta_system, ros, ros_risk, freight_eur, org_id)
          values (v_code, x.job_no, t.corridor, t.corridor_name, t.route_km, 0, v_veh, t.trailer_id, v_drv, t.load_type, 'IN_TRANSIT', t.origin, t.destination, a.lat, a.lng, a.name, t.destination, p_day + time '05:00', 'SIM', p_day + time '05:00', x.delivery_date, v_eta, v_eta, x.delivery_date, v_eta > x.delivery_date, t.freight_eur, x.org_id);
        insert into lg_trip_leg (trip_code, seq, name, lat, lng, border_point, org_id) select v_code, seq, name, lat, lng, border_point, x.org_id from lg_trip_leg where trip_code = t.code;
        update lg_trip set documents = demo_feed.trip_docs(v_code) where code = v_code;
        update lg_tracker set trip_code = v_code where code = v_trk;
        for l in select item_no, description, qty, unit, wps_code from po_lines where po_id = x.po_id loop
          insert into lg_consignment (trip_code, owner, shipment_code, package_code, po_code, po_line_no, supplier, description, qty, uom, wps_code, org_id)
            values (v_code, 'OWN', x.scn, x.scn || '-P' || l.item_no::int, x.po_no, l.item_no::int, x.vendor, l.description, l.qty, l.unit, l.wps_code, x.org_id);
        end loop;
      end if;
      v_no := x.job_no || '-' || (select coalesce(max(substring(name from '^V-' || x.job_no || '-(\d+)$')::int), 0) + 1 from voyages where name like 'V-' || x.job_no || '-%');
      v_from := case when t.origin in ('Hamburg', 'Duisburg', 'Frankfurt') then 'DE' else 'TR' end; v_abroad := v_from <> x.country; v_sea := x.country = 'IQ' and v_abroad and demo_feed.pct(x.scn || 'deniz') < 65; v_eta := coalesce(x.due, p_day + 5);
      v_city := coalesce((select v.dest_city from voyages v join shipments s on s.voyage_id = v.id where s.project_id = x.project_id and v.dest_city is not null order by v.created_at desc limit 1), x.job_no);
      v_voy := demo_feed.ins(p_day, x.project_id, 'voyages', jsonb_build_object('name', 'V-' || v_no, 'description', 'Sevkiyat seferi ' || x.po_no, 'remarks', 'Planlı sefer', 'origin_country', v_from, 'origin_city', coalesce(t.origin, 'İstanbul'),
        'dest_country', x.country, 'dest_city', v_city, 'org_id', x.org_id));
      v_con := demo_feed.ins(p_day, x.project_id, 'consignments', jsonb_build_object('voyage_id', v_voy, 'number', 'CNS-' || v_no, 'transport_mode', case when v_sea then 'Deniz' else 'Kara' end, 'shipping_agent', 'Örnek Forwarder (demo)', 'shipment_type', 'FCL', 'contract_split', 'Malzeme', 'to_place', v_city,
        'etd', p_day, 'atd', p_day, 'eta_port', greatest(p_day + 1, v_eta - 4), 'eta', v_eta, 'has_customs', v_abroad, 'is_local_content', not v_abroad, 'org_id', x.org_id));
      v_box := null;
      if v_abroad then
        perform demo_feed.ins(p_day, x.project_id, 'customs', jsonb_build_object('consignment_id', v_con, 'customs_type', 'Import', 'importer', 'İmece İnşaat (demo)', 'custom_duty', true, 'declaration_no', 'DEMO-GB-' || v_no, 'declaration_date', greatest(p_day, v_eta - 5), 'final_destination', v_city,
          'customs_point', case x.country when 'IQ' then 'İbrahim Halil / Umm Qasr' when 'RU' then 'Verkhny Lars' else 'Kapıkule' end, 'org_id', x.org_id));
        v_box := demo_feed.ins(p_day, x.project_id, 'containers', jsonb_build_object('voyage_id', v_voy, 'container_no', demo_feed.box_no(x.scn), 'container_type', (array['40HC', '20DC'])[1 + demo_feed.pct(x.scn || 'tip') % 2], 'tare_weight', 2300 + 1500 * (1 - demo_feed.pct(x.scn || 'tip') % 2),
          'ownership', case when v_sea or demo_feed.pct(x.scn || 'sahip') < 35 then 'carrier' else 'shipper' end, 'line', case when v_sea or demo_feed.pct(x.scn || 'sahip') < 35 then demo_feed.line(x.scn) end, 'org_id', x.org_id));
      end if;
      perform demo_feed.ins(p_day, x.project_id, 'packs', jsonb_build_object('shipment_id', x.id, 'container_id', v_box, 'pack_no', 'PK-' || v_no, 'pack_type', 'package', 'gross_weight', x.gross_weight, 'org_id', x.org_id));
      update shipments set voyage_id = v_voy, consignment_id = v_con where id = x.id;
    exception when others then
      insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, x.project_id, 'trip', sqlerrm);
    end;
  end loop;

  -- move or unload open trips
  for tr in select k.*, s.id shipment_id, s.status s_status, s.project_id, s.consignment_id from lg_trip k join shipments s on 'DF-TRP-' || s.scn = k.code where k.code like 'DF-%' and k.status <> 'UNLOADED' loop
    begin
      v_frac := case when tr.s_status = 'at_site' then 1 else least(0.95, greatest(0, (p_day - tr.departed_at::date)::numeric / greatest(1, tr.eta_system::date - tr.departed_at::date))) end;
      select * into a from demo_feed.trip_at(tr.code, v_frac);
      update lg_trip set km_done = round(coalesce(route_km, 0) * v_frac), lat = a.la, lng = a.lo, next_point = a.ahead, last_ping = p_day + time '05:00',
             status = case when tr.s_status = 'at_site' then 'UNLOADED' when p_day > ros then 'DELAYED' else 'IN_TRANSIT' end, place = case when tr.s_status = 'at_site' then destination else a.place end where code = tr.code;
      insert into lg_position_event (trip_code, ts, lat, lng, place, source, speed_kmh, event_type, accuracy_m, org_id)
        values (tr.code, p_day + time '05:00', a.la, a.lo, case when v_frac = 1 then tr.destination else a.place end, 'SIM', case when v_frac = 1 then 0 else 62 end, case when v_frac = 1 then 'ARRIVE' else 'DRIVE' end, 30, tr.org_id);
      if tr.s_status = 'at_site' then
        update lg_tracker set trip_code = null where trip_code = tr.code;
        perform demo_feed.echo(p_day, tr.project_id, 'truck_orders', '$1::uuid is not null', jsonb_build_object('project_id', tr.project_id, 'org_id', tr.org_id, 'ref_doc', tr.code, 'plate', (select plate from lg_vehicle where id = tr.vehicle_id), 'driver_name', (select name from lg_driver where id = tr.driver_id), 'cargo', 'Sevkiyat ' || tr.code));
        perform demo_feed.echo(p_day, tr.project_id, 'truck_unloadings', '$1::uuid is not null', jsonb_build_object('project_id', tr.project_id, 'org_id', tr.org_id, 'shipment_ref', tr.code, 'plate', (select plate from lg_vehicle where id = tr.vehicle_id), 'discrepancy', null));
        update consignments set ata = p_day, ata_port = coalesce(ata_port, p_day - 1) where id = tr.consignment_id;
      end if;
    exception when others then
      insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, tr.project_id, 'trip_move', sqlerrm);
    end;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.more(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; e record; p record; v_id uuid; w text := 't.project_id = $1'; v_names text[] := array['Deniz','Umut','Ekin','Yağmur','Toprak','Derya','Özgür','Bahar','Evren','Çağrı'];
  v_last text[] := array['Demo','Örnek','Deneme','Numune'];
begin
  -- follow-up lines on records born today
  for x in select n.id, n.org_id, n.title, n.project_id from ncr n join demo_feed.log g on g.row_id = n.id and g.table_name = 'ncr' and g.run_day = p_day loop
    select created_by, kind into e from ncr_entries order by created_at desc limit 1;
    perform demo_feed.ins(p_day, x.project_id, 'ncr_entries', jsonb_build_object('ncr_id', x.id, 'org_id', x.org_id, 'kind', e.kind, 'body', 'Kayıt açıldı: ' || x.title, 'created_by', e.created_by));
    insert into ncr_assignees (ncr_id, kind, ref, role, org_id) select x.id, a.kind, a.ref, a.role, x.org_id from ncr_assignees a where a.ncr_id = (select ncr_id from ncr_assignees order by created_at desc limit 1);
  end loop;
  for x in select r.id, r.org_id, r.project_id, r.created_by, (select v.vendor_id from rfq_vendors v where v.rfq_id = r.id order by v.vendor_id limit 1) vendor_id
             from rfq r join demo_feed.log g on g.row_id = r.id and g.table_name = 'rfq' and g.run_day = p_day where demo_feed.pct(r.id::text) < 35 loop
    perform demo_feed.ins(p_day, x.project_id, 'rfq_messages', jsonb_build_object('rfq_id', x.id, 'org_id', x.org_id, 'vendor_id', x.vendor_id, 'kind', 'question', 'body', 'Teslim süresi ve teknik föy teyidi rica edildi.', 'author', x.created_by, 'category', 'technical', 'visibility', 'vendor', 'status', 'open'));
  end loop;
  if extract(isodow from p_day) > 5 then return; end if;
  if extract(isodow from p_day) = 4 then
    -- order revision (delivery date agreed with supplier)
    for x in select o.id, o.org_id, o.created_by, o.project_id from po o join demo_feed.flow f on f.po_id = o.id and f.stage = 'arrive' where o.delivery_date < p_day limit 3 loop
      perform demo_feed.ins(p_day, x.project_id, 'po_revisions', jsonb_build_object('po_id', x.id, 'org_id', x.org_id, 'created_by', x.created_by, 'rev', coalesce((select max(rev) from po_revisions where po_id = x.id), 0) + 1, 'snapshot', (select to_jsonb(o) from po o where o.id = x.id)));
    end loop;
    perform demo_feed.echo(p_day, null, 'eq_tool_checkouts', '$1::uuid is null', jsonb_build_object('status', 'OUT', 'back_at', null, 'back_condition', null, 'due_back', p_day + 7, 'asset_id', (select a.id from eq_assets a where not exists (select 1 from eq_tool_checkouts c where c.asset_id = a.id and c.status = 'OUT') order by demo_feed.pct(a.id::text || p_day), a.id limit 1)));
  end if;
  update eq_tool_checkouts c set status = 'RETURNED', back_at = p_day, back_condition = c.out_condition from demo_feed.log g where g.row_id = c.id and g.table_name = 'eq_tool_checkouts' and g.run_day <= p_day - 7 and c.status = 'OUT';

  -- month: new hire with pay and laptop, equipment document renewals, risk assessment, variation, audit finding, milestone
  if p_day = demo_feed.office_day(p_day, 3) then
    for x in select * from hr_employees h where h.end_date is null and h.id not in (select row_id from demo_feed.log) order by demo_feed.pct(h.id::text || p_day), h.id limit 2 loop
      v_id := demo_feed.ins(p_day, null, 'hr_employees', jsonb_build_object('org_id', x.org_id, 'unit_id', x.unit_id, 'reg_no', 'DF-' || to_char(p_day, 'YYMM') || '-' || substr(md5(x.id::text), 1, 5),
              'first_name', v_names[1 + demo_feed.pct(x.id::text || p_day) % 10], 'last_name', v_last[1 + demo_feed.pct(p_day::text || x.id) % 4], 'title', x.title, 'start_date', p_day, 'annual_leave_days', x.annual_leave_days));
      select * into e from hr_employee_pay where employee_id = x.id order by valid_from desc limit 1;
      if e.id is not null then
        perform demo_feed.ins(p_day, null, 'hr_employee_pay', jsonb_build_object('org_id', x.org_id, 'employee_id', v_id, 'valid_from', p_day, 'wage_kind', e.wage_kind, 'wage', e.wage, 'created_by', e.created_by));
      end if;
      perform demo_feed.ins(p_day, null, 'it_assets', jsonb_build_object('org_id', x.org_id, 'tag', 'DF-' || substr(md5(v_id::text), 1, 8), 'kind', (select kind from it_assets order by created_at limit 1), 'model', (select model from it_assets order by created_at limit 1), 'status', 'in_use', 'employee_id', v_id));
    end loop;
    perform demo_feed.echo(p_day, null, 'eq_documents', '$1::uuid is null and t.expires_on is not null', jsonb_build_object('issued_on', p_day, 'expires_on', p_day + 365, 'file_path', null, 'dcc_document_id', null));
    for p in select id from projects where is_active loop
      v_id := demo_feed.echo(p_day, p.id, 'hse_risk_assessments', w, jsonb_build_object('status', 'draft', 'approved_by', null, 'approved_at', null, 'decision_note', null, 'valid_until', p_day + 180));
      if v_id is not null then
        insert into hse_risk_items (org_id, assessment_id, hazard, consequence, likelihood, severity, controls, residual_likelihood, residual_severity, sort)
          select i.org_id, v_id, i.hazard, i.consequence, i.likelihood, i.severity, i.controls, i.residual_likelihood, i.residual_severity, i.sort from hse_risk_items i
           where i.assessment_id = (select a.id from hse_risk_assessments a where a.project_id = p.id and a.id <> v_id and exists (select 1 from hse_risk_items q where q.assessment_id = a.id) order by a.created_at, a.id limit 1);
      end if;
      perform demo_feed.echo(p_day, p.id, 'fin_change_events', w, jsonb_build_object('status', 'open', 'claim_status', 'none', 'notice_date', null, 'aware_date', p_day, 'eot_granted_days', 0));
      perform demo_feed.echo(p_day, p.id, 'qc_findings', w, jsonb_build_object('status', 'OPEN', 'due_date', p_day + 21, 'verified_at', null, 'effective', null, 'closed_at', null, 'audit_id', (select a.id from qc_audits a join demo_feed.log g on g.row_id = a.id where a.project_id = p.id order by g.created_at desc limit 1)));
      perform demo_feed.echo(p_day, p.id, 'proc_schedule', w, jsonb_build_object('package_code', 'DF-' || to_char(p_day, 'YYMM') || '-' || substr(md5(p.id::text), 1, 4), 'mr_id', null, 'po_id', null, 'ros_date', p_day + 90, 'expected_delivery', p_day + 80));
    end loop;
  end if;
  update qc_findings q set status = 'CLOSED', verified_at = p_day, effective = true, closed_at = p_day from demo_feed.log g where g.row_id = q.id and g.table_name = 'qc_findings' and g.run_day <= p_day - 21 and q.status = 'OPEN';
  update hse_risk_assessments r set status = 'approved', approved_at = p_day, approved_by = demo_feed.holder('hse_manager', r.project_id, r.id::text) from demo_feed.log g where g.row_id = r.id and g.table_name = 'hse_risk_assessments' and g.run_day <= p_day - 3 and r.status = 'draft';
  -- new project milestones for flow orders
  for x in select o.id, o.org_id, o.project_id, o.delivery_date, o.title from po o join demo_feed.log g on g.row_id = o.id and g.table_name = 'po' and g.run_day = p_day loop
    perform demo_feed.ins(p_day, x.project_id, 'milestones', jsonb_build_object('doc_type', (select doc_type from milestones order by created_at limit 1), 'doc_id', x.id, 'org_id', x.org_id, 'kind', 'delivered', 'title', 'Teslim: ' || x.title, 'planned_date', x.delivery_date, 'baseline_date', x.delivery_date, 'forecast_date', x.delivery_date));
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.new_purchase(p_day date, p_project uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t mr%rowtype; v_mr uuid; l record; i int := 0;
begin
  select m.* into t from mr m where m.project_id = p_project and m.status = 'approved'
     and not exists (select 1 from demo_feed.log g where g.row_id = m.id)
     and exists (select 1 from mr_lines x where x.mr_id = m.id and not coalesce(x.deleted, false) and x.qty > 0)
     -- several requisitions a day: not the same material twice on one day
     and not exists (select 1 from mr c join demo_feed.log g on g.row_id = c.id and g.table_name = 'mr' and g.run_day = p_day where c.project_id = p_project and c.title = m.title)
   order by demo_feed.pct(m.id::text || p_day), m.id limit 1;
  if not found then return; end if;
  v_mr := demo_feed.ins(p_day, p_project, 'mr', jsonb_build_object('project_id', p_project, 'org_id', t.org_id, 'division', t.division, 'mr_type', t.mr_type,
     'commodity', t.commodity, 'category_code', t.category_code, 'title', t.title, 'wps_code', t.wps_code, 'budget_item', t.budget_item,
     'originator', t.originator, 'status', 'waiting', 'rev', 0, 'ros_date', p_day + 60, 'urgency', t.urgency));
  for l in select * from mr_lines x where x.mr_id = t.id and not coalesce(x.deleted, false) and x.qty > 0 order by x.item_no limit 4 loop
    i := i + 1;
    perform demo_feed.ins(p_day, p_project, 'mr_lines', jsonb_build_object('mr_id', v_mr, 'org_id', l.org_id, 'item_no', i, 'rev', 0, 'description', l.description,
       'qty', greatest(1, round(l.qty * (50 + demo_feed.pct(v_mr::text || i)) / 100.0)), 'unit', l.unit, 'material_type', l.material_type, 'item_code', l.item_code,
       'stock_code', l.stock_code, 'cost_code', l.cost_code, 'wps_code', coalesce(l.wps_code, t.wps_code), 'standard_ref', l.standard_ref,
       'drawing_no', case when demo_feed.pct(v_mr::text || i || 'drawing') < 60 then demo_feed.drawing_for(p_project, v_mr::text || i) end,
       'est_unit_price', coalesce(l.est_unit_price, (select p.unit_price from po_lines p where p.mr_line_id = l.id limit 1), 100),
       'currency', coalesce(l.currency, 'TRY'), 'ros_date', p_day + 60));
  end loop;
  perform demo_feed.approvals('mr_approvals', 'mr_id', v_mr, t.org_id, array['originator', 'cost_control', 'budget_owner', 'materials_manager']);
  insert into demo_feed.flow(project_id, kind, stage, due, mr_id) values (p_project, 'buy', 'mr_approval', p_day + 1 + demo_feed.pct(v_mr::text || 'a') % 2, v_mr);
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.office(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; e record; p record; i int;
begin
  if extract(isodow from p_day) > 5 then return; end if;
  -- follow-up tasks born from today's events
  for x in select n.project_id, n.number, n.title from ncr n join demo_feed.log g on g.row_id = n.id and g.table_name = 'ncr' and g.run_day = p_day loop
    perform demo_feed.task(p_day, x.project_id, 'Uygunsuzluğu kapat: ' || x.number, x.number);
  end loop;
  for x in select distinct o.project_id, o.number from demo_feed.flow f join po o on o.id = f.po_id where f.stage = 'arrive' and o.delivery_date between p_day - 3 and p_day - 1
             and not exists (select 1 from tm_items t where t.source_ref = o.number) loop
    perform demo_feed.task(p_day, x.project_id, 'Geciken teslimatı takip et: ' || x.number, x.number);
  end loop;
  for x in select v.project_id, v.invoice_no from invoices v join demo_feed.log g on g.row_id = v.id and g.table_name = 'invoices' where v.status = 'exception' and not exists (select 1 from tm_items t where t.source_ref = v.invoice_no) loop
    perform demo_feed.task(p_day, x.project_id, 'Fatura uyuşmazlığını çöz: ' || x.invoice_no, x.invoice_no);
  end loop;
  update tm_items t set status = 'DONE', resolved_at = p_day, status_changed_at = p_day, updated_at = p_day from demo_feed.log g where g.row_id = t.id and g.table_name = 'tm_items' and g.run_day <= p_day - 5 and t.status = 'TODO';

  -- IT: tickets opened, resolved two days later
  update it_tickets t set status = 'done', closed_at = p_day, first_response_at = coalesce(t.first_response_at, g.run_day + 1), answer = 'Sorun giderildi.' from demo_feed.log g where g.row_id = t.id and g.table_name = 'it_tickets' and g.run_day <= p_day - 2 and t.status = 'open';
  select * into e from it_tickets t where t.requested_by is not null and t.id not in (select row_id from demo_feed.log where table_name = 'it_tickets') order by demo_feed.pct(t.id::text || p_day), t.id limit 1;
  if e.id is not null then
    perform demo_feed.ins(p_day, null, 'it_tickets', jsonb_build_object('org_id', e.org_id, 'title', e.title, 'description', e.description, 'category', e.category, 'priority', e.priority, 'status', 'open', 'requested_by', e.requested_by, 'assigned_to', e.assigned_to));
  end if;

  -- HR: a leave request for someone with no overlapping leave, decided next day
  update hr_leaves l set status = 'approved', decided_at = p_day, decided_by = (select user_id from hr_employees where position_code = 'IK-MD') from demo_feed.log g where g.row_id = l.id and g.table_name = 'hr_leaves' and g.run_day < p_day and l.status = 'pending';
  select h.id, h.org_id into e from hr_employees h where h.end_date is null and not exists (select 1 from hr_leaves l where l.employee_id = h.id and l.end_date >= p_day) order by demo_feed.pct(h.id::text || p_day), h.id limit 1;
  if e.id is not null then
    perform demo_feed.ins(p_day, null, 'hr_leaves', jsonb_build_object('org_id', e.org_id, 'employee_id', e.id, 'kind', 'annual', 'start_date', p_day + 14, 'end_date', p_day + 16, 'days', 3, 'status', 'pending'));
  end if;

  -- expense claims: entered, decided from the third day on, a few a day, paid on Friday
  update exp_claims c set status = case when demo_feed.pct(c.id::text) < 6 then 'rejected' else 'approved' end, decided_at = p_day + time '06:30', decided_by = (select user_id from hr_employees where position_code = case when c.amount >= 20000 then 'GMY-MAL' else 'MI-MD' end)
   where c.id in (select q.id from exp_claims q where q.status = 'pending' and q.spent_on <= p_day - 3 order by q.spent_on, q.id limit 6);
  update exp_claims c set status = 'paid', paid_at = p_day + time '12:00' where extract(isodow from p_day) = 5 and c.status = 'approved' and c.decided_at < p_day - 3;
  select * into e from exp_claims c where c.id not in (select row_id from demo_feed.log where table_name = 'exp_claims') order by demo_feed.pct(c.id::text || p_day), c.id limit 1;
  if e.id is not null then
    perform demo_feed.ins(p_day, e.project_id, 'exp_claims', jsonb_build_object('org_id', e.org_id, 'requested_by', e.requested_by, 'project_id', e.project_id, 'spent_on', p_day, 'category', e.category, 'description', e.description, 'amount', e.amount, 'currency', e.currency, 'status', 'pending'));
  end if;

  -- Monday: coordination actions per project and one tender step
  if extract(isodow from p_day) = 1 then
    update meeting_actions a set status = 'closed', closed_date = p_day from demo_feed.log g where g.row_id = a.id and g.table_name = 'meeting_actions' and g.run_day <= p_day - 7 and a.status = 'open';
    for p in select id, job_no from projects where is_active loop
      select org_id, discipline, owner into e from meeting_actions a where a.project_id = p.id order by a.id limit 1;
      continue when e.org_id is null;
      select count(*) into i from demo_feed.flow f where f.project_id = p.id and f.stage in ('ship', 'arrive');
      continue when i = 0;
      perform demo_feed.ins(p_day, p.id, 'meeting_actions', jsonb_build_object('project_id', p.id, 'org_id', e.org_id, 'number', 'DF-' || to_char(p_day, 'YYMMDD') || '-' || p.job_no || '-ACT',
         'meeting_date', p_day, 'due_date', p_day + 7, 'title', 'Beklenen ' || i || ' teslimatın termin kontrolü', 'discipline', e.discipline, 'owner', e.owner, 'status', 'open'));
    end loop;
    update crm_tenders t set stage = case t.stage when 'lead' then 'preparing' when 'preparing' then 'submitted' else t.stage end, probability = least(100, t.probability + 15)
      from demo_feed.log g where g.row_id = t.id and g.table_name = 'crm_tenders' and t.stage in ('lead', 'preparing');
    select * into e from crm_tenders t where t.id not in (select row_id from demo_feed.log where table_name = 'crm_tenders') order by demo_feed.pct(t.id::text || p_day), t.id limit 1;
    if e.id is not null then
      perform demo_feed.ins(p_day, null, 'crm_tenders', jsonb_build_object('org_id', e.org_id, 'title', e.title || ' · ' || to_char(p_day, 'MM/YYYY'), 'client', e.client, 'contact', e.contact, 'stage', 'lead', 'amount', e.amount, 'currency', e.currency, 'probability', 20, 'due_date', p_day + 45, 'created_by', e.created_by));
    end if;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.office_day(p_day date, n integer)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select d::date from generate_series(date_trunc('month', p_day), date_trunc('month', p_day) + interval '20 days', interval '1 day') d
   where extract(isodow from d) < 6 and not demo_feed.holiday(d::date) order by d offset n - 1 limit 1 $function$
;

CREATE OR REPLACE FUNCTION demo_feed.others(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; x record; e record; v_id uuid; v_run uuid; v_prev uuid; v_period text; w text := 't.project_id = $1';
begin
  -- concrete test results after 7 days
  update qc_tests q set tested_on = p_day, result = case when demo_feed.pct(q.id::text) < 3 then 'FAIL' else 'PASS' end, result_value = case when demo_feed.pct(q.id::text) < 3 then q.spec_min * 0.92 else q.spec_min * 1.12 end
    from demo_feed.log g where g.row_id = q.id and g.table_name = 'qc_tests' and q.result = 'PENDING' and q.due_on <= p_day;
  if extract(isodow from p_day) < 7 then
    for p in select id, job_no from projects where is_active loop
      if demo_feed.pct(p.id::text || p_day || 'con') < 40 then
        v_id := null;                                                                                -- ordered the day before (demo_feed.tomorrow), or it comes as a surprise
        update concrete_orders c set status = 'poured', qty_delivered = greatest(1, c.qty_ordered + demo_feed.pct(c.id::text || 'gelen') % 5 / 2.0 - 1), truck_count = ceil(c.qty_ordered / 9)::int where c.id = (select k.id from concrete_orders k join demo_feed.log g on g.row_id = k.id and g.table_name = 'concrete_orders' where k.project_id = p.id and k.pour_date = p_day and k.status = 'ordered' order by k.id limit 1) returning c.id into v_id;
        if v_id is null then v_id := demo_feed.echo(p_day, p.id, 'concrete_orders', w, jsonb_build_object('status', 'poured', 'qty_invoiced', 0, 'ticket_nos', null, 'drawing_m3', null, 'left_m3', null, 'gap_why', null, 'gap_note', null)); end if;
        if v_id is not null then
          perform demo_feed.echo(p_day, p.id, 'qc_tests', 't.project_id = $1 and t.spec_min is not null', jsonb_build_object('sampled_on', p_day, 'due_on', p_day + 7, 'tested_on', null, 'result', 'PENDING', 'result_value', null, 'ncr_id', null, 'inspection_id', null, 'report_no', null, 'sample_ref', (select number from concrete_orders where id = v_id)));
        end if;
      end if;
      perform demo_feed.echo(p_day, p.id, 'climate_logs', w);
      if demo_feed.pct(p.id::text || p_day || 'wst') < 30 then perform demo_feed.echo(p_day, p.id, 'waste_tickets', w, '{"invoice_no": null}'); end if;
      if demo_feed.pct(p.id::text || p_day || 'sub') < 20 then perform demo_feed.echo(p_day, p.id, 'subcon_material_moves', w); end if;
      if demo_feed.pct(p.id::text || p_day || 'wlk') < 30 then perform demo_feed.echo(p_day, p.id, 'walkdowns', w, jsonb_build_object('status', 'open', 'closed_date', null, 'closure_note', null, 'due_date', p_day + 7)); end if;
      if demo_feed.pct(p.id::text || p_day || 'pun') < 25 then perform demo_feed.echo(p_day, p.id, 'qc_punch', w, jsonb_build_object('status', 'OPEN', 'due_date', p_day + 14, 'ready_at', null, 'closed_at', null, 'closed_by', null, 'inspection_id', null, 'ncr_id', null, 'hakedis_id', null, 'deducted_at', null, 'deduct', false)); end if;
      if demo_feed.pct(p.id::text || p_day || 'brk') < 6 then
        perform demo_feed.echo(p_day, p.id, 'eq_work_orders', 't.project_id = $1 and t.kind in (''BREAKDOWN'', ''PM'', ''CM'')', jsonb_build_object('status', 'OPEN', 'opened_at', p_day + time '05:00', 'started_at', null, 'done_at', null, 'down_start', null, 'down_end', null, 'inspection_id', null, 'pm_plan_id', null));
      end if;
      if demo_feed.pct(p.id::text || p_day || 'eqi') < 15 then perform demo_feed.echo(p_day, p.id, 'eq_inspections', w, jsonb_build_object('work_order_id', null, 'next_due', p_day + 90)); end if;
      if demo_feed.pct(p.id::text || p_day || 'eqr') < 10 then perform demo_feed.echo(p_day, p.id, 'eq_requests', w, jsonb_build_object('status', (select status from eq_requests order by created_at limit 1), 'need_from', p_day + 10, 'need_to', p_day + 40)); end if;
      -- monday: handover, supply risk for late deliveries
      if extract(isodow from p_day) = 1 then
        perform demo_feed.echo(p_day, p.id, 'handovers', w, jsonb_build_object('planned_date', p_day + 14, 'handover_date', null, 'act_signed', null));
        perform demo_feed.echo(p_day, p.id, 'authority_notices', w, jsonb_build_object('due_date', p_day + 14, 'closed_date', null, 'response', null));
        for x in select o.id po_id, o.number, o.vendor_id, o.org_id from demo_feed.flow f join po o on o.id = f.po_id where f.project_id = p.id and f.stage = 'arrive' and o.delivery_date < p_day
                    and not exists (select 1 from supply_risks s where s.po_id = o.id) limit 2 loop
          perform demo_feed.ins(p_day, p.id, 'supply_risks', jsonb_build_object('org_id', x.org_id, 'project_id', p.id, 'po_id', x.po_id, 'vendor_id', x.vendor_id, 'title', 'Geciken teslimat: ' || x.number,
             'category', (select category from supply_risks limit 1), 'probability', 4, 'impact', 3, 'response', (select response from supply_risks limit 1), 'status', (select status from supply_risks order by created_at desc limit 1), 'review_due', p_day + 7, 'created_by', (select created_by from po where id = x.po_id)));
        end loop;
      end if;
    end loop;
  end if;
  -- breakdowns repaired after 3 days
  update eq_work_orders o set status = 'DONE', done_at = p_day + time '12:00', started_at = coalesce(started_at, o.opened_at) from demo_feed.log g where g.row_id = o.id and g.table_name = 'eq_work_orders' and g.run_day <= p_day - 3 and o.status = 'OPEN';

  -- subcontractor progress payments approved after 5 days; the payment run pays them
  update hakedis h set status = 'approved' from demo_feed.log g where g.row_id = h.id and g.table_name = 'hakedis' and g.run_day <= p_day - 5 and h.status = 'draft';
  update pr_runs r set status = 'approved', approved_at = p_day, approved_by = demo_feed.holder('finance', null, r.id::text) from demo_feed.log g where g.row_id = r.id and g.table_name = 'pr_runs' and g.run_day < p_day and r.status = 'calculated';

  if p_day <> demo_feed.office_day(p_day, 1) then return; end if;
  v_period := to_char(date_trunc('month', p_day) - interval '1 day', 'YYYY-MM');
  for p in select id from projects where is_active loop
    begin
      for x in select distinct on (h.po_id) h.* from hakedis h join po o on o.id = h.po_id where o.project_id = p.id order by h.po_id, h.period_no desc limit 3 loop
        continue when x.period_end >= (p_day - interval '1 month')::date + 27;
        continue when not exists (select 1 from hakedis_lines l join po_lines q on q.id = l.po_line_id where l.hakedis_id = x.id and l.cum_qty < q.qty);
        v_id := demo_feed.ins(p_day, p.id, 'hakedis', jsonb_build_object('po_id', x.po_id, 'org_id', x.org_id, 'period_no', x.period_no + 1, 'period_start', x.period_end + 1, 'period_end', p_day - 1, 'status', 'draft', 'retention_pct', x.retention_pct, 'advance_deduction', 0, 'price_escalation', 0, 'other_deductions', 0, 'vat_pct', x.vat_pct, 'created_by', x.created_by));
        insert into hakedis_lines (id, hakedis_id, po_line_id, cum_qty, org_id)
          select gen_random_uuid(), v_id, l.po_line_id, least(q.qty, round(l.cum_qty + q.qty * 0.08, 3)), l.org_id from hakedis_lines l join po_lines q on q.id = l.po_line_id where l.hakedis_id = x.id;
      end loop;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p.id, 'hakedis', sqlerrm); end;
    perform demo_feed.echo(p_day, p.id, 'qc_audits', w, jsonb_build_object('planned_on', p_day + 14, 'done_on', null, 'status', (select status from qc_audits order by planned_on desc limit 1)));
    perform demo_feed.echo(p_day, p.id, 'fin_cvr_adjustments', w, jsonb_build_object('period', v_period));
    for x in select distinct kpi_code from kpi_snapshots where project_id = p.id loop
      perform demo_feed.echo(p_day, p.id, 'kpi_snapshots', format('t.project_id = $1 and t.kpi_code = %L', x.kpi_code), jsonb_build_object('period', v_period));
    end loop;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.pay(p_gross numeric, p_days integer, p_month integer, p_prev_tax numeric, p_prev_mw numeric, pr pr_params)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare f numeric := p_days / 30.0; g numeric; base numeric := 0; se numeric; ue numeric; tb numeric; itc numeric; mw numeric; mwb numeric := 0; mwbefore numeric; full_mwb numeric; ex numeric := 0; sc numeric; sx numeric := 0; net numeric; er numeric; uer numeric;
begin
  g := round(p_gross * f, 2);
  if p_days > 0 then base := round(least(greatest(g, pr.sgk_floor * f), pr.sgk_ceiling * f), 2); end if;
  se := round(base * pr.sgk_employee_rate, 2); ue := round(base * pr.unemp_employee_rate, 2);
  tb := greatest(0, g - se - ue);
  itc := round(demo_feed.tax(p_prev_tax, tb, pr.tax_brackets::jsonb), 2);
  full_mwb := pr.min_wage_gross - round(pr.min_wage_gross * pr.sgk_employee_rate, 2) - round(pr.min_wage_gross * pr.unemp_employee_rate, 2);
  if p_days > 0 then mw := round(pr.min_wage_gross * f, 2); mwb := mw - round(mw * pr.sgk_employee_rate, 2) - round(mw * pr.unemp_employee_rate, 2); end if;
  mwbefore := coalesce(p_prev_mw, full_mwb * (p_month - 1));
  if pr.mw_tax_exempt then ex := least(itc, round(demo_feed.tax(mwbefore, mwb, pr.tax_brackets::jsonb), 2)); end if;
  sc := round(g * pr.stamp_rate, 2);
  if pr.mw_stamp_exempt then sx := least(sc, round(round(pr.min_wage_gross * f, 2) * pr.stamp_rate, 2)); end if;
  net := g - se - ue - (itc - ex) - (sc - sx);
  er := round(base * (pr.sgk_employer_rate - pr.employer_incentive_rate), 2); uer := round(base * pr.unemp_employer_rate, 2);
  return jsonb_build_object('days', p_days, 'gross', p_gross, 'overtime_hours', 0, 'overtime_pay', 0, 'additions', 0, 'total_gross', g, 'sgk_base', base, 'sgk_employee', se, 'unemp_employee', ue,
    'tax_base', tb, 'cum_tax_base', p_prev_tax + tb, 'cum_mw_base', mwbefore + mwb, 'income_tax', itc - ex, 'income_tax_exempt', ex, 'stamp_tax', sc - sx, 'stamp_exempt', sx, 'net_pay', net,
    'deductions', 0, 'advances', 0, 'payout', net, 'sgk_employer', er, 'unemp_employer', uer, 'employer_cost', g + er + uer);
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.payroll(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o record; e record; pr pr_params; v_run uuid; v_start date; v_end date; v_period text; v_days int; v_gross numeric; v_tax numeric; v_mw numeric; lo numeric; hi numeric; i int; j jsonb; v_by uuid;
begin
  if p_day <> demo_feed.office_day(p_day, 1) then return; end if;
  v_start := (date_trunc('month', p_day) - interval '1 month')::date; v_end := (date_trunc('month', p_day) - interval '1 day')::date; v_period := to_char(v_start, 'YYYY-MM');
  for o in select distinct org_id from pr_runs loop
    continue when exists (select 1 from pr_runs where org_id = o.org_id and period = v_period);
    select * into pr from pr_params where valid_from <= v_end and (org_id is null or org_id = o.org_id) order by valid_from desc, org_id nulls last limit 1;
    continue when pr.id is null;
    v_by := demo_feed.someone('pr_runs', null, v_period);
    v_run := demo_feed.ins(p_day, null, 'pr_runs', jsonb_build_object('org_id', o.org_id, 'period', v_period, 'status', 'draft', 'params_id', pr.id, 'note', 'Aylık bordro', 'created_by', v_by));
    for e in select h.id, h.start_date, h.end_date, c.wage, c.wage_kind from hr_employees h
              join lateral (select wage, wage_kind from hr_employee_pay q where q.employee_id = h.id and q.valid_from <= v_end order by q.valid_from desc limit 1) c on true
             where h.org_id = o.org_id and h.start_date <= v_end and (h.end_date is null or h.end_date >= v_start) loop
      v_days := case when e.start_date <= v_start and (e.end_date is null or e.end_date >= v_end) then 30
                     else greatest(0, least(30, least(coalesce(e.end_date, v_end), v_end) - greatest(e.start_date, v_start) + 1)) end;
      v_days := greatest(0, v_days - coalesce((select sum(least(l.end_date, v_end) - greatest(l.start_date, v_start) + 1)::int from hr_leaves l where l.employee_id = e.id and l.kind = 'unpaid' and l.status = 'approved' and l.start_date <= v_end and l.end_date >= v_start), 0));
      select l.cum_tax_base, l.cum_mw_base into v_tax, v_mw from pr_lines l join pr_runs r on r.id = l.run_id where l.employee_id = e.id and r.period >= to_char(v_start, 'YYYY') || '-01' and r.period < v_period order by r.period desc limit 1;
      if not found then v_tax := 0; v_mw := null; end if;
      v_gross := e.wage;
      if e.wage_kind = 'net' then
        lo := 0; hi := greatest(e.wage * 3, pr.min_wage_gross);
        for i in 1..40 loop
          v_gross := (lo + hi) / 2;
          if (demo_feed.pay(v_gross, 30, extract(month from v_start)::int, v_tax, v_mw, pr)->>'net_pay')::numeric < e.wage then lo := v_gross; else hi := v_gross; end if;
        end loop;
        v_gross := round(hi, 2);
      end if;
      j := demo_feed.pay(v_gross, v_days, extract(month from v_start)::int, v_tax, v_mw, pr);
      insert into pr_lines select (jsonb_populate_record(null::pr_lines, j || jsonb_build_object('id', gen_random_uuid(), 'org_id', o.org_id, 'run_id', v_run, 'employee_id', e.id,
         'missing_days_reason', case when v_days < 30 then '13' end, 'detail', jsonb_build_object('wage', e.wage, 'wage_kind', e.wage_kind)))).*;
    end loop;
    update pr_runs r set status = 'calculated', calculated_by = v_by, calculated_at = p_day, totals = (
      select jsonb_build_object('people', count(*), 'total_gross', sum(total_gross), 'net_pay', sum(net_pay), 'payout', sum(payout), 'income_tax', sum(income_tax), 'stamp_tax', sum(stamp_tax), 'sgk_employee', sum(sgk_employee), 'unemp_employee', sum(unemp_employee), 'sgk_employer', sum(sgk_employer), 'unemp_employer', sum(unemp_employer), 'employer_cost', sum(employer_cost)) from pr_lines where run_id = v_run)
      where r.id = v_run;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.pct(p_key text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
AS $function$ select (hashtext(p_key) & 2147483647) % 100 $function$
;

CREATE OR REPLACE FUNCTION demo_feed.site(p_day date, p_project uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c record; a record; x record; e record; v_rep uuid; v_id uuid; v_rev uuid; v_heads int; v_no text; v_job text; v_late int; v_i int := 0;
        v_prev daily_reports%rowtype;
begin
  if extract(isodow from p_day) = 7 then return; end if;
  select job_no into v_job from projects where id = p_project;
  v_no := 'DF-' || to_char(p_day, 'YYMMDD') || '-' || v_job;
  select * into v_prev from daily_reports r where r.project_id = p_project and r.report_date < p_day order by r.report_date desc limit 1;
  if v_prev.id is null or exists (select 1 from daily_reports where project_id = p_project and report_date = p_day) then return; end if;
  -- A finished job or one that has not started has nobody on site.
  if exists (select 1 from fin_prime_contracts pc where pc.project_id = p_project and (pc.status in ('draft', 'complete') or pc.start_date > p_day)) then return; end if;
  v_rep := demo_feed.ins(p_day, p_project, 'daily_reports', jsonb_build_object('project_id', p_project, 'org_id', v_prev.org_id, 'report_date', p_day,
     'weather', v_prev.weather, 'temp_min', v_prev.temp_min, 'temp_max', v_prev.temp_max, 'wind', v_prev.wind, 'work_stopped_hours', 0, 'status', v_prev.status, 'created_by', v_prev.created_by));
  for c in select distinct on (t.crew) t.crew, t.trade, t.vendor_id, t.wps_code, t.cost_code, t.headcount, t.created_by, t.org_id, round(avg(t.headcount) over (partition by t.crew))::int as usual
             from timesheets t where t.project_id = p_project and t.work_date between p_day - 45 and p_day - 1 order by t.crew, t.work_date desc loop
    v_heads := greatest(2, c.usual + demo_feed.pct(c.crew || p_day::text || 'h') % 5 - 2);
    -- Hours are per person, as in the timesheet register.
    perform demo_feed.ins(p_day, p_project, 'timesheets', jsonb_build_object('project_id', p_project, 'org_id', c.org_id, 'work_date', p_day, 'crew', c.crew, 'trade', c.trade,
       'vendor_id', c.vendor_id, 'wps_code', c.wps_code, 'cost_code', c.cost_code, 'headcount', v_heads, 'hours', 8, 'overtime_hours', case when demo_feed.pct(c.crew || p_day::text || 'm') < 15 then 2 else 0 end, 'created_by', c.created_by));
  end loop;
  for x in select d.number, d.doc_type, d.org_id from stock_docs d join demo_feed.log g on g.row_id = d.id and g.table_name = 'stock_docs'
            where d.project_id = p_project and d.doc_date = p_day loop
    perform demo_feed.ins(p_day, p_project, 'daily_report_lines', jsonb_build_object('report_id', v_rep, 'org_id', x.org_id, 'category', 'material',
       'description', case x.doc_type when 'receipt' then 'Ambara malzeme girişi: ' else 'Sahaya malzeme çıkışı: ' end || x.number));
  end loop;
  select count(*) into v_late from demo_feed.flow f join po p on p.id = f.po_id where f.project_id = p_project and f.stage = 'arrive' and p.delivery_date < p_day;
  if v_late > 0 then
    perform demo_feed.ins(p_day, p_project, 'daily_report_lines', jsonb_build_object('report_id', v_rep, 'org_id', v_prev.org_id, 'category', 'delay', 'description', v_late || ' geciken teslimat bekleniyor'));
  end if;
  select * into e from work_permits w where w.project_id = p_project and w.id not in (select row_id from demo_feed.log where table_name = 'work_permits')
     order by demo_feed.pct(w.id::text || p_day), w.id limit 1;
  if e.id is not null then
    perform demo_feed.ins(p_day, p_project, 'work_permits', jsonb_build_object('project_id', p_project, 'org_id', e.org_id, 'number', v_no || '-WP', 'permit_type', e.permit_type,
       'location', e.location, 'description', e.description, 'valid_from', p_day + time '05:00', 'valid_to', p_day + time '15:00', 'issuer', e.issuer, 'receiver', e.receiver,
       'risk_assessment_id', e.risk_assessment_id, 'status', 'open'));
  end if;
  if demo_feed.pct(p_project::text || p_day || 'hse') < 3 then
    select * into e from hse_events h where h.project_id = p_project and h.severity is not null and h.id not in (select row_id from demo_feed.log where table_name = 'hse_events')
       order by (h.event_type ilike '%near%') desc, demo_feed.pct(h.id::text || p_day), h.id limit 1;
    if e.id is not null then
      perform demo_feed.ins(p_day, p_project, 'hse_events', jsonb_build_object('project_id', p_project, 'org_id', e.org_id, 'number', v_no || '-HSE', 'event_date', p_day,
         'event_type', e.event_type, 'severity', e.severity, 'location', e.location, 'description', e.description, 'injured_count', 0, 'lost_days', 0, 'status', 'open'));
    end if;
  end if;
  perform demo_feed.rent_slips(p_day, p_project);
  for x in select q.id, q.asset_id, q.wps_code, q.cost_code, q.org_id from eq_assignments q where q.project_id = p_project and q.status = 'ON_SITE'
             and coalesce(q.actual_start, q.start_date) <= p_day and coalesce(q.actual_end, p_day) >= p_day
             and not exists (select 1 from eq_usage u where u.asset_id = q.asset_id and u.work_date = p_day)
            order by demo_feed.pct(q.asset_id::text || p_day), q.asset_id limit 6 loop
    continue when exists (select 1 from eq_usage u where u.asset_id = x.asset_id and u.work_date = p_day);
    v_i := demo_feed.pct(x.asset_id::text || p_day::text || 'u') % 4;
    perform demo_feed.ins(p_day, p_project, 'eq_usage', jsonb_build_object('asset_id', x.asset_id, 'assignment_id', x.id, 'project_id', p_project, 'org_id', x.org_id, 'work_date', p_day,
       'work_hours', 9 - v_i, 'standby_hours', v_i, 'breakdown_hours', 0, 'fuel_lt', coalesce(demo_feed.fuel(p_day, x.asset_id, 9 - v_i, v_i), 0), 'wps_code', x.wps_code, 'cost_code', x.cost_code, 'source', 'MANUAL'));
  end loop;
  if extract(isodow from p_day) = 5 then
    for a in select ac.id, ac.org_id, ac.wps_code, ac.progress from pl_activities ac join pl_schedules s on s.id = ac.schedule_id
              where s.project_id = p_project and ac.progress < 100 and ac.start_date <= p_day
                and not exists (select 1 from pl_progress pr where pr.activity_id = ac.id and pr.as_of >= p_day)
              order by ac.start_date, ac.id limit 8 loop
      v_i := 2 + demo_feed.pct(a.id::text || p_day) % 5;
      if exists (select 1 from demo_feed.flow f join po p on p.id = f.po_id join po_lines l on l.po_id = p.id
                  where f.project_id = p_project and f.stage = 'arrive' and p.delivery_date < p_day and l.wps_code = a.wps_code) then v_i := 1; end if;
      perform demo_feed.ins(p_day, p_project, 'pl_progress', jsonb_build_object('activity_id', a.id, 'org_id', a.org_id, 'as_of', p_day,
         'pct', least(100, greatest(a.progress, coalesce((select max(pr.pct) from pl_progress pr where pr.activity_id = a.id), 0)) + v_i)));
    end loop;
  end if;
end $function$
;

-- The day in two sentences: the job that took the most hours, the one that has just begun, and how many people were on site.
CREATE OR REPLACE FUNCTION demo_feed.day_text(p_from date, p_to date)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with d as (select r.id, r.work_done as old, (select sum(t.headcount) from timesheets t where t.project_id = r.project_id and t.work_date = r.report_date) as heads,
               (select array_agg(x.name order by x.hours desc, x.name) from (select j.name, sum(l.qty * j.hours) as hours from daily_report_lines l join st_jobs j on j.id = l.job_id where l.report_id = r.id and l.category = 'progress' group by 1) x) as jobs
              from daily_reports r where r.report_date between p_from and p_to),
    n as (select d.id, case when d.old is not null then regexp_replace(d.old, 'Sahada \d+ kişi çalıştı', 'Sahada ' || d.heads || ' kişi çalıştı')
               else case when cardinality(d.jobs) > 1 then d.jobs[1] || ' devam etti; ' || d.jobs[cardinality(d.jobs)] || ' için hazırlık yapıldı. ' else '' end || 'Sahada ' || d.heads || ' kişi çalıştı.' end as txt,
             case when d.old is null and cardinality(d.jobs) > 1 then d.jobs[cardinality(d.jobs)] end as next from d where d.heads > 0)
  update daily_reports r set work_done = n.txt, planned_tomorrow = coalesce(r.planned_tomorrow, n.next) from n where n.id = r.id and r.work_done is distinct from n.txt
$function$
;

-- What the crews finished, why hours were lost, and the talks before work (0147). Every crew has its own pace; about one day in fourteen something is missing.
CREATE OR REPLACE FUNCTION demo_feed.crews(p_from date, p_to date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_to date := coalesce(p_to, p_from);
begin
  with t as (select t.org_id, t.project_id, t.work_date, t.crew, r.id as report_id, sum(t.headcount * (t.hours + t.overtime_hours)) as spent, extract(week from t.work_date)::int as week,
               demo_feed.pct(t.project_id::text || t.crew || 'ekip') as base, demo_feed.pct(t.project_id::text || t.crew || t.work_date || 'gun') as noise, demo_feed.pct(t.crew || t.project_id::text || t.work_date || 'kayip') as lost
              from timesheets t join daily_reports r on r.project_id = t.project_id and r.report_date = t.work_date where t.work_date between p_from and v_to group by 1, 2, 3, 4, 5),
    j as (select j.*, row_number() over (partition by j.project_id, j.crew order by j.name) - 1 as k, count(*) over (partition by j.project_id, j.crew) as n from st_jobs j where j.is_active and j.crew is not null),
    q as (select t.*, j.id as job_id, j.name, j.unit, j.work_code, t.spent * case when j.n = 1 or t.noise >= 45 then 1 when j.k = (t.week + t.base) % j.n then 0.7 else 0.3 end
               * (0.86 + t.base * 0.0028) * (0.92 + t.noise * 0.0016) * case when t.lost < 7 then 0.72 else 1 end / j.hours as qty
            from t join j on j.project_id = t.project_id and j.crew = t.crew and (j.k = (t.week + t.base) % j.n or t.noise < 45 and j.k = (t.week + t.base + 1) % j.n)
           where t.noise not between 60 and 64)
  insert into daily_report_lines(report_id, org_id, category, description, qty, unit, wps_code, crew, job_id)
    select q.report_id, q.org_id, 'progress', q.name, round(q.qty, case when q.qty >= 50 then 0 when q.qty >= 8 then 1 else 2 end), q.unit, q.work_code, q.crew, q.job_id from q
     where q.qty > 0.05 and not exists (select 1 from daily_report_lines x where x.report_id = q.report_id and x.crew = q.crew and x.job_id is not null);
  with t as (select t.org_id, t.project_id, t.work_date, t.crew, r.id as report_id, sum(t.headcount * (t.hours + t.overtime_hours)) as spent, demo_feed.pct(t.crew || t.project_id::text || t.work_date || 'neden') as why
              from timesheets t join daily_reports r on r.project_id = t.project_id and r.report_date = t.work_date where t.work_date between p_from and v_to and demo_feed.pct(t.crew || t.project_id::text || t.work_date || 'kayip') < 7 group by 1, 2, 3, 4, 5)
  insert into daily_report_lines(report_id, org_id, category, description, qty, unit, crew, reason)
    select t.report_id, t.org_id, 'delay', w.txt, greatest(4, round(t.spent * 0.25 / 4) * 4), 'h', t.crew, w.r
      from t join (values (0, 24, 'material', 'Malzeme öğleden sonra geldi'), (25, 39, 'previous', 'Önceki ekibin işi bitmedi'), (40, 52, 'equipment', 'Vinç başka yerdeydi'), (53, 65, 'drawing', 'Güncel çizim beklendi'),
        (66, 74, 'permit', 'Çalışma izni geç açıldı'), (75, 88, 'weather', 'Yağmur nedeniyle ara verildi'), (89, 99, 'crew', 'Ekip eksik geldi')) w(a, b, r, txt) on t.why between w.a and w.b
     where not exists (select 1 from daily_report_lines x where x.report_id = t.report_id and x.crew = t.crew and x.reason is not null);
  perform demo_feed.day_text(p_from, v_to);
  -- Each crew has its own weekday for the talk; about one in eight is left out.
  with t as (select distinct on (t.project_id, t.crew, t.work_date) t.org_id, t.project_id, t.work_date, t.crew, t.trade, t.headcount, extract(week from t.work_date)::int as week from timesheets t where t.work_date between p_from and v_to),
    d as (select t.*, demo_feed.pct(t.project_id::text || t.crew || t.week) as h, (select o.job_no from projects o where o.id = t.project_id) as job from t where extract(isodow from t.work_date) = 1 + demo_feed.pct(t.crew || t.project_id::text) % 5)
  insert into hse_talks(org_id, project_id, held_on, topic_id, title, crew, led_by, people, minutes, note, created_by, created_at)
    select d.org_id, d.project_id, d.work_date, o.id, o.title, d.crew, w.name, greatest(1, d.headcount - d.h % 4), case when d.h % 3 = 0 then 15 else 10 end,
        case when d.h < 6 then 'Eksik eldivenler aynı gün tamamlandı.' when d.h > 94 then 'Merdiven boşluğundaki aydınlatma soruldu, elektrik ekibine iletildi.' end, w.user_id, d.work_date + time '07:45'
      from d join lateral (select (case d.trade when 'welder' then array['hot_work','gear','electric','cold','confined'] when 'formwork' then array['height','scaffold','formwork','tidy','falling','wind'] when 'rebar' then array['rebar','by_hand','crane','height','cold']
               when 'concrete' then array['formwork','cold','machines','electric'] when 'electrician' then array['electric','ladder','height','tidy'] when 'fitter' then array['hand_tools','ladder','hot_work','by_hand','confined','chemicals'] when 'operator' then array['machines','traffic','crane','digging','wind']
               else array['tidy','by_hand','digging','new_people','emergency','near_miss'] end) as codes) c on true
        join hse_topics o on o.org_id = d.org_id and o.code = c.codes[1 + (d.week + d.h) % array_length(c.codes, 1)]
        join lateral (select e.user_id, e.first_name || ' ' || e.last_name as name from hr_employees e where e.org_id = d.org_id and e.user_id is not null and e.position_code = any (array['ISG-01','ISG-02','INS-SS1','ALT-SS1']) order by demo_feed.pct(e.position_code || d.job || d.week % 2), e.position_code limit 1) w on true
     where d.h not between 6 and 17
       and not exists (select 1 from hse_talks x where x.project_id = d.project_id and x.crew = d.crew and x.held_on between d.work_date - 5 and d.work_date);
end $function$
;

-- ── Vehicles that this flow did not send out itself (TRP-…, AH-TRP-…) ────────
-- Each one gets a fate on the first day it is seen: when it arrives, and what holds it up on the way. A vehicle that has unloaded goes back and takes the next load.
create table if not exists demo_feed.trip (
  code text primary key, leave_on date not null, arrive_on date not null, hold_from date, hold_days int not null default 0, state text, why text, place text, lat numeric, lng numeric, next_on date);

CREATE OR REPLACE FUNCTION demo_feed.trip_legs(p_code text)
 RETURNS TABLE(n integer, nm text, la numeric, lo numeric, border text, frac numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with l as (select seq, name, lat, lng, border_point, lag(lat) over w as a, lag(lng) over w as b from lg_trip_leg where trip_code = p_code window w as (order by seq)),
  c as (select l.*, sum(coalesce(sqrt((lat - a)::float8 ^ 2 + ((lng - b)::float8 * cos(radians(lat::float8))) ^ 2), 0)) over (order by seq) as till from l)
  select row_number() over (order by seq)::int, name, lat, lng, border_point, coalesce(till / nullif(max(till) over (), 0), 0)::numeric from c order by seq $function$
;

-- Where a vehicle is after this share of its road.
CREATE OR REPLACE FUNCTION demo_feed.trip_at(p_code text, p_frac numeric)
 RETURNS TABLE(la numeric, lo numeric, place text, ahead text, sea boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with l as (select * from demo_feed.trip_legs(p_code)), q as (select least(1, greatest(0, p_frac)) as at)
  select round(a.la + (b.la - a.la) * f, 5), round(a.lo + (b.lo - a.lo) * f, 5), case when f > 0.97 then b.nm else a.nm end, b.nm, 'FERRY' in (coalesce(a.border, ''), coalesce(b.border, '')) and f < 0.97
  from l b join l a on a.n = b.n - 1 cross join q cross join lateral (select case when b.frac = a.frac then 1 else (q.at - a.frac) / (b.frac - a.frac) end as f) x
  where q.at between a.frac and b.frac order by b.n limit 1 $function$
;

-- The papers that travel with a vehicle; one trip in six misses one.
CREATE OR REPLACE FUNCTION demo_feed.trip_docs(p_code text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(d.name order by d.n), '[]') from lg_trip k cross join lateral (values (1, 'CMR / e-CMR', true), (2, 'Ticari fatura', true), (3, 'Paket listesi', true), (4, 'Taşıma PO (call-off)', true),
      (5, 'T1 transit beyannamesi', exists (select 1 from lg_trip_leg l where l.trip_code = k.code and l.border_point is not null)), (6, 'Gabari izin belgesi', k.load_type = 'OOG'), (7, 'Güzergâh etüdü', k.load_type = 'OOG'), (8, 'Kaldırma planı', k.load_type = 'OOG')) d(n, name, needed)
   where k.code = p_code and d.needed and not (demo_feed.pct(p_code || 'doc') < 16 and d.n = 1 + demo_feed.pct(p_code || 'gap') % 5) $function$
;

-- The fate of one vehicle: half of them come on the day, a third lose some days, a few wait for weeks.
CREATE OR REPLACE FUNCTION demo_feed.trip_fate(p_day date, t lg_trip)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_done numeric := least(1, coalesce(t.km_done, 0)::numeric / nullif(t.route_km, 0)); v_luck int := demo_feed.pct(t.code || 'luck'); v_pick int := demo_feed.pct(t.code || 'why'); d int := demo_feed.pct(t.code || 'days');
        v_leave date; v_base date; v_wait int; v_from date; v_state text; v_why text; b record; f record; v_stuck boolean := t.status in ('BORDER', 'CUSTOMS', 'DELAYED');
begin
  v_leave := case when t.status = 'PLANNED' then greatest(p_day + d % 10, coalesce(t.departed_at::date, p_day)) when t.status = 'LOADING' then greatest(p_day, coalesce(t.departed_at::date, p_day)) else coalesce(t.departed_at::date, p_day - 1) end;
  v_base := case when t.status = 'ARRIVED' then least(p_day - 1, t.eta_system::date) else greatest(coalesce(t.eta_system, t.eta_carrier, t.eta_contract)::date, p_day, v_leave + greatest(1, ceil(t.route_km / 450.0)::int)) end;
  if t.code like 'AH-%' and t.status <> 'ARRIVED' then v_base := greatest(p_day, least(v_base, v_leave + ceil(t.route_km / 300.0)::int + 2 + d % 2)); end if;
  v_wait := case when t.status = 'ARRIVED' then 0 when v_stuck and v_luck < 90 then 2 + d % 5 when v_luck < 55 then 0 when v_luck < 85 then 1 + d % 4 when v_luck < case when p_day > '2026-11-25' then 98 else 94 end then 5 + d % 6 else 26 + d % 16 end;
  if v_wait > 0 then
    select * into b from demo_feed.trip_legs(t.code) l where l.border not in ('FERRY', 'DE/PL', 'RO/BG') and l.frac >= v_done - 0.03 order by l.n limit 1;
    select * into f from demo_feed.trip_legs(t.code) l where l.border = 'FERRY' and l.frac >= v_done - 0.03 order by l.n limit 1;
    if v_wait >= 20 and (b.n is not null or t.status in ('BORDER', 'CUSTOMS')) then
      v_state := 'CUSTOMS'; v_why := (array['Menşe şahadetnamesi reddedildi, üretici yenisini hazırlıyor.', 'Gümrük kıymet farkı buldu, teminat ve ek belge istedi.'])[1 + v_pick % 2];
    elsif v_wait >= 20 then v_state := 'DELAYED'; v_why := (array['Yükte hasar görüldü, sigorta eksperinin raporu bekleniyor.', 'Araç kaza yaptı, yükün başka araca aktarılması bekleniyor.', 'Nakliyeci alacağı ödenmeden yola devam etmiyor, görüşme sürüyor.'])[1 + v_pick % 3];
    elsif f.n is not null and (t.status = 'ON_FERRY' or v_pick < 45) then v_state := 'ON_FERRY'; v_why := 'Denizde fırtına var, feribot seferi ertelendi.'; b := f;
    elsif t.load_type = 'OOG' and v_pick < 60 then v_state := 'DELAYED'; v_why := 'Gabari geçiş izninin süresi doldu, yenisi bekleniyor.';
    elsif t.status = 'CUSTOMS' or (b.n is not null and t.status <> 'BORDER' and v_pick % 2 = 0) then
      v_state := 'CUSTOMS'; v_why := (array['Yük kırmızı hatta düştü, fiziki muayene bekleniyor.', 'Paket listesi faturayla uyuşmuyor, düzeltilmiş belge istendi.', 'Menşe şahadetnamesinin aslı bekleniyor.'])[1 + v_pick % 3];
    elsif b.n is not null or t.status = 'BORDER' then
      v_state := 'BORDER'; v_why := (array['Sınırda uzun kuyruk var, araç sırada bekliyor.', case when v_wait <= 2 then 'Sınır kapısının sistemi kapalı, işlem yapılamıyor.' else 'Sınırda aracın geçiş belgesi eksik çıktı, yenisi bekleniyor.' end])[1 + v_pick % 2];
    else v_state := 'DELAYED'; v_why := case when v_wait <= 3 then (array['Çekici arızalandı, yedek çekici yola çıktı.', 'Şoför hastalandı, yedek şoför yönlendirildi.', 'Kötü hava yüzünden yol ağır taşıtlara kapandı.', 'Şantiye boşaltma gününü öteledi, araç yakındaki parkta bekliyor.'])[1 + v_pick % 4]
        else (array['Çekici arızalandı, yedek parça bekleniyor.', 'Şantiye boşaltma gününü öteledi, araç yakındaki parkta bekliyor.'])[1 + v_pick % 2] end;
    end if;
    -- the wait begins where it happens: at the border when the vehicle gets there, otherwise on the second half of the road
    v_from := case when v_stuck then p_day when v_state in ('BORDER', 'CUSTOMS', 'ON_FERRY') and b.n is not null then v_leave + ceil((v_base - v_leave) * b.frac)::int else v_leave + ceil((v_base - v_leave) * 0.7)::int end;
    v_from := least(greatest(v_from, p_day, v_leave + 1), v_base);
  end if;
  insert into demo_feed.trip (code, leave_on, arrive_on, hold_from, hold_days, state, why) values (t.code, v_leave, v_base + v_wait, v_from, v_wait, v_state, v_why) on conflict do nothing;
  if v_wait = 0 then return; end if;
  if v_state in ('BORDER', 'CUSTOMS', 'ON_FERRY') and b.n is not null then
    update demo_feed.trip set place = b.nm, lat = b.la, lng = b.lo where code = t.code;
    if v_stuck then update lg_trip set km_done = round(route_km * b.frac) where code = t.code; end if;
  elsif v_state = 'CUSTOMS' then                                                                                -- no border on this road: the papers wait at the loading port
    update demo_feed.trip q set place = t.origin || ' Limanı gümrüğü', lat = l.la, lng = l.lo from demo_feed.trip_legs(t.code) l where q.code = t.code and l.n = 1;
    update lg_trip set km_done = 0 where code = t.code;
  elsif v_stuck then
    update demo_feed.trip q set place = l.place, lat = l.la, lng = l.lo from demo_feed.trip_at(t.code, v_done) l where q.code = t.code;
  end if;
end $function$
;

-- The same vehicle, the same road, the next load.
CREATE OR REPLACE FUNCTION demo_feed.trip_next(p_day date, t lg_trip)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_no text; v_code text; v_ship text; v_len int; v_go timestamptz := p_day + 1 + time '05:00'; c record; v_load int := 0;
begin
  select lpad((max(substring(code from '^TRP-[A-Z]+-(\d+)$')::int) + 1)::text, 3, '0') into v_no from lg_trip where code ~ '^TRP-[A-Z]+-\d+$';
  v_code := 'TRP-' || t.project_code || '-' || v_no;
  v_len := greatest(ceil(t.route_km / 450.0)::int, least(16, coalesce(t.eta_contract::date - t.departed_at::date, 0)));
  insert into lg_trip select (jsonb_populate_record(t, jsonb_build_object('code', v_code, 'status', 'LOADING', 'km_done', 0, 'lat', l.la, 'lng', l.lo, 'place', l.nm, 'next_point', (select g.nm from demo_feed.trip_legs(t.code) g where g.n = 2), 'last_ping', p_day + time '05:00', 'last_src', 'TEL',
      'departed_at', v_go, 'eta_contract', v_go + make_interval(days => v_len), 'eta_carrier', v_go + make_interval(days => v_len, hours => 1), 'eta_system', v_go + make_interval(days => v_len, hours => 2), 'ros', p_day + 1 + v_len + 3 + demo_feed.pct(v_code || 'ros') % 12, 'ros_risk', false, 'slot_day', null,
      'freight_eur', round(t.freight_eur * (0.96 + demo_feed.pct(v_code || 'eur') % 9 / 100.0)), 'transport_po_code', regexp_replace(t.transport_po_code, '\d+$', '0' || v_no),
      'transport_po', t.transport_po || jsonb_build_object('code', regexp_replace(t.transport_po_code, '\d+$', '0' || v_no), 'date', p_day - 3), 'documents', '[]'::jsonb))).*
    from demo_feed.trip_legs(t.code) l where l.n = 1;
  insert into lg_trip_leg (trip_code, seq, name, lat, lng, border_point, org_id) select v_code, seq, name, lat, lng, border_point, org_id from lg_trip_leg where trip_code = t.code;
  update lg_trip set documents = demo_feed.trip_docs(v_code) where code = v_code;
  insert into lg_handling_unit (trip_code, mark_no, l_m, w_m, h_m, weight_kg, cog_note, org_id) select v_code, 'HU-' || v_no || '-1', l_m, w_m, h_m, weight_kg, cog_note, org_id from lg_handling_unit where trip_code = t.code limit 1;
  for c in select * from lg_consignment where trip_code = t.code order by id loop
    v_load := v_load + 1;
    v_ship := case when c.shipment_code is not null then 'SHP-' || t.project_code || '-' || v_no || v_load end;
    insert into lg_consignment (trip_code, owner, shipment_code, package_code, po_code, po_line_no, mr_code, rfq_code, supplier, item_code, description, qty, uom, weight_kg, volume_m3, wps_code, third_party_name, pickup, drop_point, org_id)
      values (v_code, c.owner, v_ship, case when c.package_code is not null then v_ship || '-P01' end, c.po_code, c.po_line_no, c.mr_code, c.rfq_code, c.supplier, c.item_code, c.description, c.qty, c.uom, c.weight_kg, c.volume_m3, c.wps_code, c.third_party_name, c.pickup, c.drop_point, c.org_id);
    insert into lg_demo_chain (code, body, org_id) select v_ship, replace(body::text, c.shipment_code, v_ship)::jsonb, org_id from lg_demo_chain where code = c.shipment_code on conflict do nothing;
  end loop;
  insert into lg_trip_task (key, trip_code, title, assignee, role, status, due, priority, org_id)
    select v_code || '-T' || row_number() over (order by key), v_code, title, assignee, role, 'To Do', due + (v_go::date - t.departed_at::date), priority, org_id from lg_trip_task
     where trip_code = t.code and title not like 'ETA (%' and title not like 'Gecikme nedeni%' and title not like '%beyannamesi takibi' and title not like 'Şoför sürüş%';
  update lg_tracker set trip_code = v_code where trip_code = t.code;
  insert into lg_driver_report (trip_code, ts, kind, text, org_id) values (v_code, p_day + time '05:00', 'STATUS', 'Araç yükleme rampasında, yükleme başladı.', t.org_id);
  return v_code;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.trips(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t lg_trip; x demo_feed.trip; a record; s record; v_now timestamptz := p_day + time '05:00'; v_frac numeric; v_lost int; v_held boolean; v_trk text; v_who text; v_eta timestamptz;
begin
  for t in select k.* from lg_trip k where (k.code like 'TRP-%' or k.code like 'AH-TRP-%') and k.status <> 'UNLOADED' and (k.last_ping is null or k.last_ping < p_day) and not exists (select 1 from demo_feed.trip q where q.code = k.code) loop
    begin perform demo_feed.trip_fate(p_day, t);
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'trip_fate ' || t.code, sqlerrm); end;
  end loop;

  for t in select k.* from lg_trip k join demo_feed.trip q on q.code = k.code where k.status <> 'UNLOADED' loop
    begin
      select * into x from demo_feed.trip where code = t.code;
      if p_day < x.leave_on then
        update lg_trip set status = case when p_day >= x.leave_on - 1 then 'LOADING' else 'PLANNED' end, last_ping = v_now where code = t.code;
        continue;
      end if;
      select code into v_trk from lg_tracker where trip_code = t.code and kind <> 'AIRTAG' order by (kind = 'TELEMATICS') desc, code limit 1;
      v_eta := x.arrive_on + coalesce(t.eta_system, v_now)::time;
      if t.status = 'ARRIVED' and p_day > x.arrive_on then                                                     -- unloaded, papers signed
        update lg_trip set status = 'UNLOADED', km_done = route_km, last_ping = v_now where code = t.code;
        insert into lg_position_event (trip_code, tracker_code, ts, lat, lng, place, source, speed_kmh, event_type, accuracy_m, org_id) values (t.code, v_trk, v_now, t.lat, t.lng, t.destination, 'TEL', 0, 'STOP_UNLOAD', 25, t.org_id);
        insert into lg_driver_report (trip_code, ts, kind, text, org_id) values (t.code, v_now, 'PHOTO', 'Boşaltma bitti, CMR imzalandı, fotoğrafları yüklendi.', t.org_id);
        update lg_trip_task set status = 'Done' where trip_code = t.code and role is distinct from 'FIN';
        update demo_feed.trip set next_on = case when t.code like 'TRP-%' then p_day + ceil(t.route_km / 500.0)::int + 2 + demo_feed.pct(t.code || 'next') % 6 end where code = t.code;
        for s in select distinct h.id, h.project_id, h.po_id, h.consignment_id from lg_consignment c join shipments h on h.scn = c.shipment_code where c.trip_code = t.code and h.status <> 'at_site' loop
          update consignments set ata = coalesce(ata, p_day - 1), ata_port = coalesce(ata_port, p_day - 2) where id = s.consignment_id;
          update lg_shipment_exceptions set status = 'closed', closed_at = p_day where shipment_id = s.id and closed_at is null;
          insert into demo_feed.flow(project_id, kind, stage, due, po_id, shipment_id) select s.project_id, 'dlv', 'arrive', p_day, s.po_id, s.id
            where s.po_id is not null and not exists (select 1 from demo_feed.flow f where f.shipment_id = s.id);
        end loop;
        continue;
      end if;
      if p_day >= x.arrive_on then                                                                             -- at the site gate
        select * into a from demo_feed.trip_at(t.code, 1);
        update lg_trip set status = 'ARRIVED', km_done = route_km, lat = a.la, lng = a.lo, place = t.destination, next_point = t.destination, eta_system = v_eta, last_ping = v_now, departed_at = coalesce(departed_at, x.leave_on + time '05:00') where code = t.code;
        if t.status <> 'ARRIVED' then
          insert into lg_position_event (trip_code, tracker_code, ts, lat, lng, place, source, speed_kmh, event_type, accuracy_m, org_id) values (t.code, v_trk, v_now, a.la, a.lo, t.destination, 'TEL', 18, 'DRIVE', 25, t.org_id);
          insert into lg_driver_report (trip_code, ts, kind, text, org_id) values (t.code, v_now, 'STATUS', 'Şantiyeye varıldı, boşaltma sırası bekleniyor.', t.org_id);
          update lg_trip_task set status = 'In Progress' where trip_code = t.code and title like 'Varışta%';
        end if;
        continue;
      end if;

      -- on the road, or held up
      v_held := x.hold_days > 0 and p_day >= x.hold_from and p_day < x.hold_from + x.hold_days;
      v_lost := case when x.hold_days > 0 then least(greatest(p_day - x.hold_from, 0), x.hold_days) else 0 end;
      v_frac := least(0.97, greatest(coalesce(t.km_done, 0)::numeric / nullif(t.route_km, 0), (p_day - x.leave_on - v_lost)::numeric / greatest(1, x.arrive_on - x.leave_on - x.hold_days)));
      select * into a from demo_feed.trip_at(t.code, v_frac);
      if v_held and x.place is null then update demo_feed.trip set place = a.place, lat = a.la, lng = a.lo where code = t.code returning * into x; end if;
      update lg_trip set km_done = case when v_held then km_done else round(route_km * v_frac) end, last_ping = v_now, last_src = 'TEL', departed_at = case when t.status in ('PLANNED', 'LOADING') then v_now else departed_at end,
        lat = case when v_held then x.lat else a.la end, lng = case when v_held then x.lng else a.lo end, place = case when v_held then x.place else a.place end, next_point = a.ahead,
        status = case when v_held then x.state when a.sea then 'ON_FERRY' when x.hold_days > 0 and p_day >= x.hold_from and x.arrive_on > coalesce(ros, x.arrive_on) then 'DELAYED' else 'IN_TRANSIT' end,
        eta_system = case when x.hold_days > 0 and p_day >= x.hold_from then v_eta when eta_system::date < p_day or t.status in ('PLANNED', 'LOADING') then (x.arrive_on - x.hold_days) + eta_system::time else eta_system end,
        ros_risk = case when x.hold_days > 0 and p_day >= x.hold_from then x.arrive_on > coalesce(ros, x.arrive_on) else ros_risk end where code = t.code;
      if t.status in ('PLANNED', 'LOADING') then
        insert into lg_driver_report (trip_code, ts, kind, text, org_id) values (t.code, v_now, 'STATUS', 'Yükleme bitti, mühür takıldı, yola çıktım.', t.org_id);
        update shipments set status = 'on_way' where status = 'ready' and scn in (select shipment_code from lg_consignment where trip_code = t.code);
      end if;
      insert into lg_position_event (trip_code, tracker_code, ts, lat, lng, place, source, speed_kmh, event_type, accuracy_m, org_id)
        select t.code, v_trk, e.ts, case when v_held then x.lat else a.la end, case when v_held then x.lng else a.lo end, case when v_held then x.place else a.place end, 'TEL', e.v, e.k, 25, t.org_id
        from (select v_now - interval '10 hours' as ts, 0 as v, 'STOP_REST' as k where not v_held and p_day > x.leave_on union all
              select v_now, case when v_held then 0 else 58 + demo_feed.pct(t.code || p_day) % 18 end, case when not v_held then 'DRIVE' when x.state in ('BORDER', 'CUSTOMS') then 'STOP_BORDER' when x.state = 'ON_FERRY' then 'STOP_FERRY' else 'STOP_REST' end) e;
      v_who := case when x.state in ('CUSTOMS', 'BORDER') then 'Seda Başaran (Gümrük ve Dış Ticaret Uzmanı)' else 'Tuncay Erol (Lojistik Uzmanı)' end;
      if v_held and p_day = x.hold_from then
        insert into lg_driver_report (trip_code, ts, kind, text, org_id) values (t.code, v_now, case when x.state in ('CUSTOMS', 'BORDER') then 'BORDER' else 'DELAY' end, x.why, t.org_id);
        insert into lg_trip_note (trip_code, ts, author, text, org_id) values (t.code, v_now + interval '2 hours', v_who, x.why || ' Yeni varış tarihi ' || to_char(x.arrive_on, 'DD.MM.YYYY') || '.', t.org_id);
        update shipments set status = 'at_port' where x.state = 'CUSTOMS' and status = 'on_way' and scn in (select shipment_code from lg_consignment where trip_code = t.code);
      elsif v_held and (p_day - x.hold_from) % 7 = 0 then
        insert into lg_trip_note (trip_code, ts, author, text, org_id) values (t.code, v_now + interval '2 hours', v_who, 'Arandı, durum aynı: ' || x.why, t.org_id);
      elsif x.hold_days > 0 and p_day = x.hold_from + x.hold_days then
        insert into lg_driver_report (trip_code, ts, kind, text, org_id) values (t.code, v_now, 'STATUS', 'Bekleme bitti, yola devam ediyorum.', t.org_id);
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'trips ' || t.code, sqlerrm);
    end;
  end loop;

  -- the freight invoice is handled after the trip; the vehicle takes its next load
  update lg_trip_task k set status = 'Done' from lg_trip g where g.code = k.trip_code and g.status = 'UNLOADED' and k.role = 'FIN' and k.status <> 'Done' and k.due < p_day;
  for t in select k.* from lg_trip k join demo_feed.trip q on q.code = k.code where k.status = 'UNLOADED' and q.next_on <= p_day order by q.next_on, k.code limit 8 loop
    exit when (select count(*) from lg_trip where code like 'TRP-%' and status <> 'UNLOADED') >= 60;
    begin
      perform demo_feed.trip_next(p_day, t);
      update demo_feed.trip set next_on = null where code = t.code;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'trip_next ' || t.code, sqlerrm); end;
  end loop;
end $function$
;

-- The hourly signal: a vehicle on the road is a little further, one that waits says that it is still there.
CREATE OR REPLACE FUNCTION demo_feed.pings()
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with o as (
    select k.code, k.route_km, k.km_done, now() - make_interval(mins => demo_feed.pct(k.code) % 25) as at, greatest(0, extract(epoch from now() - k.last_ping) / 3600.0)::numeric as h,
           greatest(1, coalesce(q.arrive_on - q.leave_on - q.hold_days, k.eta_system::date - k.departed_at::date))::numeric as days,
           k.status = 'IN_TRANSIT' or (k.status = 'DELAYED' and not coalesce(q.hold_days > 0 and (now() at time zone 'UTC')::date >= q.hold_from and (now() at time zone 'UTC')::date < q.hold_from + q.hold_days, false)) as moves
      from lg_trip k left join demo_feed.trip q on q.code = k.code where k.status not in ('UNLOADED', 'PLANNED') and k.last_ping between now() - interval '3 days' and now() - interval '30 minutes'),
  p as (select o.*, least(greatest(o.route_km * 0.97, o.km_done), o.km_done + o.route_km * o.h / (24 * o.days)) as km from o)
  update lg_trip k set last_ping = p.at, km_done = case when p.moves then round(p.km) else k.km_done end, lat = case when p.moves then coalesce(a.la, k.lat) else k.lat end, lng = case when p.moves then coalesce(a.lo, k.lng) else k.lng end,
         place = case when p.moves then coalesce(a.place, k.place) else k.place end, next_point = case when p.moves then coalesce(a.ahead, k.next_point) else k.next_point end
    from p left join lateral demo_feed.trip_at(p.code, p.km / nullif(p.route_km, 0)) a on p.moves where k.code = p.code;
  update lg_tracker d set last_fetch = k.last_ping from lg_trip k where k.code = d.trip_code and k.status <> 'UNLOADED' and d.active and d.last_fetch < k.last_ping $function$
;

-- Some steps are done by the app's own functions, which ask who is calling: this names the person of the demo company for the rest of the transaction.
CREATE OR REPLACE FUNCTION demo_feed.act_as(p_user uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select set_config('request.jwt.claims', case when p_user is null then '' else json_build_object('sub', p_user, 'role', 'authenticated')::text end, true), set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true),
    set_config('test.uid', coalesce(p_user::text, ''), true) $function$
;

-- A rented machine has its slip every working day, because its invoice is checked against the slips; now and then one is forgotten or the machine breaks down.
CREATE OR REPLACE FUNCTION demo_feed.rent_slips(p_day date, p_project uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; h int; w int;
begin
  for x in select distinct on (r.asset_id) q.id, q.asset_id, q.wps_code, q.cost_code, q.org_id from eq_rentals r join eq_assignments q on q.asset_id = r.asset_id and q.project_id = p_project and q.status = 'ON_SITE' and coalesce(q.actual_start, q.start_date) <= p_day and coalesce(q.actual_end, p_day) >= p_day
             where r.status in ('ON_HIRE', 'OFF_HIRE_REQ', 'OFF_HIRED') and r.on_hire <= p_day and coalesce(r.off_hire, p_day) >= p_day and not exists (select 1 from eq_usage u where u.asset_id = r.asset_id and u.work_date = p_day) order by r.asset_id, q.id loop
    h := demo_feed.pct(x.asset_id::text || p_day || 'kira'); w := demo_feed.pct(x.asset_id::text || p_day || 'u') % 4;
    continue when h < 3;
    perform demo_feed.ins(p_day, p_project, 'eq_usage', jsonb_build_object('asset_id', x.asset_id, 'assignment_id', x.id, 'project_id', p_project, 'org_id', x.org_id, 'work_date', p_day, 'work_hours', case when h > 97 then 3 else 9 - w end,
       'standby_hours', case when h > 97 then 2 else w end, 'breakdown_hours', case when h > 97 then 4 else 0 end, 'fuel_lt', coalesce(demo_feed.fuel(p_day, x.asset_id, case when h > 97 then 3 else 9 - w end, w), 0), 'wps_code', x.wps_code, 'cost_code', x.cost_code, 'source', 'MANUAL', 'note', case when h > 97 then 'Arıza nedeniyle duruş.' end));
  end loop;
end $function$
;

-- The invoice of a rental firm for one month: as our own slips count, now and then with a mistake that the check finds.
CREATE OR REPLACE FUNCTION demo_feed.rent_bill(p_period text, p_vendor uuid, p_day date)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid; v_lines jsonb; v_first date := (p_period || '-01')::date; v_last date := (v_first + interval '1 month')::date - 1; v_no text;
begin
  if exists (select 1 from eq_rental_bills b where b.vendor_id = p_vendor and b.period = p_period) then return null; end if;
  select upper(string_agg(left(w, 1), '' order by n)) into v_no from vendors v, regexp_split_to_table(translate(v.name, 'ıİçÇğĞöÖşŞüÜ', 'iIcCgGoOsSuU') || ' X', '\s+') with ordinality q(w, n) where v.id = p_vendor and n <= 3;
  perform demo_feed.act_as(demo_feed.someone('invoices', null, p_period));
  select jsonb_agg(jsonb_build_object('rental', x.id, 'amount', x.due + x.extra + case when x.off_hire between v_first and v_last then x.rate - x.due when x.down_days >= 0.8 and x.h < 45 then round(x.rate * x.days / x.month_days, 2) - x.due when x.h = 7 then round(x.due * 0.05, 2) else 0 end,
           'accepted', x.extra, 'reason', case when x.extra > 0 then 'Şantiyeler arası nakliye, sözleşmeye göre bizde' end)) into v_lines
    from (select r.id, r.rate, r.off_hire, d.due, d.days, d.month_days, d.down_days, demo_feed.pct(r.number || p_period) as h, case when demo_feed.pct(r.number || p_period || 'nakliye') < 2 then 450 else 0 end as extra
            from eq_rental_due(p_period, p_vendor) d join eq_rentals r on r.id = d.rental_id where d.due > 0) x;
  if v_lines is null then perform demo_feed.act_as(null); return null; end if;
  v_id := eq_rental_bill_save(jsonb_build_object('vendor', p_vendor, 'period', p_period, 'invoice_no', v_no || to_char(v_last, 'YYYY') || lpad((extract(month from v_last)::int * 37 + demo_feed.pct(p_vendor::text))::text, 9, '0'), 'invoice_date', v_last, 'received_on', p_day,
     'due_date', v_last + 30, 'vat_pct', 20, 'lines', v_lines));
  update eq_rental_bills set created_at = p_day + time '10:00' where id = v_id;
  update invoices i set created_at = p_day + time '10:00' from eq_rental_bills b where b.id = v_id and i.id = b.invoice_id;
  insert into demo_feed.log(run_day, project_id, table_name, row_id) values (p_day, null, 'eq_rental_bills', v_id);
  perform demo_feed.act_as(null);
  return v_id;
end $function$
;

-- Rental invoices from arrival to payment: right ones are passed after two days, an objection goes out on the day before the last one, the firm answers with a credit note.
CREATE OR REPLACE FUNCTION demo_feed.rentals(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v_prev text := to_char(date_trunc('month', p_day) - interval '1 day', 'YYYY-MM');
begin
  for x in select distinct k.vendor_id from eq_rentals k where k.status in ('ON_HIRE', 'OFF_HIRE_REQ', 'OFF_HIRED') loop
    if p_day = demo_feed.office_day(p_day, 2 + demo_feed.pct(x.vendor_id::text || v_prev) % 6) then perform demo_feed.rent_bill(v_prev, x.vendor_id, p_day); end if;
  end loop;
  perform demo_feed.act_as(demo_feed.someone('eq_rentals', null, ''));
  for x in select b.id, b.received_on, b.object_by, exists (select 1 from eq_rental_bill_lines l left join eq_rental_due(b.period, b.vendor_id) d on d.rental_id = l.rental_id where l.bill_id = b.id and l.amount - coalesce(d.due, 0) - l.accepted >= 1) as wrong
             from eq_rental_bills b where b.status = 'open' loop
    continue when p_day < case when x.wrong then x.object_by - 1 else x.received_on + 2 end;
    perform eq_rental_decide(x.id);
    update eq_rental_bills b set decided_at = least(p_day, case when x.wrong then x.object_by - 1 else x.received_on + 2 end) + time '15:00' where b.id = x.id;
  end loop;
  perform demo_feed.act_as(null);
  update vendor_claims c set status = 'credit_note' from eq_rental_bills b where c.id = b.claim_id and c.status = 'open' and b.decided_at::date <= p_day - 12;
  update invoices i set status = 'approved', approved_at = least(p_day, b.decided_at::date + case when b.status = 'objected' then 14 else 3 end) from eq_rental_bills b
   where i.id = b.invoice_id and (i.status = 'matched' or i.status = 'exception' and exists (select 1 from vendor_claims c where c.id = b.claim_id and c.status = 'credit_note')) and b.decided_at::date + case when b.status = 'objected' then 14 else 3 end <= p_day;
end $function$
;

-- Social security: our own line of last month comes from payroll on the 22nd, the subcontractors send theirs around the 26th (a few are late, unpaid or name too few people), premiums are paid at the end of the month.
CREATE OR REPLACE FUNCTION demo_feed.declarations(p_day date, p_from text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v_from text := coalesce(p_from, to_char(p_day - interval '5 months', 'YYYY-MM'));
begin
  perform demo_feed.act_as((select e.user_id from hr_employees e where e.position_code = 'IK-01'));
  for x in select r.period from pr_runs r where r.period >= v_from and to_date(r.period, 'YYYY-MM') + interval '1 month 21 days' <= p_day and exists (select 1 from pr_sites s where to_char(coalesce(s.started_on, '2000-01-01'), 'YYYY-MM') <= r.period
             and to_char(coalesce(s.finished_on, '2100-01-01'), 'YYYY-MM') >= r.period and not exists (select 1 from pr_declarations d where d.project_id = s.project_id and d.vendor_id is null and d.period = r.period)) loop
    perform pr_take_own(x.period);
  end loop;
  perform demo_feed.act_as(null);
  delete from pr_declarations d using pr_sites s where s.project_id = d.project_id and d.vendor_id is null and d.period >= v_from and (d.period < to_char(s.started_on, 'YYYY-MM') or d.period > to_char(s.finished_on, 'YYYY-MM'));
  -- a firm that named too few people sends an additional declaration in the third month
  update pr_declarations d set people = round(d.people / 0.68), days = round(d.days / 0.68), base = round(d.base / 0.68, 2), premium = round(d.premium / 0.68, 2), note = 'Ek bildirge ile düzeltildi' where d.note = 'Kişi sayısı az, firmaya soruldu' and p_day >= to_date(d.period, 'YYYY-MM') + 100;
  insert into pr_declarations(id, org_id, project_id, vendor_id, period, people, days, base, premium, note, created_by, created_at)
    select md5('bildirge' || q.project_id || q.vendor_id || q.period)::uuid, q.org_id, q.project_id, q.vendor_id, q.period, greatest(round(q.md / q.d * q.share), 1), round(q.md * q.share * 30 / 26), round(q.md * q.share * 30 / 26 * q.wage, 2), round(q.md * q.share * 30 / 26 * q.wage * q.rate, 2), case when q.share < 1 then 'Kişi sayısı az, firmaya soruldu' end,
           (select e.user_id from hr_employees e where e.position_code = 'IK-01'), q.sent + time '14:00'
      from (select m.*, case when demo_feed.pct(m.project_id::text || m.vendor_id || m.period || 'kisi') < 7 and p_day < to_date(m.period, 'YYYY-MM') + 100 then 0.68 else 1 end as share, k.wage, k.rate,
                (to_date(m.period, 'YYYY-MM') + interval '1 month 25 days')::date + case when demo_feed.pct(m.project_id::text || m.vendor_id || m.period || 'gec') < 7 then 40 else -(demo_feed.pct(m.project_id::text || m.vendor_id || m.period) % 8) end as sent
              from (select t.org_id, t.project_id, coalesce(t.vendor_id, c.vendor_id) as vendor_id, to_char(t.work_date, 'YYYY-MM') as period, count(distinct t.work_date)::numeric as d, sum(t.headcount)::numeric as md
                      from timesheets t join projects p on p.id = t.project_id and p.country = 'TR' left join st_crews c on c.project_id = t.project_id and c.crew = t.crew
                     where coalesce(t.vendor_id, c.vendor_id) is not null and t.work_date >= to_date(v_from, 'YYYY-MM') and t.work_date < date_trunc('month', p_day) group by 1, 2, 3, 4) m
              join lateral (select coalesce((select sum(l.sgk_base) / nullif(sum(l.days), 0) from pr_lines l join pr_runs r on r.id = l.run_id and r.period = m.period) * 0.72, a.min_wage_gross / 30 * 1.15) as wage,
                       a.sgk_employee_rate + a.unemp_employee_rate + a.sgk_employer_rate + a.unemp_employer_rate - a.employer_incentive_rate as rate
                      from pr_params a where a.valid_from <= to_date(m.period, 'YYYY-MM') order by a.valid_from desc limit 1) k on true) q
     where q.sent <= p_day on conflict do nothing;
  update pr_declarations d set paid_on = q.paid from (select b.id, (to_date(b.period, 'YYYY-MM') + interval '2 months')::date - 1 + case when b.vendor_id is not null and demo_feed.pct(b.project_id::text || b.vendor_id || b.period || 'kontrol') < 7 then 35 else -(demo_feed.pct(b.project_id::text || b.period) % 4) end as paid
     from pr_declarations b where b.paid_on is null and b.period >= v_from) q where q.id = d.id and q.paid <= p_day;
end $function$
;

-- ───────────── Money: bank, taxes, salaries, cheques, clients, property ─────────────
CREATE OR REPLACE FUNCTION demo_feed.who(p_code text)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select user_id from hr_employees where position_code = p_code and user_id is not null limit 1 $function$
;
-- The bank account in a currency.
CREATE OR REPLACE FUNCTION demo_feed.till(p_currency text)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select id from acc_cash_accounts where kind = 'bank' and is_active order by (currency = p_currency) desc, is_default desc, id limit 1 $function$
;
-- An e-invoice that reached us: nothing is transmitted, the row is what the provider would have brought.
CREATE OR REPLACE FUNCTION demo_feed.e_invoice(p_day date, p_vendor uuid, p_number text, p_currency text, p_net numeric, p_vat numeric, p_order text, p_scenario text default null)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v uuid; k int := demo_feed.pct(p_number || p_day);
begin
  insert into edoc_inbox(org_id, kind, scenario, ettn, number, sender_vkn, sender_name, issue_date, currency, payable_amount, net_amount, vat_amount, order_ref, received_at, status)
    select f.org_id, 'efatura', coalesce(p_scenario, case when k < 65 then 'TICARI' else 'TEMEL' end), md5(p_number || p_vendor || p_day)::uuid, p_number, coalesce(nullif(btrim(f.tax_no), ''), 'DEMO-' || (910000 + k)), f.name, p_day - k % 3, p_currency, round(p_net * (1 + p_vat), 2), p_net, round(p_net * p_vat, 2), p_order,
      (p_day + time '08:00' + make_interval(mins => k * 5)) at time zone 'Europe/Istanbul', 'received' from vendors f where f.id = p_vendor on conflict (org_id, ettn) do nothing returning id into v;
  if v is not null then insert into demo_feed.log(run_day, project_id, table_name, row_id) values (p_day, null, 'edoc_inbox', v); end if;
  return v;
end $function$
;
-- An entry written by the accountant. p_lines: [{ code | account, amount (above zero: debit), currency, rate, fc, party, project, wps, text }]
CREATE OR REPLACE FUNCTION demo_feed.je(p_day date, p_text text, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v uuid; v_org uuid := (select org_id from acc_cash_accounts order by created_at limit 1); v_by uuid := demo_feed.who('MI-01');
begin
  insert into acc_journals(org_id, entry_date, description, kind, created_by) values (v_org, p_day, p_text, 'manual', v_by) returning id into v;
  insert into acc_journal_lines(org_id, journal_id, line_no, account_id, party_id, project_id, wps_code, description, debit, credit, currency, fx_rate, amount_fc)
    select v_org, v, l.n, a.id, (l.e->>'party')::uuid, (l.e->>'project')::uuid, nullif(l.e->>'wps', ''), coalesce(l.e->>'text', p_text), greatest(l.amt, 0), greatest(-l.amt, 0), coalesce(l.e->>'currency', 'TRY'), coalesce((l.e->>'rate')::numeric, 1), abs(round((l.e->>'fc')::numeric, 2))
      from (select e, n, round((e->>'amount')::numeric, 2) as amt from jsonb_array_elements(p_lines) with ordinality t(e, n)) l join acc_accounts a on a.org_id = v_org and (a.id::text = l.e->>'account' or a.code = l.e->>'code') where l.amt <> 0;
  update acc_journals set status = 'posted' where id = v;
  return v;
end $function$
;
-- What the books say is on the account in a currency at the end of a day.
CREATE OR REPLACE FUNCTION demo_feed.bank(p_currency text, p_day date)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(sum(case when p_currency = 'TRY' then l.debit - l.credit when l.currency = p_currency then sign(l.debit - l.credit) * l.amount_fc else 0 end), 0)
    from acc_cash_accounts c join acc_journal_lines l on l.account_id = c.account_id join acc_journals j on j.id = l.journal_id and j.status = 'posted' and j.entry_date <= p_day where c.id = demo_feed.till(p_currency) $function$
;
-- The end of a month: the currency accounts are brought to the rate of the day, the difference is a gain or a loss.
CREATE OR REPLACE FUNCTION demo_feed.value(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c record; v numeric; v_lines jsonb := '[]';
begin
  for c in select k.org_id, k.account_id, k.currency, coalesce(sum(l.debit - l.credit), 0) as book, coalesce(sum(case when l.currency = k.currency then sign(l.debit - l.credit) * l.amount_fc else 0 end), 0) as fc
             from acc_cash_accounts k join acc_journal_lines l on l.account_id = k.account_id join acc_journals j on j.id = l.journal_id and j.status = 'posted' and j.entry_date <= p_day where k.kind = 'bank' and k.currency <> 'TRY' group by 1, 2, 3 order by 3 desc loop
    v := round(c.fc * acc_fx_rate(c.org_id, c.currency, p_day) - c.book, 2);
    continue when abs(v) < 1;
    v_lines := v_lines || jsonb_build_object('account', c.account_id, 'amount', v, 'text', 'Kur değerlemesi ' || c.currency) || jsonb_build_object('code', case when v > 0 then '646' else '656' end, 'amount', -v, 'text', 'Kur değerlemesi ' || c.currency);
  end loop;
  if jsonb_array_length(v_lines) > 0 then perform demo_feed.je(p_day, 'Dönem sonu kur değerlemesi ' || to_char(p_day, 'MM.YYYY'), v_lines); end if;
end $function$
;
-- Equal instalments on the same day of every month; the first one carries the interest of the days until then.
CREATE OR REPLACE FUNCTION demo_feed.loan_plan(p_left numeric, p_rate numeric, p_tax numeric, p_from date, p_first date, p_n integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare g numeric := p_rate / 100 * (1 + p_tax / 100); same numeric := p_left * g / (1 - power(1 + g, -p_n)); rest numeric := p_left; pr numeric; i numeric; o jsonb := '[]';
begin
  for k in 1 .. p_n loop
    i := round(rest * p_rate / 100 * case when k = 1 then (p_first - p_from) / 30.0 else 1 end, 2);
    pr := case when k = p_n then rest else least(rest, round(same - rest * g, 2)) end;
    o := o || jsonb_build_object('due_on', (p_first + make_interval(months => k - 1))::date, 'principal', pr, 'interest', i, 'tax', round(i * p_tax / 100, 2), 'fee', 0);
    rest := rest - pr;
  end loop;
  return o;
end $function$
;
-- Currency first: what is too much is sold, what is short is bought. Then the loan: drawn when the lira account runs low, paid back when it is full. The three amounts are the balances to look at.
CREATE OR REPLACE FUNCTION demo_feed.treasury(p_day date, p_usd numeric, p_eur numeric, p_try numeric, p_from text DEFAULT '400'::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c record; v numeric; r numeric; l numeric := p_try; debt numeric; x record; v_id uuid; v_org uuid := (select org_id from acc_cash_accounts order by created_at limit 1); v_try uuid := demo_feed.till('TRY');
begin
  for c in select * from (values ('USD', p_usd, 2e6, 6e6, 25e6, 10e6), ('EUR', p_eur, 1e6, 3e6, 12e6, 5e6)) t(cur, low, least_, up_to, most, down_to) loop
    v := case when c.low < c.least_ then ceil((c.up_to - c.low) / 1e5) * 1e5 when c.low > c.most then -floor((c.low - c.down_to) / 1e5) * 1e5 else 0 end;
    continue when v = 0;
    r := acc_fx_rate(v_org, c.cur, p_day);
    perform demo_feed.je(p_day, case when v > 0 then 'Döviz alımı · ' else 'Döviz satışı · ' end || replace(to_char(abs(v), 'FM999,999,990'), ',', '.') || ' ' || c.cur, jsonb_build_array(
      jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till(c.cur)), 'amount', round(v * r, 2), 'currency', c.cur, 'rate', r, 'fc', abs(v)), jsonb_build_object('account', (select account_id from acc_cash_accounts where id = v_try), 'amount', -round(v * r, 2))));
    l := l - round(v * r, 2);
  end loop;
  -- what is still owed on the long loans in lira, by the financing module
  select coalesce(sum(d.principal), 0) into debt from fn_loans f join fn_dues d on d.loan_id = f.id and d.paid_on is null where f.org_id = v_org and f.status = 'active' and f.money_on is not null and f.currency = 'TRY' and f.account = '400';
  v := case when l < 120e6 then ceil((300e6 - l) / 50e6) * 50e6 when l > 900e6 and debt >= 50e6 then -least(floor(debt / 50e6), floor((l - 450e6) / 50e6)) * 50e6 else 0 end;
  if v = 0 then return; end if;
  if p_from <> '400' then
    perform demo_feed.je(p_day, case when p_from = '500' then 'Sermaye artırımı' when p_from = '331' then 'Ortaklardan alınan borç' else 'Banka kredisi kullanımı' end, jsonb_build_array(
      jsonb_build_object('account', (select account_id from acc_cash_accounts where id = v_try), 'amount', v), jsonb_build_object('code', p_from, 'amount', -v)));
  elsif v > 0 then
    -- eighteen instalments at the bank with the most room, decided by the head of finance
    perform demo_feed.act_as(demo_feed.who('MI-03'));
    v_id := fn_loan_save(null, jsonb_build_object('bank_id', (select b.id from fn_banks b join fn_limits m on m.bank_id = b.id and m.kind = 'loan' and m.currency = 'TRY' where b.org_id = v_org and b.is_active order by m.amount desc limit 1), 'title', 'İşletme sermayesi kredisi ' || to_char(p_day, 'MM.YYYY'),
      'currency', 'TRY', 'amount', v, 'rate', 2.05, 'rate_per', 'month', 'plan', 'equal', 'every', 1, 'months', 18, 'tax_pct', 5, 'start_on', p_day, 'account', '400'), demo_feed.loan_plan(v, 2.05, 5, p_day, (p_day + interval '1 month')::date, 18));
    perform demo_feed.act_as(demo_feed.who('GMY-MAL')); perform fn_choose(v_id);
    perform demo_feed.act_as(demo_feed.who('MI-03')); perform fn_loan_money(v_id, jsonb_build_object('on', p_day, 'account', v_try));
    perform demo_feed.act_as(null);
  else
    -- the loan with the largest rest is paid back early: the days since the last instalment cost interest, the rest keeps its days
    select f.id, f.rate, f.tax_pct, sum(d.principal) as rest, min(d.due_on) as next_on, count(*)::int as n, greatest(f.money_on, (select max(e.due_on) from fn_dues e where e.loan_id = f.id and e.paid_on is not null)) as since into x
      from fn_loans f join fn_dues d on d.loan_id = f.id and d.paid_on is null where f.org_id = v_org and f.status = 'active' and f.money_on is not null and f.currency = 'TRY' and f.account = '400' group by f.id having min(d.due_on) > p_day order by sum(d.principal) desc, f.id limit 1;
    if x.id is null then return; end if;
    v := least(-v, x.rest); r := round(x.rest * x.rate / 100 * greatest(p_day - x.since, 0) / 30.0, 2);
    perform demo_feed.act_as(demo_feed.who('MI-03'));
    perform fn_replan(x.id, jsonb_build_object('note', 'Erken ödeme ' || to_char(p_day, 'DD.MM.YYYY')), jsonb_build_array(jsonb_build_object('due_on', p_day, 'principal', v, 'interest', r, 'tax', round(r * x.tax_pct / 100, 2), 'fee', 0)) || case when x.rest - v > 0.005 then demo_feed.loan_plan(x.rest - v, x.rate, x.tax_pct, p_day, x.next_on, x.n) else '[]' end);
    perform fn_due_pay((select d.id from fn_dues d where d.loan_id = x.id and d.paid_on is null order by d.no limit 1), jsonb_build_object('on', p_day, 'account', v_try));
    perform demo_feed.act_as(null);
  end if;
end $function$
;
-- An order paid by a letter of credit has one line in its payment plan: the whole amount against documents, on the day the bank is expected to pay.
CREATE OR REPLACE FUNCTION demo_feed.by_letter(p_letter uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  delete from po_payment_plan p using fn_letters c where c.id = p_letter and p.po_id = c.po_id and p.pay_type in ('advance', 'delivery', 'retention') and p.id <> (select q.id from po_payment_plan q where q.po_id = c.po_id order by q.due_date, q.id limit 1);
  update po_payment_plan p set description = 'Akreditif %100 · ' || case when c.pay_days > 0 then 'belgelerden ' || c.pay_days || ' gün sonra' else 'belge karşılığı' end, pay_type = 'Akreditif', due_date = c.ship_by + 7 + c.pay_days, amount = c.amount
    from fn_letters c where c.id = p_letter and p.po_id = c.po_id and p.pay_type in ('advance', 'delivery', 'retention');
$function$
;
-- What the banks take and give on their day: a loan that was promised, instalments, documents and payments of letters of credit, the commission of the guarantee letters; limits are renewed shortly before they end.
CREATE OR REPLACE FUNCTION demo_feed.banks(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; r numeric; v_org uuid := (select org_id from acc_cash_accounts order by created_at limit 1); clerk uuid := demo_feed.who('MI-03'); head uuid := demo_feed.who('MI-MD'); v uuid;
begin
  if extract(isodow from p_day) > 5 or p_day <> core_next_workday(v_org, p_day) then return; end if;
  perform demo_feed.act_as(clerk);
  for x in select f.id, f.currency, f.kind from fn_loans f where f.org_id = v_org and f.status = 'active' and f.money_on is null and f.start_on <= p_day loop
    perform fn_loan_money(x.id, case when x.kind = 'loan' then jsonb_build_object('on', p_day, 'account', demo_feed.till(x.currency)) else jsonb_build_object('on', p_day, 'book', false) end);
  end loop;
  for x in select d.id, f.currency from fn_dues d join fn_loans f on f.id = d.loan_id and f.status = 'active' and f.money_on is not null where f.org_id = v_org and d.paid_on is null and d.invoice_id is null and d.due_on <= p_day order by d.due_on, d.id loop
    perform fn_due_pay(x.id, jsonb_build_object('on', p_day, 'account', demo_feed.till(x.currency)));
  end loop;
  perform demo_feed.act_as(null);
  for x in select g.currency, count(*) as n, round(sum(g.amount * g.commission_pct / 100 * g.commission_every / 12), 2) as a from fin_bonds g cross join lateral generate_series(g.issue_date::timestamp, least(coalesce(g.expiry_date, p_day), p_day)::timestamp, make_interval(months => g.commission_every)) q(d)
      where g.org_id = v_org and g.direction = 'given' and g.status = 'active' and g.commission_pct > 0 and g.issue_date > p_day - 3650 and q.d::date > p_day - 12 and core_next_workday(v_org, q.d::date) = p_day group by 1 loop
    r := acc_fx_rate(v_org, x.currency, p_day);
    perform demo_feed.je(p_day, 'Teminat mektubu komisyonu · ' || x.n || ' mektup', jsonb_build_array(jsonb_build_object('code', '780', 'amount', round(x.a * r, 2), 'currency', x.currency, 'rate', r, 'fc', x.a),
      jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till(x.currency)), 'amount', -round(x.a * r, 2), 'currency', x.currency, 'rate', r, 'fc', x.a)));
  end loop;
  -- letters of credit: the documents arrive some days after the shipment, the bank pays on the day it named
  perform demo_feed.act_as(clerk);
  for x in select c.id, c.amount, c.po_id, c.vendor_id, c.currency from fn_letters c where c.org_id = v_org and c.status = 'open' and c.ship_by + 4 + demo_feed.pct(c.id::text) % 9 <= p_day and not exists (select 1 from fn_letter_draws d where d.letter_id = c.id) loop
    select i.id into v from invoices i where i.po_id = x.po_id and i.vendor_id = x.vendor_id and i.currency = x.currency and i.status in ('received', 'matched', 'approved') order by i.invoice_date limit 1;
    perform fn_draw_save(x.id, jsonb_build_object('on', p_day, 'amount', x.amount, 'invoice_id', v));
  end loop;
  perform demo_feed.act_as(head);
  for x in select d.id, c.currency, d.invoice_id from fn_letter_draws d join fn_letters c on c.id = d.letter_id where d.org_id = v_org and d.paid_on is null and d.pay_on <= p_day loop
    update invoices set status = 'approved', approved_at = p_day where id = x.invoice_id and status in ('received', 'matched', 'exception');   -- the bank does not wait for our approval
    perform fn_draw_pay(x.id, jsonb_build_object('on', p_day, 'account', demo_feed.till(x.currency)));
  end loop;
  update fn_letters c set status = 'closed', updated_at = p_day + time '16:00', updated_by = clerk where c.org_id = v_org and c.status = 'open' and exists (select 1 from fn_letter_draws d where d.letter_id = c.id) and not exists (select 1 from fn_letter_draws d where d.letter_id = c.id and d.paid_on is null);
  update fn_letters c set status = 'open', opened_on = p_day, number = 'AKR-' || to_char(p_day, 'YYYY') || '-' || lpad((38 + (select count(*) from fn_letters n where n.org_id = v_org and n.number is not null))::text, 4, '0'), updated_at = p_day + time '15:00', updated_by = clerk
    where c.org_id = v_org and c.status = 'asked' and c.created_at < p_day - 6;
  -- once a month a letter is asked for the next large order from abroad
  if p_day = demo_feed.office_day(p_day, 9) then
    insert into fn_letters(org_id, bank_id, po_id, vendor_id, project_id, goods, currency, amount, over_pct, ship_by, valid_until, present_days, pay_days, papers, status, created_by, created_at)
      select v_org, (select b.id from fn_banks b join fn_limits m on m.bank_id = b.id and m.kind = 'letter' where b.org_id = v_org and b.is_active order by m.amount desc limit 1), o.id, o.vendor_id, o.project_id, split_part(o.title, ' · ', 2), o.currency, round(t.net, 2), 5, o.delivery_date - 14, o.delivery_date + 14, 21, 30,
          E'Ticari fatura, 3 asıl\nTam takım deniz konşimentosu\nMenşe şahadetnamesi\nÇeki listesi\nSigorta poliçesi', 'asked', clerk, p_day + time '11:20'
        from po o join vendors w on w.id = o.vendor_id and coalesce(w.country, 'TR') <> 'TR' cross join lateral (select sum(y.qty * y.unit_price) as net from po_lines y where y.po_id = o.id and not y.deleted) t
       where o.org_id = v_org and o.status = 'approved' and o.currency in ('USD', 'EUR') and o.delivery_date between p_day + 40 and p_day + 130 and t.net > 200000 and not exists (select 1 from fn_letters n where n.po_id = o.id) order by t.net desc, o.id limit 1 returning id into v;
    if v is not null then perform demo_feed.by_letter(v); end if;
  end if;
  update fn_limits m set valid_until = (m.valid_until + interval '1 year')::date, updated_by = clerk, updated_at = p_day + time '14:00' where m.org_id = v_org and m.valid_until <= p_day + 9;
  perform demo_feed.act_as(null);
end $function$
;
-- What is approved and due is paid on Tuesdays and Fridays, each from the account in its currency. A payment that somebody moved or held on the weekly cash page waits.
CREATE OR REPLACE FUNCTION demo_feed.pay_run(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v_by uuid := demo_feed.who('MI-02');
begin
  if extract(isodow from p_day) not in (2, 5) then return; end if;
  for x in
    select t.* from (
      select 'invoice:' || i.id as item, i.id as invoice_id, null::uuid as hakedis_id, i.org_id, i.project_id, i.currency, i.net_amount + i.vat_amount as total, coalesce(i.due_date, i.invoice_date + 30) as due from invoices i where i.status = 'approved' and not exists (select 1 from fn_letter_draws q where q.invoice_id = i.id)
      union all select 'hakedis:' || h.id, null, h.id, h.org_id, o.project_id, o.currency, v.payable, h.period_end + 55 from hakedis h join po o on o.id = h.po_id join v_hakedis_payable v on v.id = h.id where h.status = 'approved') t
      left join fin_cash_dates m on m.org_id = t.org_id and m.item = t.item where not coalesce(m.hold, false) and coalesce(m.plan_on, t.due) <= p_day order by t.due, t.item loop
    x.total := x.total - coalesce((select sum(f.amount) from fin_payments f where f.invoice_id = x.invoice_id or f.hakedis_id = x.hakedis_id), 0);
    continue when x.total < 0.01;
    begin
      perform demo_feed.ins(p_day, x.project_id, 'fin_payments', jsonb_build_object('org_id', x.org_id, 'invoice_id', x.invoice_id, 'hakedis_id', x.hakedis_id, 'paid_on', p_day, 'amount', x.total, 'cash_account_id', demo_feed.till(x.currency), 'created_by', v_by, 'note', case when x.hakedis_id is null then 'Vadesinde ödeme' else 'Hakediş ödemesi' end));
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, x.project_id, 'pay_run', sqlerrm); end;
  end loop;
end $function$
;
-- Flat buyers and tenants: the rent invoices go out on the first office day, buyers pay their instalments within a few days, a few much later.
CREATE OR REPLACE FUNCTION demo_feed.property(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v_from date := (select books_from from re_settings limit 1);
begin
  if v_from is null or p_day < v_from then return; end if;
  perform demo_feed.act_as(demo_feed.who('GYK-GM'));
  if p_day = demo_feed.office_day(p_day, 1) then
    perform re_bill(p_day);
    perform demo_feed.act_as(demo_feed.who('MI-01'));
    update acc_sales_invoices s set status = 'issued' where s.status = 'draft' and s.id in (select q.invoice_id from re_dues q where q.period = date_trunc('month', p_day)::date);
    perform demo_feed.act_as(demo_feed.who('GYK-GM'));
  end if;
  for x in select e.id, least(sum(q.amount), sum(q.amount) - coalesce((select sum(r.amount) from re_receipts r where r.deal_id = e.id and r.cancelled_on is null), 0)) as owed from re_deals e join re_dues q on q.deal_id = e.id
             where e.status = 'active' and e.kind = 'sale' and q.due_on + case when demo_feed.pct(e.id::text) < 6 then 45 else demo_feed.pct(q.id::text) % 8 end <= p_day group by e.id loop
    continue when x.owed < 1;
    begin
      perform re_receive(x.id, p_day, x.owed);
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 're_receive', sqlerrm); end;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;
CREATE OR REPLACE FUNCTION demo_feed.money(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; c record; v numeric; v_id uuid; part text; v_try uuid := demo_feed.till('TRY'); v_org uuid := (select org_id from acc_cash_accounts order by created_at limit 1); a uuid := demo_feed.who('MI-01'); b uuid := demo_feed.who('MI-02'); m uuid := demo_feed.who('MI-MD');
begin
  foreach part in array array['claims', 'collections', 'taxes', 'salaries', 'cheques', 'letters', 'banks', 'payments', 'own', 'treasury', 'value', 'count'] loop
    begin
      if part = 'claims' then
        -- the claim of last month is certified in the second half of the month; the invoice goes out the same day
        for x in select k.id, k.contract_id, k.period_no, y.project_id, y.number, coalesce(y.payment_days, 30) as days from fin_client_billings k join fin_prime_contracts y on y.id = k.contract_id where k.status = 'submitted' and p_day >= k.period_end + 16 + demo_feed.pct(k.id::text) % 8 loop
          update fin_client_billings set status = 'certified', certified_at = p_day + time '11:00', certified_by = m, due_date = p_day + x.days where id = x.id;
          perform demo_feed.act_as(a);
          v_id := acc_invoice_from_billing(x.id, p_day);
          perform demo_feed.act_as(null);
          insert into demo_feed.log(run_day, project_id, table_name, row_id) values (p_day, x.project_id, 'acc_sales_invoices', v_id);
          perform demo_feed.ins(p_day, null, 'edoc_documents', jsonb_build_object('org_id', s.org_id, 'kind', 'efatura', 'scenario', 'TICARI', 'type_code', 'SATIS', 'status', 'draft', 'ettn', gen_random_uuid(), 'issue_date', p_day, 'currency', s.currency, 'fx_rate', coalesce(acc_fx_rate(s.org_id, s.currency, p_day), 1),
             'receiver_vkn', '1111111111', 'receiver_name', p.name, 'line_total', s.net_amount, 'tax_total', s.vat_amount, 'withheld_total', s.vat_withheld, 'payable_amount', s.net_amount + s.vat_amount - s.vat_withheld, 'data', jsonb_build_object('note', 'Hakediş faturası taslağı'), 'source_type', 'sales_invoice', 'source_id', s.id, 'created_by', a))
            from acc_sales_invoices s join acc_parties p on p.id = s.party_id where s.id = v_id;
        end loop;
      elsif part = 'collections' then
        -- a client pays when it usually pays; so does a tenant
        for x in select s.id, s.org_id, s.project_id, s.party_id, s.currency, s.receivable - coalesce((select sum(r.amount) from acc_receipts r where r.sales_invoice_id = s.id and r.status = 'posted'), 0) as open from acc_sales_invoices s left join fin_client_billings k on k.id = s.billing_id
                   where s.status = 'issued' and not exists (select 1 from fin_cheques q where q.party_id = s.party_id and q.status = 'bounced' and q.due_on > p_day - 90) and p_day >= demo_feed.pct(s.id::text) % 9
                     + case when k.id is not null then k.period_end + coalesce((select round(avg(h.paid_date - h.period_end))::int from (select z.paid_date, z.period_end from fin_client_billings z where z.contract_id = k.contract_id and z.paid_date is not null order by z.period_no desc limit 6) h), 45) else coalesce(s.due_date, s.invoice_date + 30) end loop
          continue when x.open < 0.01 or demo_feed.bank_first(x.id); -- such a tenant is seen at the bank first
          perform demo_feed.ins(p_day, x.project_id, 'acc_receipts', jsonb_build_object('org_id', x.org_id, 'kind', 'invoice', 'party_id', x.party_id, 'sales_invoice_id', x.id, 'cash_account_id', demo_feed.till(x.currency), 'received_on', p_day, 'amount', x.open, 'currency', x.currency, 'status', 'posted', 'created_by', b));
        end loop;
      elsif part = 'taxes' then
        -- returns are sent a few days before, paid on the last day
        perform demo_feed.act_as(a);
        for x in select * from acc_tax_due(p_day - 45, p_day + 4) t where t.paid_on is null and not (t.filed_on is not null and (not t.pays or t.amount = 0 and not t.guess)) loop
          if x.filed_on is null then
            v := case when x.source <> 'manual' or not x.guess then x.amount when x.code = 'stamp' then 900000 + demo_feed.pct(x.period) * 8150.25 when x.code = 'vat_held' then 2400000 + demo_feed.pct(x.period || 'k') * 26110.4 when x.code like 'vehicle%' then 2318400 when x.code like 'property%' then 803250 else 0 end;
            if x.source = 'manual' and x.guess and v > 0 then
              perform demo_feed.je(least(x.ends, p_day), x.name || ' ' || x.period, jsonb_build_array(jsonb_build_object('code', case when x.code = 'vat_held' then '191' else '770' end, 'amount', v), jsonb_build_object('code', '360', 'amount', -v)));
            end if;
            perform acc_tax_save(x.rule_id, x.period, jsonb_build_object('amount', case when x.source <> 'vat' or not x.guess then v end, 'filed', p_day, 'note', x.note));
          elsif x.pays and p_day >= x.due_on then
            perform acc_tax_save(x.rule_id, x.period, jsonb_build_object('amount', x.amount, 'filed', x.filed_on, 'paid', p_day, 'account', v_try, 'note', x.note));
          end if;
        end loop;
      elsif part = 'salaries' then
        for x in select r.id from pr_runs r where r.status = 'approved' and r.paid_on is null and p_day >= core_next_workday(r.org_id, ((r.period || '-01')::date + interval '1 month')::date + coalesce((select s.pay_day from pr_settings s where s.org_id = r.org_id), 5) - 1) loop
          perform demo_feed.act_as(b);
          perform pr_run_pay(x.id, p_day, v_try);
        end loop;
      elsif part = 'cheques' then
        -- a cheque in hand goes to the bank three days before its date and is money the day after; ours are paid on their date
        perform demo_feed.act_as(m);
        for x in select q.* from fin_cheques q where q.status in ('portfolio', 'bank', 'given') order by q.due_on loop
          if x.side = 'out' and p_day >= x.due_on then perform fin_cheque_move(x.id, 'paid', jsonb_build_object('on', p_day));
          elsif x.side = 'in' and x.status = 'portfolio' and p_day >= x.due_on - 3 then perform fin_cheque_move(x.id, 'bank', jsonb_build_object('on', p_day, 'account', demo_feed.till(x.currency)));
          elsif x.side = 'in' and x.status = 'bank' and p_day > x.due_on then perform fin_cheque_move(x.id, 'collected', jsonb_build_object('on', p_day)); end if;
        end loop;
        if p_day = demo_feed.office_day(p_day, 6) then                                                 -- once a month a supplier takes a cheque instead of a transfer
          select i.id, i.vendor_id, i.project_id, i.net_amount + i.vat_amount as total into c from invoices i where i.status = 'approved' and i.currency = 'TRY' and i.due_date between p_day - 5 and p_day + 12 and i.net_amount + i.vat_amount between 2e6 and 16e6
            and not exists (select 1 from fin_payments f where f.invoice_id = i.id) order by demo_feed.pct(i.id::text), i.id limit 1;
          if c.id is not null then
            perform fin_cheque_give(jsonb_build_object('number', '88' || to_char(p_day, 'YYMMDD'), 'account', v_try, 'vendor', c.vendor_id, 'project', c.project_id, 'amount', c.total, 'on', p_day, 'due', core_next_workday(v_org, p_day + 45)), jsonb_build_array(jsonb_build_object('kind', 'invoice', 'id', c.id, 'amount', c.total)));
          end if;
        end if;
        if p_day = demo_feed.office_day(p_day, 8) then                                                 -- one tenant pays its rent with a cheque
          select s.id, s.party_id, s.receivable into c from acc_sales_invoices s join acc_parties p on p.id = s.party_id where s.status = 'issued' and s.billing_id is null and s.currency = 'TRY' and s.invoice_date > p_day - 20
            and exists (select 1 from fin_cheques q where q.party_id = p.id and q.status <> 'bounced') and not exists (select 1 from acc_receipts r where r.sales_invoice_id = s.id and r.status = 'posted') order by s.receivable desc limit 1;
          if c.id is not null then
            perform fin_cheque_take(jsonb_build_object('number', '41' || to_char(p_day, 'YYMMDD'), 'bank', 'Demo Katılım Bankası', 'party', c.party_id, 'amount', c.receivable, 'on', p_day, 'due', core_next_workday(v_org, p_day + 30)), jsonb_build_array(jsonb_build_object('id', c.id, 'amount', c.receivable)));
          end if;
        end if;
      elsif part = 'letters' then
        -- now and then an invoice comes that belongs to nobody, or one that came before; both are objected to before the days run out
        if extract(isodow from p_day) = 3 and demo_feed.pct(p_day::text || 'letter') < 45 then
          if demo_feed.pct(p_day::text || 'twin') < 50 then
            select i.vendor_id, i.invoice_no, i.currency, i.net_amount into c from invoices i join vendors f on f.id = i.vendor_id and f.country = 'TR' where i.status in ('approved', 'paid') and i.invoice_date > p_day - 60 and i.net_amount > 0 order by demo_feed.pct(i.id::text || p_day), i.id limit 1;
            if c.vendor_id is not null then
              v_id := demo_feed.e_invoice(p_day, c.vendor_id, c.invoice_no, c.currency, c.net_amount, 0.2, null, 'TICARI');
            end if;
          else
            insert into edoc_inbox(org_id, kind, scenario, ettn, number, sender_vkn, sender_name, issue_date, currency, payable_amount, net_amount, vat_amount, received_at)
              values (v_org, 'efatura', 'TEMEL', md5('nobody' || p_day)::uuid, 'KRG' || to_char(p_day, 'YYYYMMDD') || '01', 'DEMO-99' || lpad(demo_feed.pct(p_day::text)::text, 4, '0'), (array['Kurgu Temizlik ve Bakım', 'Kurgu Reklam Ajansı', 'Kurgu Araç Yıkama'])[1 + demo_feed.pct(p_day::text || 'n') % 3], p_day - 1, 'TRY', 54000, 45000, 9000, (p_day + time '10:00') at time zone 'Europe/Istanbul') on conflict do nothing;
          end if;
        end if;
        for x in select i.id, i.scenario, exists (select 1 from invoices y where y.org_id = i.org_id and y.invoice_no = i.number) as twin from edoc_inbox i where i.kind = 'efatura' and i.status = 'received' and i.invoice_id is null and (i.received_at at time zone 'Europe/Istanbul')::date <= p_day - 5
                   and not exists (select 1 from demo_feed.flow f where f.inbox_id = i.id) and (exists (select 1 from invoices y where y.org_id = i.org_id and y.invoice_no = i.number) or not exists (select 1 from vendors f where f.org_id = i.org_id and f.tax_no = i.sender_vkn)) loop
          update edoc_inbox set status = 'rejected', by_letter = scenario <> 'TICARI', answered_by = a, answered_at = p_day + time '15:00', answer_note = case when x.twin then 'Bu numaralı fatura daha önce gönderilmiş ve kaydedilmiştir.' else 'Şirketimiz sizden mal ya da hizmet almamıştır. Sipariş kaydı yoktur.' end where id = x.id;
        end loop;
      elsif part = 'banks' then
        perform demo_feed.banks(p_day);
      elsif part = 'payments' then
        perform demo_feed.pay_run(p_day);
      elsif part = 'own' then
        -- lines that people added to the weekly cash: on their day they are paid and written in the books
        for x in select l.name, l.currency, l.amount from fin_cash_lines l cross join lateral generate_series(l.first_on::timestamp, case l.every when 'once' then l.first_on else coalesce(l.until, p_day) end, case l.every when 'week' then interval '1 week' when 'quarter' then interval '3 months' else interval '1 month' end) g
                   where l.org_id = v_org and l.currency = 'TRY' and l.sure = 'known' and core_next_workday(v_org, g::date) = p_day loop
          perform demo_feed.je(p_day, x.name, case when x.amount > 0 then jsonb_build_array(jsonb_build_object('account', (select account_id from acc_cash_accounts where id = v_try), 'amount', x.amount), jsonb_build_object('code', '649', 'amount', -x.amount))
            when x.name ilike '%kredi%' then jsonb_build_array(jsonb_build_object('code', '400', 'amount', -round(x.amount * 0.7, 2)), jsonb_build_object('code', '780', 'amount', -x.amount + round(x.amount * 0.7, 2)), jsonb_build_object('account', (select account_id from acc_cash_accounts where id = v_try), 'amount', x.amount))
            else jsonb_build_array(jsonb_build_object('code', '770', 'amount', -x.amount), jsonb_build_object('account', (select account_id from acc_cash_accounts where id = v_try), 'amount', x.amount)) end);
        end loop;
      elsif part = 'treasury' then
        perform demo_feed.treasury(p_day, demo_feed.bank('USD', p_day), demo_feed.bank('EUR', p_day), demo_feed.bank('TRY', p_day));
      elsif part = 'value' then
        if date_trunc('month', core_next_workday(v_org, p_day + 1)) > date_trunc('month', p_day) then perform demo_feed.value(p_day); end if;
      elsif part = 'count' and extract(isodow from p_day) = 1 then
        insert into fin_cash_counts(org_id, cash_account_id, on_date, amount, created_by) select q.org_id, q.id, p_day, round(demo_feed.bank(q.currency, p_day), 2), b from acc_cash_accounts q where q.org_id = v_org and q.kind = 'bank' and q.is_active on conflict (cash_account_id, on_date) do nothing;
      end if;
    exception when others then
      insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'money: ' || part, sqlerrm);
    end;
    perform demo_feed.act_as(null);
  end loop;
  -- now and then the client accepts a change that has waited for months; the contract line is sometimes forgotten
  if p_day = demo_feed.office_day(p_day, 12) then
    select q.id, q.number, q.title, q.contract_id into c from fin_prime_cos q where q.status = 'submitted' and q.submitted_at < p_day - 150 order by demo_feed.pct(q.id::text || p_day), q.id limit 1;
    if c.id is not null then
      update fin_prime_cos set status = 'approved', approved_at = p_day + time '10:00', approved_by = demo_feed.who('GMY-PRJ') where id = c.id;
      if demo_feed.pct(c.id::text || 'line') < 70 then
        insert into fin_prime_sov(contract_id, co_id, code, description, wps_code, amount, sort, org_id) select c.contract_id, c.id, c.number || '.' || row_number() over (order by l.id), coalesce(l.description, c.title), l.wps_code, l.revenue_amount, 1000, l.org_id from fin_prime_co_lines l where l.co_id = c.id and l.revenue_amount <> 0;
      end if;
    end if;
  end if;
end $function$
;

-- ───────────── Supply: containers, what carriage cost, orders to close, material between sites ─────────────
-- The shipping lines of the demo company.
CREATE OR REPLACE FUNCTION demo_feed.line(p_key text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$ select (array['Örnek Hat (demo)', 'Deneme Denizcilik (demo)', 'Numune Konteyner (demo)'])[1 + demo_feed.pct(p_key || 'hat') % 3] $function$
;
-- What a road usually costs in euro.
CREATE OR REPLACE FUNCTION demo_feed.road(p_from text, p_to text)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$ select case p_from || '>' || p_to when 'TR>TR' then 780 when 'TR>IQ' then 3400 when 'DE>IQ' then 5100 when 'TR>RU' then 4450 when 'DE>RU' then 4550 when 'TR>DE' then 3080 when 'DE>DE' then 1150 when 'DE>TR' then 3800 when 'IQ>IQ' then 900 when 'RU>RU' then 1300 else 3600 end $function$
;
-- A container number with a valid check digit (ISO 6346).
CREATE OR REPLACE FUNCTION demo_feed.box_no(p_key text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select k.a || d from (select 'DEMU' || lpad(((hashtext(p_key) & 2147483647) % 1000000)::text, 6, '0') as a) k, generate_series(0, 9) d where iso6346_valid(k.a || d) limit 1 $function$
;
-- Nothing is handed over on a Sunday.
CREATE OR REPLACE FUNCTION demo_feed.workday(p_day date)
 RETURNS date
 LANGUAGE sql
 IMMUTABLE
AS $function$ select p_day + (extract(isodow from p_day) = 7)::int $function$
;

-- The way of a box: port, gate, site, empty, back to the line. The days follow from its id, so a day that was missed is caught up; a slow site or a forgotten box costs money.
CREATE OR REPLACE FUNCTION demo_feed.boxes(p_day date, p_back int DEFAULT 45)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k record; a int; b int; v_port date; v_out date; v_empty date; v_back date; v_over int; v_on date;
begin
  update customs u set at_in = coalesce(u.at_in, p_day) from consignments q join shipments s on s.consignment_id = q.id where q.id = u.consignment_id and u.at_in is null and s.status = 'at_port';
  update customs u set at_in = coalesce(u.at_in, q.ata - 2), at_out = greatest(coalesce(u.at_in, q.ata - 2), q.ata - 1) from consignments q join shipments s on s.consignment_id = q.id where q.id = u.consignment_id and u.at_out is null and s.status = 'at_site' and q.ata <= p_day;
  for k in select c.id, c.ata_port, c.gate_out, c.site_on, c.emptied_on, q.ata, q.ata_port as reached, s.status as ship from containers c
             join lateral (select x.status, x.consignment_id from packs p join shipments x on x.id = p.shipment_id where p.container_id = c.id order by x.id limit 1) s on true left join consignments q on q.id = s.consignment_id
            where c.export_date is null loop
    begin
      a := demo_feed.pct(k.id::text || 'bosalt'); b := demo_feed.pct(k.id::text || 'iade');
      v_port := coalesce(k.ata_port, case when k.ship = 'at_port' then p_day when k.ship = 'at_site' then coalesce(k.reached, k.ata - 2) end);
      continue when v_port is null or v_port > p_day;
      v_out := coalesce(k.gate_out, case when k.ata is not null then least(greatest(v_port + 1, k.ata - 1 - a % 2), k.ata) end);
      v_empty := coalesce(k.emptied_on, demo_feed.workday(k.ata + case when a < 14 then 8 + a else 1 + a % 3 end));
      v_back := demo_feed.workday(v_empty + case when b < 14 then 7 + b else 1 + b % 3 end);
      update containers set ata_port = v_port, gate_out = case when v_out <= p_day then v_out end, site_on = case when k.ata <= p_day then coalesce(k.site_on, k.ata) end, at_site = coalesce(k.ata <= p_day, false),
        emptied_on = case when v_empty <= p_day then v_empty end, export_date = case when v_back <= p_day then v_back end,
        return_place = case when v_back <= p_day then coalesce(return_place, (array['Liman boş konteyner sahası', 'Hattın iç terminali', 'Demiryolu terminali'])[1 + b % 3]) else return_place end where id = k.id;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'box ' || k.id, sqlerrm); end;
  end loop;
  -- the line sends its invoice about a week after a late box; one in eight counts too many days
  perform demo_feed.act_as(demo_feed.who('LJ-02'));
  for k in select z.*, c.late_reason from jsonb_to_recordset(lg_container_clock(p_back)) as z(id uuid, no text, line text, free int, steps jsonb, cur text, port_on date, out_on date, site_on date, empty_on date, back_on date, billed_days int) join containers c on c.id = z.id
            where z.port_on is not null and z.free is not null and (z.back_on is not null and z.billed_days is null or c.late_reason is null) loop
    begin
      v_over := coalesce(k.back_on, p_day) - k.port_on + 1 - k.free;
      continue when v_over <= 0;
      if k.late_reason is null then
        update containers set late_reason = case when coalesce(k.out_on, p_day) - k.port_on >= 6 then 'customs' when k.site_on is null then 'truck' when coalesce(k.empty_on, p_day) - k.site_on >= 6 then 'site' when k.empty_on is null then 'site' else 'return' end where id = k.id;
      end if;
      b := demo_feed.pct(k.id::text || 'fatura'); v_on := k.back_on + 5 + b % 8;
      if k.back_on is not null and k.line is not null and v_on <= p_day then
        a := v_over + case when b % 8 = 3 then 2 else 0 end;
        perform lg_container_step(k.id, 'bill', jsonb_build_object('company', k.line, 'number', 'DEM-' || k.no, 'on', v_on, 'amount', lg_container_charge(a, k.steps), 'currency', k.cur, 'days', a));
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'box bill ' || k.no, sqlerrm); end;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

-- The papers after a load: the carrier's invoice, the customs broker, the duty, the port. Some come late, a few are forgotten for months.
CREATE OR REPLACE FUNCTION demo_feed.carriage(p_day date, p_back int DEFAULT 120)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; a int; b int; v_rate numeric; v_cur text;
begin
  perform demo_feed.act_as(demo_feed.who('LJ-01'));
  for x in select s.id, s.scn, q.ata, q.transport_mode = 'Deniz' as sea, v.origin_country as f, v.dest_country as t, u.at_out, u.paper, p.currency as cur, w.worth, k.kinds, t.freight,
                  t.freight is not null or coalesce(p.incoterm_code, upper(left(btrim(p.incoterms), 3))) in ('EXW', 'FCA', 'FAS', 'FOB') as ours
             from shipments s join po p on p.id = s.po_id join voyages v on v.id = s.voyage_id join consignments q on q.id = s.consignment_id
             left join lateral (select max(c.at_out) as at_out, max(c.declaration_no) as paper from customs c where c.consignment_id = q.id) u on true
             left join lateral (select min(g.freight_eur) as freight from lg_consignment c join lg_trip g on g.code = c.trip_code where c.shipment_code = s.scn) t on true
             cross join lateral (select coalesce(sum(l.qty * l.unit_price), 0) as worth from po_lines l where l.po_id = p.id and not l.deleted) w
             cross join lateral (select coalesce(array_agg(distinct c.kind), '{}') as kinds from cost_allocations y join logistics_costs c on c.id = y.cost_id where y.shipment_id = s.id) k
            where s.status = 'at_site' and q.ata between p_day - p_back and p_day - 2 order by q.ata, s.scn loop
    a := demo_feed.pct(x.id::text || 'navlun'); b := demo_feed.pct(x.id::text || 'gumruk'); v_cur := case when x.cur in ('USD', 'EUR') then x.cur else 'USD' end;
    begin
      if x.ours and not 'freight' = any(x.kinds) and x.ata + (case when a < 4 then 70 + a * 9 else 3 + a % 11 end) <= p_day then
        perform lg_cost_save(jsonb_build_object('kind', 'freight', 'company', case when x.sea then 'Örnek Forwarder (demo)' else 'Demo Nakliyat' end, 'number', 'NAV-' || x.scn, 'on', x.ata + 1 + a % 3, 'currency', 'EUR', 'shipments', jsonb_build_array(x.id),
          'amount', round(case when x.freight is not null then x.freight * case when a < 70 then 1 when a < 88 then 1.03 else 1.12 end else demo_feed.road(x.f, x.t) * (0.86 + b * 0.003) end, 2), 'note', case when x.freight is not null and a >= 88 then 'Bekleme ve ek durak farkı dahil' end));
      end if;
      continue when x.f = x.t;
      if not 'customs' = any(x.kinds) and x.ata + (case when b < 3 then 60 + b * 11 else 4 + b % 12 end) <= p_day then
        perform lg_cost_save(jsonb_build_object('kind', 'customs', 'company', 'Demo Gümrük Müşavirliği', 'number', 'GMR-' || x.scn, 'on', x.ata + 2 + b % 3, 'currency', v_cur, 'shipments', jsonb_build_array(x.id), 'amount', case x.t when 'IQ' then 520 when 'RU' then 640 else 410 end + a * 3));
      end if;
      v_rate := case x.t when 'IQ' then 0.05 when 'RU' then 0.075 when 'TR' then 0.04 else 0 end;
      if v_rate > 0 and not 'duty' = any(x.kinds) and x.worth > 0 then                                          -- paid on the day the goods are released; now and then customs sets a higher value
        perform lg_cost_save(jsonb_build_object('kind', 'duty', 'company', 'Gümrük idaresi', 'number', coalesce(x.paper, 'VRG-' || x.scn), 'on', coalesce(x.at_out, x.ata - 1), 'currency', x.cur, 'shipments', jsonb_build_array(x.id),
          'amount', round(x.worth * (v_rate + case when b between 40 and 44 then 0.035 + (b - 40) * 0.006 else 0 end), 2), 'note', case when b between 40 and 44 then 'Gümrük kıymet farkı buldu, ek vergi ödendi' end));
      end if;
      if x.sea and not 'port' = any(x.kinds) then
        perform lg_cost_save(jsonb_build_object('kind', 'port', 'company', 'Deneme Liman İşletmesi (demo)', 'number', 'LIM-' || x.scn, 'on', x.ata - 1, 'currency', 'USD', 'shipments', jsonb_build_array(x.id), 'amount', 290 + b * 2));
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'carriage ' || x.scn, sqlerrm); end;
  end loop;
  if p_day = demo_feed.office_day(p_day, 2) then perform demo_feed.policy((date_trunc('month', p_day) - interval '1 month')::date, p_day); end if;
  perform demo_feed.act_as(null);
end $function$
;
-- One insurance invoice a month for all loads from abroad, shared by the value of the goods.
CREATE OR REPLACE FUNCTION demo_feed.policy(p_month date, p_on date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record;
begin
  perform demo_feed.act_as(demo_feed.who('LJ-02'));
  select jsonb_agg(s.id) as ids, round(sum(w.worth * lg_rate(s.org_id, p.currency, p_on)) / nullif(max(lg_rate(s.org_id, 'USD', p_on)), 0) * 0.0012, 2) as amount into x from shipments s join po p on p.id = s.po_id join voyages v on v.id = s.voyage_id join consignments q on q.id = s.consignment_id
    cross join lateral (select coalesce(sum(l.qty * l.unit_price), 0) as worth from po_lines l where l.po_id = p.id and not l.deleted) w
   where s.status = 'at_site' and q.ata >= p_month and q.ata < p_month + interval '1 month' and v.origin_country <> v.dest_country;
  if x.amount > 0 and not exists (select 1 from logistics_costs where invoice_no = 'NAK-' || to_char(p_month, 'YYYYMM')) then
    perform lg_cost_save(jsonb_build_object('kind', 'insurance', 'company', 'Örnek Sigorta (demo)', 'number', 'NAK-' || to_char(p_month, 'YYYYMM'), 'on', p_on, 'amount', x.amount, 'currency', 'USD', 'shipments', x.ids, 'basis', 'value', 'note', to_char(p_month, 'MM.YYYY') || ' nakliyat sigortası, abonman poliçe'));
  end if;
  perform demo_feed.act_as(null);
end $function$
;

-- The buyers look at their open orders: finished ones are closed on Wednesdays, small rests that will not come are cancelled on Thursdays, silent suppliers are called on Tuesdays.
CREATE OR REPLACE FUNCTION demo_feed.closing(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d int := extract(isodow from p_day); r record; v_boss uuid := demo_feed.who('SA-MD'); v_why text; h int;
begin
  if d not in (2, 3, 4) then return; end if;
  perform demo_feed.act_as(v_boss);
  create temp table if not exists open_order(id uuid, number text, project_id uuid, buyer uuid, due date, share numeric, open_lines int, unbilled int, waits boolean, open_bills int, moving int, last_on date, note_on date) on commit drop;
  truncate open_order;
  insert into open_order select z.* from jsonb_to_recordset(po_close_list()) as z(id uuid, number text, project_id uuid, buyer uuid, due date, share numeric, open_lines int, unbilled int, waits boolean, open_bills int, moving int, last_on date, note_on date);
  if d = 3 then
    for r in select o.buyer, array_agg(o.id) as ids from open_order o where o.open_lines = 0 and o.unbilled = 0 and o.open_bills = 0 and not o.waits and coalesce(o.last_on, o.due) < p_day - 10 and demo_feed.pct(o.id::text || p_day) < 70 group by 1 loop
      perform demo_feed.act_as(coalesce(r.buyer, v_boss)); perform po_close_many(r.ids);
    end loop;
  elsif d = 4 then
    for r in select * from open_order o where o.open_lines > 0 and o.share >= 0.9 and o.moving = 0 and not o.waits and o.open_bills = 0 and o.last_on < p_day - 30 order by o.last_on, o.id limit 2 loop
      h := demo_feed.pct(r.id::text || 'kalan'); v_why := case when h < 50 then 'measure' when h < 75 then 'vendor' when h < 90 then 'not_needed' else 'elsewhere' end;
      perform demo_feed.act_as(coalesce(r.buyer, v_boss));
      begin perform po_close_short(r.id, v_why, case v_why when 'measure' then 'Kantar farkı, saha mutabık' when 'vendor' then 'Tedarikçi kalan miktarı üretmeyeceğini yazdı' when 'not_needed' then 'Saha artık istemiyor' else 'Acil olduğu için yerel satıcıdan alındı' end);
      exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, r.project_id, 'close short ' || r.number, sqlerrm); end;
    end loop;
  else
    for r in select * from open_order o where o.open_lines > 0 and o.moving = 0 and not o.waits and o.due < p_day - 30 and coalesce(o.last_on, o.due) < p_day - 30 and (o.note_on is null or o.note_on < p_day - 20) order by demo_feed.pct(o.id::text || p_day), o.id limit 3 loop
      h := demo_feed.pct(r.id::text || p_day || 'not');
      perform demo_feed.ins(p_day, r.project_id, 'expediting_log', jsonb_build_object('po_id', r.id, 'org_id', (select org_id from po where id = r.id), 'kind', (array['call', 'email'])[1 + h % 2], 'risk', 'medium', 'author', coalesce(r.buyer, v_boss), 'next_action_date', p_day + 7,
        'body', (array['Tedarikçi arandı, kalan miktar için bu hafta tarih verecek.', 'Kalan kalemler için yazılı teyit istendi.', 'Üretici stoğu bekliyor, kalanı parti halinde gönderecek.', 'Satış sorumlusu değişmiş, yeni kişiye sipariş yeniden iletildi.'])[1 + h % 4]));
    end loop;
  end if;
  perform demo_feed.act_as(null);
end $function$
;

-- A site asks another site for material it has over: asked, answered the next day, sent, received a few days later.
CREATE OR REPLACE FUNCTION demo_feed.asks(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k record; h int; v_store uuid := demo_feed.who('INS-DP1'); v_wh uuid; v uuid;
begin
  for k in select * from wh_asks where status = 'sent' and send_on + 2 + demo_feed.pct(id::text || 'yol') % 4 <= p_day loop
    begin
      select d.warehouse_id into v_wh from stock_docs d where d.project_id = k.to_project_id and d.doc_type = 'receipt' and d.warehouse_id is not null group by 1 order by count(*) desc, 1 limit 1;
      perform demo_feed.act_as(v_store); set local role authenticated;
      perform decide_project_transfer(k.transfer_id, 'accepted', v_wh, null, 'Sayıldı, eksiksiz teslim alındı.');
      set local role none;
    exception when others then set local role none; insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, k.to_project_id, 'ask receive', sqlerrm); end;
  end loop;
  for k in select * from wh_asks where status = 'agreed' and send_on <= p_day loop
    begin
      perform demo_feed.act_as(v_store); set local role authenticated;
      perform wh_ask_send(k.id, p_day);
      set local role none;
    exception when others then set local role none; insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, k.from_project_id, 'ask send', sqlerrm); end;
  end loop;
  for k in select * from wh_asks where status = 'asked' and (asked_at at time zone 'Europe/Istanbul')::date < p_day - demo_feed.pct(id::text || 'gec') % 3 loop
    begin
      h := demo_feed.pct(k.id::text || 'cevap'); perform demo_feed.act_as(v_store);
      if h < 78 then perform wh_ask_answer(k.id, true, case when h < 58 then k.qty else ceil(k.qty * 0.7) end, demo_feed.workday(p_day + 1 + h % 3), case when h >= 58 and ceil(k.qty * 0.7) < k.qty then 'Kalanı bizde kullanılacak.' end);
      else perform wh_ask_answer(k.id, false, null, null, (array['Önümüzdeki ay bizim işte kullanılacak.', 'Paketleri açılmış, sevke uygun değil.', 'Kalite blokajı kalkmadan veremeyiz.'])[1 + h % 3]); end if;
      update wh_asks set answered_at = p_day + time '08:30' where id = k.id;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, k.from_project_id, 'ask answer', sqlerrm); end;
  end loop;
  if extract(isodow from p_day) < 6 and demo_feed.pct(p_day || 'talep') < 24 then
    perform demo_feed.act_as(demo_feed.who('SA-MD'));
    -- the nearest need that another site of the same country can cover in full
    select z.id, z.who, z.qty, z.need_on, z.project_id, s.site->>'project_id' as from_id, s.site->>'warehouse_id' as wh into k
      from jsonb_to_recordset(wh_elsewhere()) as z(id uuid, who uuid, qty numeric, need_on date, project_id uuid, at jsonb) cross join lateral (select q.site from jsonb_array_elements(z.at) q(site) limit 1) s
     where (s.site->>'spare')::numeric >= z.qty and (select country from projects where id = z.project_id) = (select country from projects where id = (s.site->>'project_id')::uuid) and z.need_on > p_day
       and not exists (select 1 from wh_asks w where w.mr_line_id = z.id) and not exists (select 1 from mr_lines l where l.id = z.id and lower(l.unit) in ('l', 'lt', 'litre', 'm3', 'm³'))
     order by demo_feed.pct(z.id::text || p_day), z.id limit 1;
    if k.id is not null then
      begin
        perform demo_feed.act_as(coalesce(k.who, demo_feed.who('SA-01')));
        v := wh_ask(jsonb_build_object('line', k.id, 'from', k.from_id, 'warehouse', k.wh, 'qty', k.qty, 'needed_on', least(k.need_on, p_day + 12), 'note', 'Bizde bitti, sizde fazla görünüyor. Yeni sipariş vermeden önce soruyoruz.'));
        update wh_asks set asked_at = p_day + time '07:40' where id = v;
      exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, k.project_id, 'ask', sqlerrm); end;
    end if;
  end if;
  perform demo_feed.act_as(null);
end $function$
;


-- Stock counts: every Tuesday two running sites count what the ABC list asks for first; the storekeeper counts the next day, cost control approves a few days later and differences go to the stock.
CREATE OR REPLACE FUNCTION demo_feed.counts(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare k record; v uuid; v_store uuid := demo_feed.who('INS-DP1');
begin
  for k in select id from cycle_counts where status = 'counted' and count_date + 3 + demo_feed.pct(id::text) % 3 <= p_day loop
    begin
      perform demo_feed.act_as(demo_feed.who('PL-02'));
      update cycle_counts set status = 'closed' where id = k.id;
      perform demo_feed.act_as(null);
      update cycle_counts set approved_at = p_day + time '08:20' where id = k.id;
      update stock_docs d set doc_date = p_day from cycle_counts c where c.id = k.id and d.id = c.adjust_doc_id;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'count approve', sqlerrm); end;
  end loop;
  perform demo_feed.act_as(v_store);
  for k in select id from cycle_counts where status = 'open' and count_date < p_day loop
    begin
      update cycle_count_items set counted_qty = system_qty - case when demo_feed.pct(id::text) < 4 and system_qty >= 5 then greatest(1, round(system_qty * 0.02)) else 0 end,
        location_ok = demo_feed.pct(id::text || 'yer') >= 3, label_ok = demo_feed.pct(id::text || 'etiket') >= 5 where count_id = k.id and counted_qty is null;
      update cycle_counts set status = 'counted' where id = k.id;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'count', sqlerrm); end;
  end loop;
  if extract(isodow from p_day) = 2 then
    for k in select w.id, w.org_id, w.code, (select count(*) from cycle_counts c where c.warehouse_id = w.id) as n from warehouses w join projects p on p.id = w.project_id and p.is_active
        where w.code like 'AH-%' and exists (select 1 from stock_balance b where b.warehouse_id = w.id and b.qty > 0) and not exists (select 1 from cycle_counts c where c.warehouse_id = w.id and c.status <> 'closed')
        order by (select max(c.count_date) from cycle_counts c where c.warehouse_id = w.id) nulls first, w.code limit 2 loop
      begin
        insert into cycle_counts(org_id, warehouse_id, number, count_date, counted_by, created_at) values (k.org_id, k.id, 'CC-' || right(k.code, 2) || '-' || k.n + 1, p_day, 'Ambar sayım ekibi', p_day + time '05:30') returning id into v;
        perform demo_feed.count_lines(v);
      exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'count open', sqlerrm); end;
    end loop;
  end if;
  perform demo_feed.act_as(null);
end $function$
;

-- The twenty lots of the count's store that are longest due by their ABC class.
CREATE OR REPLACE FUNCTION demo_feed.count_lines(p_count uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  insert into cycle_count_items(org_id, count_id, inventory_item_id, location_id, system_qty)
  select c.org_id, c.id, b.inventory_item_id, b.location_id, b.qty from cycle_counts c join stock_balance b on b.warehouse_id = c.warehouse_id and b.qty > 0
    join v_wh_item_lines l on l.id = b.inventory_item_id left join v_wh_count_due d on d.warehouse_id = c.warehouse_id and d.item_key = l.item_key
   where c.id = p_count order by d.abc_class, d.days_since_count desc nulls first, b.inventory_item_id limit 20 $function$
;

-- The team's routine cards are ticked off in the course of the day by the person they belong to; about one in twelve is missed (the next copy closes it as "not done").
CREATE OR REPLACE FUNCTION demo_feed.routines(p_now timestamptz DEFAULT now())
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  with c as materialized (select * from (select i.id, i.org_id, i.status, i.assignee_id,
        (i.due_date + r.at_time::time + make_interval(mins => 15 + demo_feed.pct('t' || i.id) * greatest(20, extract(epoch from time '19:45' - r.at_time::time) / 60 - 15)::int / 100)) at time zone 'Europe/Istanbul' as done_at
      from tm_items i join tm_recurrences r on r.id = i.recurrence_id join profiles p on p.id = i.assignee_id and p.note = 'Demo ekip üyesi (giriş yapamaz)'
      where i.resolved_at is null and i.archived_at is null and i.status in ('TODO', 'RECURRING', 'IN_PROGRESS') and demo_feed.pct(i.id::text) >= 8) q where done_at <= p_now),
  l as (update tm_checklist t set done = true from c where t.item_id = c.id and not t.done),
  h as (insert into tm_history(org_id, item_id, actor_id, field, old_value, new_value, at) select org_id, id, assignee_id, 'status', status, 'DONE', done_at from c)
  update tm_items i set status = 'DONE', resolution = 'done', resolved_at = c.done_at from c where i.id = c.id $function$
;

-- Other cards of the team: whoever has late work finishes the two oldest cards a day and sends them on; what waits for approval for more than a day is decided, at most forty a day.
CREATE OR REPLACE FUNCTION demo_feed.cards(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v text; v_from text;
begin
  for x in select i.id, i.org_id, a.approver_id as who, i.status, y.workflow_code as flow from tm_items i join tm_work_types y on y.code = i.type_code
      join tm_approvals a on a.item_id = i.id and a.decision = 'pending' and a.step = case i.status when 'APPROVAL_CHIEF' then 1 else 2 end
      join profiles p on p.id = a.approver_id and p.note = 'Demo ekip üyesi (giriş yapamaz)'
      where i.status in ('APPROVAL_CHIEF', 'APPROVAL_MANAGER') and i.status_changed_at < p_day - 1 order by i.status desc, i.due_date, i.id limit 40 loop
    select t.id into v from tm_transitions t where t.workflow_code = x.flow and t.from_status = x.status and t.post ? 'approve_step' limit 1;
    perform demo_feed.act_as(x.who);
    insert into tm_history(org_id, item_id, actor_id, field, old_value, new_value) select x.org_id, x.id, x.who, 'status', x.status, tm_move(x.id, v)->>'to';
  end loop;
  for x in select * from (select i.id, i.org_id, i.assignee_id as who, i.status, y.workflow_code as flow, row_number() over (partition by i.assignee_id order by i.due_date, i.id) as n
        from tm_items i join tm_work_types y on y.code = i.type_code join profiles p on p.id = i.assignee_id and p.note = 'Demo ekip üyesi (giriş yapamaz)'
        where i.resolved_at is null and i.archived_at is null and i.recurrence_id is null and i.type_code <> 'EPC' and i.status in ('TODO', 'IN_PROGRESS', 'ON_HOLD') and i.due_date < p_day - 3
          and not exists (select 1 from tm_items c where c.parent_id = i.id and c.resolved_at is null)) q where n <= 2 loop
    perform demo_feed.act_as(x.who);
    update tm_checklist set done = true where item_id = x.id and not done;
    v_from := x.status;
    if v_from = 'ON_HOLD' then v_from := coalesce(tm_move(x.id, (select t.id from tm_transitions t where t.workflow_code = x.flow and t.from_status = 'ON_HOLD' limit 1))->>'to', v_from); end if;
    select t.id into v from tm_transitions t where t.workflow_code = x.flow and t.from_status = v_from and t.post ?| array['start_approvals', 'resolution_done'] order by t.post ? 'start_approvals' desc limit 1;
    insert into tm_history(org_id, item_id, actor_id, field, old_value, new_value) select x.org_id, x.id, x.who, 'status', x.status, tm_move(x.id, v, 'İş tamamlandı.')->>'to';
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.step(p_day date DEFAULT ((now() AT TIME ZONE 'Europe/Istanbul'::text))::date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; f demo_feed.flow; part text; v_off boolean; i int;
begin
  insert into demo_feed.days values (p_day) on conflict do nothing;
  if not found then return; end if;
  begin perform demo_feed.adopt(p_day); exception when others then
    insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'adopt', sqlerrm); end;
  -- A permit ends with its day on every site, also where the job was finished in the meantime
  update work_permits w set status = 'closed', closed_at = w.valid_to where w.status = 'open' and w.valid_to < p_day and w.id in (select row_id from demo_feed.log where table_name = 'work_permits');
  -- Sundays and public holidays: no office or site work, only vehicles on the road
  v_off := extract(isodow from p_day) = 7 or demo_feed.holiday(p_day);
  if not v_off then
    for p in select id, is_active from projects loop
      for f in select * from demo_feed.flow where project_id = p.id and due <= p_day order by due, id loop
        begin
          perform demo_feed.advance(p_day, f);
        exception when others then
          insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p.id, f.stage, sqlerrm);
        end;
      end loop;
      continue when not p.is_active;   -- finished: what was ordered still arrives and is paid, nothing new starts
      begin
        -- A big site asks for material every day: two to six requisitions on a weekday, sometimes one on Saturday.
        for i in 1 .. case when extract(isodow from p_day) < 6 then 2 + demo_feed.pct(p.id::text || p_day) % 5 when demo_feed.pct(p.id::text || p_day) < 40 then 1 else 0 end loop
          perform demo_feed.new_purchase(p_day, p.id);
        end loop;
      exception when others then
        insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p.id, 'new_purchase', sqlerrm);
      end;
      begin
        perform demo_feed.site(p_day, p.id);
      exception when others then
        insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, p.id, 'site', sqlerrm);
      end;
    end loop;
  end if;
  foreach part in array case when v_off then array['logistics','trips'] else array['office','finance','logistics','trips','boxes','carriage','closing','asks','counts','others','extra','more','payroll','enrich','crews','rentals','declarations','property','money','cards','risks','boards','project_end','documents','drawings','letters','supplier_docs','papers','deals','calls','tanks','wear','shop','scaffolds','revise','land','permits','stays','ventures','damages','statements','chases','finals','common','goods_back','handed','pours','dips','tomorrow','gate','firm_lists','meals','trainings','rotation','provision','reads','month_cost','replan','words','quality','meters','seats','camp_life','bidders'] end loop
    begin
      execute format('select demo_feed.%I($1)', part) using p_day;
    exception when others then
      insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, part, sqlerrm);
    end;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.task(p_day date, p_project uuid, p_title text, p_ref text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s record;
begin
  select id, org_id, lead_id, created_by into s from tm_spaces where archived_at is null order by (project_id is not distinct from p_project) desc, id limit 1;
  if s.id is null then return; end if;
  perform demo_feed.ins(p_day, p_project, 'tm_items', jsonb_build_object('space_id', s.id, 'org_id', s.org_id, 'type_code', 'TSK', 'title', p_title, 'status', 'TODO', 'priority', 'high',
     'assignee_id', coalesce(s.lead_id, s.created_by), 'reporter_id', s.created_by, 'start_date', p_day, 'due_date', p_day + 5, 'source_ref', p_ref, 'status_changed_at', p_day));
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.tax(p_before numeric, p_base numeric, p_br jsonb)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(sum(greatest(0, least(greatest(0, p_before) + p_base, coalesce(upto, 1e15)) - greatest(greatest(0, p_before), lo)) * rate), 0)
  from (select (b->>'rate')::numeric rate, (b->>'upto')::numeric upto, coalesce(lag((b->>'upto')::numeric) over (order by n), 0) lo from jsonb_array_elements(p_br) with ordinality t(b, n)) x
  where p_base > 0 $function$
;

-- ───────────── Risks, boards, closing (0151) ─────────────
-- Each due risk is looked at by its owner, a few days late now and then; measures are carried out near their day, some risks end, a new one is reported about twice a month.
CREATE OR REPLACE FUNCTION demo_feed.risks(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; t record; h int; v_done boolean; v_chance int; v_note text; v_new jsonb; v_same text[] := array['Değişen bir şey yok.', 'Durum aynı, izleniyor.', 'Yeni bilgi yok.', ''];
begin
  for r in select * from rk_risks x where x.status = 'open' order by x.review_on, x.number loop
    perform demo_feed.act_as(coalesce(r.owner_id, demo_feed.who('GMY-PRJ')));
    v_done := r.action is not null and r.action_done is null and r.action_due <= p_day + 3 and demo_feed.pct(r.id::text || p_day || 'tedbir') < 22;
    continue when not v_done and not (r.review_on <= p_day and (p_day - r.review_on >= 6 or demo_feed.pct(r.id::text || p_day) < 60));
    h := demo_feed.pct(r.id::text || p_day || 'bak');
    if r.created_at::date < p_day - 60 and r.chance <= 2 and h >= 88 then perform rk_end(r.id, 'closed', jsonb_build_object('note', 'Konu kapandı, artık beklenmiyor.')); continue; end if;
    if r.created_at::date < p_day - 30 and r.chance = 5 and h >= 75 then
      perform rk_end(r.id, 'happened', jsonb_build_object('amount', round(r.amount * (0.6 + demo_feed.pct(r.id::text || 'tutar') / 200.0), -3), 'days', round(r.days * 0.8), 'note', 'Beklediğimiz oldu, gideri bütçeye işledik.')); continue;
    end if;
    select x.c, x.n into v_chance, v_note from (select case when v_done or (h < 26 and r.chance > 1) then greatest(r.chance - 1, 1) when h < 36 and r.chance < 5 then r.chance + 1 else r.chance end as c,
      case when v_done then 'Tedbir uygulandı.' when h < 26 and r.chance > 1 then 'Durum daha iyi görünüyor, olasılığı düşürdük.' when h < 36 and r.chance < 5 then 'Olasılık arttı, iki haftada bir bakacağız.' else v_same[1 + h % 4] end as n) x;
    perform rk_review(r.id, jsonb_build_object('chance', v_chance, 'amount', r.amount, 'days', r.days, 'note', v_note, 'action_done', v_done or r.action_done is not null));
  end loop;
  if demo_feed.pct(p_day || 'yenirisk') < 9 then
    select x.*, p.id as project into t from (values
      ('20001', 'people', 'Boya ekibi bayramdan sonra geç dönebilir', 'Geçen yıl ekibin üçte biri bir hafta geç geldi.', 3, 6, 'TRY', 7, 'İkinci bir ekiple ön anlaşma yap', 'INS-PM1'),
      ('20002', 'supply', 'Kazan parçaları ağır yük iznine takılabilir', 'Karayolu izni her sefer için ayrı isteniyor.', 3, 0.8, 'USD', 12, 'İzin başvurusunu gemi kalkarken yap', 'LJ-MD'),
      ('20003', 'time', 'Köprü kirişleri için vinç bulunamayabilir', 'Bu kapasitede vinçten ülkede dört tane var.', 3, 18, 'TRY', 14, 'Vinci üç ay önceden ayırt', 'MAK-GM'),
      ('20004', 'money', 'İthal aydınlatmanın gümrük vergisi artabilir', null, 2, 0.3, 'EUR', null, 'Siparişi vergi değişmeden ver', 'SA-01'),
      ('20005', 'safety', 'Köprü altında tekne trafiği kazaya yol açabilir', 'Nehirden günde 40 tekne geçiyor.', 2, 0.5, 'USD', 5, 'Şamandıra ve gözcü koy', 'ISG-02'),
      ('20006', 'time', 'Ameliyathane tavanları geç kapanabilir', 'Altı ayrı ekip aynı tavanda çalışıyor.', 4, 14, 'TRY', 20, 'Tavan işleri için ortak günlük plan yap', 'INS-PM1'),
      ('20007', 'people', 'Kalıpçı ekip başka işe geçebilir', null, 3, 0.9, 'EUR', 15, 'Ekiple iş sonuna kadar sözleşme yap', 'DE-MD'),
      ('20008', 'permit', 'Kazan ruhsatı için ek deney istenebilir', null, 3, 0.7, 'USD', 25, 'Deney planını ruhsat kurumuna önceden göster', 'KL-02'),
      ('20011', 'supply', 'Hazır beton santrali bayramda durabilir', null, 2, 5, 'TRY', 4, 'İkinci santralle yedek anlaşma yap', 'SA-02'),
      (null, 'money', 'Kredi faizleri yükselebilir', null, 3, 25, 'TRY', null, 'Kısa vadeli krediyi uzun vadeye çevir', 'GMY-MAL'),
      ('20003', 'contract', 'Süre uzatımı kabul edilmeyebilir', 'İşveren yağışlı günlerin yarısını saymıyor.', 3, 60, 'TRY', 20, 'Yağış kayıtlarını ayda bir işverene imzalat', 'HK-MD'),
      ('20001', 'design', 'Cephe detayı yangın yönetmeliğine takılabilir', null, 2, 9, 'TRY', 15, 'Detayı itfaiyeye önceden göster', 'MT-MD'),
      ('20007', 'money', 'Enerji fiyatları ısıtma giderini artırabilir', null, 3, 0.25, 'EUR', null, 'Kış için sabit fiyatlı sözleşme yap', 'DE-MD'),
      ('20012', 'permit', 'Ağaç kesim izni gecikebilir', 'Kesim mart başında yasaklanıyor.', 3, 0.4, 'EUR', 30, 'Başvuruyu ocak ortasında yap', 'DE-MD')) x(job, kind, title, cause, chance, amount, cur, days, action, own)
      left join projects p on p.job_no = x.job where (x.job is null or p.is_active) and not exists (select 1 from rk_risks k where k.title = x.title) order by demo_feed.pct(x.title || p_day), x.title limit 1;
    if t.title is not null then
      perform demo_feed.act_as(demo_feed.who('GMY-PRJ'));
      v_new := jsonb_build_object('title', t.title, 'kind', t.kind, 'cause', t.cause, 'project', t.project, 'chance', t.chance, 'amount', t.amount * 1000000, 'currency', t.cur, 'days', t.days, 'response', 'reduce', 'action', t.action, 'action_due', demo_feed.workday(p_day + 25 + demo_feed.pct(t.title) % 20), 'owner', demo_feed.who(t.own));
      set local role authenticated; perform rk_save(v_new); set local role none;   -- the number is given only to a signed-in person
    end if;
  end if;
  perform demo_feed.act_as(null);
end $function$
;

-- What comes before the boards, with the words of the decision, who carries it out, in how many days and what is reported back. ISG = the OHS committee of any site.
CREATE OR REPLACE FUNCTION demo_feed.topics()
 RETURNS TABLE(board text, title text, reason text, body text, asker text, own text, days int, done text, registry boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select * from (values
    ('YK', '2027 yılı bütçesi', null, '2027 yılı bütçesi sunulan haliyle onaylandı.', 'GMY-MAL', 'GMY-MAL', 15, 'Bütçe projelere dağıtıldı.', false),
    ('YK', 'Viyadük parselleri için erken ödeme', null, 'Son parselin bedeli hemen ödenecek.', 'ALT-PM1', 'ALT-PM1', 14, 'Ödeme yapıldı, parsel teslim alındı.', false),
    ('YK', 'Tuzla''da depo arsası', null, 'Arsa için pazarlık başlatılacak.', 'LJ-MD', 'GMY-TIC', 45, 'Satıcıyla ön anlaşma imzalandı.', false),
    ('IRK', 'Liman genişletme ihalesi', null, 'Teklif verilecek.', 'TK-MD', 'TK-MD', 35, 'Teklif verildi.', false),
    ('IRK', 'Veri merkezi ihalesi için ortaklık', null, 'Deneyimli bir firmayla iş ortaklığı kurulacak.', 'TK-01', 'TK-01', 21, 'Ortaklık sözleşmesi imzalandı.', false),
    ('ISG', 'Buzlu yolda kum ve zincir', null, 'Şantiye yollarına her sabah kum dökülecek.', 'ISG-02', 'INS-SS1', 7, 'Kum deposu kuruldu.', false),
    ('YK', 'Genel kurul tarihi', null, 'Genel kurul nisan sonunda toplanacak.', 'YON-01', 'HK-MD', 30, 'Çağrı ilan edildi, ortaklara yazıldı.', false),
    ('YK', 'Bağımsız denetçi seçimi', null, 'Geçen yılki denetçi yeniden önerilecek.', 'GMY-MAL', 'GMY-MAL', 30, 'Denetçiyle sözleşme imzalandı.', false),
    ('YK', 'Merkez giderlerinin sınırı', null, 'Merkez giderleri geçen yılı yüzde 10''dan fazla aşmayacak.', 'GMY-KUR', 'GMY-KUR', 15, 'Birimlere yazıldı.', false),
    ('YK', 'Boştaki kule vinçlerin kiraya verilmesi', 'İki vinç şubattan sonra boşta kalıyor.', 'Boşta kalan vinçler kiraya verilecek.', 'MAK-GM', 'MAK-GM', 30, 'Bir vinç için sözleşme yapıldı.', false),
    ('YK', 'Sağlık sigortasının yenilenmesi', 'Poliçe gelecek ay bitiyor.', 'Poliçe aynı firmayla yenilenecek.', 'IK-MD', 'IK-MD', 15, 'Poliçe yenilendi.', false),
    ('YK', 'Kazan şubesine ikinci imza yetkilisi', 'Şube müdürü izindeyken ödeme yapılamıyor.', 'Şube muhasebecisine ikinci imza yetkisi verildi.', 'RU-MD', 'HK-MD', 20, 'Sicile işlendi.', true),
    ('YK', 'Boş arsaların satışı', 'Dört arsa beş yıldır kullanılmıyor.', 'İki arsa satılacak, ikisi elde tutulacak.', 'GYK-GM', 'GYK-GM', 60, 'Satış ilanı verildi.', false),
    ('YK', 'Yıllık ücret artışı', null, 'Ücret artışı önerildiği gibi uygulanacak.', 'IK-MD', 'IK-MD', 15, 'Yeni ücretler bordroya işlendi.', false),
    ('YK', 'Banka kredi sınırının artırılması', 'Üç proje aynı ayda malzeme alıyor.', 'Bankalarla yeni sınır konuşulacak.', 'GMY-MAL', 'GMY-MAL', 30, 'İki bankayla anlaşıldı.', false),
    ('YK', 'Araçlara takip cihazı', null, 'Bütün şirket araçlarına takip cihazı takılacak.', 'LJ-MD', 'LJ-MD', 45, 'Cihazlar takıldı.', false),
    ('IRK', 'Üniversite kampüsü için fiyat indirimi', 'İşveren ikinci turda yeni fiyat istedi.', 'En fazla yüzde 2 indirim yapılacak.', 'TK-01', 'TK-01', 10, 'Yeni fiyat verildi.', false),
    ('IRK', 'Atık su arıtma işinde ortaklık payı', null, 'Payımız yüzde 60 olarak kalacak.', 'TK-MD', 'TK-MD', 14, 'Ortakla mutabık kalındı.', false),
    ('IRK', 'Kentsel dönüşüm ihalesi', null, 'Teklif verilecek.', 'TK-02', 'TK-02', 30, 'Teklif verildi.', false),
    ('IRK', 'Nehir taşımasında ikinci nakliyeci', 'İlk sefer tek bir nakliyeciye bağlı.', 'İkinci bir nakliyeciyle de anlaşma yapılacak.', 'LJ-MD', 'LJ-MD', 30, 'Anlaşma imzalandı.', false),
    ('IRK', 'Geciken hakedişler için faiz yazısı', 'Üç hakediş 30 günü geçti.', 'İşverene faiz yazısı gönderilecek.', 'MI-MD', 'HK-MD', 10, 'Yazı gönderildi.', false),
    ('IRK', 'Taşeron teminatları', 'İki taşeron teminatını yenilemedi.', 'Teminatı biten taşerona ödeme yapılmayacak.', 'HK-MD', 'HK-01', 14, 'İki taşeron da teminatını yeniledi.', false),
    ('IRK', 'Soğuk günler için yedek işler', null, 'Her şantiye soğukta yapılabilecek işleri listeleyecek.', 'PL-MD', 'PL-MD', 10, 'Listeler toplandı.', false),
    ('IRK', 'Risk listesinin özeti', null, 'Üç aylık özet yönetim kuruluna sunulacak.', 'PL-MD', 'PL-MD', 20, 'Özet sunuldu.', false),
    ('DK', 'Habersiz kasa sayımları', null, 'Her şantiyede ayda bir habersiz kasa sayımı yapılacak.', 'YK-05', 'MI-MD', 30, 'İlk sayımlar yapıldı, fark yok.', false),
    ('DK', 'Tek teklifle yapılan alımlar', null, 'Tek teklifli her alımın gerekçesi yazılacak.', 'YK-05', 'SA-MD', 30, 'Kural uygulanıyor.', false),
    ('DK', 'Kullanıcı yetkilerinin gözden geçirilmesi', null, 'Bütün yetkilere yılda iki kez bakılacak.', 'YK-05', 'BT-MD', 30, 'İlk inceleme bitti.', false),
    ('ISG', 'Acil durum tatbikatı', null, 'Gündüz ve gece birer tatbikat yapılacak.', 'ISG', 'SS', 21, 'Tatbikat yapıldı, herkes altı dakikada toplandı.', false),
    ('ISG', 'Yangın tüplerinin yeri', null, 'Her katta iki yangın tüpü bulunacak.', 'ISG', 'SS', 10, 'Eksik tüpler yerleştirildi.', false),
    ('ISG', 'Elektrik panolarının kilidi', null, 'Bütün panolar kilitli tutulacak.', 'ISG', 'SS', 7, 'Panolar kilitlendi.', false),
    ('ISG', 'Yaya yolunun ayrılması', 'Kamyonlar ve yayalar aynı kapıdan giriyor.', 'Araç yolu ile yaya yolu bariyerle ayrılacak.', 'ISG', 'SS', 14, 'Bariyerler kondu.', false),
    ('ISG', 'Yeni gelenlerin eğitimi', null, 'Eğitim almayan kimse sahaya girmeyecek.', 'ISG', 'SS', 5, 'Kapıda kontrol başladı.', false),
    ('ISG', 'Yüksekte çalışma kemerleri', null, 'Eski kemerler toplanıp yenileri dağıtılacak.', 'ISG', 'SS', 14, 'Kemerler değiştirildi.', false),
    ('ISG', 'Gürültülü işlerde kulaklık', null, 'Kırım ve kesim işlerinde kulaklık zorunlu olacak.', 'ISG', 'SS', 10, 'Kulaklıklar dağıtıldı.', false),
    ('ISG', 'İlk yardım dolabı', null, 'Dolaplar tamamlanacak ve ayda bir bakılacak.', 'ISG', 'SS', 7, 'Dolaplar tamamlandı.', false),
    ('ISG', 'Kaldırma halatlarının kontrolü', null, 'Halatlar her ay kontrol edilip etiketlenecek.', 'ISG', 'SS', 14, 'İlk kontrol yapıldı, üç halat değiştirildi.', false),
    ('ISG', 'Akşam aydınlatması', null, 'Karanlık kalan geçişlere lamba konacak.', 'ISG', 'SS', 10, 'Lambalar takıldı.', false)) x(board, title, reason, body, asker, own, days, done, registry) $function$
;

-- Yesterday's meeting is written into the book, the topics get their answer, signatures come in, decisions are carried out near their day, the next meeting is called and new topics are put forward.
CREATE OR REPLACE FUNCTION demo_feed.boards(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b record; m record; d record; t record; g record; h int; v uuid; v_next date; v_kind text;
begin
  for b in select x.*, (select z.person_id from bd_members z where z.board_id = x.id and z.duty = 'secretary' order by z.sort limit 1) as sec, (select e.user_id from hr_employees e join bd_members z on z.person_id = e.user_id and z.board_id = x.id where e.position_code like '%-SS1' limit 1) as site
             from bd_boards x where x.is_active order by x.short loop
    continue when b.sec is null;
    begin
      perform demo_feed.act_as(b.sec); v_kind := case b.kind when 'safety' then 'ISG' else b.short end;
      for m in select * from bd_meetings q where q.board_id = b.id and not q.held and q.on_day < p_day order by q.on_day loop
        perform bd_meeting_save(jsonb_build_object('id', m.id, 'on', m.on_day, 'place', m.place, 'held', true, 'minutes', (select q.minutes from bd_meetings q where q.board_id = b.id and q.held order by q.on_day desc limit 1),
          'present', (select jsonb_agg(z.person_id order by z.sort) from bd_members z where z.board_id = b.id and not (z.duty = 'member' and z.sort = 2 + demo_feed.pct(m.id::text || 'yok') % 9))));
        for d in select * from bd_decisions q where q.board_id = b.id and q.status = 'waiting' and q.asked_on <= m.on_day order by q.asked_on, q.id loop
          h := case b.kind when 'safety' then 99 else demo_feed.pct(d.id::text || m.on_day) end; select * into t from demo_feed.topics() x where x.title = d.title limit 1;
          if h < 12 then perform bd_decide(d.id, 'later', '{}');
          elsif h < 22 then perform bd_decide(d.id, 'rejected', jsonb_build_object('meeting', m.id, 'body', 'Şimdilik onaylanmadı. Konu üç ay sonra yeniden görüşülecek.'));
          else perform bd_decide(d.id, 'decided', jsonb_build_object('meeting', m.id, 'body', coalesce(t.body, 'Öneri kabul edildi.'), 'due', demo_feed.workday(m.on_day + coalesce(t.days, 21)), 'registry', coalesce(t.registry, false),
                 'owner', coalesce(case t.own when 'SS' then b.site else demo_feed.who(t.own) end, d.asked_by, b.sec))); end if;
        end loop;
      end loop;
      for g in select s.decision_id, s.person_id from bd_signs s join bd_decisions q on q.id = s.decision_id where q.board_id = b.id and s.signed_on is null and q.decided_on < p_day loop
        if (demo_feed.pct(g.decision_id::text || g.person_id || p_day) < case when g.person_id = demo_feed.who('YK-04') then 3 else 24 end) then perform bd_sign(g.decision_id, g.person_id, p_day); end if;
      end loop;
      for d in select * from bd_decisions q where q.board_id = b.id and (q.status = 'decided' and q.due_on <= p_day + 4 and q.decided_on < p_day or q.registry = 'needed' and q.decided_on < p_day - 9) order by q.due_on, q.id loop
        if d.registry = 'needed' and demo_feed.pct(d.id::text || p_day || 'sicil') < 20 then perform bd_step(d.id, 'registered', jsonb_build_object('on', p_day)); end if;
        if d.status = 'decided' and d.due_on <= p_day + 4 and demo_feed.pct(d.id::text || p_day || 'is') < 28 then
          perform bd_step(d.id, 'done', jsonb_build_object('on', p_day, 'note', coalesce((select x.done from demo_feed.topics() x where x.title = d.title limit 1), (array['Tamamlandı.', 'Yapıldı, belgesi dosyada.', 'Karar uygulandı.'])[1 + demo_feed.pct(d.id::text) % 3])));
        end if;
      end loop;
      -- the next meeting is called two weeks ahead; now and then a site forgets it for a while
      select greatest(max(q.on_day) + coalesce(b.every_days, 90), p_day + 5) into v_next from bd_meetings q where q.board_id = b.id and q.held;
      if v_next is not null and v_next <= p_day + 14 and not exists (select 1 from bd_meetings q where q.board_id = b.id and not q.held) and (demo_feed.pct(b.short || to_char(p_day, 'YYYY-MM') || 'unut') >= case b.kind when 'safety' then 12 else 0 end) then
        while extract(isodow from v_next) > 5 or demo_feed.holiday(v_next) loop v_next := v_next + 1; end loop;
        perform bd_meeting_save(jsonb_build_object('board', b.id, 'on', v_next, 'place', (select q.place from bd_meetings q where q.board_id = b.id and q.place is not null order by q.on_day desc limit 1)));
      end if;
      if extract(isodow from p_day) < 6 and (demo_feed.pct(b.short || p_day || 'konu') < case v_kind when 'YK' then 13 when 'IRK' then 14 when 'DK' then 4 else 6 end) and (select count(*) from bd_decisions q where q.board_id = b.id and q.status = 'waiting') < 5 then
        select x.* into t from demo_feed.topics() x where x.board = v_kind and not exists (select 1 from bd_decisions q where q.board_id = b.id and q.title = x.title and q.asked_on > p_day - 250) and x.title not in ('2027 yılı bütçesi', 'Viyadük parselleri için erken ödeme', 'Buzlu yolda kum ve zincir')
         order by demo_feed.pct(x.title || b.short || p_day), x.title limit 1;
        if t.title is not null then
          v := bd_ask(jsonb_build_object('board', b.id, 'title', t.title, 'reason', t.reason, 'project', b.project_id, 'needed_on', case when b.kind <> 'safety' and demo_feed.pct(t.title || 'gun') < 60 then p_day + 20 + demo_feed.pct(t.title) % 25 end));
          update bd_decisions set asked_by = coalesce(case t.asker when 'ISG' then b.sec else demo_feed.who(t.asker) end, b.sec) where id = v;
        end if;
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, b.project_id, 'boards ' || b.short, sqlerrm); end;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

-- The steps of a closing are done near their day; the release, the bank account and the final acceptance wait for the steps before them.
CREATE OR REPLACE FUNCTION demo_feed.project_end(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s record;
begin
  for s in select c.* from pc_steps c where c.status = 'open' and c.due_on <= p_day + 3 and c.owner_id is not null and demo_feed.pct(c.id::text || p_day) < 8
              and not (c.key in ('release', 'bank', 'final') and exists (select 1 from pc_steps z where z.project_id = c.project_id and z.status = 'open' and z.sort < c.sort)) order by c.sort loop
    perform demo_feed.act_as(s.owner_id);
    perform pc_step(s.id, 'done', p_day, case s.key when 'account' then 'İşverenle mutabık kalındı.' when 'retention' then 'Kesinti hesaba geçti.' when 'archive' then 'Arşiv tamamlandı, merkeze gönderildi.' when 'release' then 'İbraname karşılıklı imzalandı.' when 'bank' then 'Hesap kapatıldı.' when 'final' then 'Kesin kabul tutanağı imzalandı.' end);
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

-- Human Resources renews employee documents every working day, sooner when one has run out, each for as long as it lasted before; a new employee gets the safety training on the first day.
CREATE OR REPLACE FUNCTION demo_feed.documents(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d record;
begin
  if extract(isodow from p_day) > 5 then return; end if;
  for d in select c.org_id, c.employee_id, c.name, max(c.expires_on) as until, (array_agg(c.expires_on - c.issued_on order by c.expires_on desc))[1] as days
             from hr_certificates c join hr_employees e on e.id = c.employee_id
            where e.exit_completed_at is null and (e.end_date is null or e.end_date >= p_day)
            group by c.org_id, c.employee_id, c.name having bool_and(c.expires_on is not null) and max(c.expires_on) <= p_day + 30 loop
    continue when demo_feed.pct(d.employee_id::text || d.name || p_day) >= case when d.until < p_day then 9 else 5 end;
    perform demo_feed.ins(p_day, null, 'hr_certificates', jsonb_build_object('org_id', d.org_id, 'employee_id', d.employee_id, 'name', d.name, 'issued_on', p_day, 'expires_on', p_day + coalesce(d.days, 365)));
  end loop;
  for d in select e.org_id, e.id, e.start_date from hr_employees e where e.start_date <= p_day and e.exit_completed_at is null and (e.end_date is null or e.end_date >= p_day)
              and not exists (select 1 from hr_certificates c where c.employee_id = e.id) loop
    perform demo_feed.ins(p_day, null, 'hr_certificates', jsonb_build_object('org_id', d.org_id, 'employee_id', d.id, 'name', 'İSG temel eğitimi', 'issued_on', d.start_date, 'expires_on', d.start_date + 365));
  end loop;
end $function$
;

-- ───────────── Document control: reviews and letters ─────────────
-- A person of the demo company: what somebody else has started is never touched.
CREATE OR REPLACE FUNCTION demo_feed.ours(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select exists (select 1 from hr_employees where user_id = p_user and position_code is not null) $function$
;

-- A revision goes to review: one of our engineers first, then the consultant, who does not use the system.
CREATE OR REPLACE FUNCTION demo_feed.review_start(p_day date, p_rev uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d record; s record; v_id uuid; v_step uuid; v_home uuid; v_at timestamptz := p_day + time '06:00';
begin
  select x.id, x.project_id, x.number, x.title, x.org_id, v.rev,
         (select o.id from dc_project_orgs k join dc_orgs o on o.id = k.org_id where k.project_id = x.project_id and k.role = 'consultant' limit 1) as firm
    into d from dc_revisions v join dc_documents x on x.id = v.document_id where v.id = p_rev;
  select id into v_home from dc_orgs where is_home limit 1;
  v_id := demo_feed.ins(p_day, d.project_id, 'dc_reviews', jsonb_build_object('project_id', d.project_id, 'org_id', d.org_id, 'number', 'RVW-' || d.number || '-' || d.rev, 'title', d.title || ' incelemesi',
    'initiator', demo_feed.who('MT-02'), 'initiator_org', v_home, 'status', 'active', 'started_at', v_at, 'due_date', p_day + 14, 'original_due', p_day + 14, 'outcome_rule', 'lowest', 'parallel_rule', 'all',
    'on_reject', 'continue', 'reason_for_issue', 'IFA', 'final_cc', '[]'::jsonb));
  insert into dc_review_docs (review_id, revision_id, org_id) values (v_id, p_rev, d.org_id);
  for s in select t.n, t.name, t.who, t.kind from (values (1, 'Disiplin incelemesi', demo_feed.who(case when demo_feed.pct(p_rev::text) < 60 then 'MT-01' else 'MT-MD' end), 'u:'), (2, 'Müşavir onayı', d.firm, 'o:')) t(n, name, who, kind) where t.who is not null order by t.n loop
    insert into dc_review_steps (review_id, seq, stage, name, mode, days, reviewers, cc, status, started_at, due_date, org_id)
      values (v_id, s.n, s.n, s.name, 'all', 7, jsonb_build_array(s.kind || s.who), '[]', case s.n when 1 then 'active' else 'pending' end, case s.n when 1 then v_at end, p_day + 7 * s.n, d.org_id) returning id into v_step;
    insert into dc_wf_doc_steps (review_id, step_id, revision_id, status, assignees, date_in, date_due, original_due, org_id)
      values (v_id, v_step, p_rev, case s.n when 1 then 'in_progress' else 'not_started' end, case s.kind when 'u:' then array[s.who] else '{}' end, case s.n when 1 then v_at end, case s.n when 1 then p_day + 7 end, case s.n when 1 then p_day + 7 end, d.org_id);
    if s.kind = 'u:' then insert into dc_review_tasks (review_id, step_id, user_id, org_id) values (v_id, v_step, s.who, d.org_id); end if;
  end loop;
  update dc_revisions set review_status = 'in_review', review_code = null, doc_status = 'FR' where id = p_rev;
  insert into dc_doc_events (document_id, revision_id, event, detail, actor, org_id, at, tenant_id) values (d.id, p_rev, 'workflow', 'RVW-' || d.number || '-' || d.rev, demo_feed.who('MT-02'), v_home, v_at, d.org_id);
  return v_id;
end $function$
;

-- One answer: the next step opens, or the document gets its outcome (the lowest one counts, "revise" ends the review at once), as src/lib/dcc-wf.ts does it.
CREATE OR REPLACE FUNCTION demo_feed.review_answer(p_day date, p_id uuid, p_by uuid, p_code text, p_text text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d dc_wf_doc_steps%rowtype; r dc_reviews%rowtype; s dc_review_steps%rowtype; v_code text; v_set jsonb; v_label jsonb; v_at timestamptz := p_day + time '05:30' + make_interval(mins => demo_feed.pct(p_id::text) * 4);
begin
  select * into d from dc_wf_doc_steps where id = p_id and status = 'in_progress';
  select * into r from dc_reviews where id = d.review_id and status = 'active';
  if r.id is null then return; end if;
  select x.labels into v_set from dc_review_sets x where x.id = r.review_set_id or r.review_set_id is null and x.is_default and x.project_id is null order by (x.id = r.review_set_id) desc nulls last limit 1;
  update dc_wf_doc_steps set status = 'completed', outcome = p_code, comment = p_text, completed_at = v_at, completed_by = p_by where id = d.id;
  if p_code = v_set -> -1 ->> 'code' then update dc_wf_doc_steps set status = 'terminated' where review_id = r.id and revision_id = d.revision_id and status = 'not_started'; end if;
  select st.* into s from dc_wf_doc_steps x join dc_review_steps st on st.id = x.step_id where x.review_id = r.id and x.revision_id = d.revision_id and x.status = 'not_started' order by st.stage, st.seq limit 1;
  if s.id is not null then
    update dc_wf_doc_steps set status = 'in_progress', date_in = v_at, date_due = p_day + greatest(s.days, 1), original_due = p_day + greatest(s.days, 1) where step_id = s.id and revision_id = d.revision_id;
    update dc_review_steps set status = 'active', started_at = v_at, due_date = p_day + greatest(s.days, 1) where id = s.id and status = 'pending';
    insert into dc_review_tasks (review_id, step_id, user_id, org_id)
      select r.id, s.id, u, r.org_id from dc_wf_doc_steps x cross join unnest(x.assignees) u where x.step_id = s.id and x.revision_id = d.revision_id and not exists (select 1 from dc_review_tasks t where t.step_id = s.id and t.user_id = u and t.status = 'pending');
  end if;
  update dc_review_steps st set status = case when exists (select 1 from dc_wf_doc_steps x where x.step_id = st.id and x.status = 'completed') then 'done' else 'skipped' end, completed_at = v_at
   where st.review_id = r.id and st.status in ('active', 'pending') and not exists (select 1 from dc_wf_doc_steps x where x.step_id = st.id and x.status in ('in_progress', 'not_started'));
  update dc_review_tasks t set status = 'done', decided_at = v_at, decision = p_code
   where t.review_id = r.id and t.status = 'pending' and not exists (select 1 from dc_wf_doc_steps x where x.step_id = t.step_id and x.status = 'in_progress' and t.user_id = any (x.assignees));
  if s.id is not null then return; end if;
  select x.outcome into v_code from dc_wf_doc_steps x where x.review_id = r.id and x.revision_id = d.revision_id and x.status = 'completed'
   order by (select n from jsonb_array_elements(v_set) with ordinality l(v, n) where l.v ->> 'code' = x.outcome) desc nulls last limit 1;
  select v into v_label from jsonb_array_elements(v_set) v where v ->> 'code' = v_code;
  update dc_review_docs set outcome = v_code where review_id = r.id and revision_id = d.revision_id;
  update dc_revisions set review_status = 'reviewed', review_code = v_code, doc_status = coalesce(v_label ->> 'doc_status', doc_status) where id = d.revision_id;
  insert into dc_doc_events (document_id, revision_id, event, detail, actor, org_id, at, tenant_id)
    select v.document_id, v.id, 'reviewed', r.number || ' · ' || v_code || ' · ' || (v_label ->> 'label'), p_by, r.initiator_org, v_at, r.org_id from dc_revisions v where v.id = d.revision_id;
  if not exists (select 1 from dc_wf_doc_steps where review_id = r.id and status in ('in_progress', 'not_started')) then
    update dc_reviews set status = 'completed', completed_at = v_at, outcome = (select k.outcome from dc_review_docs k where k.review_id = r.id
      order by (select n from jsonb_array_elements(v_set) with ordinality l(v, n) where l.v ->> 'code' = k.outcome) desc nulls last limit 1) where id = r.id;
  end if;
end $function$
;

-- The drawings of a day: our engineers take their oldest reviews first, the consultant answers after some days and document control enters it,
-- what came back with "revise" is drawn again within a week or two, planned drawings are issued around their day and go to their first review.
CREATE OR REPLACE FUNCTION demo_feed.drawings(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v_id uuid; v_code text; v int; v_next text;
        v_notes text[] := array['Ölçüler şantiyede kontrol edilip paftaya işlenecek.', 'Malzeme listesine sınıf ve adet eklenecek.', 'Kesit ölçeği düzeltilecek, imalat başlayabilir.', 'Referans standardın son baskısı yazılacak.'];
        v_back text[] := array['Diğer disiplinlerle çakışma var, güzergâh yeniden çizilecek.', 'Birleşim yeri büyütülmüş kesitle gösterilecek.', 'Hesap özeti eklenmemiş, ekleyip yeniden sunun.', 'Onaylı malzeme listesiyle uyuşmuyor.'];
begin
  if extract(isodow from p_day) > 5 then return; end if;
  for x in select * from (
      select s.id, s.assignees, row_number() over (partition by s.assignees order by s.date_due, s.id) as n
        from dc_wf_doc_steps s join dc_reviews r on r.id = s.review_id and r.status = 'active' and r.sd_item_id is null and demo_feed.ours(r.initiator)
       where s.status = 'in_progress' and s.date_in::date < p_day - case when s.assignees = '{}' then 2 + demo_feed.pct(s.id::text) % 6 else 0 end) q
      where q.n <= case when q.assignees = '{}' then 14 else 6 + demo_feed.pct(q.assignees::text || p_day) % 5 end loop
    v := demo_feed.pct(x.id::text || 'answer');
    v_code := case when v < case when x.assignees = '{}' then 45 else 60 end then 'A' when v < 82 then 'B' else 'C' end;
    perform demo_feed.review_answer(p_day, x.id, coalesce(x.assignees[1], demo_feed.who('MT-03')), v_code, case v_code when 'B' then v_notes[1 + v % 4] when 'C' then v_back[1 + v % 4] end);
  end loop;
  for x in select v.*, d.project_id as job from dc_documents d join dc_revisions v on v.id = d.current_rev_id and v.review_code = 'C' and v.review_status = 'reviewed' and (v.rev ~ '^\d+$' or v.rev ~ '^[A-Y]$')
             join projects p on p.id = d.project_id and p.is_active
             join lateral (select max(r.completed_at)::date as done from dc_review_docs k join dc_reviews r on r.id = k.review_id where k.revision_id = v.id and demo_feed.ours(r.initiator)) l on l.done between p_day - 45 and p_day - 5 - demo_feed.pct(v.id::text) % 8
            where d.status = 'active' and not d.locked and d.po_id is null order by l.done, v.id limit 1 + demo_feed.pct(p_day || 'rev') % 4 loop
    v_next := case when x.rev ~ '^\d+$' then lpad((x.rev::int + 1)::text, length(x.rev), '0') else chr(ascii(x.rev) + 1) end;
    v_id := demo_feed.ins(p_day, x.job, 'dc_revisions', to_jsonb(x) - 'job' - 'id' - 'created_at' || jsonb_build_object('rev', v_next, 'version', 1, 'state', 'current', 'review_code', null, 'review_status', 'none',
      'revision_date', p_day, 'file_name', replace(x.file_name, '_' || x.rev || '.', '_' || v_next || '.'), 'created_by', demo_feed.who('MT-02')));
    insert into dc_doc_events (document_id, revision_id, event, detail, actor, org_id, at, tenant_id) values (x.document_id, v_id, 'superseded', 'rev ' || v_next, demo_feed.who('MT-02'), (select id from dc_orgs where is_home limit 1), p_day + time '05:50', x.org_id);
    perform demo_feed.review_start(p_day, v_id);
  end loop;
  for x in select v.id, v.placeholder, d.id as doc, d.number, v.rev, d.org_id from dc_documents d join dc_revisions v on v.id = d.current_rev_id and v.review_status = 'none' and demo_feed.ours(v.created_by) join projects p on p.id = d.project_id and p.is_active
            where d.status = 'active' and not d.locked and d.po_id is null and not exists (select 1 from dc_review_docs k where k.revision_id = v.id) and (not v.placeholder or v.planned_submission <= p_day and demo_feed.pct(v.id::text || p_day) < 25)
            order by v.placeholder, v.planned_submission, v.id limit 3 loop
    if x.placeholder then
      update dc_revisions set placeholder = false, file_name = x.number || '_' || x.rev || '.pdf', size_bytes = 400000 + demo_feed.pct(x.id::text) * 9000, revision_date = p_day, purpose = 'IFA', doc_status = 'FA' where id = x.id;
      insert into dc_doc_events (document_id, revision_id, event, detail, actor, org_id, at, tenant_id) values (x.doc, x.id, 'registered', 'rev ' || x.rev, demo_feed.who('MT-02'), (select id from dc_orgs where is_home limit 1), p_day + time '05:40', x.org_id);
    end if;
    perform demo_feed.review_start(p_day, x.id);
  end loop;
end $function$
;

-- What the letters are about. own: from us to the consultant (C), the design office (D) or the client (E); otherwise the client writes to us.
CREATE OR REPLACE FUNCTION demo_feed.letter_topics()
 RETURNS TABLE(kind text, own text, subject text, body text)
 LANGUAGE sql
 IMMUTABLE
AS $function$ values
  ('RFI', 'D', 'Asma tavan kotu ile kanal geçişi', 'Koridorda kanal, asma tavan kotunun altına iniyor. Hangi kot esas alınacak?'),
  ('RFI', 'D', 'Dilatasyon derzinde yalıtım detayı', 'Paftada derz yalıtımının bitiş detayı yok. Uygulanacak detayı bildirmenizi rica ederiz.'),
  ('RFI', 'D', 'Kablo tavası güzergâhı', 'Kablo tavası kirişle çakışıyor. Güzergâhı aks dışına almamız uygun mudur?'),
  ('RFI', 'C', 'Perde boşluğunda donatı düzeni', 'Sonradan eklenen boşluğun çevresindeki ilave donatı paftada gösterilmemiş. Detayı bildirmenizi rica ederiz.'),
  ('RFI', 'C', 'Drenaj hattı bağlantı kotu', 'Drenaj hattının bağlantı kotu iki paftada farklı. Geçerli kotu bildirmenizi rica ederiz.'),
  ('TQ', 'C', 'Kaynak ön ısıtma sıcaklığı', 'Kalın saclarda ön ısıtma sıcaklığı şartnamede iki farklı değerle geçiyor. Geçerli değeri bildirmenizi rica ederiz.'),
  ('TQ', 'C', 'Beton priz geciktirici kullanımı', 'Uzun taşıma mesafesi nedeniyle priz geciktirici kullanmak istiyoruz. Onayınızı rica ederiz.'),
  ('TQ', 'D', 'Eşdeğer boru malzemesi', 'Belirtilen boru sınıfının teslim süresi uzun. Eşdeğer malzeme önerimiz ekte sunulmuştur.'),
  ('SUB', 'C', 'Cephe kaplama numunesi', 'Cephe kaplama numunesi ve deney raporları onayınıza sunulmuştur.'),
  ('SUB', 'C', 'Yangın kapısı teknik dosyası', 'Yangın kapılarının teknik dosyası ve sertifikaları onayınıza sunulmuştur.'),
  ('SUB', 'C', 'Epoksi zemin kaplama ürün onayı', 'Epoksi zemin kaplama ürününün teknik föyü ve referans listesi onayınıza sunulmuştur.'),
  ('VOR', 'E', 'Otoparka ilave aydınlatma direkleri', 'İsteğinizle eklenen aydınlatma direklerinin bedeli ve süreye etkisi ekte sunulmuştur.'),
  ('VOR', 'E', 'Zemin iyileştirme miktar artışı', 'Ek zemin etüdünden sonra iyileştirme miktarı arttı. Değişiklik talebimiz ekte sunulmuştur.'),
  ('SI', '', 'Çalışma alanının teslimi', 'Kuzey bölümündeki çalışma alanı teslime hazırdır. Girişten önce birlikte tespit yapılacaktır.'),
  ('SI', '', 'Gece çalışması kısıtı', 'Konutların bulunduğu tarafta saat 22.00 sonrasında gürültülü iş yapılmayacaktır. Programınızı buna göre düzenleyin.'),
  ('SI', '', 'Ziyaret günü saha düzeni', 'Gelecek hafta sahaya resmi ziyaret yapılacaktır. Ana yol ve giriş çevresinin düzenlenmesini rica ederiz.') $function$
;

-- About three letters a week, each answered after some days; the oldest unanswered ones first.
CREATE OR REPLACE FUNCTION demo_feed.letters(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare m record; t record; p record; v_id uuid; v_home uuid; v_firm uuid; v_no text; v_ask uuid := demo_feed.who('MT-01'); v_at timestamptz;
begin
  if extract(isodow from p_day) > 5 then return; end if;
  select id into v_home from dc_orgs where is_home limit 1;
  for m in select l.id, l.project_id, l.org_id, l.subject, l.from_org, l.from_user, c.org_id as firm, c.user_id as reader, j.job_no
             from dc_mail l join projects j on j.id = l.project_id and coalesce(j.job_no, '') not in ('10001', '10002')
             join lateral (select * from dc_mail_recipients r where r.mail_id = l.id and r.kind = 'to' order by r.id limit 1) c on c.responded_at is null
            where l.status = 'sent' and l.closed_at is null and l.response_type in ('reply', 'action', 'approval') and (l.from_user is null or demo_feed.ours(l.from_user)) and (c.user_id is null or demo_feed.ours(c.user_id))
              and l.sent_at::date <= p_day - 3 - demo_feed.pct(l.id::text) % 8 order by l.sent_at, l.id limit 3 loop
    v_at := p_day + time '07:00' + make_interval(mins => demo_feed.pct(m.id::text) * 3);
    v_no := m.job_no || '-RES-' || lpad((select coalesce(max(substring(number from '-(\d{6})$')::int), 0) + 1 from dc_mail where project_id = m.project_id and number ~ '-\d{6}$')::text, 6, '0');
    v_id := demo_feed.ins(p_day, m.project_id, 'dc_mail', jsonb_build_object('project_id', m.project_id, 'org_id', m.org_id, 'number', v_no, 'mail_type', 'RES', 'subject', 'Cevap: ' || m.subject,
      'body', 'İlgili yazınız incelenmiştir; görüş ve onayımız ekte sunulur.', 'from_org', m.firm, 'from_user', case when m.firm = v_home then coalesce(m.reader, v_ask) end, 'parent_id', m.id, 'status', 'sent',
      'is_response', true, 'reply_type', 'reply', 'sent_at', v_at, 'attributes', '{}'::jsonb, 'details', '{}'::jsonb, 'confidential', false, 'broadcast', false, 'registered', false));
    insert into dc_mail_recipients (mail_id, kind, user_id, org_id, tenant_id) values (v_id, 'to', case when m.from_org = v_home then m.from_user end, m.from_org, m.org_id);
    update dc_mail_recipients set read_at = coalesce(read_at, v_at - interval '2 hours'), responded_at = v_at, response_mail_id = v_id where mail_id = m.id and kind = 'to';
  end loop;
  if demo_feed.pct(p_day || 'letter') >= 60 then return; end if;
  select j.id, j.job_no, j.org_id into p from projects j where j.is_active and exists (select 1 from dc_project_orgs k where k.project_id = j.id) order by demo_feed.pct(j.id::text || p_day), j.id limit 1;
  select x.* into t from demo_feed.letter_topics() x where not exists (select 1 from dc_mail l where l.project_id = p.id and l.subject = x.subject) order by demo_feed.pct(x.subject || p_day), x.subject limit 1;
  if p.id is null or t.kind is null then return; end if;
  select k.org_id into v_firm from dc_project_orgs k where k.project_id = p.id and k.role = case t.own when 'C' then 'consultant' when 'D' then 'contractor' else 'client' end limit 1;
  if v_firm is null then return; end if;
  v_at := p_day + time '08:00' + make_interval(mins => demo_feed.pct(t.subject));
  v_no := p.job_no || case t.own when '' then '-EXT-' else '-ANA-' end || t.kind || '-' || lpad((select coalesce(max(substring(number from '-(\d{6})$')::int), 0) + 1 from dc_mail where project_id = p.id and number ~ '-\d{6}$')::text, 6, '0');
  v_id := demo_feed.ins(p_day, p.id, 'dc_mail', jsonb_build_object('project_id', p.id, 'org_id', p.org_id, 'number', v_no, 'mail_type', t.kind, 'subject', t.subject, 'body', t.body,
    'from_org', case t.own when '' then v_firm else v_home end, 'from_user', case when t.own <> '' then v_ask end, 'status', 'sent', 'response_type', case t.kind when 'SI' then 'action' when 'SUB' then 'approval' when 'VOR' then 'approval' else 'reply' end,
    'due_date', p_day + case t.kind when 'TQ' then 5 when 'SUB' then 10 when 'VOR' then 14 else 7 end, 'is_response', false, 'reply_type', 'original', 'sent_at', v_at, 'attributes', '{}'::jsonb, 'details', '{}'::jsonb,
    'confidential', false, 'broadcast', false, 'registered', t.own = '', 'registered_by', case t.own when '' then demo_feed.who('MT-03') end));
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id, tenant_id) values (v_id, 'to', case t.own when '' then v_ask end, case t.own when '' then v_home else v_firm end, p.org_id);
end $function$
;

-- ───────────── Suppliers' documents and papers, agreements, tanks, fixed assets (0159) ─────────────
-- Documents asked from the suppliers of larger equipment: a package per order, each document asked for four weeks before its day. It comes in around that day, is reviewed like our own drawings, and what was sent back comes again.
CREATE OR REPLACE FUNCTION demo_feed.supplier_docs(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v_home uuid := (select id from dc_orgs where is_home limit 1); v_firm uuid; v_id uuid; v_doc uuid; v_review uuid; v_rev text; v_no text; v_code text; dc uuid := demo_feed.who('MT-03'); v_at timestamptz := p_day + time '07:10';
        v_notes text[] := array['Kaide ölçüleri bizim çizimle karşılaştırılıp yazılacak.', 'Kablo girişi alttan gösterilecek.', 'Deney raporunun tarihi eklenecek.'];
        v_wrong text[] := array['Değerler şartnameyle uyuşmuyor, düzeltip yeniden gönderin.', 'Standart ve sınıf bilgisi eksik.', 'Çizim okunmuyor, ölçekli hâlini gönderin.'];
begin
  if extract(isodow from p_day) > 5 or v_home is null then return; end if;
  -- our engineer answers first, then the consultant; document control enters the consultant's answer
  for x in select s.id, s.assignees, demo_feed.pct(i.id::text || i.submissions || t.seq) as h, i.submissions as n from dc_wf_doc_steps s join dc_review_steps t on t.id = s.step_id join dc_reviews r on r.id = s.review_id and r.status = 'active' join vdr_items i on i.id = r.sd_item_id
            where s.status = 'in_progress' and s.date_in::date <= p_day - 2 - demo_feed.pct(i.id::text || t.seq) % 6 loop
    v_code := case when x.h < case when x.n > 1 then 70 else 55 end then 'A' when x.h < case when x.n > 1 then 96 else 83 end then 'B' else 'C' end;
    perform demo_feed.review_answer(p_day, x.id, coalesce(x.assignees[1], dc), v_code, case v_code when 'B' then v_notes[1 + x.h % 3] when 'C' then v_wrong[1 + x.h % 3] end);
  end loop;
  for x in select i.id, i.org_id, i.submissions, r.id as review, r.completed_at, k.outcome, s.supplier_days from vdr_items i join dc_sd_packages s on s.id = i.package_id join dc_reviews r on r.id = i.review_id and r.status = 'completed' join dc_review_docs k on k.review_id = r.id where i.submission_status = 'submitted' loop
    update vdr_items set submission_status = case x.outcome when 'C' then 'submission_required' else 'completed' end, status = case x.outcome when 'C' then 'returned' else 'accepted' end, last_outcome = x.outcome, review_code = x.outcome, returned_date = p_day,
      required_date = case x.outcome when 'C' then p_day + x.supplier_days else required_date end where id = x.id;
    insert into dc_sd_history(org_id, item_id, cycle, event, review_id, outcome, by_user, by_org, at) values (x.org_id, x.id, x.submissions, 'reviewed', x.review, x.outcome, dc, v_home, x.completed_at);
  end loop;
  for x in update vdr_items i set submission_status = 'submission_required', requested_at = v_at from dc_sd_packages s where s.id = i.package_id and s.status = 'active' and i.submission_status = 'not_started' and i.required_date <= p_day + 28 returning i.id, i.org_id, i.required_date loop
    insert into dc_sd_history(org_id, item_id, cycle, event, note, by_user, by_org, at) values (x.org_id, x.id, 1, 'requested', x.required_date::text, dc, v_home, v_at);
  end loop;
  for x in select i.*, j.job_no, s.number as pack, s.description as what, demo_feed.pct(i.id::text || i.submissions || 'geldi') as h from vdr_items i join dc_sd_packages s on s.id = i.package_id and s.status = 'active' join projects j on j.id = i.project_id
            where i.submission_status = 'submission_required' and i.requested_at::date < p_day loop
    continue when p_day < x.required_date + case when x.h < 60 then -(x.h % 5) when x.h < 88 then x.h % 7 else 8 + x.h % 15 end;
    v_no := x.job_no || '-' || x.pack || '-' || x.code; v_doc := x.document_id; v_rev := case when v_doc is null then 'A' else chr(ascii(x.rev) + 1) end;
    if v_doc is null then
      v_doc := demo_feed.ins(p_day, x.project_id, 'dc_documents', jsonb_build_object('project_id', x.project_id, 'org_id', x.org_id, 'owner_org_id', v_home, 'number', v_no, 'title', x.title || ' · ' || x.what, 'discipline', x.discipline, 'doc_type', x.doc_type, 'po_id', x.po_id, 'confidential', false, 'locked', false, 'status', 'active', 'updated_at', v_at, 'created_by', dc));
    end if;
    v_id := demo_feed.ins(p_day, x.project_id, 'dc_revisions', jsonb_build_object('document_id', v_doc, 'org_id', x.org_id, 'rev', v_rev, 'version', 1, 'state', 'current', 'review_status', 'none', 'revision_date', p_day, 'purpose', x.required_for, 'doc_status', case x.required_for when 'IFI' then 'FI' else 'FA' end,
      'file_name', v_no || '_' || v_rev || '.pdf', 'mime', 'application/pdf', 'size_bytes', 300000 + x.h * 7100, 'title', x.title || ' · ' || x.what, 'placeholder', false, 'created_by', dc));
    insert into dc_doc_events(document_id, revision_id, event, detail, actor, org_id, at, tenant_id) values (v_doc, v_id, case v_rev when 'A' then 'registered' else 'superseded' end, 'rev ' || v_rev, dc, v_home, v_at, x.org_id);
    v_review := case when x.required_for <> 'IFI' then demo_feed.review_start(p_day, v_id) end;   -- papers for information are not reviewed
    update dc_reviews set sd_item_id = x.id where id = v_review;
    update vdr_items set document_id = v_doc, last_revision_id = v_id, rev = v_rev, submissions = x.submissions + 1, submitted_date = p_day, last_submitted_at = v_at, review_id = v_review, submission_status = case when v_review is null then 'completed' else 'submitted' end, status = case when v_review is null then 'accepted' else 'in_review' end where id = x.id;
    insert into dc_sd_history(org_id, item_id, cycle, event, revision_id, by_user, by_org, at) values (x.org_id, x.id, x.submissions + 1, 'marked_submitted', v_id, dc, v_home, v_at);
    if v_review is null then insert into dc_sd_history(org_id, item_id, cycle, event, revision_id, by_user, by_org, at) values (x.org_id, x.id, x.submissions + 1, 'completed', v_id, dc, v_home, v_at + interval '2 hours'); end if;
  end loop;
  update dc_sd_packages s set status = 'closed' where s.status = 'active' and exists (select 1 from vdr_items i where i.package_id = s.id) and not exists (select 1 from vdr_items i where i.package_id = s.id and i.submission_status not in ('completed', 'canceled'));
  -- a new order for equipment gets its package in the second week; one open package per site and kind
  select o.id, o.org_id, o.project_id, o.vendor_id, v.name, g.grp, g.disc into x from po o join projects j on j.id = o.project_id and j.is_active join vendors v on v.id = o.vendor_id
      join (values ('Trafo ve Jeneratör', 'ELE'), ('Asansör ve Yürüyen Merdiven', 'MEC'), ('HVAC ve Mekanik Ekipman', 'HVAC')) g(grp, disc) on o.title like g.grp || ' siparişi%'
   where o.status = 'approved' and o.po_type = 'PO' and o.created_at::date between p_day - 26 and p_day - 7 and exists (select 1 from dc_project_orgs k where k.project_id = o.project_id)
     and not exists (select 1 from dc_sd_packages s where s.po_id = o.id or s.project_id = o.project_id and s.description = g.grp and s.status <> 'closed') order by o.created_at, o.id limit 1;
  if x.id is null then return; end if;
  select id into v_firm from dc_orgs where vendor_id = x.vendor_id limit 1;
  if v_firm is null then
    v_code := (select string_agg(left(w, 1), '' order by n) from unnest(string_to_array(translate(x.name, 'ÇĞİÖŞÜçğıöşü', 'CGIOSUcgiosu'), ' ')) with ordinality t(w, n) where w <> 've' and n < 5);
    insert into dc_orgs(org_id, code, name, kind, vendor_id, created_at) values (x.org_id, upper(v_code), x.name, 'vendor', x.vendor_id, v_at) returning id into v_firm;
  end if;
  insert into dc_project_orgs(project_id, org_id, role, tenant_id) values (x.project_id, v_firm, 'vendor', x.org_id) on conflict do nothing;
  insert into dc_sd_packages(id, org_id, project_id, number, description, owner_org, supplied_by, po_id, status, created_by, created_at, activated_at)
    values (md5('sdp' || x.id)::uuid, x.org_id, x.project_id, 'SD-' || lpad((select count(*) + 1 from dc_sd_packages where project_id = x.project_id)::text, 3, '0'), x.grp, v_home, v_firm, x.id, 'active', dc, v_at, v_at) returning id into v_id;
  insert into vdr_items(id, org_id, package_id, po_id, project_id, vendor_org_id, code, title, discipline, doc_type, required_for, required_date, due_date, created_at)
    select md5(v_id::text || t.code)::uuid, x.org_id, v_id, x.id, x.project_id, v_firm, t.code, t.title, x.disc, t.kind, t.purpose, p_day + 7 * t.weeks, p_day + 7 * t.weeks, v_at
      from (values ('V01', 'Genel yerleşim çizimi (GA)', 'DWG', 'IFA', 2), ('V02', 'Teknik bilgi föyü', 'DS', 'IFA', 2), ('V03', 'Kontrol ve deney planı (ITP)', 'ITP', 'IFA', 3), ('V04', 'İmalat programı', 'SCH', 'IFI', 2), ('V05', 'Malzeme sertifikaları (EN 10204 3.1)', 'CRT', 'IFA', 8),
                   ('V06', 'İşletme ve bakım kılavuzu', 'MAN', 'IFA', 12), ('V07', 'İmalat dosyası (MDR)', 'RPT', 'IFA', 14)) t(code, title, kind, purpose, weeks);
end $function$
;

-- What the suppliers have on file: every paper is renewed around its end, new ones are checked within days, qualifications are renewed before they run out.
CREATE OR REPLACE FUNCTION demo_feed.papers(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; sa uuid := demo_feed.who('SA-03'); v_mark text := to_char(p_day, 'YYYY');
begin
  if extract(isodow from p_day) > 5 then return; end if;
  for x in select q.*, demo_feed.pct(q.id::text) as h from (select distinct on (d.vendor_id, d.kind) d.* from vendor_documents d where d.scope = 'company' and demo_feed.ours(d.created_by) order by d.vendor_id, d.kind, d.signed_on desc, d.id) q join vendors v on v.id = q.vendor_id and v.status in ('active', 'approved') where q.valid_until <= p_day + 7 loop
    continue when p_day < x.valid_until - case when x.h < 72 then 1 + x.h % 6 when x.h < 93 then -(x.h % 5) else -(8 + x.h % 20) end;
    insert into vendor_documents(org_id, vendor_id, kind, number, issuer, signed_on, valid_until, created_by, created_at)
      values (x.org_id, x.vendor_id, x.kind, regexp_replace(case when x.kind in ('sgk_clearance', 'tax_clearance') then to_char(p_day, 'YYYY/MM') || substring(x.number from '-.*$') else replace(x.number, to_char(x.signed_on, 'YYYY'), v_mark) end, '\d{2}$', lpad(demo_feed.pct(x.id::text || p_day)::text, 2, '0')),
              x.issuer, p_day - 1, p_day - 1 + (x.valid_until - x.signed_on), sa, p_day + time '07:20');
  end loop;
  perform demo_feed.act_as(sa);
  update vendor_documents d set verified_at = now() where d.verified_at is null and demo_feed.ours(d.created_by) and d.created_at::date < p_day - demo_feed.pct(d.id::text || 'bak') % 6;
  insert into vendor_prequal(org_id, vendor_id, started_on, result, notes, created_by) select v.org_id, v.id, p_day, 'pending', 'Onay süresi dolmadan yenileniyor.', sa from vendors v
    where v.status in ('active', 'approved') and v.approved_until <= p_day + 40 and exists (select 1 from vendor_prequal q where q.vendor_id = v.id and demo_feed.ours(q.created_by)) and not exists (select 1 from vendor_prequal q where q.vendor_id = v.id and q.result = 'pending') order by v.approved_until, v.id limit 1;
  -- one check of each open file a day, the decision when all of them are in
  insert into vendor_prequal_checks(prequal_id, check_code, org_id, result, checked_by, checked_on)
    select distinct on (q.id) q.id, c.code, q.org_id, case when demo_feed.pct(q.id::text || c.code) < 4 then 'nok' else 'ok' end, sa, p_day from vendor_prequal q join prequal_policy y on y.org_id = q.org_id cross join lateral unnest(y.check_codes) with ordinality c(code, n)
     where q.result = 'pending' and demo_feed.ours(q.created_by) and demo_feed.pct(q.id::text || p_day) < 45 and not exists (select 1 from vendor_prequal_checks k where k.prequal_id = q.id and k.check_code = c.code) order by q.id, c.n;
  perform demo_feed.act_as(demo_feed.who('SA-MD'));
  update vendor_prequal q set result = case when exists (select 1 from vendor_prequal_checks k where k.prequal_id = q.id and k.result = 'nok') then 'conditional' else 'approved' end
   where q.result = 'pending' and demo_feed.ours(q.created_by) and not exists (select 1 from prequal_policy y cross join unnest(y.check_codes) c(code) where y.org_id = q.org_id and not exists (select 1 from vendor_prequal_checks k where k.prequal_id = q.id and k.check_code = c.code and k.checked_on < p_day));
  perform demo_feed.act_as(null);
end $function$
;

-- Blanket agreements, deviations from the purchasing rules, material that came before its order, agreed exchange rates: each waits a few days for its answer, and now and then a new one comes.
CREATE OR REPLACE FUNCTION demo_feed.deals(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; boss uuid := demo_feed.who('SA-MD');
begin
  if extract(isodow from p_day) > 5 then return; end if;
  update ba set status = 'closed' where status = 'approved' and end_date < p_day and demo_feed.ours(created_by);
  perform demo_feed.act_as(boss);
  update ba set status = 'approved' where status = 'waiting' and demo_feed.ours(created_by) and status_changed_at::date < p_day - 2;
  for x in select r.*, demo_feed.pct(r.id::text) as h from ba_requests r where r.status = 'waiting' and demo_feed.ours(r.applicant_user) and r.created_at::date < p_day - 1 loop
    update ba_requests set status = case when x.h < 88 then 'approved' else 'declined' end, reason = case when x.h < 88 then x.reason else 'Bu şantiyenin miktarı ayrı bir teklif alacak kadar büyük.' end where id = x.id;
  end loop;
  for x in select d.id, demo_feed.pct(d.id::text) as h from proc_deviations d where d.status = 'pending' and demo_feed.ours(d.requested_by) and d.created_at::date < p_day - 1 loop
    update proc_deviations set status = case when x.h < 85 then 'approved' else 'rejected' end, decision_note = case when x.h < 85 then null else 'Önce üçüncü teklif alınsın.' end where id = x.id;
  end loop;
  perform demo_feed.act_as(null);
  update po_reserves r set po_id = (select o.id from po o where o.vendor_id = r.vendor_id and o.project_id = r.project_id and o.status = 'approved' order by o.created_at desc, o.id limit 1) where r.po_id is null and demo_feed.ours(r.buyer) and r.created_at::date < p_day - 28 - demo_feed.pct(r.id::text) % 15;
  if demo_feed.pct(p_day || 'katılım') < 9 then
    select b.id, b.org_id, p.id as project into x from ba b cross join projects p where b.status = 'approved' and b.end_date > p_day + 30 and demo_feed.ours(b.created_by) and p.is_active and p.id <> b.project_id and exists (select 1 from po o where o.project_id = p.id and o.currency = b.currency and o.created_at > p_day - 60)
       and not exists (select 1 from ba_requests r where r.ba_id = b.id and r.project_id = p.id) order by demo_feed.pct(b.id::text || p.id || p_day), b.id, p.id limit 1;
    if x.id is not null then perform demo_feed.ins(p_day, x.project, 'ba_requests', jsonb_build_object('org_id', x.org_id, 'ba_id', x.id, 'project_id', x.project, 'applicant_user', demo_feed.holder('project_manager', x.project, x.id::text), 'status', 'waiting')); end if;
  end if;
  -- a larger order with fewer than three offers needs a reason
  select o.id, o.org_id, o.project_id, o.rfq_id, o.created_by into x from po o join projects p on p.id = o.project_id cross join lateral (select sum(l.qty * l.unit_price) * acc_fx_rate(o.org_id, o.currency, p_day) as worth from po_lines l where l.po_id = o.id and not l.deleted) w
   where o.po_type = 'PO' and o.status in ('draft', 'waiting') and demo_feed.ours(o.created_by) and o.created_at::date between p_day - 6 and p_day and w.worth >= 2500000 and (select count(distinct q.vendor_id) from rfq_quotes q where q.rfq_id = o.rfq_id) < 3
     and not exists (select 1 from proc_deviations d where d.po_id = o.id) order by demo_feed.pct(o.id::text), o.id limit 1;
  if x.id is not null and demo_feed.pct(x.id::text || 'usul') < 40 then
    insert into proc_deviations(org_id, project_id, po_id, rfq_id, deviation_type, justification, requested_by) values (x.org_id, x.project_id, x.id, x.rfq_id, 'below_min_quotes', case when demo_feed.pct(x.id::text) < 50 then 'Davet edilen firmaların ikisi teklif vermedi; teslim tarihi yeni bir tur beklemeye uygun değildi.' else 'Tek teklif geldi; iki firmadan cevap beklenirse montaj tarihi kaçar.' end, x.created_by);
  end if;
  if demo_feed.pct(p_day || 'rezerv') < 6 then
    insert into po_reserves(org_id, project_id, description, buyer, vendor_id, qty, received_qty, withdrawn_qty, unit, stock_code, created_at)
      select o.org_id, o.project_id, l.description, demo_feed.who('SA-02'), o.vendor_id, w.want, w.want, round(w.want * 0.4), l.unit, l.stock_code, p_day + time '06:50' from po o join projects p on p.id = o.project_id and p.is_active join po_lines l on l.po_id = o.id and not l.deleted and l.unit <> '%' and l.qty > 20
         cross join lateral (select greatest(least(round(l.qty * 0.15), case l.unit when 'EA' then 160 when 'M3' then 120 when 'KG' then 900 else 2500 end), 2) as want) w
       where o.status = 'approved' and o.po_type = 'PO' and o.title ~ '^(Hazır Beton|Hırdavat|Akaryakıt|Sıhhi Tesisat|Duvar ve Yalıtım)' and o.created_at > p_day - 60 order by demo_feed.pct(l.id::text || p_day), l.id limit 1;
  end if;
  insert into forward_rates(org_id, po_id, rate_date, from_currency, to_currency, rate, created_by, created_at)
    select o.org_id, o.id, o.delivery_date + 30, o.currency, 'TRY', round(acc_fx_rate(o.org_id, o.currency, p_day) * (1 + 0.0008 * (o.delivery_date + 30 - p_day)), 4), demo_feed.who('MI-03'), p_day + time '11:20' from po o join vendors v on v.id = o.vendor_id and coalesce(v.country, 'TR') = 'TR'
     where o.status = 'approved' and o.po_type = 'PO' and o.currency in ('USD', 'EUR') and demo_feed.ours(o.created_by) and o.created_at::date between p_day - 20 and p_day - 3 and o.delivery_date > p_day + 20 and demo_feed.pct(o.id::text || 'kur') < 30 and not exists (select 1 from forward_rates f where f.po_id = o.id) order by o.created_at, o.id limit 1;
end $function$
;

-- The diesel tank of a site: a little goes out every working day for the generators and small machines, and it is filled from the barrels of the same store before it runs low.
CREATE OR REPLACE FUNCTION demo_feed.tanks(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; s record; v_doc uuid; v_left numeric; v numeric; v_by uuid := demo_feed.who('INS-DP1');
begin
  for x in select t.*, w.project_id, p.job_no, coalesce((select sum(b.qty) from stock_balance b where b.location_id = t.location_id), 0) as level from liquid_tanks t join warehouses w on w.id = t.warehouse_id join projects p on p.id = w.project_id and p.is_active loop
    v_left := least(round(x.capacity * (7 + demo_feed.pct(x.id::text || p_day) % 9) / 1000, -1), x.level);
    if v_left > 0 then
      v_doc := demo_feed.ins(p_day, x.project_id, 'stock_docs', jsonb_build_object('doc_type', 'withdrawal', 'number', 'DF-' || to_char(p_day, 'YYMMDD') || '-' || x.job_no || '-YKT', 'project_id', x.project_id, 'org_id', x.org_id, 'doc_date', p_day, 'warehouse_id', x.warehouse_id, 'status', 'approved', 'is_liquid', true, 'mass_process', false,
        'notes', 'Jeneratör ve küçük makinelere yakıt', 'requested_by', 'Makine parkı', 'issued_by', 'Ambar sorumlusu', 'created_by', v_by));
      for s in select b.inventory_item_id, b.qty from stock_balance b where b.location_id = x.location_id and b.qty > 0 order by b.qty, b.inventory_item_id loop
        exit when v_left <= 0;
        v := least(v_left, s.qty); v_left := v_left - v;
        perform demo_feed.ins(p_day, x.project_id, 'stock_moves', jsonb_build_object('doc_id', v_doc, 'inventory_item_id', s.inventory_item_id, 'warehouse_id', x.warehouse_id, 'location_id', x.location_id, 'qty', -v, 'org_id', x.org_id));
      end loop;
    end if;
    continue when x.level > x.capacity * 0.4 or extract(isodow from p_day) not in (2, 5) or demo_feed.pct(x.id::text || p_day || 'dolum') < 25;
    v_left := round(x.capacity * 0.85 - x.level, -2); v_doc := null;
    for s in select b.inventory_item_id, b.location_id, floor(b.qty) as qty from stock_balance b join inventory_items i on i.id = b.inventory_item_id where b.warehouse_id = x.warehouse_id and b.location_id is not null and b.location_id <> x.location_id and b.qty >= 1 and i.description ilike 'motorin%' order by b.qty desc, b.inventory_item_id loop
      exit when v_left <= 0;
      v_doc := coalesce(v_doc, demo_feed.ins(p_day, x.project_id, 'stock_docs', jsonb_build_object('doc_type', 'transfer', 'number', 'DF-' || to_char(p_day, 'YYMMDD') || '-' || x.job_no || '-DLM', 'project_id', x.project_id, 'org_id', x.org_id, 'doc_date', p_day, 'warehouse_id', x.warehouse_id, 'to_warehouse_id', x.warehouse_id, 'status', 'approved', 'is_liquid', true, 'mass_process', false,
        'notes', 'Tank dolumu', 'transferred_by', 'Ambar sorumlusu', 'created_by', v_by)));
      v := least(v_left, s.qty); v_left := v_left - v;
      perform demo_feed.ins(p_day, x.project_id, 'stock_moves', jsonb_build_object('doc_id', v_doc, 'inventory_item_id', s.inventory_item_id, 'warehouse_id', x.warehouse_id, 'location_id', s.location_id, 'qty', -v, 'org_id', x.org_id));
      perform demo_feed.ins(p_day, x.project_id, 'stock_moves', jsonb_build_object('doc_id', v_doc, 'inventory_item_id', s.inventory_item_id, 'warehouse_id', x.warehouse_id, 'location_id', x.location_id, 'qty', v, 'org_id', x.org_id));
    end loop;
  end loop;
end $function$
;

-- Depreciation of the last month, on the third office day.
CREATE OR REPLACE FUNCTION demo_feed.wear(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_period uuid;
begin
  if p_day <> demo_feed.office_day(p_day, 3) then return; end if;
  select q.id into v_period from acc_periods q where q.start_date = (date_trunc('month', p_day) - interval '1 month')::date and q.status = 'open' and exists (select 1 from acc_fixed_assets a where a.org_id = q.org_id)
     and not exists (select 1 from acc_depreciation_runs r where r.period_id = q.id and r.undone_at is null) limit 1;
  if v_period is null then return; end if;
  perform demo_feed.act_as(demo_feed.who('MI-01'));
  perform acc_depreciation_run(v_period);
  perform demo_feed.act_as(null);
end $function$
;

-- Two people call the vendors about the open orders: a late order every few days, one that is far off every second week.
CREATE OR REPLACE FUNCTION demo_feed.calls(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; h int; v_late int; v_next date;
begin
  if extract(isodow from p_day) > 5 then return; end if;
  for r in
    select o.id, o.org_id, o.project_id, l.ros, l.share, c.last_on from po o join projects p on p.id = o.project_id and p.job_no like '20%'
      join lateral (select min(x.ros_date) as ros, sum(least(x.received_qty, x.qty)) / nullif(sum(x.qty), 0) as share from v_po_lines x where x.po_id = o.id and not x.deleted) l on l.share < 1
      left join lateral (select e.created_at::date as last_on, e.next_action_date as next_on from expediting_log e where e.po_id = o.id order by e.created_at desc limit 1) c on true
     where o.status = 'approved' and o.po_type = 'PO' and (case when c.last_on is null then l.ros < p_day + 14 else c.last_on < p_day - 2 and coalesce(c.next_on, c.last_on + 7) <= p_day end)
     order by l.ros >= p_day + 14, c.last_on is not null, coalesce(c.next_on, l.ros), o.id limit 12
  loop
    h := demo_feed.pct(r.id::text || p_day); v_late := p_day - r.ros;
    v_next := p_day + case when v_late > 14 then 5 when v_late > -14 then 7 else 14 end; v_next := v_next + case extract(isodow from v_next) when 6 then 2 when 7 then 1 else 0 end;
    perform demo_feed.ins(p_day, r.project_id, 'expediting_log', jsonb_build_object('po_id', r.id, 'org_id', r.org_id, 'author', demo_feed.who(case when demo_feed.pct(r.id::text) < 55 then 'LJ-01' else 'LJ-02' end),
      'kind', case when h % 10 < 6 then 'call' when h % 10 < 9 then 'email' else 'visit' end, 'risk', case when v_late > 14 then 'high' when v_late > 0 then 'medium' else 'low' end, 'next_action_date', v_next,
      'body', case when v_late > 14 then (array['Üretim gecikmiş, yeni sevk tarihi yazılı istendi.', 'Kalan miktar için hafta sonuna kadar kesin tarih verecekler.', 'Hammadde beklediklerini söylediler; satın alma müdürüne bilgi verildi.', 'Kısmi sevk önerdiler, şantiye kabul etti.'])[1 + h % 4]
        when v_late > 0 then (array['Kalan kalemler paketleniyor, sevk bu hafta.', 'Araç bulunamadığı için iki gün kaydı.', 'Kalite kontrolü bitince yüklenecek.', 'Sevk irsaliyesi bekleniyor.'])[1 + h % 4]
        else (array['Üretim programa uygun, tarih değişmedi.', 'Sevke hazır, araç günü şantiyeyle konuşulacak.', 'Termin yazılı olarak teyit edildi.', 'Son muayene bu hafta, ardından sevk edilecek.'])[1 + h % 4] end));
  end loop;
end $function$
;

-- ───────────── Shops, trucks and cranes (0163) ─────────────
-- The work given to the shops. A job opens on its day, or when the one before it is four fifths finished in the shop. A zone: name, days until the crane, pieces a day, crane, what its parts list looks like.
CREATE OR REPLACE FUNCTION demo_feed.shop_jobs()
 RETURNS TABLE(k text, job_no text, after text, opens date, days int, speed numeric, title text, kind text, vendor uuid, on_site boolean, road int, paint boolean, note text, zones jsonb, drawings text[])
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select * from (values
    ('br1', '20005', null, date '2026-09-14', 77, 1.0, 'Ana kirişler, 1. ve 2. açıklık', 'steel', 'e0000000-0000-4000-8000-000000000012'::uuid, false, 5, true, 'Her bölüm ayrı araçla gelir, sınır geçişi için ağırlık belgesi gerekir.',
      '[{"n":"1. açıklık","in":57,"day":4,"crane":"AH-TCR-060","shape":"span","p":"N1"},{"n":"2. açıklık","in":85,"day":4,"crane":"AH-TCR-132","shape":"span","p":"N2"}]'::jsonb, array['Ana kiriş imalat resmi, 1. ve 2. açıklık', 'Enine kiriş ve çapraz imalat resmi']),
    ('br2', '20005', 'br1', date '2026-11-09', 81, 1.0, 'Ana kirişler, 3. ve 4. açıklık', 'steel', 'e0000000-0000-4000-8000-000000000012', false, 5, true, null,
      '[{"n":"3. açıklık","in":57,"day":4,"crane":"AH-TCR-060","shape":"span","p":"N3"},{"n":"4. açıklık","in":92,"day":4,"crane":"AH-TCR-132","shape":"span","p":"N4"}]', array['Ana kiriş imalat resmi, 3. ve 4. açıklık', 'Enine kiriş ve çapraz imalat resmi']),
    ('br3', '20005', 'br2', null, 84, 1.0, 'Ana kirişler, 5. ve 6. açıklık', 'steel', 'e0000000-0000-4000-8000-000000000012', false, 5, true, null,
      '[{"n":"5. açıklık","in":60,"day":4,"crane":"AH-TCR-060","shape":"span","p":"N5"},{"n":"6. açıklık","in":95,"day":4,"crane":"AH-TCR-132","shape":"span","p":"N6"}]', array['Ana kiriş imalat resmi, 5. ve 6. açıklık', 'Enine kiriş ve çapraz imalat resmi']),
    ('pp1', '20002', null, date '2026-09-21', 90, 0.8, 'Türbin binası çelik yapısı', 'steel', 'd0000000-0000-4000-8000-000000000013', false, 4, true, 'Atölye kasım başında bir kaynak robotunu yitirdi, iş yavaşladı.',
      '[{"n":"Türbin binası, aks 1-4","in":56,"day":12,"crane":"AH-MCR-041","shape":"hall","p":"T1"},{"n":"Türbin binası, aks 4-7","in":91,"day":12,"crane":"AH-MCR-041","shape":"hall","p":"T2"},{"n":"Türbin binası, aks 7-10","in":109,"day":12,"crane":"AH-MCR-113","shape":"hall","p":"T3"}]', array['Türbin binası çelik yapı imalat resmi']),
    ('pp2', '20002', 'pp1', null, 95, 0.95, 'Kazan binası çelik yapısı', 'steel', 'd0000000-0000-4000-8000-000000000013', false, 4, true, null,
      '[{"n":"Kazan binası, aks A-C","in":62,"day":12,"crane":"AH-MCR-041","shape":"hall","p":"B1"},{"n":"Kazan binası, aks C-E","in":96,"day":12,"crane":"AH-MCR-113","shape":"hall","p":"B2"}]', array['Kazan binası çelik yapı imalat resmi']),
    ('pp3', '20002', 'pp2', null, 70, 1.0, 'Su arıtma binası çelik yapısı', 'steel', 'd0000000-0000-4000-8000-000000000013', false, 4, true, null,
      '[{"n":"Su arıtma binası","in":66,"day":12,"crane":"AH-MCR-041","shape":"hall","p":"S1"}]', array['Su arıtma binası çelik yapı imalat resmi']),
    ('sp1', '20002', null, date '2026-11-02', 53, 0.9, 'Yağ ve yakıt gazı boru parçaları', 'spool', null, true, 0, true, 'Şantiyedeki boru atölyesinde hazırlanıyor.',
      '[{"n":"Yağ hattı","day":4,"shape":"spool","p":"50-LO-5001-S1","count":10},{"n":"Yakıt gazı hattı","day":4,"shape":"spool","p":"20-FG-2003-A1","count":8}]', array['50-LO-5001 ve 20-FG-2003 izometrileri']),
    ('sp2', '20002', 'sp1', null, 60, 1.0, 'Enstrüman havası ve servis suyu boru parçaları', 'spool', null, true, 0, false, 'Dişli ve galvanizli boru, kaynak yok.',
      '[{"n":"Enstrüman havası hattı","day":3,"shape":"spool","p":"60-IA-6001","count":12,"line":false},{"n":"Servis suyu hattı","day":3,"shape":"spool","p":"70-SW-7002","count":10,"line":false}]', array['60-IA-6001 ve 70-SW-7002 izometrileri']),
    ('ov1', '20003', null, date '2026-10-26', 74, 1.0, 'Üst geçit prekast kirişleri, Ü3 - Ü5', 'precast', 'e0000000-0000-4000-8000-000000000001', false, 0, false, 'Kirişler gece taşınır, yol kapatma izni iki gün önce alınır.',
      '[{"n":"Üst geçit Ü3","in":45,"day":5,"crane":"AH-TCR-042","shape":"beam","p":"U3"},{"n":"Üst geçit Ü4","in":65,"day":5,"crane":"AH-TCR-042","shape":"beam","p":"U4"},{"n":"Üst geçit Ü5","in":86,"day":5,"crane":"AH-TCR-114","shape":"beam","p":"U5"}]', array['Öngermeli kiriş kalıp ve donatı planı']),
    ('ov2', '20003', 'ov1', null, 80, 1.0, 'Üst geçit prekast kirişleri, Ü6 - Ü8', 'precast', 'e0000000-0000-4000-8000-000000000001', false, 0, false, null,
      '[{"n":"Üst geçit Ü6","in":48,"day":5,"crane":"AH-TCR-042","shape":"beam","p":"U6"},{"n":"Üst geçit Ü7","in":69,"day":5,"crane":"AH-TCR-042","shape":"beam","p":"U7"},{"n":"Üst geçit Ü8","in":90,"day":5,"crane":"AH-TCR-114","shape":"beam","p":"U8"}]', array['Öngermeli kiriş kalıp ve donatı planı'])
  ) j(k, job_no, after, opens, days, speed, title, kind, vendor, on_site, road, paint, note, zones, drawings) $function$
;

-- The parts list of one zone, in the order of erection.
CREATE OR REPLACE FUNCTION demo_feed.shop_parts(z jsonb, p_drawings text[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_agg(jsonb_build_object('mark', (z->>'p') || q.mark, 'name', q.name, 'size', q.size, 'weight', q.weight, 'seq', q.seq, 'zone', z->>'n', 'drawing', p_drawings[least(q.d, cardinality(p_drawings))], 'line', case when z->>'shape' = 'spool' and not z ? 'line' then z->>'p' end) order by q.seq)
    from (
      select '-G' || g || '/' || s as mark, 'Ana kiriş bölümü' as name, '3200x800x12000 mm' as size, 18200 + demo_feed.pct((z->>'p') || g || s) * 36 as weight, (s - 1) * 5 + g as seq, 1 as d from generate_series(1, 4) s cross join generate_series(1, 3) g where z->>'shape' = 'span'
      union all select '-CP' || ((s - 1) * 2 + c), 'Çapraz çerçeve', 'L 120x12, 2900x2400 mm', 640, (s - 1) * 5 + 3 + c, 2 from generate_series(1, 4) s cross join generate_series(1, 2) c where z->>'shape' = 'span'
      union all select '-K' || n, 'Kolon', 'HEA 600, 14000 mm', 2490, n, 1 from generate_series(1, 8) n where z->>'shape' = 'hall'
      union all select '-VK' || n, 'Vinç kirişi', 'HEB 700, 9000 mm', 2170, 8 + n, 1 from generate_series(1, 4) n where z->>'shape' = 'hall'
      union all select '-KR' || n, 'Kat kirişi', 'IPE 500, 9000 mm', 816, 12 + n, 1 from generate_series(1, 10) n where z->>'shape' = 'hall'
      union all select '-CP' || n, 'Çapraz', 'CHS 168x6, 7200 mm', 173, 22 + n, 1 from generate_series(1, 8) n where z->>'shape' = 'hall'
      union all select '-SP' || lpad(n::text, 2, '0'), 'Boru parçası', case when n % 3 = 0 then '4", 5600 mm' when n % 3 = 1 then '4", 2100 mm' else '3", 3400 mm' end, case when n % 3 = 0 then 238 when n % 3 = 1 then 96 else 74 end, n, 1 from generate_series(1, coalesce((z->>'count')::int, 8)) n where z->>'shape' = 'spool'
      union all select '-K' || n, 'Öngermeli kiriş', 'I 120, 28000 mm', 31500, n, 1 from generate_series(1, 10) n where z->>'shape' = 'beam') q $function$
;

-- A drawing of the shop, registered and released: its number. One that the project has already is used again.
CREATE OR REPLACE FUNCTION demo_feed.new_drawing(p_day date, p_project uuid, p_disc text, p_title text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_no text; v_doc uuid; v_org uuid; v_job text;
begin
  select d.number into v_no from dc_documents d where d.project_id = p_project and d.title = p_title limit 1;
  if v_no is not null then return v_no; end if;
  select p.org_id, p.job_no into v_org, v_job from projects p where p.id = p_project;
  v_no := v_job || '-' || p_disc || '-DWG-' || lpad((coalesce((select max(right(d.number, 4)::int) from dc_documents d where d.project_id = p_project and d.number ~ ('^' || v_job || '-' || p_disc || '-DWG-\d{4}$')), 0) + 1)::text, 4, '0');
  v_doc := demo_feed.ins(p_day, p_project, 'dc_documents', jsonb_build_object('org_id', v_org, 'project_id', p_project, 'owner_org_id', (select id from dc_orgs where is_home and org_id = v_org limit 1), 'number', v_no, 'title', p_title, 'discipline', p_disc, 'doc_type', 'DWG', 'created_by', demo_feed.who('MT-02')));
  perform demo_feed.ins(p_day, p_project, 'dc_revisions', jsonb_build_object('org_id', v_org, 'document_id', v_doc, 'rev', '00', 'version', 1, 'state', 'current', 'placeholder', false, 'doc_status', 'FC', 'purpose', 'IFC', 'review_code', 'A', 'review_status', 'reviewed', 'revision_date', p_day, 'title', p_title,
    'author', 'Tasarım mühendisi (demo)', 'file_name', v_no || '_00.pdf', 'size_bytes', 700000 + demo_feed.pct(v_no) * 21000, 'created_by', demo_feed.who('MT-02')));
  insert into en_plans(document_id, org_id, project_id, first_on, approval_on, site_on, last_stage, weight, owner_id, updated_by, updated_at)
    values (v_doc, v_org, p_project, p_day - 30, p_day - 9, p_day, 'site', 3, demo_feed.who('MT-02'), demo_feed.who('MT-MD'), p_day + time '05:10') on conflict do nothing;
  return v_no;
end $function$
;

-- One job with its drawings, zones and pieces.
CREATE OR REPLACE FUNCTION demo_feed.shop_open(p_day date, p_job text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare j record; z jsonb; t text; v_nums text[] := '{}'; v_pr uuid; v_org uuid; v_lot uuid; v_planner uuid := demo_feed.who('MT-02');
begin
  select * into j from demo_feed.shop_jobs() s where s.k = p_job;
  select id, org_id into v_pr, v_org from projects where job_no = j.job_no;
  if v_pr is null or v_planner is null then return; end if;
  foreach t in array j.drawings loop v_nums := v_nums || demo_feed.new_drawing(p_day, v_pr, case when j.kind = 'spool' then 'PIP' else 'STR' end, t); end loop;
  v_lot := demo_feed.ins(p_day, v_pr, 'fb_lots', jsonb_build_object('org_id', v_org, 'project_id', v_pr, 'number', '-', 'title', j.title, 'kind', j.kind, 'has_cut', j.kind <> 'precast', 'has_coat', j.paint, 'vendor_id', j.vendor,
    'po_id', (select o.id from po o where o.project_id = v_pr and o.vendor_id = j.vendor and o.title ilike '%profil%' order by o.created_at desc limit 1), 'due_on', p_day + j.days, 'note', j.note, 'created_by', v_planner));
  for z in select value from jsonb_array_elements(j.zones) loop
    perform demo_feed.ins(p_day, v_pr, 'fb_zones', jsonb_build_object('org_id', v_org, 'project_id', v_pr, 'name', z->>'n', 'crane_on', case when z ? 'in' then demo_feed.workday(p_day + (z->>'in')::int) end, 'per_day', (z->>'day')::int,
      'crane_id', (select a.id from eq_assets a where a.code = z->>'crane' and a.project_id = v_pr), 'created_by', v_planner));
    perform demo_feed.act_as(v_planner);
    perform fb_pieces_save(v_lot, demo_feed.shop_parts(z, v_nums));
    perform demo_feed.act_as(null);
  end loop;
end $function$
;

-- One day in the shops, on the road and at the crane. From the end of the way to its beginning, so that a piece makes one step a day.
CREATE OR REPLACE FUNCTION demo_feed.shop(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare l record; r record; v_ids uuid[]; v_load uuid; v_n int; v_rate numeric; v_h int; v_one uuid; v_first numeric; v_from timestamptz := clock_timestamp(); v_today date := core_today();
        v_planner uuid := demo_feed.who('MT-02'); v_insp uuid := demo_feed.who('KL-02'); v_ship uuid := demo_feed.who('LJ-01'); v_site uuid;
        v_bad text[] := array['Kaynak dikişinde yanma oluğu var, taşlanıp doldurulacak.', 'Delik ekseni 4 mm kaymış, yeniden delinecek.', 'Boy 6 mm kısa, uç levhası değişecek.', 'Kaynak kalınlığı eksik, bir paso daha atılacak.'];
        v_cast text[] := array['Alt başlıkta segregasyon var, tamir harcı yapılacak.', 'Askı kancası eksenden kaçık, kontrol hesabı istendi.', 'Yan yüzde kılcal çatlak var, epoksi enjeksiyon yapılacak.', 'Boy 8 mm uzun, uç kesilecek.'];
        v_road text[] := array['Taşımada boya çizilmiş, şantiyede rötuş yapılacak.', 'Uç levhası taşımada eğilmiş, doğrultulacak.', 'Kenarı araç üstünde kırılmış, tamir edilecek.'];
        v_plate text[] := array['34 DMO 214', '41 DMO 087', '06 DMO 553', '33 DMO 306', '16 DMO 742']; v_driver text[] := array['Halil Demo', 'Recep Demo', 'Sinan Demo', 'Yakup Demo', 'Cemil Demo'];
begin
  if v_planner is null or v_insp is null or v_ship is null then return; end if;
  for r in select s.k from demo_feed.shop_jobs() s join projects p on p.job_no = s.job_no and p.is_active
            where not exists (select 1 from fb_lots f where f.project_id = p.id and f.title = s.title)
              and (s.opens <= p_day or s.opens is null and (select count(*) filter (where x.stage in ('coated', 'sent', 'site', 'set') or x.stage = 'checked' and not f.has_coat) >= 0.8 * count(*) and count(*) > 0
                                                             from demo_feed.shop_jobs() t join fb_lots f on f.project_id = p.id and f.title = t.title join fb_pieces x on x.lot_id = f.id where t.k = s.after)) loop
    perform demo_feed.shop_open(p_day, r.k);
  end loop;
  for l in select f.id, f.project_id, f.kind, f.due_on, f.has_cut, f.has_coat, f.created_at::date as opened, j.speed, j.road, j.on_site, j.job_no, fb_ready(f.has_coat) as ready, (select count(*) from fb_pieces x where x.lot_id = f.id) as total
             from fb_lots f join projects p on p.id = f.project_id join demo_feed.shop_jobs() j on j.job_no = p.job_no and j.title = f.title where f.closed_on is null order by f.number loop
    v_site := demo_feed.who(case when l.job_no = '20002' then 'INS-SS1' else 'ALT-SS1' end);
    v_rate := l.total / greatest(6, ((l.due_on - l.opened) - 10) * 6 / 7.0) * l.speed;
    v_n := floor(v_rate)::int + (demo_feed.pct(l.id::text || p_day) < (v_rate - floor(v_rate)) * 100)::int;

    -- The crane sets what lies on site, in the order of the zone, until it reaches a piece that is missing. With nothing to lift it is called again for a later day.
    for r in select z.id, z.crane_on, ceil(coalesce(z.per_day, 4))::int as per_day from fb_zones z where z.project_id = l.project_id and exists (select 1 from fb_pieces x where x.lot_id = l.id and x.zone_id = z.id and x.stage <> 'set') and (z.crane_on <= p_day or z.crane_on is null and l.on_site) order by z.crane_on, z.name loop
      v_ids := array(select q.id from (select x.id, row_number() over w as n, bool_and(x.stage = 'site' and x.fix is null and x.stage_on < p_day) over w as here from fb_pieces x where x.zone_id = r.id and x.stage <> 'set' window w as (order by x.seq nulls last, x.mark)) q where q.here and q.n <= r.per_day order by q.n);
      if cardinality(v_ids) > 0 then
        perform demo_feed.act_as(v_site); perform fb_step(v_ids, jsonb_build_object('to', 'set', 'on', p_day)); perform demo_feed.act_as(null);
      elsif r.crane_on is not null then
        update fb_zones set crane_on = demo_feed.workday(p_day + 4 + demo_feed.pct(r.id::text || p_day) % 5), updated_by = v_planner, updated_at = p_day + time '05:20' where id = r.id;
      end if;
    end loop;

    -- Trucks that arrive, trucks that leave, trucks that are called
    perform demo_feed.act_as(v_ship);
    for r in select b.id, count(*) as n from fb_loads b join fb_pieces x on x.load_id = b.id where x.lot_id = l.id and b.sent_on is not null and b.arrived_on is null and b.sent_on + l.road + demo_feed.pct(b.id::text) % 3 <= p_day group by b.id, b.number order by b.number loop
      v_h := demo_feed.pct(r.id::text || 'in');
      select x.id into v_one from fb_pieces x where x.load_id = r.id order by demo_feed.pct(x.id::text), x.id limit 1;
      perform fb_load_arrive(r.id, jsonb_build_object('on', p_day) || case when v_h < 6 then jsonb_build_object('damaged', jsonb_build_array(jsonb_build_object('id', v_one, 'what', v_road[case when l.kind = 'precast' then 3 else 1 + v_h % 2 end])))
        when v_h < 12 and r.n > 3 then jsonb_build_object('missing', jsonb_build_array(v_one)) else '{}' end);
    end loop;
    for r in select b.id from fb_loads b where b.sent_on is null and coalesce(b.planned_on, p_day) <= p_day and exists (select 1 from fb_pieces x where x.load_id = b.id and x.lot_id = l.id) order by b.number loop
      perform fb_load_send(r.id, p_day);
    end loop;
    if l.on_site then
      v_ids := array(select x.id from fb_pieces x where x.lot_id = l.id and x.stage = l.ready and x.fix is null and x.stage_on < p_day - 1);
      perform demo_feed.act_as(v_site);
      if cardinality(v_ids) > 0 then perform fb_step(v_ids, jsonb_build_object('to', 'site', 'on', p_day)); end if;
    else
      for i in 1..3 loop
        select min(x.stage_on) as since, count(*) as n, (array_agg(coalesce(x.weight_kg, 0) order by z.crane_on nulls last, x.seq, x.mark))[1] as first_kg into r from fb_pieces x left join fb_zones z on z.id = x.zone_id where x.lot_id = l.id and x.stage = l.ready and x.fix is null and x.load_id is null;
        exit when r.n = 0 or r.n < 8 and r.since > p_day - 4 and r.first_kg < 15000;   -- a truck does not leave half empty
        v_ids := array(select q.id from (select x.id, sum(coalesce(x.weight_kg, 0)) over w as kg, row_number() over w as n from fb_pieces x left join fb_zones z on z.id = x.zone_id where x.lot_id = l.id and x.stage = l.ready and x.fix is null and x.load_id is null
                        window w as (order by z.crane_on nulls last, x.seq nulls last, x.mark)) q where q.n = 1 or q.kg <= 24000 and q.n <= 16);
        v_h := demo_feed.pct(l.id::text || p_day || i);
        v_load := fb_load_save(jsonb_build_object('project_id', l.project_id, 'planned_on', demo_feed.workday(p_day + 1 + v_h % 2), 'plate', v_plate[1 + v_h % 5], 'driver', v_driver[1 + v_h % 5]));
        perform fb_load_put(v_load, v_ids);
      end loop;
    end if;

    -- The shop: paint, inspection, making, cutting; what had to be corrected is released again after some days
    perform demo_feed.act_as(v_planner);
    v_ids := array(select x.id from fb_pieces x where x.lot_id = l.id and l.has_coat and x.stage = 'checked' and x.fix is null and x.stage_on < p_day - 1 order by x.stage_on, x.mark limit v_n + 2);
    if cardinality(v_ids) > 0 then perform fb_step(v_ids, jsonb_build_object('to', 'coated', 'on', p_day)); end if;
    perform demo_feed.act_as(v_insp);
    for r in select x.id, x.fix from fb_pieces x where x.lot_id = l.id and x.fix is not null and x.fix_on + 2 + demo_feed.pct(x.id::text || x.fix_on) % 5 <= p_day order by x.mark loop
      perform fb_fixed(array[r.id], case when r.fix like 'Rev.%' then 'Yeni revizyona getirildi, ölçüldü.' when r.fix like 'Not on load%' then 'Atölyede bulundu, sonraki araçla gidecek.' else 'Düzeltildi, yeniden kontrol edildi.' end, r.fix like 'Rev.%');
    end loop;
    v_ids := '{}';
    for r in select x.id, not exists (select 1 from fb_moves m where m.piece_id = x.id and m.step = 'fix') as fresh from fb_pieces x where x.lot_id = l.id and x.stage = 'made' and x.fix is null and x.stage_on < p_day order by x.stage_on, x.mark limit v_n + 2 loop
      v_h := demo_feed.pct(r.id::text || 'qc');
      if r.fresh and v_h < 7 then perform fb_fix(array[r.id], case when l.kind = 'precast' then v_cast[1 + v_h % 4] else v_bad[1 + v_h % 4] end); else v_ids := v_ids || r.id; end if;
    end loop;
    if cardinality(v_ids) > 0 then perform fb_step(v_ids, jsonb_build_object('to', 'checked', 'on', p_day)); end if;
    perform demo_feed.act_as(v_planner);
    if l.has_cut then
      v_ids := array(select x.id from fb_pieces x where x.lot_id = l.id and x.stage = 'cut' and x.fix is null and x.stage_on < p_day - 1 order by x.stage_on, x.mark limit v_n + 1);
      if cardinality(v_ids) > 0 then perform fb_step(v_ids, jsonb_build_object('to', 'made', 'on', p_day)); end if;
    end if;
    v_ids := array(select x.id from fb_pieces x left join fb_zones z on z.id = x.zone_id where x.lot_id = l.id and x.stage = 'todo' and x.fix is null order by z.crane_on nulls last, z.name, x.seq nulls last, x.mark limit v_n);
    if cardinality(v_ids) > 0 then perform fb_step(v_ids, jsonb_build_object('to', case when l.has_cut then 'cut' else 'made' end, 'on', p_day)); end if;
    perform demo_feed.act_as(null);
    update fb_lots set closed_on = p_day, updated_by = v_planner where id = l.id and l.total > 0 and not exists (select 1 from fb_pieces x where x.lot_id = l.id and x.stage <> 'set');
  end loop;
  -- What was written now belongs to this day, also when an earlier day is played
  update fb_moves m set on_day = p_day, at = p_day + time '04:10' + q.n * interval '7 seconds' from (select id, row_number() over (order by at, id) as n from fb_moves where at >= v_from) q where m.id = q.id;
  if p_day < v_today then
    update fb_pieces set fix_on = p_day where fix is not null and fix_on = v_today;
    update fb_loads set created_at = p_day + time '04:30' where created_at::date >= v_today;
  end if;
end $function$
;

-- ───────────── Scaffolds and temporary works (0163) ─────────────
CREATE OR REPLACE FUNCTION demo_feed.scaffold_places()
 RETURNS TABLE(job_no text, n int, kind text, title text, place text, height numeric, kg int, builder int, days int)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select * from (values
    ('20001', 1, 'scaffold', 'A blok kuzey cephe iskelesi', 'A blok', 18.0, 200, 16, 90), ('20001', 2, 'shoring', 'Otopark rampası kalıp iskelesi', 'Açık saha', 3.8, 750, 17, 40), ('20001', 3, 'scaffold', 'B blok güney cephe iskelesi', 'B blok', 18.0, 200, 16, 100),
    ('20001', 4, 'excavation', 'Peyzaj duvarı temel kazısı', 'Açık saha', 2.4, null, null, 25), ('20001', 5, 'mobile', 'Kat 3 tavan işleri seyyar iskelesi', 'Kat 3', 4.2, 150, null, 50), ('20001', 6, 'shoring', 'C blok giriş saçağı kalıp iskelesi', 'Açık saha', 4.6, 750, 17, 45),
    ('20002', 1, 'scaffold', 'Türbin binası batı cephe iskelesi', null, 22.0, 200, 18, 110), ('20002', 2, 'platform', 'Kazan bakım katı yükleme platformu', null, 12.5, 1000, 18, 95), ('20002', 3, 'excavation', 'Trafo temeli kazısı', null, 3.6, null, null, 35),
    ('20002', 4, 'mobile', 'Boru köprüsü seyyar iskelesi', null, 6.5, 200, null, 60), ('20002', 5, 'shoring', 'Türbin kaidesi kalıp iskelesi', null, 7.2, 1200, 18, 50), ('20002', 6, 'scaffold', 'Baca alt bölüm çevre iskelesi', null, 26.0, 200, 18, 100),
    ('20003', 1, 'scaffold', 'Üst geçit Ü3 orta ayak iskelesi', null, 9.5, 200, 19, 70), ('20003', 2, 'shoring', 'Köprü 4 tabliye kalıp iskelesi', null, 8.4, 1500, 19, 55), ('20003', 3, 'excavation', 'Km 28 menfez kazısı', null, 4.1, null, null, 30),
    ('20003', 4, 'platform', 'Üst geçit Ü4 başlık kirişi çalışma platformu', null, 7.8, 300, 19, 60), ('20003', 5, 'shoring', 'Km 31 alt geçit perde kalıp iskelesi', null, 6.0, 900, 19, 45),
    ('20004', 1, 'scaffold', 'Atrium iç cephe iskelesi', 'A blok', 24.0, 200, 20, 110), ('20004', 2, 'platform', 'Çatı çeliği yükleme platformu', 'A blok', 21.0, 1000, 20, 80), ('20004', 3, 'shoring', 'Otopark giriş rampası kalıp iskelesi', 'Açık saha', 3.9, 750, 20, 40),
    ('20004', 4, 'mobile', 'Mağaza koridoru seyyar iskelesi', 'Kat 1', 4.0, 150, null, 55),
    ('20005', 1, 'shoring', '3. ayak başlık kirişi kalıp iskelesi', null, 14.0, 1500, 18, 55), ('20005', 2, 'scaffold', '2. ayak çevre iskelesi', null, 16.0, 200, 18, 90), ('20005', 3, 'excavation', 'Kuzey kenar ayak kazısı', null, 5.2, null, null, 35),
    ('20005', 4, 'platform', 'Tabliye altı askı platformu', null, 11.0, 300, 18, 100), ('20005', 5, 'scaffold', '4. ayak çevre iskelesi', null, 16.0, 200, 18, 85),
    ('20006', 1, 'scaffold', 'Poliklinik doğu cephe iskelesi', 'B blok', 21.0, 200, 16, 100), ('20006', 2, 'mobile', 'Ameliyathane tavan içi seyyar iskelesi', 'Kat 2', 3.6, 150, null, 50), ('20006', 3, 'shoring', 'Helikopter pisti kalıp iskelesi', 'A blok', 5.4, 1200, 17, 50),
    ('20006', 4, 'scaffold', 'Enerji merkezi çevre iskelesi', 'Teknik hacim', 12.0, 200, 16, 80), ('20006', 5, 'excavation', 'Medikal gaz tankı temel kazısı', 'Açık saha', 2.8, null, null, 25),
    ('20007', 1, 'platform', '24. kat yükleme platformu', null, 86.0, 1000, 20, 75), ('20007', 2, 'scaffold', 'Kule çekirdeği merdiven iskelesi', null, 34.0, 200, 20, 110), ('20007', 3, 'shoring', '31. kat döşeme kalıp iskelesi', null, 3.4, 750, 20, 40),
    ('20007', 4, 'scaffold', 'Zemin kat giriş saçağı iskelesi', null, 7.0, 200, 20, 70), ('20007', 5, 'platform', '30. kat yükleme platformu', null, 107.0, 1000, 20, 75),
    ('20008', 1, 'scaffold', 'Baca boya iskelesi', null, 30.0, 200, 17, 90), ('20008', 2, 'scaffold', 'Kazan binası eksik işler iskelesi', null, 15.0, 200, 17, 80), ('20008', 3, 'mobile', 'Kablo tavası tamamlama seyyar iskelesi', null, 5.0, 150, null, 45),
    ('20009', 1, 'scaffold', 'Viyadük 2. ayak onarım iskelesi', null, 19.0, 200, 19, 90), ('20009', 2, 'platform', 'Genleşme derzi değişim platformu', null, 17.5, 300, 19, 70), ('20009', 3, 'mobile', 'Kavşak köprüsü korkuluk seyyar iskelesi', null, 4.8, 150, null, 50),
    ('20011', 1, 'excavation', 'A blok temel kazısı', 'A blok', 6.5, null, null, 60), ('20011', 2, 'excavation', 'B blok temel kazısı', 'B blok', 6.2, null, null, 70), ('20011', 3, 'shoring', 'A blok bodrum kat kalıp iskelesi', 'A blok', 3.2, 750, 17, 40),
    ('20011', 4, 'platform', 'Şantiye girişi koruma platformu', 'Açık saha', 3.5, 300, null, 110), ('20011', 5, 'shoring', 'B blok bodrum kat kalıp iskelesi', 'B blok', 3.2, 750, 17, 40)
  ) v(job_no, n, kind, title, place, height, kg, builder, days) $function$
;

-- The register: put up, handed over, checked every week, closed when something is wrong, taken down. Two people look at them, now and then a day late.
CREATE OR REPLACE FUNCTION demo_feed.scaffolds(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s record; p record; t record; h int; v uuid; v_by uuid; v_name text; v_last date; v_stand int; v_storm boolean; v_ok boolean; v_kind text; v_points text[]; v_words text[]; v_what jsonb;
begin
  if demo_feed.who('ISG-01') is null or demo_feed.who('ISG-02') is null then return; end if;
  for s in select x.*, j.job_no, j.is_active, coalesce(l.days, 60) as days from hse_scaffolds x join projects j on j.id = x.project_id join demo_feed.scaffold_places() l on l.job_no = j.job_no and l.title = x.title where x.status <> 'gone' order by x.number loop
    h := demo_feed.pct(s.id::text || p_day); v_storm := demo_feed.pct(s.project_id::text || p_day || 'storm') < 1;
    v_by := demo_feed.who(case when s.job_no in ('20001', '20002', '20003', '20006', '20008') then 'ISG-01' else 'ISG-02' end); select e.first_name || ' ' || e.last_name into v_name from hr_employees e where e.user_id = v_by limit 1;
    select max(c.on_day) into v_last from hse_scaffold_checks c where c.scaffold_id = s.id;
    v_points := case s.kind when 'scaffold' then array['ties', 'deck', 'rail', 'sign'] when 'mobile' then array['wheels', 'out', 'rail'] when 'shoring' then array['props', 'brace', 'pins', 'load'] when 'excavation' then array['crack', 'edge', 'fence'] else array['gate', 'sign', 'loose'] end;
    v_words := case s.kind when 'scaffold' then array['Üçüncü kotta iki ankraj sökülmüş.', 'Kuzey ucunda bir kalas eksik.', 'Köşede ara korkuluk çıkarılmış.', 'Yük levhası düşmüş, yenisi asılacak.'] when 'mobile' then array['Bir tekerlek kilidi kırık.', 'Yan destekler açılmamış.', 'Ara korkuluk takılmamış.']
      when 'shoring' then array['Köşedeki dikme eğilmiş.', 'Bir yönde çapraz eksik.', 'İki pim yerine inşaat demiri kullanılmış.', 'Üzerine kalıp panosu yığılmış.'] when 'excavation' then array['Yağmurdan sonra kenarda çatlak oluşmuş.', 'Hafriyat kenara 40 cm mesafede yığılmış.', 'Doğu kenarında çit devrilmiş.'] else array['Kapı kendiliğinden kapanmıyor.', 'Yük levhası okunmuyor.', 'Platformda gevşek malzeme bırakılmış.'] end;
    v_what := jsonb_build_object('failed', jsonb_build_array(v_points[1 + h % cardinality(v_points)]), 'remark', v_words[1 + h % cardinality(v_points)]);
    perform demo_feed.act_as(v_by);
    if s.status = 'building' then
      if s.drawn and s.drawn_on is null then
        update hse_scaffolds set drawn_by = 'Yapı mühendisi Orhan Demo', drawn_on = p_day, updated_by = v_by where id = s.id;
      elsif s.created_at::date + 2 + demo_feed.pct(s.id::text) % 3 <= p_day and (v_last is null or v_last < p_day) then
        v_ok := v_last is not null or demo_feed.pct(s.id::text || 'first') >= 14;
        perform hse_scaffold_check(s.id, jsonb_build_object('kind', 'release', 'on', p_day, 'ok', v_ok, 'person', v_name) || case when v_ok then '{}' else v_what end);
      end if;
    elsif s.handed_on + s.days + demo_feed.pct(s.id::text) % 12 <= p_day and (s.kind <> 'shoring' or s.strike_on < p_day) then
      perform hse_scaffold_gone(s.id, p_day);
    elsif s.kind = 'shoring' and s.strike_on is null and s.status = 'in_use' and s.handed_on + 24 + demo_feed.pct(s.id::text) % 9 <= p_day and v_last < p_day then
      perform hse_scaffold_check(s.id, jsonb_build_object('kind', 'strike', 'on', p_day, 'ok', true, 'person', v_name, 'remark', '28 günlük numune sonucu görüldü.'));
    elsif s.status = 'closed' and v_last + 1 + demo_feed.pct(s.id::text || v_last) % 3 <= p_day then
      perform hse_scaffold_check(s.id, jsonb_build_object('kind', 'changed', 'on', p_day, 'ok', true, 'person', v_name, 'remark', 'Eksik giderildi, yeniden bakıldı.'));
    elsif s.status = 'in_use' and v_last < p_day and (v_storm or s.next_on <= p_day and h < 68) then
      v_ok := demo_feed.pct(s.id::text || p_day || 'ok') >= case when v_storm then 20 else 7 end; v_kind := case when v_storm then 'weather' else 'weekly' end;
      perform hse_scaffold_check(s.id, jsonb_build_object('kind', v_kind, 'on', p_day, 'ok', v_ok, 'person', v_name) || case when not v_ok then v_what when v_storm then jsonb_build_object('remark', 'Gece fırtınasından sonra bakıldı.') else '{}' end);
    end if;
    perform demo_feed.act_as(null);
    update hse_scaffold_checks set created_at = p_day + time '06:40' + h * interval '1 minute' where scaffold_id = s.id and on_day = p_day and created_at::date > p_day;
  end loop;
  -- A new one goes up when fewer stand on the site than it needs: a place that never had one first, then the one that has been free for longest
  for p in select j.id, j.org_id, j.job_no from projects j where j.is_active and exists (select 1 from demo_feed.scaffold_places() l where l.job_no = j.job_no) order by j.job_no loop
    select count(*) into v_stand from hse_scaffolds x where x.project_id = p.id and x.status <> 'gone';
    continue when v_stand >= 3 + (p.job_no in ('20001', '20002', '20007'))::int or demo_feed.pct(p.id::text || p_day || 'build') >= 30;
    select l.* into t from demo_feed.scaffold_places() l where l.job_no = p.job_no and not exists (select 1 from hse_scaffolds x where x.project_id = p.id and x.title = l.title and (x.status <> 'gone' or x.gone_on > p_day - 20))
     order by (select max(x.gone_on) from hse_scaffolds x where x.project_id = p.id and x.title = l.title) nulls first, l.n limit 1;
    continue when t.title is null;
    v_by := demo_feed.who(case when p.job_no in ('20001', '20002', '20003', '20006', '20008') then 'ISG-01' else 'ISG-02' end);
    perform demo_feed.act_as(v_by);
    v := hse_scaffold_save(jsonb_build_object('project_id', p.id, 'kind', t.kind, 'title', t.title, 'location_id', (select l.id from site_locations l where l.project_id = p.id and l.name = t.place limit 1), 'vendor_id', case when t.builder is not null then 'd0000000-0000-4000-8000-0000000000' || t.builder end,
      'height_m', t.height, 'max_kg', t.kg, 'drawn', t.kind in ('shoring', 'platform') or t.kind = 'scaffold' and t.height > 13.5 or t.kind = 'excavation' and t.height > 3, 'every_days', 7, 'contact', case when p.job_no in ('20001', '20002', '20003', '20006', '20008') then 'İSG birimi, 0532 000 00 11' else 'İSG birimi, 0532 000 00 12' end));
    perform demo_feed.act_as(null);
    -- an excavation carries nobody: the load beside its edge is what is written on the tag
    update hse_scaffolds set created_at = p_day + time '05:50', max_kg = coalesce(max_kg, 500), note = case when t.kind = 'excavation' then 'Yazan yük, kenardan 1 metre uzaktaki yüktür.' end where id = v;
  end loop;
end $function$
;

-- ───────────── Released drawings that change (0163) ─────────────
CREATE OR REPLACE FUNCTION demo_feed.new_revision(p_day date, p_doc uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v_next text; v_id uuid;
begin
  select v.*, d.project_id as job, d.number as no into x from dc_documents d join dc_revisions v on v.id = d.current_rev_id where d.id = p_doc;
  v_next := lpad((x.rev::int + 1)::text, greatest(length(x.rev), 2), '0');
  v_id := demo_feed.ins(p_day, x.job, 'dc_revisions', to_jsonb(x) - 'job' - 'no' - 'id' - 'created_at' || jsonb_build_object('rev', v_next, 'version', 1, 'state', 'current', 'placeholder', false, 'doc_status', 'FC', 'purpose', 'IFC', 'review_code', 'A', 'review_status', 'reviewed',
    'revision_date', p_day, 'file_name', x.no || '_' || v_next || '.pdf', 'created_by', demo_feed.who('MT-02')));
  insert into dc_doc_events (document_id, revision_id, event, detail, actor, org_id, at, tenant_id) values (p_doc, v_id, 'superseded', 'rev ' || v_next, demo_feed.who('MT-02'), (select id from dc_orgs where is_home limit 1), p_day + time '05:50', x.org_id);
  return v_id;
end $function$
;

-- About once a week a drawing that is in use changes. The design engineer looks at what it touches, pieces are taken over or corrected, document control changes the paper copies on site.
CREATE OR REPLACE FUNCTION demo_feed.revise(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; x record; h int; v_effect text; v_note text; v_ids uuid[]; v_from timestamptz := clock_timestamp(); v_planner uuid := demo_feed.who('MT-02'); v_dc uuid := demo_feed.who('MT-03');
        v_none text[] := array['Değişen yer başka aksta, süren işe dokunmuyor.', 'Yalnızca ölçü yazısı düzeltildi.', 'Not ve antet değişti, ölçüler aynı.'];
        v_told text[] := array['Yeni baskı dağıtıldı, eskisi toplanıyor.', 'İmalatçıya ve şantiyeye yazıldı.', 'Ekiplere yerinde gösterildi.', 'Tedarikçiye yeni revizyon gönderildi, teyit alındı.'];
        v_price text[] := array['Kesit büyüdü, tedarikçi fark bildirdi.', 'Yapılmış kısım değişiyor, işverene bildirilecek.'];
begin
  if extract(isodow from p_day) > 5 or v_planner is null then return; end if;
  if demo_feed.pct(p_day || 'revise') < 24 then
    select d.id into r from dc_documents d join dc_revisions v on v.id = d.current_rev_id join projects p on p.id = d.project_id and p.is_active
     where d.status = 'active' and not d.locked and d.doc_type = 'DWG' and v.rev ~ '^\d+$' and v.created_at::date < p_day - 25 and en_rev_stage(v.purpose, v.doc_status, v.review_code, v.review_status, v.placeholder) = 3
       and (exists (select 1 from fb_pieces f where f.document_id = d.id and f.stage not in ('todo', 'set')) or exists (select 1 from dc_prints t where t.document_id = d.id and t.returned_on is null)
         or exists (select 1 from po_lines l join po o on o.id = l.po_id and o.project_id = d.project_id and o.status in ('waiting', 'approved') where l.drawing_no = d.number))
     order by demo_feed.pct(d.id::text || p_day), d.id limit 1;
    if r.id is not null then perform demo_feed.new_revision(p_day, r.id); end if;
  end if;
  for r in select i.* from en_impact(p_day - 45) i where i.effect is null and i.released and i.on_day + 2 + demo_feed.pct(i.revision_id::text) % 5 <= p_day and i.prints + i.pieces + i.orders + i.requests + i.checks + i.firms > 0 order by i.on_day, i.number limit 4 loop
    h := demo_feed.pct(r.revision_id::text || 'effect');
    v_effect := case when r.pieces + r.orders + r.requests = 0 then case when h < 25 then 'none' else 'told' end when h < 25 then 'none' when h < 82 then 'told' else 'price' end;
    v_note := case v_effect when 'none' then v_none[1 + h % 3] when 'told' then v_told[1 + h % 4] else v_price[1 + h % 2] end;
    insert into en_rev_checks(revision_id, org_id, document_id, effect, note, checked_by, checked_on) select v.id, v.org_id, v.document_id, v_effect, v_note, v_planner, p_day from dc_revisions v where v.id = r.revision_id on conflict do nothing;
    if v_effect = 'price' then
      perform demo_feed.ins(p_day, r.project_id, 'fin_change_events', jsonb_build_object('org_id', (select p.org_id from projects p where p.id = r.project_id), 'project_id', r.project_id, 'title', left(r.title, 110) || ', rev. ' || r.rev, 'origin', 'DESIGN', 'origin_ref', r.number, 'status', 'open', 'description', v_note, 'aware_date', p_day, 'created_by', v_planner,
        'number', 'CE-' || lpad((coalesce((select max(substring(c.number from '\d+$')::int) from fin_change_events c where c.project_id = r.project_id and c.number ~ '^CE-\d+$'), 0) + 1)::text, 4, '0')));
    end if;
    perform demo_feed.act_as(v_planner);
    v_ids := array(select f.id from v_fb_pieces f where f.document_id = r.document_id and f.old and f.fix is null and (v_effect = 'none' or f.stage = 'set' or demo_feed.pct(f.id::text || r.rev) < 45));
    if cardinality(v_ids) > 0 then perform fb_rev_fits(v_ids, 'Değişen ayrıntı bu parçada yok.'); end if;
    v_ids := array(select f.id from v_fb_pieces f where f.document_id = r.document_id and f.old and f.fix is null);
    if cardinality(v_ids) > 0 then perform fb_fix(v_ids, 'Rev. ' || r.rev || ': bağlantı delikleri değişti, yeni resme göre delinecek.'); end if;
    perform demo_feed.act_as(null);
  end loop;
  for x in select t.id, t.org_id, t.project_id, t.document_id, t.copies, t.location_id, t.place, t.holder, t.holder_id, c.id as rev_id from dc_prints t join dc_documents d on d.id = t.document_id join dc_revisions o on o.id = t.revision_id join dc_revisions c on c.id = d.current_rev_id
            where t.returned_on is null and o.id <> c.id and o.created_at < c.created_at and en_rev_stage(c.purpose, c.doc_status, c.review_code, c.review_status, c.placeholder) = 3 and c.created_at::date + 2 + demo_feed.pct(t.id::text) % 16 <= p_day order by c.created_at, t.id limit 2 loop
    update dc_prints set returned_on = p_day, returned_by = v_dc where id = x.id;
    perform demo_feed.ins(p_day, x.project_id, 'dc_prints', jsonb_build_object('org_id', x.org_id, 'project_id', x.project_id, 'document_id', x.document_id, 'revision_id', x.rev_id, 'copies', x.copies, 'location_id', x.location_id, 'place', x.place, 'holder', x.holder, 'holder_id', x.holder_id, 'handed_on', p_day, 'handed_by', v_dc));
  end loop;
  update fb_moves m set on_day = p_day, at = p_day + time '04:50' + q.n * interval '7 seconds' from (select id, row_number() over (order by at, id) as n from fb_moves where at >= v_from) q where m.id = q.id;
  if p_day < core_today() then update fb_pieces set fix_on = p_day where fix is not null and fix_on = core_today(); end if;
end $function$
;

-- A drawing that is released for the site, for a line of a requisition.
CREATE OR REPLACE FUNCTION demo_feed.drawing_for(p_project uuid, p_key text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select d.number from dc_documents d join dc_revisions v on v.id = d.current_rev_id
   where d.project_id = p_project and d.doc_type = 'DWG' and d.status = 'active' and en_rev_stage(v.purpose, v.doc_status, v.review_code, v.review_status, v.placeholder) = 3 order by demo_feed.pct(d.id::text || p_key), d.id limit 1 $function$
;

-- Land and neighbours (0164): the land office gets the parcels ahead of the crews of the motorway, the crews move on every day, promises are kept or run late, neighbours complain and are answered.
CREATE OR REPLACE FUNCTION demo_feed.land(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare f record; x record; c record; v record; h int; n int := 0; v_gap int; v_sign int; v_at numeric; v_to numeric; v_stop numeric; v_state text; v_mood text; v_kind text; v_note text; v_exp date; v_id uuid; v_by uuid; v_key text;
        v_law uuid := demo_feed.who('HK-01'); v_chief uuid := demo_feed.who('ALT-SS1');
        v_first text[] := array['Tapu ve sınırlar yerinde gösterildi, teklifi düşünecek.', 'Hissedarlar birlikte görüşmek istiyor, toplantı ayarlanacak.', 'Ürün hasadından sonra konuşmak istedi.', 'Teklif yazılı bırakıldı, bir hafta içinde cevap verecek.'];
        v_more text[] := array['Bedelde anlaşma yakın, kuyunun korunmasını istiyor.', 'Komşu parsele ödenen bedeli sordu, emsal listesi gösterildi.', 'Telefonla görüşüldü, vekâletname bekleniyor.', 'Evde kimse yoktu, not bırakıldı.', 'Teklifi az buldu, ağaçların ayrıca sayılmasını istiyor.', 'Hissedarlardan biri şehir dışında, dönüşü bekleniyor.'];
        v_hear text[] := array['Bilirkişi keşfi yapıldı, rapor bekleniyor.', 'Duruşma bir ay ertelendi.', 'Rapora itiraz edildi, ek rapor istendi.'];
begin
  if v_law is null or v_chief is null or not exists (select 1 from la_parcels) then return; end if;

  -- In the evening the site says where each crew stands. A crew does not enter closed land
  for f in select * from la_fronts where closed_on is null and begins_on <= p_day and (at_on is null or at_on < p_day) order by name loop
    v_sign := sign(f.km_to - f.km_from); v_at := coalesce(f.at_km, f.km_from);
    v_to := v_at + v_sign * round(f.per_day * (55 + demo_feed.pct(f.name || p_day) * 0.9) / 100000, 3);
    select case when v_sign > 0 then min(p.km_from) else max(p.km_to) end into v_stop from la_parcels p where p.project_id = f.project_id and p.state <> 'free' and p.km_from is not null and case when v_sign > 0 then p.km_to > v_at and p.km_from < f.km_to else p.km_from < v_at and p.km_to > f.km_to end;
    v_to := case when v_sign > 0 then least(v_to, f.km_to, greatest(v_at, coalesce(v_stop, f.km_to))) else greatest(v_to, f.km_to, least(v_at, coalesce(v_stop, f.km_to))) end;
    update la_fronts set at_km = v_to, at_on = p_day, closed_on = case when v_to = f.km_to then p_day end, updated_by = v_chief, updated_at = p_day + time '17:20' where id = f.id;
  end loop;

  -- Talks: first the parcels that a crew needs soon
  for x in select p.*, (select count(*) from la_talks t where t.parcel_id = p.id)::int as talks, (select max(t.on_day) from la_talks t where t.parcel_id = p.id) as last,
             (select min(case when y.km_to > y.km_from then p.km_from - coalesce(y.at_km, y.km_from) else coalesce(y.at_km, y.km_from) - p.km_to end) from la_fronts y where y.project_id = p.project_id and y.closed_on is null and p.km_from is not null
                and case when y.km_to > y.km_from then p.km_to > coalesce(y.at_km, y.km_from) and p.km_from < y.km_to else p.km_from < coalesce(y.at_km, y.km_from) and p.km_to > y.km_to end) as away
             from la_parcels p where p.state not in ('free', 'back') order by away nulls last, p.km_from, p.name loop
    exit when n >= 3;
    v_key := x.name || x.talks; h := demo_feed.pct(v_key || 'h');
    v_gap := case when x.state = 'court' then 24 + h % 15 when coalesce(x.away, 9) < 3 then 4 + h % 5 when coalesce(x.away, 9) < 7 then 8 + h % 9 else 20 + h % 21 end;
    continue when x.state = 'new' and demo_feed.pct(x.name || p_day) >= case when coalesce(x.away, 9) < 3 then 40 when coalesce(x.away, 9) < 7 then 12 else 3 end or x.state <> 'new' and coalesce(x.last, p_day - 60) + v_gap > p_day and not (x.state in ('agreed', 'court') and x.expected_on <= p_day);
    v_exp := x.expected_on; v_state := null; v_mood := 'good'; v_kind := case h % 5 when 0 then 'call' when 1 then 'office' else 'visit' end;
    if x.how = 'permit' then
      v_kind := 'letter';
      if x.state = 'new' then v_state := 'talks'; v_note := 'İzin dosyası verildi, kurum yerinde inceleme yapacak.'; v_exp := p_day + 40 + h % 30;
      elsif x.expected_on <= p_day + 3 and h < 70 then v_state := 'free'; v_note := 'Kurum izni geldi, yer teslimi yapıldı.'; v_exp := null;
      else v_mood := 'none'; v_note := 'Kurum ek harita istedi, gönderildi.'; v_exp := greatest(x.expected_on, p_day + 12); end if;
    elsif x.state = 'new' then v_state := 'talks'; v_kind := 'visit'; v_note := v_first[1 + h % 4]; v_exp := p_day + 40 + h % 45;
    elsif x.state = 'agreed' then
      if x.expected_on <= p_day then v_state := 'free'; v_kind := 'visit'; v_note := 'Arazi teslim alındı, sınır kazıkları çakıldı.'; v_exp := null; else continue; end if;
    elsif x.state = 'court' then
      v_kind := 'office';
      if x.expected_on <= p_day then v_state := 'free'; v_note := 'Mahkeme tescile karar verdi, araziye girilebilir.'; v_exp := null;
      else v_note := v_hear[1 + h % 3]; v_mood := case when h % 3 = 0 then 'good' else 'hard' end; if h % 3 > 0 then v_exp := x.expected_on + 15 + h % 12; end if; end if;
    elsif x.how = 'expropriate' and x.talks >= 2 and demo_feed.pct(x.name || 'court') < 22 then v_state := 'court'; v_kind := 'office'; v_mood := 'hard'; v_note := 'Anlaşma olmadı, bedel tespiti davası açıldı.'; v_exp := p_day + 85 + h;
    elsif x.talks >= 2 + demo_feed.pct(x.name) % 2 then v_state := 'agreed'; v_kind := 'office'; v_note := case when h % 2 = 0 then 'Anlaşma imzalandı, teslim günü kararlaştırıldı.' else 'Noterde imzalandı, ödeme sırasına alındı.' end; v_exp := p_day + 6 + h % 16;
    else
      v_note := v_more[1 + h % 6]; v_mood := case h % 6 when 3 then 'none' when 4 then 'hard' when 1 then 'hard' else 'good' end; if h % 6 = 3 then v_kind := 'visit'; elsif h % 6 = 2 then v_kind := 'call'; end if; v_exp := greatest(x.expected_on, p_day + 14 + h % 10);
    end if;
    perform demo_feed.act_as(v_law);
    perform la_talk(x.id, jsonb_build_object('on', p_day, 'kind', v_kind, 'mood', v_mood, 'note', v_note, 'state', v_state, 'expected_on', v_exp, 'free_on', case when v_state = 'free' then p_day end, 'next_on', case when coalesce(v_state, x.state) in ('talks', 'court') then p_day + v_gap end,
      'signed', coalesce((select jsonb_agg(o.id) from la_owners o where o.parcel_id = x.id and v_state = 'agreed'), '[]')));
    perform demo_feed.act_as(null);
    update la_talks set created_at = p_day + time '14:10' + n * interval '35 minutes' where parcel_id = x.id and on_day = p_day and created_at::date > p_day;
    n := n + 1;
    -- What was promised at the signature
    if v_state = 'agreed' then
      if h < 74 then
        select * into v from (values (0, 'pay', 'Ürün bedeli ödenecek', 24), (1, 'fence', 'Tarlanın yola bakan kenarına çit çekilecek', 30), (2, 'water', 'Sulama borusu yolun altından geçirilecek', 35), (3, 'access', 'Tarlaya geçici geçiş yolu yapılacak', 20), (4, 'pay', 'Ağaç bedeli ödenecek', 18), (5, 'restore', 'Üst toprak geri serilecek, sınır taşları yerine konacak', 60)) w(i, kind, what, days) where w.i = demo_feed.pct(x.name || 'vow') % 6;
        perform demo_feed.ins(p_day, x.project_id, 'la_promises', jsonb_build_object('org_id', x.org_id, 'project_id', x.project_id, 'parcel_id', x.id, 'kind', v.kind, 'what', v.what, 'due_on', p_day + v.days, 'who', case when v.kind = 'pay' then v_law else v_chief end, 'created_by', v_law)
          || case when v.kind = 'pay' then jsonb_build_object('amount', round((40 + demo_feed.pct(x.name || 'sum') * 2.4)) * 1000, 'currency', 'TRY') else '{}' end);
      end if;
      if h % 4 = 0 then perform demo_feed.ins(p_day, x.project_id, 'la_promises', jsonb_build_object('org_id', x.org_id, 'project_id', x.project_id, 'parcel_id', x.id, 'kind', case when h % 8 = 0 then 'notice' else 'other' end, 'what', case when h % 8 = 0 then 'Girmeden bir gün önce telefonla haber verilecek' else 'Kuyuya 10 metreden fazla yaklaşılmayacak' end, 'who', v_chief, 'created_by', v_law)); end if;
    end if;
  end loop;

  -- Promises are kept around their day; one in fourteen is forgotten for two weeks
  for v in select * from la_promises q where q.done_on is null and q.due_on - 4 + demo_feed.pct(q.what || q.due_on) % 8 + case when demo_feed.pct(q.what || q.due_on || 'late') < 7 then 15 else 0 end <= p_day order by q.due_on, q.id limit 3 loop
    perform demo_feed.act_as(coalesce(v.who, v_chief));
    perform la_promise_done(v.id, p_day, case when v.kind = 'pay' then 'Dekont dosyaya kondu.' else 'Fotoğrafı çekildi, sahibi gördü.' end);
    perform demo_feed.act_as(null);
  end loop;

  -- Neighbours
  for c in select p.id, p.org_id, w.* from (values ('20003', 16, 'ALT-SS1', array['dust1', 'road', 'water', 'access1', 'crop', 'crack']), ('20001', 11, 'INS-SS1', array['noise1', 'dust2', 'crack', 'access2', 'light', 'noise2']), ('20006', 7, 'INS-PM1', array['noise2', 'dust2', 'access2', 'noise1', 'light']),
             ('20011', 8, 'INS-PM1', array['dust2', 'noise2', 'road', 'pressure']), ('20007', 5, 'DE-MD', array['noise1', 'light', 'access2'])) w(job, share, who, keys) join projects p on p.job_no = w.job and p.is_active where demo_feed.pct(w.job || p_day || 'neighbour') < w.share order by w.job loop
    v_by := demo_feed.who(c.who); h := demo_feed.pct(c.job || p_day || 'what'); continue when v_by is null;
    select * into v from demo_feed.neighbours() w where w.key = c.keys[1 + h % cardinality(c.keys)];
    select p.id, round(p.km_from + (p.km_to - p.km_from) / 2, 2) as km into x from la_parcels p where p.project_id = c.id and p.km_from is not null and p.state = 'free' and exists (select 1 from la_fronts y where y.project_id = c.id and abs(coalesce(y.at_km, y.km_from) - p.km_from) < 2.5) order by demo_feed.pct(p.name || p_day), p.name limit 1;
    perform demo_feed.act_as(v_by);
    v_id := la_complaint_save(jsonb_build_object('project_id', c.id, 'on', p_day, 'kind', v.kind, 'what', v.what, 'person', case when c.job = '20007' then (array['Anna M.', 'Jonas K.', 'Karşı apartmanın yönetimi'])[1 + h % 3] when c.job = '20003' then (array['Fatma K.', 'Mehmet A.', 'Muhtarlık', 'Hatice D.', 'Osman Y.', 'Kemal S.'])[1 + h % 6] else (array['Fatma K.', 'Mehmet A.', 'Karşı apartmanın yönetimi', 'Hatice D.', 'Muhtarlık', 'Osman Y.'])[1 + h % 6] end,
      'phone', case when c.job <> '20007' and h % 3 > 0 then '0500 000 ' || lpad((h % 90 + 10)::text, 2, '0') || ' ' || lpad(((h * 7) % 90 + 10)::text, 2, '0') end, 'place', v.place, 'km', case when c.job = '20003' then x.km end, 'parcel_id', case when c.job = '20003' and v.kind in ('water', 'crop', 'access') then x.id end, 'owner_id', v_by));
    perform demo_feed.act_as(null);
    update la_complaints set created_at = p_day + time '10:20' + h * interval '2 minutes' where id = v_id;
  end loop;
  for x in select q.*, (select count(*) from la_complaint_steps s where s.complaint_id = q.id and s.kind = 'again')::int as again, (select max(s.on_day) from la_complaint_steps s where s.complaint_id = q.id) as last from la_complaints q where q.state <> 'closed' and q.on_day < p_day order by q.on_day, q.number loop
    h := demo_feed.pct(x.number || x.again); v_kind := null; select * into v from demo_feed.neighbours() w where w.what = x.what limit 1;
    if x.state = 'open' and coalesce(x.last, x.on_day) + 1 + h % 6 + (case when h < 14 then 8 else 0 end) <= p_day then v_kind := 'answered'; v_note := coalesce(v.answer, 'Yerinde bakıldı, gereği yapıldı.');
    elsif x.state = 'answered' and x.again = 0 and h between 30 and 42 and x.answered_on + 2 <= p_day then v_kind := 'again'; v_note := 'İki gün sonra aynı sorun yine oldu.';
    elsif x.state = 'answered' and x.answered_on + 4 + h % 8 <= p_day then v_kind := 'closed'; v_note := case when h % 2 = 0 then 'Arandı, memnun olduğunu söyledi.' else 'Bir hafta sonra yerinde bakıldı, sorun sürmüyor.' end; end if;
    continue when v_kind is null;
    perform demo_feed.act_as(coalesce(x.owner_id, v_chief));
    perform la_complaint_step(x.id, jsonb_build_object('kind', v_kind, 'on', p_day, 'note', v_note));
    perform demo_feed.act_as(null);
    update la_complaint_steps set at = p_day + time '15:30' where complaint_id = x.id and on_day = p_day and at::date > p_day;
    if v_kind = 'answered' and x.kind = 'crack' and x.again = 0 then
      perform demo_feed.ins(p_day, x.project_id, 'la_promises', jsonb_build_object('org_id', x.org_id, 'project_id', x.project_id, 'complaint_id', x.id, 'kind', 'restore', 'what', 'Duvardaki çatlak onarılacak', 'due_on', p_day + 25, 'who', x.owner_id, 'created_by', x.owner_id));
    end if;
  end loop;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.neighbours()
 RETURNS TABLE(key text, kind text, what text, answer text, place text)
 LANGUAGE sql
 IMMUTABLE
AS $function$ values
  ('dust1', 'dust', 'Kamyonlar geçerken toz kalkıyor, çamaşır asamıyoruz.', 'Yol günde üç kez sulanıyor, çıkışa tekerlek yıkama kondu.', 'Köy girişi'),
  ('dust2', 'dust', 'Şantiye çıkışında yol çamur içinde.', 'Süpürge aracı her akşam geçiyor, tekerlekler çıkışta yıkanıyor.', 'Şantiye kapısının yanı'),
  ('noise1', 'noise', 'Akşam dokuzdan sonra kırıcı çalışıyor.', 'Gürültülü iş saat 19.00’dan sonra yapılmayacak, ekip uyarıldı.', 'Kuzey cephesinin karşısı'),
  ('noise2', 'noise', 'Beton pompası sabah altıda başlıyor.', 'Döküm saati yediye alındı, komşulara liste asıldı.', 'Okulun karşısı'),
  ('crack', 'crack', 'Bahçe duvarında çatlak oluştu, kazıdan sonra büyüdü.', 'Duvar fotoğraflandı, çatlak ölçer takıldı, onarım sözü verildi.', 'Kazının doğu kenarı'),
  ('water', 'water', 'Kanal tıkandı, su tarlaya dolduğu için ekemiyoruz.', 'Kanal açıldı, daha geniş boru döşendi.', 'Menfezin yanı'),
  ('pressure', 'water', 'Mahallede su basıncı düştü.', 'Şantiye suyu gece alınacak, depo dolduruldu.', 'Arka sokak'),
  ('road', 'road', 'Ağır araçlar köy yolunda çukur açtı.', 'Çukurlar dolduruldu, yola tonaj sınırı kondu.', 'Köy yolu'),
  ('access1', 'access', 'Tarlaya giden yol kapatılmış, traktörle geçemiyoruz.', 'Geçiş aynı gün açıldı, levha asıldı.', 'Tarla yolu'),
  ('access2', 'access', 'Garaj girişinin önüne malzeme bırakılmış.', 'Malzeme kaldırıldı, girişin önü boyandı.', 'Garaj girişi'),
  ('crop', 'crop', 'İş makinesi ekili alana girmiş, buğday ezilmiş.', 'Zarar birlikte sayıldı, ödeme listesine alındı.', 'Ekili alan'),
  ('light', 'other', 'Şantiye ışıkları gece odaya vuruyor.', 'Işıkların yönü değiştirildi.', 'Karşı apartman') $function$
;

-- The papers before the occupancy permits: a list is opened for each building, every paper is asked for when it can be, some come back, and the last one is the permit.
CREATE OR REPLACE FUNCTION demo_feed.permits(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o record; s record; x record; v uuid; h int; v_who uuid; v_can boolean; v_ref text; v_rows jsonb;
        v_tr jsonb := '[{"title":"Yapı denetim iş bitirme tutanağı","office":"Yapı denetim firması","days":10},{"title":"Asansör kabulü ve tescili","office":"Muayene kuruluşu, belediye","days":20},{"title":"İtfaiye uygunluk yazısı","office":"İtfaiye","days":15},{"title":"Enerji kimlik belgesi","office":"EKB uzmanı","days":5},{"title":"Su ve kanal bağlantı onayı","office":"Su idaresi","days":20},{"title":"Elektrik tesisatı kabulü","office":"Elektrik dağıtım şirketi","days":25},{"title":"Doğal gaz tesisatı onayı","office":"Gaz dağıtım şirketi","days":15},{"title":"Telefon ve internet tesisatı onayı","office":"Telekom işletmecisi","days":10},{"title":"Sığınak raporu","office":"Sivil savunma","days":10},{"title":"Yol kotu, otopark ve bahçe kontrolü","office":"Belediye","days":10},{"title":"SGK borcu yoktur yazısı","office":"SGK","days":30,"after":[0]},{"title":"Vergi dairesi ilişik kesme yazısı","office":"Vergi dairesi","days":7,"after":[0]},{"title":"Emlak vergisi ve belediye harçları ödendi","office":"Belediye","days":3,"after":[0]},{"title":"Belediyenin yerinde kontrolü","office":"Belediye","days":10,"after":[1,2,4,5,6,7,8,9]},{"title":"Yapı kullanma izin belgesi","office":"Belediye","days":15,"after":[3,10,11,12,13]}]';
        v_any jsonb := '[{"title":"Uygulama sonu (as-built) çizimlerin kabulü","office":"İşveren, tasarımcı","days":15},{"title":"İtfaiye onayı","office":"İtfaiye idaresi","days":20},{"title":"Asansör kabulü","office":"Muayene kuruluşu","days":15},{"title":"Elektrik tesisatı kabulü","office":"Elektrik dağıtım şirketi","days":20},{"title":"Su ve kanal bağlantı onayı","office":"Su idaresi","days":20},{"title":"Enerji kimlik belgesi","office":"EKB uzmanı","days":5},{"title":"İdarenin yerinde kontrolü","office":"Yapı idaresi","days":10,"after":[0,1,2,3,4]},{"title":"Yapı kullanma izin belgesi","office":"Yapı idaresi","days":15,"after":[5,6]}]';
begin
  for o in select w.*, p.id as project_id from (values (date '2026-06-22', '20001', 'A Blok', date '2026-10-15', 'INS-PM1', true), ('2026-10-26', '20001', 'B Blok', '2026-12-31', 'INS-PM1', true), ('2026-12-01', '20001', 'C ve D Blok', '2027-03-31', 'INS-PM1', true), ('2026-11-09', '20006', 'Poliklinik bloğu', '2027-03-15', 'MT-01', true),
             ('2026-11-23', '20004', 'AVM ana bina', '2027-02-26', 'RU-MD', false), ('2027-03-01', '20006', 'Ana bina', '2027-08-31', 'MT-01', true), ('2027-05-03', '20001', 'Sosyal tesis', '2027-09-15', 'INS-PM1', true)) w(opens, job, title, target, who, tr) join projects p on p.job_no = w.job
            where w.opens <= p_day and not exists (select 1 from cm_permit_sets q where q.project_id = p.id and q.title = w.title) order by w.opens loop
    v_who := demo_feed.who(o.who); continue when v_who is null;
    perform demo_feed.act_as(v_who);
    v := cm_permit_set_save(jsonb_build_object('project_id', o.project_id, 'title', o.title, 'target_on', o.target, 'rows', case when o.tr then v_tr else v_any end));
    perform demo_feed.act_as(null);
    update cm_permit_sets set created_at = p_day + time '09:40' where id = v; update cm_permits set created_at = p_day + time '09:40', owner_id = v_who where set_id = v;
  end loop;
  for s in select q.*, p.job_no from cm_permit_sets q join projects p on p.id = q.project_id where p.is_active and exists (select 1 from cm_permits y where y.set_id = q.id and y.got_on is null) order by q.created_at loop
    for x in select y.*, (select count(*) from cm_permit_moves m where m.permit_id = y.id and m.kind = 'returned')::int as back, not exists (select 1 from cm_permits z where z.id = any(y.after) and z.got_on is null) as ready, coalesce((select max(z.got_on) from cm_permits z where z.id = any(y.after)), q0.d) as since
               from cm_permits y, lateral (select s.created_at::date + y.sort / 10 * 2 as d) q0 where y.set_id = s.id and y.got_on is null order by y.sort loop
      h := demo_feed.pct(s.title || s.job_no || x.title || x.back); v_can := x.ready and x.since < p_day; v_ref := null; v_who := coalesce(x.owner_id, demo_feed.who('INS-PM1'));
      perform demo_feed.act_as(v_who);
      if x.asked_on is null then
        if v_can and coalesce(x.returned_on + 3 + h % 5, x.since + 1 + h % 6) <= p_day then perform cm_permit_step(x.id, jsonb_build_object('kind', 'asked', 'on', p_day)); end if;
      elsif x.back = 0 and h >= 88 and x.asked_on + greatest(2, x.days / 2) <= p_day then
        perform cm_permit_step(x.id, jsonb_build_object('kind', 'returned', 'on', p_day, 'note', (array['Statik projenin onaylı sureti de istendi.', 'Dilekçede ada numarası eksik.', 'Ölçüm tutanağında imza eksik.'])[1 + h % 3]));
      elsif x.asked_on + round(x.days * (72 + h * 0.75) / 100)::int <= p_day then
        perform cm_permit_step(x.id, jsonb_build_object('kind', 'got', 'on', p_day, 'ref_no', 'DEMO-' || s.job_no || '-' || to_char(p_day, 'YYMM') || '-' || lpad((h * 13 % 900 + 100)::text, 3, '0')));
      end if;
      perform demo_feed.act_as(null);
      update cm_permit_moves set at = p_day + time '11:15' + x.sort * interval '1 minute' where permit_id = x.id and on_day = p_day and at::date > p_day;
    end loop;
  end loop;
end $function$
;

-- Machines abroad on a temporary import permit: customs is asked for more days in time, mostly.
CREATE OR REPLACE FUNCTION demo_feed.stays(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; h int; v_by uuid := demo_feed.who('LJ-02'); v_p jsonb;
begin
  if v_by is null then return; end if;
  for x in select s.*, (select m.kind from lg_stay_moves m where m.stay_id = s.id order by m.at desc, m.id limit 1) as last, (select max(m.on_day) from lg_stay_moves m where m.stay_id = s.id) as last_on from lg_stays s where s.closed_on is null and s.in_on < p_day order by s.until_on, s.number loop
    h := demo_feed.pct(x.number || x.until_on); v_p := null;
    if x.asked_on is not null then
      if x.asked_on + 10 + h % 15 <= p_day then v_p := case when h >= 92 then jsonb_build_object('kind', 'refused', 'note', 'Gümrük ikinci kez uzatma vermedi.') else jsonb_build_object('kind', 'extended', 'ref_no', 'DEMO-UZ-' || to_char(p_day, 'YYMM') || '-' || (h + 100)) end; end if;
    elsif x.last = 'refused' then
      if x.last_on + 4 + h % 5 <= p_day then v_p := jsonb_build_object('kind', 'final', 'ref_no', 'DEMO-KI-' || to_char(p_day, 'YYMM') || '-' || (h + 100), 'note', 'Vergisi ödendi, makineler ülkede kalıyor.'); end if;
    elsif x.until_on - p_day <= (case when h < 9 then -6 else 34 - h % 20 end) then v_p := jsonb_build_object('kind', 'asked', 'until_on', x.until_on + 180);
    end if;
    continue when v_p is null;
    perform demo_feed.act_as(v_by);
    perform lg_stay_step(x.id, v_p || jsonb_build_object('on', p_day));
    perform demo_feed.act_as(null);
    update lg_stay_moves set at = p_day + time '13:25' where stay_id = x.id and on_day = p_day and at::date > p_day;
  end loop;
end $function$
;

-- Questions that need every partner of a joint venture. part: the amount as a multiple of what the agreement asks every partner for.
CREATE OR REPLACE FUNCTION demo_feed.partner_questions()
 RETURNS TABLE(job text, title text, why text, part numeric)
 LANGUAGE sql
 IMMUTABLE
AS $function$ values
  ('20005', 'Nehir ayakları için ikinci kazık makinesi', 'Tek makineyle kazıklar bahar taşkınından önce bitmiyor.', 2.4),
  ('20005', 'Çelik kiriş siparişinin verilmesi', 'Fabrikanın sırası ay sonunda doluyor, sonraki yer üç ay sonra.', 14),
  ('20006', 'MR odasının büyütülmesi', 'Cihaz üreticisi daha geniş bir kapı ve ek kurşun istiyor.', 1.6),
  ('20006', 'Cephe malzemesinin değişmesi', 'Onaylı malzeme sekiz ay sonra gelecek, eşdeğeri stokta var.', 3.2),
  ('20006', 'Klima santrallerinin üreticisi', 'İki teklif var, ucuz olan altı hafta geç teslim ediyor.', 9),
  ('20002', 'Kablo kanallarının iş sınırı', 'Kanalları kimin yapacağı iki iş bölümünde de yazmıyor.', null),
  ('20002', 'Ortak devreye alma ekibinin kurulması', 'Testler için tek ekip çalışacak, masraf paylara göre bölünecek.', 1.1),
  ('20002', 'Kampın büyütülmesi', 'Elektrik montajı için yüz yirmi kişi daha geliyor.', 2.1),
  (null, 'İşverenden süre uzatımı istenmesi', 'Ödemeler gecikiyor, ihbar süresi işliyor.', null),
  (null, 'Yeni kalıp taşeronu', 'Mevcut taşeron söz verdiği ekip sayısını tutturamıyor.', 1.8),
  (null, 'Şantiye müdürünün değişmesi', 'Bugünkü müdür ay sonunda ayrılıyor.', null),
  (null, 'İkinci vardiyaya geçilmesi', 'Kaba iş üç hafta geride, gece vardiyası farkı kapatır.', 1.2),
  (null, 'Bankadan doksan günlük kredi', 'İşveren ödemesi gelene kadar maaşlar için gerekli.', 6),
  (null, 'Tasarım değişikliği için ortak fiyat', 'İşveren cevabı on beş gün içinde bekliyor.', 1.4) $function$
;
-- Joint ventures (0165): calls for money and how every partner pays them, machines and staff that are given and accepted, questions with their answers. Weekdays only.
CREATE OR REPLACE FUNCTION demo_feed.ventures(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v record; q record; t record; h int; i int; a numeric; v_on date; v_w text; v_first boolean; v_last boolean; v_month text := to_char(p_day, 'MM.YYYY'); v_from date := date_trunc('month', p_day)::date;
begin
  if extract(isodow from p_day) > 5 then return; end if;
  v_first := not exists (select 1 from generate_series(v_from, p_day - 1, '1 day') x(d) where extract(isodow from x.d) < 6 and not demo_feed.holiday(x.d::date));
  v_last := not exists (select 1 from generate_series(p_day + 1, (v_from + interval '1 month - 1 day')::date, '1 day') x(d) where extract(isodow from x.d) < 6 and not demo_feed.holiday(x.d::date));
  for v in select x.*, p.job_no from jv_ventures x join projects p on p.id = x.project_id where x.closed_on is null and x.signed_on <= p_day and p.job_no in ('20002', '20005', '20006') order by p.job_no loop
    perform demo_feed.act_as(v.owner_id);
    i := (extract(year from p_day) * 12 + extract(month from p_day) - extract(year from v.signed_on) * 12 - extract(month from v.signed_on))::int; h := demo_feed.pct('call' || v.job_no || v_month);

    -- The start, then what the work costs before the client pays: often for the bridge, twice a year elsewhere
    if (v_first and i > 0 or i = 0 and p_day = v.signed_on) and (i = 0 or case v.job_no when '20005' then i in (2, 4, 5) or i > 5 and i % 3 = 2 when '20006' then i % 6 = 1 else i % 6 = 3 end) then
      a := case v.job_no when '20005' then 2600000 when '20006' then 96000000 else 900000 end * case when i = 0 then 2.2 when i < 6 and v.job_no = '20005' then 1.25 else 0.5 + h / 200.0 end;
      v_w := case when i = 0 then 'Kuruluş: şantiye binaları, avans teminatı ve ilk alımlar' when v.job_no = '20002' then 'Ortak giderler: ofis, kamp ve sigorta, ' || v_month when h % 3 = 0 then 'Demir, maaş ve taşeron ödemeleri, ' || v_month when h % 3 = 1 then 'Beton, akaryakıt ve maaşlar, ' || v_month else 'Taşeron hakedişleri ve makine kiraları, ' || v_month end;
      perform jv_call_save(jsonb_build_object('venture_id', v.id, 'asked_on', p_day, 'amount', round(a, case when v.currency = 'TRY' then -6 else -4 end), 'why', v_w));
    end if;

    -- Our share comes in time. The partner of the bridge is usually late and sometimes sends a part first; the smallest one of the hospital is late now and then
    for q in select c.id, c.number, c.due_on, y.id as partner, y.sort, y.ours, r.amount as part, r.amount - coalesce((select sum(m.amount) from jv_moves m where m.call_id = c.id and m.partner_id = y.id), 0) as open
        from jv_calls c join jv_call_parts r on r.call_id = c.id join jv_partners y on y.id = r.partner_id where c.venture_id = v.id and c.asked_on < p_day loop
      continue when q.open <= 0.005;
      h := demo_feed.pct(q.number || '/' || q.sort);
      v_on := q.due_on + case when q.ours then -(h % 4) when v.job_no = '20005' then case when h < 25 then 0 else 6 + h * 7 % 23 end when q.sort = 3 and h % 3 = 0 then 6 + h % 13 else -(h % 3) end;
      a := case when p_day >= v_on then q.open when v_on > q.due_on + 9 and h % 2 = 0 and q.open = q.part and p_day >= q.due_on then round(q.part * 0.6, -3) end;
      if a > 0 then perform jv_move_save(jsonb_build_object('venture_id', v.id, 'partner_id', q.partner, 'on', p_day, 'kind', 'cash', 'amount', a, 'call_id', q.id)); end if;
    end loop;

    -- What a partner gives instead of money, billed at the end of the month
    if v_last then
      for q in select g.*, y.id as partner from (values ('20005', 1, 'machine', 'Kazık makinesi ve vinç kirası', 148000, 1), ('20005', 1, 'people', 'Proje yönetimi ve mühendislik kadrosu', 96000, 1), ('20005', 1, 'bank', 'Teminat mektuplarının komisyonu', 61000, 3), ('20005', 2, 'people', 'Dalgıç ve saha kadrosu', 54000, 1),
          ('20005', 2, 'material', 'Nehir ocağından agrega', 71000, 2), ('20006', 1, 'people', 'Proje yönetimi ve satın alma kadrosu', 2600000, 1), ('20006', 1, 'bank', 'Teminat mektuplarının komisyonu', 1900000, 3), ('20006', 2, 'machine', 'Kule vinç ve kalıp seti kirası', 3400000, 1), ('20006', 3, 'people', 'Mekanik tasarım ekibi', 1900000, 1),
          ('20002', 1, 'office', 'Ortak şantiye ofisi ve kampın işletmesi', 42000, 1), ('20002', 2, 'people', 'Elektrik koordinasyon ekibi', 35000, 1)) g(job, sort, kind, what, amount, every) join jv_partners y on y.venture_id = v.id and y.sort = g.sort where g.job = v.job_no and extract(month from p_day)::int % g.every = 0 loop
        perform jv_move_save(jsonb_build_object('venture_id', v.id, 'partner_id', q.partner, 'on', p_day, 'kind', q.kind, 'amount', round(q.amount * (0.85 + demo_feed.pct(q.what || v_month) / 330.0), -2), 'what', q.what || ', ' || v_month));
      end loop;
    end if;
    -- The others accept it within a month, sometimes at a lower amount; one in eight is argued about for a season
    for q in select m.*, demo_feed.pct(m.what || m.amount) as h from jv_moves m where m.venture_id = v.id and m.kind not in ('cash', 'out') and m.agreed_on is null and m.on_day < p_day loop
      if p_day - q.on_day >= (case when q.h < 12 then 95 + q.h * 2 else 9 + q.h % 24 end) then perform jv_move_agree(q.id, p_day, case when q.h < 12 then round(q.amount * 0.88, -2) when q.h > 84 then round(q.amount * 0.95, -2) end); end if;
    end loop;

    -- Questions: one about every three weeks, never more than three at a time
    h := demo_feed.pct('matter' || v.job_no || p_day);
    if h < 8 and (select count(*) from jv_matters m where m.venture_id = v.id and m.state = 'open') < 3 then
      select * into t from demo_feed.partner_questions() w where (w.job is null or w.job = v.job_no) and not exists (select 1 from jv_matters m where m.venture_id = v.id and m.title = w.title and m.asked_on > p_day - 240) order by md5(w.title || v.job_no || p_day) limit 1;
      if found then perform jv_matter_save(jsonb_build_object('venture_id', v.id, 'title', t.title, 'why', t.why, 'amount', round(coalesce(v.both_over, 200000) * t.part, -3), 'asked_on', p_day, 'needed_on', p_day + 10 + demo_feed.pct(t.title) % 18)); end if;
    end if;
    for t in select m.* from jv_matters m where m.venture_id = v.id and m.state = 'open' and m.asked_on < p_day loop
      for q in select y.*, demo_feed.pct(t.number || y.sort) as h from jv_partners y where y.venture_id = v.id and not exists (select 1 from jv_votes o where o.matter_id = t.id and o.partner_id = y.id) order by y.sort loop
        if q.ours then
          if p_day >= t.asked_on + 1 + q.h % 5 then perform jv_vote(t.id, q.id, 'yes', p_day, q.person); end if;
        elsif q.h % 9 = 0 and v.quiet_days is not null then
          if p_day > t.asked_on + v.quiet_days then perform jv_silence(t.id); exit; end if;
        elsif p_day >= t.asked_on + 5 + q.h % 31 then
          if q.h % 11 = 4 then perform jv_vote(t.id, q.id, 'no', p_day, q.person, case q.h % 3 when 0 then 'Fiyat yüksek, iki teklif daha alınsın.' when 1 then 'Bu iş bizim payımıza düşmüyor.' else 'Önce işverenin yazılı onayı gelsin.' end); else perform jv_vote(t.id, q.id, 'yes', p_day, q.person); end if;
        end if;
        exit when (select m.state from jv_matters m where m.id = t.id) <> 'open';
      end loop;
      if exists (select 1 from jv_votes o join jv_matters m on m.id = o.matter_id where m.id = t.id and m.state = 'open' and o.vote = 'no' and o.on_day + 6 + demo_feed.pct(t.number) % 9 <= p_day) then
        if demo_feed.pct(t.number) % 2 = 0 then perform jv_matter_end(t.id, 'agreed', p_day, 'Firma yöneticileri görüştü, masraf paylara göre bölünecek.'); else perform jv_matter_end(t.id, 'refused', p_day, 'Teklif yenilenecek, konu yeniden sorulacak.'); end if;
      end if;
    end loop;
    perform demo_feed.act_as(null);
  end loop;
end $function$
;
-- Damages for an insurer (0165): what happens on the sites, and how a file goes on until the money is there or the insurer says no.
CREATE OR REPLACE FUNCTION demo_feed.site_damages()
 RETURNS TABLE(key text, kind text, what text, place text, guess numeric, heavy boolean)
 LANGUAGE sql
 IMMUTABLE
AS $function$ values
  ('boom', 'works', 'Ekskavatörün bomu ayak kalıbına çarptı, iki pano ve bir dikme eğildi.', 'Ayak kalıbı', 14000::numeric, true),
  ('scaffold', 'works', 'Rüzgârda iskele örtüsü koptu, cephe kaplamasının bir bölümü çizildi.', 'Kuzey cephesi', 9000, false),
  ('deck', 'works', 'Döküm sırasında kalıp açıldı, döşemenin bir gözü yeniden dökülecek.', '3. kat döşemesi', 22000, false),
  ('cable', 'water', 'Gece yağan yağmurda kablo odasına su girdi, pano ve kablo tavaları ıslandı.', 'Bodrum kat, kablo odası', 31000, false),
  ('pit', 'water', 'Sel kazı çukurunu doldurdu, pompalar ve hazır donatı zarar gördü.', 'Kazı çukuru', 26000, true),
  ('reel', 'theft', 'Açık depodan iki makara bakır kablo çalındı, kilit kırılmış.', 'Açık depo sahası', 18000, true),
  ('battery', 'theft', 'Jeneratörden yakıt ve iki akü çalındı.', 'Şantiye yolu', 3200, true),
  ('loader', 'machine', 'Yükleyici geri manevrada şevden kaydı, kepçe kolu ve radyatör hasarlı.', 'Kazı alanı', 38000, true),
  ('crane', 'machine', 'Mobil vincin denge ayağı zemine battı, bom başka bir vince değdi.', 'Montaj sahası', 64000, false),
  ('weld', 'fire', 'Kaynak kıvılcımından yalıtım malzemesi tutuştu, iki oda hasar gördü.', '2. kat', 27000, false),
  ('car', 'third', 'Vinçten düşen kalıp parçası park hâlindeki bir aracın camını kırdı.', 'Şantiye girişinin karşısı', 2400, false),
  ('pipe', 'third', 'Kazıda komşu binanın su borusu kırıldı, bodrumunu su bastı.', 'Komşu parsel', 12000, true),
  ('trafo', 'cargo', 'Taşıma sırasında trafo sandığı devrildi, buşinglerden biri kırık.', 'Gümrük sahası', 47000, true),
  ('membrane', 'cargo', 'Konteynere su girmiş, kırk rulo membran kullanılamaz durumda.', 'Liman sahası', 8500, false),
  ('fall', 'person', 'İşçi kalıp iskelesinden düştü, bileği kırık, kırk gün iş göremez raporu var.', 'B blok', 11000, false) $function$
;
-- One damage, reported by whoever looks after safety on the site, with the papers an insurer wants to see. p_size 0 to 25: from small to large.
CREATE OR REPLACE FUNCTION demo_feed.new_damage(p_day date, p_job text, p_key text, p_size int)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; w record; v_cur text;
begin
  select id, job_no into p from projects where job_no = p_job; select * into w from demo_feed.site_damages() s where s.key = p_key;
  if p.id is null or w.key is null then return; end if;
  v_cur := case when w.kind in ('third', 'person', 'machine') or p.job_no in ('20001', '20003', '20006', '20011') then 'TRY' when p.job_no in ('20004', '20007') then 'EUR' else 'USD' end;
  perform demo_feed.act_as(demo_feed.someone('hse_events', p.id, 'damage' || p_day));
  perform ct_damage_report(jsonb_build_object('project_id', p.id, 'kind', w.kind, 'on', p_day - (p_size % 2), 'place', w.place, 'what', w.what, 'currency', v_cur,
    'guess', round(w.guess * (0.6 + p_size / 20.0) * case when v_cur = 'TRY' then 46 else 1 end, case when v_cur = 'TRY' then -3 else -2 end),
    'papers', to_jsonb(array['Hasarın ve çevresinin fotoğrafları', 'Sahada imzalanmış olay tutanağı'] || case w.kind when 'works' then array['Hasarlı bölümün çizimi ya da metrajı', 'O günün şantiye defteri'] when 'machine' then array['Makinenin ruhsatı', 'Operatör belgesi', 'Servis raporu']
      when 'cargo' then array['Üzerine hasar notu düşülmüş taşıma belgesi', 'Taşıyıcıya yazılı ihbar', 'Fatura ve çeki listesi'] when 'theft' then array['Polis tutanağı', 'Çalınan malın stok kaydı'] when 'fire' then array['İtfaiye raporu'] when 'water' then array['O günün meteoroloji raporu']
      when 'third' then array['Zarar görenin yazılı talebi', 'Zarar gören malın belgeleri'] else array['SGK iş kazası bildirimi', 'Sağlık raporu', 'İşçinin maaş bordroları'] end || case when w.kind = 'person' then '{}'::text[] else array['Onarım teklifi ya da faturası'] end)));
  perform demo_feed.act_as(null);
end $function$
;
CREATE OR REPLACE FUNCTION demo_feed.damages(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; d record; y record; h int; v_law uuid := demo_feed.who('HK-01'); v_carry numeric; v_last date; v_offers int;
begin
  if extract(isodow from p_day) > 5 or v_law is null then return; end if;
  -- About four a month over all sites, reported by whoever looks after safety there
  for p in select x.id, x.job_no from projects x where x.is_active and x.job_no in ('20001', '20002', '20003', '20004', '20005', '20006', '20007', '20008', '20011') and (x.job_no <> '20011' or p_day > date '2026-11-10') order by x.job_no loop
    h := (hashtext('damage' || p.job_no || p_day) & 2147483647) % 1000; continue when h >= 25;
    perform demo_feed.new_damage(p_day, p.job_no, (select s.key from demo_feed.site_damages() s where s.heavy or p.job_no not in ('20003', '20005') order by md5(s.key || p.job_no || p_day) limit 1), h);
  end loop;

  for d in select x.*, z.currency as pcur, t.excess, t.excess_pct from ct_damages x left join ct_papers z on z.id = x.paper_id left join ct_policies t on t.paper_id = x.paper_id where x.closed_on is null and x.on_day < p_day loop
    h := demo_feed.pct(d.number); perform demo_feed.act_as(coalesce(d.owner_id, v_law));
    v_carry := greatest(case when d.pcur = d.currency then coalesce(d.excess, 0) else 0 end, coalesce(d.guess, 0) * coalesce(d.excess_pct, 0) / 100);
    if d.state = 'new' then
      -- Too small for the insurer: closed. Everything else is told within days; one in nine is told too late
      if d.paper_id is null or d.guess <= v_carry then
        if p_day >= d.on_day + 3 + h % 3 then perform ct_damage_step(d.id, jsonb_build_object('kind', 'dropped', 'on', p_day, 'note', case when d.paper_id is null then 'Bu hasarı karşılayan poliçe yok, onarımı biz yapıyoruz.' else 'Bizim üstlendiğimiz tutardan küçük.' end)); end if;
      elsif p_day >= d.on_day + (case when h % 9 = 4 then 8 + h % 4 else 1 + h % 4 end) then perform ct_damage_step(d.id, jsonb_build_object('kind', 'told', 'on', p_day, 'file_no', 'DEMO-HD-' || to_char(p_day, 'YYMM') || '-' || (100 + h))); end if;
      continue;
    end if;
    for y in select * from ct_damage_papers x where x.damage_id = d.id and x.got_on is null loop
      if p_day >= d.told_on + (case when y.sort < 3 then 0 else 3 + demo_feed.pct(d.number || y.sort) % 34 end) then perform ct_damage_paper(y.id, p_day); end if;
    end loop;
    if d.expert is null and d.state = 'told' and p_day >= d.told_on + 4 + h % 7 then perform ct_damage_step(d.id, jsonb_build_object('kind', 'expert', 'on', p_day, 'expert', (array['Nuri T.', 'Elif K.', 'Marco B.', 'Selim A.'])[1 + h % 4])); continue; end if;
    select max(s.on_day) filter (where s.kind <> 'note'), count(*) filter (where s.kind = 'offered') into v_last, v_offers from ct_damage_steps s where s.damage_id = d.id;
    if d.state = 'told' and d.expert is not null and v_last < p_day and not exists (select 1 from ct_damage_papers x where x.damage_id = d.id and x.got_on is null) then
      perform ct_damage_step(d.id, jsonb_build_object('kind', 'claimed', 'on', p_day, 'amount', round(d.guess * (0.82 + h / 260.0), -2)));
    elsif d.state = 'claimed' and p_day >= v_last + 18 + h % 41 then
      if h % 13 = 5 and v_offers = 0 and not exists (select 1 from ct_damage_steps s where s.damage_id = d.id and s.kind = 'refused') then perform ct_damage_step(d.id, jsonb_build_object('kind', 'refused', 'on', p_day, 'note', 'Bakım kayıtları eksik, hasar teminat dışı sayıldı.'));
      else perform ct_damage_step(d.id, jsonb_build_object('kind', 'offered', 'on', p_day, 'amount', round(greatest(d.claimed - greatest(v_carry, d.claimed * coalesce(d.excess_pct, 0) / 100), d.claimed * 0.2) * (0.74 + (h % 27) / 100.0), -2))); end if;
    elsif d.state = 'offered' and p_day >= v_last + 6 + h % 9 then
      if h % 27 < 14 and v_offers = 1 then perform ct_damage_step(d.id, jsonb_build_object('kind', 'offered', 'on', p_day, 'amount', round(d.offered * 1.17, -2), 'note', 'Eksperin hesabına itiraz edildi, işçilik fiyatları düzeltildi.'));
      else perform ct_damage_step(d.id, jsonb_build_object('kind', 'paid', 'on', p_day, 'amount', d.offered)); end if;
    elsif d.state = 'refused' and p_day >= v_last + 19 + h % 17 then
      if h % 2 = 1 then perform ct_damage_step(d.id, jsonb_build_object('kind', 'open', 'on', p_day, 'note', 'Bakım kayıtları tamamlandı, Sigorta Tahkim Komisyonuna başvuruldu.')); else perform ct_damage_step(d.id, jsonb_build_object('kind', 'dropped', 'on', p_day, 'note', 'Hukuk itirazın sonuç vermeyeceğini yazdı.')); end if;
    end if;
  end loop;

  -- Accidents and damaged goods for which nobody opened a file: most are nothing for the insurer, somebody says so
  perform demo_feed.act_as(v_law);
  for d in select e.source, e.lti from (select 'hse:' || x.id as source, x.event_type = 'lti' as lti, x.event_date as day from hse_events x where x.event_type in ('property', 'lti') and x.event_date between p_day - 40 and p_day - 5 and x.project_id is not null
        union all select 'ship:' || x.id, null, x.created_at::date from lg_shipment_exceptions x where x.exc_type = 'damage' and x.created_at::date between p_day - 40 and p_day - 5 and x.project_id is not null) e
      where p_day >= e.day + 5 + demo_feed.pct(e.day || coalesce(e.lti::text, 'ship')) % 16 and not exists (select 1 from ct_damage_skips k where k.source = e.source) and not exists (select 1 from ct_damages z where z.source = e.source) loop
    perform ct_damage_skip(d.source, case d.lti when true then 'İş göremezlik ödemesi sosyal güvenlikten karşılandı.' when false then 'Bizim üstlendiğimiz tutardan küçük.' else 'Yalnızca ambalaj hasarlı, mal sağlam.' end);
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.at_bank(p_account uuid, p_a date, p_b date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- What the bank shows between two days: the payments and collections of our books, some of them a day later, and what only the bank knows (its charges, interest, a tenant who paid without a word).
declare c acc_cash_accounts; r record; ls jsonb := '[]'; first_ date; d date; k int; big boolean; start_ date; typo text := nullif(current_setting('demo.bank_typo', true), ''); paid text := nullif(current_setting('demo.bank_first', true), '');
begin
  select * into c from acc_cash_accounts where id = p_account; first_ := core_next_workday(c.org_id, p_a); start_ := coalesce((select min(s.from_on) from acc_statements s where s.cash_account_id = c.id and s.undone_on is null), p_a); big := c.currency = 'TRY';
  for r in
    with b as materialized (select x.*, case when x.source_table is null and x.text !~* 'döviz|kredi|borç' then 'grp' || x.on_day else x.id::text end as grp from acc__bank_lines(c.org_id, c.id, p_a - 60, p_b) x where x.twin is null and not exists (select 1 from acc_statement_links k where k.journal_line_id = x.id)),
      g as (select b.grp, min(b.on_day) as on_day, sum(b.amount) as amount, count(*) as n, min(b.text) as text, min(b.party) as party, min(b.source_table) as src, bool_or(coalesce(b.source_table, '') = 'fin_payments' and demo_feed.pct('bank:miss:' || b.id) < 3) as miss, bool_or(demo_feed.pct('bank:next:' || b.id) < 25 and coalesce(b.source_table, '') <> 'acc_receipts') as next_ from b group by b.grp)
    select g.*, 'DB' || upper(substr(md5(c.id || g.grp), 1, 8)) as ref, case when g.miss then core_next_workday(c.org_id, g.on_day + 24) when g.next_ then core_next_workday(c.org_id, core_next_workday(c.org_id, g.on_day) + 1) else core_next_workday(c.org_id, g.on_day) end as day from g where round(g.amount, 2) <> 0 order by g.on_day, g.grp loop
    d := greatest(r.day, first_);
    continue when r.day < start_ or d > p_b or exists (select 1 from acc_statement_lines l where l.cash_account_id = c.id and l.ref = r.ref);
    ls := ls || jsonb_build_object('on', d, 'ref', r.ref, 'before', r.on_day < start_, 'amount', case when typo is not null and position(typo in r.text) > 0 then sign(r.amount) * regexp_replace(round(abs(r.amount), 2)::text, '^(\d)(\d)(\d)', '\1\3\2')::numeric else round(r.amount, 2) end, 'text',
      demo_feed.bank_text(case when r.src = 'fin_payments' then 'GİDEN ' || case when big then 'EFT' else 'SWIFT' end || ' ' || coalesce(r.party, '') || ' ' || coalesce(substring(r.text from 'fatura (\S+)'), substring(r.text from 'hakediş (\S+)'), '')
        when r.src = 'acc_receipts' then 'GELEN ' || case when big then 'EFT' else 'SWIFT' end || ' ' || coalesce(r.party, '') when r.src = 'acc_tax_items' then 'VERGİ SGK TAHSİLATI ' || r.text when r.src = 'fin_cheque_moves' then case when r.amount < 0 then 'ÇEK ÖDEMESİ ' else 'ÇEK TAHSİLİ ' end || coalesce(substring(r.text from '\d{5,}'), '')
        when r.grp like 'grp%' then 'TOPLU ÖDEME TALİMATI ' || to_char(r.on_day, 'MM/YYYY') when r.src = 'fin_direct_costs' then 'GİDEN TOPLU EFT ' || r.text else r.text end));
  end loop;
  -- the bank's own lines
  for d in select g::date from generate_series(p_a, p_b, '1 day') g where core_next_workday(c.org_id, g::date) = g::date loop
    if core_next_workday(c.org_id, d + 1) - d > 2 then
      select count(*) into k from acc__bank_lines(c.org_id, c.id, d - 6, d) x where x.amount < 0 and x.source_table = 'fin_payments';
      if k > 0 then ls := ls || jsonb_build_object('on', d, 'ref', 'MS' || to_char(d, 'YYMMDD') || c.currency, 'text', case when big then 'EFT HAVALE MASRAFI ' else 'SWIFT MASRAFI ' end || k || ' İŞLEM', 'amount', -round(k * case when big then 212.75 else 18.5 end, 2)); end if;
    end if;
    if extract(month from core_next_workday(c.org_id, d + 1)) <> extract(month from d) then
      ls := ls || jsonb_build_object('on', d, 'ref', 'HI' || to_char(d, 'YYMM') || c.currency, 'text', 'HESAP İŞLETİM ÜCRETİ ' || to_char(d, 'MM/YYYY'), 'amount', case c.currency when 'TRY' then -1850 when 'EUR' then -35 else -40 end);
      if big then
        k := 180000 + demo_feed.pct('bank:int:' || to_char(d, 'YYYYMM')) * 2350;
        ls := ls || jsonb_build_object('on', d, 'ref', 'FT' || to_char(d, 'YYMM'), 'text', 'VADESİZ MEVDUAT FAİZİ ' || to_char(d, 'MM/YYYY'), 'amount', k) || jsonb_build_object('on', d, 'ref', 'FS' || to_char(d, 'YYMM'), 'text', 'FAİZ STOPAJI ' || to_char(d, 'MM/YYYY'), 'amount', -round(k * 0.15, 2));
      end if;
    end if;
    if big and extract(month from d)::int % 3 = 0 and d = core_next_workday(c.org_id, date_trunc('month', d)::date + 14) then
      ls := ls || jsonb_build_object('on', d, 'ref', 'TM' || to_char(d, 'YYMM'), 'text', 'TEMİNAT MEKTUBU DÖNEM KOMİSYONU ' || to_char(d, 'Q') || '/' || to_char(d, 'YYYY'), 'amount', -184250);
    end if;
  end loop;
  -- a supplier gives back what we paid twice; nothing in our books says so
  if big then
    for d in select g::date from generate_series(p_a, p_b, '1 day') g where core_next_workday(c.org_id, g::date) = g::date and demo_feed.pct('bank:refund:' || g::date) < 3 loop
      select p.name into typo from acc_parties p where p.org_id = c.org_id and p.kind = 'supplier' and p.is_active order by md5(p.id::text || d) limit 1;
      ls := ls || jsonb_build_object('on', d, 'ref', 'IA' || to_char(d, 'YYMMDD'), 'text', demo_feed.bank_text('GELEN EFT ' || typo || ' FAZLA ÖDEME İADESİ'), 'amount', 8000 + demo_feed.pct('bank:sum:' || d) * 1550);
    end loop;
  end if;
  -- money of a tenant that the books do not know yet
  if big then
    for r in select i.id, p.name, i.receivable - coalesce((select sum(q.amount) from acc_receipts q where q.sales_invoice_id = i.id and q.status = 'posted'), 0) as open, i.invoice_date, core_next_workday(c.org_id, coalesce(i.due_date, i.invoice_date + 30) + demo_feed.pct(i.id::text) % 9) as day from acc_sales_invoices i join acc_parties p on p.id = i.party_id
        where i.org_id = c.org_id and i.status = 'issued' and i.currency = c.currency and (i.id::text = paid or demo_feed.bank_first(i.id)) loop
      d := case when r.id::text = paid then p_b else greatest(r.day, first_) end;
      continue when d > p_b or r.open < 1 or exists (select 1 from acc_statement_lines l where l.cash_account_id = c.id and l.ref = 'GE' || upper(substr(md5(r.id::text), 1, 8)));
      ls := ls || jsonb_build_object('on', d, 'ref', 'GE' || upper(substr(md5(r.id::text), 1, 8)), 'text', demo_feed.bank_text('GELEN EFT ' || r.name || ' KİRA ' || to_char(r.invoice_date, 'MM/YYYY')), 'amount', round(r.open, 2));
    end loop;
  end if;
  return (select coalesce(jsonb_agg(x order by x->>'on', x->>'ref'), '[]') from jsonb_array_elements(ls) x);
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.bank_text(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$ select left(btrim(regexp_replace(upper(translate(p, 'iıçğöşü·', 'İIÇĞÖŞÜ')), '\s+', ' ', 'g')), 200) $function$
;

CREATE OR REPLACE FUNCTION demo_feed.bank_first(p_invoice uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- One tenant in three pays without telling us: the bank shows the money before our books do. Nobody whose cheque came back is among them.
  select demo_feed.pct('bank:first:' || i.id) < 34 and i.billing_id is null and exists (select 1 from acc_statements s where s.org_id = i.org_id and s.undone_on is null) and not exists (select 1 from fin_cheques q where q.party_id = i.party_id and q.status = 'bounced')
    from acc_sales_invoices i where i.id = p_invoice $function$
;

CREATE OR REPLACE FUNCTION demo_feed.statements(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c record; l record; r record; ls jsonb; a date; open_ numeric; sum_ numeric; ids uuid[]; v uuid; n int;
begin
  if core_next_workday((select org_id from acc_cash_accounts order by created_at limit 1), p_day) <> p_day then return; end if;
  perform demo_feed.act_as(demo_feed.who('MI-01'));
  for c in select x.*, s.to_on, s.closing from acc_cash_accounts x cross join lateral (select t.to_on, t.closing from acc_statements t where t.cash_account_id = x.id and t.undone_on is null order by t.to_on desc limit 1) s where x.kind = 'bank' and x.is_active order by x.currency loop
    -- every morning the statement until yesterday
    a := c.to_on + 1;
    if a < p_day then
      ls := demo_feed.at_bank(c.id, a, p_day - 1);
      if jsonb_array_length(ls) > 0 then
        select sum((x->>'amount')::numeric) into sum_ from jsonb_array_elements(ls) x;
        perform acc_statement_add(jsonb_build_object('account', c.id, 'from', a, 'to', p_day - 1, 'opening', c.closing, 'closing', c.closing + sum_, 'file', 'ekstre-' || lower(c.currency) || '-' || to_char(p_day - 1, 'YYYY-MM-DD') || '.xlsx', 'hash', md5(c.id::text || a || p_day), 'lines', ls));
      end if;
    end if;
    -- then the lines nobody could match are worked off, some today, some in a few days
    for l in select x.* from acc_statement_lines x where x.cash_account_id = c.id and not exists (select 1 from acc_statement_links k where k.line_id = x.id) and x.on_day < p_day - demo_feed.pct(coalesce(x.ref, x.id::text)) % 4 order by x.on_day, x.sort loop
      begin
        select q.* into r from acc_statement_rules q where q.org_id = l.org_id and position(core_plain(q.words) in core_plain(l.text)) > 0 and (q.side is null or (q.side = 'in') = (l.amount > 0)) order by length(q.words) desc limit 1;
        if r.id is not null then perform acc_statement_book(l.id, jsonb_build_object('account', r.account_id, 'party', r.party_id, 'text', r.says)); continue; end if;
        if l.ref like 'GE%' and l.on_day < p_day - 3 then
          select i.id into v from acc_sales_invoices i join acc_parties p on p.id = i.party_id where i.status = 'issued' and i.currency = c.currency and position(core_plain(split_part(p.name, ' ', 1)) in core_plain(l.text)) > 0
            and i.receivable - coalesce((select sum(q.amount) from acc_receipts q where q.sales_invoice_id = i.id and q.status = 'posted'), 0) = l.amount order by coalesce(i.due_date, i.invoice_date) limit 1;
          if v is not null then perform acc_statement_receive(l.id, jsonb_build_object('invoice', v)); end if;
          continue;
        end if;
        -- one transfer for several entries of the same day, or an entry the bank showed much later
        select array_agg(o.id), count(*) into ids, n from acc_statement_open(c.id, l.on_day - 60) o where o.on_day = (select q.on_day from acc_statement_open(c.id, l.on_day - 60) q group by q.on_day having sum(q.amount) = l.amount order by q.on_day desc limit 1);
        if n > 0 then perform acc_statement_link(l.id, ids); continue; end if;
        select array_agg(o.id), count(*) into ids, n from acc_statement_open(c.id, l.on_day - 60) o where o.source_table is null and o.on_day between l.on_day - 5 and l.on_day and o.text !~* 'döviz|kredi|borç' having sum(o.amount) = l.amount;
        if n > 0 then perform acc_statement_link(l.id, ids); continue; end if;
        select o.id into v from acc_statement_open(c.id, l.on_day - 60) o where o.amount = l.amount order by o.on_day limit 1;
        if v is not null then perform acc_statement_link(l.id, array[v]); continue; end if;
        if l.ref like 'IA%' and l.on_day < p_day - 6 then
          select p.id into v from acc_parties p where p.org_id = l.org_id and p.kind = 'supplier' and position(core_plain(p.name) in core_plain(l.text)) > 0 order by p.name limit 1;
          if v is not null then perform acc_statement_book(l.id, jsonb_build_object('account', '320', 'party', v, 'text', 'Satıcının fazla ödeme iadesi')); end if;
          continue;
        end if;
        if l.text like 'TEMİNAT MEKTUBU%' and l.on_day < p_day - 12 then perform acc_statement_book(l.id, jsonb_build_object('account', '780', 'text', 'Teminat mektubu dönem komisyonu')); continue; end if;
        -- two digits changed places in our books: the difference is booked, then both entries make the amount of the bank
        if l.on_day < p_day - 14 then
          select o.* into r from acc_statement_open(c.id, l.on_day - 60) o where o.source_table = 'fin_payments' and abs(o.amount - l.amount) < abs(l.amount) * 0.1 and mod(abs(o.amount - l.amount) * 100, 900) = 0 limit 1;
          if r.id is not null then
            select x.party_id into v from acc_journal_lines x where x.journal_id = r.journal_id and x.party_id is not null limit 1;
            perform acc_statement_note(l.id, 'Bizim kayıtta iki rakam yer değiştirmiş, fark düzeltildi');
            v := demo_feed.je(p_day, 'Düzeltme · ' || r.number || ' · banka tutarı farklı', jsonb_build_array(jsonb_build_object('account', c.account_id, 'amount', l.amount - r.amount), jsonb_build_object('code', '320', 'party', v, 'amount', r.amount - l.amount)));
            select array_agg(x.id) || r.id into ids from acc_journal_lines x where x.journal_id = v and x.account_id = c.account_id;
            perform acc_statement_link(l.id, ids);
          end if;
        end if;
      exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'statements', left(l.text, 60) || ': ' || sqlerrm); end;
    end loop;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.chases(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- Clients who are late: a list by mail, a call, a letter, the lawyer. What they promise is sometimes kept.
declare r record; l acc_chases; o uuid := (select org_id from acc_cash_accounts order by created_at limit 1); k text; k_day int; late int; says text; person text; pr date; n int;
begin
  if core_next_workday(o, p_day) <> p_day then return; end if;
  perform demo_feed.act_as(demo_feed.who('MI-01'));
  -- the money came: what stood open at the lawyer is closed
  update acc_chases c set closed_on = p_day, result = 'Ödeme geldi, dosya kapandı' where c.org_id = o and c.kind in ('dispute', 'legal') and c.closed_on is null and c.on_day < p_day and not exists (select 1 from acc_sales_invoices i where i.party_id = c.party_id and i.status in ('issued', 'paid') and (i.id = c.invoice_id or c.invoice_id is null)
    and coalesce(i.due_date, i.invoice_date + 30) < c.on_day - 30 and i.receivable - coalesce((select sum(q.amount) from acc_receipts q where q.sales_invoice_id = i.id and q.status = 'posted' and q.received_on <= p_day), 0) > 0.5);
  for r in
    with s as (select i.party_id, i.currency, coalesce(i.due_date, i.invoice_date + 30) as due, i.receivable - coalesce((select sum(q.amount) from acc_receipts q where q.sales_invoice_id = i.id and q.status = 'posted' and q.received_on <= p_day), 0) as open from acc_sales_invoices i where i.org_id = o and i.status in ('issued', 'paid') and i.invoice_date <= p_day)
    select p.id, p.name, min(s.due) as oldest, sum(s.open) as owed, min(s.currency) as cur, exists (select 1 from re_deals e where e.party_id = p.id) as rent from s join acc_parties p on p.id = s.party_id where s.open > 0.5 and s.due < p_day group by p.id, p.name loop
    begin
      select * into l from acc_chases c where c.party_id = r.id and c.on_day <= p_day order by c.on_day desc, c.created_at desc limit 1;
      continue when l.promise_on >= p_day or l.on_day > p_day - 2 or exists (select 1 from acc_chases c where c.party_id = r.id and c.kind = 'legal' and c.on_day <= p_day and (c.closed_on is null or c.closed_on > p_day));
      late := p_day - r.oldest; pr := null; k := null;
      person := (array['Leyla Aksoy', 'Murat Sezer', 'Sevgi Korkut', 'Taner Bilgin'])[1 + demo_feed.pct('person' || r.id) % 4];
      if r.name ~* 'volga' then person := 'Irina Petrova'; elsif r.name ~* 'güney|ninova' then person := 'Omar Rashid'; elsif r.name ~* 'gmbh' then person := 'Jonas Keller'; end if;
      if l.promise_on between p_day - 12 and p_day - 1 and not exists (select 1 from acc_receipts q where q.party_id = r.id and q.status = 'posted' and q.received_on between l.on_day and p_day) then
        k := 'call'; says := 'Söz verilen gün para gelmedi, yeni gün istendi.';
        if demo_feed.pct('again' || l.id) < 60 then pr := core_next_workday(o, p_day + 7 + demo_feed.pct('day' || l.id) % 8); end if;
      else
        select t.kind, t.days into k, k_day from (select x.days, x.kind from acc_chase_steps x where x.org_id = o union all select * from (values (3, 'mail'), (15, 'call'), (30, 'letter'), (60, 'legal')) z(days, kind) where not exists (select 1 from acc_chase_steps x where x.org_id = o)) t where t.days <= late - demo_feed.pct(r.id::text || t.days) % 4 order by t.days desc limit 1;
        if k is not null and exists (select 1 from acc_chases c where c.party_id = r.id and c.kind = k and c.on_day between r.oldest + k_day and p_day) then k := case when l.on_day < p_day - 15 then 'call' end; end if;
        if k = 'legal' and not r.rent and late < 90 then k := case when l.on_day < p_day - 12 then 'call' end; end if; -- a public client is not taken to the lawyer after two months
        continue when k is null;
        n := demo_feed.pct('says' || r.id || p_day);
        if k = 'call' and n < 70 then pr := core_next_workday(o, p_day + 6 + n % 10); end if;
        says := case k when 'mail' then 'Açık faturaların listesi ve vade günleri gönderildi.' when 'letter' then 'Sözleşmenin gecikme faizi maddesi hatırlatıldı, 14 gün süre verildi.' when 'legal' then 'İhtarname noterden gönderildi, dosya avukatta.'
          else case when r.rent then 'Kira için nakit sıkışıklığı var, parça parça ödeyecekler.' when pr is null then 'Net gün vermediler, onayın kimde beklediği soruldu.' when n % 3 = 0 then 'Hakediş ödemesi onaydan geçmiş, hazineden çıkması bekleniyor.' when n % 3 = 1 then 'Bütçe onayı gecikmiş, ödeme sonraki haftaya kaldı.' else 'Ödeme emri imzaya gönderilmiş.' end end;
      end if;
      perform acc_chase_add(jsonb_build_object('party', r.id, 'kind', k, 'on', p_day, 'person', case when k <> 'legal' then person end, 'says', says, 'promise_on', pr, 'promise_amount', case when pr is not null then r.owed end, 'currency', case when pr is not null then r.cur end, 'next_on', case when k = 'call' and pr is null then core_next_workday(o, p_day + 5) end));
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'chases', r.name || ': ' || sqlerrm); end;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.finals(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
-- The last account with a subcontractor: papers come in, points are settled, both sides sign, the closing bill goes its usual way.
declare f record; g record; q record; k text; v uuid; o uuid := (select org_id from acc_cash_accounts order by created_at limit 1); a uuid := demo_feed.who('PL-01'); m uuid := demo_feed.who('MI-MD');
begin
  if core_next_workday(o, p_day) <> p_day then return; end if;
  for f in select x.*, b.status as bill, e.status as release from fin_finals x left join hakedis b on b.id = x.bill_id left join hakedis e on e.id = x.release_id where x.closed_on is null order by x.opened_on, x.id loop
    begin
      perform demo_feed.act_as(a);
      select * into g from fin_final_list(f.po_id);
      if f.agreed is null then
        continue when demo_feed.pct('final:' || f.id || p_day) >= 14;
        select y.key into k from unnest(array['measure', 'papers', 'sgk', 'wages', 'site', 'release']) with ordinality y(key, n) where not exists (select 1 from fin_final_marks z where z.final_id = f.id and z.key = y.key) order by y.n limit 1;
        select * into q from fin_final_points z where z.final_id = f.id and z.settled is null order by z.created_at, z.id limit 1;
        if q.id is not null and (k is null or demo_feed.pct(f.id::text || p_day) < 50) then
          perform fin_final_point(jsonb_build_object('final', f.id, 'id', q.id, 'settled', round(q.ours + (q.theirs - q.ours) * 0.4, 0), 'why', 'Ortak ölçüm yapıldı, iki taraf bu tutarda anlaştı'));
        elsif k is not null then perform fin_final_mark(f.id, k, true);
        elsif g.waiting = 0 then
          perform demo_feed.act_as(m);
          perform fin_final_agree(jsonb_build_object('id', f.id, 'agreed', round(g.work + g.extra + coalesce((select sum(z.settled) from fin_final_points z where z.final_id = f.id), 0), 2), 'on', p_day, 'signed_by', coalesce((select x.contact_name from vendors x where x.id = g.vendor_id), g.vendor)));
        end if;
      elsif f.bill_id is null then
        if f.agreed_on < p_day - 2 then
          v := fin_final_bill(f.id, coalesce((select array_agg((c->>'id')::uuid) from jsonb_array_elements(g.claims) c where c->>'currency' = g.currency and (c->>'mine')::boolean), '{}'));
          insert into demo_feed.log(run_day, project_id, table_name, row_id) values (p_day, g.project_id, 'hakedis', v);
        end if;
      elsif f.bill = 'paid' and f.keep_pct > 0 and f.release_id is null then
        if f.defects_until < p_day then v := fin_final_bill(f.id); insert into demo_feed.log(run_day, project_id, table_name, row_id) values (p_day, g.project_id, 'hakedis', v); end if;
      elsif f.bill = 'paid' and (f.keep_pct = 0 or f.release = 'paid') then
        perform demo_feed.act_as(m); perform fin_final_close(f.id);
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, null, 'finals', coalesce(g.number, '') || ': ' || sqlerrm); end;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

-- ── Material: goods that go back, one price request for several sites, material at the subcontractors, concrete against the drawing, fuel ──

-- What several sites buy at the same time, and what the common price request is called.
CREATE OR REPLACE FUNCTION demo_feed.themes()
 RETURNS TABLE(n int, codes text[], title text)
 LANGUAGE sql
 IMMUTABLE
AS $function$
  values (1, array['N7GHYVL', 'EX0JEEG'], 'Ortak alım: yangın dolabı ve vana'), (2, array['YEWH8KH'], 'Ortak alım: yangın kapısı'), (3, array['0G88P8N', 'WL6LYDY'], 'Ortak alım: enerji ve data kablosu'), (4, array['VPNM3VE', 'F9GMWLX', '0TPPWRC'], 'Ortak alım: baret, yelek ve bot'),
    (5, array['3G6FEFF', 'H8H2TDH'], 'Ortak alım: elektrot ve kesme diski'), (6, array['PP193NH', '4HTT9DT'], 'Ortak alım: alçıpan ve boya'), (7, array['KE98VWN'], 'Ortak alım: yangın dedektörü'), (8, array['XC1D66N', 'P975EX0'], 'Ortak alım: emniyet kemeri ve söndürücü') $function$
;

-- Two or three sites of one country need the same material in the same weeks. The buyer lets their requisitions wait for each other and then asks once.
CREATE OR REPLACE FUNCTION demo_feed.common_need(p_day date, p_country text default null, p_theme int default null, p_wait int default null)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare h record; x record; t mr%rowtype; l record; v_mr uuid; v_grp uuid := gen_random_uuid(); v_ask date := p_day + coalesce(p_wait, 7 + demo_feed.pct(p_day || 'bekle') % 4); v_land text := coalesce(p_country, case when demo_feed.pct(p_day || 'ülke') < 65 then 'TR' else 'IQ' end); i int; n int := 0;
begin
  select * into h from demo_feed.themes() y where p_theme is null or y.n = p_theme order by exists (select 1 from rfq q where q.title = y.title and q.created_at > p_day - 60) or exists (select 1 from demo_feed.flow f join mr_lines q on q.mr_id = f.mr_id and q.stock_code = any(y.codes) where f.grp is not null and f.stage in ('mr_approval', 'rfq')), demo_feed.pct(y.n::text || p_day || 'konu'), y.n limit 1;
  for x in select p.id from projects p where p.is_active and p.country = v_land and exists (select 1 from demo_feed.log g where g.project_id = p.id and g.table_name = 'mr' and g.run_day > p_day - 60)
             and exists (select 1 from mr m join mr_lines q on q.mr_id = m.id and not q.deleted and q.qty > 0 and q.stock_code = h.codes[1] where m.project_id = p.id and m.status = 'approved')
            order by demo_feed.pct(p.id::text || p_day || 'ortak'), p.id limit 3 loop
    select m.* into t from mr m join mr_lines q on q.mr_id = m.id and not q.deleted and q.qty > 0 and q.stock_code = h.codes[1] where m.project_id = x.id and m.status = 'approved' order by m.created_at desc, m.id limit 1;
    v_mr := demo_feed.ins(p_day, x.id, 'mr', jsonb_build_object('project_id', x.id, 'org_id', t.org_id, 'division', t.division, 'mr_type', t.mr_type, 'commodity', t.commodity, 'category_code', t.category_code, 'title', t.title, 'wps_code', t.wps_code,
       'budget_item', t.budget_item, 'originator', t.originator, 'status', 'waiting', 'rev', 0, 'ros_date', p_day + 45 + demo_feed.pct(x.id::text || p_day || 'gün') % 20, 'urgency', 'normal'));
    i := 0;
    for l in select distinct on (q.stock_code) q.* from mr_lines q join mr m on m.id = q.mr_id and m.project_id = x.id and m.status = 'approved' where q.stock_code = any(h.codes) and not q.deleted and q.qty > 0 order by q.stock_code, q.created_at desc, q.id loop
      i := i + 1;
      perform demo_feed.ins(p_day, x.id, 'mr_lines', jsonb_build_object('mr_id', v_mr, 'org_id', l.org_id, 'item_no', i, 'rev', 0, 'description', l.description, 'qty', greatest(1, round(l.qty * (40 + demo_feed.pct(v_mr::text || i) / 2) / 100.0)), 'unit', l.unit,
         'material_type', l.material_type, 'item_code', l.item_code, 'stock_code', l.stock_code, 'cost_code', l.cost_code, 'wps_code', coalesce(l.wps_code, t.wps_code), 'standard_ref', l.standard_ref,
         'est_unit_price', coalesce(l.est_unit_price, (select p.unit_price from po_lines p where p.mr_line_id = l.id limit 1), 100), 'currency', coalesce(l.currency, 'TRY'), 'ros_date', (select ros_date from mr where id = v_mr)));
    end loop;
    perform demo_feed.approvals('mr_approvals', 'mr_id', v_mr, t.org_id, array['originator', 'cost_control', 'budget_owner', 'materials_manager']);
    insert into demo_feed.flow(project_id, kind, stage, due, mr_id, grp, ask_on) values (x.id, 'buy', 'mr_approval', p_day + 1 + demo_feed.pct(v_mr::text || 'a') % 2, v_mr, v_grp, v_ask);
    n := n + 1;
  end loop;
  if n < 2 then update demo_feed.flow set grp = null, ask_on = null where grp = v_grp; end if;    -- one site alone goes its usual way
  return v_grp;
end $function$
;

-- The day has come: one price request with the lines of all sites that are approved. False when only one is left: it goes alone.
CREATE OR REPLACE FUNCTION demo_feed.ask_together(p_day date, p_grp uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_lines uuid[]; v_codes text[]; v_sites int; v_mr uuid; v uuid;
begin
  select array_agg(l.id order by l.id), array_agg(distinct l.stock_code), count(distinct m.project_id), (array_agg(m.id order by m.id))[1] into v_lines, v_codes, v_sites, v_mr
    from demo_feed.flow f join mr m on m.id = f.mr_id and m.status = 'approved' join mr_lines l on l.mr_id = m.id and not l.deleted where f.grp = p_grp and f.stage = 'rfq';
  if coalesce(v_sites, 0) < 2 then return false; end if;
  perform demo_feed.act_as(demo_feed.who('SA-0' || 1 + demo_feed.pct(p_grp::text) % 3));
  v := rfq_from_lines(v_lines, coalesce((select y.title from demo_feed.themes() y where y.codes && v_codes order by y.n limit 1), 'Ortak alım'), null);
  perform demo_feed.act_as(null);
  update rfq set number = 'RFQ-' || to_char(p_day, 'YYMMDD') || '-' || right(number, 4), due_date = core_next_workday(org_id, p_day + 5), created_at = p_day + time '07:20' where id = v;
  insert into demo_feed.log(run_day, project_id, table_name, row_id) select p_day, r.project_id, 'rfq', r.id from rfq r where r.id = v;
  insert into rfq_vendors(rfq_id, vendor_id, status, currency, invited_at, org_id)
    select v, y.vendor_id, 'invited', demo_feed.mr_money(v_mr), p_day, m.org_id from mr m cross join lateral (select p.vendor_id, min(case when p.commodity = m.commodity then 0 else 1 end) as rnk from po p join projects j on j.id = p.project_id and j.country = (select country from projects where id = m.project_id)
      where p.org_id = m.org_id and p.vendor_id is not null and coalesce(p.po_type, '') <> 'SC' group by 1 order by 2, demo_feed.pct(p.vendor_id::text || v::text) limit 4) y where m.id = v_mr;
  update demo_feed.flow set stage = 'quotes', due = p_day + 4, rfq_id = v where grp = p_grp and stage = 'rfq';
  return true;
end $function$
;

CREATE OR REPLACE FUNCTION demo_feed.common(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if extract(isodow from p_day) < 6 and demo_feed.pct(p_day || 'ortak ihtiyaç') < 18 and (select count(distinct grp) from demo_feed.flow where grp is not null and stage in ('mr_approval', 'rfq')) < 3 then perform demo_feed.common_need(p_day); end if;
end $function$
;

-- Goods on their invoice turn out to be broken or wrong and go back to the supplier.
CREATE OR REPLACE FUNCTION demo_feed.send_back(p_day date, p_job text default null, p_item text default null, p_qty numeric default null, p_why text default null)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; v uuid; v_no text;
begin
  select i.id, s.warehouse_id, s.location_id, s.here, i.qty, o.vendor_id, o.org_id, p.id as project_id, p.job_no into x
    from (select m.inventory_item_id, m.warehouse_id, m.location_id, sum(m.qty) as here from stock_moves m join stock_docs d on d.id = m.doc_id and d.status = 'approved' where m.location_id is not null group by 1, 2, 3 having sum(m.qty) >= 6) s
      join inventory_items i on i.id = s.inventory_item_id and i.unit_price > 0 and i.unit in ('EA', 'M2') and (p_item is null or i.description = p_item) join po o on o.id = i.po_id join projects p on p.id = o.project_id and p.is_active and (p_job is null or p.job_no = p_job)
      join lateral (select sum(l.qty) as billed, max(b.invoice_date) as on_day from invoice_lines l join invoices b on b.id = l.invoice_id where l.po_line_id = i.po_line_id) b on b.billed >= i.qty and b.on_day between p_day - 75 and p_day
   where not exists (select 1 from stock_moves m join stock_docs d on d.id = m.doc_id and d.doc_type = 'vendor_return' where m.inventory_item_id = i.id)
   order by case when p_item is null then demo_feed.pct(i.id::text || p_day) else 0 end, b.on_day desc, s.here desc, i.id limit 1;
  if x.id is null then return null; end if;
  select 'VR-' || x.job_no || '-' || lpad((coalesce(max(substring(d.number from '(\d+)$')::int), 0) + 1)::text, 5, '0') into v_no from stock_docs d where d.number like 'VR-' || x.job_no || '-%';
  v := demo_feed.ins(p_day, x.project_id, 'stock_docs', jsonb_build_object('doc_type', 'vendor_return', 'number', v_no, 'project_id', x.project_id, 'org_id', x.org_id, 'doc_date', p_day, 'warehouse_id', x.warehouse_id, 'vendor_id', x.vendor_id, 'status', 'approved', 'issued_by', 'Ambar sorumlusu',
     'created_by', demo_feed.who('INS-DP1'), 'notes', coalesce(p_why, (array['Kırık geldi', 'Yanlış model gönderilmiş', 'Boyası bozuk', 'Ölçüsü siparişe uymuyor'])[1 + demo_feed.pct(x.id::text || 'neden') % 4])));
  perform demo_feed.ins(p_day, x.project_id, 'stock_moves', jsonb_build_object('doc_id', v, 'inventory_item_id', x.id, 'warehouse_id', x.warehouse_id, 'location_id', x.location_id, 'org_id', x.org_id,
     'qty', -least(floor(x.here / 2), greatest(1, coalesce(p_qty, round(x.qty * (2 + demo_feed.pct(x.id::text || 'adet') % 4) / 100.0))))));
  return v;
end $function$
;

-- What went back comes once more, on the same order.
CREATE OR REPLACE FUNCTION demo_feed.come_again(p_day date, p_doc uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d stock_docs; v uuid; l record;
begin
  select * into d from stock_docs where id = p_doc;
  v := demo_feed.ins(p_day, d.project_id, 'stock_docs', jsonb_build_object('doc_type', 'receipt', 'number', 'DF-' || to_char(p_day, 'YYMMDD') || '-' || substr(replace(p_doc::text, '-', ''), 1, 6) || '-GR', 'project_id', d.project_id, 'org_id', d.org_id, 'doc_date', p_day, 'warehouse_id', d.warehouse_id,
     'vendor_id', d.vendor_id, 'status', 'waiting', 'created_by', demo_feed.who('INS-DP1'), 'notes', 'İade edilenin yerine gelen'));
  for l in select m.inventory_item_id, m.warehouse_id, m.location_id, least(-m.qty, i.qty - (select coalesce(sum(y.qty), 0) from stock_moves y join stock_docs z on z.id = y.doc_id and z.doc_type in ('receipt', 'vendor_return') and z.status = 'approved' where y.inventory_item_id = i.id)) as qty
             from stock_moves m join inventory_items i on i.id = m.inventory_item_id where m.doc_id = p_doc loop
    if l.qty > 0 then perform demo_feed.ins(p_day, d.project_id, 'stock_moves', jsonb_build_object('doc_id', v, 'inventory_item_id', l.inventory_item_id, 'warehouse_id', l.warehouse_id, 'location_id', l.location_id, 'qty', l.qty, 'org_id', d.org_id)); end if;
  end loop;
  perform demo_feed.approvals('stock_doc_approvals', 'doc_id', v, d.org_id, array['originator', 'warehouse_manager', 'buyer', 'qc_manager']);
  perform demo_feed.sign('stock_doc_approvals', 'doc_id', v, d.project_id, p_day, true);
  update stock_docs set status = 'approved' where id = v;
  return v;
end $function$
;

-- Returns: the buyer asks for the credit note and for new goods, the note comes, accounting takes it off the next payment.
CREATE OR REPLACE FUNCTION demo_feed.goods_back(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o uuid := (select org_id from acc_cash_accounts order by created_at limit 1); r record; k text; v_net numeric; v_part numeric; v_bill uuid; v_buyer uuid; a uuid := demo_feed.who('MI-01'); m uuid := demo_feed.who('MI-MD');
begin
  if core_next_workday(o, p_day) <> p_day then return; end if;
  if demo_feed.pct(p_day || 'iade') < 16 then perform demo_feed.send_back(p_day); end if;
  perform demo_feed.act_as(m);
  for r in select x.* from po_return_list() x where x.on_day between p_day - 200 and p_day - 1 and ((x.closed_on is null and (x.owes or x.credit_id is not null)) or (x.po_open and x.missing > 0 and x.again is distinct from 'no')) order by x.on_day, x.doc_id loop
    begin
      k := r.doc_id::text || p_day; v_buyer := demo_feed.who('SA-0' || 1 + demo_feed.pct(r.doc_id::text || 'alıcı') % 3);
      if r.closed_on is null and r.credit_id is null and r.owes then
        if r.credit_by is null then
          if demo_feed.pct(k || 'iste') < 45 then
            perform demo_feed.act_as(v_buyer);
            perform po_return_save(r.doc_id, jsonb_build_object('credit_by', p_day + 14, 'asked', true) || case when r.po_open and r.missing > 0 then jsonb_build_object('again', case when demo_feed.pct(r.doc_id::text || 'yeni') < 65 then 'yes' else 'no' end, 'again_by', p_day + 25) else '{}' end);
          end if;
        elsif demo_feed.pct(k || 'dekont') < 10 then
          select round(sum(i.over * i.price), 2) into v_net from po_return_items(r.doc_id) i;
          v_part := case when demo_feed.pct(r.doc_id::text || 'eksik') < 15 then 0.95 else 1 end;                    -- some keep a part for the transport
          perform demo_feed.act_as(a);
          perform po_return_credit(r.doc_id, jsonb_build_object('no', 'ALC' || to_char(p_day, 'YYYY') || lpad((demo_feed.pct(k) * 37 + 104)::text, 6, '0'), 'on', p_day, 'net', round(v_net * v_part, 2), 'vat', round((r.owed - v_net) * v_part, 2)));
        elsif r.credit_by < p_day and r.asked < 6 and demo_feed.pct(k || 'sor') < 25 then
          perform demo_feed.act_as(v_buyer); perform po_return_save(r.doc_id, '{"asked": true}');
        end if;
      elsif r.closed_on is null and r.credit_status = 'matched' then
        if r.credit_on < p_day then update invoices set status = 'approved', approved_at = p_day where id = r.credit_id; end if;
      elsif r.closed_on is null and r.credit_status = 'approved' then
        if r.short_why is null and r.value - r.credit > 1 then
          perform demo_feed.act_as(v_buyer); perform po_return_save(r.doc_id, jsonb_build_object('short_why', 'Nakliye payını düştüler, kabul edildi'));
        elsif extract(isodow from p_day) in (2, 5) then
          select v.id into v_bill from v_payables v where v.kind = 'invoice' and v.vendor_id = r.vendor_id and v.currency = r.currency and v.status = 'approved' and v.open_amount > 0 order by v.open_amount >= r.credit_left desc, v.open_amount, v.id limit 1;
          if v_bill is not null or r.credit_on < p_day - 20 then perform demo_feed.act_as(m); perform po_return_settle(r.doc_id, case when v_bill is null then 'refund' else 'payment' end, v_bill, p_day); end if;
        end if;
      end if;
      if r.po_open and r.missing > 0 then
        if r.again is null and not (r.owes and r.credit_by is null) and demo_feed.pct(k || 'karar') < 20 then
          perform demo_feed.act_as(v_buyer);
          perform po_return_save(r.doc_id, case when demo_feed.pct(r.doc_id::text || 'yeni') < 65 then jsonb_build_object('again', 'yes', 'again_by', p_day + 20) else jsonb_build_object('again', 'no', 'note', 'Depoda yeterli var, yenisi istenmedi') end);
        elsif r.again = 'yes' and r.again_by <= p_day + 1 and demo_feed.pct(k || 'geldi') < 16 then
          perform demo_feed.act_as(null); perform demo_feed.come_again(p_day, r.doc_id);
        end if;
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, r.project_id, 'goods_back', r.number || ': ' || sqlerrm); end;
    perform demo_feed.act_as(m);
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

-- Slips get the name of the subcontractor who took the material; once a month what lies at his place is counted together.
CREATE OR REPLACE FUNCTION demo_feed.handed(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o uuid := (select org_id from acc_cash_accounts order by created_at limit 1); s record; h record; w uuid := demo_feed.who('INS-DP1'); v_all numeric; v_left numeric; v_scrap numeric; v_work numeric; k text; n int;
begin
  if core_next_workday(o, p_day) <> p_day then return; end if;
  perform demo_feed.act_as(w);
  for s in select x.* from wh_handed_loose() x where x.on_day < p_day - 3 and demo_feed.pct(x.doc_id::text || p_day || 'kim') < 15 loop perform wh_handed_name(array[s.doc_id], s.po_id); end loop;
  for h in select x.* from wh_handed_list() x where x.closed_on is null and x.last_slip is not null order by x.id loop
    begin
      k := h.id::text || p_day;
      if h.count_id is not null and h.gap_qty > 0 and h.decided is null then
        continue when h.count_on > p_day - 4 or demo_feed.pct(k || 'karar') >= 12;
        if h.gap_qty < h.count_given * 0.02 then perform wh_handed_decide(h.count_id, 'accepted', 'Ölçüm payı içinde kaldı');
        else perform demo_feed.act_as(demo_feed.who('SA-MD')); perform wh_handed_decide(h.count_id, 'charged', 'Birlikte sayıldı, fark hakedişinden düşülecek'); end if;
      elsif h.since > 0 and ((h.count_on is null and demo_feed.pct(k || 'ilk') < 5) or (h.count_on < p_day - 31 and demo_feed.pct(k || 'sayım') < 25)) then
        n := case when h.unit in ('TON', 'M3') then 1 else 0 end; v_all := h.given - h.back;
        v_left := round(greatest(0, h.since) * (18 + demo_feed.pct(k || 'yer') % 20) / 100.0, n); v_scrap := greatest(h.scrap_qty, round(v_all * (4 + demo_feed.pct(k || 'hurda') % 9) / 1000.0, n));
        v_work := greatest(h.work_qty, round((v_all - v_left - v_scrap - greatest(0, case when h.decided is null then 0 else h.gap_qty end) - v_all * (demo_feed.pct(k || 'fark') % 30 - 12) / 1000.0) / (h.per_unit * (1 + h.waste_pct / 100)), n));
        perform wh_handed_count(h.id, jsonb_build_object('on', p_day, 'work', v_work, 'left', v_left, 'scrap', v_scrap, 'with', 'Taşeronun saha şefi'));
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (p_day, h.project_id, 'handed', h.name || ': ' || sqlerrm); end;
    perform demo_feed.act_as(w);
  end loop;
  perform demo_feed.act_as(null);
  -- what was charged comes off his next bill
  for s in select c.id, c.status, c.amount, b.id as bill, b.status as bill_status from vendor_claims c join lateral (select y.id, y.status from hakedis y where y.po_id = c.po_id and y.period_end > c.created_at::date order by y.period_no limit 1) b on true where c.kind = 'material' and c.status in ('open', 'agreed') loop
    if s.status = 'open' and s.bill_status = 'draft' then
      update hakedis set other_deductions = coalesce(other_deductions, 0) + s.amount where id = s.bill; update vendor_claims set status = 'agreed' where id = s.id;
    elsif s.status = 'agreed' and s.bill_status in ('approved', 'paid') then update vendor_claims set status = 'offset' where id = s.id; end if;
  end loop;
end $function$
;

-- What the form of a pour holds: the delivered concrete less a loss that fits the element; one pour in twelve lost more than it may, one in a hundred is short.
CREATE OR REPLACE FUNCTION demo_feed.form_m3(p_id uuid, p_element text, p_came numeric)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select round(p_came / (1 + case when x.k < 1 then -2.4 when x.k < 9 then x.limit_pct + 1.6 + x.f * 4 else x.limit_pct * (0.25 + x.f * 0.65) end / 100), 1)
    from (select demo_feed.pct(p_id::text || 'kayıp') as k, demo_feed.pct(p_id::text || 'oran') / 100.0 as f, case coalesce(p_element, '') when 'grobeton' then 10 when 'peyzaj' then 8 when 'temel' then 5 when 'diger' then 5 else 3 end as limit_pct) x $function$
;
CREATE OR REPLACE FUNCTION demo_feed.pours(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  update concrete_orders c set drawing_m3 = demo_feed.form_m3(c.id, c.element, c.qty_delivered) where c.drawing_m3 is null and c.qty_delivered > 0 and c.pour_date between p_day - 25 and p_day - 1 and demo_feed.pct(c.id::text || p_day || 'çizim') < 40;
  -- the foreman says why more came than the form holds
  update concrete_orders c set gap_why = w.why, gap_note = w.note from (values (0, 'level', 'Döşeme kalın döküldü, mastar kontrolü eksikti'), (1, 'form', 'Kalıp açıldı, kelepçeler sıklaştırıldı'), (2, 'pump', null), (3, 'soil', 'Zemin düzgün değildi, tesviye tekrar yapıldı')) w(n, why, note)
   where c.gap_why is null and c.drawing_m3 is not null and c.pour_date between p_day - 40 and p_day - 4 and c.qty_delivered > c.drawing_m3 * (1 + case coalesce(c.element, '') when 'grobeton' then 0.10 when 'peyzaj' then 0.08 when 'temel' then 0.05 when 'diger' then 0.05 else 0.03 end) + 0.5
     and w.n = case when c.element = 'doseme' then 0 when c.element in ('grobeton', 'peyzaj', 'temel') then 3 else 1 + demo_feed.pct(c.id::text || 'neden') % 2 end and demo_feed.pct(c.id::text || p_day || 'neden') < 10;
end $function$
;

-- Litres a machine gets for its day: the norm of its kind, the driver and the ground. A few burn a third too much until somebody looks; now and then nobody writes the slip.
CREATE OR REPLACE FUNCTION demo_feed.fuel(p_day date, p_asset uuid, p_hours numeric, p_idle numeric)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when demo_feed.pct(p_asset::text || p_day || 'fiş') < 3 then 0 else round(coalesce(a.fuel_lh, n.lh, case a.class_code when 'EXC' then 16 when 'PMP' then 12 when 'TLH' then 6 when 'PLT' then 3 when 'VEH' then 3 when 'LTW' then 1.5 else 0 end) * (coalesce(p_hours, 0) + 0.25 * coalesce(p_idle, 0))
      * (90 + demo_feed.pct(p_asset::text || p_day || 'litre') % 21) / 100.0 * case when demo_feed.pct(a.id::text || 'çok yakar') < 4 then 1.32 else 1 end) end
    from eq_assets a left join eq_fuel_norms n on n.org_id = a.org_id and n.class_code = a.class_code where a.id = p_asset $function$
;
-- The stick goes into every diesel tank once a week; on the motorway some litres are missing and stay missing.
CREATE OR REPLACE FUNCTION demo_feed.dips(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare o uuid := (select org_id from acc_cash_accounts order by created_at limit 1); t record; v_book numeric;
begin
  if core_next_workday(o, (p_day - (extract(isodow from p_day)::int - 1))::date) <> p_day then return; end if;      -- the first working day of the week
  perform demo_feed.act_as(demo_feed.who('INS-DP1'));
  for t in select x.id, x.location_id, x.capacity, p.job_no from liquid_tanks x join warehouses w on w.id = x.warehouse_id join projects p on p.id = w.project_id and p.is_active where x.org_id = o order by p.job_no loop
    continue when demo_feed.pct(t.id::text || p_day || 'unuttu') < 12;
    v_book := eq__tank_book(t.location_id, p_day);
    continue when v_book <= 0;
    perform eq_fuel_dip(t.id, p_day, least(t.capacity, greatest(0, round(v_book - t.capacity * (demo_feed.pct(t.id::text || p_day || 'çubuk') % 7 - 1) / 1000.0 - case when t.job_no = '20003' then 310 else 0 end, -1))));
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

-- ── People around the site ──
-- In the morning meeting the sites write down tomorrow: crews, work, place, machines and permits. One in ten forgets it, some leave it as a draft. The concrete of tomorrow is ordered at the same time.
CREATE OR REPLACE FUNCTION demo_feed.tomorrow(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; c record; m record; d date; h int; k int; f jsonb; v uuid; v_pour jsonb; v_ids uuid[]; v_act uuid; v_job text; v_kind text; v_from time; v_place text; v_risk uuid; n int;
        v_loc text[] := array['A blok', 'B blok', 'Kat 1', 'Kat 2', 'Kat 3', 'Aks C-D / 3-5', 'Açık saha'];
begin
  -- most drafts were sent in the evening after all
  update st_day_plans x set sent_at = (p_day - 1) + time '14:35' + demo_feed.pct(x.id::text) * interval '20 seconds', sent_by = x.created_by where x.day = p_day and x.sent_at is null and demo_feed.pct(x.id::text || 'akşam') < 75;
  if extract(isodow from p_day) = 7 or demo_feed.holiday(p_day) then return; end if;
  select g.d::date into d from generate_series(p_day + 1, p_day + 14, interval '1 day') g(d) where extract(isodow from g.d) < 7 and not demo_feed.holiday(g.d::date) order by 1 limit 1;
  for p in select q.id, q.org_id, q.job_no, r.created_by as who from projects q join lateral (select r.created_by from daily_reports r where r.project_id = q.id and r.report_date between p_day - 5 and p_day order by r.report_date desc limit 1) r on true where q.is_active order by q.job_no loop
    h := demo_feed.pct(p.job_no || d || 'yarın');
    perform demo_feed.act_as(coalesce(p.who, demo_feed.who('INS-SS1')));
    if d > core_today() and demo_feed.pct(p.id::text || d || 'con') < 40 and not exists (select 1 from concrete_orders y where y.project_id = p.id and y.pour_date = d) then
      perform demo_feed.echo(p_day, p.id, 'concrete_orders', 't.project_id = $1', jsonb_build_object('pour_date', d, 'status', 'ordered', 'qty_delivered', null, 'truck_count', null, 'qty_invoiced', 0, 'ticket_nos', null, 'drawing_m3', null, 'left_m3', null, 'gap_why', null, 'gap_note', null));
    end if;
    continue when h >= 90 or exists (select 1 from st_day_plans x where x.project_id = p.id and x.day = d);
    f := st_day_facts(p.id, d); v_pour := f->'pours'->0; n := 0;
    continue when jsonb_array_length(f->'crews') = 0;
    insert into st_day_plans(org_id, project_id, day, note, sent_at, sent_by, created_by, created_at) values (p.org_id, p.id, d,
      case h % 6 when 0 then 'Rüzgâr 50 km/s üstüne çıkarsa kule vinç durur, demir ekibi yerde çalışır.' when 1 then 'Sabah 07:45 kapı önünde toplanıyoruz, sonra herkes kendi yerine geçiyor.' when 2 then 'Öğleden sonra işveren temsilcisi sahayı gezecek, geçiş yolları açık kalsın.' end,
      case when h < 68 then p_day + time '04:32' + h * interval '15 seconds' end, case when h < 68 then coalesce(p.who, demo_feed.who('INS-SS1')) end, coalesce(p.who, demo_feed.who('INS-SS1')), p_day + time '04:05' + h * interval '10 seconds') returning id into v;
    for c in select x.crew, x.trade, x.vendor_id, x.people, x.wps, x.firm from jsonb_to_recordset(f->'crews') as x(crew text, trade text, vendor_id uuid, people int, wps text, firm text) order by x.firm nulls first, x.crew loop
      k := demo_feed.pct(p.job_no || c.crew || d || 'iş'); n := n + 1; v_ids := '{}'; v_from := '08:00';
      select j.name into v_job from st_jobs j where j.project_id = p.id and j.crew = c.crew and j.is_active order by demo_feed.pct(j.id::text || extract(week from d)::text), j.id limit 1;
      v_job := coalesce(v_job, case c.trade when 'operator' then 'Yük indirme ve taşıma' when 'general' then 'Saha düzeni ve malzeme taşıma' when 'welder' then 'Kaynak, boru' when 'concrete' then 'Beton dökümü' else 'Montaj işi' end);
      v_place := case when c.trade = 'operator' then 'Açık saha' when p.job_no in ('20003', '20005', '20009') then v_loc[6 + k % 2] else v_loc[1 + (demo_feed.pct(p.job_no || c.crew || extract(week from d)::text) + case when k < 25 then 1 else 0 end) % 6] end;
      if c.trade = 'concrete' and v_pour is not null then v_job := 'Beton dökümü'; v_place := coalesce(v_pour->>'location', v_place); v_from := case when (v_pour->>'at') < '09:00' then '07:30' else '08:00' end::time; end if;
      select x.id into v_act from jsonb_to_recordset(f->'works') as x(id uuid, wps text, waits jsonb) where x.wps = c.wps and (k > 89 or coalesce(x.waits, 'null') = 'null') order by demo_feed.pct(x.id::text || c.crew), x.id limit 1;
      v_kind := case c.trade when 'welder' then 'hot' when 'formwork' then 'height' when 'operator' then 'lifting' when 'electrician' then case when k < 45 then 'electrical' end when 'fitter' then case when k < 12 then 'confined' end end;
      if c.trade = 'operator' then
        select coalesce(array_agg(y.id), '{}') into v_ids from (select x.id from jsonb_to_recordset(f->'machines') as x(id uuid, fault text, class_code text) where (x.fault is null or k < 14) and x.class_code not in ('VEH') order by (x.fault is not null and k < 14) desc, demo_feed.pct(x.id::text || d), x.id limit 3) y;
      end if;
      insert into st_day_plan_lines(org_id, plan_id, sort, crew, vendor_id, people, work, place, activity_id, from_time, to_time, permit, asset_ids)
        values (p.org_id, v, n, c.crew, c.vendor_id, greatest(2, c.people + k % 5 - 2 + case when k > 93 then ceil(c.people * 0.3)::int else 0 end), v_job, v_place, v_act, v_from, '17:00', v_kind, v_ids);
      -- three of four permits are signed the day before, the others wait for the morning
      if v_kind is not null and d > core_today() and demo_feed.pct(p.job_no || c.crew || d || 'izin') < 74 and not exists (select 1 from work_permits w where w.project_id = p.id and w.permit_type = v_kind and w.valid_from >= d) then
        select w.risk_assessment_id into v_risk from work_permits w where w.project_id = p.id and w.permit_type = v_kind and w.risk_assessment_id is not null order by w.valid_from desc limit 1;
        select w.issuer, w.receiver into m from work_permits w where w.project_id = p.id order by w.valid_from desc, w.id limit 1;
        perform demo_feed.ins(p_day, p.id, 'work_permits', jsonb_build_object('project_id', p.id, 'org_id', p.org_id, 'number', 'DF-' || to_char(d, 'YYMMDD') || '-' || p.job_no || '-WP' || n, 'permit_type', v_kind, 'location', v_place, 'description', v_job,
          'valid_from', d + time '05:00', 'valid_to', d + time '14:00', 'issuer', m.issuer, 'receiver', m.receiver, 'risk_assessment_id', v_risk, 'status', 'open'));
      end if;
    end loop;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;
-- The guard counts who walks in and hands his book over the next morning. The motorway has no gate.
CREATE OR REPLACE FUNCTION demo_feed.gate(p_day date, p_from date DEFAULT NULL::date)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  insert into st_gate_days(org_id, project_id, day, vendor_id, people, created_by, created_at)
  select t.org_id, t.project_id, t.work_date, t.vendor_id, greatest(0, t.n + case when t.vendor_id is null then x.k % 9 - 5 else x.k % 3 - 1 end), demo_feed.who(case when p.job_no in ('20005') then 'ALT-SS1' else 'INS-SS1' end), t.work_date + 1 + time '04:40'
    from (select t.org_id, t.project_id, t.work_date, t.vendor_id, sum(t.headcount)::int as n from timesheets t where t.work_date between coalesce(p_from, p_day - 4) and p_day - 1 group by 1, 2, 3, 4) t
    join projects p on p.id = t.project_id and p.job_no not in ('20003', '20009') cross join lateral (select demo_feed.pct(t.project_id::text || coalesce(t.vendor_id::text, 'biz') || t.work_date) as k) x
   where demo_feed.pct(p.job_no || t.work_date || 'defter') >= 7
  on conflict do nothing
$function$
;
-- What the subcontractors write on their own lists: they send them in the first days of the month, a few days later the two sides agree.
CREATE OR REPLACE FUNCTION demo_feed.firm_lists(p_day date, p_all boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; v_month date := (date_trunc('month', p_day) - interval '1 month')::date; h int; s int; v_ask numeric; v_ok numeric; v_on date; v_why text; v_who text;
begin
  for r in select t.project_id, t.vendor_id, p.job_no, v.name, sum(t.headcount)::int as n from timesheets t join projects p on p.id = t.project_id join vendors v on v.id = t.vendor_id where t.work_date >= v_month and t.work_date < v_month + interval '1 month' group by 1, 2, 3, 4 order by 3, 4 loop
    h := demo_feed.pct(r.job_no || r.name || to_char(v_month, 'YYYYMM') || 'liste'); s := 2 + h % 4; v_on := demo_feed.office_day(p_day, s); v_who := case when r.job_no in ('20003', '20005') then 'ALT-SS1' else 'INS-SS1' end;
    continue when h >= 97;                                                                             -- never sends one
    v_ask := case when h < 58 then r.n when h < 76 then round(r.n * (1.015 + h % 3 / 100.0)) when h < 88 then round(r.n * (1.05 + h % 6 / 100.0)) else round(r.n * 0.985) end;
    if p_day = v_on or p_all and v_on <= p_day then
      perform demo_feed.act_as(demo_feed.who(v_who));
      perform st_claim_save(jsonb_build_object('project', r.project_id, 'vendor', r.vendor_id, 'month', to_char(v_month, 'YYYY-MM'), 'man_days', v_ask, 'ref', to_char(v_month, 'YYMM') || '-' || lpad((h % 40 + 1)::text, 2, '0'))) where not exists (select 1 from st_man_claims x where x.project_id = r.project_id and x.vendor_id = r.vendor_id and x.month = to_char(v_month, 'YYYY-MM'));
      update st_man_claims x set created_at = v_on + time '08:20' where x.project_id = r.project_id and x.vendor_id = r.vendor_id and x.month = to_char(v_month, 'YYYY-MM') and x.created_at::date >= p_day;
    end if;
    v_on := demo_feed.office_day(p_day, s + 3 + h % 4);
    continue when not (p_day = v_on or p_all and v_on <= p_day) or h >= 91 or v_ask > r.n * 1.08 and h % 2 = 0;      -- some months stay open
    v_ok := case when v_ask <= r.n then v_ask when h < 70 then r.n else round((v_ask + r.n) / 2) end;
    v_why := case when v_ok = v_ask then null when v_ok = r.n then 'Kapı defteriyle karşılaştırıldı, puantaj esas alındı' else 'Cumartesi gelen usta sayısı eksik yazılmış, yarısı kabul edildi' end;
    perform demo_feed.act_as(demo_feed.who(case v_who when 'ALT-SS1' then 'ALT-PM1' else 'INS-PM1' end));
    perform st_claim_save(jsonb_build_object('project', x.project_id, 'vendor', x.vendor_id, 'month', x.month, 'man_days', x.man_days, 'ref', x.ref, 'agreed', v_ok, 'why', v_why)) from st_man_claims x where x.project_id = r.project_id and x.vendor_id = r.vendor_id and x.month = to_char(v_month, 'YYYY-MM') and x.agreed is null;
    update st_man_claims x set agreed_at = v_on + time '11:45' where x.project_id = r.project_id and x.vendor_id = r.vendor_id and x.month = to_char(v_month, 'YYYY-MM') and x.agreed_at::date >= p_day;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;
-- The kitchen of the camps: yesterday's plates are counted, tomorrow's are ordered. At noon the people at work eat, in the morning and in the evening whoever sleeps in the camp.
CREATE OR REPLACE FUNCTION demo_feed.meals(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d date;
begin
  update cp_meals m set eaten = greatest(0, round(m.ordered * (0.885 + demo_feed.pct(m.id::text || 'tabak') % 9 / 100.0))::int) where m.eaten is null and m.day < p_day and m.day >= p_day - 10;
  for d in select g.d::date from generate_series(p_day - 1, p_day + 1, interval '1 day') g(d) loop
    insert into cp_meals(org_id, camp_id, day, meal, vendor_id, ordered, eaten)
      select c.org_id, c.id, d, m.meal, b.vendor_id, greatest(5, (ceil(q.n * 1.07 / 5) * 5)::int), case when d < p_day then q.n end
        from cp_camps c join projects p on p.id = c.project_id and p.is_active
        join lateral (select s.vendor_id, count(*)::int as beds from cp_stays s where s.camp_id = c.id and s.arrived_on <= d and (s.left_on is null or s.left_on > d) group by 1) b on b.beds > 2
        left join lateral (select sum(t.headcount)::numeric / nullif(count(distinct t.work_date), 0) as n from timesheets t where t.project_id = c.project_id and t.vendor_id is not distinct from b.vendor_id and t.work_date between d - 7 and d - 1) w on true
        cross join (values ('breakfast', 0.88, 0.62), ('lunch', 0.93, 0.38), ('dinner', 0.90, 0.74)) m(meal, work, off)
        cross join lateral (select extract(isodow from d) = 7 or demo_feed.holiday(d) as free, demo_feed.pct(c.id::text || d || m.meal || coalesce(b.vendor_id::text, 'biz')) as k) x
        -- one firm sends its people from another site to our kitchen as well
        cross join lateral (select greatest(1, round(case when m.meal = 'lunch' and not x.free and w.n is not null then w.n * case when b.vendor_id is null then 0.94 when p.job_no = '20002' and demo_feed.pct(b.vendor_id::text) % 2 = 0 then 1.19 else 0.97 end else b.beds * case when x.free then m.off else m.work end end * (0.98 + x.k % 5 / 100.0)))::int as n) q
       where not exists (select 1 from cp_meals y where y.camp_id = c.id and y.day = d and y.meal = m.meal and y.vendor_id is not distinct from b.vendor_id);
  end loop;
end $function$
;
-- Trainings: whoever came gets the paper on the card the next morning. On Tuesdays each site gives the paper that most people miss a date.
CREATE OR REPLACE FUNCTION demo_feed.trainings(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t record; r record; v_who uuid := demo_feed.who('IK-02'); v_came uuid[]; v uuid;
begin
  perform demo_feed.act_as(v_who);
  for t in select * from hr_trainings where held_on is null and dropped_on is null and day < p_day - demo_feed.pct(id::text) % 2 order by day, id loop
    select array_agg(q.employee_id) into v_came from hr_training_people q where q.training_id = t.id and demo_feed.pct(q.employee_id::text || t.id) < 92;
    if v_came is null then perform hr_training_drop(t.id); else perform hr_training_held(t.id, t.day, v_came); end if;
  end loop;
  if extract(isodow from p_day) = 2 then
    for r in select * from (select s.project_id, s.paper_id, b.name, p.job_no, count(*)::int as n, row_number() over (partition by s.project_id order by count(*) desc, b.name) as k from hr__paper_state((select org_id from hr_employees where user_id = v_who)) s join hr_papers b on b.id = s.paper_id and b.kind = 'training' join projects p on p.id = s.project_id
               where s.booked_on is null and (s.state in ('expired', 'missing') or s.state = 'soon' and s.until <= p_day + 45) group by 1, 2, 3, 4) x where x.k = 1 and x.n >= 3 and demo_feed.pct(x.job_no || p_day || 'eğitim') < 60 order by x.job_no loop
      v := hr_training_save(jsonb_build_object('paper', r.paper_id, 'project', r.project_id, 'day', p_day + 6 + demo_feed.pct(r.job_no || p_day) % 4, 'seats', 25, 'place', 'Şantiye eğitim odası',
        'trainer', case when r.name like 'İSG%' then (select e.first_name || ' ' || e.last_name from hr_employees e where e.user_id = demo_feed.who('ISG-01')) else 'Meslek eğitim merkezi' end,
        'people', (select jsonb_agg(y.employee_id) from (select s.employee_id from hr__paper_state((select org_id from hr_employees where user_id = v_who)) s where s.project_id = r.project_id and s.paper_id = r.paper_id and s.booked_on is null and (s.state in ('expired', 'missing') or s.state = 'soon' and s.until <= p_day + 45) order by s.until nulls first, s.employee_id limit 22) y)));
    end loop;
  end if;
  perform demo_feed.act_as(null);
end $function$
;
-- Journeys home: people come back, a few of them late; tickets are bought four weeks ahead; permits go to the office in time or not quite.
CREATE OR REPLACE FUNCTION demo_feed.rotation(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t record; r record; v_who uuid := demo_feed.who('IK-02'); o uuid; k int; v_out date; v_back date; v_late int; v_cover uuid;
begin
  select org_id into o from hr_employees where user_id = v_who;
  perform demo_feed.act_as(v_who);
  for t in select * from hr_trips where returned_on is null and dropped_on is null and back_on < p_day order by back_on, id loop
    v_late := case when demo_feed.pct(t.id::text || 'geç') < 7 then 2 + demo_feed.pct(t.id::text) % 6 else 0 end;
    if t.back_on + v_late < p_day then perform hr_trip_back(t.id, t.back_on + v_late); end if;
  end loop;
  for t in select * from hr_trips where returned_on is null and dropped_on is null and out_on between p_day and p_day + 30 and (ticket_out is null or ticket_back is null) order by out_on, id loop
    continue when demo_feed.pct(t.id::text || p_day || 'bilet') >= 24;
    perform hr_trip_save(jsonb_build_object('id', t.id, 'out', t.out_on, 'back', t.back_on, 'ticket_out', 'IM' || lpad((demo_feed.pct(t.id::text || 'g') * 97 + 1003)::text, 4, '0'), 'ticket_back', 'IM' || lpad((demo_feed.pct(t.id::text || 'd') * 83 + 1207)::text, 4, '0'), 'cover', t.cover_id, 'note', t.note));
  end loop;
  for r in select x.*, e.title, q.days_home from hr__rotation(o) x join hr_employees e on e.id = x.employee_id join hr_rotations q on q.project_id = x.project_id where x.trip_id is null and x.state in ('over', 'due') and x.due_on <= p_day + 36 order by x.due_on, x.employee_id loop
    k := demo_feed.pct(r.employee_id::text || p_day || 'yol'); continue when k >= case when r.state = 'over' then 9 else 15 end;
    v_out := greatest(p_day + 9 + k % 5, r.due_on + k % 9 - 5); v_out := v_out + case when extract(isodow from v_out) = 7 then 1 else 0 end; v_back := v_out + r.days_home + k % 3;
    select e.id into v_cover from hr_employees e where e.project_id = r.project_id and e.title = r.title and e.id <> r.employee_id and e.exit_completed_at is null and not exists (select 1 from hr_trips y where y.employee_id = e.id and y.returned_on is null and y.dropped_on is null) order by demo_feed.pct(e.id::text || p_day), e.id limit 1;
    perform hr_trip_save(jsonb_build_object('employee', r.employee_id, 'out', v_out, 'back', v_back, 'cover', case when k % 5 < 3 then v_cover end));
  end loop;
  -- permits: the new one arrives, or the papers go to the office
  for t in select q.*, e.project_id from hr_renewals q join hr_employees e on e.id = q.employee_id where q.done_on is null and q.expected_on <= p_day + 3 order by q.expected_on, q.id loop
    continue when demo_feed.pct(t.id::text || p_day || 'geldi') >= 34;
    perform hr_renewal_save(jsonb_build_object('employee', t.employee_id, 'paper', t.paper_id, 'until', p_day + 364, 'ref', t.ref));
  end loop;
  for r in select x.employee_id, x.permit_id, p.country, p.job_no from hr__rotation(o) x join projects p on p.id = x.project_id where x.permit_id is not null and x.asked_on is null and x.permit_until < p_day + 70 order by x.permit_until, x.employee_id loop
    k := demo_feed.pct(r.employee_id::text || p_day || 'izin'); continue when k >= 7;
    perform hr_renewal_save(jsonb_build_object('employee', r.employee_id, 'paper', r.permit_id, 'asked', p_day, 'expected', p_day + 28 + k * 2, 'office', case r.country when 'IQ' then 'Çalışma dairesi, Erbil' when 'RU' then 'Göç idaresi, Kazan' when 'DE' then 'Yabancılar dairesi, Frankfurt' else 'Yabancılar şubesi' end, 'ref', 'DEMO-' || r.job_no || '-' || lpad((demo_feed.pct(r.employee_id::text) * 9 + 101)::text, 4, '0')));
  end loop;
  perform demo_feed.act_as(null);
end $function$
;
-- The severance of the month goes into the books with the last day of the month, on the third working day after it.
CREATE OR REPLACE FUNCTION demo_feed.provision(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v uuid; v_end date := (date_trunc('month', p_day) - interval '1 day')::date;
begin
  if p_day <> demo_feed.office_day(p_day, 3) or exists (select 1 from acc_journals where description = 'Kıdem tazminatı karşılığı' and (entry_date = v_end or status = 'draft')) then return; end if;
  perform demo_feed.act_as(demo_feed.who('MI-01'));
  v := pr_burden_book(v_end);
  update acc_journals set status = 'posted' where id = v;
  perform demo_feed.act_as(null);
end $function$
;
-- Read and understood: people open the document and confirm it, crews sign a list. On Wednesdays the document controller asks for the next method statement that nobody has been asked about.
CREATE OR REPLACE FUNCTION demo_feed.reads(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; d record; v_who uuid := demo_feed.who('MT-03'); v_boss uuid; v_people int; v_crews text[];
begin
  for r in select x.id, x.document_id, x.revision_id, x.user_id, x.due_on from dc_reads x where x.done_at is null and x.user_id is not null and demo_feed.ours(x.user_id) order by x.due_on, x.id loop
    continue when demo_feed.pct(r.id::text || 'unutan') < 6 and p_day < r.due_on + 9 or demo_feed.pct(r.id::text || p_day || 'okudu') >= 27;
    perform demo_feed.act_as(r.user_id);
    insert into dc_doc_events(document_id, revision_id, event, actor, at) values (r.document_id, r.revision_id, 'viewed', r.user_id, now());
    perform dc_read_ok(r.id);
  end loop;
  perform demo_feed.act_as(v_who);
  for r in select x.id, x.crew, c.project_id, v.created_at::date as made, coalesce(v.revision_date, v.created_at::date) as valid_on from dc_reads x join dc_documents c on c.id = x.document_id join dc_revisions v on v.id = x.revision_id where x.done_at is null and x.crew is not null order by x.due_on, x.id loop
    continue when demo_feed.pct(r.id::text || p_day || 'imza') >= 21 or r.valid_on > p_day - 1;
    select sum(t.headcount)::int into v_people from timesheets t where t.project_id = r.project_id and t.crew = r.crew and t.work_date = (select max(y.work_date) from timesheets y where y.project_id = r.project_id and y.work_date < p_day);
    perform dc_read_crew(r.id, greatest(1, coalesce(v_people, 10) - demo_feed.pct(r.id::text) % 3), p_day - 1, case when demo_feed.pct(r.id::text || 'not') < 25 then 'İmza föyü iş başı konuşmasında toplandı' end);
  end loop;
  if extract(isodow from p_day) = 3 then
    select v.id, v.project_id, v.discipline, p.job_no into d from v_en_documents v join projects p on p.id = v.project_id and p.is_active where v.doc_type in ('MS', 'PRC') and v.stage >= 2 and v.site_done >= p_day - 90 and not exists (select 1 from dc_read_rules q where q.document_id = v.id) and exists (select 1 from timesheets t where t.project_id = v.project_id and t.work_date >= p_day - 7) order by demo_feed.pct(v.id::text || 'sıra'), v.id limit 1;
    if d.id is not null then perform demo_feed.ask_readers(p_day, d.id); end if;
  end if;
  perform demo_feed.act_as(null);
end $function$
;
-- The people and crews who work by a method statement, by its discipline.
CREATE OR REPLACE FUNCTION demo_feed.ask_readers(p_day date, p_document uuid, p_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select dc_read_save(jsonb_build_object('document', d.id, 'days', 7, 'note', p_note,
      'users', (select jsonb_agg(demo_feed.who(c)) from unnest(case when p.job_no in ('20003', '20005', '20009') then array['ALT-PM1', 'ALT-SS1', 'KL-01', 'ISG-02', 'TK-01'] else array['INS-PM1', 'INS-SS1', 'KL-02', 'ISG-01', 'TK-02'] end) c),
      'crews', (select jsonb_agg(c.crew order by c.crew) from (select distinct t.crew from timesheets t where t.project_id = d.project_id and t.work_date between p_day - 14 and p_day
          and t.trade = any (case when d.discipline in ('MEC', 'PIP', 'HVAC', 'FPR') then array['fitter', 'welder'] when d.discipline in ('ELE', 'INS') then array['electrician'] else array['formwork', 'rebar', 'concrete'] end)) c)))
    from dc_documents d join projects p on p.id = d.project_id where d.id = p_document
$function$
;

-- ───────────── Management: month-end cost, programme, quality, meters, seats, camps (0169) ─────────────
-- The cost record of a month goes on from the two before it: what a month costs was spent again, and the forecast grows a little where the work is late.
CREATE OR REPLACE FUNCTION demo_feed.month_cost(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; a fin_forecast_snapshots; b fin_forecast_snapshots; t record; g numeric; q int; v_period text := to_char(date_trunc('month', p_day) - interval '1 day', 'YYYY-MM');
begin
  if p_day < demo_feed.office_day(p_day, 1) then return; end if;
  for p in select x.id, x.org_id from projects x where x.is_active and not exists (select 1 from fin_forecast_snapshots f where f.project_id = x.id and f.period >= v_period) order by x.job_no loop
    select * into a from fin_forecast_snapshots f where f.project_id = p.id order by f.period desc limit 1;
    continue when a.id is null;
    select * into b from fin_forecast_snapshots f where f.project_id = p.id and f.period < a.period order by f.period desc limit 1;
    q := demo_feed.pct(p.id::text || v_period || 'gidiş');
    g := case when a.eac > a.revised_budget or exists (select 1 from pl_schedules s join pl_activities c on c.schedule_id = s.id where s.project_id = p.id and c.finish_date > c.bl_finish) then 0.0008 + q * 0.00004 + case when q >= 88 then 0.006 else 0 end else q * 0.00003 - 0.0016 end;
    with old as (select x->>'code' as code, (x->>'act')::numeric as act from jsonb_array_elements(b.data) x),
      n as (select o.ord, o.x->>'code' as code, (o.x->>'rb')::numeric as rb, (o.x->>'pb')::numeric as pb, (o.x->>'pc')::numeric as pc, (o.x->>'act')::numeric as act, (o.x->>'act')::numeric + ((o.x->>'eac')::numeric - (o.x->>'act')::numeric) * coalesce(greatest(0, a.eac - sum((o.x->>'act')::numeric) over ()) / nullif(sum((o.x->>'eac')::numeric - (o.x->>'act')::numeric) over (), 0), 1) as eac, demo_feed.pct(p.id::text || v_period || (o.x->>'code')) as k from jsonb_array_elements(a.data) with ordinality o(x, ord)),
      m as (select n.*, n.act + round(least(greatest(0, n.act - coalesce((select old.act from old where old.code = n.code), n.act * 0.1)) * (0.85 + n.k % 31 / 100.0), greatest(0, n.eac - n.act) * 0.5), 2) as act_new from n),
      z as (select m.*, greatest(m.act_new, round(m.eac * (1 + g * case when m.k < 20 then 3.5 when m.k < 50 then 0.5 else 0.1 end), 2)) as eac_new, least(m.pb, round(m.pc + m.pb * 0.002 * (m.k % 6), 2)) as pc_new from m)
    select jsonb_agg(jsonb_build_object('code', z.code, 'rb', z.rb, 'pb', z.pb, 'pc', z.pc_new, 'act', z.act_new, 'ftc', z.eac_new - z.act_new, 'eac', z.eac_new) order by z.ord) as data,
           sum(z.act_new) as act, sum(z.eac_new) as eac, sum(z.pc_new) / nullif(sum(z.pc), 0) as more into t from z;
    insert into fin_forecast_snapshots(org_id, project_id, period, revised_budget, projected_budget, committed, actual, eac, revenue, data, created_by, created_at)
      values (p.org_id, p.id, v_period, a.revised_budget, a.projected_budget, round(a.committed * coalesce(t.more, 1), 2), t.act, t.eac, a.revenue, t.data, demo_feed.who('PL-02'), p_day + time '17:10');
  end loop;
end $function$
;

-- Once a month the planner brings the programme up to the end of the last month. A late work pushes what stands behind it, sometimes the end of the project.
CREATE OR REPLACE FUNCTION demo_feed.replan(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s record; a record; v_end date := date_trunc('month', p_day)::date - 1; v_days int; q int;
begin
  for s in select distinct on (x.project_id) x.id, x.project_id, x.data_date, exists (select 1 from pl_activities c where c.schedule_id = x.id and c.finish_date > c.bl_finish) as late
             from pl_schedules x join projects p on p.id = x.project_id and p.is_active order by x.project_id, x.created_at loop
    continue when s.data_date is null or s.data_date >= v_end or p_day < demo_feed.office_day(p_day, 4 + demo_feed.pct(s.project_id::text || 'plan') % 4);
    q := demo_feed.pct(s.id::text || v_end || 'kayma'); v_days := case when q < case when s.late then 45 else 12 end then 3 + demo_feed.pct(s.id::text || v_end || 'gün') % 12 else 0 end;
    perform demo_feed.act_as(demo_feed.who('PL-01'));
    if v_days > 0 then
      select c.id, c.finish_date into a from pl_activities c where c.schedule_id = s.id and c.start_date <= p_day + 30 and c.finish_date > p_day and coalesce(c.progress, 0) < 95 order by demo_feed.pct(c.id::text || v_end || 'iş'), c.code limit 1;
      -- every second time the float behind it takes the delay, and the end stays
      update pl_activities c set start_date = case when c.start_date > p_day then c.start_date + v_days else c.start_date end, finish_date = c.finish_date + v_days
       where c.schedule_id = s.id and (c.id = a.id or c.finish_date > a.finish_date and (q % 2 = 0 or c.finish_date < a.finish_date + 100));
    end if;
    update pl_schedules set data_date = v_end where id = s.id;
    perform demo_feed.act_as(null);
  end loop;
end $function$
;

-- Two sentences of the project for the monthly meeting, when its end or its cost moved.
CREATE OR REPLACE FUNCTION demo_feed.words(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; v_days int; v_cost numeric; v_text text; k int;
begin
  for p in select x.id, x.org_id, x.job_no from projects x where x.is_active and not exists (select 1 from rp_words w where w.project_id = x.id and w.written_at > p_day - 12) order by x.job_no loop
    select max(m.new_finish) - max(m.old_finish) into v_days from pl_schedules s join pl_moves m on m.schedule_id = s.id where s.project_id = p.id and m.moved_at between p_day - 4 and p_day + 1 and m.new_finish = (select max(a.finish_date) from pl_activities a where a.schedule_id = s.id);
    select round((f.eac / nullif(o.eac, 0) - 1) * 100, 1) into v_cost from fin_forecast_snapshots f join lateral (select y.eac from fin_forecast_snapshots y where y.project_id = f.project_id and y.period < f.period order by y.period desc limit 1) o on true
     where f.project_id = p.id and f.period = to_char(date_trunc('month', p_day) - interval '1 day', 'YYYY-MM') and f.created_at between p_day - 4 and p_day + 1 and p_day < date_trunc('month', p_day)::date + 14;
    k := demo_feed.pct(p.id::text || p_day || 'söz');
    v_text := case when v_days > 0 then format((array['Bitiş %s gün kaydı. Kritik işte ilerleme yavaş; ikinci ekip gelecek hafta başlıyor.', 'Bitiş %s gün kaydı. Malzeme geç geldi, montaj sırası değiştirildi.', 'Bitiş %s gün kaydı. Hava yüzünden dış işler durdu, iç işler öne alındı.'])[1 + k % 3], v_days)
      when v_cost >= 0.2 then format((array['Maliyet tahmini yüzde %s arttı. Artışın çoğu tek bir iş kaleminden geliyor; taşeron fiyatı yeniden görüşülüyor.', 'Maliyet tahmini yüzde %s arttı. Demir ve beton beklenenden pahalı bağlandı.', 'Maliyet tahmini yüzde %s arttı. Vinç kirası uzadı, ay sonunda yeniden bakacağız.', 'Maliyet tahmini yüzde %s arttı. Bir bölümünü işverenden ek iş olarak istiyoruz.'])[1 + k % 4], replace(v_cost::text, '.', ','))
      when v_cost <= -0.1 then format((array['Maliyet tahmini yüzde %s azaldı. Kalan alımlar bütçenin altında bağlandı.', 'Maliyet tahmini yüzde %s azaldı. İki taşeronla indirim üzerinde anlaşıldı.'])[1 + k % 2], replace(abs(v_cost)::text, '.', ',')) end;
    continue when v_text is null;
    insert into rp_words(org_id, project_id, body, written_by, written_at) values (p.org_id, p.id, v_text, demo_feed.boss(p.job_no), p_day + time '16:40' + k * interval '1 minute');
  end loop;
end $function$
;
-- Who answers for a project in the meeting.
CREATE OR REPLACE FUNCTION demo_feed.boss(p_job text)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$ select demo_feed.who(case when p_job in ('20003', '20005', '20009') then 'ALT-PM1' when p_job in ('20002', '20010') then 'IQ-MD' when p_job in ('20004', '20008') then 'RU-MD' when p_job in ('20007', '20012') then 'DE-MD' else 'INS-PM1' end) $function$
;

-- What is found on the sites: the fault, why it happened, what was done, and which kind of correction that is.
CREATE OR REPLACE FUNCTION demo_feed.faults()
 RETURNS TABLE(n integer, cause text, kind text, title text, why text, fix text, category text, disc text, sev text)
 LANGUAGE sql
 IMMUTABLE
AS $function$ values
  (1, 'WRK-03', 'check', 'Kolon aksı tolerans dışında', 'Kalıp, aks ölçülmeden kapatıldı.', 'Kolon yüzeyi düzeltildi; kalıp kapanmadan önce aks ölçümü forma eklendi.', 'workmanship', 'STR', 'major'),
  (2, 'WRK-01', 'training', 'Betonda soğuk derz oluştu', 'Döküme ara verildi, vibrasyon yetersiz kaldı.', 'Derz açılıp onarıldı; döküm ekibine vibrasyon eğitimi verildi.', 'workmanship', 'STR', 'major'),
  (3, 'DES-03', 'document', 'Duvar eski revizyona göre örüldü', 'Yeni revizyon sahaya ulaşmamış.', 'Duvar söküldü; sahadaki eski paftalar toplandı.', 'design', 'CIV', 'minor'),
  (4, 'MAT-03', 'method', 'Çimento torbaları nem aldı', 'Malzeme açıkta istiflendi.', 'Nem alan torbalar ayrıldı; palet ve örtü düzeni kuruldu.', 'material', 'CIV', 'minor'),
  (5, 'INS-01', 'check', 'Donatı, muayene edilmeden kapatıldı', 'Muayene talebi geç açıldı.', 'Bir yüz açılıp muayene yapıldı; kalıp kapama için imza şartı kondu.', 'method', 'STR', 'major'),
  (6, 'WRK-02', 'talk', 'Boru askı aralıkları projeden fazla', 'Ekip askı tablosuna bakmadan çalıştı.', 'Eksik askılar eklendi; ekiple talimatın üzerinden geçildi.', 'workmanship', 'MEC', 'minor'),
  (7, 'MET-01', 'method', 'Su yalıtımında bindirme boyu yetersiz', 'Yöntem bildirisinde bindirme ölçüsü yoktu.', 'Bindirmeler yenilendi; ölçü yöntem bildirisine eklendi.', 'method', 'CIV', 'major'),
  (8, 'EQP-02', 'check', 'Tork anahtarının kalibrasyon süresi geçmiş', 'Kalibrasyon takvimi izlenmedi.', 'Cıvatalar yeniden sıkıldı; aletin belgesine depodan çıkarken bakılıyor.', 'other', 'MEC', 'minor'),
  (9, 'SUP-02', 'supplier', 'Kabulde uygunsuz malzeme', 'Parti, tedarikçide kontrol edilmeden yola çıkmış.', 'Reddedilen bölüm iade edildi; tedarikçi sevkten önce kontrol raporu gönderecek.', 'material', 'GEN', 'major')
$function$
;

-- Quality reports of the sites: opened by the inspectors, corrected, checked and closed within three weeks. A month later somebody looks whether the fault came again.
CREATE OR REPLACE FUNCTION demo_feed.quality(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare f record; p record; e record; v_who uuid; v_name text; v_no text; v_vendor uuid;
begin
  -- Every working site: about one inspection finding in three days.
  for p in select x.id, x.org_id, x.job_no from projects x where extract(isodow from p_day) < 6 and x.is_active and demo_feed.pct(x.id::text || p_day || 'bulgu') < 33
             and exists (select 1 from timesheets t where t.project_id = x.id and t.work_date between p_day - 7 and p_day) order by x.job_no loop
    select x.* into f from demo_feed.faults() x where x.n < 9 order by demo_feed.pct(p_day::text || p.job_no || x.n || 'hata'), x.n limit 1;
    begin
      select t.vendor_id into v_vendor from timesheets t where t.project_id = p.id and t.work_date between p_day - 7 and p_day and t.vendor_id is not null group by 1 order by demo_feed.pct(t.vendor_id::text || p_day), 1 limit 1;
      v_who := demo_feed.who(case when demo_feed.pct(p_day::text || p.job_no || 'kim') < 50 then 'KL-01' else 'KL-02' end);
      select h.first_name || ' ' || h.last_name into v_name from hr_employees h where h.user_id = v_who;
      select 'NCR-' || p.job_no || '-' || lpad((coalesce(max(substring(c.number from '(\d+)$')::int), 0) + 1)::text, 3, '0') into v_no from ncr c where c.number ~ ('^NCR-' || p.job_no || '-\d+$');
      perform demo_feed.ins(p_day, p.id, 'ncr', jsonb_build_object('project_id', p.id, 'org_id', p.org_id, 'number', v_no, 'title', f.title, 'discipline', f.disc, 'severity', f.sev, 'category', f.category, 'location', (array['A blok', 'B blok', 'Kat 3', 'Aks C-D / 3-5', 'Açık saha', 'Teknik hacim'])[1 + demo_feed.pct(v_no) % 6],
        'vendor_id', v_vendor, 'status', 'open', 'due_date', p_day + 14, 'raised_by', v_name, 'created_by', v_who, 'source', 'inspection', 'description', f.title || '. Ölçüm ve fotoğraflar kayda alındı.'));
    end;
  end loop;
  update ncr n set status = 'action', containment = 'Alan işaretlendi, devam eden imalat durduruldu.', disposition = case when x.n = 9 then 'return_to_vendor' when x.n = 3 then 'scrap' else 'rework' end, disposition_at = p_day + time '11:00', root_cause_code = x.cause, root_cause = x.why, category = coalesce(n.category, x.category)
    from demo_feed.log g, demo_feed.faults() x where g.row_id = n.id and g.table_name = 'ncr' and g.run_day <= p_day - 2 and n.status = 'open' and x.n = coalesce((select y.n from demo_feed.faults() y where y.title = n.title), 9);
  update ncr n set status = 'verify', corrective_action = x.fix, fix_kind = x.kind from demo_feed.log g, demo_feed.faults() x where g.row_id = n.id and g.table_name = 'ncr' and g.run_day <= p_day - 8 - demo_feed.pct(n.id::text) % 5 and n.status = 'action' and n.corrective_action is null and x.n = coalesce((select y.n from demo_feed.faults() y where y.title = n.title), 9);
  update ncr n set status = 'closed', closed_date = p_day, verification = 'Düzeltme sahada yerinde doğrulandı.', verified_by = demo_feed.who('KL-02'), verified_at = p_day + time '10:20', approval_note = 'Kapanış uygun.', approved_at = p_day + time '15:30', approved_by = (select h.first_name || ' ' || h.last_name from hr_employees h where h.position_code = 'KL-MD' limit 1), effectiveness_due = p_day + 30 + demo_feed.pct(n.id::text || 'etki') % 15
    from demo_feed.log g where g.row_id = n.id and g.table_name = 'ncr' and g.run_day <= p_day - 12 - demo_feed.pct(n.id::text) % 9 and n.status = 'verify';

  if extract(isodow from p_day) > 5 then return; end if;
  perform demo_feed.act_as(demo_feed.who('KL-01'));
  -- What should have been looked at long ago (the reports of a past that was filled in later) is written in one go: one by one, each save reads all reports again.
  update ncr n set effectiveness_result = case when q.again > 0 and demo_feed.pct(q.id::text || 'tekrar') < 80 then 'not_effective' else 'effective' end,
         effectiveness_note = case when q.again > 0 and demo_feed.pct(q.id::text || 'tekrar') < 80 then format('Aynı hata %s kez daha görüldü. Ekip değişti, kontrol günlük yapılacak.', q.again)
                                   when q.again > 0 then 'Tekrar eden kayıt başka bir işten; bu noktada hata görülmedi.' else format('Son %s kontrolde aynı hata görülmedi.', 4 + demo_feed.pct(q.id::text) % 8) end,
         effectiveness_checked_at = q.check_on + demo_feed.pct(q.id::text || 'bakış') % 6, effectiveness_by = demo_feed.who('KL-01')
    from qc_effects(p_day - 200) q where q.id = n.id and q.result is null and q.check_on < p_day - 10;
  for e in select q.* from qc_effects(p_day - 200) q where q.result is null and q.check_on <= p_day - demo_feed.pct(q.id::text || 'bakış') % 6 loop
    if e.again > 0 and demo_feed.pct(e.id::text || 'tekrar') < 80 then perform qc_effect_save(array[e.id], 'not_effective', format('Aynı hata %s kez daha görüldü. Ekip değişti, kontrol günlük yapılacak.', e.again), e.fix_kind);
    else perform qc_effect_save(array[e.id], 'effective', case when e.again > 0 then 'Tekrar eden kayıt başka bir işten; bu noktada hata görülmedi.' else format('Son %s kontrolde aynı hata görülmedi.', 4 + demo_feed.pct(e.id::text) % 8) end, e.fix_kind); end if;
  end loop;
  perform demo_feed.act_as(null);
end $function$
;

-- How much of the yearly average a month takes: heating in the north, cooling in the south.
CREATE OR REPLACE FUNCTION demo_feed.season(p_kind text, p_country text, p_day date)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select (case when p_kind = 'water' then array[.85, .85, .9, 1, 1.1, 1.25, 1.35, 1.35, 1.2, 1, .9, .85] when p_kind in ('gas', 'fuel') then array[1.9, 1.7, 1.3, .8, .4, .3, .3, .3, .45, .9, 1.4, 1.8]
    when p_country = 'IQ' then array[.95, .9, .85, .9, 1.05, 1.3, 1.45, 1.45, 1.25, 1, .9, .95] when p_country = 'RU' then array[1.35, 1.3, 1.15, 1, .9, .85, .85, .85, .9, 1.05, 1.2, 1.35] else array[1.15, 1.1, 1, .95, .9, .95, 1.05, 1.05, .95, .95, 1.05, 1.15] end)[extract(month from p_day)::int]::numeric
$function$
;
-- One round through all meters of a site. The meter of the supplier shows what stands behind it and a little that is lost; now and then a water pipe leaks for a month.
CREATE OR REPLACE FUNCTION demo_feed.meter_round(p_project uuid, p_day date, p_who uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare m record; v_use numeric; n int := 0;
begin
  create temp table if not exists round_now(meter_id uuid primary key, at numeric, used numeric) on commit drop;
  delete from round_now;
  -- the meters behind it: what a day took last time, moved to this season
  for m in select x.id, x.kind, p.country, r.on_day as d1, r.goes_on as f1, (r.value - b.goes_on) / (r.on_day - b.on_day) / demo_feed.season(x.kind, p.country, r.on_day - 15) as daily
             from cp_meters x join projects p on p.id = x.project_id
               join lateral (select y.on_day, y.value, coalesce(y.new_from, y.value) as goes_on from cp_readings y where y.meter_id = x.id order by y.on_day desc limit 1) r on r.on_day < p_day
               join lateral (select z.on_day, z.goes_on from (select y.on_day, coalesce(y.new_from, y.value) as goes_on from cp_readings y where y.meter_id = x.id union all select x.start_on, x.start_value) z where z.on_day < r.on_day order by z.on_day desc limit 1) b on true
            where x.project_id = p_project and x.main_id is not null and x.ended_on is null loop
    v_use := round(m.daily * (p_day - m.d1) * demo_feed.season(m.kind, m.country, p_day - 15) * (0.94 + demo_feed.pct(m.id::text || p_day) % 13 / 100.0));
    insert into round_now values (m.id, m.f1, v_use);
  end loop;
  insert into round_now
    select x.id, coalesce(r.goes_on, x.start_value), b.used * (1.025 + demo_feed.pct(x.id::text) % 6 / 100.0 + demo_feed.pct(x.id::text || p_day) % 3 / 100.0 + case when x.kind = 'water' and demo_feed.pct(x.id::text || p_day || 'kaçak') < 4 then 0.28 else 0 end) / x.factor
      from cp_meters x join (select y.main_id, sum(o.used * y.factor) as used from round_now o join cp_meters y on y.id = o.meter_id group by 1) b on b.main_id = x.id
        left join lateral (select coalesce(y.new_from, y.value) as goes_on from cp_readings y where y.meter_id = x.id order by y.on_day desc limit 1) r on true where x.ended_on is null;
  insert into cp_readings(org_id, meter_id, on_day, value, guess, note, created_by, created_at)
    select x.org_id, x.id, p_day, round(a.at + a.used), g.guess, case when g.guess then 'Sayaca ulaşılamadı, tahmin yazıldı.' end, p_who, p_day + time '09:30' from round_now a join cp_meters x on x.id = a.meter_id cross join lateral (select x.main_id is not null and demo_feed.pct(x.id::text || p_day || 'tahmin') < 3 as guess) g on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $function$
;
-- The meters of the sites: a round in the first days of the month, the bill of the supplier a few days later, then the firms are charged.
CREATE OR REPLACE FUNCTION demo_feed.meters(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; m record; f record; v_first date := date_trunc('month', p_day)::date; v_before date := (date_trunc('month', p_day) - interval '1 month')::date; v_who uuid;
begin
  for p in select x.id, x.org_id, x.job_no, x.country, coalesce((select c.manager_id from cp_camps c where c.project_id = x.id and c.is_active order by c.created_at, c.id limit 1), demo_feed.who('IK-02')) as who from projects x where x.is_active and exists (select 1 from cp_meters y where y.project_id = x.id and y.ended_on is null) order by x.job_no loop
    if p_day >= demo_feed.office_day(p_day, 1 + demo_feed.pct(p.id::text || v_first || 'tur') % 5) and not exists (select 1 from cp_readings r join cp_meters y on y.id = r.meter_id where y.project_id = p.id and r.on_day >= v_first) then perform demo_feed.meter_round(p.id, p_day, p.who); end if;
    if p_day >= demo_feed.office_day(p_day, 6) then
      for m in select y.id, y.org_id, y.currency, u.used, b.amount / b.qty as price, b.number from cp_meters y join lateral (select z.used from cp__meter_use(y.org_id, array[v_before]) z where z.meter_id = y.id and z.month = v_before) u on u.used > 0
                 join lateral (select z.* from cp_meter_bills z where z.meter_id = y.id order by z.to_on desc limit 1) b on b.to_on < v_before where y.project_id = p.id and y.main_id is null loop
        insert into cp_meter_bills(org_id, meter_id, from_on, to_on, qty, amount, number, created_by, created_at) values (m.org_id, m.id, v_before, v_first - 1, round(m.used), round(round(m.used) * m.price * case when m.currency = 'TRY' then 1.018 else 1 end, 2), split_part(m.number, '-', 1) || '-' || to_char(v_before, 'YYMM') || '-' || lpad((demo_feed.pct(m.id::text || v_before) * 7 + 11)::text, 3, '0'), p.who, p_day + time '14:05');
      end loop;
    end if;
    if p_day >= demo_feed.office_day(p_day, 8) then
      perform demo_feed.act_as(p.who);
      for f in select z.vendor_id from cp_meter_firms(v_before) z where z.project_id = p.id and z.charge_id is null and z.ready and z.amount > 0 loop perform cp_meter_charge(p.id, f.vendor_id, v_before); end loop;
      perform demo_feed.act_as(null);
    end if;
  end loop;
end $function$
;

-- Subscriptions: once a month the sign-ins of the supplier are read in, people who left give their seats back late, and most renewals are decided in time.
CREATE OR REPLACE FUNCTION demo_feed.seats(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare s record; w record; v_free int;
begin
  if extract(isodow from p_day) > 5 then return; end if;
  update it_sub_people q set back_on = p_day from hr_employees e where e.id = q.employee_id and q.back_on is null and e.end_date < p_day - 14 - demo_feed.pct(q.id::text || 'iade') / 2;
  if p_day = demo_feed.office_day(p_day, 6) then
    update it_sub_people q set last_used = greatest(q.last_used, p_day - 1 - demo_feed.pct(q.id::text || p_day) % 14) from it_subs x, hr_employees e where x.id = q.sub_id and x.used_on is not null and x.ended_on is null and e.id = q.employee_id and q.back_on is null and coalesce(e.end_date, p_day) >= p_day and demo_feed.pct(q.id::text || 'kullanır') >= 12;
    update it_subs x set used_on = p_day - 1 where x.used_on is not null and x.ended_on is null;
  end if;
  -- whoever starts in the head office gets a seat in the packages that everybody there uses
  for s in select x.id, x.org_id, x.seats from it_subs x where x.ended_on is null and x.per = 'seat' and x.seats > 200 loop
    v_free := s.seats - (select count(*) from it_sub_people q where q.sub_id = s.id and q.back_on is null);
    insert into it_sub_people(org_id, sub_id, employee_id, since) select s.org_id, s.id, e.id, p_day from hr_employees e where e.org_id = s.org_id and e.project_id is null and e.start_date between p_day - 10 and p_day and (e.end_date is null or e.end_date > p_day) and not exists (select 1 from it_sub_people q where q.sub_id = s.id and q.employee_id = e.id) order by e.start_date, e.id limit greatest(0, v_free);
  end loop;
  for s in select x.id, x.per, x.seats, x.self_renews, coalesce(x.owner_id, demo_feed.who('BT-MD')) as who from it_subs x where x.ended_on is null and x.next_step is null and x.renews_on - x.notice_days between p_day and p_day + 9 and demo_feed.pct(x.id::text || x.renews_on || 'karar') < 75 loop
    perform demo_feed.act_as(s.who);
    select coalesce(max(c.people - c.gone - c.idle), 0) as used into w from it_sub_counts() c where c.sub_id = s.id;
    if s.per = 'seat' and w.used between 1 and s.seats - 3 then perform it_sub_decide(s.id, 'fewer', ceil(w.used * 1.05)::int, 'Kullanılmayan lisanslar için ödeme yapmayalım.');
    else perform it_sub_decide(s.id, 'keep', null, case when s.per = 'seat' then 'Lisansların çoğu kullanılıyor.' else 'Her gün kullanılıyor.' end); end if;
    perform demo_feed.act_as(null);
  end loop;
end $function$
;

-- Life in the camps: whoever left the company moves out, workers of the firms come and go, the caterer sends his bill, the firms are charged, and old charges are taken off their progress payments.
CREATE OR REPLACE FUNCTION demo_feed.camp_life(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c record; f record; r record; v_first date := date_trunc('month', p_day)::date; v_before date := (date_trunc('month', p_day) - interval '1 month')::date; k int;
begin
  update cp_stays s set left_on = p_day, updated_at = p_day + time '17:00' from hr_employees e where e.id = s.employee_id and s.left_on is null and s.arrived_on is not null and e.end_date < p_day - 2 - demo_feed.pct(s.id::text || 'çıkış') % 6;
  for c in select x.*, p.job_no from cp_camps x join projects p on p.id = x.project_id and p.is_active where x.is_active order by x.id loop
    k := demo_feed.pct(c.id::text || p_day || 'hareket');
    if k < 30 then
      select z.vendor_id into f from cp_firms z where z.camp_id = c.id order by demo_feed.pct(z.vendor_id::text || p_day), z.vendor_id limit 1;
      -- a new name out of two old ones, into the first free bed of the workers' rooms
      insert into cp_stays(org_id, camp_id, room_id, bed, vendor_id, person, from_on, arrived_on, created_by, created_at)
        select c.org_id, c.id, b.room_id, b.bed, f.vendor_id, (select split_part(y.person, ' ', 1) from cp_stays y where y.vendor_id = f.vendor_id order by demo_feed.pct(y.id::text || p_day || 'ad'), y.id limit 1) || ' ' || (select regexp_replace(y.person, '^\S+\s+', '') from cp_stays y where y.vendor_id = f.vendor_id order by demo_feed.pct(y.id::text || p_day || 'soyad'), y.id limit 1), p_day, p_day, c.manager_id, p_day + time '18:15'
          from (select q.id as room_id, g.bed from cp_rooms q, generate_series(1, q.beds) g(bed) where q.camp_id = c.id and q.kind = 'worker' and q.closed is null and not exists (select 1 from cp_stays y where y.room_id = q.id and y.bed = g.bed and y.left_on is null) order by q.code, g.bed limit 1) b
         where (select count(*) from cp_stays y where y.camp_id = c.id and y.vendor_id = f.vendor_id and y.left_on is null) < greatest(12, (select z.beds from cp_firms z where z.camp_id = c.id and z.vendor_id = f.vendor_id));
    elsif k < 55 then
      update cp_stays set left_on = p_day, updated_at = p_day + time '08:00' where id = (select s.id from cp_stays s where s.camp_id = c.id and s.vendor_id is not null and s.left_on is null and s.arrived_on < p_day - 40 order by demo_feed.pct(s.id::text || p_day), s.id limit 1);
    end if;
    if p_day >= demo_feed.office_day(p_day, 5) and not exists (select 1 from cp_bills b where b.camp_id = c.id and b.month = v_before) then
      select sum(q.n) filter (where q.meal = 'breakfast') as b, sum(q.n) filter (where q.meal = 'lunch') as l, sum(q.n) filter (where q.meal = 'dinner') as d, sum(q.n) filter (where q.meal = 'night') as n into r
        from (select y.meal, coalesce(sum(case when c.pay_by = 'ordered' then y.ordered else y.eaten end), 0) as n from cp_meals y where y.camp_id = c.id and y.day >= v_before and y.day < v_first group by 1) q;
      -- one bill in three counts more plates than the kitchen gave out
      if r.l > 0 then insert into cp_bills(camp_id, month, org_id, invoice_no, breakfast, lunch, dinner, night, updated_by, updated_at) values (c.id, v_before, c.org_id, coalesce((select substring(b.invoice_no from '^[A-ZÇĞİÖŞÜ]+') from cp_bills b where b.camp_id = c.id order by b.month desc limit 1), 'YMK') || '-' || to_char(v_before, 'YYMM') || '-' || lpad((demo_feed.pct(c.id::text || v_before) * 3 + 17)::text, 3, '0'),
        r.b, r.l + case when demo_feed.pct(c.id::text || v_before || 'fazla') < 34 then round(r.l * 0.02) else 0 end, r.d, r.n, c.manager_id, p_day + time '13:40'); end if;
    end if;
    if p_day >= demo_feed.office_day(p_day, 7) then
      perform demo_feed.act_as(c.manager_id);
      for f in select z.vendor_id from cp_firms z where z.camp_id = c.id and (z.pays_beds or z.pays_meals) and not exists (select 1 from cp_charges y where y.camp_id = c.id and y.vendor_id = z.vendor_id and y.month = v_before) loop
        begin perform cp_charge(c.id, f.vendor_id, v_before); exception when raise_exception then null; end;                             -- nobody slept or ate there in that month
      end loop;
      perform demo_feed.act_as(null);
    end if;
  end loop;
  update vendor_claims v set status = 'offset', closed_by = demo_feed.who('MI-01') where v.kind in ('camp', 'utility') and v.status in ('open', 'agreed') and v.created_at < p_day - 26 - demo_feed.pct(v.id::text) % 12;
end $function$
;

-- ───────────── Firms answer requests and bid in auctions (0189, 0190) ─────────────
-- Sample firms (vendors.sample) get no e-mail and nobody signs in for them. A desk without a sign-in speaks for each of them, so that talks and bids have a sender.
CREATE OR REPLACE FUNCTION demo_feed.desk(p_vendor uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u uuid := md5('masa' || p_vendor)::uuid; v_org uuid; v_mail text := 'masa-' || left(md5(p_vendor::text), 10) || '@firma.invalid'; v_row jsonb; v_cols text;
begin
  if exists (select 1 from sp_accounts where user_id = u) then return u; end if;
  select org_id into v_org from vendors where id = p_vendor and sample;
  if v_org is null then return null; end if;
  v_row := jsonb_build_object('id', u, 'instance_id', '00000000-0000-0000-0000-000000000000', 'aud', 'authenticated', 'role', 'authenticated', 'email', v_mail, 'email_confirmed_at', now(), 'banned_until', '2999-01-01', 'created_at', now(), 'updated_at', now(),
    'raw_app_meta_data', '{"provider": "email", "providers": ["email"]}'::jsonb, 'raw_user_meta_data', jsonb_build_object('full_name', 'Teklif birimi', 'portal', 'supplier'), 'confirmation_token', '', 'recovery_token', '', 'email_change', '', 'email_change_token_new', '', 'email_change_token_current', '', 'phone_change', '', 'phone_change_token', '', 'reauthentication_token', '');
  select string_agg(quote_ident(a.attname), ',') into v_cols from pg_attribute a where a.attrelid = 'auth.users'::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and v_row ? a.attname;
  execute format('insert into auth.users (%s) select %s from jsonb_populate_record(null::auth.users, $1) on conflict do nothing', v_cols, v_cols) using v_row;
  insert into sp_accounts(org_id, vendor_id, email, name, role, status, user_id, mail_on, joined_at) values (v_org, p_vendor, v_mail, 'Teklif birimi', 'owner', 'active', u, false, now()) on conflict do nothing;
  return u;
end $function$
;

-- How far the invited firms have come. Every moment is drawn from the hash of request and firm, so a second run changes nothing. Only requests the play or the team has opened.
CREATE OR REPLACE FUNCTION demo_feed.invites(p_from date, p_now timestamptz)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n int;
begin
  with a as (
    select v.rfq_id, v.vendor_id, v.status, coalesce(r.buyer, r.created_by) as buyer, v.rfq_id::text || v.vendor_id as k, r.created_at + make_interval(mins => 10 + demo_feed.pct(r.id::text || 'davet') % 50) as sent,
           case when v.status = 'quoted' then (select min(q.created_at) from rfq_quotes q where q.rfq_id = v.rfq_id and q.vendor_id = v.vendor_id) - make_interval(mins => 5 + demo_feed.pct(v.rfq_id::text || v.vendor_id || 'teklif') * 4) end as quoted
      from rfq r join rfq_vendors v on v.rfq_id = r.id join vendors f on f.id = v.vendor_id and f.sample
     where r.created_at >= p_from and r.status in ('open', 'awarded') and demo_feed.ours(r.created_by)),
  b as (select a.*, a.sent + make_interval(mins => 15 + demo_feed.pct(k || 'giriş') * 5, days => case when demo_feed.pct(k || 'ertesi') < 9 then 3 when demo_feed.pct(k || 'ertesi') < 18 then 2 when demo_feed.pct(k || 'ertesi') < 38 then 1 else 0 end) as came from a),
  c as (select b.*, case when b.status <> 'invited' or demo_feed.pct(k || 'uyku') >= 20 then greatest(least(came, quoted - interval '40 minutes'), sent + interval '4 minutes') end as entered from b),      -- one in five of those without a price never came in
  d as (select c.*, case when c.entered is not null then c.entered - interval '2 minutes' when demo_feed.pct(k || 'uyku') >= 7 then c.came end as opened, c.entered + make_interval(mins => 2 + demo_feed.pct(k || 'yanıt') % 35) as said, demo_feed.desk(c.vendor_id) as desk from c where sent <= p_now)
  update rfq_invites i set source = 'list', invited_by = coalesce(i.invited_by, d.buyer), sent_at = d.sent,
         opened_at = case when d.opened <= p_now then d.opened end, entered_at = case when d.entered <= p_now then d.entered end,
         answer = case when d.said <= p_now then case when d.status = 'declined' then 'no' else 'yes' end end, answered_at = case when d.said <= p_now then d.said end, answered_by = case when d.said <= p_now then d.desk end,
         terms_at = case when d.said <= p_now and d.status <> 'declined' then d.said end, terms_by = case when d.said <= p_now and d.status <> 'declined' then d.desk end,
         quoted_at = case when d.quoted is not null then greatest(d.quoted, d.said + interval '5 minutes') end, seen_at = greatest(i.seen_at, case when d.said <= p_now then d.said end, d.quoted)
    from d where d.rfq_id = i.rfq_id and d.vendor_id = i.vendor_id and (i.sent_at is null or (i.opened_at is null and d.opened <= p_now) or (i.entered_at is null and d.entered <= p_now) or (i.answered_at is null and d.said <= p_now) or (i.quoted_at is null and d.quoted is not null));
  get diagnostics n = row_count;
  return n;
end $function$
;

-- A question of a firm and the answer of the buyer, on about one request in three.
CREATE OR REPLACE FUNCTION demo_feed.talks(p_from date, p_now timestamptz)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare x record; k int; at1 timestamptz; at2 timestamptz; v_ask text[] := array[
    'Merhaba, eşdeğer marka teklif edebilir miyiz? Teknik föyünü ekleriz.', 'Teslim yeri şantiye mi, merkez ambar mı?', 'Kısmi sevkiyatla ilk parti üç haftada çıkar. Uygun mudur?', 'Ödeme vadesi fatura tarihinden mi başlıyor?',
    'Fiyatlara test ve sertifika bedeli dahil mi?', 'Miktar artarsa birim fiyat aynı mı kalsın?', 'Ambalaj deniz taşımasına uygun mu olacak?', 'Teklifimizi bugün gün sonunda göndereceğiz.'];
  v_answer text[] := array['Merhaba, edebilirsiniz. Teknik föyü ve sertifikayı teklifle birlikte gönderin lütfen.', 'Şantiye teslim. Boşaltma bize ait.', 'Uygundur. İlk partinin tarihini teklife yazın lütfen.', 'Evet, fatura tarihinden başlıyor.',
    'Dahil verin lütfen. Malzeme sertifikası da istiyoruz.', 'Yüzde on artışa kadar aynı kalacak şekilde verin lütfen.', 'Karayolu ambalajı yeterli. Yağmurdan koruyun lütfen.', 'Teşekkürler, bekliyoruz.'];
begin
  for x in select r.id, r.org_id, coalesce(r.buyer, r.created_by) as buyer, i.vendor_id, i.answered_at from rfq r
             join lateral (select z.vendor_id, z.answered_at from rfq_invites z join vendors f on f.id = z.vendor_id and f.sample where z.rfq_id = r.id and z.answer = 'yes' order by demo_feed.pct(r.id::text || z.vendor_id || 'soru'), z.vendor_id limit 1) i on true
            where r.created_at >= p_from and demo_feed.ours(r.created_by) and demo_feed.pct(r.id::text || 'sohbet') < 35 and i.answered_at < p_now - interval '3 hours' and not exists (select 1 from rfq_messages m where m.rfq_id = r.id and m.kind = 'chat') loop
    k := 1 + demo_feed.pct(x.id::text || 'konu') % array_length(v_ask, 1); at1 := x.answered_at + make_interval(mins => 6 + demo_feed.pct(x.id::text || 'a') % 40); at2 := at1 + make_interval(mins => 9 + demo_feed.pct(x.id::text || 'b') % 80);
    insert into rfq_messages(rfq_id, vendor_id, org_id, kind, body, visibility, author, created_at) values (x.id, x.vendor_id, x.org_id, 'chat', v_ask[k], 'vendor', demo_feed.desk(x.vendor_id), at1), (x.id, x.vendor_id, x.org_id, 'chat', v_answer[k], 'vendor', x.buyer, at2);
    insert into rfq_reads(rfq_id, vendor_id, user_id, org_id, read_at) values (x.id, x.vendor_id, x.buyer, x.org_id, at2), (x.id, x.vendor_id, demo_feed.desk(x.vendor_id), x.org_id, at2 + interval '12 minutes') on conflict (rfq_id, vendor_id, user_id) do update set read_at = excluded.read_at;
  end loop;
end $function$
;

-- What a sample firm asks for one line: near the estimate of the requisition, else the last price of the material, else a made-up one.
CREATE OR REPLACE FUNCTION demo_feed.price_of(p_line uuid, p_vendor uuid)
 RETURNS numeric
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select round(coalesce(nullif(m.est_unit_price, 0), (select p.unit_price from po_lines p join po o on o.id = p.po_id where p.stock_code = l.stock_code and p.unit_price > 0 order by o.created_at desc limit 1), 40 + demo_feed.pct(l.description) * 9)
               * (88 + demo_feed.pct(p_vendor::text || l.id) % 25) / 100.0, 2)
    from rfq_lines l left join mr_lines m on m.id = l.mr_line_id where l.id = p_line $function$
;

-- An auction for a request whose sample firms have all quoted in one currency. Null: the request does not fit.
-- Who won how much of every line in the auction that decided a request (of one requisition, if given).
CREATE OR REPLACE FUNCTION demo_feed.auction_won(p_rfq uuid, p_mr uuid)
 RETURNS TABLE(rfq_line_id uuid, vendor_id uuid, qty numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select l.id, coalesce(s.vendor_id, i.winner_id), coalesce(s.qty, l.qty) from (select a.id from rfq_auctions a where a.rfq_id = p_rfq and a.status = 'ended' and a.given_up_at is null and a.kind <> 'sale' order by a.no desc limit 1) a
    join rfq_auction_items i on i.auction_id = a.id and i.winner_id is not null join rfq_auction_lines al on al.item_id = i.id join rfq_lines l on l.id = al.rfq_line_id
    left join rfq_auction_shares s on s.item_id = i.id left join mr_lines m on m.id = l.mr_line_id where p_mr is null or m.mr_id = p_mr $function$
;

CREATE OR REPLACE FUNCTION demo_feed.auction_new(p_rfq uuid, p_start timestamptz, p_kind text DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r rfq; n int; cur text; lo numeric; hi numeric; est numeric; k text; e text; v_id uuid; v_by uuid; v_boss uuid; v_made timestamptz; i rfq_auction_items; past boolean := p_start < now();
begin
  select * into r from rfq where id = p_rfq;
  select count(*), min(v.currency), min(rfq_vendor_total(v.rfq_id, v.vendor_id)), max(rfq_vendor_total(v.rfq_id, v.vendor_id)) into n, cur, lo, hi from rfq_vendors v where v.rfq_id = p_rfq and v.status = 'quoted' and v.quote_total > 0;
  if n < 3 or exists (select 1 from rfq_auctions where rfq_id = p_rfq) or exists (select 1 from rfq_vendors v join vendors f on f.id = v.vendor_id where v.rfq_id = p_rfq and v.status = 'quoted' and (v.currency is distinct from cur or not f.sample))
     or exists (select 1 from rfq_lines l join rfq_vendors v on v.rfq_id = l.rfq_id and v.status = 'quoted' where l.rfq_id = p_rfq and not exists (select 1 from rfq_quotes q where q.rfq_line_id = l.id and q.vendor_id = v.vendor_id and q.unit_price > 0)) then return null; end if;
  k := coalesce(p_kind, (array['english_rank', 'english_rank', 'english_rank', 'english_rank', 'english_rank', 'english_rank', 'english_price', 'english_price', 'english_price', 'traffic_light', 'traffic_light', 'traffic_light', 'english_beat', 'english_beat', 'dutch', 'dutch', 'japanese', 'japanese', 'sealed', 'vickrey'])[1 + demo_feed.pct(p_rfq::text || 'tür') % 20]);
  e := rfq_auction_engine(k); v_by := coalesce(r.buyer, r.created_by); v_boss := demo_feed.holder('procurement_manager', r.project_id, p_rfq::text);
  v_made := case when past then p_start - interval '100 minutes' else now() end;
  select sum(m.est_unit_price * l.qty) into est from rfq_lines l join mr_lines m on m.id = l.mr_line_id and m.currency = cur where l.rfq_id = p_rfq;
  insert into rfq_auctions(org_id, rfq_id, no, number, kind, status, manager, currency, starts_at, duration_s, ends_at, step, interval_s, level, asked_at, asked_by, approved_at, approved_by, created_by, created_at)
    values (r.org_id, p_rfq, 1, r.number || '-A1', k, 'scheduled', v_by, cur, p_start, 2700, p_start + interval '45 minutes', 0.5, case when e in ('japanese', 'brazil') then 120 else 60 end,
            case when k in ('yankee', 'brazil', 'package') then 0 when k = 'sale' then 5 else case k when 'english_price' then 5 when 'english_beat' then 5 when 'traffic_light' then 1 when 'sealed' then 0 when 'vickrey' then 0 else 2 end end, v_made, v_by, v_made + interval '10 minutes', v_boss, v_by, v_made) returning id into v_id;
  update rfq_auctions set scope = case when k in ('yankee', 'brazil', 'package', 'sale') then 'line' else 'total' end, proxies = k not in ('criteria', 'sale'),
         criteria = case when k = 'criteria' then '{"pay": {"ref": 60, "pct": 1, "cap": 120}, "lead": {"ref": 21, "pct": 1, "cap": 7}}'::jsonb end where id = v_id;
  if k in ('yankee', 'brazil', 'package', 'sale') then
    -- every line has its own price: for one unit where firms share the quantity, for the whole line otherwise
    insert into rfq_auction_items(org_id, auction_id, no, name, start_price, step, limit_price, target)
      select r.org_id, v_id, row_number() over (order by l.item_no, l.id), left(l.description, 300), case k when 'yankee' then round(q.lo * 0.85, 4) when 'brazil' then round(q.lo, 4) when 'sale' then round(q.lo * l.qty * 0.95) end,
             case k when 'yankee' then greatest(round(q.lo * 0.01, 4), 0.0001) when 'brazil' then greatest(round(q.lo * 0.02, 4), 0.0001) end, case k when 'yankee' then round(q.lo, 4) when 'brazil' then round(q.lo * 0.74, 4) end, case k when 'sale' then round(q.hi * l.qty * 1.05) end
        from rfq_lines l cross join lateral (select min(z.unit_price) as lo, max(z.unit_price) as hi from (select distinct on (x.vendor_id) x.unit_price from rfq_quotes x where x.rfq_line_id = l.id and x.unit_price > 0 order by x.vendor_id, x.round desc) z) q where l.rfq_id = p_rfq;
    insert into rfq_auction_lines(auction_id, rfq_line_id, item_id, org_id) select v_id, x.id, i2.id, r.org_id from (select l.id, row_number() over (order by l.item_no, l.id) as no from rfq_lines l where l.rfq_id = p_rfq) x join rfq_auction_items i2 on i2.auction_id = v_id and i2.no = x.no;
  else
  insert into rfq_auction_items(org_id, auction_id, no, name, start_price, step, limit_price, target)
    values (r.org_id, v_id, 1, left(coalesce(r.title, r.number), 300), case e when 'dutch' then round(lo * 0.8) when 'japanese' then round(hi) end, case e when 'dutch' then greatest(round(lo / 200, 2), 0.01) when 'japanese' then greatest(round(hi / 100, 2), 0.01) end,
            case e when 'dutch' then round(lo) when 'japanese' then round(hi * 0.7) end, round(coalesce(case when est between lo * 0.5 and hi * 1.5 then est end, lo) * 0.96, 2)) returning * into i;
  insert into rfq_auction_lines(auction_id, rfq_line_id, item_id, org_id) select v_id, l.id, i.id, r.org_id from rfq_lines l where l.rfq_id = p_rfq;
  end if;
  insert into rfq_auction_firms(auction_id, vendor_id, org_id, accepted_at, accepted_by)
    select v_id, v.vendor_id, r.org_id, case when past then v_made + make_interval(mins => 14 + demo_feed.pct(v_id::text || v.vendor_id) % 60) end, case when past then demo_feed.desk(v.vendor_id) end from rfq_vendors v where v.rfq_id = p_rfq and v.status = 'quoted';
  if e <> 'english' and e <> 'sealed' then update rfq_auctions set ends_at = p_start + make_interval(secs => interval_s * (select max(rfq_auction_steps(e, z)) + (e in ('dutch', 'yankee'))::int from rfq_auction_items z where z.auction_id = v_id)) where id = v_id; end if;
  insert into rfq_auction_log(org_id, auction_id, at, what, vendor_id, user_id, data)
    select r.org_id, v_id, v_made, 'created', null::uuid, v_by, '{}'::jsonb union all select r.org_id, v_id, v_made, 'asked', null, v_by, '{}' union all select r.org_id, v_id, v_made + interval '10 minutes', 'scheduled', null, v_boss, jsonb_build_object('starts_at', p_start)
    union all select r.org_id, v_id, f.accepted_at, 'joined', f.vendor_id, f.accepted_by, '{}' from rfq_auction_firms f where f.auction_id = v_id and f.accepted_at is not null order by 3;
  update rfq_invites x set sent_at = coalesce(x.sent_at, r.created_at + interval '20 minutes'), answer = 'yes', answered_at = coalesce(x.answered_at, v_made - interval '1 day') from rfq_auction_firms f where f.auction_id = v_id and x.rfq_id = p_rfq and x.vendor_id = f.vendor_id;
  return v_id;
end $function$
;

-- Plays an auction whose hour has passed: the prices get the moments of that day, the result is recorded by the program itself. p_winner with p_units: the order is known already, the others stay above it.
CREATE OR REPLACE FUNCTION demo_feed.auction_past(p_auction uuid, p_winner uuid DEFAULT NULL, p_units jsonb DEFAULT NULL)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a rfq_auctions; i rfq_auction_items; e text; b record; w record; amt numeric; v_end timestamptz; v_ext int := 0; v_id bigint; n int; rr int; st numeric; goal numeric;
begin
  select * into a from rfq_auctions where id = p_auction; select * into i from rfq_auction_items where auction_id = a.id order by no limit 1; e := rfq_auction_engine(a.kind); v_end := a.ends_at;
  update rfq_auction_firms set currency = a.currency, rate = 1 where auction_id = a.id;
  insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, at)
    select a.org_id, a.id, i.id, f.vendor_id, 0, p.amount, p.amount, p.units, 'start', a.starts_at from rfq_auction_firms f cross join lateral rfq_start_price(i.id, f.vendor_id) p where f.auction_id = a.id and p.amount > 0 order by f.vendor_id;
  insert into rfq_auction_log(org_id, auction_id, at, what) values (a.org_id, a.id, a.starts_at, 'started');
  update rfq_auctions set status = 'live', manager = null, created_by = null, approved_by = null where id = a.id;                       -- nobody is told about the past
  if p_units is not null then select round(sum((p_units->>l.id::text)::numeric * l.qty), 2) into goal from rfq_lines l where l.rfq_id = a.rfq_id; end if;
  -- how low every firm goes: 4 to 14 % below its first price
  select x.vendor_id, coalesce(goal, x.low) as low, x.amount into w from (select s.vendor_id, s.amount, round(s.amount * (96 - demo_feed.pct(a.id::text || s.vendor_id || 'taban') % 11) / 100.0, 2) as low from rfq_standing(a.id) s where s.item_id = i.id) x
   where p_winner is null or x.vendor_id = p_winner order by x.low limit 1;
  if e in ('english', 'sealed') then
    for b in with f as (select s.vendor_id, s.amount as first, s.vendor_id = w.vendor_id as wins, case when s.vendor_id = w.vendor_id then w.low else greatest(round(s.amount * (96 - demo_feed.pct(a.id::text || s.vendor_id || 'taban') % 11) / 100.0), round(w.low * (1003 + demo_feed.pct(a.id::text || s.vendor_id || 'fark') % 35) / 1000.0)) end as low from rfq_standing(a.id) s where s.item_id = i.id),
             g as (select f.*, case when e = 'sealed' then 1 else least(greatest(floor((1 - f.low / f.first) * 75), 1), 7)::int end as n from f where f.low < f.first),
             h as (select g.*, j, case when g.wins and j = g.n and e = 'english' then a.duration_s - 35 - demo_feed.pct(a.id::text || 'son') * 3 else 40 + (a.duration_s - 420) * (j - 0.9 + demo_feed.pct(a.id::text || g.vendor_id || j) / 125.0) / g.n end as sec from g, generate_series(1, g.n) j)
             select h.*, a.starts_at + make_interval(secs => sec) as at from h order by sec, vendor_id loop
      amt := case when b.j = b.n then b.low else round(b.first * power(b.low / b.first, b.j::numeric / b.n), case when b.first > 50000 then -1 else 0 end) end;
      insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, at)
        values (a.org_id, a.id, i.id, b.vendor_id, 1, amt, amt, case when b.wins and b.j = b.n and p_units is not null then p_units else rfq_units(i.id, b.vendor_id, amt) end, 'firm', demo_feed.desk(b.vendor_id), b.at);
      if e = 'english' and v_end - b.at <= a.ext_window_s * interval '1 second' and v_ext < a.ext_max then
        v_end := v_end + a.ext_s * interval '1 second'; v_ext := v_ext + 1;
        insert into rfq_auction_log(org_id, auction_id, at, what, data) values (a.org_id, a.id, b.at, 'extended', jsonb_build_object('seconds', a.ext_s, 'no', v_ext));
      end if;
    end loop;
  elsif e = 'dutch' then
    n := 14 + demo_feed.pct(a.id::text || 'adım') % 14; st := greatest(round(w.low / 200, 2), 0.01);
    update rfq_auction_items set start_price = w.low - n * st, step = st, limit_price = w.low - n * st + st * greatest(ceil((w.amount - w.low) / st) + n, n + 1) where id = i.id returning * into i;
    v_end := a.starts_at + make_interval(secs => n * a.interval_s + 9 + demo_feed.pct(a.id::text || 'an') % 40);
    insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, at) values (a.org_id, a.id, i.id, w.vendor_id, n, w.low, w.low, coalesce(p_units, rfq_units(i.id, w.vendor_id, w.low)), 'firm', demo_feed.desk(w.vendor_id), v_end) returning id into v_id;
    update rfq_auction_items set winner_id = w.vendor_id, win_bid = v_id, win_score = w.low, closed_at = v_end where id = i.id;
    insert into rfq_auction_log(org_id, auction_id, at, what, vendor_id, item_id) values (a.org_id, a.id, v_end, 'won', w.vendor_id, i.id);
  else
    n := 15 + demo_feed.pct(a.id::text || 'tur') % 8; st := greatest(round(w.low / 100, 2), 0.01);                                      -- the last round, which only the winner confirms
    update rfq_auction_items set start_price = w.low + (n - 1) * st, step = st, limit_price = greatest(w.low - 9 * st, st) where id = i.id returning * into i;
    for b in select f.vendor_id, f.upto, j, a.starts_at + make_interval(secs => (j - 1) * a.interval_s + 4 + demo_feed.pct(a.id::text || f.vendor_id || j) % 90) as at
               from (select s.vendor_id, case when s.vendor_id = w.vendor_id then n else greatest(1, n - 1 - 3 * (row_number() over (partition by s.vendor_id = w.vendor_id order by demo_feed.pct(a.id::text || s.vendor_id), s.vendor_id) - 1))::int end as upto from rfq_standing(a.id) s where s.item_id = i.id) f, generate_series(1, f.upto) j order by 4, 1 loop
      amt := i.start_price - (b.j - 1) * st;
      insert into rfq_bids(org_id, auction_id, item_id, vendor_id, stage, amount, score, units, made_by, user_id, at)
        values (a.org_id, a.id, i.id, b.vendor_id, b.j, amt, amt, case when b.j = n and p_units is not null then p_units else rfq_units(i.id, b.vendor_id, amt) end, 'firm', demo_feed.desk(b.vendor_id), b.at);
    end loop;
    v_end := a.starts_at + make_interval(secs => n * a.interval_s);
  end if;
  update rfq_auctions set ends_at = case when e in ('english', 'sealed') then v_end else starts_at + make_interval(secs => interval_s * (rfq_auction_steps(e, i) + (e = 'dutch')::int)) end, ext_count = v_ext where id = a.id;
  perform rfq_auction_settle(a.id);
  update rfq_auctions set ended_at = v_end, manager = a.manager, created_by = a.created_by, approved_by = a.approved_by where id = a.id returning result_round into rr;
  update rfq_auction_items set closed_at = v_end where auction_id = a.id;
  update rfq_auction_log set at = v_end where auction_id = a.id and what = 'ended';
  update rfq_rounds set opened_at = v_end, opened_by = a.manager where rfq_id = a.rfq_id and round_no = rr;
  update rfq_quotes set created_at = v_end where rfq_id = a.rfq_id and round = rr;
  update rfq_invites x set seen_at = greatest(x.seen_at, v_end) from rfq_auction_firms f where f.auction_id = a.id and x.rfq_id = a.rfq_id and x.vendor_id = f.vendor_id;
end $function$
;

-- About three requests in ten that fit go on as an auction on the next working day, at most five a day.
CREATE OR REPLACE FUNCTION demo_feed.auction_plan(p_day date, p_rfq uuid)
 RETURNS date
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d date := p_day + 1; n int; t timestamptz; a uuid; k text;
begin
  if demo_feed.pct(p_rfq::text || 'ihale') >= 30 then return null; end if;
  while extract(isodow from d) > 5 or demo_feed.holiday(d) loop d := d + 1; end loop;
  select count(*) into n from rfq_auctions x where x.starts_at >= d::timestamp at time zone 'Europe/Istanbul' and x.starts_at < (d + 1)::timestamp at time zone 'Europe/Istanbul' and x.status <> 'cancelled' and x.kind <> 'sale' and demo_feed.ours(x.created_by);
  if n >= 5 then return null; end if;
  t := (d + (array['10:00', '11:15', '13:30', '14:45', '16:00'])[n + 1]::time) at time zone 'Europe/Istanbul';
  -- two of the five are of a kind for special cases, the one that was not used for the longest time. They are played minute by minute, never afterwards.
  if t > now() and n in (1, 3) then
    select z.kind into k from (values ('yankee'), ('package'), ('brazil'), ('criteria')) z(kind) cross join (select count(*) as lines, min(l.qty) as least from rfq_lines l where l.rfq_id = p_rfq) q
     where case when z.kind in ('yankee', 'brazil') then q.lines between 1 and 4 and q.least >= 10 when z.kind = 'package' then q.lines between 2 and 12 else true end
     order by (select max(x.starts_at) from rfq_auctions x where x.kind = z.kind and demo_feed.ours(x.created_by)) nulls first, z.kind limit 1;
  end if;
  a := demo_feed.auction_new(p_rfq, t, k);
  if a is null then return null; end if;
  if t + interval '2 hours' < now() then perform demo_feed.auction_past(a); end if;                                                     -- a day that is played later
  return d;
end $function$
;

-- The line of every firm after an auction: who was chosen, and why the others were not.
CREATE OR REPLACE FUNCTION demo_feed.auction_award(p_rfq uuid, p_at timestamptz)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public', 'pg_temp'
AS $function$
  insert into rfq_awards(rfq_line_id, vendor_id, qty, org_id) select w.rfq_line_id, w.vendor_id, w.qty, r.org_id from demo_feed.auction_won(p_rfq, null) w join rfq_lines r on r.id = w.rfq_line_id on conflict do nothing;
  insert into rfq_award_decisions(rfq_id, vendor_id, org_id, outcome, reason_code, reason_text, decided_by, decided_at)
    select a.rfq_id, f.vendor_id, a.org_id, case when w.won then 'selected' else 'not_selected' end, case when w.won then 'lowest_compliant' else 'higher_price' end, case when a.kind = 'criteria' then case when w.won then 'Fiyat ve şartlar birlikte en iyi teklif, teknik olarak uygun.' else 'Fiyat ve şartlar birlikte başka bir teklif daha iyi çıktı.' end when w.won then 'İhaledeki en iyi fiyat, teknik olarak uygun.' else 'İhalede başka bir firma daha iyi fiyat verdi.' end, a.manager, p_at
      from rfq_auctions a join rfq_auction_firms f on f.auction_id = a.id cross join lateral (select exists (select 1 from rfq_auction_items i where i.auction_id = a.id and i.winner_id = f.vendor_id) or exists (select 1 from rfq_auction_shares i where i.auction_id = a.id and i.vendor_id = f.vendor_id) as won) w where a.rfq_id = p_rfq and a.status = 'ended' and a.given_up_at is null on conflict do nothing;
  update rfq set results_sent_at = coalesce(results_sent_at, p_at) where id = p_rfq $function$
;

-- A part of a quantity in per cent, in whole units where the quantity is whole.
CREATE OR REPLACE FUNCTION demo_feed.part_of(p_need numeric, p_pct numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
AS $function$ select least(p_need, case when p_need = trunc(p_need) then ceil(p_need * p_pct / 100) else round(p_need * p_pct / 100, 2) end) $function$
;

-- The scrap of a site is sold by auction, one sale a week: asked on a Monday, the firms offer by Wednesday, they raise each other on Thursday, and the result is in the scrap register the day after.
CREATE OR REPLACE FUNCTION demo_feed.scrap_auction(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p record; x record; v_id uuid; v_by uuid; l record; a uuid; d date := p_day + 1;
begin
  -- what has ended goes into the register
  for x in select z.id, z.rfq_id, r.buyer, z.ended_at from rfq_auctions z join rfq r on r.id = z.rfq_id and r.status = 'open' where z.kind = 'sale' and z.status = 'ended' and z.given_up_at is null and r.number like 'HS-%' and demo_feed.ours(r.created_by) loop
    if exists (select 1 from rfq_auction_items where auction_id = x.id and winner_id is not null) then perform demo_feed.act_as(x.buyer); perform rfq_sale_record(x.id); perform demo_feed.act_as(null); end if;
    update rfq set status = 'awarded', results_sent_at = coalesce(results_sent_at, now()) where id = x.rfq_id;
  end loop;
  if p_day < (now() at time zone 'Europe/Istanbul')::date then return; end if;                                                          -- never for days that are played later: nobody would bid
  -- offers in, auction on the next working day
  for x in select r.id from rfq r where r.status = 'open' and r.number like 'HS-%' and demo_feed.ours(r.created_by) and r.created_at < p_day - 1 and not exists (select 1 from rfq_auctions z where z.rfq_id = r.id) loop
    insert into rfq_quotes(rfq_id, rfq_line_id, vendor_id, unit_price, currency, lead_days, compliant, round, org_id, created_at)
      select x.id, q.id, v.vendor_id, round(case when q.description like '%bakır%' then 228000 when q.description like '%profil%' then 15800 else 14900 end * (90 + demo_feed.pct(v.vendor_id::text || q.id) % 16) / 100.0), 'TRY', 5, true, 1, q.org_id, p_day + time '05:10' from rfq_lines q join rfq_vendors v on v.rfq_id = q.rfq_id where q.rfq_id = x.id on conflict do nothing;
    update rfq_vendors v set status = 'quoted', currency = 'TRY', lead_days = 5, quote_total = (select round(sum(q.unit_price * y.qty), 2) from rfq_quotes q join rfq_lines y on y.id = q.rfq_line_id where q.rfq_id = x.id and q.vendor_id = v.vendor_id) where v.rfq_id = x.id;
    while extract(isodow from d) > 5 or demo_feed.holiday(d) loop d := d + 1; end loop;
    a := demo_feed.auction_new(x.id, (d + time '15:30') at time zone 'Europe/Istanbul', 'sale');
  end loop;
  if extract(isodow from p_day) <> 1 then return; end if;
  select j.id, j.org_id, j.name into p from projects j where j.is_active and demo_feed.holder('procurement_manager', j.id, j.id::text) is not null order by (select max(r.created_at) from rfq r where r.project_id = j.id and r.number like 'HS-%') nulls first, j.job_no limit 1;
  select r.created_by into v_by from rfq r where r.project_id = p.id and demo_feed.ours(r.created_by) order by r.created_at desc limit 1;
  if p.id is null or v_by is null then return; end if;
  if (select count(*) from vendors v where v.org_id = p.org_id and v.sample and v.status in ('approved', 'active') and v.name ~* 'hurda|geri dön|metal|çelik|demir') < 3 then return; end if;
  v_id := demo_feed.ins(p_day, p.id, 'rfq', jsonb_build_object('project_id', p.id, 'org_id', p.org_id, 'number', 'HS-' || to_char(p_day, 'YYMMDD'), 'title', 'Şantiye hurdası satışı', 'status', 'open', 'due_date', p_day + 2, 'buyer', v_by, 'created_by', v_by, 'currency', 'TRY'));
  for l in select * from (values (1, 'Hurda inşaat demiri', 18 + demo_feed.pct(v_id::text || 'demir') % 40), (2, 'Hurda profil ve sac', 8 + demo_feed.pct(v_id::text || 'sac') % 22), (3, 'Hurda bakır kablo', 1 + demo_feed.pct(v_id::text || 'kablo') % 4)) z(no, name, qty) loop
    perform demo_feed.ins(p_day, p.id, 'rfq_lines', jsonb_build_object('rfq_id', v_id, 'item_no', l.no, 'description', l.name, 'qty', l.qty, 'unit', 't', 'org_id', p.org_id));
  end loop;
  insert into rfq_vendors(rfq_id, vendor_id, status, currency, invited_at, org_id)
    select v_id, v.id, 'invited', 'TRY', p_day, p.org_id from vendors v where v.org_id = p.org_id and v.sample and v.status in ('approved', 'active') and v.name ~* 'hurda|geri dön|metal|çelik|demir' order by demo_feed.pct(v.id::text || v_id), v.id limit 5;
end $function$
;

-- One look of one sample firm at one item of a running auction. True: it gave a price.
CREATE OR REPLACE FUNCTION demo_feed.bid_one(p_item uuid, p_vendor uuid, p_tick text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a rfq_auctions; i rfq_auction_items; f rfq_auction_firms; e text; k text := p_item::text || p_vendor; fac numeric; need numeric; q numeric; had numeric; tm jsonb; v_first numeric; low numeric; amt numeric; own record; lead numeric; t record; c record; left_s numeric; o jsonb; h int := demo_feed.pct(p_item::text || p_vendor || 'taban');
begin
  select * into i from rfq_auction_items where id = p_item; select * into a from rfq_auctions where id = i.auction_id; select * into f from rfq_auction_firms where auction_id = a.id and vendor_id = p_vendor;
  e := rfq_auction_engine(a.kind); fac := f.rate * f.weight; left_s := extract(epoch from a.ends_at - now());
  select b.amount into v_first from rfq_bids b where b.item_id = i.id and b.vendor_id = p_vendor and b.stage = 0 limit 1;
  v_first := coalesce(v_first, (select sum(demo_feed.price_of(l.id, p_vendor) * l.qty) from rfq_auction_lines al join rfq_lines l on l.id = al.rfq_line_id where al.item_id = i.id) / case when a.currency = 'TRY' then 1 else fac end);
  if e in ('yankee', 'brazil') then
    -- how far the firm can go for one unit, and how much of the quantity it has
    select * into c from rfq_auction_clock(a) z where z.item_id = i.id; need := rfq_qty_need(i.id);
    low := least(v_first * fac / need * (88 + h % 9) / 100.0, case e when 'yankee' then i.limit_price * (87 + h % 12) else i.start_price * (80 + h % 18) end / 100.0);
    if c.over then return false; end if;
    if e = 'yankee' then
      select coalesce(sum(b.qty), 0) into had from rfq_bids b where b.item_id = i.id and b.vendor_id = p_vendor and b.qty is not null;
      if c.price < low or demo_feed.pct(k || p_tick) >= (case when had > 0 then 12 else 45 end) then return false; end if;
      q := least(demo_feed.part_of(need, 30 + demo_feed.pct(k || 'pay') % 45), need - rfq_qty_taken(a, i, 0));
    else
      if exists (select 1 from rfq_qty_bids(i.id, c.k) b where b.vendor_id = p_vendor) or c.price < low then return false; end if;
      if c.k > 1 then select b.qty into had from rfq_qty_bids(i.id, c.k - 1) b where b.vendor_id = p_vendor; if had is null then return false; end if; end if;
      q := least(demo_feed.part_of(need, (50 + demo_feed.pct(k || 'pay') % 51) * case when c.price < low * 1.04 then 0.5 when c.price < low * 1.08 then 0.8 else 1 end), had);      -- less and less as the price falls
    end if;
    if coalesce(q, 0) <= 0 then return false; end if;
    perform demo_feed.act_as(demo_feed.desk(p_vendor));
    o := sp_bid(i.id, null, null, true, case e when 'yankee' then round(c.price / fac, 4) else c.k end, null, q);
    perform demo_feed.act_as(null);
    return o->>'state' = 'ok';
  elsif a.kind = 'sale' then
    -- the firm buys: it goes up to 4 to 20 % above its first price
    select * into own from rfq_standing(a.id) s where s.item_id = i.id and s.vendor_id = p_vendor; select * into t from rfq_next_top(a, i, f);
    if own.place = 1 or demo_feed.pct(k || p_tick) >= (case when left_s < 300 then 30 when left_s > a.duration_s - 240 then 20 else 6 end) then return false; end if;
    amt := ceil(t.top * (1 + demo_feed.pct(k || p_tick || 'b') % 12 / 1000.0));
    if amt > greatest(coalesce(v_first, 0), coalesce(i.start_price, 0) / fac) * (104 + h % 17) / 100.0 then return false; end if;
    perform demo_feed.act_as(demo_feed.desk(p_vendor)); o := sp_bid(i.id, amt, null, true); perform demo_feed.act_as(null);
    return o->>'state' = 'ok';
  elsif e in ('dutch', 'japanese') then
    select * into c from rfq_auction_clock(a) z where z.item_id = i.id;
    if c.over or c.price / fac < v_first * (case e when 'dutch' then 88 + h % 9 else 84 + h % 10 end) / 100.0 then return false; end if;
    if e = 'japanese' and (select coalesce(max(b.stage), 0) from rfq_bids b where b.item_id = i.id and b.vendor_id = p_vendor) >= c.k then return false; end if;
  elsif e = 'sealed' then
    if exists (select 1 from rfq_bids b where b.item_id = i.id and b.vendor_id = p_vendor and b.stage = a.round) or (left_s > 150 and demo_feed.pct(k || p_tick) >= 9) then return false; end if;
    select s.amount into own from rfq_standing(a.id, a.round - 1) s where s.item_id = i.id and s.vendor_id = p_vendor;
    amt := coalesce(own.amount, v_first) * (1 - (10 + demo_feed.pct(k || a.round) % 45) / 1000.0);
  else
    select s.amount, s.place into own from rfq_standing(a.id) s where s.item_id = i.id and s.vendor_id = p_vendor;
    low := v_first * (96 - h % 12) / 100.0;
    -- busy at the start and in the last minutes; the firm that leads waits
    if own.place = 1 or coalesce(own.amount, v_first) <= low or demo_feed.pct(k || p_tick) >= (case when left_s < 300 then 30 when left_s > a.duration_s - 240 then 20 else 6 end) then return false; end if;
    select min(s.score) / fac into lead from rfq_standing(a.id) s where s.item_id = i.id;
    amt := case when a.kind in ('english_price', 'english_beat') and lead is not null then lead * (1 - greatest(case a.step_kind when 'pct' then a.step else 0 end, 0.3 + demo_feed.pct(k || p_tick || 'b') % 9 / 10.0) / 100) else coalesce(own.amount, v_first) * (1 - (7 + demo_feed.pct(k || p_tick || 'b') % 17) / 1000.0) end;
    amt := greatest(amt, low);
  end if;
  if amt is not null then
    select * into t from rfq_next_top(a, i, f);
    if a.kind = 'criteria' then
      -- now and then better terms instead of a lower price: 15 more days to pay, or a week less to deliver
      tm := rfq_terms_clean(a, coalesce((select b.terms from rfq_standing(a.id) s join rfq_bids b on b.id = s.bid_id where s.item_id = i.id and s.vendor_id = p_vendor), rfq_terms_first(a, p_vendor)));
      if tm ? 'pay' and h % 2 = 0 and demo_feed.pct(k || p_tick || 'vade') < 35 and (tm->>'pay')::int < (a.criteria->'pay'->>'cap')::int then tm := tm || jsonb_build_object('pay', (tm->>'pay')::int + 15);
      elsif tm ? 'lead' and h % 2 = 1 and demo_feed.pct(k || p_tick || 'termin') < 35 and (tm->>'lead')::int - 7 >= (a.criteria->'lead'->>'cap')::int then tm := tm || jsonb_build_object('lead', (tm->>'lead')::int - 7); end if;
      t.top := trunc(t.top / rfq_terms_factor(a.criteria, tm), 2);
    end if;
    amt := trunc(least(amt, t.top), case when amt > 50000 then -1 when amt > 2000 then 0 else 2 end);
    if amt < low * 0.999 or amt <= 0 then return false; end if;                                                                          -- it would have to go below what it can do
  end if;
  perform demo_feed.act_as(demo_feed.desk(p_vendor));
  o := sp_bid(i.id, amt, null, true, null, tm);
  -- its last single price is in: two firms in three add a price for everything together
  if a.kind = 'package' and demo_feed.pct(a.id::text || p_vendor || 'paket') < 66 and not exists (select 1 from rfq_auction_items z where z.auction_id = a.id and not exists (select 1 from rfq_bids b where b.item_id = z.id and b.vendor_id = p_vendor and b.stage = a.round)) then
    perform sp_package(a.id, (select array_agg(s.item_id) from rfq_standing(a.id) s where s.vendor_id = p_vendor), (select round(sum(s.amount) * (960 - demo_feed.pct(a.id::text || p_vendor || 'indirim') % 90) / 1000.0, 2) from rfq_standing(a.id) s where s.vendor_id = p_vendor), true);
  end if;
  perform demo_feed.act_as(null);
  return o->>'state' = 'ok';
end $function$
;

-- What the sample firms do at this moment: they accept the rules of planned auctions, bid in the running ones, and answer the requests a person has sent them through the site.
CREATE OR REPLACE FUNCTION demo_feed.bid()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a rfq_auctions; i record; f record; n int := 0; m numeric; k text; v_tick text := to_char(now(), 'YYMMDDHH24MI') || floor(extract(second from clock_timestamp()) / 20); v_day date := (now() at time zone 'Europe/Istanbul')::date;
begin
  for f in select x.auction_id, x.vendor_id from rfq_auctions z join rfq_auction_firms x on x.auction_id = z.id and x.accepted_at is null and x.state = 'in' join vendors v on v.id = x.vendor_id and v.sample
            where z.status in ('scheduled', 'live') and (z.approved_at < now() - make_interval(mins => 1 + demo_feed.pct(x.auction_id::text || x.vendor_id) % 15) or z.starts_at < now() + interval '40 seconds') loop
    begin perform demo_feed.act_as(demo_feed.desk(f.vendor_id)); perform sp_auction_accept(f.auction_id, true);
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (v_day, null, 'auction rules', sqlerrm); end;
  end loop;
  perform demo_feed.act_as(null);
  for a in select * from rfq_auctions z where z.status in ('scheduled', 'live') and z.starts_at <= now() and z.paused_at is null order by z.starts_at, z.id loop
    perform rfq_auction_tick(a.id);
    select * into a from rfq_auctions where id = a.id;
    continue when a.status <> 'live' or rfq_auction_phase(a) <> 'live';
    update rfq_invites v set seen_at = now() from rfq_auction_firms x join vendors y on y.id = x.vendor_id and y.sample where x.auction_id = a.id and x.state = 'in' and v.rfq_id = a.rfq_id and v.vendor_id = x.vendor_id;
    for i in select id from rfq_auction_items where auction_id = a.id and closed_at is null order by no loop
      for f in select x.vendor_id from rfq_auction_firms x join vendors y on y.id = x.vendor_id and y.sample where x.auction_id = a.id and x.state = 'in' and x.accepted_at is not null order by demo_feed.pct(x.vendor_id::text || v_tick), x.vendor_id loop
        begin if demo_feed.bid_one(i.id, f.vendor_id, v_tick) then n := n + 1; exit when a.kind = 'dutch'; end if;
        exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (v_day, null, 'auction bid', sqlerrm); end;
      end loop;
    end loop;
  end loop;
  perform demo_feed.act_as(null);
  -- A request opened by a person: the firms come in within a quarter of an hour, accept, and send their price within the hour. A new price round is answered as well.
  for f in select r.id, w.vendor_id, w.sent_at, w.entered_at, w.answer, greatest(w.sent_at, coalesce((select max(z.opened_at) from rfq_rounds z where z.rfq_id = r.id), w.sent_at)) as since, rfq_owes(r.id, w.vendor_id) as owes, r.currency, r.tbe_required
             from rfq r join rfq_invites w on w.rfq_id = r.id and w.sent_at > now() - interval '20 days' and w.answer is distinct from 'no' join vendors v on v.id = w.vendor_id and v.sample
            where r.status = 'open' and not demo_feed.ours(r.created_by) and coalesce(rfq_closes(r.id), 'infinity') > now() and rfq_hold(r.id) is null loop
    k := f.id::text || f.vendor_id; m := extract(epoch from now() - f.since) / 60;
    begin
      if f.entered_at is null then
        if m >= 1 + demo_feed.pct(k || 'giriş') % 13 then perform demo_feed.act_as(demo_feed.desk(f.vendor_id)); perform sp_here(f.id); end if;
      elsif f.answer is null then
        if m >= 3 + demo_feed.pct(k || 'yanıt') % 16 then perform demo_feed.act_as(demo_feed.desk(f.vendor_id)); perform sp_answer(f.id, 'yes', true); end if;
      elsif f.owes and m >= 6 + demo_feed.pct(k || f.since || 'teklif') % 48 then
        perform demo_feed.act_as(demo_feed.desk(f.vendor_id));
        perform sp_quote(f.id, (select jsonb_build_object('currency', coalesce(f.currency, max(y.currency), 'TRY'), 'lead_days', 10 + demo_feed.pct(k || 'gün') % 35, 'payment_terms', 'Fatura tarihinden 60 gün', 'validity_date', v_day + 45,
          'lines', jsonb_agg(jsonb_build_object('id', l.id, 'price', greatest(round(coalesce((select q.unit_price * (98 - demo_feed.pct(k || f.since) % 4) / 100.0 from rfq_quotes q where q.rfq_line_id = l.id and q.vendor_id = f.vendor_id and q.unit_price > 0 order by q.round desc limit 1), demo_feed.price_of(l.id, f.vendor_id)), 2), 0.01), 'compliant', true) order by l.item_no))
          from rfq_lines l left join mr_lines y on y.id = l.mr_line_id where l.rfq_id = f.id), true);
      end if;
    exception when others then insert into demo_feed.errors(run_day, project_id, table_name, message) values (v_day, null, 'firm answers', sqlerrm); end;
    perform demo_feed.act_as(null);
  end loop;
  if extract(minute from now())::int % 10 = 0 then perform demo_feed.invites(v_day - 10, now()); perform demo_feed.talks(v_day - 10, now()); end if;
  return n;
end $function$
;
-- Once a day for the days that are played later; on the running day the clock below does it every ten minutes.
CREATE OR REPLACE FUNCTION demo_feed.bidders(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  perform demo_feed.invites(p_day - 30, least(now(), (p_day + 1)::timestamp at time zone 'Europe/Istanbul'));
  perform demo_feed.talks(p_day - 10, least(now(), (p_day + 1)::timestamp at time zone 'Europe/Istanbul'));
  if extract(isodow from p_day) < 6 and not demo_feed.holiday(p_day) then perform demo_feed.scrap_auction(p_day); end if;
end $function$
;
-- Every minute, and three times a minute while an auction runs. Each look is a transaction of its own, so nobody waits for the firms.
CREATE OR REPLACE PROCEDURE demo_feed.bidding()
 LANGUAGE plpgsql
AS $procedure$
begin
  for i in 1 .. 3 loop
    perform demo_feed.bid(); commit;
    exit when i = 3 or not exists (select 1 from public.rfq_auctions where status = 'live' and paused_at is null);
    perform pg_sleep(18);
  end loop;
end $procedure$
;

-- Schedule: 05:00 UTC = 08:00 Turkey. Stop with: select cron.unschedule('demo-daily-feed');
create extension if not exists pg_cron;
-- A day of requisitions of up to 45 lines took 567 seconds on 2026-12-29, far over the two minutes the database allows a call.
select cron.schedule('demo-daily-feed', '0 5 * * *', $$set statement_timeout = '20min'; select demo_feed.step()$$);
-- the vehicles report every hour
select cron.schedule('demo-vehicle-signal', '37 * * * *', 'select demo_feed.pings()');
-- the team's routine cards, during the working day
select cron.schedule('demo-routines', '52 5-17 * * *', 'select demo_feed.routines()');
-- the sample firms: answers, and prices in the auctions of the day
select cron.schedule('demo-bidding', '* * * * *', 'call demo_feed.bidding()');
