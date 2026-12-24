-- Contracts and claims (0140): terms of the 12 client contracts, claim files, verbal instructions, papers that expire, disputes.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Run after 65; running it again adds nothing.
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah66:'||k),2))::uuid $$;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.p(job text) returns uuid language sql stable as $$ select id from projects where job_no = job and org_id = pg_temp.o() $$;
create function pg_temp.pm(job text) returns uuid language sql stable as $$ select pg_temp.w(case when job in ('20003','20005','20009') then 'ALT-PM1' else 'INS-PM1' end) $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('HK-MD'), pg_temp.w('HK-01'))
where a.org_id = pg_temp.o() and a.code = 'contracts_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

-- ───────────── Terms ─────────────
insert into ct_terms(contract_id, org_id, form, notice_days, claim_days, answer_days, confirm_days, silence_days, silence_means, delay_rate_pct, delay_cap_pct, quantity_limit_pct, defects_months, law, forum, key_points, updated_by, updated_at)
select k.id, pg_temp.o(), v.form, v.nd, v.cd, v.ad, v.fd, v.sd, v.sm, v.ld, v.cap, v.q, v.dlp, v.law, v.forum, v.pts, pg_temp.w('HK-01'), coalesce(k.start_date, date '2026-11-20') + interval '10 days'
from (values
 ('20001','private',28,60,42,2,null::int,null,0.05,10,15,24,'Türk hukuku','İstanbul mahkemeleri',E'Beton ve demirde fiyat farkı var, öteki kalemlerde yok\nTeslim blok blok yapılır, her blok için ayrı ceza işler\nÖrnek daire onayı olmadan seri imalata geçilmez'),
 ('20002','fidic2017',28,84,42,1,7,'withdrawn',0.10,10,10,24,'İngiliz hukuku','DAAB, sonra ICC tahkimi (Paris)',E'Anahtar teslim: miktar artışı ödenmez, yalnız yazılı değişiklik ödenir\nPerformans testleri geçilmeden geçici kabul yok\nTürbin tedarikçisini işveren seçti: gecikmesi işverene ait'),
 ('20003','public',20,null,null,15,null,null,0.06,30,20,12,'Türk hukuku','Ankara mahkemeleri',E'İş artışı sözleşme bedelinin yüzde 20''sini geçemez\nSüre uzatımı, sebep ortaya çıktıktan sonra 20 gün içinde yazıyla istenir\nHer ay fiyat farkı hesabı hakedişle birlikte verilir'),
 ('20004','private',28,84,42,2,7,'accepted',0.05,8,null,24,'Rus hukuku','Moskova ticaret tahkimi',E'Kiracı değişiklikleri ayrı zeyilname ister\nÖdemeler avro, kur farkı yükleniciye ait'),
 ('20005','fidic1999',28,42,42,2,2,'accepted',0.07,10,15,12,'Irak hukuku','DAB, sonra ICC tahkimi',E'Taşkın mücbir sebep sayılır: süre verilir, bedel verilmez\nGeç ödemede aylık faiz istenir, faiz için ayrıca bildirim gerekmez'),
 ('20006','private',28,84,42,2,null,null,0.04,10,20,24,'Türk hukuku','Ankara mahkemeleri',E'Medikal ekipman yerleşimini işveren verir\nAmeliyathane kabulü bağımsız kuruluş raporuna bağlı'),
 ('20007','private',28,120,42,2,null,null,0.10,5,10,60,'Alman hukuku','Frankfurt mahkemeleri',E'Değişen işte yeni birim fiyat işe başlamadan yazılı bildirilir\nGaranti süresi beş yıl: teslim tutanağı günü başlar\nCephe ve yangın için ruhsat şartları işverenin sorumluluğunda'),
 ('20008','fidic1999',28,42,42,2,2,'accepted',0.08,10,15,24,'İsviçre hukuku','ICC tahkimi (Cenevre)',E'İthal ekipman gecikmesinde gümrük kaydı kanıt olarak istenir\nKış çalışması programda var: yalnız -25 derecenin altı süre hakkı verir'),
 ('20009','public',20,null,null,15,null,null,0.06,30,20,24,'Türk hukuku','İzmir mahkemeleri',E'Geçici kabul yapıldı, kesin kabul için garanti süresi bekleniyor'),
 ('20010','fidic1999',28,42,42,2,2,'accepted',0.05,10,15,12,'Irak hukuku','Erbil mahkemeleri',E'Kiracı ilaveleri ayrı fiyatla ödenir'),
 ('20011','public',20,null,null,15,null,null,0.03,30,20,12,'Türk hukuku','Ankara mahkemeleri',E'Sosyal konut: daire teslimleri kura gününe bağlı\nİş artışı yüzde 20''yi geçemez'),
 ('20012','private',28,84,42,2,null,null,0.10,5,10,60,'Alman hukuku','Düsseldorf mahkemeleri',null)
) v(job,form,nd,cd,ad,fd,sd,sm,ld,cap,q,dlp,law,forum,pts)
join fin_prime_contracts k on k.project_id = pg_temp.p(v.job)
on conflict (contract_id) do nothing;

