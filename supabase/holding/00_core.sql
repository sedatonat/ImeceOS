-- Ankatepe Holding: fictitious demo data. Additive and idempotent (fixed ids). Core: companies, departments, projects, warehouses.
begin;
insert into org_units(id, org_id, parent_id, kind, name)
select ('a0000000-0000-4000-8000-'||lpad(v.n::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',
  case when v.p is null then null else ('a0000000-0000-4000-8000-'||lpad(v.p::text,12,'0'))::uuid end, v.kind, v.name
from (values
 (1,null::int,'company','Ankatepe Holding (demo) · İstanbul'),
 (2,1,'company','Ankatepe İnşaat (demo)'),
 (3,1,'company','Ankatepe Altyapı (demo)'),
 (4,1,'company','Ankatepe Makina Ekipman (demo)'),
 (5,1,'company','Ankatepe Gayrimenkul Kiralama (demo)'),
 (6,2,'branch','Ankatepe Rusya Şubesi (demo)'),
 (7,2,'branch','Ankatepe Irak Şubesi (demo)'),
 (8,2,'branch','Ankatepe Almanya Şubesi (demo)'),
 (11,1,'department','Yönetim'),(12,1,'department','Satın Alma'),(13,1,'department','Lojistik'),(14,1,'department','Mali İşler'),
 (15,1,'department','İnsan Kaynakları'),(16,1,'department','Mühendislik ve Tasarım'),(17,1,'department','Planlama ve Maliyet Kontrol'),
 (18,1,'department','Kalite'),(19,1,'department','İSG'),(20,1,'department','Bilgi Teknolojileri'),(21,1,'department','Hukuk'),(22,1,'department','İş Geliştirme ve Teklif')
) v(n,p,kind,name)
on conflict (id) do nothing;

-- n, job, name, country, company unit, active, staff, start, end
insert into projects(id, org_id, job_no, name, country, is_active, unit_id)
select ('b0000000-0000-4000-8000-'||lpad(v.n::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', v.job, v.name, v.cc, v.active,
  ('a0000000-0000-4000-8000-'||lpad(v.unit::text,12,'0'))::uuid
from (values
 (1,'20001','Ankatepe Bahçe Konutları, İstanbul (demo)','TR',2,true),
 (2,'20002','Doğalgaz Çevrim Santrali 840 MW, Basra (demo)','IQ',7,true),
 (3,'20003','Otoyol Kesimi 62 km, Konya (demo)','TR',3,true),
 (4,'20004','Ankatepe Park AVM, Kazan (demo)','RU',6,true),
 (5,'20005','Nehir Köprüsü ve Bağlantı Yolları, Musul (demo)','IQ',3,true),
 (6,'20006','600 Yataklı Hastane, Ankara (demo)','TR',2,true),
 (7,'20007','Konut ve Ofis Kulesi, Frankfurt (demo)','DE',8,true),
 (8,'20008','Kombine Çevrim Santrali 450 MW, Samara (demo)','RU',6,true),
 (9,'20009','Viyadük ve Kavşak İşleri, İzmir (demo)','TR',3,false),
 (10,'20010','Ankatepe Meydan AVM, Erbil (demo, tamamlandı)','IQ',7,false),
 (11,'20011','Sosyal Konut 1200 Daire, Gaziantep (demo, başlıyor)','TR',2,true),
 (12,'20012','Lojistik Merkezi ve Yolları, Duisburg (demo, teklif sonrası)','DE',8,true)
) v(n,job,name,cc,unit,active)
on conflict (id) do nothing;

insert into warehouses(id, org_id, project_id, code, name, kind)
select ('c0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',
  ('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid, 'AH-'||lpad(n::text,2,'0'), 'Şantiye ambarı '||(20000+n), 'main'
from generate_series(1,11) n
on conflict do nothing;
commit;
