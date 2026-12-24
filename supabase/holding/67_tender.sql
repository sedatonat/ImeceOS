-- Tender and estimating (0141): files of the 20 known tenders, 28 bids lost and 9 not entered since 2022, five priced bills.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Run after 66; running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('td67:'||k),2))::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.t(p text) returns uuid language sql stable as $$ select id from crm_tenders where title = p and org_id = pg_temp.o() order by created_at limit 1 $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('TK-MD'), pg_temp.w('TK-01'), pg_temp.w('TK-02'))
where a.org_id = pg_temp.o() and a.code = 'tender_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

-- ───────────── Bids lost and not entered ─────────────
create temp table old(title text, client text, stage text, amount numeric, cur text, due date, kind text, work text, country text, place text, lead text, scores text, bidders int, rank int, winner text, win numeric, reason text, said text, lesson text) on commit drop;
insert into old values
('Şehir Parkı ve Yeraltı Otoparkı, Eskişehir','Porsuk Kent İdaresi (demo)','lost',320e6,'TRY','2022-08-15','public','building','TR','Eskişehir','TK-01','44334443',7,3,'Ada Yapı (demo)',291e6,'price','Fiyat: kazananın %10 üzerinde','İksa için tek teklif almıştık. Büyük kalemlerde en az üç teklif istenmeli.'),
('Lise Yerleşkesi, Kayseri','Erciyes Eğitim İdaresi (demo)','lost',210e6,'TRY','2022-10-12','public','building','TR','Kayseri','TK-02','44234431',11,5,'Bozok İnşaat (demo)',171e6,'price','Fiyat: 11 katılımcı arasında beşinci','Küçük okul işlerinde yerel firmalarla fiyatta yarışamıyoruz.'),
('Depo ve Antrepo, Samara','Volga Depoculuk (demo)','lost',18e6,'EUR','2022-11-20','invited','industrial','RU','Samara','TK-01','33323433',4,null,null,null,'terms','Avanssız ve sınırsız gecikme cezalı sözleşmeyi kabul etmedik',null),
('İçme Suyu Arıtma, Diyarbakır','Dicle Su İdaresi (demo)','lost',640e6,'TRY','2023-02-10','public','infrastructure','TR','Diyarbakır','TK-MD','44344442',6,2,'Fırat Altyapı (demo)',622e6,'price','Fiyat: %3 farkla ikinci','Pompa grubunun son teklifi teklif gününden sonra geldi; %4 daha ucuzdu.'),
('Ofis Binası, Frankfurt','Taunus Büro Demo GmbH','lost',42e6,'EUR','2023-03-22','private','building','DE','Frankfurt','TK-02','44333232',5,null,null,null,'qualification','Almanya referansımız yeterli bulunmadı','İlk işte yerel bir ortakla girmek daha doğru.'),
('Çevre Yolu 2. Kesim, Adana','Çukurova Yol İdaresi (demo)','lost',1850e6,'TRY','2023-05-16','public','infrastructure','TR','Adana','TK-MD','43333441',9,4,'Seyhan Yol (demo)',1610e6,'price','Fiyat: dolgu malzemesi ocağı uzaktı','Ocak yeri görülmeden dolgu fiyatı verilmemeli.'),
('Güneş Santrali 80 MW, Necef','Fırat Enerji Kurumu (demo)','lost',61e6,'USD','2023-07-05','public','energy','IQ','Necef','TK-01','22333332',5,null,'Doğu Solar (demo)',null,'finance','İstenen satıcı kredisini bulamadık',null),
('Alışveriş Merkezi Yenileme, Ufa','Ural Perakende (demo)','lost',27e6,'EUR','2023-09-18','private','building','RU','Ufa','TK-02','44333443',4,2,'Kama Stroy (demo)',25.9e6,'price','Fiyat: %4 farkla ikinci','Gece çalışması payını iki kez koymuşuz.'),
('Hastane Ek Binası, Samsun','Karadeniz Sağlık Yatırımları (demo)','lost',980e6,'TRY','2023-11-08','public','building','TR','Samsun','TK-MD','44344442',8,3,'Yeşilırmak Yapı (demo)',905e6,'price','Fiyat: mekanik taşeronun teklifi yüksekti',null),
('Köprülü Kavşak, Bursa','Marmara Yol İdaresi (demo)','lost',760e6,'TRY','2024-01-17','public','infrastructure','TR','Bursa','TK-01','44344442',7,2,'Uludağ Altyapı (demo)',741e6,'price','Fiyat: %3 farkla ikinci','İzmir viyadüğündeki kalıp takımını hesaba katmamışız.'),
('Organize Sanayi Altyapısı, Konya','Ova Sanayi Bölgesi (demo)','lost',540e6,'TRY','2024-02-28','invited','infrastructure','TR','Konya','TK-02','43344442',5,3,'Ova Yol (demo)',498e6,'price','Fiyat',null),
('Gübre Fabrikası, Basra','Körfez Kimya (demo)','lost',155e6,'USD','2024-04-11','invited','industrial','IQ','Basra','TK-MD','32333342',4,null,'Hazar EPC (demo)',null,'finance','%15 performans mektubunu veremedik','Büyük EPC işlerinde banka limiti karar toplantısında sorulmalı.'),
('Konut Projesi 420 Daire, Erbil','Dilan Konut (demo)','lost',48e6,'USD','2024-06-20','private','building','IQ','Erbil','TK-01','22334443',3,null,null,null,'terms','Ödemenin yarısı daire ile yapılacaktı',null),
('Rıhtım Onarımı, Mersin','Toros Liman İşletmesi (demo)','lost',1150e6,'TRY','2024-07-30','private','marine','TR','Mersin','TK-02','44222221',6,4,'Akça Deniz (demo)',930e6,'price','Fiyat: deniz ekipmanı kiralıktı','Deniz ekipmanı olmadan liman işinde %20 geride başlıyoruz.'),
('Üniversite Hastanesi, Bağdat','Dicle Sağlık Kurumu (demo)','lost',185e6,'USD','2024-09-26','public','building','IQ','Bağdat','TK-MD','33344442',5,3,'Rafidain Build (demo)',171e6,'price','Fiyat',null),
('Trafo Merkezi, Leipzig','Sachsen Netz Demo GmbH','lost',36e6,'EUR','2024-11-14','public','energy','DE','Leipzig','TK-01','55333132',6,null,null,null,'qualification','Yerel şebeke belgesi eksikti','Almanya enerji işlerinde ön yeterlik listesi teklif hazırlığından önce istenmeli.'),
('Metro İstasyonu, Ankara','Başkent Ulaşım İdaresi (demo)','lost',3900e6,'TRY','2025-01-21','public','infrastructure','TR','Ankara','TK-MD','44344442',6,2,'Anka Metro (demo)',3790e6,'price','Fiyat: %3 farkla ikinci','Genel gideri %12 aldık; hastane işiyle ortak merkez kullanılsa %9 olurdu.'),
('Veri Merkezi Kabuk İşleri, Hamburg','Elbe Daten Demo GmbH','lost',58e6,'EUR','2025-03-12','invited','building','DE','Hamburg','TK-02','54333332',4,3,'Nordbau Demo GmbH',51.5e6,'price','Fiyat: yerel işçilik ücretleri düşük girilmişti, sonra payla dengelendi',null),
('Rafineri Bakım Duruşu, Samara','Orta Volga Rafineri (demo)','lost',29e6,'USD','2025-04-24','invited','industrial','RU','Samara','TK-01','43323433',3,null,null,null,'time','45 günlük süreye ekip yetiştiremedik',null),
('Baraj Gövde Dolgusu, Duhok','Zagros Su İdaresi (demo)','lost',92e6,'USD','2025-06-17','public','infrastructure','IQ','Duhok','TK-MD','33344433',5,2,'Zap Altyapı (demo)',90.1e6,'price','Fiyat: %2 farkla ikinci','Son gün indirimi için yönetime ulaşamadık; teklif günü yetkili hazır olmalı.'),
('Okul Paketi 12 Okul, Hatay','Güney Eğitim Yapıları (demo)','lost',2100e6,'TRY','2025-08-05','public','building','TR','Hatay','TK-02','44234441',14,5,'Amanos Yapı (demo)',1690e6,'price','Fiyat: 14 katılımcı',null),
('Soğuk Hava Deposu, Duisburg','Rhein Frische Demo GmbH','lost',31e6,'EUR','2025-09-30','private','industrial','DE','Duisburg','TK-01','54343433',3,2,'Ruhr Bau Demo GmbH',30.2e6,'price','Fiyat: %3 farkla ikinci',null),
('Rüzgâr Santrali Altyapısı, Çanakkale','Kuzey Ege Enerji (demo)','lost',870e6,'TRY','2025-11-19','invited','energy','TR','Çanakkale','TK-02','44334442',6,3,'Ege Rüzgâr Yapı (demo)',795e6,'price','Fiyat',null),
('Şehir Stadyumu, Kazan','Volga Spor İdaresi (demo)','lost',96e6,'EUR','2026-01-28','public','building','RU','Kazan','TK-MD','33333342',4,null,null,null,'client','İdare ihaleyi iptal etti',null),
('Demiryolu Altyapısı 40 km, Sivas','Orta Anadolu Raylı Sistem İdaresi (demo)','lost',5200e6,'TRY','2026-03-11','public','infrastructure','TR','Sivas','TK-MD','44344442',8,2,'Kızılırmak Ray (demo)',5040e6,'price','Fiyat: %3 farkla ikinci','Taşeron tekliflerinin üçte biri son hafta geldi, risk payı bu yüzden yüksek kaldı.'),
('Kongre Merkezi, Bağdat','Dicle Fuar Kurumu (demo)','lost',118e6,'USD','2026-07-14','public','building','IQ','Bağdat','TK-01','33334442',4,3,'Rafidain Build (demo)',104e6,'price','Fiyat',null),
('Lojistik Üssü, Gebze','Körfez Lojistik Yatırımları (demo)','lost',2650e6,'TRY','2026-09-09','private','building','TR','Kocaeli','TK-02','44344443',5,2,'Marmara Çelik Yapı (demo)',2560e6,'price','Fiyat: %4 farkla ikinci','Çelik fiyatı üç ay önceki siparişten alınmış; güncel teklif %5 ucuzdu.'),
('Atık Yakma Tesisi, Köln','Rhein Umwelt Demo GmbH','lost',132e6,'EUR','2026-10-21','public','industrial','DE','Köln','TK-MD','54323232',5,null,null,null,'qualification','Benzer iş belgesi istenen büyüklükte değildi',null),
('Altın Madeni Altyapısı, Erzincan','Munzur Madencilik (demo)','declined',1400e6,'TRY','2022-12-05','private','industrial','TR','Erzincan','TK-MD','32323212',null,null,null,null,null,'Çevre izni belirsiz, iş başlamadan durabilir',null),
('Tünel Makineli Metro Hattı, Bursa','Marmara Ulaşım İdaresi (demo)','declined',6900e6,'TRY','2023-06-20','public','infrastructure','TR','Bursa','TK-MD','44231121',null,null,null,null,null,'Tünel açma makinemiz ve ekibimiz yok',null),
('Petrol Depolama Tankları, Kerkük','Kuzey Petrol İşletmesi (demo)','declined',74e6,'USD','2023-10-11','public','energy','IQ','Kerkük','TK-01','12322322',null,null,null,null,null,'Ödeme ve güvenlik riski birlikte yüksek',null),
('Otel ve Marina, Muğla','Gökova Turizm (demo)','declined',1250e6,'TRY','2024-05-15','private','marine','TR','Muğla','TK-02','21322332',null,null,null,null,null,'İşverenin kredisi onaylanmamıştı',null),
('Kule 62 Kat, Moskova','Neva Kuleleri (demo)','declined',310e6,'EUR','2024-10-22','private','building','RU','Moskova','TK-MD','33221322',null,null,null,null,null,'Kule ekibimiz Frankfurt işine ayrılmıştı',null),
('Santral Yardımcı Yapıları, Mersin','Akdeniz Enerji Yatırımları (demo)','declined',240e6,'USD','2025-02-18','invited','energy','TR','Mersin','TK-01','44323122',null,null,null,null,null,'İstenen kalite belgesi bir yılda alınamaz',null),
('Hızlı Tren Viyadükleri, Eskişehir','Orta Anadolu Raylı Sistem İdaresi (demo)','declined',8400e6,'TRY','2025-10-08','public','infrastructure','TR','Eskişehir','TK-MD','44321431',null,null,null,null,null,'Kalıp ve ekip iki viyadük işinde dolu',null),
('Deniz Deşarj Hattı, İskenderun','Güney Su İdaresi (demo)','declined',690e6,'TRY','2026-02-25','public','marine','TR','Hatay','TK-02','44222121',null,null,null,null,null,'Deniz altı ekibimiz yok',null),
('Çimento Fabrikası Büyütme, Elazığ','Harput Çimento (demo)','declined',1980e6,'TRY','2026-08-19','invited','industrial','TR','Elazığ','TK-01','33212332',null,null,null,null,null,'Sabit fiyat isteniyor, fiyat artışı yok',null);

