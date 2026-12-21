-- İmece Holding core team (fictitious): family owners, board, top management, department managers and key staff.
-- The list and the reporting lines are in docs/organizasyon/EKIP.md; keep the two in step.
-- Each position code goes to an existing active employee of the right unit (most senior first, accounts excluded),
-- whose name and title are replaced. Re-running moves nothing: a code that is already placed stays where it is.
-- Run after 10_hr.sql and migration 0114 (position_code column).
begin;
create temp table t(ord int, code text, unit int, title text, first_name text, last_name text) on commit drop;
insert into t values
 (1,'YK-01',11,'Kurucu, Yönetim Kurulu Başkanı','Nevzat','Kocabeyli'),
 (2,'YK-02',11,'Yönetim Kurulu Başkan Vekili','Selim','Kocabeyli'),
 (3,'YK-03',11,'Yönetim Kurulu Üyesi, Strateji ve Dijital Dönüşüm','Defne','Kocabeyli Aras'),
 (4,'YK-04',11,'Bağımsız Yönetim Kurulu Üyesi','Halil Erem','Doğanay'),
 (5,'YK-05',11,'Bağımsız Yönetim Kurulu Üyesi, Denetim Komitesi Başkanı','Sevim','Arıkboğa'),
 (6,'GM-01',11,'Genel Müdür','Tarık','Sevindik'),
 (7,'GMY-PRJ',11,'Genel Müdür Yardımcısı (Projeler)','Orhan','Yeşiltepe'),
 (8,'GMY-TIC',11,'Genel Müdür Yardımcısı (Ticari)','Nilay','Akçora'),
 (9,'GMY-MAL',11,'Genel Müdür Yardımcısı (Mali İşler)','Cengiz','Ulusoy'),
 (10,'GMY-KUR',11,'Genel Müdür Yardımcısı (Kurumsal)','Pınar','Gökdere'),
 (11,'YON-01',11,'Yönetim Kurulu Sekreteri','Melis','Tanrıverdi'),
 (12,'SA-MD',12,'Satın Alma Müdürü','Kaan','Erbakır'),
 (13,'SA-01',12,'Satın Alma Uzmanı','Elif','Turan'),
 (14,'SA-02',12,'Satın Alma Uzmanı','Cem','Yazıcıoğlu'),
 (15,'SA-03',12,'Satın Alma Uzman Yardımcısı','Merve','Kalaycı'),
 (16,'LJ-MD',13,'Lojistik Müdürü','Serdar','Okumuş'),
 (17,'LJ-01',13,'Lojistik Uzmanı','Tuncay','Erol'),
 (18,'LJ-02',13,'Gümrük ve Dış Ticaret Uzmanı','Seda','Başaran'),
 (19,'MI-MD',14,'Mali İşler Müdürü','Hülya','Demirbilek'),
 (20,'MI-01',14,'Muhasebe Şefi','Ayten','Çakıroğlu'),
 (21,'MI-02',14,'Muhasebe Uzmanı','Gökhan','Uysal'),
 (22,'MI-03',14,'Finans ve Nakit Yönetimi Uzmanı','Derya','Koçer'),
 (23,'IK-MD',15,'İnsan Kaynakları Müdürü','Gonca','Altınbaş'),
 (24,'IK-01',15,'İnsan Kaynakları Uzmanı (Bordro)','Sibel','Aktaş'),
 (25,'IK-02',15,'İnsan Kaynakları Uzmanı (İşe Alım)','Yusuf','Kandemir'),
 (26,'MT-MD',16,'Mühendislik ve Tasarım Müdürü','Burak','Sarıoğlan'),
 (27,'MT-01',16,'Proje Mühendisi','Hakan','Durmuşoğlu'),
 (28,'MT-02',16,'Tasarım Mühendisi','Aslı','Kurtuldu'),
 (29,'MT-03',16,'Doküman Kontrol Sorumlusu','Taylan','Ekinci'),
 (30,'PL-MD',17,'Planlama ve Maliyet Kontrol Müdürü','Emre','Yalvaçlı'),
 (31,'PL-01',17,'Planlama Mühendisi','İlker','Ozansoy'),
 (32,'PL-02',17,'Maliyet Kontrol Uzmanı','Gizem','Tatlıdil'),
 (33,'KL-MD',18,'Kalite Müdürü','Zerrin','Kutlubay'),
 (34,'KL-01',18,'Kalite Mühendisi','Ramazan','Pekcan'),
 (35,'KL-02',18,'QA/QC Kontrol Sorumlusu','Nurcan','Elverir'),
 (36,'ISG-MD',19,'İSG Müdürü','Volkan','Ertürkmen'),
 (37,'ISG-01',19,'İSG Uzmanı','Erdem','Coşar'),
 (38,'ISG-02',19,'İSG Uzmanı (Saha)','Hatice','Yörük'),
 (39,'BT-MD',20,'Bilgi Teknolojileri Müdürü','Onur','Kayacık'),
 (40,'BT-01',20,'Sistem Yöneticisi','Kerem','Aksungur'),
 (41,'BT-02',20,'ERP Destek Uzmanı','Damla','Tuncer'),
 (42,'HK-MD',21,'Hukuk Müşaviri','Leyla','Sungurlu'),
 (43,'HK-01',21,'Avukat (Sözleşmeler)','Batuhan','Ilıcak'),
 (44,'TK-MD',22,'İş Geliştirme ve Teklif Müdürü','Barış','Celepoğlu'),
 (45,'TK-01',22,'Teklif Mühendisi','Ozan','Gürsoy'),
 (46,'TK-02',22,'Tahmin ve Keşif Uzmanı','Esra','Akyürek'),
 (47,'INS-GM',2,'İmece İnşaat Genel Müdürü','Murat','Akdağlı'),
 (48,'INS-PM1',2,'Proje Müdürü','Serkan','Topaloğlu'),
 (49,'INS-SS1',2,'Şantiye Şefi','Mustafa','Ekşioğlu'),
 (50,'INS-DP1',2,'Depo Sorumlusu','Recep','Gündoğdu'),
 (51,'ALT-GM',3,'İmece Altyapı Genel Müdürü','Fikret','Bozkurtlu'),
 (52,'ALT-PM1',3,'Proje Müdürü','Cihan','Özbilgin'),
 (53,'ALT-SS1',3,'Şantiye Şefi','Levent','Karakuş'),
 (54,'MAK-GM',4,'İmece Makina Ekipman Müdürü','Yalçın','Dikmetaş'),
 (55,'MAK-01',4,'Ekipman Planlama Sorumlusu','Ferhat','Aydoğmuş'),
 (56,'GYK-GM',5,'İmece Gayrimenkul Kiralama Müdürü','Ebru','Tanyolaç'),
 (57,'RU-MD',6,'Rusya Şube Müdürü','Aleksey','Voronin'),
 (58,'IQ-MD',7,'Irak Şube Müdürü','Haydar','Al-Ubeydi'),
 (59,'DE-MD',8,'Almanya Şube Müdürü','Matthias','Kerner');

with free as (
  select e.id, ('x'||substr(e.unit_id::text, 25, 12))::text u, row_number() over (partition by e.unit_id order by e.start_date, e.reg_no) rn
  from hr_employees e
  where e.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and e.end_date is null and e.user_id is null and e.position_code is null),
need as (
  select t.*, row_number() over (partition by t.unit order by t.ord) rn from t
  where not exists (select 1 from hr_employees x where x.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and x.position_code = t.code))
update hr_employees e set position_code = n.code, title = n.title, first_name = n.first_name, last_name = n.last_name
from need n join free f on f.u = 'x'||lpad(n.unit::text, 12, '0') and f.rn = n.rn
where e.id = f.id;

-- Names and titles follow the list even when a code was placed earlier.
update hr_employees e set title = t.title, first_name = t.first_name, last_name = t.last_name
from t where e.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and e.position_code = t.code
  and (e.title, e.first_name, e.last_name) is distinct from (t.title, t.first_name, t.last_name);
commit;
