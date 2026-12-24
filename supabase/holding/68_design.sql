-- Design and prints on site (0142): dates of the drawing list, about 150 planned drawings, the drawings each work waits for, interfaces, what the open
-- questions do to the work, and the paper copies out on site. Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md).
-- Run after 67; running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('en68:'||k),2))::uuid $$;
create function pg_temp.h(k text, m int) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,6))::bit(24)::int % m $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.pr(p text) returns uuid language sql stable as $$ select id from projects where job_no = p and org_id = pg_temp.o() $$;
create function pg_temp.co(p text) returns uuid language sql stable as $$ select id from dc_orgs where code = p and org_id = pg_temp.o() $$;
create function pg_temp.day() returns date language sql immutable as $$ select date '2026-12-24' $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('MT-MD'), pg_temp.w('MT-01'), pg_temp.w('MT-02'), pg_temp.w('MT-03'))
where a.org_id = pg_temp.o() and a.code = 'design_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

-- ───────────── Planned drawings of the projects that are still being designed ─────────────
create temp table plan(job text, part text, disc text, typ text, title text, start date, step int, wps text, w numeric) on commit drop;
insert into plan
select '20011', b.p, x.d, x.t, b.p || ' ' || x.n, date '2026-12-07' + b.k * 24, x.s, x.wps, x.w
  from (values ('A blok',0),('B blok',1),('C blok',2),('D blok',3),('E blok',4),('F blok',5)) b(p,k)
 cross join (values ('STR','DWG','temel kalıp planı',0,'03.01',2),('STR','DWG','temel donatı planı',4,'03.01',2),('STR','DWG','normal kat kalıp ve donatı planı',16,'03.02',3),('ARC','DWG','zemin ve normal kat planı',9,'04',3),
   ('ARC','DWG','cephe ve kesitler',22,'05.02',2),('MEC','DWG','sıhhi tesisat kat planı',28,'06.01',2),('ELE','DWG','kuvvetli akım kat planı',31,'07.01',2),('FPR','DWG','yangın algılama ve söndürme planı',37,'07.02',1)) x(d,t,n,s,wps,w);
insert into plan
select '20012', b.p, x.d, x.t, b.p || ' ' || x.n, date '2027-01-11' + b.k * 21, x.s, x.wps, x.w
  from (values ('1. depo',0),('2. depo',1),('3. depo',2)) b(p,k)
 cross join (values ('STR','CAL','taşıyıcı sistem hesap raporu',0,'03.01',2),('STR','DWG','temel planı',9,'03.01',2),('STR','DWG','çelik taşıyıcı sistem planı',14,'03.02',4),('STR','DWG','zemin betonu ve derz planı',26,'18.01',2),
   ('ARC','DWG','yükleme kapıları ve rampa detayı',24,'05.02',2),('ARC','DWG','çatı ve cephe kaplama detayı',30,'22.01',3),('FPR','DWG','sprinkler ana hat planı',33,'06.01',3),('ELE','DWG','aydınlatma ve kuvvet planı',36,'07.01',2)) x(d,t,n,s,wps,w);