-- ───────────── Claim files ─────────────
insert into ct_claims(event_id, org_id, clause, facts, owner_id, started_on, continuing, effects_end_on, submitted_on, last_update_on, final_on, answered_on, answer, created_by, created_at)
select e.id, pg_temp.o(), v.clause, v.facts, coalesce(pg_temp.w(v.own), pg_temp.pm(v.job)), v.s, v.cont, v.fin, v.sub, v.upd, v.final, v.ans, v.answer, coalesce(pg_temp.w(v.own), pg_temp.pm(v.job)), e.aware_date + interval '2 days'
from (values
 ('20001','CE-0001','14.3','Beton ve nervürlü çelik fiyatları teklif gününe göre arttı. Sözleşme bu iki kalemde fiyat farkı tanıyor. Aylık alım faturaları ile endeks karşılaştırması ekte.','PL-02',date '2025-08-01',true,null::date,date '2025-09-26',date '2026-12-02',null::date,null::date,null),
 ('20001','CE-0002','9.2','Zemin suyu etüdü beklenenin üstünde çıktı, bodrum yalıtımı bohçalama sistemine çevrildi.',null,'2026-02-01',false,'2026-04-18','2026-03-20',null,null,'2026-05-06','14 gün süre ve bedelin tamamı kabul edildi.'),
 ('20001','CE-0003','9.4','İşveren cephede kompozit panel yerine seramik panel istedi. Yeni malzemenin temin süresi 11 hafta, taşıyıcı profil sıklığı değişiyor.',null,'2026-07-01',false,null,null,null,null,null,null),
 ('20002','CE-0001','13.3','İşveren kondenser kapasitesini büyüttü, bir soğutma kulesi hücresi eklendi.',null,'2025-03-01',false,'2025-07-30','2025-05-12',null,null,'2025-06-20','21 gün süre verildi, bedel anlaşıldığı gibi.'),
 ('20002','CE-0002','20.2','Gaz idaresi bağlantı noktasını 1,4 km doğuya aldı. Hat uzadı, iki yol geçişi eklendi. Bağlantı noktasını sağlamak işverenin işi.','HK-01','2026-03-01',false,'2026-08-10','2026-05-12',null,null,'2026-06-18','Müşavir 8 gün süreyi uygun gördü, bedel için ayrıntılı hesap istedi.'),
 ('20003','CE-0001','29','Km 24+000 ile 38+000 arasında kamulaştırma bitmediği için yer teslimi yapılmadı. Ekipler kesimlere bölündü, makine parkı bekledi.','HK-01','2025-10-01',true,null,'2025-12-20','2026-12-10',null,null,null),
 ('20003','CE-0002','21','Km 12+300 ile 14+100 arasında zemin sondajında yumuşak kil çıktı. Taş kolon imalatı ihale projesinde yoktu.',null,'2026-03-01',false,'2026-07-15','2026-04-30',null,null,null,null),
 ('20003','CE-0003','29','Yer teslimi gecikmesi boyunca bekleyen makine ve ekiplerin bedeli istendi. İdare yalnız süre verileceğini, bedel ödenmeyeceğini yazdı.','HK-01','2026-06-01',false,'2026-08-31','2026-07-10',null,null,'2026-09-02','Bedel talebi reddedildi.'),
 ('20003','CE-0004','12','Km 31+400 menfezinin kesiti idarece değiştirildi, kalıp takımı yeniden yapılıyor.',null,'2026-09-01',false,null,null,null,null,null,null),
 ('20004','CE-0001','8.1','Kiracı istedi: yemek katı 640 m² büyüdü, havalandırma ve yangın hatları yenilendi.',null,'2025-09-01',false,'2025-12-10','2025-10-22',null,null,'2025-11-18','Bedel zeyilname ile kabul edildi.'),
 ('20004','CE-0002','8.1','İtfaiye denetimi sonrası yangın senaryosu değişti, duman damperleri eklendi.',null,'2026-06-01',false,'2026-08-20','2026-07-14',null,null,'2026-08-05','Bedel kabul edildi.'),
 ('20005','CE-0001','19.4','Dicle taşkınında kazık platformu su altında kaldı, imalat durdu. Su seviyesi ölçümleri ve günlük raporlar ekte.','HK-01','2025-12-01',false,'2026-02-14','2026-01-10',null,null,'2026-03-05','Mücbir sebep kabul edildi, 45 gün önerildi. Bedel verilmedi.'),
 ('20005','CE-0002','4.12','Taşıyıcı tabaka zemin raporunda yazandan 6 m aşağıda bulundu. 48 kazığın boyu uzadı.',null,'2026-03-01',false,'2026-06-20','2026-04-11',null,null,null,null),
 ('20005','CE-0003','14.8','Dört hakediş ortalama 74 gün geç ödendi. Finansman maliyeti banka yazılarıyla hesaplandı.','MI-MD','2026-07-01',false,'2026-09-30','2026-08-10',null,null,'2026-09-15','Gecikme kabul edildi, faiz oranında anlaşılamadı.'),
 ('20006','CE-0001','11.2','Görüntüleme merkezi yerleşimi işverence üç kez değişti. Kurşun kaplama ve zemin takviyesi yeniden yapıldı.','HK-01','2025-08-01',false,'2025-11-30','2025-10-20',null,null,'2026-01-15','Yerleşim değişikliği kabul edildi, 45 yerine 20 gün önerildi.'),
 ('20006','CE-0002','11.2','Ameliyathane sayısı arttı, klima santralı kapasitesi büyütüldü.',null,'2026-04-01',false,'2026-06-30','2026-05-19',null,null,'2026-06-16','14 gün süre ve bedel kabul edildi.'),
 ('20007','CE-0001','2.5','Belediye ruhsat için ek yangın mühendisliği raporu istedi.',null,'2026-03-01',false,'2026-04-25','2026-04-14',null,null,'2026-05-12','7 gün süre verildi.'),
 ('20007','CE-0002','2.5','Bina akustiği raporu cephe camlarında ses yalıtım sınıfını yükseltti. Cam kalınlığı ve doğrama kesiti değişiyor, numune testi istendi.',null,'2026-09-01',false,null,null,null,null,null,null),
 ('20008','CE-0001','8.5','İşverenin seçtiği türbin üreticisi rotoru 5 ay geç teslim etti. Gümrük ve taşıma kayıtları ekte.','HK-01','2025-09-01',true,'2026-12-18','2025-10-10','2026-11-20',null,null,null),
 ('20008','CE-0002','14.7','Akreditif bankası değişti, teyit masrafı bize kaldı.','MI-MD','2026-03-01',false,'2026-05-31','2026-04-09',null,null,'2026-05-14','Reddedildi: ödeme kanalı riski yüklenicide sayıldı.'),
 ('20008','CE-0003','8.4','Kasım ve aralıkta hava -25 derecenin altına indi, dış montaj durdu. Bildirim yazısı henüz gönderilmedi.','INS-PM1','2026-08-01',false,null,null,null,null,null,null),
 ('20009','CE-0001','21','Viyadük temelleri münferit temelden kazıklı temele çevrildi.',null,'2023-12-01',false,'2024-05-20','2024-01-25',null,null,'2024-03-12','42 gün süre verildi.'),
 ('20010','CE-0001','13.1','Kiracı ara kat ekletti, çelik taşıyıcı ve merdiven ilave edildi.',null,'2023-07-01',false,'2023-11-15','2023-08-10',null,null,'2023-09-20','32 gün süre verildi.')
) v(job,no,clause,facts,own,s,cont,fin,sub,upd,final,ans,answer)
join fin_change_events e on e.project_id = pg_temp.p(v.job) and e.number = v.no
on conflict (event_id) do nothing;

