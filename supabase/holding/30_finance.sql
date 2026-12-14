-- Ankatepe Holding demo (fictitious): finance, progress payments, accounting, planning, CRM. INSERT only, fixed ids.
begin;
-- deterministic id with the finance prefix e
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('e'||substr(md5('ah30:'||k),2))::uuid $$;

insert into exchange_rates(org_id, rate_date, currency, rate_try)
select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', d::date, c.cur,
  round(((c.a + (c.b - c.a) * (d::date - date '2022-05-01') / (date '2026-11-01' - date '2022-05-01')) * (1 + 0.03*sin(extract(month from d)*1.7 + extract(year from d)) + case when d between '2023-06-01' and '2023-09-01' then 0.06 else 0 end))::numeric, 4)
from generate_series(date '2022-05-01', date '2026-11-01', interval '1 month') d, (values ('USD',14.8,34.4),('EUR',15.6,37.1)) c(cur,a,b)
on conflict (rate_date, currency) do nothing;

-- projects: contract, progress %, CPI, SPI, number of billing periods
create temp table p on commit drop as
select v.n, pr.id pid, pr.job_no job, v.cur, v.c, v.pct::numeric pct, v.cpi, v.spi, v.sd, v.ed, v.client, v.vat,
  least(v.ed, date '2026-11-30') asof,
  case when v.n = 12 then 0 else (extract(year from age(least(v.ed, date '2026-11-30')+1, v.sd))*12 + extract(month from age(least(v.ed, date '2026-11-30')+1, v.sd)))::int end npr
from (values
 (1,'TRY',4200000000,55,.97,.95,date '2025-03-01',date '2027-09-30','Boğaz Yaşam Gayrimenkul (demo)',20),
 (2,'USD',620000000,62,1.02,.98,'2024-09-01','2027-12-31','Güney Enerji Üretim İdaresi (demo)',0),
 (3,'TRY',6800000000,38,.92,.88,'2025-06-01','2028-05-31','Anadolu Yol Yatırım İdaresi (demo)',20),
 (4,'EUR',145000000,70,1.04,1.01,'2025-01-01','2027-06-30','Volga Ticaret Merkezleri (demo)',20),
 (5,'USD',98000000,48,.89,.86,'2025-04-01','2027-10-31','Ninova Altyapı İdaresi (demo)',0),
 (6,'TRY',7500000000,58,.96,.93,'2024-11-01','2027-11-30','Başkent Sağlık Yatırımları (demo)',20),
 (7,'EUR',210000000,22,1.00,.97,'2025-09-01','2028-12-31','Mainufer Projekt Demo GmbH',19),
 (8,'USD',380000000,45,.94,.91,'2025-02-01','2028-01-31','Orta Volga Güç Şirketi (demo)',20),
 (9,'TRY',1900000000,100,1.03,1.00,'2023-02-01','2025-12-31','Ege Ulaştırma İdaresi (demo)',20),
 (10,'USD',85000000,100,.98,1.00,'2022-05-01','2025-06-30','Hewler Yatırım Grubu (demo)',0),
 (11,'TRY',3100000000,3,1.00,.90,'2026-11-01','2029-03-31','Güneydoğu Konut İdaresi (demo)',20),
 (12,'EUR',64000000,0,1,1,'2027-02-01','2029-02-28','Rhein Logistik Park Demo GmbH',19)
) v(n,cur,c,pct,cpi,spi,sd,ed,client,vat)
join projects pr on pr.id = ('b0000000-0000-4000-8000-'||lpad(v.n::text,12,'0'))::uuid;

create temp table w(wps text, sh numeric, m numeric, ct text, d text, k int) on commit drop;
insert into w values ('01',.08,1.0,'OVH','Genel giderler ve şantiye yönetimi',1),('02',.10,1.25,'EQP','Altyapı ve hafriyat',2),
 ('03.01',.12,1.35,'MAT','Temel ve bodrum',3),('03.02',.22,1.15,'SUB','Betonarme karkas',4),('04',.12,.70,'MAT','İnce işler',5),
 ('05.02',.06,.95,'LAB','Duvar işleri',6),('06.01',.07,.80,'MAT','Sıhhi tesisat',7),('06.02',.09,.65,'SUB','HVAC',8),
 ('07.01',.09,.70,'MAT','Kuvvetli akım',9),('07.02',.05,.55,'LAB','Zayıf akım',10);

-- month by month S-curve: f = share of today's progress reached at the end of month k (fp = previous month)
create temp table mo on commit drop as
with x as (select p.n, p.npr, k, (p.sd + make_interval(months => k-1))::date md, (p.sd + make_interval(months => k) - interval '1 day')::date me,
    case when p.pct = 100 then 1 else least(1, p.npr::numeric / greatest(1, (p.ed - p.sd)/30)) end te
  from p, generate_series(1, p.npr) k),
y as (select x.*, ((.25*(k*te/npr) + .75*(3*(k*te/npr)^2 - 2*(k*te/npr)^3)) / (.25*te + .75*(3*te^2 - 2*te^3)))::numeric f from x)
select y.n, y.k, y.md, y.me, case when k = npr then 1 else round(f, 6) end f, coalesce(lag(case when k = npr then 1 else round(f, 6) end) over (partition by y.n order by k), 0) fp from y;

-- story per project: note, schedule slip (days), client and vendor payment lag (days)
create temp table st(n int, slip int, clag int, vlag int, note text) on commit drop;
insert into st values
 (1,20,35,45,'Çelik ve beton fiyat artışı bütçeyi zorluyor; ilerleme planın biraz gerisinde'),
 (2,0,40,45,'Sağlıklı seyir; işveren kapsam ilavesi onaylandı'),
 (3,90,100,75,'Kamulaştırma gecikmesi: 14 km kesim teslim edilemedi; maliyet aşımı ve geç ödeme'),
 (4,0,30,40,'Programın önünde; maliyet kontrol altında'),
 (5,120,150,90,'Dicle su seviyesi ve taşkın kazık imalatını durdurdu; işveren ödemeleri gecikiyor'),
 (6,30,60,50,'Medikal tasarım ve HVAC revizyonu nedeniyle sınırlı gecikme'),
 (7,0,30,30,'Ruhsat şartları sonrası planında ilerliyor'),
 (8,75,95,70,'İthal türbin ekipmanı ve akreditif gecikmesi; maliyet aşımı riski'),
 (9,0,40,45,'Tamamlandı; kesin hesap kapatıldı'),
 (10,0,45,45,'Tamamlandı; kesin kabul yapıldı, hesap kapatıldı'),
 (11,0,35,45,'Mobilizasyon dönemi'),
 (12,0,30,30,'Sözleşme öncesi; işe başlama 2027-02');