insert into plan values
('20007','Kule','ARC','DWG','Kule cephe paneli bağlantı detayı, 12. ve 24. kat',date '2026-11-30',0,'05.02',3),('20007','Kule','ARC','DWG','Kule cephe paneli bağlantı detayı, 25. ve 38. kat',date '2026-12-21',0,'05.02',3),
('20007','Kule','STR','DWG','25. ile 32. kat arası döşeme donatı planı',date '2026-12-10',0,'03.02',4),('20007','Kule','STR','DWG','33. ile 38. kat arası döşeme donatı planı',date '2027-01-18',0,'03.02',4),
('20007','Kule','MEC','DWG','Mekanik kat (13. kat) boru yerleşimi',date '2026-12-14',0,'06.01',3),('20007','Kule','HVAC','DWG','Mekanik kat (13. kat) klima santrali yerleşimi',date '2026-12-15',0,'06.02',3),
('20007','Podyum','ELE','DWG','Podyum trafo merkezi yerleşimi',date '2027-01-06',0,'07.01',2),('20007','Podyum','FPR','DWG','Podyum sprinkler branşman planı',date '2027-01-14',0,'06.01',2),
('20007','Kule','ELE','DWG','Asansör makine dairesi kuvvet planı',date '2027-02-02',0,'07.01',1),('20007','Podyum','ARC','DWG','Podyum giriş holü tavan planı',date '2027-02-15',0,'04',2),
('20008','Türbin binası','PIP','DWG','Türbin yağlama hattı izometrisi',date '2026-12-02',0,'06.01',2),('20008','Türbin binası','PIP','DWG','Ana buhar hattı askı ve destek planı',date '2026-12-09',0,'06.01',4),
('20008','Türbin binası','ELE','DWG','6,3 kV pano odası yerleşimi',date '2026-12-16',0,'07.01',3),('20008','Türbin binası','INS','DWG','Saha enstrümanları kablo tavası planı',date '2026-12-28',0,'07.02',2),
('20008','Kazan binası','STR','DWG','Kazan temeli ankraj planı',date '2026-12-01',0,'03.01',3),('20008','Kazan binası','STR','DWG','Kazan çelik platform planı',date '2027-01-11',0,'03.02',3),
('20008','Kazan binası','HVAC','DWG','Kazan binası havalandırma planı',date '2027-01-20',0,'06.02',2),('20008','Soğutma','CIV','DWG','Soğutma suyu hattı güzergâhı, 0+000 ile 1+200',date '2026-12-18',0,'02',3),
('20008','Soğutma','PIP','DWG','Soğutma suyu pompa istasyonu boru planı',date '2027-01-25',0,'06.01',3),('20008','Şalt','ELE','DWG','154 kV şalt sahası topraklama planı',date '2027-02-08',0,'07.01',2),
('20001','C blok','ARC','DWG','C blok ıslak hacim seramik derz planı',date '2026-12-08',0,'18.01',1),('20001','C blok','ARC','DWG','C blok dış cephe mantolama detayı',date '2026-12-17',0,'22.01',2),
('20001','C blok','MEC','DWG','C blok kat istasyonu bağlantı detayı',date '2027-01-05',0,'06.01',2),('20001','C blok','ELE','DWG','C blok interkom ve zayıf akım planı',date '2027-01-13',0,'07.02',1),
('20001','Sosyal tesis','ARC','DWG','Sosyal tesis çatı detayı',date '2027-01-19',0,'22.02',2),('20001','Sosyal tesis','STR','DWG','Sosyal tesis kalıp ve donatı planı',date '2026-12-22',0,'03.02',3),
('20003','Köprü 4','STR','DWG','Köprü 4 kenar ayak donatı planı',date '2026-12-03',0,'03.01',3),('20003','Köprü 4','STR','DWG','Köprü 4 tabliye ön germe planı',date '2027-01-08',0,'03.02',4),
('20003','Km 28 ile 34','CIV','DWG','Km 28 ile 34 arası drenaj planı',date '2026-12-15',0,'02',2),('20003','Km 28 ile 34','CIV','DWG','Km 28 ile 34 arası üstyapı kesitleri',date '2027-01-22',0,'02',2),
('20006','Ameliyathane','HVAC','DWG','Ameliyathane temiz oda hava akış planı',date '2026-12-04',0,'06.02',4),('20006','Ameliyathane','MEC','DWG','Tıbbi gaz hatları planı',date '2026-12-11',0,'06.01',3),
('20006','Ameliyathane','ELE','DWG','Kesintisiz güç kaynağı dağıtım planı',date '2027-01-12',0,'07.01',2),('20006','Poliklinik','ARC','DWG','Poliklinik kapı ve yönlendirme listesi',date '2027-01-26',0,'04',1),
('20002','Kontrol binası','ARC','DWG','Kontrol binası yükseltilmiş döşeme planı',date '2026-12-14',0,'18.02.02',2),('20002','Kontrol binası','INS','DWG','Kontrol odası pano yerleşimi',date '2027-01-07',0,'07.02',3),
('20005','Tabliye','STR','DWG','3. açıklık ön germe kablo planı',date '2026-12-09',0,'03.02',4),('20005','Tabliye','STR','DWG','4. açıklık ön germe kablo planı',date '2027-01-21',0,'03.02',4),
('20004','Çatı','STR','DWG','Atrium çatı çeliği birleşim detayları',date '2026-12-16',0,'03.02',3),('20004','Kiracı alanları','MEC','DWG','Kiracı alanı su ve gider bağlantıları',date '2027-01-15',0,'06.01',2);