-- Evidence: site days with a stop (up to 12 a file), one or two papers for each claim.
insert into ct_evidence(id, org_id, event_id, kind, ref_id, label, happened_on, created_by, created_at)
select pg_temp.i('ev'||c.event_id||r.id), pg_temp.o(), c.event_id, 'daily_report', r.id, trim_scale(r.work_stopped_hours)||' saat durdu', r.report_date, c.owner_id, r.report_date + interval '3 days'
from ct_claims c join fin_change_events e on e.id = c.event_id
cross join lateral (select d.id, d.report_date, d.work_stopped_hours from daily_reports d where d.project_id = e.project_id and d.work_stopped_hours > 0 and d.report_date between c.started_on and coalesce(c.effects_end_on, c.started_on + 200) order by d.report_date limit 12) r
where c.org_id = pg_temp.o() on conflict do nothing;
insert into ct_evidence(id, org_id, event_id, kind, label, happened_on, created_by, created_at)
select pg_temp.i('ep'||c.event_id||x.n), pg_temp.o(), c.event_id, x.kind, x.label, c.started_on + x.d, c.owner_id, c.started_on + x.d + interval '1 day'
from ct_claims c join fin_change_events e on e.id = c.event_id
cross join lateral (values (1,'letter','Bildirim yazısı, elden teslim alındı',12),(2,'photo','Sahadan fotoğraflar, ortak klasör',2),(3,'programme','Olaydan önceki ve sonraki iş programı',20),(4,'cost','Maliyet dökümü ve faturalar',30),(5,'minutes','Saha toplantısı tutanağı',7)) x(n,kind,label,d)
where c.org_id = pg_temp.o() and (x.n > 1 or e.notice_date is not null) and (x.n in (1,3) or (hashtext(c.event_id::text||x.n) & 1) = 0) and c.started_on + x.d <= current_date
on conflict do nothing;

-- ───────────── Verbal instructions ─────────────
create temp table who(job text, client text, consultant text) on commit drop;
insert into who values
 ('20001','Sinan Erguvan, işveren temsilcisi','Berna Tokgözlü, müşavir şefi'),('20002','Faisal Al-Rubaie, işletme müdürü','Colin Marsh, baş müşavir mühendis'),
 ('20003','Turgay Selvili, kontrol amiri','Nesrin Akbulak, yapı denetim şefi'),('20004','Ruslan Gareev, yatırım müdürü','İlona Petrova, teknik müşavir'),
 ('20005','Sabah Al-Tai, idare mühendisi','Hugo Lindqvist, saha müşaviri'),('20006','Meltem Uçarlı, sağlık yatırımları koordinatörü','Cavit Ermişoğlu, müşavir şefi'),
 ('20007','Jonas Reuter, proje sorumlusu','Katrin Vogelmann, mimari müşavir'),('20008','Pavel Sorokin, işveren temsilcisi','Marten Dekker, mekanik müşavir'),
 ('20009','Gürbüz Tanışan, kontrol amiri','Oya Karadeli, yapı denetim şefi'),('20010','Dilşad Barzan, yatırım müdürü','Omar Haddad, saha müşaviri'),
 ('20011','Levent Oğuzer, kontrol amiri','Suna Yazgan, yapı denetim şefi');