-- leaf = project x WPS: budget (90 % of contract), progress, actual cost, planned months
create temp table l on commit drop as
select x.*, round(x.bac * x.pct_w / 100 / x.cpi_w, 2) ac,
  to_char(x.sd,'YYYY-MM') sm,
  to_char(case when x.n = 12 or x.pct_w >= 100 then x.ed
    when x.n = 11 then date '2029-02-28'
    else (x.sd + make_interval(months => greatest(1, round(x.el / least(x.pct_w/100/x.spi, 1))::int) - 1))::date end,'YYYY-MM') em
from (select p.*, w.wps, w.sh, w.ct, w.d, w.k, round(p.c * 0.9 * w.sh, 2) bac,
  case when p.pct = 100 then 100 when p.n = 11 then case when w.k <= 3 then round(3/.30) else 0 end
       else least(98, round(p.pct * w.m)) end pct_w,
  p.cpi + ((w.k % 5) - 2) * 0.015 cpi_w,
  (extract(year from age(date '2026-12-31', p.sd))*12 + extract(month from age(date '2026-12-31', p.sd)) + 1)::numeric el
  from p cross join w) x;

insert into budget_lines(id, project_id, wps_code, cost_type, description, original_amount, currency, cost_code, budget_item, qty, unit, approved_changes)
select pg_temp.i('bl'||n||wps), pid, wps, ct, d, bac, cur, wps, job||'-'||wps, 1, 'LS', 0 from l on conflict (id) do nothing;

insert into fin_settings(project_id, currency, contingency_wps, client_name, retention_pct, advance_pct, vat_pct)
select pid, cur, '01', client, 5, 10, vat from p on conflict do nothing;

insert into fin_forecast(project_id, wps_code, method, pct_complete, curve, start_month, end_month, note, updated_by)
select l.pid, l.wps, case when l.pct_w between 1 and 99 then 'performance' else 'auto' end, l.pct_w, 'linear', l.sm, greatest(l.sm, l.em), st.note, 'e646b180-f105-490f-95d4-8504ff78e46f' from l join st on st.n = l.n on conflict do nothing;

-- ───── vendors (subcontractors and suppliers) ─────
create temp table v on commit drop as
select n, ('e0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid id, name from unnest(array[
 'Temel Beton Taahhüt (demo)','Karkas Yapı Taşeronluk (demo)','İklim Mekanik (demo)','Volt Elektrik Taahhüt (demo)','Dicle Betonarme (demo)',
 'Fırat Tesisat (demo)','Kama Stroy Subkontrakt (demo)','Zvezda Montaj (demo)','Main Rohbau Demo','Ruhr Haustechnik Demo',
 'Toros Hazır Beton (demo)','Marmara Demir Çelik (demo)','Zagros Yapı Malzemeleri (demo)','Don Metal Tedarik (demo)','Hanse Baustoff Demo']) with ordinality t(name,n);
insert into vendors(id, org_id, name, legal_name, vendor_type, status, tax_no, country, city, address, contact_name, payment_terms, bank_iban, approved_until, notes, status_date, status_reason, category_codes)
select id, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', name, name, case when n <= 10 then 'subcontractor' else 'supplier' end, 'approved', 'DEMO-FIN-'||(900000+n),
  (array['TR','TR','TR','TR','IQ','IQ','RU','RU','DE','DE','TR','TR','IQ','RU','DE'])[n],
  (array['İstanbul','Ankara','Konya','İzmir','Basra','Erbil','Kazan','Samara','Frankfurt','Duisburg','Gaziantep','İstanbul','Musul','Samara','Köln'])[n],
  'Demo Sanayi Bölgesi No '||n, (array['Ahmet Yılmaz','Mehmet Kaya','Ayşe Demir','Fatma Şahin','Ali Hasan','Omar Karim','Ivan Petrov','Sergey Volkov','Thomas Weber','Anna Becker','Mustafa Çelik','Emre Aydın','Hüseyin Arslan','Dmitri Sokolov','Lukas Braun'])[n],
  '45 gün', 'DEMO-IBAN-'||lpad(n::text,4,'0'), date '2027-12-31', 'Kurgusal demo firması', date '2025-01-15', 'Ön yeterlilik onayı', array[case when n <= 10 then 'SUBCON' else 'MATERIAL' end] from v
on conflict (id) do nothing;

-- ───── commitments: 2 subcontracts (03.02, 06.02) and 1 material order (03.01) per started project ─────
create temp table o on commit drop as
select pg_temp.i('po'||l.n||l.wps) id, pg_temp.i('pol'||l.n||l.wps) lid, l.n, l.pid, l.job, l.wps, l.cur, l.sd, l.asof, l.npr, l.vat,
  case l.wps when '03.01' then 'PO' else 'SC' end typ,
  case l.wps when '03.02' then 1 + (l.n % 2)*4 + case when l.n in (4,8) then 6 when l.n = 7 then 8 else 0 end
             when '06.02' then case when l.n in (7,12) then 10 when l.n in (4,8) then 8 else 3 + (l.n % 2)*3 end
             else 11 + (l.n % 5) end vn,
  greatest(round(l.bac * case l.wps when '03.01' then .65 else .97 end, -2), round(l.ac * 1.02, -2)) val,
  case l.wps when '03.01' then round(l.ac * .6, 2) else l.ac end done, l.d
from l where l.n <= 11 and l.wps in ('03.01','03.02','06.02');

insert into po(id, org_id, project_id, vendor_id, number, seq, title, currency, status, po_type, division, commodity, retention_pct, advance_pct, delivery_date, created_at, created_by, originator, incoterms, delivery_place, remarks)
select o.id, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', o.pid, v.id,
  o.job||'-900-'||o.typ||'-'||case o.wps when '06.02' then 'M100' else 'CIV1' end||'-00001', 1,
  o.d||case o.typ when 'SC' then ' taşeronluk sözleşmesi' else ' malzeme siparişi' end, o.cur, 'approved', o.typ, '900',
  case o.wps when '06.02' then 'M100' else 'CIV1' end, case o.typ when 'SC' then 5 else 0 end, 0, o.sd + 200, o.sd, 'e646b180-f105-490f-95d4-8504ff78e46f', 'e646b180-f105-490f-95d4-8504ff78e46f', case o.typ when 'SC' then 'N/A' else 'DAP' end, 'Şantiye '||o.job, st.note
