-- Commissioning, handover, warranty time and the weld log (0143): the missing re-inspections, the signed certificates of the two finished projects, days
-- for the running ones, commissioning steps, papers of the handover file, warranty defects, welders and about 450 joints with their tests.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Run after 68; running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('a'||substr(md5('cm69:'||k),2))::uuid $$;
create function pg_temp.h(k text, m int) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,6))::bit(24)::int % m $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.pr(p text) returns uuid language sql stable as $$ select id from projects where job_no = p and org_id = pg_temp.o() $$;
create function pg_temp.sy(p text, s text) returns uuid language sql stable as $$ select id from qc_systems where project_id = pg_temp.pr(p) and code = s $$;
create function pg_temp.fi(n text) returns uuid language sql stable as $$ select id from vendors where name = n and org_id = pg_temp.o() order by created_at limit 1 $$;
create function pg_temp.day() returns date language sql immutable as $$ select date '2026-12-24' $$;
-- Sundays are not worked.
create function pg_temp.wd(d date) returns date language sql immutable as $$ select d + case when extract(isodow from d) = 7 then 1 else 0 end $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('KL-MD'), pg_temp.w('KL-01'), pg_temp.w('MT-01'), pg_temp.w('ALT-PM1'), pg_temp.w('INS-PM1'))
where a.org_id = pg_temp.o() and a.code = 'completions_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

-- ───────────── Re-inspections: what was rejected and whose non-conformity is closed was looked at again ─────────────
alter table qc_inspections disable trigger qc_inspection_notify;
alter table qc_inspections disable trigger zz_log_status;
insert into qc_inspections(id, org_id, number, kind, project_id, title, discipline, itp_id, activity_id, checklist_id, location_id, location_text, system_id, wps_code, cost_code, vendor_id, po_id, po_line_id, qty, unit, description, status,
  planned_at, submitted_at, attempt, parent_id, result, result_note, items_total, items_failed, inspected_at, inspected_by, inspector_name, consultant_name, client_name, requested_by, created_at, updated_at)