create temp table says(n int, side text, place text, body text, cost boolean, late boolean) on commit drop;
insert into says values
 (1,'consultant','Zemin kat, C aksı','Bölme duvarını C aksından iki metre içeri alın.',true,false),
 (2,'client','Giriş holü','Asma tavan yüksekliğini 20 cm artırın, aydınlatma buna göre değişsin.',true,true),
 (3,'consultant','Bodrum','Drenaj borusunun çapını 200 mm yapın.',true,false),
 (4,'client','Çatı','Çatıya ikinci bir çıkış kapağı ekleyin.',true,false),
 (5,'consultant','Kolon başlıkları','Etriye aralığını başlıkta 8 cm''ye indirin.',true,false),
 (6,'client','Saha girişi','Servis yolunu doğu kapısına alın, batı kapısı kapatılacak.',false,true),
 (7,'consultant','Mekanik oda','Pompa kaidelerini 15 cm yükseltin.',true,false),
 (8,'consultant','2. kat','Kapı yönlerini dışa açılır yapın.',false,false),
 (9,'client','Cephe, kuzey','Numune paneli onaylanana kadar kuzey cephede montaj yapmayın.',false,true),
 (10,'consultant','Elektrik odası','Kablo tavasını ayrı hatta alın, zayıf akımla karışmasın.',true,false),
 (11,'client','Peyzaj','Otopark zeminini beton yerine kilit taşı yapın.',true,true),
 (12,'consultant','Temel','Grobetonu 5 cm kalınlaştırın.',true,false),
 (13,'consultant','Şaft','Yangın durdurucu harcı her katta tekrar edin.',true,false),
 (14,'client','Ofis bloğu','İki toplantı odasını birleştirin.',true,true),
 (15,'consultant','İstinat duvarı','Barbakan aralığını 2 metreye indirin.',true,false),
 (16,'client','Genel','Bu hafta sonu ziyaret var, gürültülü işleri durdurun.',false,true),
 (17,'consultant','Boru hattı','Kaynak filmi oranını yüzde 20''ye çıkarın.',true,true),
 (18,'consultant','Döşeme','Beton dökümünü geceye alın.',true,false),
 (19,'client','Teknik bina','Jeneratörü bir büyük güçte getirin.',true,true),
 (20,'consultant','Dış saha','Rögar kapaklarını ağır tip yapın.',true,false);
insert into ct_instructions(id, org_id, project_id, number, given_on, given_by, given_role, received_by, place, instruction, affects_cost, affects_time, confirmed_on, answered_on, answer_note, status, created_by, created_at)
select pg_temp.i('vi'||x.job||x.k), pg_temp.o(), pg_temp.p(x.job), 'VI-'||to_char(x.d,'YYYY')||'-'||lpad((row_number() over (partition by to_char(x.d,'YYYY') order by x.d, x.job))::text, 4, '0'), x.d, case s.side when 'client' then w.client else w.consultant end, s.side, r.who, s.place, s.body, s.cost, s.late,
  case when x.st in ('accepted','rejected') then x.d + 1 + x.k % 3 end, case when x.st in ('accepted','rejected') then x.d + 5 + x.k % 9 end,
  case x.st when 'accepted' then 'Yazıyla teyit ettiler.' when 'rejected' then 'Talimatı geri çektiler, iş yapılmadı.' end, x.st, r.who, x.d + time '17:40'
from (select p.job, k, (p.s + ((p.e - p.s) * k / 6.0)::int)::date d, case when (hashtext(p.job||k) & 7) = 0 then 'rejected' when (hashtext(p.job||k) & 7) = 1 then 'cancelled' else 'accepted' end st, (hashtext(p.job||'x'||k) & 1023) % 20 + 1 n
  from (values ('20010',date '2022-08-10',date '2025-04-20'),('20009','2023-05-04','2025-10-15'),('20002','2024-12-02','2026-11-20'),('20006','2025-01-20','2026-11-12'),('20004','2025-03-10','2026-11-05'),('20008','2025-04-14','2026-11-25'),('20001','2025-05-12','2026-11-18'),('20005','2025-06-09','2026-11-10'),('20003','2025-08-04','2026-11-16')) p(job,s,e) cross join generate_series(1,6) k) x