create temp table nw on commit drop as
select pg_temp.i('d:'||x.job||x.title) as id, pg_temp.i('r:'||x.job||x.title) as rev_id, pg_temp.pr(x.job) as project_id, x.*, x.start + x.step as first_on,
       x.job||'-'||x.disc||'-'||x.typ||'-'||lpad((coalesce(m.n, 0) + row_number() over (partition by x.job, x.disc, x.typ order by x.start + x.step, x.title))::text, 4, '0') as number,
       row_number() over (partition by x.job order by x.start + x.step, x.title) as k
  from plan x left join lateral (select max(right(d.number, 4)::int) as n from dc_documents d where d.project_id = pg_temp.pr(x.job) and d.discipline = x.disc and d.doc_type = x.typ and d.number ~ '-\d{4}$' and d.id::text not like '9%') m on true;
-- What happened to them until today: 0 not issued, 1 with the reviewer, 2 came back, 3 approved, 4 released for the site
create temp table st on commit drop as
select n.id, case when n.first_on > pg_temp.day() - 1 then 0 when n.job = '20011' and n.title like 'A blok temel%' then 4 when n.job = '20011' and n.title like 'A blok%' then 2
   when n.title in ('Kazan temeli ankraj planı','Köprü 4 kenar ayak donatı planı') then 4 when n.title in ('Kule cephe paneli bağlantı detayı, 12. ve 24. kat','Ana buhar hattı askı ve destek planı','Ameliyathane temiz oda hava akış planı') then 2
   when n.title in ('Türbin yağlama hattı izometrisi','C blok ıslak hacim seramik derz planı') then 3 when n.title in ('25. ile 32. kat arası döşeme donatı planı','Tıbbi gaz hatları planı','3. açıklık ön germe kablo planı') then 1 else 0 end as s from nw n;
insert into dc_documents(id, org_id, project_id, owner_org_id, number, title, discipline, doc_type, area, wps_code, created_by, created_at, updated_at)
select n.id, pg_temp.o(), n.project_id, (select id from dc_orgs where is_home and org_id = pg_temp.o()), n.number, n.title, n.disc, n.typ, n.part, n.wps, pg_temp.w('MT-03'), timestamptz '2026-11-16 09:00+03' + n.k * interval '3 minutes', timestamptz '2026-11-16 09:00+03' + n.k * interval '3 minutes' from nw n on conflict do nothing;
insert into dc_revisions(id, org_id, document_id, rev, version, state, placeholder, doc_status, purpose, review_code, review_status, revision_date, title, planned_submission, author, file_name, size_bytes, created_by, created_at)
select n.rev_id, pg_temp.o(), n.id, '00', 1, 'current', s.s = 0, case s.s when 0 then 'NS' when 1 then 'FA' when 2 then 'REJ' when 3 then 'APP' else 'FC' end, case s.s when 0 then null when 4 then 'IFC' else 'IFA' end, case s.s when 2 then 'C' when 3 then 'A' when 4 then 'A' end,
       case when s.s >= 2 then 'reviewed' else 'none' end, case when s.s = 0 then pg_temp.day() else least(n.first_on + pg_temp.h(n.title, 6), pg_temp.day() - 3) end, n.title, n.first_on, case when s.s > 0 then 'Tasarım mühendisi (demo)' end,
       case when s.s > 0 then n.number||'_00.pdf' end, case when s.s > 0 then 380000 + pg_temp.h(n.title, 900) * 1000 end, pg_temp.w(case when s.s = 0 then 'MT-03' else 'MT-02' end), case when s.s = 0 then timestamptz '2026-11-16 09:00+03' else (least(n.first_on + pg_temp.h(n.title, 6), pg_temp.day() - 3)::timestamp + interval '14 hours') at time zone 'Europe/Istanbul' end
  from nw n join st s on s.id = n.id on conflict do nothing;
