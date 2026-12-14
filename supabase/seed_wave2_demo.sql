-- Wave 2 demo data: fills inputs so the new supply-chain screens show numbers on the demo projects
-- 10001 "Örnek karma kullanım projesi (demo)" and 10002 "Örnek rafineri genişleme EPC (demo)".
-- Idempotent and additive: only INSERTs with fixed ids / natural-key guards; nothing is updated or deleted.
-- Run in the Supabase SQL editor (no auth.uid()): created_by / owner columns are set to the demo org admin.
-- All names are fictitious ("Örnek …").

begin;

-- Demo org admin (creator of the demo POs) and the demo projects.
drop table if exists _w2;
create temp table _w2 on commit drop as
select p1.id as p1, p2.id as p2, p1.org_id as org, 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid as admin
from projects p1 join projects p2 on p2.job_no = '10002' and p2.org_id = p1.org_id
where p1.job_no = '10001';

-- 1. Earned value (/app/cost/earned-value) ------------------------------------------------------
-- Actual cost for two cost codes that had none (approved direct costs).
insert into fin_direct_costs (project_id, number, cost_date, dc_type, wps_code, cost_type, description, amount, currency, status, created_by, approved_by, approved_at, org_id)
select w.p1, v.number, v.d::date, 'EXPENSE', v.wps, v.ct, v.descr, v.amt, 'TRY', 'approved', w.admin, w.admin, now(), w.org
from _w2 w, (values
  ('DC-DEMO-W2-001', '2026-11-30', '03.01', 'MAT', 'Örnek kalıp ve iskele gideri (demo)', 10200000::numeric),
  ('DC-DEMO-W2-002', '2026-11-30', '01',    'OVH', 'Örnek şantiye genel giderleri (demo)', 3600000::numeric)
) v(number, d, wps, ct, descr, amt)
on conflict (project_id, number) do nothing;

-- % complete and planned months per cost code (BAC from budget_lines).
-- CPI: 06.01 ≈ 0.73 and 01 ≈ 0.88 (over-running), 03.01 ≈ 1.09 and 06.02 ≈ 1.23 (healthy).
insert into fin_forecast (project_id, wps_code, method, pct_complete, curve, start_month, end_month, note, updated_by, org_id)
select w.p1, v.wps, 'auto', v.pct, v.curve, v.s, v.e, 'Demo (wave 2)', w.admin, w.org
from _w2 w, (values
  ('01',    15::numeric, 'linear', '2026-07', '2028-06'),
  ('03.01', 25::numeric, 'front',  '2026-09', '2027-06'),
  ('03.02',  5::numeric, 'bell',   '2026-11', '2027-12'),
  ('05.02',  0::numeric, 'linear', '2027-03', '2027-10'),
  ('06.01', 10::numeric, 'linear', '2026-10', '2027-09'),
  ('06.02', 12::numeric, 'bell',   '2026-10', '2027-10'),
  ('07.01',  0::numeric, 'back',   '2027-04', '2028-03'),
  ('07.02',  0::numeric, 'linear', '2027-09', '2028-05')
) v(wps, pct, curve, s, e)
on conflict (project_id, wps_code) do nothing;

-- 2. Procurement schedule: ROS, lead times, P50/P80 ranges --------------------------------------
insert into proc_schedule (id, project_id, package_code, title, wps_code, po_id, buyer, expeditor, criticality, ros_date, lead_weeks, lead_weeks_opt, lead_weeks_pess, approval_weeks, inspection_weeks, expected_delivery, org_id)
select v.id::uuid, case v.prj when 1 then w.p1 else w.p2 end, v.code, v.title, v.wps, v.po::uuid, w.admin, w.admin, v.crit,
       v.ros::date, v.lead, v.opt, v.pess, v.appr, v.insp, v.exp::date, w.org