join says s on s.n = x.n join who w on w.job = x.job
cross join lateral (select case when x.job in ('20003','20005','20009') then pg_temp.w('ALT-SS1') else pg_temp.w('INS-SS1') end who) r
order by x.d on conflict (id) do nothing;
insert into ct_instructions(id, org_id, project_id, number, given_on, given_by, given_role, received_by, place, instruction, affects_cost, affects_time, confirmed_on, status, created_by, created_at)
select pg_temp.i('vn'||v.job||v.d), pg_temp.o(), pg_temp.p(v.job), 'VI-2026-'||lpad((c.n + row_number() over (order by v.d))::text, 4, '0'), v.d, case v.side when 'client' then w.client else w.consultant end, v.side, coalesce(pg_temp.w(v.own), pg_temp.w('INS-SS1')), v.place, v.body, v.cost, v.late, v.sent, case when v.sent is null then 'open' else 'sent' end, coalesce(pg_temp.w(v.own), pg_temp.w('INS-SS1')), v.d + time '16:20'
from (values
 ('20003',date '2026-12-08','client','ALT-SS1','Km 31+400','Menfezin taban kotunu 60 cm yükseltin, kalıbı buna göre çevirin.',true,true,null::date),
 ('20005','2026-12-21','consultant','ALT-SS1','P4 ayağı','Kazık başlığında ek donatı isteriz, dökümü yarına bırakın.',true,true,null),
 ('20007','2026-12-23','consultant','INS-SS1','14. kat, güney cephe','Cephe ankrajlarını 2 cm içeri alın.',true,false,null),
 ('20001','2026-12-22','client','INS-SS1','B blok, örnek daire','Mutfak tezgâhını 10 cm uzatın, bütün dairelerde böyle olacak.',true,false,null),
 ('20002','2026-12-21','consultant','INS-SS1','Türbin holü','Yağ soğutucu kaidesini doğuya döndürün.',true,false,'2026-12-22'),
 ('20004','2026-12-18','client','INS-SS1','Yemek katı','Kiracı ünitesine ikinci bir davlumbaz hattı bırakın.',true,false,'2026-12-19'),
 ('20006','2026-12-15','client','INS-SS1','Acil girişi','Ambulans saçağını iki araçlık yapın.',true,true,'2026-12-17'),
 ('20011','2026-12-14','client','INS-SS1','A3 blok temeli','Temel altına ilave 10 cm stabilize serin.',true,false,null)
) v(job,d,side,own,place,body,cost,late,sent) join who w on w.job = v.job
cross join (select count(*) n from ct_instructions where org_id = pg_temp.o() and number like 'VI-2026-%') c
order by v.d on conflict (id) do nothing;