update dc_documents d set current_rev_id = n.rev_id from nw n where d.id = n.id and d.current_rev_id is null;
insert into en_plans(document_id, org_id, project_id, first_on, approval_on, site_on, last_stage, weight, owner_id, updated_by, updated_at)
select n.id, pg_temp.o(), n.project_id, n.first_on, n.first_on + 14 + pg_temp.h(n.title, 8), case when n.typ = 'DWG' then n.first_on + 28 + pg_temp.h(n.title, 12) end, case when n.typ = 'DWG' then 'site' else 'approval' end, n.w,
       pg_temp.w(case when n.disc in ('ARC','STR','CIV') then 'MT-02' else 'MT-01' end), pg_temp.w('MT-MD'), timestamptz '2026-11-16 11:00+03' from nw n on conflict do nothing;

-- ───────────── Dates of the documents that exist already: most were on time, some late ─────────────
insert into en_plans(document_id, org_id, project_id, first_on, approval_on, site_on, last_stage, weight, owner_id, updated_by, updated_at)
select x.id, pg_temp.o(), x.project_id, x.f, x.f + x.a, case when x.last = 'site' then greatest(x.f + x.a + 7, case when x.place = 'next' then pg_temp.day() - 10 + x.h2 % 45 else x.f + x.a + 10 + x.h % 9 end) end, x.last,
       case x.doc_type when 'DWG' then 2 when 'CAL' then 2 else 1 end, pg_temp.w(case when x.discipline in ('ARC','STR','CIV') then 'MT-02' else 'MT-01' end), pg_temp.w('MT-MD'), timestamptz '2026-11-16 11:20+03'
  from (select v.id, v.project_id, v.place, v.discipline, v.doc_type, pg_temp.h(v.number, 100) as h, pg_temp.h(v.number||'b', 100) as h2,
               v.first_done - case when pg_temp.h(v.number, 100) < 60 then -(pg_temp.h(v.number, 6)) when pg_temp.h(v.number, 100) < 87 then 2 + pg_temp.h(v.number, 9) else 11 + pg_temp.h(v.number, 17) end as f,
               case when v.place = 'review' then greatest(v.place_since - v.first_done, 0) + 9 + pg_temp.h(v.number||'b', 16) + case when pg_temp.h(v.number, 100) >= 60 then 8 else 0 end else 20 + pg_temp.h(v.number||'b', 14) end as a,
               case when v.stage = 3 or v.doc_type = 'DWG' and (v.place = 'review' or v.place = 'next' and p.is_active and pg_temp.h(v.number||'b', 100) < 8) then 'site' else 'approval' end as last
          from v_en_documents v join projects p on p.id = v.project_id where v.org_id = pg_temp.o() and not v.planned and v.first_done is not null) x
on conflict do nothing;

