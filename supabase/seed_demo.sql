-- SOPS008XA · anonim örnek proje. Tüm işlem verisini siler, ana veri ve kullanıcılar kalır. Firma adları kurgusaldır.
-- Truncating projects also empties every table that points to it; keep organisation-wide permissions.
create temp table _mp as select * from public.member_profiles where project_id is null;
create temp table _mo as select * from public.member_overrides where project_id is null;
create temp table _ur as select * from public.user_roles; create temp table _bi as select * from public.budget_items; create temp table _bcc as select * from public.budget_cost_codes;
truncate table public.daily_report_lines, public.daily_reports, public.timesheets, public.equipment_logs, public.equipment, public.ncr, public.inspection_requests, public.hse_events, public.work_permits, public.documents_register,
  public.hakedis_lines, public.hakedis, public.invoice_lines, public.invoices, public.cost_forecasts, public.budget_lines,
  public.stock_moves, public.stock_docs, public.inventory_items, public.shipments, public.po_lines, public.po, public.mr_lines, public.mr, public.rfq, public.module_records, public.vendors, public.projects cascade;
insert into public.member_profiles select * from _mp on conflict do nothing;
insert into public.member_overrides select * from _mo on conflict do nothing;

insert into public.wps_nodes(code, name, parent_code) values ('03.01','Temel ve bodrum','03'),('03.02','Betonarme karkas','03'),('06.01','Sıhhi tesisat','06'),('06.02','HVAC','06'),('07.01','Kuvvetli akım','07'),('07.02','Zayıf akım','07') on conflict (code) do nothing;

do $$
declare
  pj uuid; wh uuid; v1 uuid; v2 uuid; v3 uuid; v4 uuid; v5 uuid; mr1 uuid; po1 uuid; po2 uuid; po3 uuid; h1 uuid; h2 uuid; inv uuid; dr uuid; eq uuid; sd uuid; l record; i int := 0; usr uuid := (select id from profiles order by created_at limit 1);