-- ───────────── Papers that expire ─────────────
insert into ct_papers(id, org_id, kind, title, project_id, issuer, ref_no, person, issued_on, expires_on, remind_days, amount, currency, consequence, owner_id, created_by, created_at)
select pg_temp.i('pp'||v.n), pg_temp.o(), v.kind, v.title, pg_temp.p(v.job), v.issuer, v.ref, v.person, v.s, v.e, v.rd, v.amt, v.cur, v.cons, pg_temp.w(v.own), pg_temp.w(v.own), coalesce(v.s, date '2026-11-20') + interval '1 day'
from (values
 (1,'insurance','İnşaat tüm riskler sigortası','20001','Örnek Sigorta','ALR-25-1180',null,date '2025-03-01',date '2027-09-30',60,18400000::numeric,'TRY','Hasarı kendimiz öderiz, banka kredisi durur','MI-03'),
 (2,'insurance','Montaj tüm riskler sigortası','20002','Örnek Sigorta','MTR-24-0212',null,'2024-09-01','2027-12-31',60,2950000,'USD','Türbin montajı yapılamaz','MI-03'),
 (3,'insurance','İnşaat tüm riskler sigortası','20003','Körfez Örnek Sigorta','ALR-25-2044',null,'2025-06-01','2028-05-31',60,29600000,'TRY','Hakediş ödenmez','MI-03'),
 (4,'insurance','İnşaat tüm riskler sigortası','20006','Örnek Sigorta','ALR-24-3301',null,'2024-11-01','2027-11-30',60,33800000,'TRY','Hakediş ödenmez','MI-03'),
 (5,'insurance','Üçüncü şahıs sorumluluk sigortası',null,'Örnek Sigorta','UCS-26-0007',null,'2026-01-15','2027-01-15',45,4200000,'TRY','Komşu yapılardaki zararı kendimiz öderiz','MI-03'),
 (6,'insurance','İşveren sorumluluk sigortası',null,'Körfez Örnek Sigorta','ISV-26-0011',null,'2026-02-01','2027-02-01',45,6850000,'TRY','İş kazası tazminatı bize kalır','IK-MD'),
 (7,'insurance','İş makineleri kırılma sigortası',null,'Örnek Sigorta','MKN-26-0145',null,'2026-01-05','2027-01-05',30,9100000,'TRY','Vinç ve ekskavatör hasarı ödenmez','MAK-01'),
 (8,'insurance','Nakliyat abonman sigortası',null,'Körfez Örnek Sigorta','NAK-26-0032',null,'2026-01-01','2026-12-31',30,1750000,'TRY','Yoldaki malzeme sigortasız kalır','LJ-MD'),
 (9,'insurance','Şantiye sigortası (Kazan)','20004','Volga Örnek Sigorta','KZ-25-771',null,'2025-01-01','2026-12-28',30,412000,'EUR','İşveren sahaya girişi kapatır','RU-MD'),
 (10,'insurance','Mesleki sorumluluk sigortası (tasarım)',null,'Örnek Sigorta','MSS-26-0003',null,'2026-03-10','2027-03-10',45,1320000,'TRY','Kendi tasarımımızı işverene veremeyiz','MT-MD'),
 (11,'permit','Yapı ruhsatı','20001','İlçe belediyesi','2025/418',null,'2025-02-20','2030-02-20',180,null,null,'İnşaat mühürlenir','INS-PM1'),
 (12,'permit','Yapı ruhsatı','20006','İlçe belediyesi','2024/1190',null,'2024-10-22','2029-10-22',180,null,null,'İnşaat mühürlenir','INS-PM1'),
 (13,'permit','Yapı ruhsatı','20011','Büyükşehir belediyesi','2026/077',null,'2026-10-12','2031-10-12',180,null,null,'İnşaat mühürlenir','INS-PM1'),
 (14,'permit','Yapı izni (kule)','20007','Şehir yapı dairesi','BA-25-3391',null,'2025-08-18','2028-08-18',120,null,null,'Kaba inşaat durur','DE-MD'),
 (15,'permit','Yapı izni','20012','Şehir yapı dairesi','BA-26-1027',null,null,null,60,null,null,'Kazıya başlanamaz','DE-MD'),
 (16,'permit','Patlatma izni','20003','Valilik','PTL-2026-19','Km 40 taş ocağı','2026-01-02','2027-01-02',45,null,null,'Taş ocağı durur, dolgu malzemesi gelmez','ALT-PM1'),
 (17,'permit','Radyografi çalışma izni','20002','Radyasyon kurumu','RAD-24-55',null,'2025-01-10','2027-01-10',45,null,null,'Kaynak filmi çekilemez','KL-MD'),
 (18,'permit','Radyografi çalışma izni','20008','Bölge denetim kurumu','RT-25-118',null,'2025-06-20','2027-06-20',45,null,null,'Kaynak filmi çekilemez','KL-MD'),
 (19,'permit','Kule vinç kurulum izni','20007','Hava ulaştırma idaresi','LFB-26-40',null,'2026-02-01','2027-01-31',30,null,null,'Vinç çalışamaz','DE-MD'),
 (20,'permit','Yol kapama izni','20001','Ulaşım koordinasyon merkezi','UK-2026-3312','Kuzey cephe caddesi','2026-10-01','2026-12-21',15,null,null,'Beton pompası caddeye çıkamaz','INS-SS1'),
 (21,'permit','Nehir içi çalışma izni','20005','Su kaynakları idaresi','NHR-25-08',null,'2025-04-15','2027-04-15',60,null,null,'P4 ve P5 ayağında iş durur','ALT-PM1'),
 (22,'permit','Atık su deşarj izni','20003','İl çevre müdürlüğü','CVR-25-660','Km 18 beton santralı','2025-07-01','2027-07-01',60,null,null,'Beton santralı durur','ISG-MD'),
 (23,'permit','Gece çalışma izni','20006','Kaymakamlık','GCI-26-09',null,'2026-09-01','2027-02-28',20,null,null,'Gece beton dökülemez','INS-SS1'),
 (24,'permit','Kamp işletme izni','20002','Vilayet','KMP-24-31','1.200 kişilik kamp','2024-10-01','2027-10-01',90,null,null,'İşçiler kampta kalamaz','IQ-MD'),
 (25,'permit','Akaryakıt tankı izni','20005','Vilayet','YKT-26-04',null,'2026-02-10','2027-02-10',30,null,null,'Sahada yakıt depolanamaz','ALT-SS1'),
 (26,'licence','Yapı müteahhitliği yetki belgesi (A grubu)',null,'Çevre ve şehircilik müdürlüğü','A-0000000',null,'2022-06-15','2027-06-15',120,null,null,'İhaleye girilemez, ruhsat alınamaz','GMY-TIC'),
 (27,'licence','Kalite yönetim belgesi',null,'Belgelendirme kuruluşu','KYS-24-118',null,'2024-05-20','2027-05-20',90,185000,'TRY','İhale yeterlik puanı düşer','KL-MD'),
 (28,'licence','Çevre yönetim belgesi',null,'Belgelendirme kuruluşu','CYS-24-119',null,'2024-05-20','2027-05-20',90,165000,'TRY','İhale yeterlik puanı düşer','ISG-MD'),
 (29,'licence','İSG yönetim belgesi',null,'Belgelendirme kuruluşu','IGS-24-120',null,'2024-02-12','2027-02-12',90,175000,'TRY','Yurt dışı işlerde yeterlik düşer','ISG-MD'),
 (30,'licence','Yüklenici ruhsatı (Irak)',null,'Planlama bakanlığı','IQ-CTR-330',null,'2025-01-20','2027-01-20',60,42000,'USD','Yeni iş alınamaz, vize davetiyesi çıkmaz','IQ-MD'),
 (31,'licence','Yapı birliği üyeliği (Rusya)',null,'Bölge yapıcılar birliği','SRO-2211',null,'2025-03-01','2027-03-01',60,1900000,'RUB','Şantiyede iş yapılamaz','RU-MD'),
 (32,'licence','Meslek odası kaydı (Almanya)',null,'Zanaat odası','HWK-8841',null,'2025-07-10',null,30,null,null,'Fatura kesilemez','DE-MD'),
 (33,'licence','Telsiz ruhsatı','20003','Haberleşme kurumu','TLS-25-90','64 el telsizi','2025-08-01','2027-08-01',30,null,null,'Telsizler kapatılır','ALT-SS1'),
 (34,'power_of_attorney','Genel vekâletname',null,'Noter','2026/14022','Leyla Sungurlu','2026-01-08','2027-01-08',30,null,null,'Mahkemede temsil edilemeyiz','HK-MD'),
 (35,'power_of_attorney','Gümrük vekâletnamesi',null,'Noter','2025/38811','Seda Başaran','2025-12-30','2026-12-30',30,null,null,'Gümrükten mal çekilemez','LJ-02'),
 (36,'power_of_attorney','İhale vekâletnamesi',null,'Noter','2026/20711','Barış Celepoğlu','2026-05-04','2027-05-04',30,null,null,'Teklif verilemez','TK-MD'),
 (37,'power_of_attorney','Şube temsil yetkisi (Irak)',null,'Konsolosluk','KNS-26-12','Haydar Al-Ubeydi','2026-02-15','2027-02-15',45,null,null,'Banka ve resmi işler durur','IQ-MD'),
 (38,'power_of_attorney','Şube temsil yetkisi (Rusya)',null,'Noter','2025/9917','Aleksey Voronin','2025-11-20','2026-11-20',45,null,null,'Banka ve resmi işler durur','RU-MD'),
 (39,'registration','İmza sirküleri',null,'Noter','2026/14021',null,'2026-01-08','2029-01-08',60,null,null,'Banka talimatı ve sözleşme imzalanamaz','HK-01'),
 (40,'registration','Ticaret sicil kaydı (Almanya)',null,'Sicil mahkemesi','HRB-000000',null,'2025-06-01',null,30,null,null,null,'DE-MD'),
 (41,'registration','İhracatçı birliği üyeliği',null,'İhracatçılar birliği','IHR-26-501',null,'2026-01-20','2027-01-31',30,96000,'TRY','İhracat desteği alınamaz','LJ-02'),
 (42,'lease','Genel merkez kira sözleşmesi',null,'Mülk sahibi',null,null,'2022-07-01','2027-06-30',120,1450000,'TRY','Taşınma gerekir','GMY-KUR'),
 (43,'lease','Şantiye arazisi kirası','20003','Arazi sahibi',null,'Km 18 şantiye alanı','2025-06-01','2027-06-01',60,240000,'TRY','Şantiye taşınır','ALT-PM1'),
 (44,'lease','Mühendis lojmanı kirası','20007','Mülk sahibi',null,'12 daire','2025-09-01','2027-02-28',45,38400,'EUR','12 kişi evsiz kalır','DE-MD'),
 (45,'other','Hazır beton uygunluk belgesi','20003','Belgelendirme kuruluşu','HBU-26-14','Km 18 beton santralı','2026-01-25','2027-01-25',30,null,null,'Beton dökümü kabul edilmez','KL-01'),
 (46,'insurance','İnşaat tüm riskler sigortası','20009','Örnek Sigorta','ALR-23-0410',null,'2023-02-01','2025-12-31',60,8900000,'TRY',null,'MI-03')
) v(n,kind,title,job,issuer,ref,person,s,e,rd,amt,cur,cons,own)
on conflict (id) do nothing;
update ct_papers set status = 'cancelled', note = 'Geçici kabul yapıldı, sigorta kapandı.' where id = pg_temp.i('pp46') and status = 'active';