-- ───────────── Which drawings a work waits for ─────────────
insert into en_needs(activity_id, document_id, org_id, created_by, created_at)
select a.id, d.id, pg_temp.o(), pg_temp.w('MT-01'), timestamptz '2026-12-02 10:00+03' + pg_temp.h(a.code, 60) * interval '1 minute'
  from (select a.*, s.project_id from pl_activities a join pl_schedules s on s.id = a.schedule_id where s.org_id = pg_temp.o() and a.progress = 0 and a.start_date between pg_temp.day() - 200 and pg_temp.day() + 56 and a.wps_code <> '01'
           and pg_temp.h(a.id::text, 100) < 82 and not exists (select 1 from pl_constraints c where c.activity_id = a.id and c.kind = 'drawing')) a
 cross join lateral (select v.id, row_number() over (partition by v.place = 'done' order by pg_temp.h(a.id::text||v.id::text, 100000)) as k, v.place from v_en_documents v
        where v.project_id = a.project_id and v.doc_type = 'DWG' and v.discipline = any (case left(a.wps_code, 2) when '02' then array['PIP','CIV'] when '03' then array['STR'] when '04' then array['ARC'] when '05' then array['ARC'] when '06' then array['MEC','PIP','HVAC'] when '07' then array['ELE','INS'] else array['ARC'] end)
          and (v.place = 'done' or v.first_on between pg_temp.day() - 75 and a.start_date + 20)) d
 where d.place = 'done' and d.k <= 2 + pg_temp.h(a.id::text||'n', 3) or d.place <> 'done' and d.k <= 1 and pg_temp.h(a.id::text||'x', 100) < 42
on conflict do nothing;

-- ───────────── What the open questions do to the work ─────────────
insert into en_questions(mail_id, org_id, activity_id, stops_work, price_effect, note, updated_by, updated_at)
select q.id, pg_temp.o(), a.id, x.stops, x.price, x.note, pg_temp.w('MT-01'), timestamptz '2026-12-18 15:00+03'
  from (values ('20011-ANA-RFI-000010',true,false,'Ankraj yerleri belli olmadan cephe karkası sipariş edilemiyor.'),('20001-EXT-RFI-000060',true,true,'Donatı farkı yaklaşık 14 ton. Cevap gelmeden kalıp kapatılmıyor.'),
   ('20003-EXT-TQ-000060',false,true,'Beton sınıfı yükselirse birim fiyat değişir.'),('20004-ANA-SI-000060',true,false,'Yol kapalı olduğu için vinç B blok tarafına geçemiyor.'),('20005-ANA-SUB-000060',true,false,'Numune onayı gelmeden malzeme sevk edilmiyor.'),
   ('20002-ANA-RFI-000059',true,false,'Temel 4 ve 5 bekliyor.'),('20007-EXT-VOR-000060',false,true,'İlave şaft için bedel ve 12 gün süre istenecek.'),('20011-ANA-VOR-000008',false,true,'Şaft genişlerse kat planları da değişir.'),
   ('20006-ANA-SUB-000059',false,false,'Yedek malzeme var, on gün daha beklenebilir.'),('20008-ANA-VOR-000059',false,true,'Boru güzergâhı uzuyor.'),('20001-ANA-RFI-000056',true,true,'Cephe iskelesi boşta bekliyor.'),('20005-ANA-RFI-000056',false,true,'Donatı farkı hesaplanıyor.'),
   ('20007-ANA-TQ-000056',true,false,'Kış betonu katkısı için onay gerekiyor.'),('20008-ANA-SI-000056',false,true,'Yeni yol için dolgu malzemesi gerekiyor.')) x(num,stops,price,note)
  join v_en_questions q on q.number = x.num and q.org_id = pg_temp.o()
  left join lateral (select a.id from pl_activities a join pl_schedules s on s.id = a.schedule_id where s.project_id = q.project_id and a.progress < 100 and a.start_date <= pg_temp.day() + 40 and left(a.wps_code, 2) = case when x.note like 'Boru%' then '06' when q.subject like 'Cephe%' then '05' when q.subject like 'Mekanik%' then '06' when q.subject like 'Saha%' then '02' else '03' end order by a.start_date desc limit 1) a on true
on conflict do nothing;