from o join v on v.n = o.vn join st on st.n = o.n on conflict (id) do nothing;

insert into po_lines(id, po_id, item_no, description, qty, unit, unit_price, vat_pct, wps_code, cost_type, cost_code)
select o.lid, o.id, 1, o.d||' (götürü, %)', 100, '%', round(o.val/100, 4), o.vat, o.wps, case o.typ when 'SC' then 'SUB' else 'MAT' end, null
from o on conflict (id) do nothing;

insert into milestones(id, doc_type, doc_id, title, planned_date, actual_date)
select pg_temp.i('ms'||o.id||k), 'po', o.id, t, o.sd + (k*90), case when o.sd + (k*90) < o.asof then o.sd + (k*90) + (o.n % 3)*4 end
from o, (values (1,'Mobilizasyon'),(2,'İlk kısım teslimi'),(3,'Geçici kabul')) x(k,t) where o.typ = 'SC' on conflict (id) do nothing;

-- ───── progress payments (hakedis) ─────
insert into hakedis(id, po_id, period_no, period_start, period_end, status, retention_pct, vat_pct, notes, created_by, price_escalation, advance_deduction, other_deductions, deduction_note)
select pg_temp.i('hk'||o.id||m.k), o.id, m.k, m.md, m.me, 'approved', 5, o.vat, 'Aylık hakediş · '||st.note, 'e646b180-f105-490f-95d4-8504ff78e46f',
  case when o.cur = 'TRY' then round(o.done*(m.f-m.fp) * (power(1.025, m.k-1)-1)::numeric * .30, 2) else 0 end, 0,
  case when o.n in (3,5,8) and m.k % 6 = 0 then round(o.done*(m.f-m.fp)*.02, 2) else 0 end,
  case when o.n in (3,5,8) and m.k % 6 = 0 then 'Program gecikmesi kesintisi' else 'Kesinti yok' end
from o join mo m on m.n = o.n join st on st.n = o.n where o.typ = 'SC' and o.done > 0 on conflict do nothing;

insert into hakedis_lines(id, org_id, hakedis_id, po_line_id, cum_qty, notes)
select pg_temp.i('hkl'||o.id||m.k), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('hk'||o.id||m.k), o.lid, round(o.done / o.val * 100 * m.f, 3), 'Kümülatif imalat yüzdesi'
from o join mo m on m.n = o.n where o.typ = 'SC' and o.done > 0 on conflict do nothing;

select count(acc__post_hakedis(h.id)) from hakedis h join o on o.id = h.po_id;

-- ───── supplier invoices (material orders): one per month, plus one open one in December ─────
create temp table iv on commit drop as
select pg_temp.i('inv'||o.id||m.k) iid, o.*, m.k, least(m.me - 3, date '2026-11-28') dt, round(o.done / o.val * 100 * (m.f - m.fp), 3) qty, 'approved'::text st_
from o join mo m on m.n = o.n where o.typ = 'PO' and o.done > 0
union all select pg_temp.i('inv'||o.id||'x'), o.*, o.npr+1, date '2026-12-01' + (o.n % 10), round(o.done / o.val * 100 / o.npr, 3), case when o.n % 2 = 0 then 'exception' else 'received' end
from o where o.typ = 'PO' and o.done > 0 and o.n not in (9,10);

with h as (
  insert into invoices(id, project_id, vendor_id, po_id, invoice_no, invoice_date, due_date, currency, net_amount, vat_amount, status, notes, created_by)
  select iv.iid, iv.pid, v.id, pg_temp.i('po'||iv.n||iv.wps), 'DEMO-'||iv.job||'-'||lpad(iv.k::text,3,'0'), iv.dt, iv.dt + 45, iv.cur,
    round(iv.qty * round(iv.val/100,4), 2), round(iv.qty * round(iv.val/100,4) * iv.vat/100, 2), iv.st_,
    case iv.st_ when 'exception' then 'Miktar farkı: irsaliye ile uyuşmuyor' when 'received' then 'Eşleştirme bekliyor' else 'Üç yönlü eşleşme tamam' end, 'e646b180-f105-490f-95d4-8504ff78e46f'
  from iv join v on v.n = iv.vn where not exists (select 1 from invoices x where x.id = iv.iid) returning id)
insert into invoice_lines(id, org_id, invoice_id, po_line_id, description, qty, unit_price, wps_code, cost_code)
select pg_temp.i('ivl'||iv.iid), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', iv.iid, iv.lid, iv.d||' teslimatı', iv.qty, round(iv.val/100,4), iv.wps, iv.wps from h join iv on iv.iid = h.id;

-- ───── bank accounts and outgoing payments ─────
insert into acc_cash_accounts(id, org_id, kind, name, bank_name, currency)
select pg_temp.i('cash'||c), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', 'bank', 'Demo Banka '||c||' hesabı', 'Demo Banka', c
from unnest(array['TRY','USD','EUR']) c where not exists (select 1 from acc_cash_accounts x where x.id = pg_temp.i('cash'||c));

insert into fin_payments(id, org_id, hakedis_id, paid_on, amount, cash_account_id, note)
select pg_temp.i('payh'||h.id), h.org_id, h.id, h.period_end + st.vlag, round(vp.payable,2), pg_temp.i('cash'||o.cur), 'Demo ödeme'
from hakedis h join o on o.id = h.po_id join v_hakedis_payable vp on vp.id = h.id join st on st.n = o.n
where h.status = 'approved' and vp.payable > 0 and h.period_end + st.vlag <= date '2026-12-10'
  and not exists (select 1 from fin_payments x where x.id = pg_temp.i('payh'||h.id))
order by h.po_id, h.period_no;

insert into fin_payments(id, org_id, invoice_id, paid_on, amount, cash_account_id, note)
select pg_temp.i('payi'||i.id), i.org_id, i.id, iv.dt + st.vlag, round(i.net_amount + i.vat_amount, 2), pg_temp.i('cash'||iv.cur), 'Demo ödeme'
from iv join invoices i on i.id = iv.iid join st on st.n = iv.n where i.status = 'approved' and iv.dt + st.vlag <= date '2026-12-10'
  and not exists (select 1 from fin_payments x where x.id = pg_temp.i('payi'||i.id));

