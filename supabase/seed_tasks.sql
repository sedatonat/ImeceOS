-- SOPS008XA · Task Management demo verisi. 0024_tasks.sql'den sonra (ve tercihen seed_demo / seed_equipment'tan sonra) çalıştırılır.
-- Tekrar çalıştırılabilir: yalnız demo kayıtlarını (source = 'demo') siler ve yeniden yazar. Kişiler mevcut aktif kullanıcılardan seçilir.
-- Tarihler bugüne göre üretilir: demo her gün güncel görünür. Firma ve iş adları kurgusaldır.

do $$
declare
  p1 uuid; p2 uuid; s1 uuid; s2 uuid; s3 uuid; u uuid[]; n int; adm uuid;
  e1 uuid; e2 uuid; t uuid; t2 uuid; t3 uuid; m1 uuid; d date := current_date;
  k int := 0;
begin
  select array_agg(id order by (role = 'admin') desc, created_at) into u from profiles where status = 'active';
  if u is null then raise notice 'Aktif kullanıcı yok; demo atlanıyor'; return; end if;
  n := array_length(u, 1); adm := u[1];
  perform set_config('request.jwt.claim.sub', adm::text, true);

  -- Temizlik
  delete from tm_items where source = 'demo';
  delete from tm_recurrences where source_ref like 'demo-%';
  delete from tm_meetings where number like 'MTG-D%';
  update tm_spaces s set seq = coalesce((select max(seq) from tm_items i where i.space_id = s.id), 0) where key in ('10001-PRC', '10001-SITE', '10002-LOG');

  -- Projeler ve alanlar (T-06)
  select id into p1 from projects where job_no = '10001';
  if p1 is null then insert into projects(job_no, name, country) values ('10001', 'Örnek karma kullanım projesi (demo)', 'TR') returning id into p1; end if;
  select id into p2 from projects where job_no = '10002';
  if p2 is null then insert into projects(job_no, name, country) values ('10002', 'Örnek rafineri genişleme EPC (demo)', 'TR') returning id into p2; end if;
  insert into tm_spaces(key, name, category, project_id, department, lead_id, wip) values
    ('10001-PRC', '10001 · Satın alma', 'project', p1, 'PRC', u[1], '{"IN_PROGRESS": 4}'),
    ('10001-SITE', '10001 · Saha', 'project', p1, 'SITE', u[1 + (1 % n)], '{"IN_PROGRESS": 6}'),
    ('10002-LOG', '10002 · Lojistik', 'project', p2, 'LOG', u[1 + (2 % n)], '{"IN_PROGRESS": 5}')
  on conflict (key) do update set project_id = excluded.project_id, lead_id = coalesce(tm_spaces.lead_id, excluded.lead_id);
  select id into s1 from tm_spaces where key = '10001-PRC';
  select id into s2 from tm_spaces where key = '10001-SITE';
  select id into s3 from tm_spaces where key = '10002-LOG';
  insert into tm_space_members(space_id, user_id, role) values (s1, u[1], 'admin') on conflict do nothing;
  if n > 1 then insert into tm_space_members(space_id, user_id, role) values (s1, u[2], 'lead'), (s2, u[2], 'admin') on conflict do nothing; end if;

  -- Ana iş (epic) ve görevler — 10001-PRC
  insert into tm_items(space_id, type_code, title, description, status, priority, assignee_id, reporter_id, start_date, due_date, source, source_ref)
    values (s1, 'EPC', 'Mekanik paket satın almaları — Blok A', 'HVAC, pompalar, yangın: RFQ → PO → expediting. Hedef: ROS''tan 3 hafta önce sipariş.', 'IN_PROGRESS', 'high', u[1], u[1], d - 21, d + 37, 'demo', 'e1') returning id into e1;
  insert into tm_record_links(item_id, record_type, record_ref) values (e1, 'WPS', '06.02');

  insert into tm_items(space_id, type_code, parent_id, title, description, status, priority, assignee_id, reporter_id, start_date, due_date, source, source_ref)
    values (s1, 'TSK', e1, 'Chiller RFQ teklif karşılaştırması', '3 tedarikçi, 2 × 450 kW. Teknik değerlendirme tablosu ve ticari karşılaştırma ekte olacak.', 'IN_PROGRESS', 'high', u[1 + (1 % n)], u[1], d - 12, d + 3, 'demo', 't1') returning id into t;
  insert into tm_record_links(item_id, record_type, record_ref) values (t, 'WPS', '06.02'), (t, 'CC', '06-010'), (t, 'RFQ', 'RFQ-0412');
  insert into tm_checklist(item_id, text, done, sort) values (t, 'Teknik değerlendirme tablosu (TBE)', true, 0), (t, 'Ticari karşılaştırma', true, 1), (t, 'Teslim süresi ROS ile uyumlu mu', false, 2);
  insert into tm_items(space_id, type_code, parent_id, title, status, assignee_id, reporter_id, due_date, source, source_ref, resolution, resolved_at)
    values (s1, 'SUB', t, 'Teknik değerlendirme — mekanik ofis görüşü', 'DONE', u[1 + (1 % n)], u[1], d - 2, 'demo', 't1a', 'done', now() - interval '2 days'),
           (s1, 'SUB', t, 'Ticari değerlendirme — fiyat farkı açıklaması', 'IN_PROGRESS', u[1 + (1 % n)], u[1], d + 2, 'demo', 't1b', null, null);
  insert into tm_comments(item_id, author_id, body, created_at) values (t, u[1 + (1 % n)], 'Teklif tablosu ekte; en uygun teklif 2. sırada, teslim 14 hafta.', now() - interval '1 day');

  insert into tm_items(space_id, type_code, parent_id, title, description, status, priority, assignee_id, reporter_id, start_date, due_date, source, source_ref)
    values (s1, 'APR', e1, 'Chiller PO onayı — 2 adet 450 kW', 'Seçilen teklifin PO onayı. Tahmini bedel 412.000 USD.', 'IN_REVIEW', 'high', u[1], u[1 + (1 % n)], d - 1, d + 4, 'demo', 't2') returning id into t2;
  insert into tm_record_links(item_id, record_type, record_ref) values (t2, 'PO', 'PO-2026-0418'), (t2, 'WPS', '06.02'), (t2, 'CC', '06-010');
  insert into tm_approvals(item_id, step, label, approver_id, decision, decided_at, reason) values
    (t2, 1, 'Ekip lideri', u[1 + (1 % n)], 'approved', now() - interval '20 hours', 'Teknik uygun.'),
    (t2, 2, 'Alan yöneticisi', u[1], 'pending', null, null);
  insert into tm_links(from_id, to_id, link_type) values (t, t2, 'blocks');

  insert into tm_items(space_id, type_code, title, description, status, priority, assignee_id, reporter_id, start_date, due_date, source, source_ref, labels)
    values (s1, 'EXP', 'Pompa grubu ETA > ROS — tedarikçiyle görüş', 'Otomasyon: ETA 12 gün sonra, ROS 5 gün sonra (L-06).', 'TODO', 'highest', u[1 + (2 % n)], u[1], d - 4, d - 2, 'demo', 't3', '{expediting}') returning id into t3;
  insert into tm_record_links(item_id, record_type, record_ref) values (t3, 'SHP', 'SHP-0091'), (t3, 'WPS', '06.01');
  insert into tm_items(space_id, type_code, title, status, priority, assignee_id, reporter_id, start_date, due_date, source, source_ref, description)
    values (s1, 'TSK', 'Kablo tavası RFQ — 3 tedarikçi', 'ON_HOLD', 'normal', u[1 + (3 % n)], u[1], d - 14, d + 11, 'demo', 't4', 'Bekleme nedeni: tasarım revizyonu (IFC Rev.C) bekleniyor.'),
           (s1, 'REQ', 'Saha: geçici aydınlatma malzemesi talebi', 'IN_PROGRESS', 'normal', u[1 + (3 % n)], u[1 + (1 % n)], d, d + 2, 'demo', 't5', 'Şantiye tesisleri için 40 adet projektör.'),
           (s1, 'TSK', 'Elektrik panoları VDRL kontrolü', 'TODO', 'normal', u[1 + (2 % n)], u[1], d + 7, d + 9, 'demo', 't6', null),
           (s1, 'TSK', 'Beton çerçeve sözleşmesi call-off #4', 'DONE', 'normal', u[1 + (3 % n)], u[1], d - 10, d - 5, 'demo', 't7', null);
  update tm_items set resolution = 'done', resolved_at = now() - interval '5 days' where source = 'demo' and source_ref = 't7';
  update tm_items set updated_at = now() - interval '9 days' where source = 'demo' and source_ref = 't4';
  insert into tm_record_links(item_id, record_type, record_ref) select id, 'MR', 'MR-0256' from tm_items where source = 'demo' and source_ref = 't4';
  insert into tm_record_links(item_id, record_type, record_ref) select id, 'PO', 'PO-2026-0377' from tm_items where source = 'demo' and source_ref = 't7';

  -- Saha alanı
  insert into tm_items(space_id, type_code, title, status, priority, assignee_id, reporter_id, due_date, source, source_ref, description, labels) values
    (s2, 'WDN', 'Walk-down: B blok ıslak hacim su yalıtımı', 'TODO', 'high', u[1 + (1 % n)], u[1], d + 1, 'demo', 'w1', 'Bodrum kat duşlarda yalıtım bindirmesi eksik. Fotoğraf ekte.', '{kalite}'),
    (s2, 'ISS', 'Vinç kurulum alanı zemin etüdü eksik', 'IN_PROGRESS', 'highest', u[1], u[1 + (1 % n)], d - 1, 'demo', 'w2', 'Etüt gelmeden kurulum yapılmaz.', '{isg}'),
    (s2, 'TSK', 'Kalıp iskelesi teslim tutanağı', 'DONE', 'normal', u[1 + (1 % n)], u[1], d - 3, 'demo', 'w3', null, '{}');
  update tm_items set resolution = 'done', resolved_at = now() - interval '3 days' where source = 'demo' and source_ref = 'w3';

  -- Lojistik alanı
  insert into tm_items(space_id, type_code, title, status, priority, assignee_id, reporter_id, due_date, source, source_ref, description) values
    (s3, 'TSK', 'OOG sevkiyat güzergâh etüdü — reaktör kabı', 'IN_PROGRESS', 'high', u[1 + (2 % n)], u[1], d + 6, 'demo', 'l1', 'OOG: izin, eskort ve güzergâh etüdü zorunlu (L-04).'),
    (s3, 'TSK', 'Gümrük beyannamesi — TRP-0012', 'TODO', 'normal', u[1 + (2 % n)], u[1], d + 2, 'demo', 'l2', null);
  insert into tm_record_links(item_id, record_type, record_ref) select id, 'TRP', 'TRP-0012' from tm_items where source = 'demo' and source_ref = 'l2';

  -- Tekrar eden görevler
  insert into tm_recurrences(space_id, title, description, type_code, assignee_id, checklist, freq, weekdays, at_time, due_days, mode, source_ref) values
    (s1, 'Haftalık satın alma durum raporu', 'Açık MR, RFQ, PO ve geciken teslimler. Yönetime Cuma 10:00''a kadar.', 'TSK', u[1], '{"Açık MR listesi","Geciken PO''lar","Expediting özeti"}', 'weekly', '5', '08:00', 0, 'on_schedule', 'demo-1'),
    (s1, 'Günlük MR kontrolü (alıcı ataması)', 'Yeni gelen MR''lara alıcı ata; eksik bilgiyi talep sahibine sor.', 'TSK', u[1 + (1 % n)], '{"Yeni MR''lar","Alıcı ataması","RFQ açılacaklar"}', 'daily', '12345', '08:00', 0, 'on_schedule', 'demo-2'),
    (s3, 'Aylık taşıyıcı performans değerlendirmesi', null, 'TSK', u[1 + (2 % n)], '{}', 'last_workday', '12345', '09:00', 2, 'on_schedule', 'demo-3');
  -- Son 8 haftanın geçmişi (uyum oranı görünsün)
  for k in 1..8 loop
    insert into tm_items(space_id, type_code, title, status, assignee_id, reporter_id, start_date, due_date, recurrence_id, source, source_ref, resolution, resolved_at)
    select s1, 'TSK', r.title, 'DONE', r.assignee_id, adm, d - k * 7, d - k * 7, r.id, 'demo', 'r1-' || k,
           case when k = 3 then 'skipped' else 'done' end, (d - k * 7 + case when k in (2, 5) then 1 else 0 end)::timestamptz + interval '15 hours'
    from tm_recurrences r where r.source_ref = 'demo-1';
  end loop;

  -- Toplantı ve aksiyonlar
  insert into tm_meetings(space_id, number, title, meeting_date, attendees) values (s1, 'MTG-D001', 'Haftalık satın alma koordinasyon', d - 6, 'Satın alma, saha, planlama') returning id into m1;
  insert into tm_items(space_id, type_code, title, status, assignee_id, reporter_id, due_date, meeting_id, source, source_ref) values
    (s1, 'ACT', 'Yangın pompası teknik şartname revizyonu', 'TODO', u[1 + (1 % n)], adm, d + 6, m1, 'demo', 'a1'),
    (s1, 'ACT', 'Kablo tavası için alternatif tedarikçi araştır', 'IN_PROGRESS', u[1 + (3 % n)], adm, d - 1, m1, 'demo', 'a2'),
    (s1, 'ACT', 'Planlama ile ROS tarihlerini teyit et', 'DONE', u[1], adm, d - 2, m1, 'demo', 'a3');
  update tm_items set resolution = 'done', resolved_at = now() - interval '2 days' where source = 'demo' and source_ref = 'a3';
end $$;
