-- QA/QC demo verisi (0028_qaqc.sql sonrası, seed_demo.sql'den sonra). Tekrar çalıştırılabilir: önce QA/QC demo kayıtlarını siler.
-- İçerik: Kalite ekipleri, 8 kontrol listesi, 3 ITP şablonu, 2 proje ITP'si, A Blok lokasyon ağacı + QR, sistem/alt sistem,
-- ~70 muayene (60 günlük geçmiş, ret ve yeniden muayene dahil), 28 punch, 9 ölçüm cihazı, 18 test, 3 denetim + 7 bulgu, 2 sertifika.
-- Demo yüklenirken bildirim tetikleyicileri kapatılır (aksi halde geçmiş kayıtlar için yüzlerce bildirim düşer).
alter table public.qc_inspections disable trigger qc_inspection_notify;
alter table public.qc_punch disable trigger qc_punch_notify;
alter table public.qc_itps disable trigger qc_itp_notify;
alter table public.qc_certificates disable trigger qc_cert_notify;
delete from public.notifications where event like 'qc\_%';
do $$
declare
  pj uuid := (select id from projects where job_no = '10001');
  adm uuid := (select id from profiles where status = 'active' order by (role = 'admin') desc, created_at limit 1);
  usr2 uuid := (select id from profiles where status = 'active' order by created_at desc limit 1);
  v_con uuid; v_mec uuid; v_ele uuid; v_steel uuid; v_lab uuid; v_beton uuid;
  blk uuid; fl uuid; rm uuid; floors uuid[] := '{}'; rooms uuid[] := '{}';
  cl_rebar uuid; cl_form uuid; cl_pour uuid; cl_mir uuid; cl_block uuid; cl_pipe uuid; cl_cable uuid; cl_walk uuid;
  t_rc uuid; t_pipe uuid; t_ele uuid; itp1 uuid; itp2 uuid; a record; acts uuid[];
  sys uuid; sub uuid; subs uuid[] := '{}';
  ins uuid; par uuid; d timestamptz; i int; k int; res text; att int; loc uuid; vnd uuid;
  ins1 uuid; inst uuid[] := '{}'; tst uuid; aud uuid; n1 uuid; n2 uuid; po1 uuid; pl1 uuid;
begin
  if pj is null then raise notice 'Önce seed_demo.sql çalıştırın (proje 10001 yok).'; return; end if;

  -- temizlik
  delete from qc_certificates; delete from qc_findings; delete from qc_audits; delete from qc_tests; delete from qc_punch;
  delete from qc_inspections; delete from qc_systems; delete from qc_itp_activities; delete from qc_itps; delete from qc_checklists; delete from qc_instruments;
  delete from qc_counters;
  delete from ncr where source in ('INSPECTION', 'TEST', 'PUNCH', 'AUDIT') and number like 'NCR-QC-%';

  -- ekipler
  insert into teams (code, name, scope, department) values ('QC-MERKEZ', 'Kalite (merkez)', 'central', 'QC') on conflict (code) do update set department = 'QC';
  insert into teams (code, name, scope, department, project_id) values ('QC-10001', 'Kalite · 10001', 'project', 'QC', pj) on conflict (code) do update set department = 'QC';
  if adm is not null then insert into team_members(team_code, user_id, role) values ('QC-MERKEZ', adm, 'lead'), ('QC-10001', adm, 'lead') on conflict (team_code, user_id) do update set role = 'lead'; end if;  -- Kalite müdürü (aşım onayı)
  insert into qc_project_settings(project_id, handover_unit, cert_track) values (pj, 'FLOOR', 'BUILDING') on conflict (project_id) do nothing;
  -- Müşavir ve işveren firmaları (DCC firma kaydı). Kullanıcılarını Admin › DCC firmaları'ndan bu firmalara ekleyin: müşavir kendi kullanıcısıyla imzalar (Q-17).
  insert into dc_orgs(code, name, kind) values ('MSV', 'Örnek Müşavirlik', 'consultant'), ('ISV', 'Örnek İşveren', 'client') on conflict (org_id, code) do nothing;
  insert into dc_project_orgs(project_id, org_id, role) select pj, id, case kind when 'consultant' then 'Müşavir' else 'İşveren' end from dc_orgs where code in ('MSV', 'ISV') on conflict do nothing;

  -- firmalar
  select id into v_con from vendors where name = 'Örnek Yapı Taşeron Ltd.';
  if v_con is null then insert into vendors(name, vendor_type) values ('Örnek Yapı Taşeron Ltd.', 'subcontractor') returning id into v_con; end if;
  select id into v_lab from vendors where name = 'Örnek Yapı Laboratuvarı';
  if v_lab is null then insert into vendors(name, vendor_type) values ('Örnek Yapı Laboratuvarı', 'service') returning id into v_lab; end if;
  select id into v_mec from vendors where name = 'Örnek Mekanik Taahhüt';
  select id into v_ele from vendors where name = 'Örnek Elektrik Taahhüt';
  select id into v_steel from vendors where name = 'Örnek Demir Çelik Ltd.';
  select id into v_beton from vendors where name = 'Örnek Hazır Beton A.Ş.';

  -- lokasyonlar: A Blok > B1, K1..K4 > mahaller (yoksa açılır)
  select id into blk from site_locations where project_id = pj and code = 'A';
  if blk is null then insert into site_locations(project_id, code, name, kind) values (pj, 'A', 'A Blok', 'block') returning id into blk; end if;
  for k in 0..4 loop
    select id into fl from site_locations where project_id = pj and code = 'A-' || case when k = 0 then 'B1' else 'K' || k end;
    if fl is null then
      insert into site_locations(project_id, parent_id, code, name, kind) values (pj, blk, 'A-' || case when k = 0 then 'B1' else 'K' || k end, case when k = 0 then 'Bodrum kat' else k || '. kat' end, 'floor') returning id into fl;
    end if;
    floors := floors || fl;
    for i in 1..3 loop
      select id into rm from site_locations where project_id = pj and code = 'A-' || case when k = 0 then 'B1' else 'K' || k end || '-' || (k * 100 + i);
      if rm is null then
        insert into site_locations(project_id, parent_id, code, name, kind) values (pj, fl, 'A-' || case when k = 0 then 'B1' else 'K' || k end || '-' || (k * 100 + i),
          'Mahal ' || (k * 100 + i) || case i when 1 then ' · Ofis' when 2 then ' · Islak hacim' else ' · Koridor' end, 'room') returning id into rm;
      end if;
      rooms := rooms || rm;
    end loop;
  end loop;

  -- ─── kontrol listeleri ───
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('CIV-RC-01', 'Donatı kontrolü (döküm öncesi)', 'STR', 'WIR', '[
    {"t":"Donatı çapı ve adedi çizimle uyumlu","k":"check","crit":true},
    {"t":"Paspay (net beton örtüsü)","k":"number","min":40,"u":"mm","crit":true},
    {"t":"Etriye aralığı","k":"number","max":150,"u":"mm"},
    {"t":"Bindirme boyu ≥ 50Ø","k":"check","crit":true},
    {"t":"Paspay takozları yerinde, bağ teli uçları içeride","k":"check"},
    {"t":"Donatı temiz (pas, yağ, çamur yok)","k":"check"},
    {"t":"Filiz ve ankraj boyları","k":"check"},
    {"t":"Genel görünüm fotoğrafı","k":"photo"}]') returning id into cl_rebar;
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('CIV-FW-01', 'Kalıp ve iskele kontrolü', 'STR', 'WIR', '[
    {"t":"Kalıp ölçüleri ve aks","k":"number","max":5,"u":"mm sapma","crit":true},
    {"t":"Kalıp düşeyliği","k":"number","max":3,"u":"mm/m"},
    {"t":"Kalıp yağı sürülmüş, derzler sızdırmaz","k":"check"},
    {"t":"İskele dikme aralığı ve çaprazlar projeye uygun","k":"check","crit":true},
    {"t":"Kalıp içi temiz","k":"check"}]') returning id into cl_form;
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('CIV-PR-01', 'Döküm öncesi genel kontrol (pour card)', 'STR', 'WIR', '[
    {"t":"Donatı WIR onaylı (A/B)","k":"check","crit":true},
    {"t":"MEP kılıf, ankraj ve gömülü parçalar yerinde (tüm disiplin imzası)","k":"check","crit":true},
    {"t":"Beton sınıfı ve miktarı siparişle uyumlu","k":"check"},
    {"t":"Vibratör, pompa ve yedek hazır","k":"check"},
    {"t":"Hava sıcaklığı","k":"number","min":5,"max":32,"u":"°C"}]') returning id into cl_pour;
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('GEN-MIR-01', 'Malzeme kabul muayenesi (MIR)', 'GEN', 'MIR', '[
    {"t":"Onaylı malzeme (MAR / submittal) ile aynı marka-tip","k":"check","crit":true},
    {"t":"Miktar irsaliye ile uyumlu","k":"check"},
    {"t":"Sertifika (EN 10204 3.1 / CE / TSE) eksiksiz","k":"check","crit":true},
    {"t":"Hasar, pas, ıslanma yok","k":"check"},
    {"t":"Parti / döküm numarası etiketle eşleşiyor","k":"check"},
    {"t":"Depolama koşulu uygun","k":"check"}]') returning id into cl_mir;
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('ARC-BW-01', 'Tuğla / bims duvar kontrolü', 'ARC', 'WIR', '[
    {"t":"Duvar düşeyliği","k":"number","max":5,"u":"mm/2m"},
    {"t":"Derz kalınlığı","k":"number","min":8,"max":15,"u":"mm"},
    {"t":"Hatıl ve lento yerinde","k":"check","crit":true},
    {"t":"Kapı / pencere boşluk ölçüleri","k":"check"}]') returning id into cl_block;
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('MEC-HT-01', 'Boru hattı hidrostatik testi', 'PIP', 'TEST', '[
    {"t":"Test paketi ve izometrik güncel revizyon","k":"check","crit":true},
    {"t":"Manometre kalibrasyonlu (2 adet)","k":"check","crit":true},
    {"t":"Test basıncı","k":"number","min":15,"u":"bar","crit":true},
    {"t":"Bekleme süresi","k":"number","min":30,"u":"dk"},
    {"t":"Kaçak yok","k":"check","crit":true}]') returning id into cl_pipe;
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('ELE-CB-01', 'Kablo çekimi ve izolasyon direnci', 'ELE', 'ITR_A', '[
    {"t":"Kablo tipi ve kesiti","k":"check","crit":true},
    {"t":"Bükülme yarıçapı uygun","k":"check"},
    {"t":"Etiketleme iki uçta","k":"check"},
    {"t":"İzolasyon direnci (1000 V)","k":"number","min":100,"u":"MΩ","crit":true}]') returning id into cl_cable;
  insert into qc_checklists(code, name, discipline, form_type, items) values
  ('ARC-PW-01', 'Teslim öncesi mahal turu (punch walk)', 'ARC', 'PUNCHWALK', '[
    {"t":"Boya yüzeyi düzgün","k":"check"},{"t":"Kapı ayarı ve kilit","k":"check"},{"t":"Seramik derz / kırık","k":"check"},
    {"t":"Islak hacim eğim ve süzgeç","k":"check"},{"t":"Priz / anahtar çalışıyor","k":"check"},{"t":"Temizlik","k":"check"}]') returning id into cl_walk;

  -- ─── ITP şablonları ───
  insert into qc_itps(is_template, number, title, discipline, work_type, rev, status) values
    (true, 'TPL-000001', 'Betonarme işleri (kolon, perde, döşeme)', 'STR', 'Betonarme', '02', 'APPROVED') returning id into t_rc;
  insert into qc_itp_activities(itp_id, seq, phase, activity, reference, criteria, method, frequency, checklist_id, record, p_contractor, p_qc, p_consultant, p_client, p_third, form_type) values
    (t_rc, 1, 'BEFORE', 'Malzeme onayı (çimento, agrega, donatı) · MAR', 'Şartname 03 30 00 §2', 'Onaylı submittal', 'Doküman incelemesi', 'Her malzeme', null, 'Onaylı MAR', 'P', 'R', 'H', '-', '-', 'SURV'),
    (t_rc, 2, 'BEFORE', 'Beton karışım dizaynı ve deneme dökümü', 'TS EN 206 · ACI 211', 'C30/37, S4, Dmax 22', 'Lab raporu', 'Her sınıf', null, 'Karışım raporu', 'P', 'H', 'H', '-', 'W', 'TEST'),
    (t_rc, 3, 'BEFORE', 'Donatı malzeme kabulü (MIR)', 'TS 708 · EN 10204', 'B500C, 3.1 sertifika', 'Gözle + sertifika', 'Her sevkiyat', cl_mir, 'MIR + sertifika', 'P', 'H', 'W', '-', '-', 'MIR'),
    (t_rc, 4, 'DURING', 'Kalıp ve iskele kontrolü', 'Çizim · iskele hesabı', '±5 mm, düşey 3 mm/m', 'Ölçüm', 'Her eleman', cl_form, 'ITR kalıp', 'P', 'H', 'W', '-', '-', 'WIR'),
    (t_rc, 5, 'DURING', 'Donatı kontrolü', 'Statik proje · TS 500', 'Paspay ≥ 40 mm, bindirme 50Ø', 'Ölçüm + gözle', 'Her döküm', cl_rebar, 'ITR donatı', 'P', 'H', 'H', '-', '-', 'WIR'),
    (t_rc, 6, 'DURING', 'Döküm öncesi genel kontrol (pour card)', 'Tüm disiplin', 'Tüm imzalar tamam', 'Gözle', 'Her döküm', cl_pour, 'Pour card', 'P', 'H', 'H', '-', '-', 'WIR'),
    (t_rc, 7, 'DURING', 'Beton dökümü · slump ve numune alma', 'TS EN 12350 · 12390', 'Slump S4, 6 küp / 50 m³', 'Taze beton deneyi', 'Her döküm', null, 'Döküm tutanağı', 'P', 'W', 'W', '-', 'P', 'TEST'),
    (t_rc, 8, 'AFTER', 'Kür', 'Şartname §3.10', '7 gün nemli kür', 'Gözetim', 'Günlük', null, 'Kür kaydı', 'P', 'S', 'S', '-', '-', 'SURV'),
    (t_rc, 9, 'AFTER', 'Küp basınç dayanımı 7 / 28 gün', 'TS EN 12390-3', 'fck,küp ≥ 37 MPa (28 g)', 'Pres', 'Her numune seti', null, 'Lab raporu', 'P', 'R', 'R', '-', 'P', 'TEST'),
    (t_rc, 10, 'AFTER', 'Kalıp alma sonrası yüzey ve ölçü kontrolü', 'Çizim', 'Segregasyon yok, ±10 mm', 'Ölçüm', 'Her eleman', null, 'ITR yüzey', 'P', 'W', 'W', '-', '-', 'WIR');

  insert into qc_itps(is_template, number, title, discipline, work_type, rev, status) values
    (true, 'TPL-000002', 'Boru hatları (imalat, montaj, test)', 'PIP', 'Borulama', '01', 'APPROVED') returning id into t_pipe;
  insert into qc_itp_activities(itp_id, seq, phase, activity, reference, criteria, method, frequency, checklist_id, record, p_contractor, p_qc, p_consultant, p_client, p_third, form_type) values
    (t_pipe, 1, 'BEFORE', 'Kaynak prosedürü (WLD-PS / PQR) ve kaynakçı yeterlilikleri (WPQ)', 'ASME IX', 'Onaylı prosedür', 'Doküman incelemesi', 'Proje başı', null, 'Kaynak defteri', 'P', 'H', 'H', '-', '-', 'SURV'),
    (t_pipe, 2, 'BEFORE', 'Boru ve fitting malzeme kabulü', 'ASTM A106 · EN 10204', '3.1 sertifika', 'Gözle + PMI', 'Her sevkiyat', cl_mir, 'MIR', 'P', 'H', 'W', '-', '-', 'MIR'),
    (t_pipe, 3, 'DURING', 'Kaynak ağzı (fit-up) kontrolü', 'ASME B31.3', 'Kök açıklığı 2–3 mm', 'Ölçüm', '%10', null, 'Fit-up raporu', 'P', 'W', 'S', '-', '-', 'WIR'),
    (t_pipe, 4, 'DURING', 'Görsel kaynak muayenesi (VT)', 'ASME B31.3 §341', 'Kabul kriteri Tablo 341.3.2', 'VT', '%100', null, 'VT raporu', 'P', 'H', 'W', '-', '-', 'WIR'),
    (t_pipe, 5, 'DURING', 'Tahribatsız muayene (RT/UT)', 'ASME B31.3', 'Tablo 341.3.2', 'RT / UT', '%10 (normal servis)', null, 'NDT raporu', 'P', 'R', 'R', '-', 'P', 'TEST'),
    (t_pipe, 6, 'AFTER', 'Hidrostatik test', 'ASME B31.3 §345', '1,5 × tasarım basıncı, 30 dk kaçak yok', 'Basınç testi', 'Her test paketi', cl_pipe, 'Test sertifikası', 'P', 'H', 'H', 'W', '-', 'TEST'),
    (t_pipe, 7, 'AFTER', 'Yıkama, kurutma ve muhafaza', 'Şartname', 'Temizlik sertifikası', 'Gözle', 'Her hat', null, 'Yıkama raporu', 'P', 'W', 'W', '-', '-', 'WIR');

  insert into qc_itps(is_template, number, title, discipline, work_type, rev, status) values
    (true, 'TPL-000003', 'Elektrik · kablo çekimi ve sonlandırma', 'ELE', 'Kablo', '00', 'APPROVED') returning id into t_ele;
  insert into qc_itp_activities(itp_id, seq, phase, activity, reference, criteria, method, frequency, checklist_id, record, p_contractor, p_qc, p_consultant, p_client, p_third, form_type) values
    (t_ele, 1, 'BEFORE', 'Kablo malzeme kabulü', 'IEC 60502', 'Tip, kesit, sertifika', 'Gözle', 'Her makara', cl_mir, 'MIR', 'P', 'H', 'W', '-', '-', 'MIR'),
    (t_ele, 2, 'DURING', 'Kablo tavası ve güzergâh', 'Çizim', 'Doluluk ≤ %40', 'Gözle', 'Her güzergâh', null, 'ITR tava', 'P', 'W', 'S', '-', '-', 'WIR'),
    (t_ele, 3, 'DURING', 'Kablo çekimi ve izolasyon direnci', 'IEC 60364-6', '≥ 100 MΩ', 'Megger', 'Her kablo', cl_cable, 'ITR-A kablo', 'P', 'H', 'W', '-', '-', 'WIR'),
    (t_ele, 4, 'AFTER', 'Sonlandırma ve sıkma torku', 'Üretici', 'Tork tablosu', 'Tork anahtarı', '%100', null, 'ITR sonlandırma', 'P', 'W', 'S', '-', '-', 'WIR'),
    (t_ele, 5, 'AFTER', 'Loop / fonksiyon testi (ITR-B)', 'Devreye alma prosedürü', 'Fonksiyon uygun', 'Test', 'Her devre', null, 'ITR-B', 'P', 'H', 'H', 'W', '-', 'TEST');

  -- ─── proje ITP'leri ───
  insert into qc_itps(project_id, source_id, number, title, discipline, work_type, wps_code, vendor_id, rev, status, approved_on, manager_id, approver_id, note)
    values (pj, t_rc, 'ITP-000001', 'A Blok betonarme karkas', 'STR', 'Betonarme', '03.01', v_con, '01', 'APPROVED', current_date - 75, adm, adm, 'Müşavir onayı DCC üzerinden, kod A.')
    returning id into itp1;
  insert into qc_itp_activities(itp_id, seq, phase, activity, reference, criteria, method, frequency, checklist_id, record, p_contractor, p_qc, p_consultant, p_client, p_third, form_type)
    select itp1, seq, phase, activity, reference, criteria, method, frequency, checklist_id, record, p_contractor, p_qc, p_consultant, p_client, p_third, form_type from qc_itp_activities where itp_id = t_rc;
  insert into qc_itps(project_id, source_id, number, title, discipline, work_type, wps_code, vendor_id, rev, status, manager_id, approver_id)
    values (pj, t_pipe, 'ITP-000002', 'Isıtma-soğutma boru hatları', 'PIP', 'Borulama', '07', v_mec, '00', 'SUBMITTED', adm, adm) returning id into itp2;
  insert into qc_itp_activities(itp_id, seq, phase, activity, reference, criteria, method, frequency, checklist_id, record, p_contractor, p_qc, p_consultant, p_client, p_third, form_type)
    select itp2, seq, phase, activity, reference, criteria, method, frequency, checklist_id, record, p_contractor, p_qc, p_consultant, p_client, p_third, form_type from qc_itp_activities where itp_id = t_pipe;
  insert into qc_counters(prefix, n) values ('ITP', 2), ('TPL', 3) on conflict (prefix) do update set n = excluded.n;

  -- ─── sistem / alt sistem (bina: blok → kat) ───
  insert into qc_systems(project_id, code, name, kind, discipline, location_ids) values (pj, 'A-BLOK', 'A Blok', 'BUILDING', 'GEN', array[blk]) returning id into sys;
  for k in 1..5 loop
    insert into qc_systems(project_id, parent_id, code, name, kind, discipline, location_ids)
      values (pj, sys, 'A-' || case when k = 1 then 'B1' else 'K' || (k - 1) end, 'A Blok · ' || case when k = 1 then 'bodrum' else (k - 1) || '. kat' end, 'BUILDING', 'GEN',
              array[floors[k]] || rooms[(k - 1) * 3 + 1 : (k - 1) * 3 + 3]) returning id into sub;
    subs := subs || sub;
  end loop;

  -- ─── muayeneler: kat kat ilerleyen betonarme (B1 ve K1 bitti, K2 donatıda ret + yeniden muayene, K3 kalıpta) ───
  select array_agg(id order by seq) into acts from qc_itp_activities where itp_id = itp1;
  -- 1-3 proje başı (lokasyonsuz)
  for i in 1..3 loop
    insert into qc_inspections(number, kind, project_id, title, discipline, itp_id, activity_id, checklist_id, wps_code, vendor_id, status, planned_at, submitted_at, result, inspector_name, consultant_name, created_at, items_total)
    select qc_next(case form_type when 'MIR' then 'MIR' when 'TEST' then 'TRQ' when 'SURV' then 'SVL' else 'WIR' end), form_type, pj, activity, 'STR', itp1, id, checklist_id, '03.01', v_con, 'CLOSED',
      now() - interval '70 days' + (i || ' days')::interval, now() - interval '72 days' + (i || ' days')::interval, 'A', 'QC şefi', 'Müşavir · İnş. Müh.', now() - interval '72 days', 0
    from qc_itp_activities where id = acts[i];
  end loop;
  for k in 1..4 loop  -- B1, K1, K2, K3
    for i in 4..10 loop
      exit when k = 3 and i > 5;   -- K2: donatıya kadar
      exit when k = 4 and i > 4;   -- K3: kalıpta
      d := now() - ((5 - k) * 14 || ' days')::interval + ((i - 4) * 2 || ' days')::interval;
      res := 'A'; att := 1;
      if (k = 1 and i = 4) or (k = 2 and i = 10) then res := 'B'; end if;
      if k = 4 and i = 4 then
        insert into qc_inspections(number, kind, project_id, title, discipline, itp_id, activity_id, checklist_id, location_id, system_id, wps_code, vendor_id, status, planned_at, description, created_at)
        select qc_next('WIR'), 'WIR', pj, activity || ' · A-K3', 'STR', itp1, id, checklist_id, floors[4], subs[4], '03.01', v_con, 'DRAFT', date_trunc('day', now()) + interval '1 day 9 hours', '3. kat döşeme ve kolon kalıbı', now()
        from qc_itp_activities where id = acts[i];
        update qc_inspections set status = 'SUBMITTED' where status = 'DRAFT' and location_id = floors[4];
        continue;
      end if;
      if k = 3 and i = 5 then  -- K2 donatı: önce C, sonra yeniden muayene bugün planlı
        insert into qc_inspections(number, kind, project_id, title, discipline, itp_id, activity_id, checklist_id, location_id, system_id, wps_code, vendor_id, status, planned_at, submitted_at, result, result_note, inspector_name, consultant_name, created_at,
          answers, items_total, items_failed)
        select qc_next('WIR'), 'WIR', pj, activity || ' · A-K2', 'STR', itp1, id, checklist_id, floors[3], subs[3], '03.01', v_con, 'CLOSED', now() - interval '2 days', now() - interval '3 days', 'C',
          'Kolon K2-14 ve K2-15 paspay 25–30 mm; bindirme boyları kısa. Düzeltme sonrası yeniden muayene.', 'QC şefi', 'Müşavir · İnş. Müh.', now() - interval '3 days',
          '[{"i":0,"v":"ok"},{"i":1,"v":"28","note":"K2-14, K2-15"},{"i":2,"v":"140"},{"i":3,"v":"nok","note":"bindirme 40Ø"},{"i":4,"v":"ok"},{"i":5,"v":"ok"},{"i":6,"v":"ok"},{"i":7,"v":"ok"}]', 8, 2
        from qc_itp_activities where id = acts[i] returning id into par;
        insert into ncr(project_id, number, title, discipline, location, location_id, wps_code, severity, vendor_id, description, root_cause, root_cause_code, corrective_action, due_date, status, source, source_ref, created_by)
          values (pj, 'NCR-QC-0001', 'K2 kolon donatısı paspay ve bindirme yetersiz', 'STR', 'A-K2', floors[3], '03.01', 'major', v_con,
                  'WIR muayenesinde K2-14, K2-15 kolonlarında paspay 25–30 mm (şartname 40 mm), bindirme 40Ø (proje 50Ø).', 'Takoz yetersiz, ekip şefi bindirme detayını eski revizyondan okumuş.', 'DES-03',
                  'Takozlar yenilendi, bindirmeler uzatıldı; ekip eğitimi.', current_date + 3, 'action', 'INSPECTION', (select number from qc_inspections where id = par), adm) returning id into n1;
        update qc_inspections set ncr_id = n1 where id = par;
        insert into qc_inspections(number, kind, project_id, title, discipline, itp_id, activity_id, checklist_id, location_id, system_id, wps_code, vendor_id, status, planned_at, submitted_at, attempt, parent_id, created_at)
        select qc_next('WIR'), 'WIR', pj, activity || ' · A-K2 · yeniden muayene', 'STR', itp1, id, checklist_id, floors[3], subs[3], '03.01', v_con, 'SCHEDULED', date_trunc('day', now()) + interval '14 hours', now() - interval '3 hours', 2, par, now() - interval '3 hours'
        from qc_itp_activities where id = acts[i];
        continue;
      end if;
      insert into qc_inspections(number, kind, project_id, title, discipline, itp_id, activity_id, checklist_id, location_id, system_id, wps_code, vendor_id, status, planned_at, submitted_at, result, result_note, inspector_name, consultant_name, created_at, items_total, items_failed)
      select qc_next(case form_type when 'MIR' then 'MIR' when 'TEST' then 'TRQ' when 'SURV' then 'SVL' else 'WIR' end), form_type, pj,
        activity || ' · ' || case k when 1 then 'A-B1' when 2 then 'A-K1' when 3 then 'A-K2' else 'A-K3' end, 'STR', itp1, id, checklist_id, floors[k], subs[k], '03.01', v_con,
        'CLOSED', d, d - interval '1 day', res, case when res = 'B' then 'Küçük düzeltmeler punch listesine alındı.' end, 'QC şefi', 'Müşavir · İnş. Müh.', d - interval '1 day',
        coalesce(jsonb_array_length((select items from qc_checklists c where c.id = checklist_id)), 0), case when res = 'B' then 1 else 0 end
      from qc_itp_activities where id = acts[i];
    end loop;
  end loop;

  -- geçmiş: farklı firma ve disiplinlerden muayeneler (ilk seferde geçme oranı için), son 60 gün
  for i in 1..34 loop
    vnd := (array[v_con, v_mec, v_ele, v_con, v_mec])[1 + i % 5];
    loc := rooms[1 + i % array_length(rooms, 1)];
    d := now() - ((60 - i * 1.6)::int || ' days')::interval;
    res := case when i % 7 = 0 then 'C' when i % 4 = 0 then 'B' else 'A' end;
    insert into qc_inspections(number, kind, project_id, title, discipline, checklist_id, location_id, vendor_id, wps_code, status, planned_at, submitted_at, result, result_note, inspector_name, consultant_name, created_at, short_notice, items_total, items_failed)
    values (qc_next('WIR'), 'WIR', pj,
      (array['Tuğla duvar kontrolü', 'Pis su borusu eğim kontrolü', 'Kablo tavası güzergâhı', 'Sıva öncesi kontrol', 'Yangın hattı askı kontrolü'])[1 + i % 5],
      (array['ARC', 'PIP', 'ELE', 'ARC', 'PIP'])[1 + i % 5], case when i % 5 in (0, 3) then cl_block when i % 5 = 2 then cl_cable else null end, loc, vnd,
      (array['05.02', '07', '08', '05.02', '07'])[1 + i % 5], 'CLOSED', d, d - interval '20 hours', res,
      case res when 'C' then 'Tolerans dışı; düzeltilip yeniden çağrılacak.' when 'B' then 'Notlu onay: küçük eksikler punch listesinde.' end,
      'QC teknikeri', case when i % 3 = 0 then null else 'Müşavir · saha' end, d - interval '20 hours', i % 6 = 0, 4, case res when 'C' then 2 when 'B' then 1 else 0 end) returning id into ins;
    if res = 'C' then
      insert into qc_inspections(number, kind, project_id, title, discipline, location_id, vendor_id, wps_code, status, planned_at, submitted_at, result, inspector_name, attempt, parent_id, created_at, items_total)
      select qc_next('WIR'), kind, project_id, title || ' · yeniden muayene', discipline, location_id, vendor_id, wps_code, 'CLOSED', planned_at + interval '2 days', planned_at + interval '1 day', 'A', 'QC teknikeri', 2, id, planned_at + interval '1 day', 4
      from qc_inspections where id = ins;
    end if;
  end loop;

  -- MIR: donatı sevkiyatı (bugün) ve kablo (bekliyor)
  select id into po1 from po where project_id = pj order by created_at limit 1;
  select id into pl1 from po_lines where po_id = po1 order by item_no limit 1;
  insert into qc_inspections(number, kind, project_id, title, discipline, itp_id, activity_id, checklist_id, vendor_id, po_id, po_line_id, qty, unit, wps_code, status, planned_at, submitted_at, description, created_at)
  select qc_next('MIR'), 'MIR', pj, 'Ø16–Ø25 B500C donatı · 42 t sevkiyat', 'STR', itp1, id, cl_mir, v_steel, po1, pl1, 42, 'TON', '03.01', 'SUBMITTED', date_trunc('day', now()) + interval '10 hours', now() - interval '26 hours', 'İrsaliye 2026-118, 3 TIR', now() - interval '26 hours'
  from qc_itp_activities where itp_id = itp1 and seq = 3;
  insert into qc_inspections(number, kind, project_id, title, discipline, checklist_id, vendor_id, wps_code, status, planned_at, submitted_at, short_notice, created_at)
  values (qc_next('MIR'), 'MIR', pj, 'NYY 4×95 kablo · 6 makara', 'ELE', cl_mir, v_ele, '08', 'SUBMITTED', date_trunc('day', now()) + interval '1 day 8 hours', now() - interval '2 hours', true, now() - interval '2 hours');
  -- ITP-2 (onay bekliyor) için gözetim taslağı
  insert into qc_inspections(number, kind, project_id, title, discipline, location_text, vendor_id, wps_code, status, planned_at, created_at)
  values (qc_next('SVL'), 'SURV', pj, 'Kaynakçı belgeleri ve kaynak defteri kontrolü', 'PIP', 'Mekanik atölye', v_mec, '07', 'DRAFT', date_trunc('day', now()) + interval '2 days 9 hours', now());

  update qc_inspections set inspected_at = planned_at + interval '1 hour' where result is not null;

  -- ─── punch ───
  for i in 1..28 loop
    loc := rooms[1 + (i * 5) % array_length(rooms, 1)];
    insert into qc_punch(number, project_id, title, category, discipline, location_id, system_id, vendor_id, manager_id, approver_id, assignee_id, status, due_date, root_cause, created_at, response, cost_est, backcharge, created_by)
    values (qc_next('PCH'), pj,
      (array['Sıva çatlağı (kolon-duvar birleşimi)', 'Kapı kasası şakülde değil', 'Seramik derzi eksik', 'Islak hacim süzgeç kotu yüksek', 'Priz kapağı kırık', 'Yangın kapısı kapanmıyor',
             'Boya akıntısı', 'Kablo tavası kapağı eksik', 'Pis su borusunda askı eksik', 'Pencere silikonu eksik', 'Döşeme yüzeyinde segregasyon', 'Kolon köşesi kırık'])[1 + i % 12],
      case when i % 9 = 0 then 'A' when i % 3 = 0 then 'C' else 'B' end,
      (array['ARC', 'ARC', 'ARC', 'PIP', 'ELE', 'ARC', 'ARC', 'ELE', 'PIP', 'ARC', 'STR', 'STR'])[1 + i % 12], loc,
      subs[1 + ((i * 5) % array_length(rooms, 1)) / 3], (array[v_con, v_con, v_con, v_mec, v_ele, v_con, v_con, v_ele, v_mec, v_con, v_con, v_con])[1 + i % 12], adm, adm, case when i % 4 = 0 then usr2 end,
      case when i <= 9 then 'CLOSED' when i <= 13 then 'READY' when i = 14 then 'NOT_ACCEPTED' when i = 15 then 'DISPUTED' else 'OPEN' end,
      current_date + (i % 10) - 4, (array['WRK-01', 'WRK-03', 'WRK-01', 'WRK-03', 'MAT-02', 'WRK-02', 'WRK-01', 'COO-01', 'MET-02', 'WRK-02', 'WRK-01', 'MAT-03'])[1 + i % 12],
      now() - ((40 - i) || ' days')::interval, case when i between 10 and 14 then 'Düzeltildi, fotoğraf ekte.' when i = 15 then 'Bu iş bizim kapsamımızda değil (cam taşeronu).' end,
      case when i % 5 = 0 then 1500 + i * 120 end, i % 5 = 0, adm);
  end loop;
  update qc_punch set closed_at = updated_at - interval '3 days' where status = 'CLOSED';

  -- ─── ölçüm cihazları ───
  insert into qc_instruments(code, name, kind, make, model, serial_no, project_id, holder, interval_months, last_cal, cert_no, cal_vendor_id, status) values
    ('CAL-0001', 'Beton test presi 3000 kN', 'Pres', 'Utest', 'UTC-4330', 'P-1182', pj, 'Saha laboratuvarı', 12, current_date - 200, 'KAL-25-1182', v_lab, 'IN_USE'),
    ('CAL-0002', 'Total station', 'Ölçme', 'Leica', 'TS07', 'TS-55821', pj, 'Harita ekibi', 12, current_date - 340, 'KAL-25-0921', v_lab, 'IN_USE'),
    ('CAL-0003', 'Optik nivo', 'Ölçme', 'Topcon', 'AT-B4', 'N-2231', pj, 'Harita ekibi', 12, current_date - 100, 'KAL-26-0102', v_lab, 'IN_USE'),
    ('CAL-0004', 'Tork anahtarı 40–200 Nm', 'Mekanik', 'Norbar', 'TTi 200', 'TQ-7781', pj, 'Mekanik ekip', 12, current_date - 380, 'KAL-25-0611', v_lab, 'IN_USE'),
    ('CAL-0005', 'Manometre 0–40 bar (1)', 'Basınç', 'Wika', '232.50', 'M-40-11', pj, 'Mekanik ekip', 6, current_date - 60, 'KAL-26-0410', v_lab, 'IN_USE'),
    ('CAL-0006', 'Manometre 0–40 bar (2)', 'Basınç', 'Wika', '232.50', 'M-40-12', pj, 'Mekanik ekip', 6, current_date - 60, 'KAL-26-0411', v_lab, 'IN_USE'),
    ('CAL-0007', 'İzolasyon direnci ölçer (megger)', 'Elektrik', 'Fluke', '1555', 'F-90021', pj, 'Elektrik ekip', 12, current_date - 50, 'KAL-26-0377', v_lab, 'IN_USE'),
    ('CAL-0008', 'Paspay ölçer (covermeter)', 'Ölçme', 'Proceq', 'Profometer', 'PM-6612', pj, 'QC', 12, current_date - 352, 'KAL-25-1002', v_lab, 'IN_USE'),
    ('CAL-0009', 'Slump konisi seti', 'Beton', 'Matest', 'C180', 'SL-01', pj, 'Saha laboratuvarı', 12, null, null, null, 'STORE');
  select array_agg(id order by code) into inst from qc_instruments;

  -- ─── testler: küp 7/28, slump, hidrostatik, megger ───
  for k in 1..3 loop   -- B1, K1, K2 dökümleri
    d := now() - ((5 - k) * 14 - 8 || ' days')::interval;
    insert into qc_tests(number, project_id, test_type, title, location_id, wps_code, sample_ref, sampled_on, due_on, tested_on, lab_vendor_id, instrument_id, spec_text, spec_min, unit, result_value, report_no)
      values (qc_next('TST'), pj, 'SLUMP', 'Taze beton slump', floors[k], '03.01', 'DÖK-' || (100 + k), d::date, d::date, d::date, v_lab, null, 'S4: 160–210 mm', 160, 'mm', 180 + k * 5, null);
    insert into qc_tests(number, project_id, test_type, title, location_id, wps_code, sample_ref, sampled_on, due_on, tested_on, lab_vendor_id, instrument_id, spec_text, spec_min, unit, result_value, report_no)
      values (qc_next('TST'), pj, 'CUBE7', 'Küp basınç · 7 gün', floors[k], '03.01', 'DÖK-' || (100 + k), d::date, d::date + 7, case when d::date + 7 <= current_date then d::date + 7 end, v_lab, inst[1],
              'C30/37 · 7 günde ≈ %65', 24, 'MPa', case when d::date + 7 <= current_date then 27.5 + k end, case when d::date + 7 <= current_date then 'LAB-7-' || (100 + k) end);
    insert into qc_tests(number, project_id, test_type, title, location_id, wps_code, sample_ref, sampled_on, due_on, tested_on, lab_vendor_id, instrument_id, spec_text, spec_min, unit, result_value, report_no)
      values (qc_next('TST'), pj, 'CUBE28', 'Küp basınç · 28 gün', floors[k], '03.01', 'DÖK-' || (100 + k), d::date, d::date + 28, case when d::date + 28 <= current_date then d::date + 28 end, v_lab, inst[1],
              'C30/37 · fck,küp ≥ 37 MPa', 37, 'MPa', case when d::date + 28 <= current_date then case when k = 1 then 35.8 else 41.2 end end, case when d::date + 28 <= current_date then 'LAB-28-' || (100 + k) end)
      returning id into tst;
    if k = 1 then
      insert into ncr(project_id, number, title, discipline, location, location_id, wps_code, severity, vendor_id, description, root_cause_code, due_date, status, source, source_ref, created_by)
        values (pj, 'NCR-QC-0002', 'B1 perde betonu 28 gün küp dayanımı düşük (35,8 MPa)', 'STR', 'A-B1', floors[1], '03.01', 'critical', v_beton,
                '28 günlük küp ortalaması 35,8 MPa < 37 MPa. Karot alınacak, statik değerlendirme istenecek.', 'MAT-02', current_date + 5, 'open', 'TEST', (select number from qc_tests where id = tst), adm) returning id into n2;
      update qc_tests set ncr_id = n2 where id = tst;
    end if;
  end loop;
  insert into qc_tests(number, project_id, test_type, title, location_text, wps_code, sample_ref, sampled_on, due_on, tested_on, instrument_id, spec_text, spec_min, unit, result_value, report_no)
    values (qc_next('TST'), pj, 'HYDRO', 'Hidrostatik test · TP-07-01', 'Mekanik oda B1', '07', 'TP-07-01', current_date - 6, current_date - 6, current_date - 6, inst[5], '1,5 × 10 bar = 15 bar, 30 dk', 15, 'bar', 15.2, 'HT-0701'),
           (qc_next('TST'), pj, 'IR_TEST', 'İzolasyon direnci · ana dağıtım', 'Elektrik odası B1', '08', 'KBL-B1-001..012', current_date - 4, current_date - 4, current_date - 4, inst[7], '≥ 100 MΩ @1000 V', 100, 'MΩ', 650, 'IR-B1-01'),
           (qc_next('TST'), pj, 'HYDRO', 'Hidrostatik test · TP-07-02', 'Kat 1 şaft', '07', 'TP-07-02', current_date + 2, current_date + 2, null, null, '15 bar, 30 dk', 15, 'bar', null, null),
           (qc_next('TST'), pj, 'COMPACTION', 'Dolgu sıkışma (kum konisi)', 'A Blok çevre dolgu', '02', 'DLG-03', current_date - 1, current_date, null, null, '≥ %95 Proctor', 95, '%', null, null);

  -- ─── denetimler ve bulgular ───
  insert into qc_audits(number, project_id, kind, title, standard, scope, planned_on, done_on, lead_auditor, status, summary)
    values (qc_next('AUD'), pj, 'INTERNAL', 'Proje kalite planı iç denetimi · Q4', 'ISO 9001:2015 · PQP', 'ITP uygulaması, kayıt kontrolü, kalibrasyon, NCR süreci', current_date - 20, current_date - 19, 'Kalite müdürü', 'REPORTED', '2 minör uygunsuzluk, 1 gözlem.')
    returning id into aud;
  insert into qc_findings(number, audit_id, project_id, grade, requirement, description, root_cause, correction, corrective_action, owner_name, due_date, status) values
    (qc_next('CAR'), aud, pj, 'MINOR', 'ISO 9001 7.1.5.2', 'Tork anahtarı CAL-0004 kalibrasyon süresi geçmiş halde sahada bulundu.', 'EQP-02', 'Cihaz karantinaya alındı.', 'Kalibrasyon takibi sistemde kilitle bağlandı; aylık kontrol.', 'Mekanik şef', current_date + 10, 'ACTION'),
    (qc_next('CAR'), aud, pj, 'MINOR', 'ISO 9001 8.5.1', 'K1 döşeme dökümünde MEP disiplin imzası alınmadan pour card kapatılmış.', 'MET-02', 'Eksik imza tamamlandı.', 'Pour card kontrol listesine kritik madde eklendi.', 'Saha şefi', current_date - 2, 'VERIFY'),
    (qc_next('CAR'), aud, pj, 'OBS', 'PQP §6', 'Muayene taleplerinin %18''i müşavir bildirim süresinden kısa açılıyor.', 'MGT-01', null, 'Haftalık muayene planı toplantısı.', 'Proje müdürü', current_date + 20, 'OPEN');
  insert into qc_audits(number, project_id, kind, title, standard, scope, auditee_vendor_id, planned_on, done_on, lead_auditor, status, summary)
    values (qc_next('AUD'), pj, 'SUBCON', 'Mekanik taşeron saha denetimi', 'Sözleşme Ek-QA', 'Kaynak kontrol, malzeme izlenebilirliği', v_mec, current_date - 8, current_date - 8, 'Kalite mühendisi', 'DONE', 'Kaynak haritası güncel değil.') returning id into aud;
  insert into qc_findings(number, audit_id, project_id, grade, requirement, description, root_cause, corrective_action, vendor_id, owner_name, due_date, status) values
    (qc_next('CAR'), aud, pj, 'MAJOR', 'Sözleşme Ek-QA §4.2', 'Kaynak haritası ve kaynakçı-kaynak eşleşmesi tutulmuyor; izlenebilirlik yok.', 'MGT-02', 'Kaynak defteri dijital tutulacak; tüm kaynaklar geriye dönük eşlenecek.', v_mec, 'Mekanik taşeron QC', current_date + 7, 'OPEN'),
    (qc_next('CAR'), aud, pj, 'MINOR', 'ASME B31.3 §328', 'Elektrot kurutma fırını sıcaklık kaydı yok.', 'WRK-02', 'Fırın kayıt formu başlatıldı.', v_mec, 'Mekanik taşeron QC', current_date + 3, 'ACTION');
  insert into qc_audits(number, project_id, kind, title, standard, scope, auditee_vendor_id, planned_on, lead_auditor, status)
    values (qc_next('AUD'), null, 'SUPPLIER', 'Hazır beton tesisi denetimi', 'TS EN 206 · TS 13515', 'Üretim kontrolü, agrega, laboratuvar', v_beton, current_date + 6, 'Kalite müdürü', 'PLANNED');
  insert into qc_findings(number, project_id, grade, requirement, description, root_cause, corrective_action, owner_name, due_date, status, effective, verified_at) values
    (qc_next('CAR'), pj, 'MINOR', 'PQP §8', 'Muayene sonuçları müşavire 3 güne kadar geç iletiliyor.', 'COO-02', 'Sonuç sistemden anında bildirim.', 'Kalite şefi', current_date - 15, 'CLOSED', true, current_date - 10);

  -- ─── sertifikalar ───
  insert into qc_certificates(number, project_id, system_id, kind, status, exceptions, signed_by_contractor, signed_by_client, created_by)
    values (qc_next('CRT'), pj, subs[1], 'PHO', 'DRAFT', 'Bodrum kat kısmi teslim; C punch listesi ekte.', null, null, adm);
end $$;
alter table public.qc_inspections enable trigger qc_inspection_notify;
alter table public.qc_punch enable trigger qc_punch_notify;
alter table public.qc_itps enable trigger qc_itp_notify;
alter table public.qc_certificates enable trigger qc_cert_notify;