insert into crm_tenders(id, org_id, title, client, stage, amount, currency, probability, due_date, lost_reason, created_by, created_at)
select pg_temp.i('t'||title), pg_temp.o(), title, client, stage, amount, cur, 0, due, case when stage = 'lost' then said end, pg_temp.w(lead), due - 45 + time '07:30' from old on conflict (id) do nothing;

create function pg_temp.sc(s text) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, substr(s, n::int, 1)::int) filter (where n <= length(s)), '{}') from unnest(array['payer','funds','margin','terms','capacity','experience','ground','rivals']) with ordinality x(k, n) $$;
insert into td_files(tender_id, org_id, kind, work_type, country, place, lead_id, docs_on, visit_on, questions_by, valid_until, scores, decision, decided_by, decided_on, decision_note, result_on, reason, bidders, our_rank, winner, winner_amount, lesson, updated_by, updated_at)
select pg_temp.i('t'||o.title), pg_temp.o(), o.kind, o.work, o.country, o.place, pg_temp.w(o.lead), o.due - 45, o.due - 30, o.due - 14, case when o.stage = 'lost' then o.due + 120 end, pg_temp.sc(o.scores), case when o.stage = 'lost' then 'go' else 'no_go' end, pg_temp.w('GMY-TIC'),
  o.due - 38, case when o.stage = 'declined' then o.said end, case when o.stage = 'lost' then o.due + 21 end, o.reason, o.bidders, o.rank, o.winner, o.win, o.lesson, pg_temp.w(o.lead), o.due + 21 + time '08:00'
from old o on conflict (tender_id) do nothing;

-- ───────────── The 20 known tenders ─────────────
insert into td_files(tender_id, org_id, kind, work_type, country, place, lead_id, docs_on, visit_on, questions_by, opens_on, valid_until, starts_on, duration_days, bond_amount, scores, decision, decided_by, decided_on, decision_note, labour_rate, overhead_pct, risk_pct, profit_pct,
  result_on, reason, bidders, our_rank, winner, winner_amount, lesson, project_id, handed_over_on, handed_over_by, updated_by, updated_at)
select pg_temp.t(v.title), pg_temp.o(), v.kind, v.work, v.country, v.place, pg_temp.w(v.lead), v.docs::date, v.visit::date, v.q::date, v.op::date, v.val::date, v.st::date, v.days, v.bond, pg_temp.sc(v.scores), v.dec, case when v.dec <> 'open' then pg_temp.w('GMY-TIC') end, v.decon::date, v.why, v.rate, v.oh, v.risk, v.profit,
  v.res::date, v.reason, v.bidders, v.rank, v.winner, v.win, v.lesson, (select id from projects where job_no = v.job and org_id = pg_temp.o()), v.hand::date, case when v.hand is not null then pg_temp.w('TK-MD') end, pg_temp.w(v.lead), coalesce(v.hand, v.res, v.decon, '2026-12-18')::date + time '09:10'