begin
  insert into projects(job_no, name, country) values ('10001','Örnek karma kullanım projesi (demo)','TR') returning id into pj;
  insert into warehouses(project_id, code, name, kind) values (pj,'ANA-1','Şantiye ana ambarı','main') returning id into wh;
  insert into locations(warehouse_id, code) values (wh,'A-01'),(wh,'A-02'),(wh,'SAHA') on conflict do nothing;
  insert into budget_items(code, name, project_id) select code, name, pj from _bi on conflict do nothing;
  insert into budget_cost_codes select * from _bcc on conflict do nothing;
  insert into user_roles(user_id, role_name, project_id) select user_id, role_name, case when project_id is null then null else pj end from _ur on conflict do nothing;
  insert into warehouse_users(user_id, warehouse_id) select distinct user_id, wh from _ur on conflict do nothing;
  insert into vendors(name, vendor_type, country, city, status, payment_terms) values
    ('Örnek Hazır Beton A.Ş.','supplier','TR','İstanbul','approved','30 gün') returning id into v1;
  insert into vendors(name, vendor_type, country, city, status, payment_terms) values ('Örnek Demir Çelik Ltd.','supplier','TR','Kocaeli','approved','Peşin %30, 60 gün') returning id into v2;
  insert into vendors(name, vendor_type, country, city, status, payment_terms) values ('Örnek Mekanik Taahhüt','subcontractor','TR','Ankara','approved','Hakediş, 45 gün') returning id into v3;
  insert into vendors(name, vendor_type, country, city, status, payment_terms) values ('Örnek Elektrik Taahhüt','subcontractor','TR','İzmir','approved','Hakediş, 45 gün') returning id into v4;
  insert into vendors(name, vendor_type, country, city, status, payment_terms) values ('Örnek Vinç Kiralama','service','TR','İstanbul','approved','Aylık') returning id into v5;

  -- bütçe
  insert into budget_lines(project_id, wps_code, cost_code, budget_item, description, original_amount, approved_changes) values
    (pj,'01','01-010','BLIO-02','Şantiye genel giderleri',18000000,0),(pj,'03.01','03-100','BLIO-01','Temel betonu ve donatı',42000000,2500000),
    (pj,'03.02','03-100','BLIO-01','Karkas betonarme',96000000,0),(pj,'05.02','05-020','BLIO-01','Tuğla duvar',14000000,0),
    (pj,'06.01',null,null,'Sıhhi tesisat taşeronu',31000000,0),(pj,'06.02',null,null,'HVAC taşeronu',38000000,0),(pj,'07.01',null,null,'Kuvvetli akım taşeronu',27000000,0),(pj,'07.02',null,null,'Zayıf akım',9000000,0);
  insert into cost_forecasts(project_id, wps_code, etc_amount, basis, notes) values (pj,'03.02',99000000,'trend','Demir fiyat artışı nedeniyle tahmin yükseltildi');

  -- malzeme talebi
  insert into mr(originator, project_id, division, mr_type, commodity, title, wps_code, status, budget_item, category_code, ros_date) values (usr,pj,'200','MR','CIV1','Temel ve karkas betonu ile donatı','03.01','approved','BLIO-01','CN01', current_date + 20) returning id into mr1;
  insert into mr_lines(mr_id, item_no, description, qty, unit, cost_code, wps_code, est_unit_price, currency, material_type) values
    (mr1,1,'Hazır beton C30/37',2400,'M3','03-100','03.01',3100,'TRY','permanent'),(mr1,2,'Nervürlü inşaat demiri B500C Ø12-Ø32',380,'TON','03-100','03.01',24500,'TRY','permanent');

  -- siparişler (onaylı)
  insert into po(created_by, originator, project_id, vendor_id, title, currency, status, division, commodity, po_type, budget_item, bidding_type, retention_pct, advance_pct) values (usr,usr,pj,v1,'Hazır beton C30/37 çerçeve','TRY','approved','200','CIV1','PO','BLIO-01','competitive',0,0) returning id into po1;
  insert into po_lines(po_id, item_no, description, qty, unit, unit_price, vat_pct, cost_code, wps_code, ros_date) values (po1,1,'Hazır beton C30/37 (pompa dahil)',2400,'M3',3050,20,'03-100','03.01',current_date+15);
  insert into po_payment_plan(po_id, description, pay_type, amount, due_date) values (po1,'Aylık döküm faturaları 1','progress',2400000,current_date+10),(po1,'Aylık döküm faturaları 2','progress',2600000,current_date+40),(po1,'Aylık döküm faturaları 3','progress',2320000,current_date+70);
  insert into po(created_by, originator, project_id, vendor_id, title, currency, status, division, commodity, po_type, budget_item, bidding_type, retention_pct, advance_pct) values (usr,usr,pj,v3,'Sıhhi tesisat ve HVAC taşeron sözleşmesi','TRY','approved','200','M100','SC','BLIO-01','competitive',5,10) returning id into po2;
  insert into po_lines(po_id, item_no, description, qty, unit, unit_price, vat_pct, wps_code) values
    (po2,1,'Pis su ve yağmur suyu tesisatı',1,'LS',8500000,20,'06.01'),(po2,2,'Temiz su tesisatı (m)',6200,'M',1150,20,'06.01'),(po2,3,'Klima santrali montajı',6,'EA',950000,20,'06.02'),(po2,4,'Kanal imalatı ve montajı (m2)',14000,'M2',1480,20,'06.02');
  insert into po_payment_plan(po_id, description, pay_type, amount, due_date) values (po2,'Avans %10','advance',4100000,current_date-20),(po2,'Hakediş 1','progress',6000000,current_date+15),(po2,'Hakediş 2','progress',9000000,current_date+45),(po2,'Teminat iadesi','retention',2050000,current_date+400);
  insert into po(created_by, originator, project_id, vendor_id, title, currency, status, division, commodity, po_type, bidding_type) values (usr,usr,pj,v2,'İnşaat demiri','EUR','approved','200','CIV1','PO','competitive') returning id into po3;
  insert into po_lines(po_id, item_no, description, qty, unit, unit_price, vat_pct, cost_code, wps_code) values (po3,1,'B500C Ø12-Ø32',380,'TON',640,20,'03-100','03.01');
  insert into po_payment_plan(po_id, description, pay_type, amount, due_date) values (po3,'Peşinat %30','advance',72960,current_date+5),(po3,'Teslimde','delivery',170240,current_date+35);

  -- ambar girişi: beton 900 m3
  insert into stock_docs(doc_type, number, project_id, doc_date, warehouse_id, vendor_id, delivery_note_no, status) values ('receipt','GR-DEMO-0001',pj,current_date-3,wh,v1,'İRS-5521','approved') returning id into sd;
  for l in select ii.id from inventory_items ii join po_lines pl on pl.id = ii.po_line_id where pl.po_id = po1 loop
    insert into stock_moves(doc_id, inventory_item_id, warehouse_id, qty) values (sd, l.id, wh, 900);
  end loop;
  -- fatura (eşleşmeli) ve istisnalı fatura
  insert into invoices(project_id, vendor_id, po_id, invoice_no, invoice_date, due_date, currency, status) values (pj,v1,po1,'DMO2026000101',current_date-2,current_date+28,'TRY','received') returning id into inv;
  insert into invoice_lines(invoice_id, po_line_id, description, qty, unit_price) select inv, id, description, 800, unit_price from po_lines where po_id = po1;
  update invoices set net_amount = 800*3050, vat_amount = 800*3050*0.2, status = 'matched' where id = inv;
  insert into invoices(project_id, vendor_id, po_id, invoice_no, invoice_date, due_date, currency, status) values (pj,v1,po1,'DMO2026000102',current_date-1,current_date+29,'TRY','received') returning id into inv;
  insert into invoice_lines(invoice_id, po_line_id, description, qty, unit_price) select inv, id, description, 150, 3120 from po_lines where po_id = po1;
  update invoices set net_amount = 150*3120, vat_amount = 150*3120*0.2, status = 'exception' where id = inv;

  -- hakediş 1 (onaylı) ve 2 (taslak)
  insert into hakedis(created_by, po_id, period_no, period_start, period_end, status, retention_pct, advance_deduction, vat_pct) values (usr,po2,1,current_date-60,current_date-31,'approved',5,600000,20) returning id into h1;
  insert into hakedis_lines(hakedis_id, po_line_id, cum_qty) select h1, id, case item_no when 1 then 0.3 when 2 then 1500 when 3 then 0 else 2500 end from po_lines where po_id = po2;
  insert into hakedis(created_by, po_id, period_no, period_start, period_end, status, retention_pct, advance_deduction, price_escalation, vat_pct) values (usr,po2,2,current_date-30,current_date-1,'draft',5,800000,120000,20) returning id into h2;
  insert into hakedis_lines(hakedis_id, po_line_id, cum_qty) select h2, id, case item_no when 1 then 0.55 when 2 then 2900 when 3 then 2 else 5200 end from po_lines where po_id = po2;

  -- saha
  insert into equipment(project_id, code, name, eq_type, ownership, vendor_id, hour_meter, status, daily_rate, next_service_hours) values (pj,'VNC-01','Kule vinç 12 t','crane','rental',v5,4210,'working',28000,4300) returning id into eq;
  insert into equipment(project_id, code, name, eq_type, ownership, hour_meter, status, daily_rate, next_service_hours) values (pj,'EKS-01','Paletli ekskavatör 30 t','excavator','own',8870,'working',15000,8800),(pj,'JEN-01','Jeneratör 250 kVA','generator','own',1210,'idle',3500,1500);
  for i in 0..4 loop
    insert into timesheets(project_id, work_date, crew, trade, vendor_id, wps_code, cost_code, headcount, hours, overtime_hours) values
      (pj,current_date-i,'Kalıp ekibi 1','formwork',null,'03.02','03-100',14,8,case when i=0 then 2 else 0 end),(pj,current_date-i,'Demir ekibi','rebar',null,'03.02','03-100',11,8,0),
      (pj,current_date-i,'Tesisat ekibi','fitter',v3,'06.01',null,9,8,0),(pj,current_date-i,'Elektrik ekibi','electrician',v4,'07.01',null,7,8,0);
    insert into equipment_logs(equipment_id, log_date, meter_reading, hours, idle_hours, fuel_lt, operator, wps_code) values (eq,current_date-i,4210-i*9,8,1,0,'Operatör A','03.02');
  end loop;
  insert into daily_reports(project_id, report_date, weather, temp_min, temp_max, wind, work_done, planned_tomorrow, delays, status) values (pj,current_date,'Parçalı bulutlu',6,14,'Hafif','B blok 4. kat kolon ve perde kalıbı tamamlandı; 3. kat döşeme betonu döküldü (210 m3).','4. kat döşeme kalıbı ve donatısı.','Mimari revizyon bekleniyor: çekirdek perde boşlukları (RFI açık).','submitted') returning id into dr;
  insert into daily_report_lines(report_id, category, description, qty, unit, wps_code) values (dr,'concrete','B blok 3. kat döşeme C30/37',210,'M3','03.02'),(dr,'progress','4. kat kolon kalıbı',38,'ADET','03.02'),(dr,'material','İnşaat demiri teslimatı Ø16',42,'TON','03.02'),(dr,'delay','Çekirdek perde boşluk detayları için bilgi bekleniyor',null,null,'03.02');
  insert into ncr(project_id, number, title, discipline, location, wps_code, severity, raised_by, vendor_id, description, due_date, status) values
    (pj,'NCR-2026-0001','Kolon paspayı yetersiz','CIV','B blok 3. kat aks C/4','03.02','major','Kalite mühendisi',null,'Paspayı 25 mm yerine 15 mm ölçüldü.',current_date+5,'action'),
    (pj,'NCR-2026-0002','Pis su borusu eğimi hatalı','PIP','A blok bodrum','06.01','minor','Saha mühendisi',v3,'Eğim %1 yerine %0,5.',current_date-2,'open');
  insert into inspection_requests(project_id, number, discipline, activity, location, wps_code, itp_ref, requested_date, inspection_date, inspector, result) values
    (pj,'IR-2026-0001','CIV','Döşeme donatı kontrolü','B blok 3. kat','03.02','ITP-CIV-04 H',current_date-1,current_date-1,'Kontrol mühendisi','accepted'),
    (pj,'IR-2026-0002','CIV','Kolon kalıp ve donatı kontrolü','B blok 4. kat','03.02','ITP-CIV-03 H',current_date,null,null,'pending');
  insert into hse_events(project_id, number, event_date, event_type, severity, location, description, status) values
    (pj,'HSE-2026-0001',current_date-4,'near_miss','high','B blok 3. kat kenar','Korkuluk eksik döşeme kenarında malzeme düşmesi.','closed'),
    (pj,'HSE-2026-0002',current_date-1,'observation','medium','Ambar','Forklift yaya yolunda park edilmiş.','open');
  insert into work_permits(project_id, number, permit_type, location, description, valid_from, valid_to, issuer, receiver, status) values
    (pj,'PTW-2026-0001','hot','A blok bodrum','Boru kaynağı; yangın söndürücü ve gözcü',current_date + time '08:00',current_date + time '18:00','İSG uzmanı','Tesisat formeni','open'),
    (pj,'PTW-2026-0002','height','B blok cephe','Cephe iskelesinde çalışma',current_date - 1 + time '08:00',current_date - 1 + time '18:00','İSG uzmanı','Kalıp formeni','open');
  insert into documents_register(project_id, number, title, discipline, doc_type, rev, status, review_code, originator, transmittal_no, issued_date, due_date) values
    (pj,'10001-STR-DWG-0301','B blok 3. kat kalıp planı','STR','DWG','02','IFC','A','Proje ofisi','TR-0012',current_date-20,current_date-6),
    (pj,'10001-STR-DWG-0401','B blok 4. kat kalıp planı','STR','DWG','01','IFA',null,'Proje ofisi','TR-0019',current_date-8,current_date-1),
    (pj,'10001-MEC-MS-0002','Tesisat montaj yöntem açıklaması','MEC','MS','00','IFR','C','Örnek Mekanik Taahhüt','TR-0021',current_date-10,current_date-3);
  insert into exchange_rates(currency, rate_try, rate_date) values ('EUR', 45, current_date) on conflict do nothing;
end $$;
drop table _ur; drop table _bi; drop table _bcc;