from _w2 w, (values
  -- late: forecast after ROS (ordered, partly received)
  ('0f2a0001-0000-4000-8000-000000000001', 1, 'PKG-CIV-01', 'Örnek hazır beton paketi',        '03.01', '760dacb1-008d-48f2-872e-a656c7ae68ea', 'critical', '2026-12-09', 2,  1::numeric,  4::numeric,  0, 0, '2027-01-08'),
  -- fine: forecast before ROS
  ('0f2a0001-0000-4000-8000-000000000002', 1, 'PKG-CIV-02', 'Örnek donatı çeliği paketi',      '03.01', 'a76b6cb5-108c-4194-9f1d-fb4a45516898', 'normal', '2027-03-01', 6,  5::numeric,  9::numeric,  0, 0, '2027-02-10'),
  -- will miss ROS: not ordered, approval + lead + inspection runs past ROS
  ('0f2a0001-0000-4000-8000-000000000003', 1, 'PKG-MEC-01', 'Örnek yangın pompası seti',       '06.01', null,                                   'critical', '2027-02-15', 14, 12::numeric, 20::numeric, 3, 2, null),
  -- fine: long lead but ROS far away
  ('0f2a0001-0000-4000-8000-000000000004', 1, 'PKG-ELE-01', 'Örnek trafo ve OG hücreleri',     '07.01', null,                                   'normal', '2027-09-01', 16, 14::numeric, 22::numeric, 2, 2, null),
  -- 10002: tight (about on ROS at P50, late at P80)
  ('0f2a0001-0000-4000-8000-000000000005', 2, 'PKG-MEC-11', 'Örnek basınçlı kap paketi',       null,    null,                                   'critical', '2027-08-01', 26, 22::numeric, 34::numeric, 4, 3, null),
  ('0f2a0001-0000-4000-8000-000000000006', 2, 'PKG-PIP-11', 'Örnek boru ve fitting paketi',    null,    null,                                   'normal', '2027-11-01', 18, 16::numeric, 24::numeric, 2, 1, null)
) v(id, prj, code, title, wps, po, crit, ros, lead, opt, pess, appr, insp, exp)
on conflict do nothing;

-- 3. RFQ with weighted evaluation / TCO ---------------------------------------------------------
-- Vendors: Örnek Elektrik Taahhüt (lowest price, high extras, weak technical),
-- Örnek Mekanik Taahhüt (mid price, best TCO), Örnek Demir Çelik Ltd. (highest price).
insert into rfq (id, number, title, due_date, status, created_by, project_id, rfq_type, buyer, budget, org_id)
select '0f2a0002-0000-4000-8000-000000000001', 'RFQ-DEMO-W2-0001', 'Örnek yangın pompası seti (demo)', date '2026-12-20', 'open', w.admin, w.p1, 'competitive', w.admin, 2300000, w.org
from _w2 w
on conflict (id) do nothing;

insert into rfq_lines (id, rfq_id, item_no, description, qty, unit, org_id)
select v.id::uuid, '0f2a0002-0000-4000-8000-000000000001', v.no, v.descr, v.qty, 'EA', w.org
from _w2 w, (values
  ('0f2a0002-0000-4000-8000-000000000011', 1::numeric, 'Elektrikli yangın pompası seti 250 m3/h', 2::numeric),
  ('0f2a0002-0000-4000-8000-000000000012', 2::numeric, 'Pompa kontrol panosu',                    2::numeric)
) v(id, no, descr, qty)
where exists (select 1 from rfq where id = '0f2a0002-0000-4000-8000-000000000001' and org_id = w.org)
on conflict (id) do nothing;