select pg_temp.i('ri:'||i.number), i.org_id, i.number||'-2', i.kind, i.project_id, i.title||' · yeniden muayene', i.discipline, i.itp_id, i.activity_id, i.checklist_id, i.location_id, i.location_text, i.system_id, i.wps_code, i.cost_code, i.vendor_id, i.po_id, i.po_line_id, i.qty, i.unit,
  'Düzeltme bitti, yeniden muayene istendi.', 'CLOSED', x.at, x.at - interval '1 day', 2, i.id, case when pg_temp.h(i.number, 6) = 0 then 'B' else 'A' end, 'Düzeltme yerinde görüldü, uygun.', i.items_total, 0, x.at + interval '2 hours', pg_temp.w(case when pg_temp.h(i.number, 2) = 0 then 'KL-01' else 'KL-02' end),
  i.inspector_name, i.consultant_name, i.client_name, pg_temp.w('KL-02'), x.at - interval '2 days', x.at + interval '2 hours'
  from qc_inspections i join ncr n on n.id = i.ncr_id and n.status = 'closed' cross join lateral (select greatest(n.closed_date::timestamp, i.planned_at at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul' + interval '9 hours' as at) x
 where i.org_id = pg_temp.o() and i.result = 'C' and i.attempt = 1 and not exists (select 1 from qc_inspections c where c.parent_id = i.id) on conflict do nothing;
alter table qc_inspections enable trigger qc_inspection_notify;
alter table qc_inspections enable trigger zz_log_status;

-- ───────────── Systems of the two power plants that are commissioned on their own ─────────────
insert into qc_systems(id, org_id, project_id, code, name, kind, discipline, created_at)
select pg_temp.i('sys:'||x.job||x.code), pg_temp.o(), pg_temp.pr(x.job), x.code, x.name, x.kind, x.disc, timestamptz '2026-08-03 09:00+03'
  from (values ('20002','SYS-7','Yakıt gazı hattı','PROCESS','PIP'),('20002','SYS-8','Soğutma suyu','PROCESS','PIP'),('20002','SYS-9','Besi suyu ve yoğuşma','PROCESS','PIP'),('20002','SYS-10','Ana buhar hattı','PROCESS','PIP'),('20002','SYS-11','Türbin yağlama','PROCESS','MEC'),
    ('20008','SYS-7','Soğutma suyu','PROCESS','PIP'),('20008','SYS-8','Ana buhar hattı','PROCESS','PIP'),('20008','SYS-9','Yakıt gazı hattı','PROCESS','PIP')) x(job,code,name,kind,disc)
on conflict do nothing;

-- ───────────── Certificates: signed ones of the finished projects, the first ones of the power plant ─────────────
alter table qc_certificates disable trigger qc_certificate_guard;
alter table qc_certificates disable trigger qc_cert_notify;
alter table qc_certificates disable trigger qc_certificate_wet;
alter table qc_certificates disable trigger zz_log_status;
create temp table ce(job text, code text, kind text, on_day date, st text) on commit drop;
insert into ce select j.job, s.code, k.kind, case j.job when '20009' then k.d9 else k.d10 end, 'SIGNED'
  from (values ('20009'),('20010')) j(job) cross join (values ('SYS-1',true),('SYS-2',false),('SYS-3',false),('SYS-4',true),('SYS-5',false),('SYS-6',false)) s(code, building)
  join (values ('MC',false,date '2026-01-05',date '2025-06-27'),('RFC',false,date '2026-01-14',date '2025-07-07'),('RFSU',false,date '2026-01-26',date '2025-07-17'),('PHO',true,date '2026-01-19',date '2025-07-14'),('PAC',null,date '2026-02-06',date '2025-07-30')) k(kind, building, d9, d10) on k.building is null or k.building = s.building;
insert into ce values ('20010','SYS-2','FAC',date '2026-09-22','SIGNED'),('20010','SYS-6','FAC',date '2026-09-22','SIGNED'),
  ('20002','SYS-7','MC',date '2026-11-25','SIGNED'),('20002','SYS-7','RFC',date '2026-12-21','SUBMITTED'),('20002','SYS-11','MC',date '2026-12-11','SIGNED');
update qc_certificates c set status = 'SIGNED', signed_on = e.on_day, contractor_user = pg_temp.w(case e.job when '20009' then 'ALT-PM1' else 'INS-PM1' end), contractor_signed_at = (e.on_day - 2)::timestamp at time zone 'Europe/Istanbul' + interval '10 hours', client_signed_at = e.on_day::timestamp at time zone 'Europe/Istanbul' + interval '14 hours', client_party = 'CLIENT'
  from ce e where c.system_id = pg_temp.sy(e.job, e.code) and c.kind = e.kind and c.status = 'DRAFT' and e.st = 'SIGNED';
insert into qc_certificates(id, org_id, number, project_id, system_id, kind, status, signed_on, signed_by_contractor, signed_by_client, contractor_user, contractor_signed_at, client_signed_at, client_party, created_by, created_at)
select pg_temp.i('crt:'||e.job||e.code||e.kind), pg_temp.o(), 'CRT-'||e.job||'-'||(6 + row_number() over (partition by e.job order by e.on_day, e.kind, length(e.code), e.code)), pg_temp.pr(e.job), pg_temp.sy(e.job, e.code), e.kind, e.st, case when e.st = 'SIGNED' then e.on_day end,
  'Proje müdürü (demo)', case when e.st = 'SIGNED' then 'İşveren temsilcisi (demo)' end, pg_temp.w(case when e.job in ('20009','20002') then 'ALT-PM1' else 'INS-PM1' end), (e.on_day - 2)::timestamp at time zone 'Europe/Istanbul' + interval '10 hours', case when e.st = 'SIGNED' then e.on_day::timestamp at time zone 'Europe/Istanbul' + interval '14 hours' end, 'CLIENT', pg_temp.w('KL-01'), (e.on_day - 3)::timestamp at time zone 'Europe/Istanbul' + interval '9 hours'
  from ce e where not exists (select 1 from qc_certificates c where c.system_id = pg_temp.sy(e.job, e.code) and c.kind = e.kind) on conflict do nothing;
alter table qc_certificates enable trigger qc_certificate_guard;
alter table qc_certificates enable trigger qc_cert_notify;
alter table qc_certificates enable trigger qc_certificate_wet;
alter table qc_certificates enable trigger zz_log_status;
update qc_systems s set status = x.kind from (select c.system_id, (array_agg(c.kind order by c.signed_on desc))[1] as kind from qc_certificates c where c.status = 'SIGNED' and c.org_id = pg_temp.o() group by 1) x where s.id = x.system_id and s.status = 'CONSTRUCTION';

-- ───────────── The day of each certificate ─────────────
-- Counted back from the end of the contract with the days the client has granted; the power plant and the shopping centre have their own days below.
insert into cm_targets(system_id, kind, org_id, project_id, planned_on, owner_id, updated_by, updated_at)
select s.id, k.kind, pg_temp.o(), s.project_id, case when k.kind = 'FAC' then (e.d + make_interval(months => e.m))::date else e.d - k.days - pg_temp.h(s.id::text, 4) * 5 end,
       case when k.kind = 'FAC' then pg_temp.w('HK-01') else pg_temp.w(case when p.job_no in ('20002','20003','20005','20008') then 'ALT-PM1' else 'INS-PM1' end) end, pg_temp.w('KL-01'), timestamptz '2026-12-01 10:00+03'
  from qc_systems s join projects p on p.id = s.project_id and p.job_no in ('20001','20002','20003','20004','20005','20006','20007','20008')
  join (values ('MC', 90, false), ('RFC', 60, false), ('RFSU', 30, false), ('PHO', 45, true), ('PAC', 0, null), ('FAC', 0, null)) k(kind, days, building) on k.building is null or k.building = (s.kind in ('BUILDING', 'INFRA'))
  cross join lateral (select c.end_date + coalesce((select sum(x.eot_granted_days) from fin_change_events x where x.project_id = c.project_id and x.status <> 'void'), 0)::int as d, coalesce(t.defects_months, 12) as m from fin_prime_contracts c left join ct_terms t on t.contract_id = c.id where c.project_id = p.id order by c.created_at limit 1) e
 where s.org_id = pg_temp.o() and s.parent_id is null on conflict do nothing;
update cm_targets t set planned_on = x.d, owner_id = pg_temp.w(x.who), note = x.note from (values
  ('20002','SYS-7','MC',date '2026-11-20','MT-01',null),('20002','SYS-7','RFC',date '2026-12-18','MT-01',null),('20002','SYS-7','RFSU',date '2027-01-22','MT-01','Gaz ancak dağıtım şirketinin gözetiminde verilir.'),
  ('20002','SYS-11','MC',date '2026-12-10','MT-01',null),('20002','SYS-11','RFC',date '2026-12-30','MT-01',null),('20002','SYS-11','RFSU',date '2027-01-15','MT-01',null),
  ('20002','SYS-8','MC',date '2027-01-29','MT-01',null),('20002','SYS-8','RFC',date '2027-02-12','MT-01',null),('20002','SYS-8','RFSU',date '2027-03-05','MT-01',null),
  ('20002','SYS-9','MC',date '2027-02-19','MT-01',null),('20002','SYS-9','RFC',date '2027-03-05','MT-01',null),('20002','SYS-9','RFSU',date '2027-03-26','MT-01',null),
  ('20002','SYS-10','MC',date '2027-03-12','MT-01',null),('20002','SYS-10','RFC',date '2027-04-02','MT-01','Buhar üfleme bitmeden türbine bağlanmaz.'),('20002','SYS-10','RFSU',date '2027-04-30','MT-01',null),
  ('20002','SYS-2','MC',date '2026-12-22','ALT-PM1',null),('20002','SYS-2','RFC',date '2027-01-20','ALT-PM1',null),('20002','SYS-2','RFSU',date '2027-02-12','ALT-PM1',null),
  ('20002','SYS-6','MC',date '2027-01-18','KL-01',null),('20002','SYS-6','RFC',date '2027-02-01','KL-01',null),('20002','SYS-6','RFSU',date '2027-02-26','KL-01',null),
  ('20004','SYS-2','MC',date '2027-01-14','INS-PM1',null),('20004','SYS-2','RFC',date '2027-02-18','INS-PM1',null),('20004','SYS-2','RFSU',date '2027-03-19','INS-PM1',null),
  ('20004','SYS-3','MC',date '2027-01-26','INS-PM1',null),('20004','SYS-3','RFC',date '2027-02-22','INS-PM1',null),('20004','SYS-3','RFSU',date '2027-03-22','INS-PM1',null),
  ('20004','SYS-5','MC',date '2027-01-29','KL-01',null),('20004','SYS-5','RFC',date '2027-02-26','KL-01',null),('20004','SYS-5','RFSU',date '2027-04-09','KL-01','İtfaiye bu testte hazır bulunacak.'),
  ('20004','SYS-6','MC',date '2027-02-15','KL-01',null),('20004','SYS-6','RFC',date '2027-03-12','KL-01',null),('20004','SYS-6','RFSU',date '2027-04-09','KL-01',null),
  ('20004','SYS-1','PHO',date '2027-04-15','INS-PM1',null),('20004','SYS-4','PHO',date '2027-04-30','INS-PM1',null)) x(job, code, kind, d, who, note)
 where t.system_id = pg_temp.sy(x.job, x.code) and t.kind = x.kind and t.updated_at = timestamptz '2026-12-01 10:00+03';
insert into cm_targets(system_id, kind, org_id, project_id, planned_on, owner_id, note, updated_by, updated_at)
select s.id, 'FAC', pg_temp.o(), s.project_id, case p.job_no when '20009' then date '2028-02-06' else date '2026-11-30' end, pg_temp.w('HK-01'), case p.job_no when '20010' then 'Garanti süresi 30.07.2026''da doldu; kalan kusurlar kapanınca işverenle gezilecek.' end, pg_temp.w('HK-01'), timestamptz '2026-10-05 11:00+03'
  from qc_systems s join projects p on p.id = s.project_id and p.job_no in ('20009','20010') where s.org_id = pg_temp.o() on conflict do nothing;

-- ───────────── Commissioning steps ─────────────
create temp table sp(job text, code text, stage text, title text, d date, done date, tries int, first_on date, wit text, firm text, who text, note text) on commit drop;
insert into sp values
('20002','SYS-7','MC','Basınç testi','2026-11-06','2026-11-06',0,null,'consultant','Fırat Tesisat','MT-01','24 saat, 37,5 bar, düşüş yok.'),
('20002','SYS-7','MC','Boru içi temizlik ve kurutma','2026-11-16','2026-11-18',0,null,'none','Fırat Tesisat','MT-01',null),
('20002','SYS-7','RFC','Emniyet kapama vanası testi','2026-12-08','2026-12-09',0,null,'client','Fırat Tesisat','MT-01','Kapanma süresi 0,8 saniye.'),
('20002','SYS-7','RFC','Azot ile havanın boşaltılması','2026-12-16','2026-12-17',0,null,'none','Fırat Tesisat','MT-01',null),
('20002','SYS-7','RFSU','Hatta gaz verilmesi','2027-01-12',null,0,null,'authority','Fırat Tesisat','MT-01',null),
('20002','SYS-7','RFSU','Basınç düşürme istasyonu ayarı','2027-01-19',null,0,null,'client','Fırat Tesisat','MT-01',null),
('20002','SYS-11','MC','Basınç testi','2026-11-24','2026-11-24',0,null,'consultant','Zagros Mekanik','MT-01',null),
('20002','SYS-11','MC','Boru içi temizlik','2026-12-04','2026-12-05',0,null,'none','Zagros Mekanik','MT-01',null),
('20002','SYS-11','RFC','Yağ dolaşımı ve filtre değişimi','2026-12-28',null,1,'2026-12-18','none','Zagros Mekanik','MT-01','18.12.2026: Yağ numunesinde parçacık sayısı sınırın üstünde; filtre değişti, dolaşım sürüyor.'),
('20002','SYS-11','RFC','Pompa ayarı ve dönüş yönü kontrolü','2026-12-22',null,0,null,'none','Zagros Mekanik','MT-01',null),
('20002','SYS-11','RFSU','Yağ pompalarının 72 saat çalıştırılması','2027-01-08',null,0,null,'client','Zagros Mekanik','MT-01',null),
('20002','SYS-8','MC','Basınç testi, 1. kısım','2026-12-15','2026-12-15',0,null,'consultant','Fırat Tesisat','MT-01',null),
('20002','SYS-8','MC','Basınç testi, 2. kısım','2027-01-14',null,0,'2026-12-29','consultant','Fırat Tesisat','MT-01',null),
('20002','SYS-8','MC','Yıkama ve temizlik','2027-01-25',null,0,null,'none','Fırat Tesisat','MT-01',null),
('20002','SYS-8','RFC','Pompa ayarı ve dönüş yönü kontrolü','2027-02-05',null,0,null,'none','Zagros Mekanik','MT-01',null),
('20002','SYS-9','MC','Basınç testi','2027-02-02',null,0,null,'consultant','Fırat Tesisat','MT-01',null),
('20002','SYS-9','MC','Kimyasal temizlik','2027-02-12',null,0,null,'client','Fırat Tesisat','MT-01',null),
('20002','SYS-10','MC','Basınç testi','2027-03-02',null,0,null,'authority','Zagros Mekanik','MT-01',null),
('20002','SYS-10','RFC','Buhar üfleme','2027-03-22',null,0,null,'client','Zagros Mekanik','MT-01',null),
('20002','SYS-2','MC','Kabloların izolasyon testi','2026-12-14','2026-12-15',0,null,'none','Volt Elektrik Taahhüt','ALT-PM1',null),
('20002','SYS-2','MC','Topraklama direnci ölçümü','2026-12-21',null,0,'2026-12-16','consultant','Volt Elektrik Taahhüt','ALT-PM1',null),
('20002','SYS-2','RFC','Koruma rölesi testleri','2027-01-11',null,0,null,'none','Volt Elektrik Taahhüt','ALT-PM1',null),
('20002','SYS-2','RFC','Panolara enerji verilmesi','2027-01-18',null,0,null,'client','Volt Elektrik Taahhüt','ALT-PM1',null),
('20002','SYS-2','RFSU','Yük altında jeneratör ve transfer testi','2027-02-08',null,0,null,'client','Volt Elektrik Taahhüt','ALT-PM1',null),
('20002','SYS-6','MC','Çevrim kontrolü (loop check)','2027-01-13',null,0,null,'none','Sahil Elektrik','KL-01',null),
('20002','SYS-6','RFC','Sinyallerin nokta nokta kontrolü','2027-01-27',null,0,null,'none','Sahil Elektrik','KL-01',null),
('20004','SYS-2','MC','Kabloların izolasyon testi, zemin kat','2026-12-17','2026-12-17',0,null,'none','Volga Montaj','INS-PM1',null),
('20004','SYS-2','MC','Kabloların izolasyon testi, 1. ve 2. kat','2026-12-30',null,0,null,'none','Volga Montaj','INS-PM1',null),
('20004','SYS-2','MC','Topraklama direnci ölçümü','2027-01-08',null,0,null,'consultant','Volga Montaj','INS-PM1',null),
('20004','SYS-2','RFC','Koruma rölesi testleri','2027-02-04',null,0,null,'none','Volga Montaj','INS-PM1',null),
('20004','SYS-2','RFC','Panolara enerji verilmesi','2027-02-12',null,0,null,'client','Volga Montaj','INS-PM1',null),
('20004','SYS-2','RFSU','Yük altında jeneratör ve transfer testi','2027-03-12',null,0,null,'client','Volga Montaj','INS-PM1',null),
('20004','SYS-3','MC','Basınç testi, temiz su','2026-12-29',null,1,'2026-12-22','consultant','Kama Stroy Subkontrakt','INS-PM1','22.12.2026: B aksında iki bağlantı sızdırdı; bağlantılar yenilenip yeniden denenecek.'),
('20004','SYS-3','MC','Basınç testi, pis su','2027-01-11',null,0,null,'consultant','Kama Stroy Subkontrakt','INS-PM1',null),
('20004','SYS-3','MC','Yıkama ve temizlik','2027-01-20',null,0,null,'none','Kama Stroy Subkontrakt','INS-PM1',null),
('20004','SYS-3','RFC','Pompa ayarı ve dönüş yönü kontrolü','2027-02-15',null,0,null,'none','Zvezda Montaj','INS-PM1',null),
('20004','SYS-5','MC','Sprinkler hatlarının basınç testi','2027-01-22',null,0,null,'consultant','Zvezda Montaj','KL-01',null),
('20004','SYS-5','RFC','Yangın pompası testi','2027-02-19',null,0,null,'client','Zvezda Montaj','KL-01',null),
('20004','SYS-5','RFSU','Bütün sistemlerle yangın senaryosu testi','2027-04-02',null,0,null,'authority','Zvezda Montaj','KL-01',null),
('20004','SYS-6','MC','Çevrim kontrolü (loop check)','2027-02-08',null,0,null,'none','Volga Montaj','KL-01',null),
('20004','SYS-6','RFC','Sinyallerin nokta nokta kontrolü','2027-03-05',null,0,null,'none','Volga Montaj','KL-01',null),
('20004','SYS-1','PHO','Asansör testi ve tescili','2027-03-30',null,0,null,'authority',null,'INS-PM1',null),
('20004','SYS-1','PHO','Bütün odaların gezilmesi','2027-04-06',null,0,null,'client',null,'INS-PM1',null),
('20001','SYS-3','MC','Basınç testi, A blok','2026-12-28',null,0,null,'consultant','İklim Mekanik','INS-PM1',null),
('20001','SYS-3','MC','Basınç testi, B blok','2027-02-01',null,0,null,'consultant','İklim Mekanik','INS-PM1',null),
('20001','SYS-2','MC','Kabloların izolasyon testi, A blok','2027-01-07',null,0,null,'none','Volt Elektrik Taahhüt','INS-PM1',null),
('20006','SYS-3','MC','Tıbbi gaz hatlarının basınç testi','2027-02-25',null,0,null,'authority','İklim Mekanik','INS-PM1',null),
('20008','SYS-7','MC','Basınç testi, 1. kısım','2027-02-18',null,0,null,'consultant','Zvezda Montaj','ALT-PM1',null);
insert into cm_steps(id, org_id, project_id, system_id, stage, sort, title, planned_on, first_on, done_on, result, tries, witness, vendor_id, owner_id, note, created_by, created_at)
select pg_temp.i('st:'||p.job||p.code||p.stage||p.title), pg_temp.o(), pg_temp.pr(p.job), pg_temp.sy(p.job, p.code), p.stage, 10 * row_number() over (partition by p.job, p.code order by coalesce(p.done, p.d)), p.title, p.d, coalesce(p.first_on, p.d), p.done, case when p.done is not null then 'pass' when p.tries > 0 then 'fail' end, p.tries, p.wit, pg_temp.fi(p.firm), pg_temp.w(p.who), p.note, pg_temp.w('KL-01'), timestamptz '2026-10-19 10:00+03'
  from sp p on conflict do nothing;

-- ───────────── Papers of the handover file ─────────────
create temp table pp(k int, kind text, title text) on commit drop;
insert into pp values (1,'asbuilt','As-built çizimler'),(2,'manual','İşletme ve bakım kılavuzu'),(3,'warranty','Cihazların garanti belgeleri'),(4,'report','Test ve devreye alma raporları'),(5,'spares','Yedek parça listesi ve anahtar teslimi'),(6,'training','İşletme personelinin eğitimi');
insert into cm_papers(id, org_id, project_id, system_id, stage, kind, title, needed_on, vendor_id, owner_id, received_on, accepted_on, note, created_by, created_at)
select pg_temp.i('pp:'||s.id||pp.title), pg_temp.o(), s.project_id, s.id, 'PAC', pp.kind, pp.title, x.need, x.firm, pg_temp.w('MT-02'), x.got, case when x.got is not null and x.ok then x.got + 4 end, null, pg_temp.w('MT-02'), timestamptz '2026-10-26 10:00+03'
  from qc_systems s join projects p on p.id = s.project_id cross join pp cross join lateral (select
    case p.job_no when '20009' then date '2026-01-20' when '20010' then date '2025-07-18' when '20002' then case when s.code in ('SYS-7','SYS-11') then date '2026-12-15' else date '2027-03-01' end + pp.k * 3 else date '2027-02-01' + pp.k * 12 end as need,
    case when p.job_no = '20009' then date '2026-01-08' + pg_temp.h(s.id::text||pp.k, 18) when p.job_no = '20010' then date '2025-06-30' + pg_temp.h(s.id::text||pp.k, 16)
         when p.job_no = '20002' and s.code in ('SYS-7','SYS-11') and pp.k in (1,2,4) then date '2026-12-01' + pg_temp.h(s.id::text||pp.k, 18) when p.job_no = '20004' and pp.k = 2 and s.code in ('SYS-2','SYS-5') then date '2026-12-16' end as got,
    p.job_no in ('20009','20010') or pp.k = 1 as ok,
    case when s.kind in ('BUILDING','INFRA') then null when p.job_no = '20004' then pg_temp.fi(case when s.code = 'SYS-3' then 'Kama Stroy Subkontrakt' when s.code = 'SYS-5' then 'Zvezda Montaj' else 'Volga Montaj' end)
         when p.job_no = '20002' then pg_temp.fi(case when s.code in ('SYS-2','SYS-6') then 'Volt Elektrik Taahhüt' when s.code in ('SYS-10','SYS-11') then 'Zagros Mekanik' else 'Fırat Tesisat' end) when s.code in ('SYS-2','SYS-6') then pg_temp.fi('Volt Elektrik Taahhüt') else pg_temp.fi('Fırat Tesisat') end as firm) x
 where s.org_id = pg_temp.o() and p.job_no in ('20002','20004','20009','20010') and (s.kind not in ('BUILDING','INFRA') or pp.k in (1,3,4)) on conflict do nothing;
insert into cm_papers(id, org_id, project_id, system_id, stage, kind, title, needed_on, vendor_id, owner_id, received_on, accepted_on, note, created_by, created_at)
select pg_temp.i('pj:'||x.job||x.title), pg_temp.o(), pg_temp.pr(x.job), null, x.stage, x.kind, x.title, x.need, null, pg_temp.w(x.who), x.got, x.ok, x.note, pg_temp.w('MT-02'), timestamptz '2026-10-26 10:00+03'
  from (values ('20004','PAC','permit','Yapı kullanma izin belgesi',date '2027-05-31','MT-02',null::date,null::date,null::text),('20004','PAC','permit','İtfaiye raporu',date '2027-04-30','MT-02',null,null,null),('20004','PAC','permit','Asansör tescil belgeleri',date '2027-04-05','MT-02',null,null,null),
    ('20004','PAC','permit','Enerji kimlik belgesi',date '2027-05-14','MT-02',date '2026-12-18',null,null),('20002','PAC','permit','Geçici kabul başvuru dosyası',date '2027-09-15','MT-02',null,null,null),('20002','PAC','permit','Emisyon ölçüm raporu',date '2027-10-15','MT-02',null,null,null),
    ('20009','PAC','permit','Köprü yükleme deneyi raporu',date '2026-01-15','MT-02',date '2026-01-09',date '2026-01-16',null),('20010','PAC','permit','Yapı kullanma izin belgesi',date '2025-07-20','MT-02',date '2025-07-15',date '2025-07-18',null),('20010','PAC','permit','İtfaiye raporu',date '2025-07-20','MT-02',date '2025-07-10',date '2025-07-12',null),
    ('20010','FAC','permit','SGK borcu yoktur yazısı',date '2026-11-15','HK-01',null,null,'Kurumdan istendi, yazı bekleniyor.'),('20010','FAC','other','Kesin hesap',date '2026-11-15','HK-01',date '2026-12-10',null,'İşverenin incelemesinde.')) x(job, stage, kind, title, need, who, got, ok, note)
on conflict do nothing;

-- ───────────── Defects of the warranty time ─────────────
create temp table df(job text, code text, title text, place text, rep date, by_whom text, urgent boolean, firm text, due date, st text, fixed date, closed date, note text) on commit drop;
insert into df values
('20010','SYS-3','Zemin kat tuvaletinde lavabo altı su kaçırıyor','Zemin kat, C aksı','2025-09-14','AVM işletme müdürü',false,'Fırat Tesisat','2025-09-24','closed','2025-09-22','2025-09-23','Conta değişti.'),
('20010','SYS-5','2. kattaki yangın kapısı tam kapanmıyor','2. kat, kaçış merdiveni','2025-10-02','AVM işletme müdürü',true,'Zagros Mekanik','2025-10-05','closed','2025-10-04','2025-10-05','Kapı kolu ve menteşe ayarlandı.'),
('20010','SYS-1','Atrium çatı ışıklığından yağmurda su giriyor','Atrium, kuzey köşe','2025-11-18','AVM işletme müdürü',true,'Ege Yalıtım','2025-11-25','closed','2025-12-01','2025-12-03','Silikon derzler söküldü ve yenilendi.'),
('20010','SYS-2','Otopark aydınlatması sigorta attırıyor','Bodrum 1, D-7','2025-12-09','AVM teknik ekibi',false,'Volt Elektrik Taahhüt','2025-12-19','closed','2025-12-15','2025-12-16','Nem alan buat değişti.'),
('20010','SYS-1','Otopark zemin boyası kalkıyor','Bodrum 2','2026-02-11','AVM işletme müdürü',false,'Karkas Yapı Taşeronluk','2026-03-15','closed','2026-03-20','2026-03-24','420 m² yeniden boyandı.'),
('20010','SYS-6','Üç kamera gece görüntü vermiyor','Yükleme rampası','2026-03-05','Güvenlik amiri',false,'Volt Elektrik Taahhüt','2026-03-15','closed','2026-03-12','2026-03-14',null),
('20010','SYS-3','Klima santrali 4 titreşim yapıyor','Çatı','2026-04-22','AVM teknik ekibi',false,'Fırat Tesisat','2026-05-06','closed','2026-05-11','2026-05-13','Fan kayışı ve ayakları değişti.'),
('20010','SYS-1','Mağaza 112 vitrin camı çatladı','1. kat, 112','2026-05-03','Kiracı',false,'Karkas Yapı Taşeronluk','2026-05-20','refused',null,'2026-05-09','Darbe izi var; kullanım hatası, işverene yazıldı.'),
('20010','SYS-1','Döner kapı sensörü çalışmıyor','Ana giriş','2026-06-16','AVM işletme müdürü',false,'Karkas Yapı Taşeronluk','2026-06-26','closed','2026-06-24','2026-06-26',null),
('20010','SYS-3','Yemek katı gideri tıkanıyor ve taşıyor','2. kat, yemek katı','2026-07-19','AVM işletme müdürü',true,'Fırat Tesisat','2026-07-23','closed','2026-07-24','2026-07-25','Eğim düzeltildi, temizleme kapağı eklendi.'),
('20010','SYS-1','Atrium çatı ışıklığında yeniden sızıntı','Atrium, kuzey köşe','2026-11-24','AVM işletme müdürü',true,'Ege Yalıtım','2026-12-04','given',null,null,null),
('20010','SYS-5','Bodrumdaki iki sprinkler başlığı damlatıyor','Bodrum 1, B-3','2026-12-08','AVM teknik ekibi',false,'Zagros Mekanik','2026-12-22','given',null,null,null),
('20010','SYS-3','Personel duşunda sıcak su gelmiyor','Bodrum 1','2026-12-15','AVM işletme müdürü',false,'Fırat Tesisat','2026-12-29','fixed','2026-12-21',null,null),
('20010','SYS-1','Cephe kaplamasında iki panel ses yapıyor','Batı cephesi, 2. kat','2026-12-21','AVM işletme müdürü',false,null,null,'open',null,null,null),
('20009','SYS-1','Genleşme derzinin lastiği yerinden çıktı','Viyadük V1, 3. açıklık','2026-03-02','Karayolu bakım ekibi',true,'Karkas Yapı Taşeronluk','2026-03-06','closed','2026-03-05','2026-03-06','Lastik yeniden oturtuldu, cıvatalar tork ile sıkıldı.'),
('20009','SYS-4','Drenaj ızgarası kırıldı','Km 4+350 sağ','2026-04-13','Karayolu bakım ekibi',false,'Bozkır Hafriyat','2026-04-27','closed','2026-04-24','2026-04-27',null),
('20009','SYS-2','Kavşakta altı direğin lambası yanmıyor','Kavşak K2','2026-05-25','Karayolu bakım ekibi',true,'Volt Elektrik Taahhüt','2026-05-29','closed','2026-05-28','2026-05-29','Kablo eki yenilendi.'),
('20009','SYS-1','Korkuluk boyası kabarıyor','Viyadük V2','2026-06-30','Müşavir',false,'Karkas Yapı Taşeronluk','2026-08-14','closed','2026-08-21','2026-08-25','180 m korkuluk zımparalanıp boyandı.'),
('20009','SYS-4','Şerit çizgileri soldu','Km 2+000 ile 3+100','2026-07-21','Karayolu bakım ekibi',false,null,'2026-08-05','refused',null,'2026-07-28','Çizgi ömrü sözleşmede bir yıl; süresi doldu.'),
('20009','SYS-4','Şev kaplamasında oturma var','Km 5+120 sol','2026-09-08','Müşavir',false,'Bozkır Hafriyat','2026-10-08','closed','2026-10-14','2026-10-19','Dolgu yenilendi, taş kaplama yeniden döşendi.'),
('20009','SYS-1','İstinat duvarında yatay çatlak','Duvar D3','2026-10-27','Müşavir',false,'Temel Beton Taahhüt','2026-12-11','given',null,null,null),
('20009','SYS-3','Pompa odasında su birikiyor','Alt geçit AG1','2026-11-30','Karayolu bakım ekibi',true,'Fırat Tesisat','2026-12-07','fixed','2026-12-18',null,null),
('20009','SYS-6','Trafik sayım cihazı veri göndermiyor','Km 1+750','2026-12-14','Karayolu bakım ekibi',false,'Volt Elektrik Taahhüt','2027-01-04','given',null,null,null),
('20009','SYS-2','Alt geçitte iki armatür yanıp sönüyor','Alt geçit AG2','2026-12-22','Karayolu bakım ekibi',false,null,null,'open',null,null,null);
alter table cm_defects disable trigger zz_told;
insert into cm_defects(id, org_id, project_id, number, system_id, place, title, reported_on, reported_by, urgent, vendor_id, owner_id, due_on, status, given_on, fixed_on, closed_on, closing_note, created_by, created_at)
select pg_temp.i('df:'||d.job||d.title), pg_temp.o(), pg_temp.pr(d.job), 'WD-'||lpad((row_number() over (order by d.rep, d.title))::text, 4, '0'), pg_temp.sy(d.job, d.code), d.place, d.title, d.rep, d.by_whom, d.urgent, pg_temp.fi(d.firm), pg_temp.w(case d.job when '20009' then 'ALT-PM1' else 'INS-PM1' end), d.due, d.st,
       case when d.st <> 'open' then d.rep + 1 end, d.fixed, d.closed, d.note, pg_temp.w('KL-01'), d.rep::timestamp at time zone 'Europe/Istanbul' + interval '11 hours'
  from df d on conflict do nothing;
alter table cm_defects enable trigger zz_told;

-- ───────────── Weld log ─────────────
insert into qc_welders(id, org_id, stamp, name, vendor_id, methods, cert_no, cert_until, created_by, created_at)
select pg_temp.i('we:'||x.stamp), pg_temp.o(), x.stamp, x.name, pg_temp.fi(x.firm), x.methods, case when x.until is not null then 'KB-2026-'||lpad((100 + pg_temp.h(x.stamp, 800))::text, 4, '0') end, x.until, pg_temp.w('KL-01'), timestamptz '2026-07-06 09:00+03'
  from (values ('W01','İbrahim Arslan',null,'GTAW, SMAW',date '2027-06-30'),('W02','Emre Özdemir',null,'GTAW, SMAW',date '2027-04-15'),('W03','Kerem Kaya',null,'GTAW',date '2027-01-12'),('W04','Yusuf Yıldız',null,'SMAW',date '2027-09-01'),('W05','Tolga Keskin',null,'SMAW, FCAW',date '2027-05-20'),
    ('W06','Serkan Taş',null,'GTAW, SMAW',date '2027-08-08'),('W07','Mustafa Çetin',null,'SMAW, FCAW',date '2026-12-19'),('W11','Hasan Bulut','Fırat Tesisat','GTAW, SMAW',date '2027-07-10'),('W12','Adem Yavuz','Fırat Tesisat','SMAW',date '2027-03-03'),('W13','Rıza Toprak','Zagros Mekanik','GTAW, SMAW',date '2027-10-22'),
    ('W14','Cemal Ateş','Zagros Mekanik','GTAW',null),('W21','Ilya Morozov','Zvezda Montaj','GTAW, SMAW',date '2027-06-02'),('W22','Pavel Sidorov','Zvezda Montaj','SMAW',date '2027-02-14'),('W23','Rustam Galiev','Volga Montaj','GTAW, SMAW',date '2027-11-30'),('W31','Fikret Duman','Doruk Demir','FCAW, SAW',date '2027-04-28'),('W32','Halil Çakır','Doruk Demir','FCAW',date '2027-08-19')) x(stamp, name, firm, methods, until)
on conflict do nothing;
insert into qc_weld_classes(id, org_id, project_id, code, name, method, pct, extra, updated_by, updated_at)
select pg_temp.i('cl:'||x.job||x.code), pg_temp.o(), pg_temp.pr(x.job), x.code, x.name, x.method, x.pct, x.extra, pg_temp.w('KL-01'), timestamptz '2026-07-06 09:30+03'
  from (values ('20002','G1','Yakıt gazı hatları','RT',100,0),('20002','B1','Ana buhar ve besi suyu hatları','RT',100,0),('20002','S2','Soğutma suyu hatları','RT',10,2),('20002','Y2','Yağlama hatları','RT',20,2),
    ('20008','B1','Ana buhar hattı','RT',100,0),('20008','G1','Yakıt gazı hatları','RT',100,0),('20008','S2','Soğutma suyu hatları','RT',10,2),('20005','K1','Ana kiriş alın kaynakları','UT',100,0),('20005','K2','Berkitme köşe kaynakları','MT',10,2)) x(job, code, name, method, pct, extra)
on conflict do nothing;
create temp table ln(job text, code text, cls text, line text, n int, made int, start date, per int, inch numeric, thick numeric, mat text, wps text, kind text, crew text[], shop boolean) on commit drop;
insert into ln values
('20002','SYS-7','G1','20-FG-2001-A1',16,16,'2026-09-14',2,8,8.2,'A106 Gr.B','WPS-04','butt',array['W01','W02','W11'],false),('20002','SYS-7','G1','20-FG-2002-A1',14,14,'2026-09-28',2,6,7.1,'A106 Gr.B','WPS-04','butt',array['W01','W11'],false),
('20002','SYS-7','G1','20-FG-2003-A1',12,12,'2026-10-08',2,4,6.0,'A106 Gr.B','WPS-04','butt',array['W02','W11'],true),
('20002','SYS-11','Y2','50-LO-5001-S1',18,18,'2026-10-12',2,3,5.5,'A312 TP304L','WPS-11','butt',array['W13','W14'],true),('20002','SYS-11','Y2','50-LO-5002-S1',14,14,'2026-10-26',2,2,3.9,'A312 TP304L','WPS-11','socket',array['W13','W03'],false),
('20002','SYS-8','S2','30-CW-3001-B1',18,18,'2026-10-05',2,24,9.5,'A53 Gr.B','WPS-02','butt',array['W04','W05','W12'],false),('20002','SYS-8','S2','30-CW-3002-B1',18,18,'2026-10-26',2,24,9.5,'A53 Gr.B','WPS-02','butt',array['W04','W05','W12'],false),
('20002','SYS-8','S2','30-CW-3003-B1',16,16,'2026-11-16',2,18,9.5,'A53 Gr.B','WPS-02','butt',array['W05','W07','W12'],false),('20002','SYS-8','S2','30-CW-3004-B1',16,9,'2026-12-14',1,18,9.5,'A53 Gr.B','WPS-02','butt',array['W04','W07'],false),
('20002','SYS-9','B1','40-FW-4001-C1',16,16,'2026-11-02',1,10,21.4,'A335 P11','WPS-21','butt',array['W01','W06'],false),('20002','SYS-9','B1','40-FW-4002-C1',14,14,'2026-11-30',1,8,18.3,'A335 P11','WPS-21','butt',array['W02','W06'],false),('20002','SYS-9','B1','40-FW-4003-C1',12,0,'2027-01-05',1,8,18.3,'A335 P11','WPS-21','butt',array['W06'],false),
('20002','SYS-10','B1','10-MS-1001-D1',14,11,'2026-12-08',1,16,36.0,'A335 P91','WPS-31','butt',array['W01','W06'],false),('20002','SYS-10','B1','10-MS-1002-D1',14,0,'2027-01-12',1,16,36.0,'A335 P91','WPS-31','butt',array['W01'],false),
('20008','SYS-7','S2','30-CW-3101-B1',20,20,'2026-10-19',1,20,9.5,'A53 Gr.B','WPS-02','butt',array['W21','W22','W23'],false),('20008','SYS-7','S2','30-CW-3102-B1',20,18,'2026-11-23',1,20,9.5,'A53 Gr.B','WPS-02','butt',array['W22','W23'],false),('20008','SYS-7','S2','30-CW-3103-B1',18,0,'2027-01-11',1,20,9.5,'A53 Gr.B','WPS-02','butt',array['W22'],false),
('20008','SYS-9','G1','20-FG-2101-A1',16,16,'2026-11-09',1,8,8.2,'A106 Gr.B','WPS-04','butt',array['W21','W23'],false),('20008','SYS-9','G1','20-FG-2102-A1',14,7,'2026-12-16',1,6,7.1,'A106 Gr.B','WPS-04','butt',array['W21'],false),
('20008','SYS-8','B1','10-MS-1101-D1',14,0,'2027-02-01',1,14,32.0,'A335 P91','WPS-31','butt',array['W21'],false),
('20005','SYS-1','K1','AK-S1',16,16,'2026-08-24',2,null,40.0,'S355 J2','WPS-51','butt',array['W31','W32'],true),('20005','SYS-1','K1','AK-S2',16,16,'2026-09-28',2,null,40.0,'S355 J2','WPS-51','butt',array['W31','W32'],true),('20005','SYS-1','K1','AK-S3',16,14,'2026-11-30',1,null,40.0,'S355 J2','WPS-51','butt',array['W31','W32'],false),
('20005','SYS-1','K2','BK-S1',30,30,'2026-09-07',3,null,12.0,'S355 J2','WPS-55','fillet',array['W31','W32'],true),('20005','SYS-1','K2','BK-S2',30,30,'2026-10-12',3,null,12.0,'S355 J2','WPS-55','fillet',array['W31','W32'],true),('20005','SYS-1','K2','BK-S3',30,12,'2026-12-17',2,null,12.0,'S355 J2','WPS-55','fillet',array['W32'],false);
create temp table jt on commit drop as
select pg_temp.i('jt:'||l.job||l.line||g.j) as id, l.*, g.j, 'K'||lpad(g.j::text, 2, '0') as number, l.crew[1 + (g.j % array_length(l.crew, 1))] as stamp, case when g.j <= l.made then least(pg_temp.wd(l.start + ((g.j - 1) / l.per) + ((g.j - 1) / l.per) / 6), pg_temp.day() - 1) end as won
  from ln l cross join lateral generate_series(1, l.n) g(j);
insert into qc_welds(id, org_id, project_id, system_id, class_id, line, number, kind, shop, size_inch, thick_mm, material, wps, welder_id, welded_on, visual, visual_on, note, created_by, created_at)
select j.id, pg_temp.o(), pg_temp.pr(j.job), pg_temp.sy(j.job, j.code), pg_temp.i('cl:'||j.job||j.cls), j.line, j.number, j.kind, j.shop, j.inch, j.thick, j.mat, j.wps, case when j.won is not null then pg_temp.i('we:'||j.stamp) end, j.won,
       case when j.won is null or j.won > pg_temp.day() - 3 then null when (j.line, j.j) in (('30-CW-3004-B1', 4), ('BK-S3', 5)) then 'fail' else 'pass' end, case when j.won <= pg_temp.day() - 3 then j.won + 1 end,
       case when (j.line, j.j) in (('30-CW-3004-B1', 4), ('BK-S3', 5)) then 'Yanma oluğu görüldü.' end, pg_temp.w('KL-02'), greatest(coalesce(j.won, j.start - 21), date '2026-08-10')::timestamp at time zone 'Europe/Istanbul' + interval '18 hours'
  from jt j on conflict do nothing;
-- First tests: every joint of a class that is tested completely, once it is a week old; of the others the agreed share of each welder, less what two welders still owe.
create temp table te on commit drop as
select x.*, x.won + 4 + pg_temp.h(x.id::text, 4) as ton, pg_temp.h('f'||x.id, 100) < case x.stamp when 'W12' then 30 when 'W22' then 25 when 'W14' then 22 else 4 end as bad
  from (select j.*, c.method, c.pct, c.extra, count(*) over w as lot, row_number() over (partition by j.job, j.cls, j.stamp order by pg_temp.h('t'||j.id, 100000)) as r
          from jt j join qc_weld_classes c on c.id = pg_temp.i('cl:'||j.job||j.cls) join qc_welds q on q.id = j.id and q.visual = 'pass' where j.won is not null window w as (partition by j.job, j.cls, j.stamp)) x
 where x.pct = 100 and x.won <= pg_temp.day() - 9 or x.pct < 100 and x.r <= ceil(x.lot * x.pct / 100) + case x.stamp when 'W14' then 3 when 'W13' then 1 when 'W23' then -1 when 'W07' then -1 else 1 end and x.won <= pg_temp.day() - 6;
insert into qc_weld_tests(id, org_id, weld_id, method, tested_on, result, defect, report_no, created_by, created_at)
select pg_temp.i('t1:'||t.id), pg_temp.o(), t.id, t.method, least(t.ton, pg_temp.day() - 1), case when t.bad and t.code not in ('SYS-7') then 'fail' else 'pass' end,
       case when t.bad and t.code not in ('SYS-7') then (array['Gözenek','Kökte nüfuziyet eksikliği','Cüruf kalıntısı','Yanma oluğu'])[1 + pg_temp.h('d'||t.id, 4)] end, t.method||'-'||t.job||'-'||to_char(least(t.ton, pg_temp.day() - 1), 'IYIW'), pg_temp.w('KL-02'), least(t.ton, pg_temp.day() - 1)::timestamp at time zone 'Europe/Istanbul' + interval '17 hours'
  from te t where exists (select 1 from qc_welds w where w.id = t.id) on conflict do nothing;
-- The older failures are repaired and tested again.
create temp table rp on commit drop as select q.id, q.weld_id, q.tested_on, q.method from qc_weld_tests q join jt j on j.id = q.weld_id where q.result = 'fail' and q.round = 0 and q.tested_on <= pg_temp.day() - 10 and not exists (select 1 from qc_weld_tests z where z.weld_id = q.weld_id and z.round > 0);
update qc_welds w set repairs = 1, repaired_on = pg_temp.wd(r.tested_on + 3), visual = 'pass', visual_on = pg_temp.wd(r.tested_on + 3) from rp r where w.id = r.weld_id and w.repairs = 0;
insert into qc_weld_tests(id, org_id, weld_id, method, tested_on, result, report_no, created_by, created_at)
select pg_temp.i('t2:'||r.weld_id), pg_temp.o(), r.weld_id, r.method, r.tested_on + 7, 'pass', r.method||'-'||j.job||'-'||to_char(r.tested_on + 7, 'IYIW')||'-T', pg_temp.w('KL-02'), (r.tested_on + 7)::timestamp at time zone 'Europe/Istanbul' + interval '17 hours' from rp r join jt j on j.id = r.weld_id on conflict do nothing;
commit;