-- ───────────── Information one discipline owes another ─────────────
create temp table f(job text, giver text, taker text, org text, title text, detail text, needed date, st text, opened date, given date, note text, doc text) on commit drop;
insert into f values
('20008','MEC','STR',null,'Türbin temel yükleri ve ankraj yerleri','Statik hesap bu yükleri bekliyor.','2026-12-10','open','2026-11-12',null,null,null),
('20008','PIP','STR',null,'Kazan binası boru askı yükleri',null,'2027-01-08','open','2026-12-01',null,null,null),
('20008','ELE','ARC',null,'Pano odası kapı ölçüsü ve kablo geçiş delikleri',null,'2026-12-29','open','2026-12-03',null,null,null),
('20008','INS','ELE',null,'Enstrüman besleme listesi','Her cihaz için gerilim ve güç.','2026-12-21','given','2026-11-20','2026-12-19','Liste gönderildi, 212 cihaz.',null),
('20008','STR','PIP',null,'Boru köprüsü kolon aksları',null,'2026-11-27','accepted','2026-11-02','2026-11-25','Aks planı kayıtta.','STR'),
('20006','HVAC','ARC',null,'Ameliyathane tavan menfez yerleri','Asma tavan planı bunsuz çizilemiyor.','2026-12-12','open','2026-11-18',null,null,null),
('20006','MEC','ELE',null,'Tıbbi gaz alarm panosu besleme gücü',null,'2027-01-05','open','2026-12-08',null,null,null),
('20006','ARC','HVAC',null,'Temiz oda bölme duvar düzeni',null,'2026-11-30','accepted','2026-11-05','2026-11-28','Son düzen eklendi.','ARC'),
('20006','ELE','STR',null,'Kesintisiz güç kaynağı odası döşeme yükü',null,'2026-12-24','given','2026-11-26','2026-12-22','Batarya dolapları 14 ton, yerleşim ekte.',null),
('20007','ARC','STR','TSR','Cephe paneli ankraj noktaları','12. kattan başlayarak.','2026-12-18','open','2026-11-16',null,null,null),
('20007','HVAC','STR',null,'13. kat klima santrali yükleri ve temel delikleri',null,'2026-12-28','open','2026-12-02',null,null,null),
('20007','MEC','ARC',null,'Düşey şaft ölçüleri',null,'2026-11-20','accepted','2026-10-28','2026-11-24','Şaft 20 cm genişledi.','MEC'),
('20007','STR','ARC',null,'25. kat üstü kolon ölçüleri',null,'2026-12-23','given','2026-12-01','2026-12-23','Kolonlar 80 cm oldu.',null),
('20007','FPR','ELE',null,'Sprinkler akış anahtarı kabloları',null,'2027-01-20','open','2026-12-10',null,null,null),
('20001','ARC','MEC',null,'Islak hacim armatür yerleri',null,'2026-12-05','accepted','2026-11-10','2026-12-04','Kat planı kayıtta.','ARC'),
('20001','ELE','ARC',null,'Asma tavan aydınlatma yerleri',null,'2027-01-11','open','2026-12-14',null,null,null),
('20002','INS','STR',null,'Kontrol binası kablo kanalı ölçüleri',null,'2026-12-22','open','2026-11-24',null,null,null),
('20002','MEC','INS',null,'Pompa titreşim ölçüm noktaları',null,'2026-12-26','given','2026-12-04','2026-12-21','Üretici çizimi gönderildi.',null),
('20003','CIV','STR',null,'Köprü 4 nihai zemin kotları','Kenar ayak temeli için.','2026-12-08','returned','2026-11-13','2026-12-07','Kot tablosu gönderildi.',null),
('20003','STR','CIV',null,'Köprü yaklaşım dolgusu yük sınırı',null,'2027-01-14','open','2026-12-09',null,null,null),
('20005','STR','MEC',null,'Mesnet yerleri ve drenaj boruları',null,'2026-11-18','accepted','2026-10-26','2026-11-18','Tabliye planında gösterildi.','STR'),
('20005','CIV','STR','ISV','Kesin nehir taban kotu','İdarenin yeni ölçümü bekleniyor.','2026-12-15','open','2026-11-09',null,null,null),
('20011','STR','ARC',null,'Blok aks ölçüleri',null,'2026-12-01','accepted','2026-11-09','2026-11-27','A ve B blok aynı.','STR'),
('20011','MEC','STR',null,'Kat döşemesi boru geçiş delikleri',null,'2027-01-06','open','2026-12-07',null,null,null),
('20011','ELE','STR',null,'Temel topraklama bağlantı yerleri',null,'2026-12-20','given','2026-11-23','2026-12-23','Her köşe kolonda bir bağlantı.',null),
('20012','ARC','STR','ISV','Yükleme rampası yükseklikleri','Müşterinin araç filosuna göre.','2027-01-18','open','2026-12-11',null,null,null),
('20004','ARC','MEC','ISV','Kiracı alanı su noktaları',null,'2026-12-27','open','2026-11-30',null,null,null);
insert into en_interfaces(id, org_id, project_id, number, title, detail, giver, taker, giver_org_id, giver_id, taker_id, needed_on, document_id, status, given_on, accepted_on, created_by, created_at)
select pg_temp.i('if:'||f.job||f.title), pg_temp.o(), pg_temp.pr(f.job), 'IF-'||lpad((row_number() over (order by f.opened, f.title))::text, 4, '0'), f.title, f.detail, f.giver, f.taker, pg_temp.co(f.org),
       case when f.org is null then pg_temp.w(case when f.giver in ('ARC','CIV') then 'MT-02' when f.giver = 'STR' then 'MT-MD' else 'MT-01' end) end, pg_temp.w(case when f.taker in ('ARC','CIV') then 'MT-02' when f.taker = 'STR' then 'MT-MD' else 'MT-01' end), f.needed,
       case when f.doc is not null then (select v.id from v_en_documents v where v.project_id = pg_temp.pr(f.job) and v.discipline = f.doc and v.doc_type = 'DWG' and v.stage >= 2 order by v.approval_done desc, v.number limit 1) end,
       case f.st when 'returned' then 'open' else f.st end, case when f.st in ('given','accepted') then f.given end, case when f.st = 'accepted' then f.given + 2 end, pg_temp.w('MT-MD'), (f.opened + time '10:15') at time zone 'Europe/Istanbul'
  from f where not exists (select 1 from en_interfaces x where x.id = pg_temp.i('if:'||f.job||f.title));