-- ───────────── Disputes ─────────────
insert into ct_cases(id, org_id, number, kind, our_side, other_party, subject, forum, file_no, project_id, event_id, opened_on, amount, currency, risk, provision, lawyer, owner_id, next_on, next_what, status, result, closed_on, created_by, created_at)
select pg_temp.i('dv'||v.n), pg_temp.o(), 'DV-'||to_char(v.d,'YYYY')||'-'||lpad((row_number() over (partition by to_char(v.d,'YYYY') order by v.d))::text, 3, '0'), v.kind, v.side, v.party, v.subj, v.forum, v.fno, pg_temp.p(v.job), (select id from fin_change_events e where e.project_id = pg_temp.p(v.job) and e.number = v.ev), v.d, v.amt, v.cur, v.risk, v.prov, v.law, pg_temp.w(v.own), v.nx, v.what, v.st, v.res, v.fin, pg_temp.w(v.own), v.d + interval '1 day'
from (values
 (1,'labour','respondent','12 eski işçi','Fazla mesai ve hafta tatili alacağı','İş mahkemesi','2024/612 E.','20010',null,date '2024-03-18',2850000::numeric,'TRY','medium',1900000::numeric,'Batuhan Ilıcak','HK-01',null::date,null,'settled','Bilirkişi raporundan sonra 1,9 milyon TL ile anlaşıldı.',date '2025-05-22'),
 (2,'lawsuit','respondent','Komşu parsel maliki','Kazı sırasında duvarda çatlak, tazminat','Asliye hukuk mahkemesi','2025/1044 E.','20001',null,'2025-07-09',6400000,'TRY','medium',3000000,'Batuhan Ilıcak','HK-01','2027-01-19','İkinci bilirkişi raporuna itiraz','open',null,null),
 (3,'enforcement','claimant','Kuzeyhan Kalıp (demo)','Fazla ödenen avansın geri alınması','İcra dairesi','2025/20817','20006',null,'2025-09-30',4150000,'TRY','low',null,'Batuhan Ilıcak','HK-01','2027-01-08','Haciz talebi için son gün','open',null,null),
 (4,'board','claimant','Anadolu Yol Yatırım İdaresi (demo)','Yer teslimi gecikmesinde bekleme bedeli','Yüksek fen kurulu','2026-118','20003','CE-0003','2026-10-05',96500000,'TRY','medium',null,'Leyla Sungurlu','HK-MD','2026-12-29','Kurulun istediği makine saat dökümünü ver','open',null,null),
 (5,'arbitration','claimant','Ninova Altyapı İdaresi (demo)','Geç ödenen hakedişlerin faizi','Uyuşmazlık kurulu (DAB)','DAB-26-03','20005','CE-0003','2026-10-12',1860000,'USD','low',null,'Leyla Sungurlu','HK-MD','2027-01-22','Kurul duruşması','open',null,null),
 (6,'tax','respondent','Vergi dairesi','2023 KDV iadesinde reddedilen faturalar','Vergi mahkemesi','2026/331 E.',null,null,'2026-02-17',11200000,'TRY','high',5600000,'Leyla Sungurlu','HK-MD','2027-02-11','Duruşma','open',null,null),
 (7,'labour','respondent','İş kazası geçiren işçinin ailesi','Maddi ve manevi tazminat','İş mahkemesi','2025/2290 E.','20002',null,'2025-11-04',14500000,'TRY','high',null,'Leyla Sungurlu','HK-MD','2027-01-14','Kusur raporu bekleniyor, duruşma','open',null,null),
 (8,'mediation','respondent','Ege Cephe Sistemleri (demo)','Kesilen geç teslim cezasının iadesi','Arabuluculuk bürosu','2026/55410','20006',null,'2026-11-26',3700000,'TRY','medium',null,'Batuhan Ilıcak','HK-01','2026-12-30','Son arabuluculuk görüşmesi','open',null,null),
 (9,'lawsuit','claimant','Volga Beton (demo)','Ayıplı betonun kırım ve yeniden yapım bedeli','Ticaret mahkemesi (Kazan)','A65-2211/25','20004',null,'2025-08-20',385000,'EUR','low',null,'Leyla Sungurlu','HK-MD',null,null,'won','Bedelin tamamı kabul edildi, tahsil edildi.','2026-06-11'),
 (10,'enforcement','respondent','Demir tedarikçisi','Fatura farkı için icra takibi','İcra dairesi','2023/8841','20009',null,'2023-11-07',2300000,'TRY','low',null,'Batuhan Ilıcak','HK-01',null,null,'closed','İtiraz üzerine takip durdu, dosya kapandı.','2024-02-28'),
 (11,'labour','respondent','4 eski şoför','Kıdem ve ihbar tazminatı','İş mahkemesi','2026/780 E.',null,null,'2026-05-28',960000,'TRY','medium',480000,'Batuhan Ilıcak','HK-01','2027-02-04','Tanık dinlenmesi','open',null,null),
 (12,'lawsuit','respondent','Eski kiracı','Depozito ve tadilat bedeli iadesi','Sulh hukuk mahkemesi','2024/1905 E.',null,null,'2024-09-16',420000,'TRY','medium',300000,'Batuhan Ilıcak','HK-01',null,null,'lost','300 bin TL ödendi.','2025-12-03')
) v(n,kind,side,party,subj,forum,fno,job,ev,d,amt,cur,risk,prov,law,own,nx,what,st,res,fin)
order by v.d on conflict (id) do nothing;
insert into ct_case_steps(id, org_id, case_id, kind, happened_on, body, created_by, created_at)
select pg_temp.i('ds'||v.n||v.d), pg_temp.o(), c.id, v.kind, v.d, v.body, c.owner_id, v.d + interval '18 hours'
from (values
 (1,'filing',date '2024-04-10','Cevap dilekçesi verildi, puantajlar eklendi.'),(1,'expert','2025-02-14','Bilirkişi 2,1 milyon TL hesapladı.'),(1,'payment','2025-05-22','Anlaşma tutarı ödendi.'),
 (2,'filing','2025-08-01','Cevap dilekçesi ve kazı öncesi fotoğraflar verildi.'),(2,'hearing','2025-12-16','Keşif kararı alındı.'),(2,'expert','2026-10-20','İlk rapor: kusurun yüzde 40''ı bizde.'),
 (3,'filing','2025-10-14','Ödeme emri tebliğ edildi, itiraz gelmedi.'),(3,'payment','2026-04-06','750 bin TL tahsil edildi.'),
 (4,'filing','2026-10-05','Başvuru dosyası teslim edildi.'),(4,'note','2026-12-04','Kurul makine saatlerinin günlük dökümünü istedi.'),
 (5,'filing','2026-10-12','Başvuru yapıldı, kurul üyeleri kabul etti.'),(5,'filing','2026-11-23','Banka yazıları ve gecikme tablosu verildi.'),
 (6,'filing','2026-03-16','Dava dilekçesi verildi.'),(6,'hearing','2026-09-24','İki faturanın aslı istendi.'),
 (7,'filing','2025-12-02','Cevap dilekçesi, eğitim ve KKD kayıtları verildi.'),(7,'expert','2026-07-08','Kusur bilirkişisi atandı.'),
 (8,'note','2026-12-09','İlk görüşme: karşı taraf cezanın yarısını istiyor.'),
 (9,'expert','2026-01-22','Karot sonuçları bizi doğruladı.'),(9,'decision','2026-06-11','Dava kabul edildi.'),
 (10,'filing','2023-11-13','Takibe itiraz edildi.'),(11,'filing','2026-06-22','Cevap dilekçesi verildi.'),(11,'hearing','2026-11-05','Tanık listesi istendi.'),
 (12,'expert','2025-06-19','Bilirkişi tadilat bedelini 300 bin TL buldu.'),(12,'decision','2025-12-03','Davanın kısmen kabulüne karar verildi.')
) v(n,kind,d,body) join ct_cases c on c.id = pg_temp.i('dv'||v.n)
on conflict (id) do nothing;
commit;
