-- SOPS008XA · Equipment (Makina Ekipman) demo verisi. seed_demo.sql'den sonra çalıştırılır; tekrar çalıştırılabilir (eq_* tablolarını sıfırlar).
-- Firma, kişi ve seri numaraları kurgusaldır. Tarihler bugüne göre üretilir: demo her gün güncel görünür.
truncate table public.eq_charges, public.eq_tool_checkouts, public.eq_usage, public.eq_inspections, public.eq_work_orders, public.eq_pm_plans,
  public.eq_documents, public.eq_assignments, public.eq_requests, public.eq_rentals, public.eq_assets, public.eq_operators restart identity cascade;
delete from public.eq_counters;

do $$
declare
  p1 uuid; p2 uuid; p3 uuid; vr uuid; vr2 uuid; vk uuid; vs uuid; adm uuid; ra record; rx record; rr record;
  vd date; vh numeric; sb numeric; bk numeric; mt numeric; od numeric; fl numeric; vk2 int; vn int; op uuid; wo uuid; rid uuid;
  wps text[] := array['02', '03.01', '03.02', '05.02', '06.01', '07.01'];
  ccs text[] := array['02-110', '03-100', '03-210', '05-020', '06-010', '07-010'];
begin
  perform set_config('eq.bypass_lock', 'on', true);
  select id into adm from profiles where role = 'admin' and status = 'active' order by created_at limit 1;
  if adm is not null then perform set_config('request.jwt.claim.sub', adm::text, true); end if;

  -- Projeler
  select id into p1 from projects where job_no = '10001';
  if p1 is null then insert into projects(job_no, name, country) values ('10001', 'Örnek karma kullanım projesi (demo)', 'TR') returning id into p1; end if;
  insert into projects(job_no, name, country) values ('10002', 'Örnek rafineri genişleme EPC (demo)', 'TR') on conflict (org_id, job_no) do nothing;
  insert into projects(job_no, name, country) values ('10003', 'Örnek metro istasyonu (demo)', 'TR') on conflict (org_id, job_no) do nothing;
  select id into p2 from projects where job_no = '10002';
  select id into p3 from projects where job_no = '10003';

  insert into wps_nodes(code, name, parent_code) values ('02', 'Altyapı', null) on conflict (code) do nothing;
  insert into cost_codes(code, name, wps_code) values
    ('02-110', 'Kazı ve dolgu', '02'), ('03-100', 'Temel betonu', '03'), ('03-210', 'Karkas betonu ve kalıp', '03.02'),
    ('05-020', 'Tuğla duvar', '05.02'), ('06-010', 'Sıhhi tesisat montajı', '06.01'), ('07-010', 'Kuvvetli akım montajı', '07.01')
  on conflict (code) do nothing;

  -- Firmalar
  select id into vr from vendors where name = 'Örnek Vinç Kiralama' limit 1;
  if vr is null then insert into vendors(name, vendor_type, country, status) values ('Örnek Vinç Kiralama', 'service', 'TR', 'approved') returning id into vr; end if;
  select id into vr2 from vendors where name = 'Örnek Makina Kiralama A.Ş.' limit 1;
  if vr2 is null then insert into vendors(name, vendor_type, country, status) values ('Örnek Makina Kiralama A.Ş.', 'service', 'TR', 'approved') returning id into vr2; end if;
  select id into vk from vendors where name = 'Örnek Periyodik Kontrol Ltd.' limit 1;
  if vk is null then insert into vendors(name, vendor_type, country, status) values ('Örnek Periyodik Kontrol Ltd.', 'service', 'TR', 'approved') returning id into vk; end if;
  select id into vs from vendors where vendor_type = 'subcontractor' order by created_at limit 1;

  -- Departman ekipleri (O-01: merkez + proje)
  insert into teams(code, name, scope, project_id, department) values
    ('EQP-10001', 'Makina Ekipman · 10001', 'project', p1, 'EQUIPMENT'), ('EQP-10002', 'Makina Ekipman · 10002', 'project', p2, 'EQUIPMENT'), ('EQP-10003', 'Makina Ekipman · 10003', 'project', p3, 'EQUIPMENT')
  on conflict (code) do nothing;
  insert into teams(code, name, scope, department) values ('EQP-CENTRAL', 'Makina Ekipman · Merkez', 'central', 'EQUIPMENT') on conflict (code) do nothing;
  if adm is not null then insert into team_members(team_code, user_id) values ('EQP-CENTRAL', adm) on conflict do nothing; end if;

  -- Operatörler
  insert into eq_operators(name, employer_vendor_id, employee_no, cert_type, cert_no, cert_expires, classes) values
    ('Operatör Ali K.', null, 'P-1021', 'MYK', 'MYK-24-118201', current_date + 410, '{EXC,LDR,DOZ}'),
    ('Operatör Mehmet T.', null, 'P-1022', 'MYK', 'MYK-23-090114', current_date + 95, '{EXC,GRD,RLR}'),
    ('Operatör Hasan Y.', null, 'P-1030', 'MYK', 'MYK-22-044871', current_date - 12, '{MCR,TLH}'),
    ('Operatör Murat D.', null, 'P-1031', 'MYK', 'MYK-24-120554', current_date + 640, '{MCR,TCR}'),
    ('Operatör Kemal S.', null, 'P-1040', 'MYK', 'MYK-25-002318', current_date + 900, '{PLT,TLH}'),
    ('Operatör Emre B.', null, 'P-1041', 'MYK', 'MYK-23-077402', current_date + 21, '{PMP}'),
    ('Şoför Burak A.', null, 'P-1050', 'DRIVER', 'G-34-88120', current_date + 1200, '{TRK,VEH}'),
    ('Şoför Selim Ö.', null, 'P-1051', 'DRIVER', 'G-06-11873', current_date + 300, '{TRK,VEH}'),
    ('Vinç operatörü (kiralık) Cem R.', vr, null, 'MYK', 'MYK-24-101900', current_date + 500, '{MCR}'),
    ('Operatör (taşeron) Yusuf E.', vs, null, 'MYK', 'MYK-23-065012', current_date + 160, '{EXC,LDR}');

  -- Ekipman listesi: kod, ad, sınıf, mülkiyet, marka, model, yıl, seri, plaka, kapasite, alım bedeli
  for ra in select * from (values
    ('EQ-EXC-0001', 'Paletli ekskavatör 30 t', 'EXC', 'OWN', 'Örnekmak', 'PX330', 2021, 'PX330-21-0042', null, '30 t · 1,6 m³', 238000),
    ('EQ-EXC-0002', 'Paletli ekskavatör 22 t', 'EXC', 'OWN', 'Örnekmak', 'PX220', 2019, 'PX220-19-0117', null, '22 t · 1,1 m³', 171000),
    ('EQ-EXC-0003', 'Lastikli ekskavatör 18 t', 'EXC', 'OWN', 'Örnekmak', 'WX180', 2022, 'WX180-22-0008', '34 EKS 118', '18 t', 158000),
    ('EQ-EXC-0004', 'Mini ekskavatör 5 t', 'EXC', 'OWN', 'Minimak', 'M55', 2023, 'M55-23-3321', null, '5 t', 62000),
    ('EQ-EXC-0005', 'Paletli ekskavatör 45 t (kiralık)', 'EXC', 'RENT', 'Örnekmak', 'PX450', 2020, 'PX450-20-0201', null, '45 t · 2,4 m³', null),
    ('EQ-DOZ-0001', 'Dozer D6 sınıfı', 'DOZ', 'OWN', 'Dozmak', 'D60', 2018, 'D60-18-1190', null, '20 t', 265000),
    ('EQ-LDR-0001', 'Lastikli yükleyici 3,5 m³', 'LDR', 'OWN', 'Yükmak', 'L350', 2020, 'L350-20-0420', null, '3,5 m³', 189000),
    ('EQ-LDR-0002', 'Beko loder', 'LDR', 'OWN', 'Yükmak', 'BL4', 2021, 'BL4-21-2210', '34 BKL 21', '1 m³', 88000),
    ('EQ-GRD-0001', 'Greyder 14 ft', 'GRD', 'OWN', 'Greymak', 'G140', 2017, 'G140-17-0077', null, '14 ft', 210000),
    ('EQ-RLR-0001', 'Toprak silindiri 12 t', 'RLR', 'OWN', 'Silmak', 'S12', 2019, 'S12-19-0311', null, '12 t', 96000),
    ('EQ-MCR-0001', 'Mobil vinç 100 t', 'MCR', 'OWN', 'Vinçmak', 'AT100', 2019, 'AT100-19-0012', '34 VNC 100', '100 t', 820000),
    ('EQ-MCR-0002', 'Mobil vinç 50 t', 'MCR', 'OWN', 'Vinçmak', 'AT50', 2016, 'AT50-16-0090', '34 VNC 050', '50 t', 410000),
    ('EQ-MCR-0003', 'Paletli vinç 250 t (operatörlü kiralık)', 'MCR', 'RENT_WET', 'Vinçmak', 'CC250', 2018, 'CC250-18-0004', null, '250 t', null),
    ('EQ-TCR-0001', 'Kule vinç 12 t · 65 m', 'TCR', 'OWN', 'Kulemak', 'K650', 2020, 'K650-20-0033', null, '12 t · 65 m bom', 540000),
    ('EQ-TCR-0002', 'Kule vinç 8 t · 55 m', 'TCR', 'RENT', 'Kulemak', 'K550', 2017, 'K550-17-0101', null, '8 t · 55 m bom', null),
    ('EQ-PLT-0001', 'Makaslı platform 12 m', 'PLT', 'OWN', 'Platmak', 'SC12', 2022, 'SC12-22-0551', null, '12 m · 320 kg', 31000),
    ('EQ-PLT-0002', 'Eklemli platform 20 m', 'PLT', 'OWN', 'Platmak', 'AB20', 2021, 'AB20-21-0088', null, '20 m · 230 kg', 74000),
    ('EQ-PLT-0003', 'Makaslı platform 10 m (kiralık)', 'PLT', 'RENT', 'Platmak', 'SC10', 2023, 'SC10-23-1200', null, '10 m', null),
    ('EQ-TLH-0001', 'Telehandler 4 t · 17 m', 'TLH', 'OWN', 'Telemak', 'T417', 2021, 'T417-21-0210', null, '4 t · 17 m', 112000),
    ('EQ-PMP-0001', 'Beton pompası 42 m', 'PMP', 'OWN', 'Pompmak', 'BP42', 2020, 'BP42-20-0019', '34 BTP 42', '42 m · 160 m³/sa', 365000),
    ('EQ-TRK-0001', 'Damperli kamyon 8×4', 'TRK', 'OWN', 'Kamyonmak', 'D410', 2020, 'D410-20-7781', '34 DMP 001', '25 m³', 128000),
    ('EQ-TRK-0002', 'Damperli kamyon 8×4', 'TRK', 'OWN', 'Kamyonmak', 'D410', 2020, 'D410-20-7782', '34 DMP 002', '25 m³', 128000),
    ('EQ-TRK-0003', 'Damperli kamyon 6×4', 'TRK', 'OWN', 'Kamyonmak', 'D330', 2018, 'D330-18-5520', '34 DMP 003', '18 m³', 96000),
    ('EQ-TRK-0004', 'Damperli kamyon 8×4 (taşeron)', 'TRK', 'SUBCON', 'Kamyonmak', 'D410', 2017, 'D410-17-1121', '06 TSR 410', '25 m³', null),
    ('EQ-VEH-0001', 'Çift kabin pikap', 'VEH', 'OWN', 'Arabamak', 'PK2', 2023, 'PK2-23-9001', '34 PKP 230', '5 kişi', 38000),
    ('EQ-VEH-0002', 'Panelvan', 'VEH', 'OWN', 'Arabamak', 'PV1', 2022, 'PV1-22-4410', '34 PNV 220', '3 kişi', 33000),
    ('EQ-GEN-0001', 'Jeneratör 500 kVA', 'GEN', 'OWN', 'Enermak', 'G500', 2019, 'G500-19-0060', null, '500 kVA', 74000),
    ('EQ-GEN-0002', 'Jeneratör 250 kVA', 'GEN', 'OWN', 'Enermak', 'G250', 2021, 'G250-21-0210', null, '250 kVA', 41000),
    ('EQ-GEN-0003', 'Jeneratör 100 kVA', 'GEN', 'OWN', 'Enermak', 'G100', 2022, 'G100-22-0333', null, '100 kVA', 19000),
    ('EQ-CMP-0001', 'Dizel kompresör 12 bar', 'CMP', 'OWN', 'Havamak', 'K12', 2020, 'K12-20-0144', null, '12 m³/dk', 28000),
    ('EQ-WLD-0001', 'Dizel kaynak makinesi 400 A', 'WLD', 'OWN', 'Kaymak', 'W400', 2021, 'W400-21-0612', null, '400 A', 9000),
    ('EQ-WLD-0002', 'İnverter kaynak makinesi 300 A', 'WLD', 'OWN', 'Kaymak', 'I300', 2023, 'I300-23-1701', null, '300 A', 2400),
    ('EQ-LTW-0001', 'Işık kulesi 4×1000 W', 'LTW', 'OWN', 'Işıkmak', 'L4', 2022, 'L4-22-0901', null, '9 m', 7600),
    ('EQ-LTW-0002', 'Işık kulesi 4×1000 W', 'LTW', 'OWN', 'Işıkmak', 'L4', 2022, 'L4-22-0902', null, '9 m', 7600),
    ('EQ-TOL-0001', 'Kırıcı delici 8 kg', 'TOL', 'OWN', 'Aletmak', 'KD8', 2024, 'KD8-24-0101', null, '8 kg', 1100),
    ('EQ-TOL-0002', 'Kırıcı delici 8 kg', 'TOL', 'OWN', 'Aletmak', 'KD8', 2024, 'KD8-24-0102', null, '8 kg', 1100),
    ('EQ-TOL-0003', 'Akülü darbeli matkap seti', 'TOL', 'OWN', 'Aletmak', 'AM18', 2025, 'AM18-25-0440', null, '18 V', 420),
    ('EQ-TOL-0004', 'Avuç taşlama 230 mm', 'TOL', 'OWN', 'Aletmak', 'T230', 2024, 'T230-24-2201', null, '2400 W', 160),
    ('EQ-TOL-0005', 'Beton vibratörü', 'TOL', 'OWN', 'Aletmak', 'VB50', 2023, 'VB50-23-0067', null, 'Ø50 mm', 640),
    ('EQ-TOL-0006', 'Karot makinesi', 'TOL', 'OWN', 'Aletmak', 'KR2', 2022, 'KR2-22-0012', null, 'Ø200 mm', 2100),
    ('EQ-MSR-0001', 'Total station', 'MSR', 'OWN', 'Ölçmak', 'TS2', 2021, 'TS2-21-0031', null, '2"', 14800),
    ('EQ-MSR-0002', 'Nivo (otomatik)', 'MSR', 'OWN', 'Ölçmak', 'N24', 2022, 'N24-22-0410', null, '24×', 900),
    ('EQ-MSR-0003', 'Tork anahtarı 200–1000 Nm', 'MSR', 'OWN', 'Ölçmak', 'TA1000', 2023, 'TA1000-23-0077', null, '1000 Nm', 1300)
  ) v(code, name, cls, own, make, model, yr, sn, plate, cap, cost) loop
    insert into eq_assets(code, name, class_code, ownership, make, model, year, serial_no, plate, capacity, purchase_cost, purchase_date, book_value, yard, currency,
      vendor_id, hour_meter, odometer)
    values (ra.code, ra.name, ra.cls, ra.own, ra.make, ra.model, ra.yr, ra.sn, ra.plate, ra.cap, ra.cost, case when ra.cost is not null then make_date(ra.yr, 3, 1) end,
      case when ra.cost is not null then round(ra.cost * greatest(0.15, 1 - 0.12 * (extract(year from current_date) - ra.yr))) end, 'Tuzla merkez yard', 'EUR',
      case ra.own when 'RENT' then vr2 when 'RENT_WET' then vr when 'SUBCON' then vs end,
      case when ra.cls in ('TOL', 'MSR', 'WLD') then null else 800 + (abs(hashtext(ra.code)) % 7000) end,
      case when ra.cls in ('TRK', 'VEH') then 40000 + (abs(hashtext(ra.code || 'km')) % 160000) end);
  end loop;

  -- Belgeler: sınıfın zorunlu belgeleri + kılavuz. Bitiş tarihleri dağınık: birkaçı geçmiş / yaklaşmış. İki ekipmanda periyodik kontrol hiç yok.
  insert into eq_documents(asset_id, doc_type, number, issuer, issued_on, expires_on, note)
  select a.id, t.doc_type,
    case t.doc_type when 'PERIODIC' then 'PK-' || to_char(current_date, 'YY') || '-' || lpad((abs(hashtext(a.code)) % 90000)::text, 5, '0')
      when 'INSURANCE' then 'IMM-' || (abs(hashtext(a.code || 'i')) % 900000) when 'TRAFFIC' then 'TRF-' || (abs(hashtext(a.code || 't')) % 900000)
      when 'LOAD_CHART' then a.model || '-LC' when 'REGISTRATION' then 'RHS-' || coalesce(a.plate, a.code) when 'VEH_INSPECTION' then 'TÜV-' || (abs(hashtext(a.code || 'm')) % 90000)
      when 'CALIBRATION' then 'KAL-' || (abs(hashtext(a.code || 'k')) % 90000) else a.model || '-OM' end,
    case t.doc_type when 'PERIODIC' then 'Örnek Periyodik Kontrol Ltd.' when 'INSURANCE' then 'Örnek Sigorta A.Ş.' when 'TRAFFIC' then 'Örnek Sigorta A.Ş.'
      when 'CALIBRATION' then 'Örnek Kalibrasyon Lab.' when 'VEH_INSPECTION' then 'Araç muayene istasyonu' else a.make end,
    e.exp - 365,
    case when t.doc_type in ('LOAD_CHART', 'MANUAL', 'REGISTRATION') then null else e.exp end,
    null
  from eq_assets a join eq_classes c on c.code = a.class_code
  cross join lateral unnest(c.required_docs || array['MANUAL']) t(doc_type)
  cross join lateral (select current_date + ((abs(hashtext(a.code || t.doc_type)) % 420) - 45) exp) e
  where not (a.code in ('EQ-GEN-0003', 'EQ-PLT-0003') and t.doc_type = 'PERIODIC');
  -- Bilerek: 100 t vincin periyodik kontrolü 9 gün önce bitti (sahada → kilit uyarısı); total station kalibrasyonu 12 gün sonra bitiyor.
  update eq_documents set expires_on = current_date - 9 where doc_type = 'PERIODIC' and asset_id = (select id from eq_assets where code = 'EQ-MCR-0001');
  update eq_documents set expires_on = current_date + 12 where doc_type = 'CALIBRATION' and asset_id = (select id from eq_assets where code = 'EQ-MSR-0001');
  update eq_documents set expires_on = current_date + 200 where doc_type in ('PERIODIC', 'INSURANCE') and asset_id in (select id from eq_assets where code in ('EQ-EXC-0001', 'EQ-TCR-0001', 'EQ-PMP-0001', 'EQ-LDR-0001'));
  insert into eq_documents(operator_id, doc_type, number, issuer, expires_on) select id, 'OPERATOR_CERT', cert_no, case cert_type when 'DRIVER' then 'Emniyet' else 'MYK yetkili belgelendirme kuruluşu' end, cert_expires from eq_operators;

  -- Dış kiralamalar → kiralık ekipmanlar
  insert into eq_rentals(vendor_id, project_id, class_code, description, wet, mr_code, po_code, rate_basis, rate, currency, min_days, markup_pct, on_hire, planned_off_hire, status, asset_id, note)
  select v.vid, v.pid, a.class_code, a.name, v.wet, v.mr, v.po, v.basis, v.rate, 'EUR', v.mind, 5, current_date - v.since, current_date + v.left_days, 'ON_HIRE', a.id, v.note
  from (values
    ('EQ-EXC-0005', vr2, p2, false, '10002-200-MR-EQP1-00004', '10002-PO-0031', 'MONTH', 9400::numeric, 30, 64, 26, 'Kazı pikinde ek kapasite'),
    ('EQ-MCR-0003', vr, p2, true, '10002-200-MR-EQP1-00007', '10002-PO-0044', 'DAY', 3900::numeric, 14, 18, 9, 'Reaktör montajı ağır kaldırma · operatör ve rigger dahil'),
    ('EQ-TCR-0002', vr2, p3, false, '10003-200-MR-EQP1-00002', '10003-PO-0012', 'MONTH', 7200::numeric, 90, 150, 120, 'İstasyon kaba inşaat'),
    ('EQ-PLT-0003', vr2, p1, false, '10001-200-MR-EQP1-00011', '10001-PO-0090', 'DAY', 70::numeric, 7, 41, -6, 'İnce işler · iade tarihi geçti')
  ) v(code, vid, pid, wet, mr, po, basis, rate, mind, since, left_days, note)
  join eq_assets a on a.code = v.code;
  update eq_assets a set rental_id = r.id from eq_rentals r where r.asset_id = a.id;

  -- PM planları (sınıf düzeyi)
  insert into eq_pm_plans(class_code, name, every_hours, every_days, tasks)
  select c.code, '250 saat servisi', 250, null::int, '{"Motor yağı ve filtresi","Yakıt filtresi","Gresleme","Hidrolik seviye ve kaçak","Hava filtresi temizliği"}'::text[] from eq_classes c where c.pm_hours = 250
  union all select c.code, '1000 saat servisi', 1000, null::int, '{"Hidrolik yağı ve filtreleri","Şanzıman / diferansiyel yağı","Soğutma suyu","Valf ayarı"}'::text[] from eq_classes c where c.pm_hours = 250 and c.grp in ('HEAVY', 'LIFT')
  union all select c.code, '500 saat servisi', 500, null::int, '{"Motor yağı ve filtresi","Yakıt filtresi","Hava filtresi","Akü ve şarj"}'::text[] from eq_classes c where c.pm_hours = 500
  union all select c.code, 'Periyodik bakım', null::int, c.pm_days, '{"Genel kontrol","Yağ / sıvı seviyeleri","Lastikler ve frenler"}'::text[] from eq_classes c where c.pm_days is not null;

  -- Tahsisler. Her satır: ekipman, proje, kaç gün önce başladı, WPS sırası, durum, operatör
  vn := 0;
  for rx in select * from (values
    ('EQ-EXC-0001', p2, 95, 1, 'ON_SITE'), ('EQ-EXC-0002', p3, 70, 1, 'ON_SITE'), ('EQ-EXC-0003', p1, 120, 2, 'ON_SITE'), ('EQ-EXC-0004', p1, 40, 6, 'ON_SITE'),
    ('EQ-EXC-0005', p2, 64, 1, 'ON_SITE'), ('EQ-DOZ-0001', p2, 88, 1, 'ON_SITE'), ('EQ-LDR-0001', p2, 80, 1, 'ON_SITE'), ('EQ-LDR-0002', p3, 55, 1, 'ON_SITE'),
    ('EQ-GRD-0001', p2, 30, 1, 'ON_SITE'), ('EQ-RLR-0001', p2, 30, 1, 'ON_SITE'), ('EQ-MCR-0001', p2, 50, 3, 'ON_SITE'), ('EQ-MCR-0002', p1, 75, 3, 'ON_SITE'),
    ('EQ-MCR-0003', p2, 18, 3, 'ON_SITE'), ('EQ-TCR-0001', p1, 160, 3, 'ON_SITE'), ('EQ-TCR-0002', p3, 150, 3, 'ON_SITE'), ('EQ-PLT-0001', p1, 35, 5, 'ON_SITE'),
    ('EQ-PLT-0002', p1, 60, 6, 'ON_SITE'), ('EQ-PLT-0003', p1, 41, 4, 'ON_SITE'), ('EQ-TLH-0001', p3, 45, 3, 'ON_SITE'), ('EQ-PMP-0001', p1, 110, 3, 'ON_SITE'),
    ('EQ-TRK-0001', p2, 90, 1, 'ON_SITE'), ('EQ-TRK-0002', p2, 90, 1, 'ON_SITE'), ('EQ-TRK-0003', p3, 60, 1, 'ON_SITE'), ('EQ-TRK-0004', p2, 50, 1, 'ON_SITE'),
    ('EQ-VEH-0001', p2, 200, 1, 'ON_SITE'), ('EQ-VEH-0002', p1, 200, 1, 'ON_SITE'), ('EQ-GEN-0001', p2, 100, 3, 'ON_SITE'), ('EQ-GEN-0002', p3, 70, 3, 'ON_SITE'),
    ('EQ-CMP-0001', p3, 33, 2, 'ON_SITE'), ('EQ-WLD-0001', p2, 60, 5, 'ON_SITE'), ('EQ-LTW-0001', p3, 70, 1, 'ON_SITE'),
    ('EQ-LTW-0002', p1, -3, 1, 'PLANNED'), ('EQ-GEN-0003', p1, -2, 6, 'PLANNED'), ('EQ-WLD-0002', p3, 0, 5, 'MOBILIZING'),
    ('EQ-EXC-0004', p3, 120, 1, 'RETURNED')
  ) v(code, pid, since, w, st) loop
    vn := vn + 1;
    select q.*, c.charge_basis cb, c.rate_hour crh, c.rate_standby_hour crs, c.rate_day crd, c.rate_month crm into ra from eq_assets q join eq_classes c on c.code = q.class_code where q.code = rx.code;
    rr := null; select r2.* into rr from eq_rentals r2 where r2.asset_id = ra.id;
    insert into eq_assignments(asset_id, project_id, wps_code, cost_code, start_date, end_date, actual_start, actual_end, status, charge_basis, rate_hour, rate_standby_hour, rate_day, rate_month, currency, trip_code, note)
    values (ra.id, rx.pid, wps[rx.w], ccs[rx.w], current_date - rx.since, current_date - rx.since + case when rx.st = 'RETURNED' then 75 else 180 end,
      case when rx.st in ('ON_SITE', 'RETURNED') then current_date - rx.since end, case when rx.st = 'RETURNED' then current_date - rx.since + 75 end, rx.st,
      case when rr.id is not null then case rr.rate_basis when 'MONTH' then 'MONTH' when 'DAY' then 'DAY' else 'HOUR' end else ra.cb end,
      coalesce(ra.rate_hour, ra.crh), coalesce(ra.rate_standby_hour, ra.crs),
      case when rr.id is not null and rr.rate_basis = 'DAY' then round(rr.rate * (1 + rr.markup_pct / 100), 2) else coalesce(ra.rate_day, ra.crd) end,
      case when rr.id is not null and rr.rate_basis = 'MONTH' then round(rr.rate * (1 + rr.markup_pct / 100), 2) else coalesce(ra.rate_month, ra.crm) end,
      'EUR', case when rx.st in ('MOBILIZING', 'PLANNED') then 'TRP-' || lpad((300 + vn)::text, 4, '0') end,
      case when rx.st = 'RETURNED' then 'Önceki tahsis: kazı bitti, merkeze döndü' end);
  end loop;
  update eq_assets set status = 'AVAILABLE', project_id = null where id not in (select asset_id from eq_assignments where status in ('ON_SITE', 'MOBILIZING')) and status <> 'DISPOSED';
  update eq_assets a set location = case p.job_no when '10001' then 'Blok A / B' when '10002' then 'Ünite 3 · boru rafı' else 'İstasyon kazı alanı' end
  from projects p where p.id = a.project_id;

  -- Günlük kullanım: sahadaki her gün (pazar hariç). Saatler ekipman koduna göre tekrarlanabilir rastgele.
  for rx in select s.id sid, s.asset_id, s.project_id, s.wps_code, s.cost_code, coalesce(s.actual_start, s.start_date) d0, coalesce(s.actual_end, current_date - 1) d1, a.code, a.class_code, c.grp, a.hour_meter, a.odometer
           from eq_assignments s join eq_assets a on a.id = s.asset_id join eq_classes c on c.code = a.class_code
           where s.status in ('ON_SITE', 'RETURNED') and c.grp <> 'TOOL' order by a.code, s.start_date loop
    mt := coalesce(rx.hour_meter, 0); od := coalesce(rx.odometer, 0);
    select id into op from eq_operators where rx.class_code = any(classes) order by abs(hashtext(name || rx.code)) limit 1;
    vd := rx.d0;
    while vd <= rx.d1 loop
      if extract(isodow from vd) <> 7 then
        vk2 := abs(hashtext(rx.code || vd::text)) % 100;
        vh := case
          when rx.code in ('EQ-GEN-0002', 'EQ-LTW-0001', 'EQ-PLT-0003', 'EQ-CMP-0001') and vd > current_date - 12 then (vk2 % 3) * 0.5      -- atıl: iade önerisi
          when rx.grp = 'POWER' then 8 + (vk2 % 5)
          else 4 + (vk2 % 7) + (vk2 % 2) * 0.5 end;
        sb := case when vk2 < 20 then 2 when vk2 < 35 then 1 else 0 end;
        bk := case when vk2 = 97 then 6 when vk2 = 98 then 3 else 0 end;
        if bk > 0 then vh := greatest(0, vh - bk); end if;
        mt := mt + vh; od := od + case when rx.grp = 'TRANSPORT' then vh * 18 else 0 end;
        fl := round(vh * case rx.class_code when 'EXC' then 17 when 'DOZ' then 24 when 'LDR' then 13 when 'GRD' then 16 when 'RLR' then 9 when 'MCR' then 14 when 'TCR' then 0
          when 'PMP' then 20 when 'TRK' then 15 when 'VEH' then 2 when 'GEN' then 22 when 'CMP' then 9 when 'WLD' then 3 when 'LTW' then 2 when 'TLH' then 8 when 'PLT' then 1 else 5 end, 1);
        insert into eq_usage(asset_id, assignment_id, project_id, work_date, work_hours, standby_hours, breakdown_hours, meter_end, odometer_end, fuel_lt, operator_id, wps_code, cost_code, source)
        values (rx.asset_id, rx.sid, rx.project_id, vd, vh, sb, bk, case when rx.hour_meter is not null then mt end, case when rx.grp = 'TRANSPORT' then od end, fl,
          case when rx.grp in ('POWER') then null else op end, rx.wps_code,
          case when rx.code = 'EQ-EXC-0001' and vk2 % 3 = 0 then '03-100' else rx.cost_code end,
          case when rx.grp in ('HEAVY', 'LIFT', 'TRANSPORT') and vk2 % 4 = 0 then 'TELEMATICS' else 'OPERATOR' end);
      end if;
      vd := vd + 1;
    end loop;
  end loop;
  update eq_usage u set operator_name = o.name from eq_operators o where o.id = u.operator_id and u.operator_name is null;

  -- Tamamlanmış PM iş emirleri: son servis sayaçtan 40–300 saat önce (bazıları gecikmiş olsun)
  insert into eq_work_orders(asset_id, project_id, kind, pm_plan_id, title, priority, status, mechanic, meter_at, opened_at, done_at, labor_hours, labor_cost, parts_cost, currency)
  select a.id, a.project_id, 'PM', pm.id, pm.name, 'MED', 'DONE', (array['Usta Recep','Usta Orhan','Usta İlhan'])[1 + abs(hashtext(a.code)) % 3],
    a.hour_meter - (40 + abs(hashtext(a.code || 'pm')) % 260), now() - interval '20 days', now() - interval '20 days', 4, 180, 240 + abs(hashtext(a.code)) % 400, 'EUR'
  from eq_assets a join eq_pm_plans pm on pm.class_code = a.class_code and pm.every_hours = 250 where a.hour_meter is not null;

  -- Açık iş emirleri
  insert into eq_work_orders(asset_id, project_id, kind, title, description, priority, status, requested_by, mechanic, meter_at, opened_at, started_at, labor_hours, parts_cost, currency, po_code)
  select a.id, a.project_id, v.kind, v.title, v.descr, v.pri, v.st, v.req, v.mech, a.hour_meter, now() - (v.age || ' hours')::interval, case when v.st in ('IN_PROGRESS', 'WAIT_PARTS') then now() - ((v.age - 2) || ' hours')::interval end, v.lh, v.pc, 'EUR', v.po
  from (values
    ('EQ-DOZ-0001', 'BREAKDOWN', 'Sol palet makarası kırık', 'Operatör çalışırken ses ve titreşim bildirdi; palet gerginliği düştü.', 'HIGH', 'WAIT_PARTS', 'Operatör Ali K.', 'Usta Recep', 30, 6::numeric, 1850::numeric, '10002-PO-0102'),
    ('EQ-LDR-0002', 'BREAKDOWN', 'Hidrolik hortum patladı', 'Kova silindiri hattında kaçak.', 'HIGH', 'IN_PROGRESS', 'Saha şefi', 'Usta Orhan', 5, 2::numeric, 140::numeric, null),
    ('EQ-TRK-0003', 'CM', 'Fren balataları aşınmış', 'Günlük kontrolde tespit; araç çalışabilir, 1 hafta içinde.', 'MED', 'OPEN', 'Şoför Selim Ö.', null, 26, 0::numeric, 0::numeric, null),
    ('EQ-MCR-0002', 'INSPECTION', 'Periyodik kontrol notu: rüzgâr ölçer kalibrasyonu', 'Hafif kusur, bir sonraki kontrole kadar giderilecek.', 'LOW', 'OPEN', 'Örnek Periyodik Kontrol Ltd.', null, 120, 0::numeric, 0::numeric, null),
    ('EQ-PMP-0001', 'CM', 'Bom hortumu değişimi', 'Aşınma sınırına yaklaştı.', 'MED', 'REQUESTED', 'Beton şefi', null, 3, 0::numeric, 0::numeric, null),
    ('EQ-EXC-0002', 'CM', 'Klima çalışmıyor', 'Operatör kabini.', 'LOW', 'REQUESTED', 'Operatör Mehmet T.', null, 50, 0::numeric, 0::numeric, null)
  ) v(code, kind, title, descr, pri, st, req, mech, age, lh, pc, po)
  join eq_assets a on a.code = v.code;

  -- Muayeneler: son 7 günün günlük kontrolleri (sahadaki ağır / kaldırma / taşıma) + periyodik kontrol kayıtları
  insert into eq_inspections(asset_id, project_id, kind, insp_date, inspector, result, items, meter)
  select a.id, a.project_id, 'DAILY', g.d::date, coalesce(o.name, 'Operatör'),
    case when a.code = 'EQ-TRK-0003' and g.d::date = current_date - 1 then 'PASS_NOTES' else 'PASS' end,
    (select jsonb_agg(jsonb_build_object('item', it, 'ok', not (a.code = 'EQ-TRK-0003' and it = 'Frenler' and g.d::date = current_date - 1), 'note', case when a.code = 'EQ-TRK-0003' and it = 'Frenler' and g.d::date = current_date - 1 then 'Balata aşınmış' else '' end)) from unnest(c.checklist) it),
    a.hour_meter
  from eq_assets a join eq_classes c on c.code = a.class_code
  cross join generate_series(current_date - 6, current_date - 1, interval '1 day') g(d)
  left join lateral (select operator_name name from eq_usage u where u.asset_id = a.id and u.operator_name is not null order by work_date desc limit 1) o on true
  where a.status in ('ASSIGNED', 'BREAKDOWN') and c.grp in ('HEAVY', 'LIFT', 'TRANSPORT') and extract(isodow from g.d) <> 7 and array_length(c.checklist, 1) > 0;
  -- Telehandler: dün kontrolde RET (LMI arızalı) → iş emri, ekipman kilitli
  insert into eq_inspections(asset_id, project_id, kind, insp_date, inspector, result, items, note)
  select a.id, a.project_id, 'DAILY', current_date, 'Operatör Kemal S.', 'FAIL', '[{"item":"LMI","ok":false,"note":"Yük momenti göstergesi hata veriyor"},{"item":"Lastikler","ok":true,"note":""}]', 'LMI çalışmadan kaldırma yapılmaz.'
  from eq_assets a where a.code = 'EQ-TLH-0001' returning id into rid;
  insert into eq_work_orders(asset_id, project_id, kind, inspection_id, title, priority, status, requested_by, currency)
  select a.id, a.project_id, 'INSPECTION', rid, 'Günlük kontrol RET: LMI hatası', 'CRIT', 'OPEN', 'Operatör Kemal S.', 'EUR' from eq_assets a where a.code = 'EQ-TLH-0001' returning id into wo;
  update eq_inspections set work_order_id = wo where id = rid;
  insert into eq_inspections(asset_id, project_id, kind, insp_date, inspector, company, result, report_no, next_due, items)
  select d.asset_id, a.project_id, 'PERIODIC', d.issued_on, 'Mak. Müh. (yetkili kişi)', d.issuer, case when a.code = 'EQ-MCR-0002' then 'PASS_NOTES' else 'PASS' end, d.number, d.expires_on, '[]'
  from eq_documents d join eq_assets a on a.id = d.asset_id where d.doc_type = 'PERIODIC';

  -- Proje talepleri
  insert into eq_requests(project_id, class_code, qty, description, wps_code, cost_code, need_from, need_to, operator_required, priority, status, source, mr_code, decision_note, requested_name, requested_by)
  values
    (p1, 'PLT', 2, 'Cephe ve tavan işleri için 12 m makaslı platform', '04', null, current_date + 5, current_date + 60, false, 'NORMAL', 'REQUESTED', null, null, null, 'Proje müdürü 10001', null),
    (p1, 'GEN', 1, 'Blok C geçici enerji', '07.01', '07-010', current_date + 2, current_date + 90, false, 'HIGH', 'APPROVED', 'OWN', null, 'EQ-GEN-0003 tahsis edildi, sevk planlandı', 'Elektrik şefi', null),
    (p2, 'MCR', 1, '250 t paletli vinç · reaktör R-101 montajı', '03.02', '03-210', current_date - 20, current_date + 10, true, 'URGENT', 'FULFILLED', 'RENT', '10002-200-MR-EQP1-00007', 'Özmal filoda 250 t yok → operatörlü kiralama', 'Montaj müdürü', null),
    (p2, 'EXC', 1, 'Boru hattı kanalı için ek ekskavatör', '02', '02-110', current_date - 66, current_date + 30, true, 'HIGH', 'FULFILLED', 'RENT', '10002-200-MR-EQP1-00004', 'Özmal ekskavatörlerin hepsi tahsisli', 'Saha şefi 10002', null),
    (p3, 'TLH', 1, 'İstasyon çatı çelik montajı', '03.02', '03-210', current_date - 46, current_date + 40, true, 'NORMAL', 'FULFILLED', 'OWN', null, null, 'Saha şefi 10003', null),
    (p3, 'EXC', 2, 'İkinci kazı cephesi', '02', '02-110', current_date + 14, current_date + 120, true, 'HIGH', 'REQUESTED', null, null, null, 'Proje müdürü 10003', null),
    (p3, 'WLD', 1, 'Çelik bağlantılar', '03.02', null, current_date, current_date + 30, false, 'NORMAL', 'APPROVED', 'OWN', null, 'EQ-WLD-0002 yola çıktı', 'Formen', null),
    (p1, 'TCR', 1, 'Blok D için ikinci kule vinç', '03.02', '03-210', current_date + 30, current_date + 300, true, 'NORMAL', 'REQUESTED', null, null, null, 'Proje müdürü 10001', null);
  update eq_assignments s set request_id = q.id from eq_requests q join eq_assets a on true
  where s.asset_id = a.id and s.project_id = q.project_id and q.status in ('FULFILLED', 'APPROVED') and a.class_code = q.class_code and s.status <> 'RETURNED';

  -- Küçük alet zimmetleri
  insert into eq_tool_checkouts(asset_id, to_kind, to_name, project_id, out_at, due_back, back_at, out_condition, back_condition, status)
  select a.id, v.kind, v.who, v.pid, now() - (v.out_d || ' days')::interval, current_date + v.due, case when v.st <> 'OUT' then now() - interval '1 day' end, 'İyi', case when v.st = 'RETURNED' then 'İyi' when v.st = 'DAMAGED' then 'Kablo ezik' end, v.st
  from (values
    ('EQ-TOL-0001', 'PERSON', 'Usta başı Ramazan K.', p1, 12, 2, 'OUT'), ('EQ-TOL-0002', 'VENDOR', 'Örnek Mekanik Taahhüt', p1, 30, -9, 'OUT'),
    ('EQ-TOL-0003', 'PERSON', 'Elektrikçi Onur Ç.', p1, 4, 10, 'OUT'), ('EQ-TOL-0004', 'PERSON', 'Kaynakçı Veli G.', p2, 18, -3, 'OUT'),
    ('EQ-TOL-0005', 'PROJECT', 'Beton ekibi · 10001', p1, 40, 20, 'OUT'), ('EQ-TOL-0006', 'PERSON', 'Tesisatçı Erdem Ş.', p3, 9, -1, 'RETURNED'),
    ('EQ-MSR-0001', 'PERSON', 'Harita müh. Deniz A.', p2, 60, 30, 'OUT'), ('EQ-MSR-0003', 'PERSON', 'Montaj formeni Tuncay B.', p2, 6, 8, 'OUT')
  ) v(code, kind, who, pid, out_d, due, st)
  join eq_assets a on a.code = v.code;
  update eq_assets set project_id = t.project_id, status = 'ASSIGNED' from eq_tool_checkouts t where t.asset_id = eq_assets.id and t.status = 'OUT';

  -- İç kira: önceki ay kesinleşmiş, bu ay taslak (yalnız admin varsa; yoksa ekrandan "Dönemi hesapla")
  if adm is not null then
    perform eq_charge_run(to_char(current_date - interval '1 month', 'YYYY-MM'));
    perform eq_charge_post(to_char(current_date - interval '1 month', 'YYYY-MM'));
    perform eq_charge_run(to_char(current_date, 'YYYY-MM'));
  end if;
  perform set_config('eq.bypass_lock', 'off', true);
end $$;