insert into rfq_vendors (rfq_id, vendor_id, currency, lead_days, status, payment_terms, validity_date, delivery_terms, org_id)
select '0f2a0002-0000-4000-8000-000000000001', v.vid::uuid, 'TRY', v.lead, 'quoted', v.pay, date '2027-01-31', v.inc, w.org
from _w2 w, (values
  ('95eb45a8-dca3-4d70-af61-7f13caddd516', 120, '%30 avans, kalan teslimde', 'EXW'),
  ('8142d14c-f1e8-49ac-82b1-3610f2cd0d7b',  90, 'Teslimden 60 gün sonra',    'DAP şantiye'),
  ('3806a53b-f68a-4250-969e-8da78e4b2637', 100, 'Teslimden 30 gün sonra',    'DAP şantiye')
) v(vid, lead, pay, inc)
where exists (select 1 from vendors x where x.id = v.vid::uuid and x.org_id = w.org)
  and exists (select 1 from rfq where id = '0f2a0002-0000-4000-8000-000000000001' and org_id = w.org)
on conflict (rfq_id, vendor_id) do nothing;

-- Price totals: Elektrik 1,900,000 · Mekanik 2,050,000 · Demir Çelik 2,200,000 (TRY).
insert into rfq_quotes (rfq_id, rfq_line_id, vendor_id, unit_price, currency, lead_days, compliant, round, org_id)
select '0f2a0002-0000-4000-8000-000000000001', v.line::uuid, v.vid::uuid, v.price, 'TRY', v.lead, true, 1, w.org
from _w2 w, (values
  ('0f2a0002-0000-4000-8000-000000000011', '95eb45a8-dca3-4d70-af61-7f13caddd516', 800000::numeric, 120),
  ('0f2a0002-0000-4000-8000-000000000012', '95eb45a8-dca3-4d70-af61-7f13caddd516', 150000::numeric, 120),
  ('0f2a0002-0000-4000-8000-000000000011', '8142d14c-f1e8-49ac-82b1-3610f2cd0d7b', 850000::numeric,  90),
  ('0f2a0002-0000-4000-8000-000000000012', '8142d14c-f1e8-49ac-82b1-3610f2cd0d7b', 175000::numeric,  90),
  ('0f2a0002-0000-4000-8000-000000000011', '3806a53b-f68a-4250-969e-8da78e4b2637', 900000::numeric, 100),
  ('0f2a0002-0000-4000-8000-000000000012', '3806a53b-f68a-4250-969e-8da78e4b2637', 200000::numeric, 100)
) v(line, vid, price, lead)
where exists (select 1 from rfq_vendors rv where rv.rfq_id = '0f2a0002-0000-4000-8000-000000000001' and rv.vendor_id = v.vid::uuid)
  and exists (select 1 from rfq_lines l where l.id = v.line::uuid)
on conflict (rfq_line_id, vendor_id, round) do nothing;

insert into rfq_bid_eval (rfq_id, org_id, currency, technical_weight, commercial_weight, financing_rate_pct, min_tech_score, updated_by)
select '0f2a0002-0000-4000-8000-000000000001', w.org, 'TRY', 40, 60, 3, 60, w.admin
from _w2 w
where exists (select 1 from rfq where id = '0f2a0002-0000-4000-8000-000000000001' and org_id = w.org)
on conflict do nothing;

-- TCO ≈ Elektrik 2.46M (freight + duty + installation + 30 % advance) · Mekanik 2.03M (best) · Demir Çelik 2.25M.
insert into rfq_bid_eval_vendors (rfq_id, vendor_id, org_id, tech_score, fx_rate, freight, duty, installation, warranty_credit, other_adjust, advance_pct, advance_months, notes, updated_by)
select '0f2a0002-0000-4000-8000-000000000001', v.vid::uuid, w.org, v.tech, 1, v.fr, v.du, v.inst, v.wc, 0, v.adv, v.advm, v.note, w.admin
from _w2 w, (values
  ('95eb45a8-dca3-4d70-af61-7f13caddd516', 72::numeric, 180000::numeric, 120000::numeric, 250000::numeric,     0::numeric, 30::numeric, 4::numeric, 'EXW: nakliye, gümrük ve montaj bize ait (demo)'),
  ('8142d14c-f1e8-49ac-82b1-3610f2cd0d7b', 88::numeric,  40000::numeric,      0::numeric,      0::numeric, 60000::numeric,  0::numeric, null::numeric, 'Montaj dahil, +1 yıl ek garanti (demo)'),
  ('3806a53b-f68a-4250-969e-8da78e4b2637', 65::numeric,  50000::numeric,      0::numeric,      0::numeric,     0::numeric,  0::numeric, null::numeric, 'Teknik uyum kısmi (demo)')
) v(vid, tech, fr, du, inst, wc, adv, advm, note)
where exists (select 1 from rfq_vendors rv where rv.rfq_id = '0f2a0002-0000-4000-8000-000000000001' and rv.vendor_id = v.vid::uuid)
on conflict (rfq_id, vendor_id) do nothing;