from (values
  ('Metro depo sahası','public','infrastructure','TR','İstanbul','TK-MD','2026-11-30','2026-12-16','2027-01-06','2027-01-20','2027-05-20','2027-05-03',900,72e6,'44344432','go','2026-12-07','Atölye ve saha işi bize uygun; ray işi taşerona verilecek.',310,9.5,2.5,8,null,null,null::int,null::int,null,null::numeric,null,null,null),
  ('Liman genişletme','invited','marine','TR','Mersin','TK-01','2026-12-08','2027-01-07','2027-01-15','2027-02-05','2027-06-05','2027-06-01',1080,114e6,'44333233','go','2026-12-15','Deniz ekipmanı için ortak aranıyor; ortak bulunmazsa karar yeniden açılacak.',310,9,4,9,null,null,null,null,null,null,null,null,null),
  ('Veri merkezi inşaatı','private','building','DE','Düsseldorf','TK-02','2026-12-14','2027-01-19','2027-02-10',null,null,'2027-06-01',720,null,'54343','open',null,null,null,0,0,0,null,null,null,null,null,null,null,null,null),
  ('Konut kentsel dönüşüm','private','building','TR','Bursa','TK-02','2026-12-17',null,'2027-03-05',null,null,'2027-07-01',660,null,'','open',null,null,null,0,0,0,null,null,null,null,null,null,null,null,null),
  ('Atık su arıtma tesisi','public','infrastructure','TR','Mersin','TK-01','2026-09-14','2026-09-30','2026-10-26','2026-11-17','2027-01-14','2027-04-01',840,3.6e6,'44444443','go','2026-09-21','Benzer iki tesis yaptık, ekip nisanda boşalıyor.',9.2,9,2,8.5,null,null,null,null,null,null,null,null,null),
  ('Üniversite kampüsü','invited','building','IQ','Süleymaniye','TK-MD','2026-09-01','2026-09-22','2026-10-12','2026-11-05','2027-03-01','2027-04-15',960,4.2e6,'34344443','go','2026-09-08','Erbil ekibi hazır; ödeme akreditifle.',9.2,8.5,3,9,null,null,null,null,null,null,null,null,null),
  ('Havalimanı terminali','public','building','RU','Kama','TK-MD','2026-04-20','2026-05-06','2026-06-01','2026-06-17','2026-10-15',null,null,5.2e6,'44333342','go','2026-04-28','Büyük referans olur.',null,0,0,0,'2026-07-08','price',6,3,'Kama Stroy (demo)',243e6,'Cephe ve bagaj sistemi fiyatın yarısıydı; ikisinde de tek teklifle girdik.',null,null),
  ('Sanayi tesisi EPC','negotiated','industrial','RU','Volgograd','TK-01','2026-02-25','2026-03-10','2026-04-02',null,'2026-08-20',null,null,null,'32333333','go','2026-03-04','İşverenle önceki iş ilişkimiz iyi.',null,0,0,0,'2026-05-12','finance',3,null,null,null,'Satıcı kredisi şartı ilk gün belliydi; karar toplantısında sorulmadı.',null,null),
  ('Doğalgaz Çevrim Santrali 840 MW, Basra','public','energy','IQ','Basra','TK-MD','2024-03-04','2024-03-26','2024-05-13','2024-06-05','2024-10-03','2024-09-01',1200,18.6e6,'34444443','go','2024-03-12','Santral tecrübemiz ve yerel ekibimiz var.',null,0,0,0,'2024-07-10',null,4,1,null,null,null,'20002','2024-08-05'),
  ('Otoyol Kesimi 62 km, Konya','public','infrastructure','TR','Konya','TK-MD','2024-12-09','2025-01-08','2025-02-12','2025-03-05','2025-07-03','2025-06-01',1095,204e6,'44444442','go','2024-12-16','Makine parkı uygun, ocaklar yakın.',285,8,2.5,7.5,'2025-04-02',null,7,1,null,null,'Ocak anlaşması tekliften önce yapıldığı için fiyatı düşürebildik.','20003','2025-05-05'),
  ('Nehir Köprüsü ve Bağlantı Yolları, Musul','public','infrastructure','IQ','Musul','TK-01','2024-10-07','2024-10-29','2024-12-09','2025-01-03','2025-05-01','2025-04-01',940,2.9e6,'33344443','go','2024-10-15','Köprü ekibi İzmir işinden geçecek.',null,0,0,0,'2025-02-06',null,5,1,null,null,null,'20005','2025-03-10'),
  ('600 Yataklı Hastane, Ankara','public','building','TR','Ankara','TK-MD','2024-05-06','2024-05-28','2024-07-10','2024-08-05','2024-12-03','2024-11-01',1125,225e6,'44443442','go','2024-05-14','Sağlık yapılarında referans için önemli.',null,0,0,0,'2024-09-12',null,6,1,null,null,null,'20006','2024-10-14'),
  ('Konut ve Ofis Kulesi, Frankfurt','invited','building','DE','Frankfurt','TK-MD','2025-03-03','2025-03-25','2025-05-12','2025-06-04','2025-10-01','2025-09-01',1215,6.3e6,'55443343','go','2025-03-11','Yerel ortakla girildi.',null,0,0,0,'2025-07-09',null,4,1,null,null,'Yerel ortak, yeterlik sorununu tek başına çözdü.','20007','2025-08-11'),
  ('Kombine Çevrim Santrali 450 MW, Samara','negotiated','energy','RU','Samara','TK-01','2024-08-05','2024-08-27','2024-10-14',null,'2025-03-03','2025-02-01',1095,11.4e6,'44444443','go','2024-08-13',null,null,0,0,0,'2024-12-04',null,3,1,null,null,null,'20008','2025-01-13'),
  ('Viyadük ve Kavşak İşleri, İzmir','public','infrastructure','TR','İzmir','TK-MD','2022-08-08','2022-08-30','2022-10-12','2022-11-05','2023-03-03','2023-02-01',1065,57e6,'44344442','go','2022-08-16',null,null,0,0,0,'2022-12-07',null,8,1,null,null,'Hazır kalıp takımı fiyatın %6 düşmesini sağladı.','20009','2023-01-09'),
  ('Sosyal Konut 1200 Daire, Gaziantep','public','building','TR','Gaziantep','TK-02','2026-05-11','2026-06-02','2026-07-13','2026-08-05','2026-12-01','2026-11-01',880,93e6,'44344442','go','2026-05-19','Tünel kalıp ekibi boşta.',null,0,0,0,'2026-09-10',null,9,1,null,null,null,'20011','2026-10-15'),
  ('Lojistik Merkezi ve Yolları, Duisburg','private','building','DE','Duisburg','TK-MD','2026-08-10','2026-09-01','2026-10-12',null,'2027-02-01','2027-02-01',755,1.9e6,'54444433','go','2026-08-18','Frankfurt ekibinden destek alınacak.',null,0,0,0,'2026-11-26',null,4,1,null,null,null,null,null),
  ('İmece Bahçe Konutları, İstanbul','private','building','TR','İstanbul','TK-MD','2024-08-26','2024-09-10','2024-10-21',null,'2025-03-01','2025-03-01',945,null,'54444443','go','2024-09-03',null,null,0,0,0,'2024-12-20',null,3,1,null,null,null,'20001','2025-01-27'),
  ('İmece Park AVM, Kazan','private','building','RU','Kazan','TK-01','2024-07-01','2024-07-23','2024-09-09',null,'2025-02-01','2025-01-01',910,4.4e6,'44443443','go','2024-07-09',null,null,0,0,0,'2024-11-01',null,4,1,null,null,null,'20004','2024-12-02'),
  ('İmece Meydan AVM, Erbil','private','building','IQ','Erbil','TK-MD','2022-01-10','2022-01-15','2022-01-20',null,'2022-06-01','2022-05-01',1150,null,'43444443','go','2022-01-12',null,null,0,0,0,'2022-03-02',null,3,1,null,null,null,'20010','2022-04-04')
) v(title, kind, work, country, place, lead, docs, visit, q, op, val, st, days, bond, scores, dec, decon, why, rate, oh, risk, profit, res, reason, bidders, rank, winner, win, lesson, job, hand)
where pg_temp.t(v.title) is not null on conflict (tender_id) do nothing;

