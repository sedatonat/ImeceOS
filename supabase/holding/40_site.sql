-- Holding demo (site/quality, ids f0000000-…): insert-only, fictitious. Run in numeric order. Applied 2026-12-14.
begin;
insert into vendors(id,org_id,name,vendor_type,country,city,status,contact_name,payment_terms,approved_until,legal_name,address,notes,category_codes)
select ('f0000000-00ff-4000-8000-'||lpad(g::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',nm,'subcontractor',
 (array['TR','TR','IQ','RU','DE','TR','IQ','RU','TR','TR','DE','TR'])[g],(array['İstanbul','Ankara','Basra','Kazan','Frankfurt','Konya','Erbil','Samara','İzmir','Gaziantep','Duisburg','İstanbul'])[g],'approved',
 'Yetkili temsilci (demo)','30 gün vadeli',date '2028-12-31',nm||' Ltd.','Demo sanayi bölgesi No '||g,'Kurgusal demo firma.','{}'::text[]
from unnest(array['Kuzey Kalıp (demo)','Doruk Demir (demo)','Dicle Beton (demo)','Volga Montaj (demo)','Main Ausbau (demo)','Bozkır Hafriyat (demo)','Zagros Mekanik (demo)','Sahil Elektrik (demo)','Ege Yalıtım (demo)','Fırat Laboratuvar (demo)','Ruhr Atık Hizmetleri (demo)','Marmara Vinç Kiralama (demo)']) with ordinality u(nm,g)
on conflict (id) do nothing;
insert into qc_itps(id,org_id,project_id,number,title,discipline,work_type,wps_code,vendor_id,rev,status,approved_on,note,created_at)
select ('f0000000-0002-4000-8000-'||lpad((n*1000+ph)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 'ITP-'||(20000+n)||'-0'||ph,(array['Zemin, kazı ve temel işleri','Taşıyıcı sistem ve yapı işleri','Mekanik, elektrik ve ince işler','Test, devreye alma ve teslim'])[ph]||' muayene planı',
 (array['CIV','STR','MEC','GEN'])[ph],(array['Temel','Yapı','Tesisat','Devreye alma'])[ph],(array['02','03','06','07'])[ph],('f0000000-00ff-4000-8000-'||lpad((1+(n+ph)%9)::text,12,'0'))::uuid,
 (array['1','0','0','0'])[ph],'APPROVED',s+ph*5,'Müşavir onaylı revizyon.',s
from (values (1,date '2025-03-03'),(2,'2024-09-02'),(3,'2025-06-02'),(4,'2025-01-06'),(5,'2025-04-07'),(6,'2024-11-04'),(7,'2025-09-01'),(8,'2025-02-03'),(9,'2023-02-06'),(10,'2022-05-02'),(11,'2026-11-02')) p(n,s), generate_series(1,4) ph
on conflict do nothing;
insert into qc_itp_activities(id,org_id,itp_id,seq,phase,activity,reference,criteria,method,frequency,record,p_contractor,p_qc,p_consultant,p_client,p_third,form_type)
select ('f0000000-0003-4000-8000-'||lpad((n*10000+w.ph*10+a)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('f0000000-0002-4000-8000-'||lpad((n*1000+w.ph)::text,12,'0'))::uuid,
 a,(array['BEFORE','DURING','DURING','AFTER'])[a],w.t[a],'Teknik şartname bölüm '||w.ph||'.'||a,'Onaylı çizim ve şartname toleransları','Gözle kontrol ve ölçüm','Her imalat partisi','Muayene formu',
 'S',(array['H','H','S','H'])[a],(array['R','W','S','H'])[a],(array['-','S','-','W'])[a],'-',(array['MIR','WIR','SURV','TEST'])[a]
from (values (1,'B'),(2,'P'),(3,'R'),(4,'B'),(5,'R'),(6,'B'),(7,'B'),(8,'P'),(9,'R'),(10,'B'),(11,'B')) p(n,typ)
join (values
 ('B',1,array['Geotekstil ve drenaj malzemesi kabulü','Temel radye donatısı kontrolü','Kazı ve dolgu sıkıştırma takibi','Temel altı membran su testi']),
 ('B',2,array['İnşaat demiri sertifika kabulü','Perde ve kolon kalıp-donatı kontrolü','Döşeme betonu döküm gözetimi','Beton basınç dayanımı testi']),
 ('B',3,array['Boru, kanal ve kablo malzeme kabulü','Mekanik ve elektrik montaj kontrolü','Cephe ve yalıtım uygulama gözetimi','Sıhhi tesisat basınç testi']),
 ('B',4,array['Asansör ve cihaz teslim kontrolü','Yangın algılama ve söndürme fonksiyon kontrolü','HVAC balans ayarı gözetimi','Entegre sistem devreye alma testi']),
 ('P',1,array['Kazık donatısı ve beton kabulü','Türbin temeli ankraj bulonu yerleşimi','Zemin iyileştirme gözetimi','Kazık yükleme testi']),
 ('P',2,array['Çelik konstrüksiyon malzeme kabulü','Kazan çeliği montaj ve bulon torku','Basınçlı boru kaynağı gözetimi','Kaynak radyografi testi']),
 ('P',3,array['Trafo, pano ve kablo kabulü','Boru hattı askı ve destek kontrolü','İzolasyon ve kaplama gözetimi','Boru hattı hidrostatik testi']),
 ('P',4,array['Enstrüman kalibrasyon kabulü','Türbin kaplin hizalama kontrolü','Yağ sirkülasyonu (flushing) gözetimi','Yük altında performans testi']),
 ('R',1,array['Dolgu malzemesi laboratuvar kabulü','Fore kazık donatı kontrolü','Yarma ve dolgu kazı gözetimi','Plaka yükleme testi']),
 ('R',2,array['Öngerme halatı ve mesnet kabulü','Ayak ve başlık kirişi donatı kontrolü','Kiriş montajı gözetimi','Öngerme ve beton dayanım testi']),
 ('R',3,array['Bitüm ve agrega kabulü','Alttemel ve temel tabakası kot kontrolü','Asfalt serimi gözetimi','Asfalt karot sıkışma testi']),
 ('R',4,array['Korkuluk, işaretleme ve aydınlatma kabulü','Genleşme derzi montaj kontrolü','Yatay ve düşey işaretleme gözetimi','Köprü yükleme testi'])
) w(typ,ph,t) on w.typ=p.typ, generate_series(1,4) a
on conflict do nothing;
insert into qc_instruments(id,org_id,code,name,kind,make,model,serial_no,project_id,holder,interval_months,last_cal,cert_no,cal_vendor_id,status,note)
select ('f0000000-0001-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','AH-OLC-'||n||'-'||g,
 (array['Total station','Nivo','Beton test çekici','Manometre 0-25 bar','Tork anahtarı','İzolasyon test cihazı'])[1+g%6],'Ölçüm','Demo marka','M-'||(100+g%6),'SN-'||(n*100+g),
 ('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,(array['Kalite ekibi','Topoğrafya ekibi','Mekanik ekip','Elektrik ekip'])[1+g%4],12,date '2026-12-14'-(20+(n*g*37)%370),'KAL-'||(20000+n)||'-'||g,'f0000000-00ff-4000-8000-000000000010','IN_USE','Yıllık kalibrasyon planında.'
from generate_series(1,8) n, generate_series(1,15) g on conflict do nothing;
insert into qc_systems(id,org_id,project_id,code,name,kind,discipline,status,note)
select ('f0000000-0004-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 'SYS-'||g,(array['Ana yapı','Elektrik dağıtım sistemi','Su ve drenaj sistemi','Çevre ve altyapı','Yangın sistemi','Zayıf akım sistemi'])[g],(array['BUILDING','UTILITY','UTILITY','INFRA','UTILITY','UTILITY'])[g],(array['CIV','ELE','PIP','CIV','MEC','INS'])[g],
 case when n in (9,10) then 'PAC' else 'CONSTRUCTION' end,'Teslim paketi '||g
from generate_series(1,11) n, generate_series(1,6) g on conflict do nothing;
insert into ncr(id,org_id,project_id,number,title,discipline,location,wps_code,severity,raised_by,vendor_id,description,root_cause,corrective_action,containment,due_date,status,closed_date,created_at,category,root_cause_code,
 disposition,disposition_note,disposition_by,disposition_at,verification,verified_by,verified_at,approval_note,approved_by,approved_at,effectiveness_due,effectiveness_checked_at,effectiveness_result,effectiveness_note,effectiveness_by,backcharge,backcharge_vendor_id,currency,created_by,source,source_ref)
select ('f0000000-0005-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 'NCR-'||(20000+n)||'-'||lpad((g/9)::text,3,'0'),ac.activity||': '||(array['tolerans dışı imalat','eksik / hatalı uygulama','onaysız malzeme','test sonucu uygunsuz','belge eksikliği'])[1+(g/9)%5],
 (array['CIV','STR','MEC','GEN'])[ph],(array['A blok','B blok','Aks C-D / 3-5','Km 8+200','Kat 3','Teknik hacim','Açık saha'])[1+(n+g)%7],(array['02','03','06','07'])[ph],
 case when g%81=0 then 'critical' when g%27=0 then 'major' when g%18=0 then 'major' else 'minor' end,'Kalite kontrol mühendisi',v,
 'Muayenede "'||ac.activity||'" kalemi şartnameye uygun bulunmadı; ölçüm ve fotoğraflar kayda alındı.',
 (array['İmalat öncesi kontrol listesi uygulanmadı.','Ekip onaylı son çizim revizyonunu kullanmadı.','Tedarikçi parti sertifikası kontrol edilmeden sahaya alındı.','Hava koşulları için önlem alınmadı.','Disiplinler arası koordinasyon eksikti.'])[1+(g/9)%5],
 (array['Kusurlu bölüm sökülüp yeniden imal edilecek; ekip eğitimi verildi.','Revizyon dağıtım listesi güncellendi, eski paftalar toplatıldı.','Malzeme karantinaya alındı; giriş kalite adımı zorunlu yapıldı.','Döküm ve uygulama öncesi hava kontrolü formu eklendi.','Haftalık koordinasyon toplantısında çakışma kontrolü yapılacak.'])[1+(g/9)%5],
 'Alan işaretlendi, devam eden imalat durduruldu.',d+21,st,case when st='closed' then least(d+8+(g%40),date '2026-12-13') end,d::timestamptz+interval '11 hours',
 (array['workmanship','design','material','method','other'])[1+(g/9)%5],(array['WRK-01','DES-01','MAT-01','ENV-01','COO-01'])[1+(g/9)%5],
 (array['rework','repair','use_as_is','rework','scrap'])[1+(g/9)%5],'Mühendislik değerlendirmesi: tasarım gerekleri sağlanacak şekilde düzeltme uygulanır.','e646b180-f105-490f-95d4-8504ff78e46f',d::timestamptz+interval '2 days',
 case when st in ('closed','approval','verify') then 'Düzeltme sahada yerinde doğrulandı.' end,case when st in ('closed','approval') then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end,case when st in ('closed','approval') then d::timestamptz+interval '7 days' end,
 case when st='closed' then 'Kapanış uygun.' end,case when st='closed' then 'Kalite müdürü (demo)' end,case when st='closed' then least(d+8+(g%40),date '2026-12-13')::timestamptz end,
 case when st='closed' then d+50 end,case when st='closed' and d+50<date '2026-12-14' then d+50 end,case when st='closed' and d+50<date '2026-12-14' then case when g%63=0 then 'not_effective' else 'effective' end end,
 case when st='closed' and d+50<date '2026-12-14' then case when g%63=0 then 'Tekrar görüldü; ek eğitim planlandı.' else 'Tekrar görülmedi.' end end,case when st='closed' and d+50<date '2026-12-14' then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end,
 g%27=0,case when g%27=0 then v end,cur,'e646b180-f105-490f-95d4-8504ff78e46f','inspection',ac.activity
from (values (1,date '2025-03-03',date '2026-12-14',date '2027-09-30','TRY'),(2,'2024-09-02','2026-12-14','2027-12-31','USD'),(3,'2025-06-02','2026-12-14','2028-05-31','TRY'),(4,'2025-01-06','2026-12-14','2027-06-30','EUR'),(5,'2025-04-07','2026-12-14','2027-10-31','USD'),(6,'2024-11-04','2026-12-14','2027-11-30','TRY'),(7,'2025-09-01','2026-12-14','2028-12-31','EUR'),(8,'2025-02-03','2026-12-14','2028-01-31','USD'),(9,'2023-02-06','2025-12-19','2025-12-19','TRY'),(10,'2022-05-02','2025-06-27','2025-06-27','USD'),(11,'2026-11-02','2026-12-14','2029-03-31','TRY')) p(n,s,e,pe,cur)
cross join lateral generate_series(9,(e-s)*2/3,9) g
cross join lateral (select s+(g*3/2) d) x
cross join lateral (select least(4,1+4*(d-s)/(pe-s+1))::int ph) y
cross join lateral (select case when d<date '2026-12-14'-60 then case when n<9 and g%99=0 then 'action' else 'closed' end when d<date '2026-12-14'-20 then (array['closed','closed','verify','approval','action','open'])[1+(g/9)%6] else (array['open','action','open','draft'])[1+(g/9)%4] end st,
 ('f0000000-00ff-4000-8000-'||lpad((1+(n+g/9)%9)::text,12,'0'))::uuid v) z
join qc_itp_activities ac on ac.id=('f0000000-0003-4000-8000-'||lpad((n*10000+ph*10+1+(g/9)%4)::text,12,'0'))::uuid
on conflict do nothing;
insert into qc_inspections(id,org_id,number,kind,project_id,title,discipline,itp_id,activity_id,location_text,system_id,wps_code,cost_code,vendor_id,qty,unit,description,status,planned_at,submitted_at,attempt,result,result_note,items_total,items_failed,inspected_at,inspected_by,inspector_name,consultant_name,client_name,ncr_id,created_at)
select ('f0000000-0006-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',ac.form_type||'-'||(20000+n)||'-'||lpad(g::text,4,'0'),ac.form_type,
 ('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,ac.activity,(array['CIV','STR','MEC','GEN'])[ph],('f0000000-0002-4000-8000-'||lpad((n*1000+ph)::text,12,'0'))::uuid,ac.id,
 (array['A blok','B blok','Aks C-D / 3-5','Km 8+200','Kat 3','Teknik hacim','Açık saha'])[1+(n+g)%7],('f0000000-0004-4000-8000-'||lpad((n*1000+1+g%6)::text,12,'0'))::uuid,(array['02','03','06','07'])[ph],(array['01-010','03-100','05-020'])[1+g%3],
 ('f0000000-00ff-4000-8000-'||lpad((1+(n+g/9)%9)::text,12,'0'))::uuid,10+(g*7)%240,(array['m3','ton','m','adet'])[1+g%4],ac.activity||' için saha muayenesi; ilgili çizim ve form ekindedir.',
 case when d<=date '2026-12-12' then 'CLOSED' when d<=date '2026-12-14' then 'INSPECTED' else 'DRAFT' end,d::timestamptz+interval '10 hours',d::timestamptz-interval '20 hours',case when g%9=1 and g>9 then 2 else 1 end,
 case when d>date '2026-12-14' then null when g%9=0 then 'C' when g%7=0 then 'B' else 'A' end,case when g%9=0 then 'Uygun değil; NCR açıldı.' when g%7=0 then 'Küçük notlarla kabul.' else 'Uygun.' end,
 8,case when g%9=0 then 2 else 0 end,d::timestamptz+interval '14 hours','e646b180-f105-490f-95d4-8504ff78e46f','KK mühendisi (demo)','Müşavir temsilcisi (demo)','İşveren temsilcisi (demo)',
 case when g%9=0 then ('f0000000-0005-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid end,d::timestamptz-interval '2 days'
from (values (1,date '2025-03-03',date '2026-12-14',date '2027-09-30'),(2,'2024-09-02','2026-12-14','2027-12-31'),(3,'2025-06-02','2026-12-14','2028-05-31'),(4,'2025-01-06','2026-12-14','2027-06-30'),(5,'2025-04-07','2026-12-14','2027-10-31'),(6,'2024-11-04','2026-12-14','2027-11-30'),(7,'2025-09-01','2026-12-14','2028-12-31'),(8,'2025-02-03','2026-12-14','2028-01-31'),(9,'2023-02-06','2025-12-19','2025-12-19'),(10,'2022-05-02','2025-06-27','2025-06-27'),(11,'2026-11-02','2026-12-14','2029-03-31')) p(n,s,e,pe)
cross join lateral generate_series(1,(e-s)*2/3) g
cross join lateral (select s+(g*3/2) d) x
cross join lateral (select least(4,1+4*(d-s)/(pe-s+1))::int ph) y
join qc_itp_activities ac on ac.id=('f0000000-0003-4000-8000-'||lpad((n*10000+ph*10+1+case when g%9=0 then (g/9)%4 else g%4 end)::text,12,'0'))::uuid
on conflict do nothing;
commit;
