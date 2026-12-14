-- Holding demo (site/quality, ids f0000000-…): insert-only, fictitious. Run in numeric order. Applied 2026-12-14.
begin;
insert into qc_punch(id,org_id,number,project_id,title,description,category,discipline,location_text,system_id,vendor_id,status,due_date,root_cause,inspection_id,cost_est,currency,backcharge,response,ready_at,closed_at,created_at)
select ('f0000000-0008-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','PL-'||(20000+n)||'-'||lpad(g::text,4,'0'),('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 (array['Kapı kasası boya rötuşu','Korkuluk montajı eksik','Menfez kapağı takılmamış','Aydınlatma armatürü çalışmıyor','Derz dolgusu eksik','Vana etiketi yok','Kablo rakoru sızdırmazlığı eksik','Şap yüzeyinde çatlak'])[1+g%8],
 'Teslim öncesi gezide tespit edildi; fotoğraf ve konum kayda alındı.',(array['B','A','C','B','C'])[1+g%5],(array['ARC','CIV','MEC','ELE','ARC','PIP','ELE','CIV'])[1+g%8],(array['A blok','B blok','Kat 2','Teknik hacim','Açık saha'])[1+g%5]||' · mahal '||(g%40+1),
 ('f0000000-0004-4000-8000-'||lpad((n*1000+1+g%6)::text,12,'0'))::uuid,('f0000000-00ff-4000-8000-'||lpad((1+g%9)::text,12,'0'))::uuid,st,d+14,(array['WRK-01','WRK-02','MAT-02','COO-01'])[1+g%4],
 ('f0000000-0006-4000-8000-'||lpad((n*10000+1+g%200)::text,12,'0'))::uuid,100+(g*37)%2400,cur,g%23=0,case when st in ('CLOSED','READY') then 'Düzeltme tamamlandı.' when st='DISPUTED' then 'Kapsam dışı olduğu düşünülüyor.' else 'Ekip planlandı.' end,
 case when st in ('CLOSED','READY') then (d+9)::timestamptz end,case when st='CLOSED' then (d+11)::timestamptz end,d::timestamptz+interval '9 hours'
from (values (1,date '2026-12-01',150,'TRY'),(2,'2026-12-01',90,'USD'),(3,'2026-12-01',70,'TRY'),(4,'2026-12-01',260,'EUR'),(5,'2026-12-01',60,'USD'),(6,'2026-12-01',150,'TRY'),(8,'2026-12-01',70,'USD'),(9,'2025-12-05',350,'TRY'),(10,'2025-06-10',350,'USD')) p(n,e,c,cur)
cross join lateral generate_series(1,c) g cross join lateral (select e-(g*180/c) d) x
cross join lateral (select case when n in (9,10) or d<date '2026-10-01' and g%29<>0 then 'CLOSED' else (array['OPEN','OPEN','READY','CLOSED','CLOSED','CLOSED','NOT_ACCEPTED','DRAFT','DISPUTED'])[1+g%9] end st) s
on conflict do nothing;
insert into qc_certificates(id,org_id,number,project_id,system_id,kind,status,exceptions,signed_by_contractor,signed_by_client,client_party,created_by,created_at)
select ('f0000000-0009-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','CRT-'||(20000+n)||'-'||g,('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 ('f0000000-0004-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,case when g in (2,3,5,6) then 'MC' else 'PAC' end,'DRAFT','Açık punch maddeleri ek listededir.','Proje müdürü (demo)','İşveren temsilcisi (demo)','CLIENT','e646b180-f105-490f-95d4-8504ff78e46f',
 case n when 9 then timestamptz '2025-12-10' when 10 then timestamptz '2025-06-20' else timestamptz '2026-12-01' end
from unnest(array[4,9,10]) n, generate_series(1,6) g on conflict do nothing;
insert into qc_audits(id,org_id,number,project_id,kind,title,standard,scope,auditee_vendor_id,planned_on,done_on,lead_auditor,status,summary,created_at)
select ('f0000000-000a-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','AUD-'||(20000+n)||'-'||lpad(g::text,2,'0'),('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 (array['INTERNAL','SUBCON','CLIENT','SUPPLIER'])[1+g%4],(array['İç kalite tetkiki','Taşeron kalite tetkiki','İşveren tetkiki','Tedarikçi tetkiki'])[1+g%4],'ISO 9001:2015','Saha kalite süreçleri ve kayıtları',
 ('f0000000-00ff-4000-8000-'||lpad((1+g%9)::text,12,'0'))::uuid,d,case when d<=date '2026-12-14' then d end,'Baş tetkikçi (demo)',case when d>date '2026-12-14' then 'PLANNED' when d>date '2026-10-15' then 'REPORTED' else 'CLOSED' end,
 case when d<=date '2026-12-14' then 'Süreçler genel olarak uygun; bulgular takip listesinde.' else 'Planlandı.' end,(d-14)::timestamptz
from (values (1,date '2025-04-01',date '2027-02-28'),(2,'2024-10-01','2027-02-28'),(3,'2025-07-01','2027-02-28'),(4,'2025-02-01','2027-02-28'),(5,'2025-05-01','2027-02-28'),(6,'2024-12-01','2027-02-28'),(7,'2025-10-01','2027-02-28'),(8,'2025-03-01','2027-02-28'),(9,'2023-03-01','2025-12-01'),(10,'2022-06-01','2025-05-30')) p(n,s,e)
cross join lateral generate_series(0,(e-s)/60) g cross join lateral (select s+g*60 d) x
on conflict do nothing;
insert into qc_findings(id,org_id,number,audit_id,project_id,grade,requirement,description,root_cause,correction,corrective_action,owner_name,vendor_id,due_date,status,effective,verified_at,created_at)
select ('f0000000-000b-4000-8000-'||right(a.id::text,11)||g)::uuid,a.org_id,'CAR-'||substr(a.number,5)||'-'||g,a.id,a.project_id,(array['MINOR','OBS','MAJOR'])[g],'ISO 9001 md. '||(array['7.5','8.5','10.2'])[g],
 (array['Güncel olmayan çizim sahada kullanılıyor.','Kalibrasyon etiketleri okunmuyor.','Uygunsuzluk kapanışları gecikiyor.'])[g],(array['MGT-01','EQP-01','MGT-02'])[g],'Anında düzeltme yapıldı.','Takip listesi ve haftalık kontrol uygulanacak.','Şantiye kalite şefi (demo)',a.auditee_vendor_id,a.done_on+30,
 case when a.done_on<date '2026-10-01' then 'CLOSED' else (array['OPEN','ACTION','VERIFY'])[g] end,case when a.done_on<date '2026-10-01' then true else false end,case when a.done_on<date '2026-10-01' then a.done_on+45 end,a.done_on::timestamptz
from qc_audits a, generate_series(1,3) g where a.id::text like 'f0000000-000a-%' and a.done_on is not null
on conflict do nothing;
insert into qc_tests(id,org_id,number,project_id,test_type,title,inspection_id,location_text,wps_code,sample_ref,sampled_on,due_on,tested_on,lab_vendor_id,spec_text,spec_min,unit,result_value,report_no,note,created_by,created_at)
select ('f0000000-001a-4000-8000-'||right(i.id::text,12))::uuid,i.org_id,'TSI-'||substr(i.number,6),i.project_id,'SITE',i.title,i.id,i.location_text,i.wps_code,'S-'||right(i.id::text,6),i.planned_at::date,i.planned_at::date+3,
 case when i.result is not null then i.planned_at::date+1 end,'f0000000-00ff-4000-8000-000000000010','Kabul kriteri ≥ 95 (%)',95,'%',case when i.result='C' then 91 when i.result is not null then 96+length(i.title)%4 end,
 case when i.result is not null then 'RPR-'||right(i.id::text,6) end,'Müşavir huzurunda yapıldı.','e646b180-f105-490f-95d4-8504ff78e46f',i.created_at
from qc_inspections i where i.id::text like 'f0000000-0006-%' and i.kind='TEST'
on conflict do nothing;
insert into inspection_requests(id,org_id,project_id,number,discipline,activity,location,wps_code,itp_ref,requested_date,inspection_date,inspector,result,notes,created_at)
select ('f0000000-000c-4000-8000-'||right(i.id::text,12))::uuid,i.org_id,i.project_id,'IR-'||substr(i.number,position('-' in i.number)+1),i.discipline,i.title,i.location_text,i.wps_code,(select number from qc_itps t where t.id=i.itp_id),
 i.planned_at::date-2,case when i.result is not null then i.planned_at::date end,'Müşavir temsilcisi (demo)',case i.result when 'A' then 'accepted' when 'B' then 'accepted_comments' when 'C' then 'rejected' else 'pending' end,i.result_note,i.created_at
from qc_inspections i where i.id::text like 'f0000000-0006-%' and right(i.id::text,1) in ('1','6')
on conflict do nothing;
with p(n,s,e) as (values (1,date '2025-03-03',date '2026-12-14'),(2,'2024-09-02','2026-12-14'),(3,'2025-06-02','2026-12-14'),(4,'2025-01-06','2026-12-14'),(5,'2025-04-07','2026-12-14'),(6,'2024-11-04','2026-12-14'),(7,'2025-09-01','2026-12-14'),(8,'2025-02-03','2026-12-14'),(9,'2023-02-06','2025-12-19'),(10,'2022-05-02','2025-06-27'),(11,'2026-11-02','2026-12-14'))
insert into authority_notices(id,org_id,project_id,number,issuer,notice_no,issued_date,due_date,discipline,location,title,description,vendor_id,response,closed_date,status,created_at)
select ('f0000000-000d-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'TAL-'||(20000+n)||'-'||lpad(g::text,3,'0'),(array['client','authority','client','insurer','internal'])[1+g%5],'SI-'||(n*1000+g),d,d+14,(array['CIV','GEN','ARC','MEC','ELE'])[1+g%5],'Şantiye geneli',
 (array['İskele korkuluklarının tamamlanması','Saha tahliye planının güncellenmesi','Cephe numunesinin yenilenmesi','Yangın tüplerinin yerleşimi','Geçici elektrik panolarının yenilenmesi'])[1+g%5],'Written instruction received on site; action and evidence requested within the period.',
 ('f0000000-00ff-4000-8000-'||lpad((1+g%9)::text,12,'0'))::uuid,case when cl then 'Completed; photos submitted.' else 'Action in progress.' end,case when cl then d+10 end,case when cl then 'closed' when g%2=0 then 'open' else 'in_progress' end,d::timestamptz
from p cross join lateral generate_series(0,(e-s)/12) g cross join lateral (select s+g*12 d) x cross join lateral (select d<date '2026-11-15' and g%19<>0 cl) c
on conflict do nothing;
insert into handovers(id,org_id,project_id,number,package,discipline,location,planned_date,handover_date,client_rep,qty_note,open_points,act_signed,status,created_at)
select ('f0000000-001b-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'TES-'||(20000+n)||'-'||lpad(g::text,3,'0'),
 (array['Seramik ve kaplama yedekleri','Aydınlatma armatürleri','Pompa ve vana yedekleri','Kapı donanımları','Yangın ekipmanları','Pano ve şalt yedekleri'])[1+g%6],(array['ARC','ELE','PIP','ARC','MEC','ELE'])[1+g%6],'İşveren deposu '||(1+g%3),e-g*5,
 case when st in ('signed','delivered','partial') then e-g*5+1 end,'İşveren işletme birimi (demo)',(20+g*7%300)||' kalem, sözleşme yedek listesine göre',case when st='signed' then 'Açık nokta yok.' else 'Etiket ve belge eksikleri takipte.' end,case when st='signed' then e-g*5+3 end,st,(e-g*5-20)::timestamptz
from (values (1,date '2027-01-15',12),(4,'2027-02-15',30),(6,'2027-01-30',10),(9,'2025-12-10',60),(10,'2025-06-20',60),(2,'2027-03-01',10)) p(n,e,c) cross join lateral generate_series(1,c) g
cross join lateral (select case when e-g*5>date '2026-12-14' then 'planned' when n in (9,10) then 'signed' else (array['signed','delivered','partial','waiting_client'])[1+g%4] end st) s
on conflict do nothing;
insert into lessons_learned(id,org_id,project_id,number,area,title,what_happened,root_cause,root_cause_code,impact,lesson,action,owner,ref_doc,tags,status,created_at)
select ('f0000000-001c-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'DRS-'||(20000+n)||'-'||lpad(g::text,3,'0'),
 (array['satinalma','ambar','lojistik','kalite','saha','sozlesme','genel'])[1+g%7],t||' ('||(20000+n)||')',t||' olayı yaşandı; ekip geçici çözüm uygulamak zorunda kaldı.','Erken planlama ve koordinasyon eksikliği.',(array['MGT-01','COO-01','MAT-03','MET-02','DES-02','ENV-01'])[1+g%6],
 (2+g%12)||' gün gecikme ve ek maliyet','Kritik kalemler ihale aşamasında işaretlenmeli ve haftalık izlenmeli.','Kontrol listesi ve şablon güncellendi.',(array['Satın alma','Depo','Lojistik','Kalite','Saha','Sözleşme','Proje yönetimi'])[1+g%7]||' müdürü (demo)','NCR-'||(20000+n)||'-'||lpad((1+g%20)::text,3,'0'),'gecikme, tedarik, koordinasyon',
 case when g%9=0 then 'review' when g%5=0 then 'embedded' else 'published' end,case when n=9 then timestamptz '2025-10-01' when n=10 then timestamptz '2025-05-01' else timestamptz '2026-11-01' end-make_interval(days=>g*11)
from generate_series(1,10) n, generate_series(1,30) g cross join lateral (select (array['Uzun terminli ekipman geç sipariş edildi','Ambarda etiketsiz malzeme karıştı','Gümrükte belge eksikliği sevkiyatı bekletti','Onaysız revizyonla imalat yapıldı','Kış betonu önlemleri geç alındı','Taşeron kapsamında boşluk kaldı','İşveren onayları geç geldi','Vinç planlaması çakıştı'])[1+(g+n)%8] t) x
on conflict do nothing;
with p(n,s,e) as (values (1,date '2025-03-03',date '2026-12-14'),(2,'2024-09-02','2026-12-14'),(3,'2025-06-02','2026-12-14'),(4,'2025-01-06','2026-12-14'),(5,'2025-04-07','2026-12-14'),(6,'2024-11-04','2026-12-14'),(7,'2025-09-01','2026-12-14'),(8,'2025-02-03','2026-12-14'),(9,'2023-02-06','2025-12-19'),(10,'2022-05-02','2025-06-27'),(11,'2026-11-02','2026-12-14'))
insert into meeting_actions(id,org_id,project_id,number,meeting_ref,meeting_date,item_no,title,description,discipline,owner,due_date,closed_date,status,created_at)
select ('f0000000-001d-4000-8000-'||lpad((n*10000+w*10+i)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'AKS-'||(20000+n)||'-'||lpad((w*10+i)::text,5,'0'),'MOM-'||(20000+n)||'-'||lpad(w::text,3,'0'),d,w||'.'||i,
 t,t||' konusunda sorumlu birim durum bildirecek ve kanıt paylaşacak.',(array['CIV','MEC','ELE','GEN'])[i],(array['Planlama','Tasarım ofisi','Satın alma','Saha ekibi'])[1+(w+i)%4],d+7*i,case when cl then d+6*i end,
 case when cl then 'closed' when d+7*i<date '2026-12-14' then 'open' else 'in_progress' end,d::timestamptz
from p cross join lateral generate_series(1,(e-s)/7) w cross join generate_series(1,4) i cross join lateral (select s+w*7 d) x
cross join lateral (select (array['Revize kalıp çizimlerinin sahaya dağıtılması','Kazan dairesi ekipman yerleşim onayının alınması','Kablo tavası güzergah çakışmasının çözülmesi','Beton döküm programının güncellenmesi','Asansör tedarikçisi teknik soru listesinin yanıtlanması','Yangın pompası siparişinin teyidi','Cephe mock-up onayının tamamlanması','İş programı kurtarma planının sunulması'])[1+(n+w*3+i)%8] t) y
cross join lateral (select d+7*i<date '2026-12-07' and (w+i*5+n)%23<>0 cl) c
on conflict do nothing;
insert into coord_items(id,org_id,number,project_id,title,description,ref_no,status,waiting_on,hold_reason,priority,urgent,originator,assignee,initial_due,revised_due,meetings,nudges,last_update_at,closed_at,created_at)
select ('f0000000-001e-4000-8000-'||lpad((n*1000+g)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','KRD-'||(20000+n)||'-'||lpad(g::text,3,'0'),('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 (array['Şaft ölçüleri netleştirme','Geçici enerji kapasite artışı','Vinç kurulum izni','Malzeme numune onayı','Çizim revizyonu talebi','Taşeron mobilizasyonu','Gümrük belgesi tamamlama'])[1+g%7]||' · '||g,
 'Disiplinler arası koordinasyon gerektiren açık konu; takip kartı.','RFI-'||(20000+n)||'-'||g,st,(array['Employer','Design office','Vendor','Contracts department','Head office (HQ)','Quality'])[1+g%6],case when st='hold' then 'İşveren kararı bekleniyor.' else '—' end,
 (array['normal','high','normal','highest','low'])[1+g%5],g%11=0,'e646b180-f105-490f-95d4-8504ff78e46f','e646b180-f105-490f-95d4-8504ff78e46f',dd,dd+(g%3)*7,array['MOM-'||(20000+n)||'-'||lpad((1+g%40)::text,3,'0')],g%4,(dd-3)::timestamptz,case when st='done' then dd::timestamptz end,(dd-20)::timestamptz
from generate_series(1,8) n, generate_series(1,60) g cross join lateral (select case when n is null then null else date '2027-01-10'-g*9 end dd) x
cross join lateral (select case when g>9 and g%13<>0 then 'done' else (array['approval','contract','hold','rfq','sourcing','waiting'])[1+g%6] end st) s
on conflict do nothing;
insert into coord_notes(id,org_id,item_id,kind,body,created_by,created_at)
select ('f0000000-001f-4000-8000-'||right(c.id::text,11)||k)::uuid,c.org_id,c.id,'note',(array['Konu toplantıda görüşüldü, sorumluya iletildi.','Yanıt bekleniyor; hatırlatma gönderildi.','Gelen bilgi ekibe paylaşıldı.'])[k],'e646b180-f105-490f-95d4-8504ff78e46f',c.created_at+make_interval(days=>k*3)
from coord_items c, generate_series(1,3) k where c.id::text like 'f0000000-001e-%'
on conflict do nothing;
commit;