-- ───────────── What must be ready ─────────────
insert into td_tasks(id, org_id, tender_id, kind, title, due_on, owner_id, paper_id, status, done_on, note, sort, created_by, created_at)
select pg_temp.i('k'||t.id||v.n), pg_temp.o(), t.id, v.kind, v.title, t.due_date - v.before, pg_temp.w(v.who), (select p.id from ct_papers p where p.org_id = pg_temp.o() and p.title = v.paper order by p.expires_on limit 1), v.st, case when v.st = 'done' then least(t.due_date - v.before - 2, date '2026-12-23' - v.n % 6) end, v.note, v.n, pg_temp.w('TK-MD'), t.due_date - 40 + time '08:20'
from (values
  ('Metro depo sahası',1,'visit','Yer görme ve fotoğraflar',35,'TK-01',null,'done','Zemin suyu yüksek, foto 1–42 dosyada'), ('Metro depo sahası',2,'price','Çelik konstrüksiyon teklifleri (3 firma)',30,'SA-01',null,'done',null), ('Metro depo sahası',3,'price','Ray ve makas teklifleri (3 firma)',29,'SA-02',null,'open','İki firma süre istedi'),
  ('Metro depo sahası',4,'paper','Benzer iş bitirme belgesi',20,'TK-02',null,'done',null), ('Metro depo sahası',5,'paper','İhale vekâletnamesi',10,'HK-01','İhale vekâletnamesi','done',null), ('Metro depo sahası',6,'paper','Yetkili kişinin genel vekâletnamesi',10,'HK-01','Genel vekâletname','open',null),
  ('Metro depo sahası',7,'paper','Kalite ve çevre belgeleri',12,'KL-01','Kalite yönetim belgesi','done',null), ('Metro depo sahası',8,'paper','Vergi borcu yoktur yazısı',5,'MI-01',null,'open','10 günden eski olamaz'), ('Metro depo sahası',9,'paper','SGK borcu yoktur yazısı',5,'MI-02',null,'open',null), ('Metro depo sahası',10,'method','Yöntem bildirimi',9,'PL-01',null,'open',null),
  ('Metro depo sahası',11,'method','Teklif iş programı',9,'PL-02',null,'open',null), ('Metro depo sahası',12,'price','Fiyatın yönetimce gözden geçirilmesi',4,'GMY-TIC',null,'open',null), ('Metro depo sahası',13,'bond','Geçici teminat mektubu 72 milyon TRY',4,'MT-01',null,'open',null), ('Metro depo sahası',14,'other','Dosyanın ikinci kişi tarafından kontrolü',1,'TK-02',null,'open',null),
  ('Liman genişletme',1,'visit','Yer görme, dalgıçla dip taraması',29,'TK-01',null,'open',null), ('Liman genişletme',2,'price','Tarama gemisi kira teklifi',21,'SA-03',null,'open',null), ('Liman genişletme',3,'other','Deniz işleri ortağı ile ön protokol',24,'GMY-TIC',null,'open','İki firma ile görüşülüyor'), ('Liman genişletme',4,'paper','İhale vekâletnamesi',10,'HK-01','İhale vekâletnamesi','done',null),
  ('Liman genişletme',5,'paper','İşveren sorumluluk sigortası',12,'MT-02','İşveren sorumluluk sigortası','open',null), ('Liman genişletme',6,'paper','Şirket tanıtımı ve liman referansları',14,'TK-02',null,'open',null), ('Liman genişletme',7,'method','Kazık çakma yöntem bildirimi',9,'PL-01',null,'open',null), ('Liman genişletme',8,'bond','Geçici teminat mektubu 114 milyon TRY',5,'MT-01',null,'open',null), ('Liman genişletme',9,'price','Fiyatın yönetimce gözden geçirilmesi',4,'GMY-TIC',null,'open',null),
  ('Atık su arıtma tesisi',1,'visit','Yer görme ve zemin etüdü',44,'TK-01',null,'done',null), ('Atık su arıtma tesisi',2,'price','Pompa ve blower teklifleri',18,'SA-02',null,'done',null), ('Atık su arıtma tesisi',3,'paper','Benzer iş bitirme belgesi',12,'TK-02',null,'done',null), ('Atık su arıtma tesisi',4,'paper','Kalite yönetim belgesi',12,'KL-01','Kalite yönetim belgesi','done',null), ('Atık su arıtma tesisi',5,'method','Teklif iş programı',9,'PL-02',null,'done',null), ('Atık su arıtma tesisi',6,'bond','Geçici teminat mektubu 3,6 milyon USD',5,'MT-01',null,'done',null), ('Atık su arıtma tesisi',7,'other','Dosyanın ikinci kişi tarafından kontrolü',1,'TK-MD',null,'done',null),
  ('Üniversite kampüsü',1,'visit','Yer görme',38,'TK-MD',null,'done',null), ('Üniversite kampüsü',2,'price','Cephe ve asansör teklifleri',18,'SA-01',null,'done',null), ('Üniversite kampüsü',3,'paper','Şube temsil yetkisi (Irak)',12,'HK-01','Şube temsil yetkisi (Irak)','done',null), ('Üniversite kampüsü',4,'method','Yöntem bildirimi',10,'PL-01',null,'done',null), ('Üniversite kampüsü',5,'bond','Geçici teminat mektubu 4,2 milyon USD',5,'MT-01',null,'done',null)
) v(tender, n, kind, title, before, who, paper, st, note) join crm_tenders t on t.id = pg_temp.t(v.tender) on conflict (id) do nothing;

insert into td_questions(id, org_id, tender_id, question, asked_on, answer, answered_on, price_effect, created_by, created_at)
select pg_temp.i('q'||v.tender||v.n), pg_temp.o(), pg_temp.t(v.tender), v.q, v.a::date, v.ans, v.b::date, v.fx, pg_temp.w('TK-01'), v.a::date + time '10:00' from (values
  ('Metro depo sahası',1,'Kazı fazlası malzemenin döküm yeri idare tarafından gösterilecek mi?','2026-12-10','Hayır. Döküm yeri ve harcı yüklenicinindir.','2026-12-18',true), ('Metro depo sahası',2,'Bakım atölyesindeki köprülü vinçler kapsamda mı?','2026-12-10','Vinçler ayrı ihale edilecek; kren yolu kirişleri kapsamdadır.','2026-12-18',true),
  ('Metro depo sahası',3,'Fiyat farkı hangi endekse göre hesaplanacak?','2026-12-17',null,null,true), ('Metro depo sahası',4,'Geçici elektrik bağlantı gücü ne kadar?','2026-12-17',null,null,false), ('Metro depo sahası',5,'Çelik için EXC3 sınıfı belge isteniyor mu?','2026-12-21',null,null,false),
  ('Liman genişletme',1,'Tarama malzemesinin denize dökülmesine izin var mı?','2026-12-18',null,null,true), ('Liman genişletme',2,'Mevcut rıhtım çalışma sırasında kullanılacak mı?','2026-12-18','Evet, gündüz 06.00–18.00 arasında.','2026-12-22',true),
  ('Atık su arıtma tesisi',1,'İşletme dönemi eğitim süresi kaç ay?','2026-10-05','Altı ay.','2026-10-12',true), ('Atık su arıtma tesisi',2,'Çamur kurutma ünitesi ikinci kademede mi?','2026-10-05','Evet, bu işin dışında.','2026-10-12',true),
  ('Üniversite kampüsü',1,'Mobilya kapsamda mı?','2026-09-25','Yalnız laboratuvar tezgâhları.','2026-10-02',true), ('Üniversite kampüsü',2,'Vergi muafiyeti yazısı verilecek mi?','2026-09-25','Sözleşmeden sonra 30 gün içinde.','2026-10-02',true)
) v(tender, n, q, a, ans, b, fx) where pg_temp.t(v.tender) is not null on conflict (id) do nothing;