insert into en_interface_log(id, org_id, interface_id, event, note, old_on, new_on, created_by, created_at)
select pg_temp.i('il:'||f.job||f.title||e.ev), pg_temp.o(), pg_temp.i('if:'||f.job||f.title), e.ev, e.note, e.o, e.n, pg_temp.w(e.who), (e.d + time '16:20') at time zone 'Europe/Istanbul'
  from f cross join lateral (values
    ('given', f.note, null::date, null::date, case when f.giver in ('ARC','CIV') then 'MT-02' when f.giver = 'STR' then 'MT-MD' else 'MT-01' end, f.given),
    ('accepted', null, null, null, case when f.taker in ('ARC','CIV') then 'MT-02' when f.taker = 'STR' then 'MT-MD' else 'MT-01' end, case when f.st = 'accepted' then f.given + 2 end),
    ('returned', 'Kuzey ayağın kotu tabloda yok.', null, null, 'MT-MD', case when f.st = 'returned' then f.given + 3 end),
    ('date', 'Ölçüm ekibi nehir yükselince çalışamadı.', date '2026-12-01', f.needed, 'MT-MD', case when f.title = 'Kesin nehir taban kotu' then date '2026-11-30' end)) e(ev,note,o,n,who,d)
 where e.d is not null on conflict do nothing;

-- ───────────── Paper copies on site ─────────────
create temp table dr on commit drop as
select v.id, v.project_id, p.job_no, v.number, v.title, v.discipline, v.site_rev_id, v.site_rev, row_number() over (partition by v.project_id order by pg_temp.h(v.number||'p', 100000)) as k
  from v_en_documents v join projects p on p.id = v.project_id where v.org_id = pg_temp.o() and p.is_active and v.stage = 3 and v.doc_type = 'DWG' and v.current_rev_id = v.site_rev_id;