-- ───── direct costs: monthly per package, each with its journal ─────
insert into fin_direct_costs(id, project_id, number, cost_date, dc_type, wps_code, cost_type, vendor_id, description, amount, currency, status, source, source_ref, import_batch, created_by, approved_by, approved_at)
select pg_temp.i('dc'||l.n||l.wps||m.k), l.pid, 'DC-'||lpad((row_number() over (partition by l.n order by m.k, l.k))::text, 6, '0'), least(m.me - 1, date '2026-11-29'),
  case l.ct when 'LAB' then 'PAYROLL' when 'EQP' then 'EQUIP' when 'OVH' then 'EXPENSE' else 'JOURNAL' end,
  l.wps, case l.ct when 'SUB' then 'SRV' else l.ct end, v.id, l.d||' · '||to_char(m.md,'MM/YYYY'),
  round(l.ac * case l.wps when '03.01' then .4 else 1 end * (m.f - m.fp), 2), l.cur, 'approved', 'demo', 'AH30-'||l.n||'-'||l.wps||'-'||m.k, 'AH30', 'e646b180-f105-490f-95d4-8504ff78e46f', 'e646b180-f105-490f-95d4-8504ff78e46f', m.me
from l join mo m on m.n = l.n join v on v.n = 11 + (l.k % 5)
where l.wps not in ('03.02','06.02') and l.ac > 0 and not exists (select 1 from fin_direct_costs x where x.id = pg_temp.i('dc'||l.n||l.wps||m.k));