insert into td_notes(id, org_id, tender_id, project_id, kind, body, seen_by, seen_on, created_by, created_at)
select pg_temp.i('n'||v.tender||v.n), pg_temp.o(), f.tender_id, f.project_id, v.kind, v.body, case when v.seen and f.handed_over_on is not null then pg_temp.w(case when v.n % 2 = 0 then 'ALT-PM1' else 'INS-PM1' end) end, case when v.seen and f.handed_over_on is not null then f.handed_over_on + 3 + v.n end, f.lead_id, coalesce(f.docs_on, date '2026-12-01') + 20 + time '09:40'
from (values
  ('Metro depo sahası',1,'assumption','Kazının %70’i kaya olmayan zemindir.',false), ('Metro depo sahası',2,'assumption','Döküm yeri 18 km içinde bulunur.',false), ('Metro depo sahası',3,'exclusion','Köprülü vinçler ve atölye tezgâhları.',false), ('Metro depo sahası',4,'risk','Ray ve makas fiyatı euroya bağlı; teklif 60 gün geçerli.',false),
  ('Liman genişletme',1,'assumption','Tarama malzemesi 5 deniz mili açığa dökülebilir.',false), ('Liman genişletme',2,'risk','Kış fırtınalarında ayda 8 gün çalışılamaz.',false),
  ('Atık su arıtma tesisi',1,'assumption','Elektrik saha sınırına kadar idarece getirilir.',false), ('Atık su arıtma tesisi',2,'exclusion','Çamur kurutma ünitesi.',false), ('Atık su arıtma tesisi',3,'promise','İşletme personeline altı ay eğitim.',false),
  ('Üniversite kampüsü',1,'assumption','Gümrük ve damga vergisi muafiyeti 30 gün içinde verilir.',false), ('Üniversite kampüsü',2,'exclusion','Laboratuvar tezgâhları dışındaki mobilya.',false), ('Üniversite kampüsü',3,'promise','İlk fakülte binası 14 ayda teslim edilir.',false),
  ('Otoyol Kesimi 62 km, Konya',1,'assumption','Dolgu malzemesi 12 km içindeki iki ocaktan alınır.',true), ('Otoyol Kesimi 62 km, Konya',2,'exclusion','Elektrik hatlarının taşınması idareye aittir.',true), ('Otoyol Kesimi 62 km, Konya',3,'promise','Köy geçişleri çalışma boyunca açık tutulur.',true), ('Otoyol Kesimi 62 km, Konya',4,'assumption','Kamulaştırma işe başlamadan bitmiş olacak.',true),
  ('Nehir Köprüsü ve Bağlantı Yolları, Musul',1,'assumption','Nehir geçişi için askerî izin en geç 60 günde çıkar.',true), ('Nehir Köprüsü ve Bağlantı Yolları, Musul',2,'exclusion','Mayın ve patlamamış mühimmat temizliği.',true),
  ('Sosyal Konut 1200 Daire, Gaziantep',1,'promise','İlk 300 daire 16 ayda teslim edilir.',false), ('Sosyal Konut 1200 Daire, Gaziantep',2,'assumption','Tünel kalıp ile haftada iki kat dökülür.',false), ('Sosyal Konut 1200 Daire, Gaziantep',3,'exclusion','Altyapı bağlantı bedelleri idareye aittir.',false), ('Sosyal Konut 1200 Daire, Gaziantep',4,'risk','Yaz aylarında su kesintisi olabilir; tanker payı fiyatta yok.',false),
  ('Lojistik Merkezi ve Yolları, Duisburg',1,'promise','Depo zemini 2 mm / 3 m düzgünlükte teslim edilir.',false), ('Lojistik Merkezi ve Yolları, Duisburg',2,'assumption','Yol bağlantı izni işveren tarafından alınır.',false), ('Lojistik Merkezi ve Yolları, Duisburg',3,'exclusion','Raf sistemleri ve şarj istasyonları.',false),
  ('Konut ve Ofis Kulesi, Frankfurt',1,'promise','Gece 20.00’den sonra gürültülü iş yapılmaz.',true), ('Konut ve Ofis Kulesi, Frankfurt',2,'assumption','Kule vinç için kaldırım kapatma izni süresizdir.',true)
) v(tender, n, kind, body, seen) join td_files f on f.tender_id = pg_temp.t(v.tender) on conflict (id) do nothing;