-- In six projects the first of them got a newer revision for the site; in four the second one has a new revision with the reviewer.
create temp table nr on commit drop as
select pg_temp.i('nr:'||d.id) as rev_id, d.*, d.k = 1 as site, case when d.k = 1 then date '2026-12-05' + pg_temp.h(d.number, 14) else date '2026-12-14' + pg_temp.h(d.number, 7) end as on_day
  from dr d where (d.k = 1 and d.job_no in ('20001','20002','20003','20004','20006','20007') or d.k = 2 and d.job_no in ('20001','20005','20006','20008')) and not exists (select 1 from dc_prints limit 1);
update dc_revisions r set state = 'superseded' from nr where r.id = nr.site_rev_id and r.state = 'current';
insert into dc_revisions(id, org_id, document_id, rev, version, state, doc_status, purpose, review_code, review_status, revision_date, title, author, file_name, size_bytes, created_by, created_at)
select n.rev_id, pg_temp.o(), n.id, lpad((n.site_rev::int + 1)::text, 2, '0'), 1, 'current', case when n.site then 'FC' else 'FA' end, case when n.site then 'IFC' else 'IFA' end, case when n.site then 'A' end, case when n.site then 'reviewed' else 'none' end, n.on_day, n.title,
       'Tasarım mühendisi (demo)', n.number||'_'||lpad((n.site_rev::int + 1)::text, 2, '0')||'.pdf', 910000 + pg_temp.h(n.number, 400) * 1000, pg_temp.w('MT-02'), (n.on_day + time '15:40') at time zone 'Europe/Istanbul' from nr n where n.site_rev ~ '^\d+$' on conflict do nothing;
update dc_documents d set current_rev_id = n.rev_id, updated_at = (n.on_day + time '15:40') at time zone 'Europe/Istanbul' from nr n where d.id = n.id and exists (select 1 from dc_revisions r where r.id = n.rev_id);
insert into dc_prints(id, org_id, project_id, document_id, revision_id, copies, location_id, place, holder, holder_id, handed_on, handed_by, returned_on, returned_by, token, scans, last_scan_at, created_at)
select pg_temp.i('p:'||d.id||c.n), pg_temp.o(), d.project_id, d.id, d.site_rev_id, 1 + pg_temp.h(d.number||c.n, 3), l.id, case when l.id is null then 'Saha' end,
       case when c.n = 1 then case d.discipline when 'STR' then 'Kalıp ve demir ekibi, Hasan Usta (demo)' when 'ELE' then 'Elektrik taşeronu (demo)' when 'INS' then 'Zayıf akım ekibi (demo)' when 'ARC' then 'İnce işler ekibi, Yusuf Usta (demo)' else 'Mekanik taşeronu (demo)' end else 'Şantiye ofisi' end,
       case when c.n = 2 then pg_temp.w(case when d.job_no in ('20003','20005') then 'ALT-SS1' else 'INS-SS1' end) end, x.d, pg_temp.w('MT-03'), case when x.back then x.d + 40 + pg_temp.h(d.number, 20) end, case when x.back then pg_temp.w('MT-03') end,
       substr(md5('en68:tk'||d.id||c.n), 1, 16), x.s, case when x.s > 0 then timestamptz '2026-12-21 10:30+03' - pg_temp.h(d.number, 9) * interval '1 day' end, (x.d + time '09:30') at time zone 'Europe/Istanbul'
  from dr d cross join (values (1),(2)) c(n) cross join lateral (select date '2026-08-10' + pg_temp.h(d.number||c.n||'d', 110) as d, d.k > 2 and pg_temp.h(d.number||c.n||'r', 100) < 22 as back, pg_temp.h(d.number||c.n||'s', 5) as s) x
  left join lateral (select l.id from site_locations l where l.project_id = d.project_id order by pg_temp.h(l.id::text||d.id::text||c.n, 1000) limit 1) l on true
 where d.k <= 5 and (c.n = 1 or d.k % 2 = 1) and x.d + 62 <= pg_temp.day() + case when x.back then 0 else 400 end on conflict do nothing;

commit;