select count(acc__auto('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', d.cost_date, 'Doğrudan maliyet '||d.number||' · '||d.description, 'fin_direct_costs', d.id, jsonb_build_array(
  jsonb_build_object('account', acc__rule('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','purchase_expense'), 'amount', round(d.amount*r.r,2), 'project', d.project_id, 'wps', d.wps_code, 'text', d.description, 'currency', d.currency, 'rate', r.r, 'fc', d.amount),
  jsonb_build_object('account', acc__cash_gl('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('cash'||d.currency)), 'amount', -round(d.amount*r.r,2), 'text', d.description, 'currency', d.currency, 'rate', r.r, 'fc', d.amount))))
from fin_direct_costs d cross join lateral (select acc_fx_rate('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', d.currency, d.cost_date) r) r where d.import_batch = 'AH30';

-- ───── prime contract, SOV, client billings ─────
insert into acc_parties(id, org_id, code, name, kind, payment_days, tax_no, tax_office, address, note)
select pg_temp.i('party'||n), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', 'AH-M'||lpad(n::text,2,'0'), client, 'customer', 30, 'DEMO-'||(800000+n), 'Demo VD', 'Demo adres '||n, 'İşveren (kurgusal)' from p on conflict (id) do nothing;

insert into fin_prime_contracts(id, project_id, number, title, client_name, party_id, currency, retention_pct, advance_amount, vat_pct, payment_days, start_date, end_date, status, escalation_enabled, escalation_b, escalation_weights, withholding_enabled, withholding_pct, vat_wh_enabled, vat_wh_num, vat_wh_den)
select pg_temp.i('pc'||n), pid, 'PC-'||job, 'İşveren sözleşmesi '||job, client, pg_temp.i('party'||n), cur, 5, round(c*0.10,2), vat, 30, sd, ed,
  case when pct = 100 then 'complete' when n = 12 then 'draft' else 'active' end, cur = 'TRY', 0.90, '{"labour":0.3,"material":0.5,"fuel":0.2}'::jsonb, false, 0, false, 4, 10 from p on conflict (id) do nothing;

insert into fin_prime_sov(id, contract_id, code, description, wps_code, amount, sort, qty, unit, unit_price)
select pg_temp.i('sov'||n||wps), pg_temp.i('pc'||n), lpad(k::text,2,'0'), d, wps, round(c*sh,2), k, 1, 'LS', round(c*sh,2) from l on conflict (id) do nothing;

-- ───── change events and claims (the story behind the numbers) ─────
create temp table ce on commit drop as
select e.*, p.pid, p.c, p.vat, p.sd, p.asof, row_number() over (partition by e.n order by e.mm) k, (p.sd + make_interval(months => least(e.mm, greatest(p.npr-2,0))))::date aw
from (values
 (1,5,'Beton ve çelik fiyat artışı talebi','CLIENT','out','owner_change','submitted',0,.012),(1,11,'Bodrum su yalıtımı tasarım değişikliği','DESIGN','out','owner_change','agreed',20,.004),(1,16,'Cephe malzemesi değişimi','VOR','tbd','owner_change','notified',0,.006),
 (2,6,'İlave soğutma kulesi hücresi','CLIENT','out','owner_change','agreed',30,.015),(2,18,'Gaz hattı bağlantı noktası değişikliği','SI','out','owner_change','under_review',15,.005),
 (3,4,'Kamulaştırma gecikmesi: 14 km kesim teslim edilemedi','CLIENT','out','owner_change','submitted',180,.025),(3,9,'Zemin iyileştirme ilavesi','SITE','out','owner_change','under_review',45,.012),(3,12,'Atıl ekipman ve işçilik maliyeti','SITE','out','owner_change','disputed',0,.010),(3,15,'Sanat yapısı revizyonu','RFI','tbd','contingency','notified',0,.004),
 (4,8,'Kiracı talebiyle food court genişletme','CLIENT','out','owner_change','agreed',0,.018),(4,17,'Yangın senaryosu revizyonu','DESIGN','out','owner_change','agreed',0,.004),
 (5,8,'Dicle taşkını: kazık imalatı durdu (mücbir sebep)','SITE','out','owner_change','submitted',90,.020),(5,11,'Kazık boyu artışı','RFI','out','owner_change','under_review',30,.018),(5,15,'Geciken işveren ödemeleri finansman maliyeti','CLIENT','out','owner_change','disputed',0,.008),
 (6,9,'Medikal ekipman yerleşimi revizyonu','CLIENT','out','owner_change','under_review',45,.011),(6,17,'Ameliyathane HVAC kapasite artışı','DESIGN','out','owner_change','agreed',20,.008),
 (7,6,'Yangın mühendisliği ruhsat şartı','OTHER','out','owner_change','agreed',10,.006),(7,12,'Cephe akustik şartı','DESIGN','tbd','owner_change','notified',0,.004),
 (8,7,'İthal türbin ekipmanı teslim gecikmesi','SITE','out','owner_change','submitted',120,.014),(8,13,'Akreditif ve ödeme kanalı değişimi ek maliyeti','OTHER','tbd','cost_only','rejected',0,.006),(8,18,'Soğuk hava çalışma kaybı','SITE','in','contingency','none',0,.003),
 (9,10,'Viyadük temel tipi değişikliği','DESIGN','out','owner_change','agreed',60,.020),(10,14,'Kiracı ara kat ilavesi','CLIENT','out','owner_change','agreed',45,.025)
) e(n,mm,t,og,sc,ty,cl,eot,cp) join p on p.n = e.n;

insert into fin_change_events(id, project_id, number, title, origin, origin_ref, scope, ce_type, status, description, aware_date, notice_days, notice_date, claim_status, eot_days, eot_granted_days, created_by)
select pg_temp.i('ce'||n||'-'||k), pid, 'CE-'||lpad(k::text,4,'0'), t, og, og||'-'||lpad((n*10+k)::text,4,'0'), sc, ty, case when cl in ('agreed','rejected') then 'closed' else 'open' end,
  t||'. Talep durumu ve süre etkisi kayıt altında.', aw, 28, case when cl <> 'none' then aw + 12 end, cl, eot, case when cl = 'agreed' then round(eot*.7) else 0 end, 'e646b180-f105-490f-95d4-8504ff78e46f'
from ce on conflict (id) do nothing;
insert into fin_change_event_lines(id, event_id, wps_code, cost_type, description, rom_cost, rom_revenue, po_id)
select pg_temp.i('cel'||n||'-'||k), pg_temp.i('ce'||n||'-'||k), '03.02', 'SUB', t, round(c*cp*.85,2), case when cl in ('rejected','none') then 0 else round(c*cp,2) end, pg_temp.i('po'||n||'03.02') from ce on conflict (id) do nothing;

insert into fin_prime_cos(id, project_id, contract_id, event_id, number, title, status, submitted_at, approved_at, approved_by, schedule_days, notes, created_by)
select pg_temp.i('pco'||n||'-'||k), pid, pg_temp.i('pc'||n), pg_temp.i('ce'||n||'-'||k), 'PCO-'||lpad(k::text,4,'0'), t,
  case cl when 'agreed' then 'approved' when 'rejected' then 'rejected' when 'notified' then 'draft' else 'submitted' end,
  case when cl <> 'notified' then aw + 30 end, case when cl = 'agreed' then aw + 75 end, case when cl = 'agreed' then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end, eot, 'Olay: CE-'||lpad(k::text,4,'0'), 'e646b180-f105-490f-95d4-8504ff78e46f'
from ce where cl <> 'none' on conflict (id) do nothing;
insert into fin_prime_co_lines(id, co_id, wps_code, cost_type, description, revenue_amount, cost_amount)
select pg_temp.i('pcol'||n||'-'||k), pg_temp.i('pco'||n||'-'||k), '03.02', 'SUB', t, round(c*cp,2), round(c*cp*.85,2) from ce where cl <> 'none' on conflict (id) do nothing;
insert into fin_prime_sov(id, contract_id, code, description, wps_code, amount, co_id, sort, qty, unit, unit_price)
select pg_temp.i('sovco'||n||'-'||k), pg_temp.i('pc'||n), 'PCO-'||lpad(k::text,2,'0'), t, '03.02', round(c*cp,2), pg_temp.i('pco'||n||'-'||k), 90+k, 1, 'LS', round(c*cp,2)
from ce where cl = 'agreed' on conflict (id) do nothing;

-- ───── monthly client billings ─────
insert into fin_client_billings(id, contract_id, period_no, period_end, status, retention_pct, advance_recovery, vat_pct, due_date, certified_at, certified_by, created_by, other_deductions, withholding_amount, vat_withheld_amount, escalation_amount, escalation_manual, escalation_indices, notes)
select pg_temp.i('cb'||p.n||'-'||m.k), pg_temp.i('pc'||p.n), m.k, m.me, case when m.k = p.npr and p.pct < 100 then 'submitted' else 'certified' end, 5, 0, p.vat, m.me + 30,
  case when not (m.k = p.npr and p.pct < 100) then (m.me + 7)::timestamptz end, case when not (m.k = p.npr and p.pct < 100) then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end, 'e646b180-f105-490f-95d4-8504ff78e46f', 0, 0, 0,
  case when p.cur = 'TRY' then round(p.c*p.pct/100*(m.f-m.fp) * (power(1.025, m.k-1)-1)::numeric * .30, 2) else 0 end, true,
  jsonb_build_object('index', round(power(1.025, m.k-1)::numeric, 4)),
  case when p.pct = 100 and m.k = p.npr then 'Kesin hesap (final account) · ' else '' end || st.note
from p join mo m on m.n = p.n join st on st.n = p.n on conflict do nothing;

insert into fin_client_billing_lines(id, billing_id, sov_id, cum_pct)
select pg_temp.i('cbl'||l.n||l.wps||m.k), pg_temp.i('cb'||l.n||'-'||m.k), pg_temp.i('sov'||l.n||l.wps), round(l.pct_w * m.f, 3)
from l join mo m on m.n = l.n on conflict do nothing;
-- approved variations are billed once, from the month after approval
insert into fin_client_billing_lines(id, billing_id, sov_id, cum_pct)
select pg_temp.i('cblco'||ce.n||'-'||ce.k||'-'||m.k), pg_temp.i('cb'||ce.n||'-'||m.k), pg_temp.i('sovco'||ce.n||'-'||ce.k), 100
from ce join mo m on m.n = ce.n and m.md > ce.aw + 75 where ce.cl = 'agreed' on conflict do nothing;

create temp table s on commit drop as
with g as (select b.id bid, c.id cid, b.period_no k, b.escalation_amount esc, sum(sv.amount*bl.cum_pct/100) cum
  from fin_client_billings b join fin_prime_contracts c on c.id = b.contract_id join p on p.pid = c.project_id
  join fin_client_billing_lines bl on bl.billing_id = b.id join fin_prime_sov sv on sv.id = bl.sov_id group by 1,2,3,4),
h as (select g.*, cum - coalesce(lag(cum) over (partition by cid order by k), 0) + esc gross from g)
select pg_temp.i('si'||p.n||'-'||h.k) id, p.n, p.pid, p.cur, p.vat, p.pct, p.npr, h.k, m.me + 7 dt, round(h.gross,2) gross, h.bid
from h join fin_prime_contracts c on c.id = h.cid join p on p.pid = c.project_id join mo m on m.n = p.n and m.k = h.k
where not (h.k = p.npr and p.pct < 100);

insert into acc_sales_invoices(id, org_id, party_id, project_id, billing_id, invoice_date, due_date, currency, description, net_amount, vat_pct, vat_amount, retention, advance_recovery, status, created_by)
select s.id, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('party'||s.n), s.pid, s.bid, s.dt, s.dt + 30, s.cur, 'İşveren hakedişi #'||s.k, s.gross, s.vat, round(s.gross*s.vat/100,2), round(s.gross*.05,2), round(s.gross*.10,2), 'issued', 'e646b180-f105-490f-95d4-8504ff78e46f'
from s where s.gross > 0 and not exists (select 1 from acc_sales_invoices x where x.id = s.id) order by s.dt;

-- 10 % advance received at the start, recovered through the billings
insert into acc_receipts(id, org_id, kind, party_id, cash_account_id, received_on, amount, currency, status, note, created_by)
select pg_temp.i('adv'||n), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', 'advance', pg_temp.i('party'||n), pg_temp.i('cash'||cur), sd + 14, round(c*.10,2), cur, 'posted', 'Sözleşme avansı %10', 'e646b180-f105-490f-95d4-8504ff78e46f'
from p where npr > 0 and not exists (select 1 from acc_receipts r where r.id = pg_temp.i('adv'||p.n));

insert into acc_receipts(id, org_id, kind, party_id, sales_invoice_id, cash_account_id, received_on, amount, currency, status, note, created_by)
select pg_temp.i('rc'||x.id), x.org_id, 'invoice', x.party_id, x.id, pg_temp.i('cash'||x.currency), x.invoice_date + st.clag, x.receivable, x.currency, 'posted',
  case when st.clag > 60 then 'Gecikmeli tahsilat' else 'Tahsilat' end, 'e646b180-f105-490f-95d4-8504ff78e46f'
from s join acc_sales_invoices x on x.id = s.id join st on st.n = s.n
where x.invoice_date + st.clag <= date '2026-12-12' and x.status = 'issued' and x.receivable > 0 and not exists (select 1 from acc_receipts r where r.id = pg_temp.i('rc'||x.id));

-- final account of completed projects: client retention released, subcontractor retention paid back; opening capital
select count(acc__auto('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', p.ed + 45, 'Kesin hesap: işveren teminat iadesi '||p.job, 'fin_prime_contracts', pg_temp.i('pc'||p.n), jsonb_build_array(
  jsonb_build_object('account', acc__cash_gl('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('cash'||p.cur)), 'amount', round(t.x*r.r,2), 'currency', p.cur, 'rate', r.r, 'fc', t.x, 'text', 'Teminat iadesi'),
  jsonb_build_object('account', acc__rule('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','sales_retention'), 'amount', -round(t.x*r.r,2), 'party', pg_temp.i('party'||p.n), 'project', p.pid, 'currency', p.cur, 'rate', r.r, 'fc', t.x, 'text', 'Teminat iadesi'))))
from p join (select n, sum(round(gross*.05,2)) x from s group by n) t on t.n = p.n cross join lateral (select acc_fx_rate('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', p.cur, p.ed+45) r) r where p.pct = 100;
select count(acc__auto('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', date '2022-01-03', 'Açılış sermayesi (demo)', 'organizations', '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid, jsonb_build_array(
  jsonb_build_object('account', acc__cash_gl('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('cashTRY')), 'amount', 2500000000, 'text', 'Sermaye'),
  jsonb_build_object('account', a.id, 'amount', -2500000000, 'text', 'Sermaye'))))
from acc_accounts a where a.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and a.code = '500' and a.is_postable;

-- ───── Gayrimenkul rental income (no project) ─────
insert into acc_parties(id, org_id, code, name, kind)
select pg_temp.i('tenant'||k), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', 'AH-K0'||k, t, 'customer'
from unnest(array['Lale Ofis Hizmetleri (demo)','Poyraz Perakende (demo)','Mavi Depoculuk (demo)']) with ordinality x(t,k) on conflict (id) do nothing;

insert into acc_sales_invoices(id, org_id, party_id, invoice_date, due_date, currency, description, net_amount, vat_pct, vat_amount, status)
select pg_temp.i('rent'||k||'-'||d::date), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('tenant'||k), d::date, d::date + 14, 'TRY',
  'Gayrimenkul kira bedeli '||to_char(d,'MM/YYYY')||' (Ankatepe Gayrimenkul)', round(a * power(1.45, extract(year from d)-2026)::numeric, -2), 20, round(a * power(1.45, extract(year from d)-2026)::numeric, -2)*.2, 'issued'
from (values (1,850000),(2,420000),(3,610000)) t(k,a), generate_series(timestamp '2022-01-01', timestamp '2026-12-01', interval '1 month') d
where not exists (select 1 from acc_sales_invoices x where x.id = pg_temp.i('rent'||k||'-'||d::date)) order by d, k;

insert into acc_receipts(id, org_id, kind, party_id, sales_invoice_id, cash_account_id, received_on, amount, currency, status)
select pg_temp.i('rc'||x.id), x.org_id, 'invoice', x.party_id, x.id, pg_temp.i('cash'||'TRY'), x.invoice_date + 9, x.receivable, 'TRY', 'posted'
from acc_sales_invoices x join generate_series(1,3) k on x.party_id = pg_temp.i('tenant'||k)
where x.invoice_date <= case k when 3 then date '2026-08-01' else date '2026-11-01' end and x.status = 'issued' and not exists (select 1 from acc_receipts r where r.id = pg_temp.i('rc'||x.id));

-- ───── commitment and budget changes ─────
insert into fin_commitment_cos(id, project_id, po_id, event_id, number, title, status, approved_at, approved_by, notes, created_by)
select pg_temp.i('cco'||o.n), o.pid, o.id, pg_temp.i('ce'||o.n||'-1'), 'CCO-0001', 'Taşeron ek işi', 'approved', date '2026-09-20', 'e646b180-f105-490f-95d4-8504ff78e46f', 'CE-0001 kaynaklı', 'e646b180-f105-490f-95d4-8504ff78e46f'
from o where o.wps = '03.02' and o.n <= 8 on conflict (id) do nothing;
insert into fin_commitment_co_lines(id, co_id, wps_code, cost_type, description, amount)
select pg_temp.i('ccol'||n), pg_temp.i('cco'||n), '03.02', 'SUB', 'Ek iş bedeli', round(c*.0015,2) from p where n <= 8 on conflict (id) do nothing;

insert into fin_budget_changes(id, project_id, number, title, kind, reason, status, approved_at, approved_by, created_by, event_id)
select pg_temp.i('bch'||n), pid, 'BCH-0001', 'Genel giderden HVAC paketine aktarım', 'transfer', 'HVAC kapsam netleşmesi', 'approved', date '2026-10-05', 'e646b180-f105-490f-95d4-8504ff78e46f', 'e646b180-f105-490f-95d4-8504ff78e46f', pg_temp.i('ce'||n||'-1')
from p where n <= 8 on conflict (id) do nothing;
insert into fin_budget_change_lines(id, change_id, wps_code, cost_type, amount, note)
select pg_temp.i('bchl'||n||wps), pg_temp.i('bch'||n), wps, ct, round(c*.001*sg,2), 'Paket aktarımı'
from p, (values ('01','OVH',-1),('06.02','SUB',1)) x(wps,ct,sg) where n <= 8 on conflict (id) do nothing;

insert into fin_counters(project_id, prefix, n)
select project_id, split_part(number,'-',1), max(split_part(number,'-',2)::int) from (
  select project_id, number from fin_direct_costs union all select project_id, number from fin_change_events
  union all select project_id, number from fin_prime_cos union all select project_id, number from fin_commitment_cos
  union all select project_id, number from fin_budget_changes) x
where project_id in (select pid from p) group by 1,2 on conflict do nothing;

-- ───── every month: forecast snapshot, CVR adjustments, period with CVR record (stored in TRY) ─────
create temp table sn on commit drop as
select m.n, m.k, p.pid, to_char(m.md,'YYYY-MM') per, m.me, sum(x.rb) rb, sum(x.pc) pc, sum(x.act) act, sum(x.eac) eac,
  round(p.c*r.r,2) rev, round(p.c*p.pct/100*m.f*r.r,2) earned, round(p.c*p.pct/100*case when m.k = p.npr and p.pct < 100 then m.fp else m.f end*r.r,2) billed, round(p.c*.006*r.r,2) adj,
  jsonb_agg(jsonb_build_object('code', x.wps, 'rb', x.rb, 'pb', x.rb, 'pc', x.pc, 'act', x.act, 'ftc', greatest(x.eac-x.pc,0), 'eac', greatest(x.eac,x.pc)) order by x.wps) data
from mo m join p on p.n = m.n cross join lateral (select acc_fx_rate('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', p.cur, least(m.me, date '2026-11-30')) r) r
cross join lateral (select l.wps, round(l.bac*r.r,2) rb, round(coalesce(o.val, l.bac*m.f)*r.r,2) pc, round(l.ac*m.f*r.r,2) act,
  round(l.bac*(1+(1/l.cpi_w-1)*m.k/p.npr)*r.r,2) eac from l left join o on o.n = l.n and o.wps = l.wps and o.typ = 'SC' where l.n = m.n) x
group by m.n, m.k, p.pid, m.md, m.me, m.f, m.fp, p.c, p.pct, p.cur, p.npr, r.r;

insert into fin_forecast_snapshots(id, project_id, period, revised_budget, projected_budget, committed, actual, eac, revenue, data, note, created_by)
select pg_temp.i('snap'||sn.n||'-'||per), pid, per, rb, rb, pc, act, eac, rev, data, st.note, 'e646b180-f105-490f-95d4-8504ff78e46f' from sn join st on st.n = sn.n on conflict do nothing;

insert into fin_cvr_adjustments(id, project_id, period, kind, wps_code, amount, reason, created_by)
select pg_temp.i('adj'||p.n||'-'||m.k||kd), p.pid, to_char(m.md,'YYYY-MM'), kd, '03.02', round(p.c*fx*(1 + (m.k % 3)*.2),2), rs, 'e646b180-f105-490f-95d4-8504ff78e46f'
from p join mo m on m.n = p.n, (values ('ACCRUAL',.0006,'Faturası gelmeyen taşeron işi'),('UNCERT_VALUE',.0012,'Onay bekleyen imalat')) x(kd,fx,rs)
where not exists (select 1 from fin_cvr_adjustments z where z.id = pg_temp.i('adj'||p.n||'-'||m.k||kd)) on conflict (id) do nothing;

insert into fin_periods(project_id, period, status, closed_at, closed_by, prepared_by, note, cvr)
select pid, per, case when per <= '2026-10' then 'closed' else 'open' end, case when per <= '2026-10' then (me + 5)::timestamptz end,
  case when per <= '2026-10' then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end, 'e646b180-f105-490f-95d4-8504ff78e46f', st.note,
  jsonb_build_object('cost', act, 'costAdj', round(adj*.1), 'adjCost', act+round(adj*.1), 'value', billed, 'valueAdj', round(adj*.2), 'adjValue', billed+round(adj*.2),
    'margin', billed+round(adj*.2)-act-round(adj*.1), 'revised_budget', rb, 'eac', eac, 'revenue', rev, 'forecastMargin', rev-eac, 'earned', earned, 'overUnder', billed-earned,
    'pct', round(earned/nullif(rev,0), 4))
from sn join st on st.n = sn.n on conflict do nothing;

-- ───── bonds ─────
insert into fin_bonds(id, org_id, bond_type, direction, project_id, contract_id, bond_no, issuer_bank, amount, currency, issue_date, expiry_date, status, released_at, owner, created_by, notes)
select pg_temp.i('bond'||n||t), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', t, 'given', pid, pg_temp.i('pc'||n), 'DEMO-TM-'||job||'-'||upper(left(t,3)), 'Demo Banka',
  round(c*f,2), cur, case when t = 'warranty' then ed else sd end, case when t = 'warranty' then ed + 730 else ed + 90 end, 'active', null::date, 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid, 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid, 'Demo teminat mektubu'
from p, (values ('performance',.06),('advance',.10),('warranty',.03),('bid',.02)) x(t,f)
where (t = 'performance' and pct < 100 and n < 12) or (t = 'advance' and pct < 100 and n < 12) or (t = 'warranty' and pct = 100) or (t = 'bid' and n = 12)
on conflict (id) do nothing;
insert into fin_bonds(id, org_id, bond_type, direction, project_id, contract_id, bond_no, issuer_bank, amount, currency, issue_date, expiry_date, status, released_at, owner, created_by, notes)
select pg_temp.i('bondr'||n||t), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', t, 'given', pid, pg_temp.i('pc'||n), 'DEMO-TM-'||job||'-'||upper(left(t,3))||'R', 'Demo Banka', round(c*f,2), cur, sd, ed + 90, 'released', ed + 40, 'e646b180-f105-490f-95d4-8504ff78e46f', 'e646b180-f105-490f-95d4-8504ff78e46f', 'Kesin hesap sonrası iade edildi'
from p, (values ('performance',.06),('advance',.10)) x(t,f) where pct = 100 on conflict (id) do nothing;

-- ───── planning ─────
insert into pl_schedules(id, org_id, project_id, name, data_date, baseline_no, baseline_at, source)
select pg_temp.i('sch'||n), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pid, 'Ana iş programı', case when n = 12 then null else asof end, 1, least(sd, date '2026-12-01'), 'manual'
from p on conflict do nothing;

create temp table a on commit drop as
with x as (select l.n, l.k, l.wps, l.d, l.pct_w, l.asof, (l.sd + ((l.k-1) * (l.ed - l.sd) / 20))::date ws, (l.ed - ((10-l.k) * (l.ed - l.sd) / 30))::date we from l)
select pg_temp.i('act'||x.n||x.wps||'-'||j) id, x.n, x.k, j, (x.k-1)*6+j sq, x.wps, x.d||' · Bölüm '||j name, round(least(100, greatest(0, x.pct_w*6 - (j-1)*100)),1) pct,
  x.ws + (x.we-x.ws)*(j-1)/7 s, x.ws + (x.we-x.ws)*(j+1)/7 f, x.asof from x, generate_series(1,6) j;
insert into pl_activities(id, org_id, schedule_id, code, name, wps_code, start_date, finish_date, weight, responsible, progress, bl_start, bl_finish, sort)
select a.id, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('sch'||a.n), 'A'||(1000+sq*10), name, wps, s, f + case when pct < 100 then st.slip else 0 end,
  round((select sh*100/6 from w where w.k = a.k),3), (array['Ali Yıldız','Zeynep Koç','Murat Aksoy','Elif Kurt','Can Öztürk'])[1 + sq % 5]||' (demo)', pct, s, f, sq*10
from a join st on st.n = a.n on conflict do nothing;
insert into pl_activities(id, org_id, schedule_id, code, name, start_date, finish_date, duration, weight, progress, bl_start, bl_finish, sort, wps_code, responsible)
select pg_temp.i('mil'||n||cd), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('sch'||n), cd, t, d, d, 0, 0, case when d <= asof and pct = 100 then 100 when cd = 'M001' and pct > 0 then 100 else 0 end, d, d, so, '01', 'Proje müdürü (demo)'
from p cross join lateral (values ('M001','İşe başlama',sd,0),('M999','Geçici kabul',ed,999)) x(cd,t,d,so) on conflict do nothing;
insert into pl_links(id, org_id, schedule_id, pred_id, succ_id, link_type, lag_days)
select pg_temp.i('lnk'||a.id), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i('sch'||a.n), b.id, a.id, 'SS', (a.s - b.s) from a join a b on b.n = a.n and b.sq = a.sq - 1 on conflict do nothing;
insert into pl_progress(id, org_id, activity_id, as_of, pct, note, created_by)
select pg_temp.i('pr'||a.id||d::date), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', a.id, z.z, round(a.pct * least(1, (z.z - a.s + 1)::numeric / greatest(1, least(a.f, a.asof) - a.s + 1)), 1),
  case when st.slip > 0 then 'Gecikme: '||st.note else 'Aylık ilerleme güncellemesi' end, 'e646b180-f105-490f-95d4-8504ff78e46f'
from a join st on st.n = a.n cross join lateral generate_series(date_trunc('month', a.s), date_trunc('month', least(a.f, a.asof)), interval '1 month') d
cross join lateral (select case when d = date_trunc('month', least(a.f, a.asof)) then least(a.f, a.asof) else d::date + 27 end z) z
where a.pct > 0 and a.s <= a.asof and z.z >= a.s
  and not exists (select 1 from pl_progress x where x.id = pg_temp.i('pr'||a.id||d::date));

-- ───── CRM tenders ─────
insert into crm_tenders(id, org_id, title, client, stage, amount, currency, probability, due_date, lost_reason, note, contact, created_by)
select pg_temp.i('tnd'||n), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid, (select name from projects where id = pid), client, 'won', c, cur, 100, sd - 90, null, 'Sözleşmeye dönüştü', 'İşveren proje ofisi (demo)', 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid from p
union all select pg_temp.i('tndx'||k), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid, t, cl, st, a, cu, pr, dd::date, lr, 'Demo teklif', 'İş geliştirme ekibi (demo)', 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid from (values
 (1,'Metro depo sahası','Marmara Ulaşım İdaresi (demo)','preparing',2400000000,'TRY',40,'2027-01-20',null),
 (2,'Atık su arıtma tesisi','Güney Su İdaresi (demo)','submitted',120000000,'USD',35,'2026-11-15',null),
 (3,'Veri merkezi inşaatı','Rhein Daten Demo GmbH','lead',90000000,'EUR',15,'2027-03-10',null),
 (4,'Liman genişletme','Akdeniz Liman İşletmesi (demo)','preparing',3800000000,'TRY',30,'2027-02-05',null),
 (5,'Üniversite kampüsü','Zagros Eğitim Vakfı (demo)','submitted',140000000,'USD',50,'2026-10-30',null),
 (6,'Havalimanı terminali','Kama Bölge İdaresi (demo)','lost',260000000,'EUR',0,'2026-06-15','Fiyat: en düşük teklifin %7 üzerinde'),
 (7,'Sanayi tesisi EPC','Don Kimya (demo)','lost',75000000,'USD',0,'2026-04-20','Finansman koşulu karşılanamadı'),
 (8,'Konut kentsel dönüşüm','Bursa Dönüşüm Kooperatifi (demo)','lead',950000000,'TRY',20,'2027-04-01',null)
) x(k,t,cl,st,a,cu,pr,dd,lr)
on conflict (id) do nothing;

set constraints all immediate;
commit;