-- ───────────── Bills ─────────────
create temp table bill(tender text, n int, section text, code text, d text, u text, q numeric, w text, h numeric, m numeric, e numeric, s numeric, src text, note text) on commit drop;
insert into bill values
('Metro depo sahası',1,'A. Hazırlık ve toprak işleri','A.01','Şantiye kurulumu ve kaldırılması','gtr',1,'01',null,null,null,38500000,'estimate',null),
('Metro depo sahası',2,'A. Hazırlık ve toprak işleri','A.02','Bitkisel toprağın sıyrılması ve depolanması','m2',186000,'02',0.02,0,14,null,'estimate',null),
('Metro depo sahası',3,'A. Hazırlık ve toprak işleri','A.03','Kazı, her cins zeminde','m3',742000,'02',0.035,0,148,null,'estimate','Yer görme notuna göre %30 kaya'),
('Metro depo sahası',4,'A. Hazırlık ve toprak işleri','A.04','Kazı fazlası malzemenin taşınması','m3',690000,'02',null,null,null,132,'quote','3 teklifin ortası, 18 km'),
('Metro depo sahası',5,'A. Hazırlık ve toprak işleri','A.05','Seçme malzeme ile dolgu ve sıkıştırma','m3',214000,'02',0.06,165,96,null,'estimate',null),
('Metro depo sahası',6,'A. Hazırlık ve toprak işleri','A.06','Geotekstil serilmesi 300 g/m2','m2',158000,'22.01',0.03,38,2,null,'purchase',null),
('Metro depo sahası',7,'B. Derin temel ve iksa','B.01','Fore kazık Ø80 cm','m',38500,'02',1.1,1480,1250,null,'estimate',null),
('Metro depo sahası',8,'B. Derin temel ve iksa','B.02','Püskürtme beton kaplama 20 cm','m2',21000,'02',1.4,690,210,null,'estimate',null),
('Metro depo sahası',9,'B. Derin temel ve iksa','B.03','Öngermeli zemin ankrajı','m',46000,'02',null,null,null,1650,'quote','İki teklif alındı'),
('Metro depo sahası',10,'C. Betonarme','C.01','C30/37 hazır beton dökülmesi','m3',96000,'03',1.2,3150,180,null,'purchase',null),
('Metro depo sahası',11,'C. Betonarme','C.02','C16/20 grobeton','m3',9800,'03',0.9,2480,120,null,'purchase',null),
('Metro depo sahası',12,'C. Betonarme','C.03','B500C nervürlü donatı hazırlanması ve yerine konması','ton',12400,'03',21,27336,420,null,'purchase',null),
('Metro depo sahası',13,'C. Betonarme','C.04','Düz yüzeyli betonarme kalıbı','m2',268000,'03',1.35,310,55,null,'own_rate','Hastane ve konut işlerinin ortası'),
('Metro depo sahası',14,'C. Betonarme','C.05','Kalıp iskelesi','m3',410000,'03',0.12,28,null,null,'estimate',null),
('Metro depo sahası',15,'C. Betonarme','C.06','Su tutucu bant','m',18600,'03',0.25,265,null,null,'purchase',null),
('Metro depo sahası',16,'D. Çelik yapı ve kaplama','D.01','Bakım atölyesi çelik konstrüksiyonu','ton',4850,null,34,46500,2900,null,'quote','Üç teklifin ortası'),
('Metro depo sahası',17,'D. Çelik yapı ve kaplama','D.02','Kumlama ve epoksi boya','ton',4850,null,6,3100,350,null,'quote',null),
('Metro depo sahası',18,'D. Çelik yapı ve kaplama','D.03','Sandviç panel çatı kaplaması 80 mm','m2',52000,null,0.9,1280,60,null,'purchase',null),
('Metro depo sahası',19,'D. Çelik yapı ve kaplama','D.04','Sandviç panel cephe kaplaması 60 mm','m2',31500,'05',1,1120,65,null,'purchase',null),
('Metro depo sahası',20,'E. Hat işleri','E.01','Balastlı hat serimi, 60E1 ray','m',24600,null,null,null,null,null,null,null),
('Metro depo sahası',21,'E. Hat işleri','E.02','Beton traversli makas takımı 1:9','adet',62,null,null,null,null,null,null,null),
('Metro depo sahası',22,'E. Hat işleri','E.03','Balast temini ve serilmesi','m3',58000,'02',0.1,620,110,null,'estimate',null),
('Metro depo sahası',23,'E. Hat işleri','E.04','Kablo kanalı, prekast','m',31000,'02',0.6,890,75,null,'estimate',null),
('Metro depo sahası',24,'F. Mekanik ve elektrik','F.01','Yangın algılama ve ihbar sistemi','gtr',1,'07.02',null,null,null,46000000,'quote',null),
('Metro depo sahası',25,'F. Mekanik ve elektrik','F.02','Sprinkler hattı','m',42000,'06.01',0.85,540,null,null,'estimate',null),
('Metro depo sahası',26,'F. Mekanik ve elektrik','F.03','Havalandırma santrali 40.000 m3/h','adet',18,'06.02',160,2450000,25000,null,'quote',null),
('Metro depo sahası',27,'F. Mekanik ve elektrik','F.04','Galvaniz hava kanalı','m2',36000,'06.02',1.9,610,null,null,'estimate',null),
('Metro depo sahası',28,'F. Mekanik ve elektrik','F.05','Orta gerilim hücresi 36 kV','adet',24,'07.01',60,1150000,null,null,'quote',null),
('Metro depo sahası',29,'F. Mekanik ve elektrik','F.06','AG dağıtım panosu','adet',86,'07.01',32,118668,null,null,'purchase',null),
('Metro depo sahası',30,'F. Mekanik ve elektrik','F.07','Kuvvetli akım kablosu N2XH 4x95','m',74000,'07.01',0.22,1480,null,null,'purchase',null),
('Metro depo sahası',31,'F. Mekanik ve elektrik','F.08','LED yüksek tavan armatürü','adet',2900,'07.01',1.6,5200,null,null,'purchase',null),
('Metro depo sahası',32,'F. Mekanik ve elektrik','F.09','Topraklama ve yıldırımdan korunma','gtr',1,'07.01',null,null,null,null,null,null),
('Metro depo sahası',33,'F. Mekanik ve elektrik','F.10','Araç yıkama ünitesi','takım',2,null,null,null,null,null,null,null),
('Metro depo sahası',34,'G. İnce işler ve çevre','G.01','Epoksi zemin kaplama','m2',44000,'18.01.02',0.55,420,null,null,'purchase',null),
('Metro depo sahası',35,'G. İnce işler ve çevre','G.02','Gazbeton duvar 20 cm','m2',23500,'05.02',0.85,673,null,null,'purchase',null),
('Metro depo sahası',36,'G. İnce işler ve çevre','G.03','Seramik döşeme','m2',8200,'18.02.02',1.1,520,null,null,'purchase',null),
('Metro depo sahası',37,'G. İnce işler ve çevre','G.04','Yangın kapısı 120 dk','adet',164,'05',null,null,null,null,null,null),
('Metro depo sahası',38,'G. İnce işler ve çevre','G.05','Çevre düzeni ve peyzaj','m2',61000,'02',0.3,145,20,null,'estimate',null),
('Liman genişletme',1,'1. Hazırlık','1.1','Şantiye kurulumu, deniz ekipmanı seferberliği','gtr',1,'01',null,null,null,96000000,'estimate',null),
('Liman genişletme',2,'1. Hazırlık','1.2','Batimetrik ölçüm ve dalgıç taraması','gtr',1,'01',null,null,null,7400000,'quote',null),
('Liman genişletme',3,'2. Deniz işleri','2.1','Deniz dibi taraması, kum ve kil','m3',1450000,null,null,null,null,null,null,null),
('Liman genişletme',4,'2. Deniz işleri','2.2','Tarama malzemesinin açığa dökülmesi','m3',1450000,null,null,null,null,null,null,null),
('Liman genişletme',5,'2. Deniz işleri','2.3','Çelik boru kazık Ø1200, temini','ton',21800,null,2,48500,650,null,'purchase',null),
('Liman genişletme',6,'2. Deniz işleri','2.4','Çelik boru kazık çakılması, denizden','m',46200,null,null,null,null,null,null,null),
('Liman genişletme',7,'2. Deniz işleri','2.5','Anroşman 1–3 ton','ton',690000,'02',0.05,310,145,null,'estimate',null),
('Liman genişletme',8,'2. Deniz işleri','2.6','Filtre tabakası','ton',310000,'02',0.04,240,120,null,'estimate',null),
('Liman genişletme',9,'3. Rıhtım betonarmesi','3.1','C35/45 deniz suyuna dayanıklı beton','m3',68000,'03',1.6,3950,260,null,'purchase',null),
('Liman genişletme',10,'3. Rıhtım betonarmesi','3.2','B500C nervürlü donatı hazırlanması ve yerine konması','ton',10900,'03',23,27336,460,null,'purchase',null),
('Liman genişletme',11,'3. Rıhtım betonarmesi','3.3','Prekast kiriş ve döşeme montajı','adet',3260,'03',null,null,null,null,null,null),
('Liman genişletme',12,'3. Rıhtım betonarmesi','3.4','Düz yüzeyli betonarme kalıbı','m2',94000,'03',1.5,330,70,null,'own_rate',null),
('Liman genişletme',13,'4. Donanım','4.1','Usturmaça, koni tip','adet',148,null,null,null,null,null,null,null),
('Liman genişletme',14,'4. Donanım','4.2','Baba 150 ton','adet',96,null,null,null,null,null,null,null),
('Liman genişletme',15,'4. Donanım','4.3','Vinç rayı ve bağlantıları','m',2480,null,null,null,null,null,null,null),
('Liman genişletme',16,'5. Saha','5.1','Kazı, her cins zeminde','m3',385000,'02',null,null,null,null,null,null),
('Liman genişletme',17,'5. Saha','5.2','Seçme malzeme ile dolgu ve sıkıştırma','m3',520000,'02',null,null,null,null,null,null),
('Liman genişletme',18,'5. Saha','5.3','Ağır yük beton kaplama 40 cm','m2',164000,'03',0.9,1450,140,null,'estimate',null),
('Liman genişletme',19,'5. Saha','5.4','Drenaj ve yağmur suyu hattı','m',12400,'02',null,null,null,null,null,null),
('Liman genişletme',20,'6. Elektrik ve mekanik','6.1','Orta gerilim hücresi 36 kV','adet',18,'07.01',null,null,null,null,null,null),
('Liman genişletme',21,'6. Elektrik ve mekanik','6.2','Kuvvetli akım kablosu N2XH 4x95','m',58000,'07.01',null,null,null,null,null,null),
('Liman genişletme',22,'6. Elektrik ve mekanik','6.3','Yangın suyu pompa istasyonu','takım',2,'06.01',null,null,null,null,null,null);
insert into bill
select t, n, s, c, d, u, q, w, h, m, e, x, src, null from (values
('Atık su arıtma tesisi',1,'A. Genel','A.1','Şantiye kurulumu ve kaldırılması','gtr',1,'01',null,null,null,1450000,'estimate'),
('Atık su arıtma tesisi',2,'A. Genel','A.2','İşletme eğitimi ve deneme işletmesi, 6 ay','gtr',1,'01',null,null,null,980000,'estimate'),
('Atık su arıtma tesisi',3,'B. Toprak işleri','B.1','Kazı, her cins zeminde','m3',410000,'02',0.035,0,4.3,null,'estimate'),
('Atık su arıtma tesisi',4,'B. Toprak işleri','B.2','Seçme malzeme ile dolgu ve sıkıştırma','m3',165000,'02',0.06,4.8,2.8,null,'estimate'),
('Atık su arıtma tesisi',5,'B. Toprak işleri','B.3','Zemin iyileştirme, taş kolon','m',52000,'02',null,null,null,24,'quote'),
('Atık su arıtma tesisi',6,'C. Betonarme','C.1','C35/45 su geçirimsiz beton','m3',78000,'03',1.5,112,6,null,'purchase'),
('Atık su arıtma tesisi',7,'C. Betonarme','C.2','B500C nervürlü donatı hazırlanması ve yerine konması','ton',11200,'03',22,650,13,null,'purchase'),
('Atık su arıtma tesisi',8,'C. Betonarme','C.3','Perde ve dairesel havuz kalıbı','m2',214000,'03',1.7,10.5,2.4,null,'own_rate'),
('Atık su arıtma tesisi',9,'C. Betonarme','C.4','Su tutucu bant','m',21500,'03',0.25,7.8,null,null,'purchase'),
('Atık su arıtma tesisi',10,'C. Betonarme','C.5','Havuz içi epoksi kaplama','m2',96000,'22.02',0.5,13.5,null,null,'purchase'),
('Atık su arıtma tesisi',11,'D. Proses donanımı','D.1','Kaba ve ince ızgara','takım',6,'06.01',420,148000,2600,null,'quote'),
('Atık su arıtma tesisi',12,'D. Proses donanımı','D.2','Giriş pompası 1.200 l/s','adet',8,'06.01',380,212000,3100,null,'quote'),
('Atık su arıtma tesisi',13,'D. Proses donanımı','D.3','Turbo blower 400 kW','adet',9,'06.02',420,264000,2900,null,'quote'),
('Atık su arıtma tesisi',14,'D. Proses donanımı','D.4','İnce kabarcık difüzör','adet',31500,'06.02',0.35,34,null,null,'quote'),
('Atık su arıtma tesisi',15,'D. Proses donanımı','D.5','Dairesel çamur sıyırıcı Ø48 m','adet',10,'06.01',900,235000,8200,null,'quote'),
('Atık su arıtma tesisi',16,'D. Proses donanımı','D.6','Santrifüj susuzlaştırma ünitesi','adet',4,'06.01',360,418000,4100,null,'quote'),
('Atık su arıtma tesisi',17,'D. Proses donanımı','D.7','UV dezenfeksiyon hattı','takım',3,'06.01',300,505000,2400,null,'quote'),
('Atık su arıtma tesisi',18,'E. Borular','E.1','Düktil font boru DN1000','m',6200,'06.01',2.1,390,28,null,'purchase'),
('Atık su arıtma tesisi',19,'E. Borular','E.2','Paslanmaz proses borusu','m',9400,'06.01',2.8,164,9,null,'purchase'),
('Atık su arıtma tesisi',20,'E. Borular','E.3','Vana ve özel parçalar','gtr',1,'06.01',null,null,null,3900000,'quote'),
('Atık su arıtma tesisi',21,'F. Elektrik ve otomasyon','F.1','Orta gerilim hücresi 36 kV','adet',16,'07.01',60,33500,null,null,'quote'),
('Atık su arıtma tesisi',22,'F. Elektrik ve otomasyon','F.2','MCC panosu','adet',42,'07.01',70,29500,null,null,'quote'),
('Atık su arıtma tesisi',23,'F. Elektrik ve otomasyon','F.3','SCADA ve saha ölçü aletleri','gtr',1,'07.02',null,null,null,3650000,'quote'),
('Atık su arıtma tesisi',24,'F. Elektrik ve otomasyon','F.4','Biyogaz motoru 1,2 MW','adet',3,'07.01',900,1120000,11000,null,'quote'),
('Atık su arıtma tesisi',25,'G. Binalar ve çevre','G.1','İdare ve laboratuvar binası, anahtar teslim','m2',4200,'04',null,null,null,690,'estimate'),
('Atık su arıtma tesisi',26,'G. Binalar ve çevre','G.2','Yol, saha betonu ve peyzaj','m2',118000,'02',0.25,17,3,null,'estimate'),
('Üniversite kampüsü',1,'1. Genel','1.1','Şantiye kurulumu ve kaldırılması','gtr',1,'01',null,null,null,1900000,'estimate'),
('Üniversite kampüsü',2,'2. Kaba yapı','2.1','Kazı, her cins zeminde','m3',265000,'02',0.035,0,4.1,null,'estimate'),
('Üniversite kampüsü',3,'2. Kaba yapı','2.2','C30/37 hazır beton dökülmesi','m3',88000,'03',1.2,94,5.2,null,'purchase'),
('Üniversite kampüsü',4,'2. Kaba yapı','2.3','B500C nervürlü donatı hazırlanması ve yerine konması','ton',11900,'03',21,650,12.5,null,'purchase'),
('Üniversite kampüsü',5,'2. Kaba yapı','2.4','Düz yüzeyli betonarme kalıbı','m2',402000,'03',1.35,9.2,1.6,null,'own_rate'),
('Üniversite kampüsü',6,'2. Kaba yapı','2.5','Çelik çatı ve saçaklar','ton',1450,null,34,1390,85,null,'quote'),
('Üniversite kampüsü',7,'3. Cephe ve çatı','3.1','Giydirme cephe, ısıcamlı','m2',42500,'05',3.1,178,6,null,'quote'),
('Üniversite kampüsü',8,'3. Cephe ve çatı','3.2','Doğal taş cephe kaplama','m2',31000,'05',2.4,69,3,null,'quote'),
('Üniversite kampüsü',9,'3. Cephe ve çatı','3.3','Çatı ısı ve su yalıtımı','m2',48000,'22.01',0.6,24,null,null,'purchase'),
('Üniversite kampüsü',10,'4. İnce işler','4.1','Gazbeton duvar 20 cm','m2',126000,'05.02',0.85,19.5,null,null,'purchase'),
('Üniversite kampüsü',11,'4. İnce işler','4.2','Alçı sıva ve boya','m2',338000,'04',0.55,4.6,null,null,'purchase'),
('Üniversite kampüsü',12,'4. İnce işler','4.3','Seramik döşeme','m2',52000,'18.02.02',1.1,15.5,null,null,'purchase'),
('Üniversite kampüsü',13,'4. İnce işler','4.4','Granit döşeme','m2',29500,'18.02.01',1.5,38,null,null,'purchase'),
('Üniversite kampüsü',14,'4. İnce işler','4.5','Asma tavan','m2',104000,'04',0.7,13.8,null,null,'purchase'),
('Üniversite kampüsü',15,'4. İnce işler','4.6','İç kapı, akustik','adet',3850,'04',4,265,null,null,'quote'),
('Üniversite kampüsü',16,'4. İnce işler','4.7','Laboratuvar tezgâhları','m',2650,'04',5,640,null,null,'quote'),
('Üniversite kampüsü',17,'5. Mekanik','5.1','Soğutma grubu 1.500 kW','adet',9,'06.02',260,228000,2500,null,'quote'),
('Üniversite kampüsü',18,'5. Mekanik','5.2','Havalandırma santrali 40.000 m3/h','adet',46,'06.02',160,71000,740,null,'quote'),
('Üniversite kampüsü',19,'5. Mekanik','5.3','Galvaniz hava kanalı','m2',98000,'06.02',1.9,17.7,null,null,'purchase'),
('Üniversite kampüsü',20,'5. Mekanik','5.4','Sıhhi tesisat ve vitrifiye','m2',145000,'06.01',0.7,16,null,null,'estimate'),
('Üniversite kampüsü',21,'5. Mekanik','5.5','Sprinkler hattı','m',86000,'06.01',0.85,15.6,null,null,'purchase'),
('Üniversite kampüsü',22,'6. Elektrik','6.1','AG dağıtım panosu','adet',310,'07.01',32,3440,null,null,'purchase'),
('Üniversite kampüsü',23,'6. Elektrik','6.2','Kuvvetli akım kablosu N2XH 4x95','m',118000,'07.01',0.22,43,null,null,'purchase'),
('Üniversite kampüsü',24,'6. Elektrik','6.3','Zayıf akım sistemleri','gtr',1,'07.02',null,null,null,6100000,'quote'),
('Üniversite kampüsü',25,'6. Elektrik','6.4','Asansör 1.600 kg','adet',38,null,null,null,null,69000,'quote'),
('Üniversite kampüsü',26,'7. Çevre','7.1','Yollar, meydan ve peyzaj','m2',186000,'02',0.28,21,3.5,null,'estimate'),
('Otoyol Kesimi 62 km, Konya',1,'1. Hazırlık','1.01','Şantiye kurulumu ve kaldırılması','gtr',1,'01',null,null,null,92000000,'estimate'),
('Otoyol Kesimi 62 km, Konya',2,'2. Toprak işleri','2.01','Bitkisel toprağın sıyrılması ve depolanması','m2',3900000,'02',0.015,0,11,null,'own_rate'),
('Otoyol Kesimi 62 km, Konya',3,'2. Toprak işleri','2.02','Kazı, her cins zeminde','m3',8600000,'02',0.03,0,126,null,'own_rate'),
('Otoyol Kesimi 62 km, Konya',4,'2. Toprak işleri','2.03','Kazı fazlası malzemenin taşınması','m3',3100000,'02',null,null,null,94,'quote'),
('Otoyol Kesimi 62 km, Konya',5,'2. Toprak işleri','2.04','Seçme malzeme ile dolgu ve sıkıştırma','m3',6900000,'02',0.045,52,78,null,'own_rate'),
('Otoyol Kesimi 62 km, Konya',6,'2. Toprak işleri','2.05','Geotekstil serilmesi 300 g/m2','m2',980000,'22.01',0.025,31,1.5,null,'purchase'),
('Otoyol Kesimi 62 km, Konya',7,'3. Üstyapı','3.01','Alttemel tabakası','m3',1240000,'02',0.05,215,88,null,'estimate'),
('Otoyol Kesimi 62 km, Konya',8,'3. Üstyapı','3.02','Bitümlü temel','ton',1380000,'02',0.06,760,115,null,'quote'),
('Otoyol Kesimi 62 km, Konya',9,'3. Üstyapı','3.03','Aşınma tabakası, SMA','ton',610000,'02',0.07,1120,130,null,'quote'),
('Otoyol Kesimi 62 km, Konya',10,'4. Sanat yapıları','4.01','C30/37 hazır beton dökülmesi','m3',214000,'03',1.15,2640,165,null,'purchase'),
('Otoyol Kesimi 62 km, Konya',11,'4. Sanat yapıları','4.02','B500C nervürlü donatı hazırlanması ve yerine konması','ton',28500,'03',20,23900,380,null,'purchase'),
('Otoyol Kesimi 62 km, Konya',12,'4. Sanat yapıları','4.03','Düz yüzeyli betonarme kalıbı','m2',596000,'03',1.3,262,48,null,'own_rate'),
('Otoyol Kesimi 62 km, Konya',13,'4. Sanat yapıları','4.04','Fore kazık Ø80 cm','m',61500,'02',1.05,1240,1080,null,'estimate'),
('Otoyol Kesimi 62 km, Konya',14,'4. Sanat yapıları','4.05','Öngermeli prekast kiriş, temin ve montaj','adet',1840,'03',null,null,null,286000,'quote'),
('Otoyol Kesimi 62 km, Konya',15,'5. Drenaj','5.01','Drenaj ve yağmur suyu hattı','m',86000,'02',0.8,1650,210,null,'purchase'),
('Otoyol Kesimi 62 km, Konya',16,'6. Trafik ve elektrik','6.01','Çelik otokorkuluk','m',148000,null,0.3,720,40,null,'purchase'),
('Otoyol Kesimi 62 km, Konya',17,'6. Trafik ve elektrik','6.02','Yatay ve düşey işaretleme','gtr',1,null,null,null,null,64000000,'quote'),
('Otoyol Kesimi 62 km, Konya',18,'6. Trafik ve elektrik','6.03','Aydınlatma ve kablo işleri','gtr',1,'07.01',null,null,null,118000000,'quote')
) v(t, n, s, c, d, u, q, w, h, m, e, x, src);

