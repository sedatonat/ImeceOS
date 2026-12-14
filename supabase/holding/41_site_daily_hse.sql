-- Holding demo (site/quality, ids f0000000-…): insert-only, fictitious. Run in numeric order. Applied 2026-12-14.
begin;
with p(n,s,e,pe,cc,rest) as (values (1,date '2025-03-03',date '2026-12-14',date '2027-09-30','TR',7),(2,'2024-09-02','2026-12-14','2027-12-31','IQ',5),(3,'2025-06-02','2026-12-14','2028-05-31','TR',7),(4,'2025-01-06','2026-12-14','2027-06-30','RU',7),(5,'2025-04-07','2026-12-14','2027-10-31','IQ',5),(6,'2024-11-04','2026-12-14','2027-11-30','TR',7),(7,'2025-09-01','2026-12-14','2028-12-31','DE',7),(8,'2025-02-03','2026-12-14','2028-01-31','RU',7),(9,'2023-02-06','2025-12-19','2025-12-19','TR',7),(10,'2022-05-02','2025-06-27','2025-06-27','IQ',5),(11,'2026-11-02','2026-12-14','2029-03-31','TR',7))
insert into daily_reports(id,org_id,project_id,report_date,weather,temp_min,temp_max,wind,work_stopped_hours,work_done,planned_tomorrow,delays,incidents,visitors,status,created_by,created_at)
select ('f0000000-0010-4000-8000-'||lpad((n*10000+(d-s))::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,d,
 wx,t-4-h%3,t+4+h%4,case when sev then 'Kuvvetli' else (array['Sakin','Hafif','Orta'])[1+h%3] end,
 case when sev then 3+h%6 when t>=39 and h%3=0 then 2 else 0 end,
 ac[1+(d-s)%4]||' devam etti; '||ac[1+(d-s+1)%4]||' için hazırlık yapıldı. Sahada '||(case when n=11 then 120 else 180 end+h%220)||' kişi çalıştı.',
 ac[1+(d-s+1)%4]||' ve '||ac[1+(d-s+2)%4]||'.',
 case when sev then wx||' nedeniyle dış imalatlar kısmen durdu.' when h%11=0 then 'Malzeme sevkiyatı gecikti.' when h%13=0 then 'Onaylı çizim revizyonu bekleniyor.' when t>=39 and h%3=0 then 'Aşırı sıcak: öğle saatlerinde mola uzatıldı.' else 'Gecikme yok.' end,
 case when h%29=0 then 'Ramak kala bildirildi; kayıt açıldı.' else 'Olay yok.' end,
 case when h%9=0 then 'İşveren temsilcisi saha ziyareti' when h%7=0 then 'Müşavir ekibi' else 'Ziyaretçi yok' end,
 case when d>=date '2026-12-13' then 'submitted' else 'approved' end,'e646b180-f105-490f-95d4-8504ff78e46f',d::timestamptz+interval '18 hours'
from p cross join lateral generate_series(0,e-s) k cross join lateral (select s+k d) x
cross join lateral (select (hashtext(n||'-'||d::text)&2147483647) h, extract(month from d)::int m, least(4,1+4*(d-s)/(pe-s+1))::int ph) y
cross join lateral (select ((case cc when 'TR' then array[5,7,11,16,21,26,29,29,24,18,12,7] when 'IQ' then array[13,16,21,28,35,40,42,42,38,31,21,15] when 'RU' then array[-10,-8,-2,8,17,21,23,21,14,6,-1,-7] else array[3,4,8,12,17,20,22,22,18,13,7,4] end)[m]+(h/7)%5-2) t) z
cross join lateral (select h%23=0 or (cc in ('RU','DE') and m in (12,1,2) and h%9=0) sev) v
cross join lateral (select case when sev and t<3 then 'Yoğun kar ve don' when sev and cc='IQ' then 'Kum fırtınası' when sev then 'Sağanak yağış' when h%5=0 then case when t<2 then 'Kar yağışlı' when cc='IQ' and m between 5 and 9 then 'Açık, tozlu' else 'Yağmurlu' end when h%3=0 then 'Parçalı bulutlu' when t>=36 then 'Açık, çok sıcak' else 'Açık' end wx) w
cross join lateral (select array_agg(activity order by seq) ac from qc_itp_activities where itp_id=('f0000000-0002-4000-8000-'||lpad((n*1000+ph)::text,12,'0'))::uuid) a
where extract(isodow from d)<>rest
on conflict do nothing;
insert into daily_report_lines(id,org_id,report_id,category,description,qty,unit,vendor,wps_code)
select ('f0000000-0011-4000-8000-'||right(r.id::text,11)||l)::uuid,r.org_id,r.id,(array['progress','concrete','material','delay'])[l],
 case l when 1 then split_part(r.work_done,' devam',1) when 2 then 'Beton dökümü C30/37' when 3 then (array['Nervürlü demir teslimi','Kablo ve tava teslimi','Boru ve fitting teslimi','Kalıp malzemesi teslimi'])[1+h%4] else case when r.work_stopped_hours>0 then 'Hava koşulu kaynaklı duruş' else 'Ekip ve ekipman sevki takibi' end end,
 case l when 1 then 20+h%180 when 2 then 15+h%220 when 3 then 2+h%40 else r.work_stopped_hours end,(array['m2','m3','ton','saat'])[l],
 (array['Kuzey Kalıp (demo)','Dicle Beton (demo)','Doruk Demir (demo)','Volga Montaj (demo)'])[l],(array['03','03','02','01'])[l]
from daily_reports r cross join generate_series(1,4) l cross join lateral (select hashtext(r.id::text||l)&2147483647 h) x
where r.id::text like 'f0000000-0010-%'
on conflict do nothing;
with p(n,s,e) as (values (1,date '2025-03-03',date '2026-12-14'),(2,'2024-09-02','2026-12-14'),(3,'2025-06-02','2026-12-14'),(4,'2025-01-06','2026-12-14'),(5,'2025-04-07','2026-12-14'),(6,'2024-11-04','2026-12-14'),(7,'2025-09-01','2026-12-14'),(8,'2025-02-03','2026-12-14'),(9,'2023-02-06','2025-12-19'),(10,'2022-05-02','2025-06-27'),(11,'2026-11-02','2026-12-14'))
insert into hse_events(id,org_id,project_id,number,event_date,event_type,severity,location,description,injured_count,lost_days,vendor_id,root_cause,actions,status,created_at)
select ('f0000000-0012-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'HSE-'||(20000+n)||'-'||lpad(g::text,4,'0'),d,ty,
 case when ty in ('lti','medical') then 'high' when ty in ('near_miss','property') then (array['medium','high','medium'])[1+h%3] else (array['low','low','medium'])[1+h%3] end,
 (array['A blok','B blok','Kazı alanı','Türbin binası','Depo sahası','Kat 3','Şantiye yolu'])[1+h%7],
 case ty when 'observation' then (array['Yüksekte emniyet kemeri bağlanmadan çalışma gözlendi.','Kazı kenarında korkuluk eksikti.','Elektrik panosu kapağı açık bırakılmıştı.','Yürüyüş yolunda malzeme istifi vardı.','KKD eksikliği: baret / gözlük.'])[1+h%5]
  when 'near_miss' then (array['Vinç yükü altından personel geçti.','Kalıp panosu düşme tehlikesi atlatıldı.','Geri manevra yapan kamyon yayaya yaklaştı.','Enerjili kabloya kazı sırasında yaklaşıldı.'])[1+h%4]
  when 'first_aid' then 'El / parmakta küçük kesik; revirde pansuman yapıldı.' when 'medical' then 'Göze çapak kaçtı; hastanede tedavi edildi.' when 'lti' then 'Seyyar merdivenden düşme sonucu ayak bileği incinmesi.' when 'property' then 'İş makinesi geçici çite ve aydınlatma direğine çarptı.' else 'Hidrolik yağ sızıntısı toprağa döküldü.' end,
 case when ty in ('first_aid','medical','lti') then 1 else 0 end,case when ty='lti' then 4+h%18 else 0 end,('f0000000-00ff-4000-8000-'||lpad((1+h%9)::text,12,'0'))::uuid,
 (array['Talimata uyulmaması','Yetersiz alan düzeni','Toolbox eğitimi eksikliği','Eksik koruyucu önlem','Gözetim yetersizliği'])[1+h%5],
 (array['Ekip uyarıldı ve eğitim verildi.','Alan bariyerlendi.','Toolbox konuşması yapıldı.','Korkuluk ve işaretleme tamamlandı.','Makine kontrol listesi yenilendi.'])[1+h%5],
 case when d<date '2026-12-14'-30 then 'closed' when h%3=0 then 'investigation' when h%3=1 then 'open' else 'closed' end,d::timestamptz+interval '12 hours'
from p cross join lateral generate_series(1,(e-s)/3) g cross join lateral (select s+g*3-(g%2) d, hashtext('h'||n||'-'||g)&2147483647 h) x
cross join lateral (select case when g%97=0 then 'lti' when h%100<58 then 'observation' when h%100<83 then 'near_miss' when h%100<93 then 'first_aid' when h%100<95 then 'medical' when h%100<98 then 'property' else 'environment' end ty) t
on conflict do nothing;
insert into hse_risk_assessments(id,org_id,project_id,number,title,activity,location,status,valid_until,prepared_by,approved_by,approved_at,decision_note,created_at)
select ('f0000000-0013-4000-8000-'||lpad((n*100+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'RA-'||(20000+n)||'-'||lpad(g::text,2,'0'),
 a||' risk değerlendirmesi',a,'Tüm şantiye','approved',case when n in (9,10) then date '2025-12-31' else date '2027-12-31' end,'e646b180-f105-490f-95d4-8504ff78e46f','e646b180-f105-490f-95d4-8504ff78e46f',timestamptz '2026-01-05','Kontrol önlemleri yeterli.',timestamptz '2026-01-02'
from generate_series(1,11) n, unnest(array['Sıcak iş','Yüksekte çalışma','Kapalı alan','Kazı','Elektrik / LOTO','Kritik kaldırma','Genel saha işleri']) with ordinality u(a,g)
on conflict do nothing;
insert into hse_risk_items(id,org_id,assessment_id,hazard,consequence,likelihood,severity,controls,residual_likelihood,residual_severity,sort)
select ('f0000000-0014-4000-8000-'||right(r.id::text,11)||i)::uuid,r.org_id,r.id,(array['Düşme','Cisim düşmesi','Yangın / patlama','Elektrik çarpması','Ezilme / sıkışma'])[i],(array['Ağır yaralanma','Yaralanma','Yanık, mal hasarı','Ölümcül yaralanma','Uzuv yaralanması'])[i],
 2+i%3,3+i%3,(array['Korkuluk, yaşam hattı ve emniyet kemeri','Alan kapatma ve baret zorunluluğu','Yangın gözcüsü ve söndürücü','LOTO ve yetkili personel','İşaretçi ve güvenli mesafe'])[i],1,2+i%3,i
from hse_risk_assessments r, generate_series(1,5) i where r.id::text like 'f0000000-0013-%'
on conflict do nothing;
with p(n,s,e) as (values (1,date '2025-03-03',date '2026-12-14'),(2,'2024-09-02','2026-12-14'),(3,'2025-06-02','2026-12-14'),(4,'2025-01-06','2026-12-14'),(5,'2025-04-07','2026-12-14'),(6,'2024-11-04','2026-12-14'),(7,'2025-09-01','2026-12-14'),(8,'2025-02-03','2026-12-14'),(9,'2023-02-06','2025-12-19'),(10,'2022-05-02','2025-06-27'),(11,'2026-11-02','2026-12-14'))
insert into work_permits(id,org_id,project_id,number,permit_type,location,description,valid_from,valid_to,issuer,receiver,status,risk_assessment_id,closed_by,closed_at,close_note,created_at)
select ('f0000000-0015-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'PTW-'||(20000+n)||'-'||lpad(g::text,4,'0'),
 (array['hot','height','confined','excavation','electrical','lifting','general'])[k],(array['A blok','B blok','Kazı alanı','Teknik hacim','Açık saha'])[1+g%5],
 (array['Kaynak ve kesme işi','İskele üzerinde montaj','Tank içi çalışma','Kanal kazısı','Pano bağlantısı','Ağır ekipman kaldırma','Genel saha çalışması'])[k]||'; önlemler risk değerlendirmesine göre alınacaktır.',
 d::timestamptz+interval '8 hours',d::timestamptz+interval '18 hours','İSG uzmanı (demo)','Ekip formeni (demo)',case when d>=date '2026-12-14' then 'open' when g%71=0 then 'cancelled' else 'closed' end,
 ('f0000000-0013-4000-8000-'||lpad((n*100+k)::text,12,'0'))::uuid,case when d<date '2026-12-14' and g%71<>0 then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end,case when d<date '2026-12-14' and g%71<>0 then d::timestamptz+interval '18 hours' end,
 case when d<date '2026-12-14' then case when g%71=0 then 'Hava koşulu nedeniyle iptal.' else 'Alan temiz bırakıldı.' end end,d::timestamptz+interval '7 hours'
from p cross join lateral generate_series(0,(e-s)/2) g cross join lateral (select s+g*2 d,1+g%7 k) x
on conflict do nothing;
with p(n,s,e) as (values (1,date '2025-03-03',date '2026-12-14'),(2,'2024-09-02','2026-12-14'),(3,'2025-06-02','2026-12-14'),(4,'2025-01-06','2026-12-14'),(5,'2025-04-07','2026-12-14'),(6,'2024-11-04','2026-12-14'),(7,'2025-09-01','2026-12-14'),(8,'2025-02-03','2026-12-14'),(9,'2023-02-06','2025-12-19'),(10,'2022-05-02','2025-06-27'),(11,'2026-11-02','2026-12-14'))
insert into walkdowns(id,org_id,project_id,number,walk_date,zone,category,observation,recommendation,vendor_id,owner,due_date,closure_note,closed_date,status,created_at)
select ('f0000000-0016-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'WD-'||(20000+n)||'-'||lpad(g::text,4,'0'),d,
 (array['Bodrum','Kat 1','Kat 3','Cephe','Depo sahası','Teknik hacim'])[1+g%6],(array['housekeeping','fall','storage','fire','access','equipment','electrical'])[k],
 (array['Moloz ve atık çalışma alanında bırakılmış.','Döşeme boşluğu kapatılmamış.','Malzeme istifi devrilme riski taşıyor.','Yanıcı malzeme ateşli işe yakın.','Kaçış yolu kapalı.','İskele etiketi güncel değil.','Uzatma kablosu yerden geçirilmiş.'])[k],
 (array['Gün sonu temizliği zorunlu olsun.','Kapak ve korkuluk takılsın.','İstif yüksekliği sınırlansın.','Malzeme uzaklaştırılsın.','Yol açılsın ve işaretlensin.','İskele kontrol edilsin.','Askı ile taşınsın.'])[k],
 ('f0000000-00ff-4000-8000-'||lpad((1+g%9)::text,12,'0'))::uuid,'Saha şefi (demo)',d+7,case when cl then 'Düzeltildi, fotoğraf arşivde.' end,case when cl then least(d+3+g%9,date '2026-12-14') end,
 case when cl then 'closed' when g%2=0 then 'in_progress' else 'open' end,d::timestamptz+interval '10 hours'
from p cross join lateral generate_series(0,(e-s)/4) g cross join lateral (select s+g*4 d,1+(g+n)%7 k) x cross join lateral (select d<date '2026-12-14'-21 and not (n<9 and g%41=0) or (d<date '2026-12-14'-5 and g%3=0) cl) c
on conflict do nothing;
with p(n,s,e,cc) as (values (1,date '2025-03-03',date '2026-12-14','TR'),(2,'2024-09-02','2026-12-14','IQ'),(3,'2025-06-02','2026-12-14','TR'),(4,'2025-01-06','2026-12-14','RU'),(5,'2025-04-07','2026-12-14','IQ'),(6,'2024-11-04','2026-12-14','TR'),(7,'2025-09-01','2026-12-14','DE'),(8,'2025-02-03','2026-12-14','RU'),(9,'2023-02-06','2025-12-19','TR'),(10,'2022-05-02','2025-06-27','IQ'),(11,'2026-11-02','2026-12-14','TR'))
insert into climate_logs(id,org_id,project_id,number,log_date,area,t_min,t_max,rh_min,rh_max,limit_note,notes,status,created_at)
select ('f0000000-0017-4000-8000-'||lpad((n*10000+g*2+a)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'IKL-'||(20000+n)||'-'||lpad((g*2+a)::text,4,'0'),d,(array['main','chemical'])[a],
 t,t+6,35+g%15,60+g%20+case when out then 15 else 0 end,'5–30 °C, bağıl nem en fazla %75',case when out then 'Havalandırma / ısıtma artırıldı.' else 'Ölçüm normal.' end,case when out then 'action' else 'ok' end,d::timestamptz+interval '8 hours'
from p cross join lateral generate_series(0,(e-s)/7) g cross join generate_series(1,2) a cross join lateral (select s+g*7 d) x
cross join lateral (select 14+case when extract(month from d) between 6 and 8 then case when cc='IQ' then 14 else 7 end when extract(month from d) in (12,1,2) then -4 else 2 end t) y cross join lateral (select t+6>30 or (g+a)%19=0 out) z
on conflict do nothing;
with p(n,s,e) as (values (1,date '2025-03-03',date '2026-12-14'),(2,'2024-09-02','2026-12-14'),(3,'2025-06-02','2026-12-14'),(4,'2025-01-06','2026-12-14'),(5,'2025-04-07','2026-12-14'),(6,'2024-11-04','2026-12-14'),(7,'2025-09-01','2026-12-14'),(8,'2025-02-03','2026-12-14'),(9,'2023-02-06','2025-12-19'),(10,'2022-05-02','2025-06-27'),(11,'2026-11-02','2026-12-14'))
insert into waste_tickets(id,org_id,project_id,number,ticket_date,vendor_id,waste_type,container,ticket_no,qty,unit,invoice_no,so_ref,notes,status,created_at)
select ('f0000000-0018-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'ATK-'||(20000+n)||'-'||lpad(g::text,4,'0'),d,'f0000000-00ff-4000-8000-000000000011',
 (array['mixed','domestic','hazardous','cardboard','wood','metal','mixed'])[1+g%7],(array['10 m3 konteyner','Çöp kamyonu','Kapalı varil'])[1+g%3],'F-'||(n*10000+g),1+g%6,(array['sefer','m3','ton'])[1+g%3],
 case when d<date '2026-11-30' then 'INV-'||(20000+n)||'-'||to_char(d,'YYMM') end,case when d<date '2026-11-30' then 'SO-'||(20000+n)||'-'||to_char(d,'YYMM') end,
 case when g%53=0 then 'Fiş miktarı faturayla uyuşmuyor.' else 'Fiş saha kapısında onaylandı.' end,case when d>=date '2026-11-30' then 'open' when g%53=0 then 'disputed' else 'closed' end,d::timestamptz+interval '15 hours'
from p cross join lateral generate_series(0,(e-s)/4) g cross join lateral (select s+g*4 d) x
on conflict do nothing;
with p(n,s,e,pe) as (values (1,date '2025-03-03',date '2026-12-14',date '2027-09-30'),(2,'2024-09-02','2026-12-14','2027-12-31'),(3,'2025-06-02','2026-12-14','2028-05-31'),(4,'2025-01-06','2026-12-14','2027-06-30'),(5,'2025-04-07','2026-12-14','2027-10-31'),(6,'2024-11-04','2026-12-14','2027-11-30'),(7,'2025-09-01','2026-12-14','2028-12-31'),(8,'2025-02-03','2026-12-14','2028-01-31'),(9,'2023-02-06','2025-12-19','2025-12-19'),(10,'2022-05-02','2025-06-27','2025-06-27'),(11,'2026-11-02','2026-12-14','2029-03-31'))
insert into concrete_orders(id,org_id,project_id,number,pour_date,planned_time,crew,element,location,grade,qty_ordered,vendor_id,qty_delivered,truck_count,ticket_nos,po_ref,qty_invoiced,notes,status,created_at)
select ('f0000000-0019-4000-8000-'||lpad((n*10000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'BTN-'||(20000+n)||'-'||lpad(g::text,4,'0'),d,(array['08:00','10:30','13:00','15:00'])[1+g%4],
 'Beton ekibi '||(1+g%3),case when d-s<(pe-s)/5 then (array['temel','grobeton'])[1+g%2] else (array['kolon','perde','doseme','kiris','peyzaj'])[1+g%5] end,(array['A blok','B blok','Aks C-D','Km 8+200','Kat 3'])[1+g%5],
 (array['C30/37 XC4 S4','C35/45 XF3 S4','C25/30 XC2 S3','C16/20 grobeton'])[1+g%4],q,'f0000000-00ff-4000-8000-000000000003',case when past then q+(g%5-2)*0.5 end,case when past then ceil(q/8.0)::int end,
 case when past then 'TTN-'||(n*100000+g)||' … '||(n*100000+g+9) end,case when past then 'PO-BTN-'||(20000+n)||'-'||to_char(d,'YYMM') end,case when d<date '2026-11-15' then q+(g%5-2)*0.5 end,
 case when g%31=0 then 'Pompa arızası nedeniyle döküm 1 saat gecikti.' else 'Numune alındı.' end,case when d<date '2026-11-15' then 'closed' when d<date '2026-12-05' then 'po_open' when past then 'poured' when g%2=0 then 'approved' else 'ordered' end,d::timestamptz-interval '1 day'
from p cross join lateral generate_series(1,(e-s)/2+3) g cross join lateral (select s+g*2-1 d, 20+(g*13+n*7)%180 q) x cross join lateral (select d<=date '2026-12-14' past) y
where d<=least(e+5,date '2026-12-19') and d-s<(pe-s)*4/5 and (e=date '2026-12-14' or d<=e)
on conflict do nothing;
insert into qc_tests(id,org_id,number,project_id,test_type,title,inspection_id,location_text,wps_code,sample_ref,sampled_on,due_on,tested_on,lab_vendor_id,spec_text,spec_min,unit,result_value,report_no,note,created_by,created_at)
select ('f0000000-0007-4000-8000-'||right(c.id::text,12))::uuid,c.org_id,'TST-'||substr(c.number,5),c.project_id,'CONCRETE_28','Beton küp 28 gün '||split_part(c.grade,' ',1),null,c.location,'03','N-'||right(c.number,4)||'-'||left(c.number,9),c.pour_date,c.pour_date+28,
 case when c.pour_date+28<=date '2026-12-14' then c.pour_date+28 end,'f0000000-00ff-4000-8000-000000000010','Karakteristik dayanım ≥ 30 MPa',30,'MPa',
 case when c.pour_date+28<=date '2026-12-14' then case when h%90=0 then 27.5 else 33+h%120/10.0 end end,case when c.pour_date+28<=date '2026-12-14' then 'LAB-'||substr(c.number,5) end,'7 küp numune alındı.','e646b180-f105-490f-95d4-8504ff78e46f',c.created_at
from concrete_orders c cross join lateral (select hashtext(c.id::text)&2147483647 h) x where c.id::text like 'f0000000-0019-%' and c.pour_date<=date '2026-12-14'
on conflict do nothing;
commit;
