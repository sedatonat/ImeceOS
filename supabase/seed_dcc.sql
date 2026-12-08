-- SOPS008XA · DCC örnek verisi (seed_demo.sql'den SONRA çalıştırılır). Firma adları kurgusaldır.
-- Firmalar, katılımcılar, dağıtım matrisi, iş akışı şablonu, doküman + revizyonlar, transmittal / RFI / talimat / duyuru / mektup,
-- süren ve biten inceleme (yorum listesiyle), tedarikçi doküman listesi (VDRL).
do $$
declare
  pj uuid := (select id from projects where job_no = '10001');
  adm uuid := (select id from profiles where status = 'active' order by (role = 'admin') desc, created_at limit 1);
  home uuid; isv uuid; msv uuid; mek uuid; elk uuid; dmr uuid;
  po2 uuid; po3 uuid; v record; u record; i int := 0;
  d uuid; r uuid; r2 uuid; m uuid; m2 uuid; w uuid; st1 uuid; st2 uuid; t1 uuid;
  rev_str4 uuid; rev_str3 uuid; rev_mec uuid; rev_arc uuid; rev_hv uuid; rev_ds uuid; rev_ga uuid;
begin
  if pj is null then raise exception 'Önce seed_demo.sql çalıştırın (10001 projesi yok).'; end if;
  -- Temizlik (demo projesi)
  delete from dc_mail where project_id = pj; delete from dc_reviews where project_id = pj; delete from dc_documents where project_id = pj;
  delete from dc_counters where project_id = pj; delete from dc_dist_rules where project_id = pj; delete from dc_project_orgs where project_id = pj;
  delete from dc_wf_templates where project_id = pj or project_id is null and name like '%(demo)%';

  -- ── Firmalar ──
  home := dc_ensure_home();
  update dc_orgs set code = 'ANA', name = 'Ana Yüklenici İnşaat A.Ş. (demo)' where id = home;
  insert into dc_orgs (code, name, kind, email_domain) values ('ISV', 'Örnek Yatırım A.Ş. (işveren)', 'client', 'ornekyatirim.com') on conflict (org_id, code) do update set name = excluded.name returning id into isv;
  insert into dc_orgs (code, name, kind, email_domain) values ('MSV', 'Örnek Proje Müşavirlik', 'consultant', 'ornekmusavir.com') on conflict (org_id, code) do update set name = excluded.name returning id into msv;
  insert into dc_orgs (code, name, kind, vendor_id) values ('MEK', 'Örnek Mekanik Taahhüt', 'subcontractor', (select id from vendors where name = 'Örnek Mekanik Taahhüt' limit 1)) on conflict (org_id, code) do update set vendor_id = excluded.vendor_id returning id into mek;
  insert into dc_orgs (code, name, kind, vendor_id) values ('ELK', 'Örnek Elektrik Taahhüt', 'subcontractor', (select id from vendors where name = 'Örnek Elektrik Taahhüt' limit 1)) on conflict (org_id, code) do update set vendor_id = excluded.vendor_id returning id into elk;
  insert into dc_orgs (code, name, kind, vendor_id) values ('DMR', 'Örnek Demir Çelik Ltd.', 'vendor', (select id from vendors where name = 'Örnek Demir Çelik Ltd.' limit 1)) on conflict (org_id, code) do update set vendor_id = excluded.vendor_id returning id into dmr;
  insert into dc_project_orgs (project_id, org_id, role) values (pj, home, 'Ana yüklenici'), (pj, isv, 'İşveren'), (pj, msv, 'Müşavir'), (pj, mek, 'Mekanik taşeron'), (pj, elk, 'Elektrik taşeron'), (pj, dmr, 'Donatı tedarikçisi') on conflict do nothing;
  -- Demo kullanıcıları: ilk kullanıcı ana firmada kalır; diğerleri sırayla işveren / müşavir / mekanik taşeron olur (farklı firma gözüyle denemek için).
  for u in select id from profiles where status = 'active' and id <> adm and id not in (select user_id from dc_org_members) order by created_at limit 3 loop
    i := i + 1;
    insert into dc_org_members (org_id, user_id, role) values (case i when 1 then msv when 2 then mek else isv end, u.id, 'controller') on conflict do nothing;
  end loop;

  -- ── Dağıtım matrisi ve şablon ──
  insert into dc_dist_rules (project_id, discipline, org_id, action) values (pj, 'STR', msv, 'action'), (pj, 'STR', isv, 'info'), (pj, 'ARC', msv, 'action'), (pj, 'ARC', isv, 'info'), (pj, 'MEC', msv, 'action'), (pj, 'MEC', mek, 'info'), (pj, 'HVAC', msv, 'action'), (pj, 'HVAC', mek, 'info');
  insert into dc_wf_templates (project_id, name, steps) values
    (pj, 'Çizim · iç kontrol + müşavir onayı', jsonb_build_array(jsonb_build_object('name', 'Disiplin incelemesi', 'mode', 'all', 'days', 5, 'reviewers', jsonb_build_array('u:' || adm)), jsonb_build_object('name', 'Müşavir onayı', 'mode', 'any', 'days', 7, 'reviewers', jsonb_build_array('o:' || msv)))),
    (null, 'Tedarikçi dokümanı · mühendislik incelemesi (demo)', jsonb_build_array(jsonb_build_object('name', 'Mühendislik incelemesi', 'mode', 'all', 'days', 7, 'reviewers', jsonb_build_array('u:' || adm)), jsonb_build_object('name', 'Doküman kontrol', 'mode', 'any', 'days', 2, 'reviewers', jsonb_build_array('u:' || adm))));

  -- ── Dokümanlar: eski defter + yeni örnekler ──
  perform dc_import_legacy();
  select current_rev_id into rev_str4 from dc_documents where project_id = pj and number = '10001-STR-DWG-0401';
  select current_rev_id into rev_str3 from dc_documents where project_id = pj and number = '10001-STR-DWG-0301';
  select current_rev_id into rev_mec from dc_documents where project_id = pj and number = '10001-MEC-MS-0002';
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, wps_code, area) values (pj, home, '10001-ARC-DWG-0101', 'Zemin kat mimari plan', 'ARC', 'DWG', '05.02', 'A blok') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, review_code, review_status, revision_date, description) values (d, '00', 'IFR', 'B', 'reviewed', current_date - 40, 'İlk yayın');
  insert into dc_revisions (document_id, rev, purpose, review_code, review_status, revision_date, description) values (d, '01', 'IFA', 'A', 'reviewed', current_date - 21, 'Müşavir notları işlendi');
  insert into dc_revisions (document_id, rev, purpose, revision_date, description) values (d, '02', 'IFC', current_date - 9, 'Uygulama için yayın') returning id into rev_arc;
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, wps_code, area) values (pj, home, '10001-ARC-DWG-0102', '1. kat mimari plan', 'ARC', 'DWG', '05.02', 'A blok') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, revision_date) values (d, '00', 'IFR', current_date - 6);
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, wps_code) values (pj, home, '10001-HVAC-DWG-0201', 'Klima santrali dairesi yerleşimi', 'HVAC', 'DWG', '06.02') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, revision_date, description) values (d, '00', 'IFA', current_date - 12, 'AHU-01..06 yerleşimi') returning id into rev_hv;
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, wps_code) values (pj, home, '10001-GEN-SPC-0001', 'Genel teknik şartname', 'GEN', 'SPC', '01') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, review_code, review_status, revision_date) values (d, 'A', 'IFC', 'A', 'reviewed', current_date - 90);
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, wps_code) values (pj, home, '10001-CIV-ITP-0003', 'Betonarme muayene ve test planı', 'CIV', 'ITP', '03.02') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, review_code, review_status, revision_date) values (d, '01', 'IFA', 'B', 'reviewed', current_date - 30);
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, wps_code) values (pj, home, '10001-ELE-DWG-0501', 'Ana dağıtım panosu tek hat şeması', 'ELE', 'DWG', '07.01') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, revision_date) values (d, '00', 'IFR', current_date - 3);
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type, wps_code) values (pj, home, '10001-STR-CAL-0011', 'B blok döşeme statik hesabı', 'STR', 'CAL', '03.02') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, state, revision_date, description) values (d, '00', 'IFR', 'wip', current_date - 1, 'Çalışma kopyası');
  -- Taşeronun kendi dokümanları (MEK kayıt defteri; ana firmaya transmittal ile gelir)
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type) values (pj, mek, 'MEK-HVAC-DS-001', 'Klima santrali teknik veri föyü', 'HVAC', 'DS') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, revision_date) values (d, 'A', 'IFA', current_date - 4) returning id into rev_ds;
  insert into dc_documents (project_id, owner_org_id, number, title, discipline, doc_type) values (pj, mek, 'MEK-HVAC-DWG-002', 'Kanal güzergâhı genel yerleşim (GA)', 'HVAC', 'DWG') returning id into d;
  insert into dc_revisions (document_id, rev, purpose, review_code, review_status, revision_date) values (d, 'A', 'IFA', 'A', 'reviewed', current_date - 25) returning id into rev_ga;

  -- ── Yazışma ──
  -- 1) Transmittal: IFC çizim müşavir ve işverene
  insert into dc_mail (project_id, number, mail_type, subject, body, from_user, from_org, purpose, response_type, sent_at)
    values (pj, 'ANA-TRN-' || lpad(dc_next(pj, home, 'TRN')::text, 6, '0'), 'TRN', 'B blok 3. kat kalıp planı rev 02 · uygulama için', 'Ekteki çizim A koduyla onaylanmış olup uygulama için yayınlanmıştır. Eski revizyonlar sahadan toplanacaktır.', adm, home, 'IFC', null, now() - interval '18 days') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id, read_at) values (m, 'to', null, msv, now() - interval '17 days'), (m, 'cc', null, isv, null);
  insert into dc_mail_docs (mail_id, revision_id, document_id) select m, rev_str3, document_id from dc_revisions where id = rev_str3;
  insert into dc_shares (revision_id, document_id, org_id, mail_id, shared_at) select rev_str3, document_id, o, m, now() - interval '18 days' from dc_revisions, unnest(array[msv, isv]) o where id = rev_str3;
  -- 2) Transmittal: onay için, cevap bekleniyor
  insert into dc_mail (project_id, number, mail_type, subject, body, from_user, from_org, purpose, response_type, due_date, sent_at)
    values (pj, 'ANA-TRN-' || lpad(dc_next(pj, home, 'TRN')::text, 6, '0'), 'TRN', 'B blok 4. kat kalıp planı rev 01 · onay için', 'Onayınıza sunulur. Döküm programı nedeniyle 3 gün içinde dönüş rica olunur.', adm, home, 'IFA', 'approval', current_date + 3, now() - interval '4 days') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id, read_at) values (m, 'to', null, msv, now() - interval '3 days');
  insert into dc_mail_docs (mail_id, revision_id, document_id) select m, rev_str4, document_id from dc_revisions where id = rev_str4;
  insert into dc_shares (revision_id, document_id, org_id, mail_id) select rev_str4, document_id, msv, m from dc_revisions where id = rev_str4;
  -- 3) Taşerondan RFI · süresi geçmiş, ana firmadan cevap bekleniyor
  insert into dc_mail (project_id, number, mail_type, subject, body, from_org, response_type, due_date, sent_at, attributes)
    values (pj, 'MEK-RFI-' || lpad(dc_next(pj, mek, 'RFI')::text, 6, '0'), 'RFI', 'Klima santrali askı detayı · tavan kotu çakışması', 'AHU-03 askı noktaları kiriş altı kotu ile çakışıyor (aks C-4). Alternatif askı detayı ya da kot değişikliği için talimatınızı bekliyoruz.', mek, 'reply', current_date - 2, now() - interval '9 days', '{"discipline":"HVAC","wps_code":"06.02"}') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id, read_at) values (m, 'to', adm, home, now() - interval '8 days');
  insert into dc_mail_links (mail_id, link_type, ref, label) select m, 'po', id::text, number || ' · ' || title from po where project_id = pj and title like 'Sıhhi%' limit 1;
  -- 4) Bizden müşavire RFI · cevaplandı (ortalama cevap süresi için)
  insert into dc_mail (project_id, number, mail_type, subject, body, from_user, from_org, response_type, due_date, sent_at, attributes)
    values (pj, 'ANA-RFI-' || lpad(dc_next(pj, home, 'RFI')::text, 6, '0'), 'RFI', 'Bodrum perde duvar su yalıtımı detayı', 'Şartname 7.3 ile çizim detayı farklı membran kalınlığı veriyor (3 mm / 4 mm). Hangisi geçerlidir?', adm, home, 'reply', current_date - 20, now() - interval '27 days', '{"discipline":"CIV"}') returning id into m;
  insert into dc_mail (project_id, number, mail_type, subject, body, from_org, parent_id, is_response, sent_at)
    values (pj, 'MSV-RES-' || lpad(dc_next(pj, msv, 'RES')::text, 6, '0'), 'RES', 'RE: Bodrum perde duvar su yalıtımı detayı', 'Şartname geçerlidir: 4 mm membran uygulanacaktır. Çizim bir sonraki revizyonda düzeltilecektir.', msv, m, true, now() - interval '23 days') returning id into m2;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id, read_at, responded_at, response_mail_id) values (m, 'to', null, msv, now() - interval '26 days', now() - interval '23 days', m2);
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id, read_at) values (m2, 'to', adm, home, now() - interval '22 days');
  -- 5) Bizden müşavire RFI · bekliyor
  insert into dc_mail (project_id, number, mail_type, subject, body, from_user, from_org, response_type, due_date, sent_at, attributes)
    values (pj, 'ANA-RFI-' || lpad(dc_next(pj, home, 'RFI')::text, 6, '0'), 'RFI', 'B blok 4. kat döşeme boşluğu · şaft ölçüsü', 'Mekanik şaft S-2 için mimari 60×120, statik 60×100 cm gösteriyor. Hangi ölçü esas alınacak?', adm, home, 'reply', current_date + 4, now() - interval '2 days', '{"discipline":"STR","wps_code":"03.02"}') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id) values (m, 'to', null, msv), (m, 'cc', null, mek);
  -- 6) Müşavirden saha talimatı · işlem bekleniyor
  insert into dc_mail (project_id, number, mail_type, subject, body, from_org, response_type, due_date, sent_at)
    values (pj, 'MSV-SI-' || lpad(dc_next(pj, msv, 'SI')::text, 6, '0'), 'SI', 'Döşeme kalıp söküm süreleri', 'Soğuk hava koşulları nedeniyle döşeme kalıpları en erken 10. günde, numune basınç sonuçları alındıktan sonra sökülecektir. Uygulamayı yazılı teyit ediniz.', msv, 'action', current_date + 5, now() - interval '1 day') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id) values (m, 'to', adm, home);
  -- 7) Duyuru: projedeki herkese, panoda sabit
  insert into dc_mail (project_id, number, mail_type, subject, body, from_user, from_org, response_type, broadcast, pinned_until, sent_at)
    values (pj, 'ANA-NOT-' || lpad(dc_next(pj, home, 'NOT')::text, 6, '0'), 'NOT', 'Şantiye giriş kuralları 1 Aralık''tan itibaren değişiyor', E'Turnike girişinde kişisel QR kart zorunludur. Ziyaretçiler en az 24 saat önce bildirilmelidir.\nAraç girişleri yalnız Kapı 2''den, 07:00–19:00 arasındadır.', adm, home, 'info', true, current_date + 14, now() - interval '5 hours') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id) select m, 'to', null, o from unnest(array[isv, msv, mek, elk, dmr]) o;
  -- 8) İşverenden resmi yazı
  insert into dc_mail (project_id, number, mail_type, subject, body, from_org, response_type, due_date, sent_at)
    values (pj, 'ISV-LET-' || lpad(dc_next(pj, isv, 'LET')::text, 6, '0'), 'LET', 'Revize iş programı talebi', 'Sözleşmenin 8.3 maddesi uyarınca, mekanik işlerdeki gecikmeyi gösteren revize iş programının 10 gün içinde sunulmasını rica ederiz.', isv, 'reply', current_date + 8, now() - interval '2 days') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id) values (m, 'to', adm, home);
  -- 9) Toplantı tutanağı
  insert into dc_mail (project_id, number, mail_type, subject, body, from_user, from_org, response_type, sent_at)
    values (pj, 'ANA-MOM-' || lpad(dc_next(pj, home, 'MOM')::text, 6, '0'), 'MOM', 'Haftalık koordinasyon toplantısı #14', E'1. B blok 4. kat döküm tarihi: müşavir onayına bağlı.\n2. AHU askı detayı: tasarım ekibi 2 gün içinde alternatif sunacak.\n3. VDRL gecikmeleri: mekanik taşeron V04 ve V05''i hafta sonuna kadar sunacak.', adm, home, 'info', now() - interval '3 days') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id) select m, 'to', null, o from unnest(array[isv, msv, mek]) o;
  -- 10) Taşerondan transmittal (veri föyü) · onay için
  insert into dc_mail (project_id, number, mail_type, subject, body, from_org, purpose, response_type, due_date, sent_at)
    values (pj, 'MEK-TRN-' || lpad(dc_next(pj, mek, 'TRN')::text, 6, '0'), 'TRN', 'Tedarikçi dokümanı · V02 Klima santrali veri föyü', 'VDRL V02 kalemi için onayınıza sunulur.', mek, 'IFA', 'approval', current_date + 6, now() - interval '4 days') returning id into m;
  insert into dc_mail_recipients (mail_id, kind, user_id, org_id, read_at) values (m, 'to', adm, home, now() - interval '3 days');
  insert into dc_mail_docs (mail_id, revision_id, document_id) select m, rev_ds, document_id from dc_revisions where id = rev_ds;
  insert into dc_shares (revision_id, document_id, org_id, mail_id) select rev_ds, document_id, home, m from dc_revisions where id = rev_ds;
  insert into dc_shares (revision_id, document_id, org_id) select rev_ga, document_id, home from dc_revisions where id = rev_ga;

  -- ── İnceleme 1: süren (adım 1 bizde) ──
  insert into dc_reviews (project_id, number, title, initiator, initiator_org, due_date, return_to_org, started_at)
    values (pj, 'ANA-WF-' || lpad(dc_next(pj, home, 'WF')::text, 6, '0'), '10001-HVAC-DWG-0201 rev 00 · Klima santrali dairesi yerleşimi', adm, home, current_date + 9, null, now() - interval '3 days') returning id into w;
  insert into dc_review_docs (review_id, revision_id) values (w, rev_hv);
  insert into dc_review_steps (review_id, seq, name, mode, days, due_date, status, started_at, reviewers) values (w, 1, 'Disiplin incelemesi', 'all', 5, current_date + 2, 'active', now() - interval '3 days', jsonb_build_array('u:' || adm)) returning id into st1;
  insert into dc_review_steps (review_id, seq, name, mode, days, status, reviewers) values (w, 2, 'Müşavir onayı', 'any', 7, 'pending', jsonb_build_array('o:' || msv));
  insert into dc_review_tasks (review_id, step_id, user_id) values (w, st1, adm);
  update dc_revisions set review_status = 'in_review' where id = rev_hv;
  insert into dc_review_comments (review_id, revision_id, ref, comment, severity, created_by) values (w, rev_hv, 'Pafta 1 · aks D', 'AHU-04 bakım boşluğu 80 cm''den az görünüyor; üretici en az 100 cm istiyor.', 'major', adm);
  -- ── İnceleme 2: tamamlandı, C kodu, yorum listesiyle ──
  insert into dc_reviews (project_id, number, title, initiator, initiator_org, status, outcome, due_date, started_at, completed_at, return_to_org, notes)
    values (pj, 'ANA-WF-' || lpad(dc_next(pj, home, 'WF')::text, 6, '0'), '10001-MEC-MS-0002 rev 00 · Tesisat montaj yöntem açıklaması', adm, home, 'completed', 'C', current_date - 10, now() - interval '20 days', now() - interval '11 days', mek, 'Sonuç gönderildi: (demo)') returning id into w;
  insert into dc_review_docs (review_id, revision_id, outcome) values (w, rev_mec, 'C');
  insert into dc_review_steps (review_id, seq, name, mode, days, due_date, status, started_at, completed_at, reviewers) values (w, 1, 'Mekanik mühendislik', 'all', 7, current_date - 13, 'done', now() - interval '20 days', now() - interval '11 days', jsonb_build_array('u:' || adm)) returning id into st2;
  insert into dc_review_tasks (review_id, step_id, user_id, status, decision, comment, decided_at) values (w, st2, adm, 'done', 'C', 'Basınç testi ve dezenfeksiyon adımları eksik. Yorum listesindeki maddeler işlenerek tekrar sunulmalı.', now() - interval '11 days');
  insert into dc_review_comments (review_id, revision_id, ref, comment, severity, status, response, response_at, created_by) values
    (w, rev_mec, 'Madde 4.2', 'Hidrostatik basınç testi değeri ve süresi belirtilmemiş (TS EN 806-4).', 'major', 'responded', 'Rev 01''de 1,5×işletme basıncı, 2 saat olarak eklenecek.', now() - interval '8 days', adm),
    (w, rev_mec, 'Madde 5', 'Temiz su hattı dezenfeksiyon yöntemi eksik.', 'major', 'open', null, null, adm),
    (w, rev_mec, 'Ek-2', 'Ekipman listesinde kaynak makinesi kalibrasyon tarihi yok.', 'minor', 'open', null, null, adm);
  update dc_revisions set review_code = 'C', review_status = 'reviewed' where id = rev_mec;

  -- ── Tedarikçi doküman listesi (VDRL) ──
  select id into po2 from po where project_id = pj and title like 'Sıhhi tesisat%' limit 1;
  select id into po3 from po where project_id = pj and title = 'İnşaat demiri' limit 1;
  if po2 is not null then
    insert into vdr_items (po_id, project_id, vendor_org_id, code, title, doc_type, discipline, required_for, due_date, submitted_date, rev, review_code, status, submissions, document_id, last_revision_id) values
      (po2, pj, mek, 'V01', 'Kanal güzergâhı genel yerleşim (GA)', 'DWG', 'HVAC', 'IFA', current_date - 30, current_date - 26, 'A', 'A', 'accepted', 1, (select document_id from dc_revisions where id = rev_ga), rev_ga),
      (po2, pj, mek, 'V02', 'Klima santrali teknik veri föyü', 'DS', 'HVAC', 'IFA', current_date - 5, current_date - 4, 'A', null, 'submitted', 1, (select document_id from dc_revisions where id = rev_ds), rev_ds),
      (po2, pj, mek, 'V03', 'Tesisat montaj yöntem açıklaması', 'MS', 'MEC', 'IFA', current_date - 21, current_date - 20, '00', 'C', 'returned', 1, (select document_id from dc_revisions where id = rev_mec), rev_mec),
      (po2, pj, mek, 'V04', 'Muayene ve test planı (ITP)', 'ITP', 'MEC', 'IFA', current_date - 6, null, null, null, 'expected', 0, null, null),
      (po2, pj, mek, 'V05', 'İmalat ve montaj programı', 'SCH', 'MEC', 'IFI', current_date - 1, null, null, null, 'expected', 0, null, null),
      (po2, pj, mek, 'V06', 'Kullanım ve bakım kılavuzu (O&M)', 'MAN', 'HVAC', 'IFA', current_date + 60, null, null, null, 'expected', 0, null, null);
  end if;
  if po3 is not null then
    insert into vdr_items (po_id, project_id, vendor_org_id, code, title, doc_type, discipline, required_for, due_date, status) values
      (po3, pj, dmr, 'V01', 'Malzeme sertifikaları (EN 10204 3.1)', 'CRT', 'STR', 'IFA', current_date - 3, 'expected'),
      (po3, pj, dmr, 'V02', 'Haddehane test raporları', 'RPT', 'STR', 'IFI', current_date + 10, 'expected');
  end if;
end $$;