insert into td_items(id, org_id, tender_id, sort, code, section, description, unit, qty, work_code, labour_hours, material, machine, subcontract, source, source_note, updated_by, updated_at)
select pg_temp.i('b'||b.tender||b.n), pg_temp.o(), f.tender_id, b.n, b.code, b.section, b.d, b.u, b.q, b.w, b.h, b.m, b.e, b.s, b.src, b.note, f.lead_id, coalesce(f.decided_on, date '2026-12-10') + 9 + time '11:15'
from bill b join td_files f on f.tender_id = pg_temp.t(b.tender) where not exists (select 1 from td_items x where x.tender_id = f.tender_id) on conflict (id) do nothing;

-- Quantities are brought to the size of the offer; the lump sum of the first line takes the rest, so that the bill and the offer agree.
do $$ declare r record; k numeric; tot numeric; begin
  for r in select f.tender_id as id, v.goal, v.exact, f.labour_rate as rate, (1 + (f.overhead_pct + f.risk_pct) / 100) * (1 + f.profit_pct / 100) as fac from (values ('Metro depo sahası', 2215e6, false), ('Liman genişletme', 2870e6, false), ('Atık su arıtma tesisi', 120e6, true), ('Üniversite kampüsü', 140e6, true), ('Otoyol Kesimi 62 km, Konya', 6800e6, true)) v(title, goal, exact)
      join td_files f on f.tender_id = pg_temp.t(v.title) join td_items i on i.tender_id = f.tender_id and i.sort = 3 and i.qty in (742000, 1450000, 410000, 88000, 8600000) loop
    select sum(qty * (coalesce(labour_hours, 0) * r.rate + coalesce(material, 0) + coalesce(machine, 0) + coalesce(subcontract, 0))) * r.fac into tot from td_items where tender_id = r.id and unit not in ('gtr', 'takım');
    select (r.goal - coalesce(sum(qty * (coalesce(labour_hours, 0) * r.rate + coalesce(material, 0) + coalesce(machine, 0) + coalesce(subcontract, 0))) * r.fac, 0)) / tot into k from td_items where tender_id = r.id and unit in ('gtr', 'takım');
    update td_items set qty = case when unit = 'adet' then greatest(1, round(qty * k)) else round(qty * k, case when qty * k > 20000 then -2 else -1 end) end where tender_id = r.id and unit not in ('gtr', 'takım') and k > 0;
    if r.exact then
      select sum(round(qty * round((coalesce(labour_hours, 0) * r.rate + coalesce(material, 0) + coalesce(machine, 0) + coalesce(subcontract, 0)) * r.fac, 2), 2)) into tot from td_items where tender_id = r.id and sort > 1;
      update td_items set subcontract = round((r.goal - tot) / r.fac, 4) where tender_id = r.id and sort = 1;
    end if;
  end loop;
end $$;
commit;