-- 4. Other new screens -------------------------------------------------------------------------
-- QC hold (0083) on the demo concrete receipt line (GR-DEMO-0001): 100 of 900 m3 held.
-- The guard trigger copies doc / item / warehouse from the receipt move and forces status = pending.
insert into wh_qc_holds (id, org_id, receipt_move_id, doc_id, inventory_item_id, warehouse_id, location_id, qty, held_at, inspection_ref, notes, created_by)
select '0f2a0003-0000-4000-8000-000000000001', w.org, sm.id, sm.doc_id, sm.inventory_item_id, sm.warehouse_id, sm.location_id, 100, date '2026-11-24',
       'KK-DEMO-0001', 'Örnek: küp numune sonuçları bekleniyor (demo)', w.admin
from _w2 w join stock_moves sm on sm.id = 'b1e5ec27-b930-4aac-b053-a13733695b17'
join stock_docs d on d.id = sm.doc_id and d.org_id = w.org and d.doc_type = 'receipt'
on conflict do nothing;

-- Open shipment exception (0084) on the EUR rebar PO.
insert into lg_shipment_exceptions (id, org_id, po_id, project_id, exc_type, title, cause, owner, action, due_date, status, cost_impact, currency, created_by)
select '0f2a0004-0000-4000-8000-000000000001', w.org, po.id, w.p1, 'delay', 'Örnek: donatı sevkiyatı limanda bekliyor (demo)',
       'Gemi aktarma limanında gecikti', w.admin, 'Alternatif kara taşımasını fiyatlat', date '2026-12-18', 'open', 4500, 'EUR', w.admin
from _w2 w join po on po.id = 'a76b6cb5-108c-4194-9f1d-fb4a45516898' and po.org_id = w.org
on conflict do nothing;

-- Delay cause on the late concrete PO line (ROS 2026-12-09, 900 / 2400 received).
insert into po_delay_causes (org_id, po_line_id, po_id, cause, note, set_by)
select w.org, l.id, l.po_id, 'vendor', 'Örnek: santral kapasitesi yetersiz, günlük döküm sınırlı (demo)', w.admin
from _w2 w join po_lines l on l.id = '4d0c81a6-51a9-4fad-bd15-9e0cafc8c7b8' and l.org_id = w.org
on conflict (po_line_id) do nothing;

-- Supply risk (0080) overdue for review.
insert into supply_risks (id, org_id, project_id, title, schedule_id, po_id, vendor_id, item, category, probability, impact, response, owner, action, review_due, status, residual_probability, residual_impact, created_by)
select '0f2a0005-0000-4000-8000-000000000001', w.org, w.p1, 'Örnek: donatı çeliği tek kaynak', ps.id, 'a76b6cb5-108c-4194-9f1d-fb4a45516898', '3806a53b-f68a-4250-969e-8da78e4b2637',
       'B500C Ø12-Ø32', 'single_source', 4, 4, 'treat', w.admin, 'İkinci tedarikçiden teklif al', date '2026-12-01', 'open', 2, 3, w.admin
from _w2 w left join proc_schedule ps on ps.id = '0f2a0001-0000-4000-8000-000000000002'
where exists (select 1 from po where id = 'a76b6cb5-108c-4194-9f1d-fb4a45516898' and org_id = w.org)
on conflict do nothing;

commit;
