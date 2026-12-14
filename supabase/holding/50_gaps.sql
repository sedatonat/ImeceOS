-- Ankatepe Holding demo (fictitious): gap fixes. Projects 20001-20012 only. Idempotent (fixed ids), no DELETE.
-- Each batch is its own begin..commit and can be run alone.

-- ───── 1. correspondence, transmittals, workflow templates, distribution rules ─────
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah50:'||k),2))::uuid $$;
create temp table p on commit drop as
select id pid, job_no job, right(job_no,2)::int n from projects where job_no between '20001' and '20011';
create temp table m on commit drop as
select p.*, k, t.typ, t.subj, t.rt, t.days, (k%3=0 and t.typ not in ('TRN','SUB','SI','NOT')) inc,
  case when p.n in (9,10) then date '2025-05-01' - (30-k)*19 when p.n=11 then date '2026-11-03' + k*4 else date '2026-12-12' - (60-k)*5 - p.n end dt
from p cross join lateral generate_series(1, case when p.n in (9,10) then 30 when p.n=11 then 10 else 60 end) k
join (values (0,'LET','Süre uzatımı ve program güncellemesi','',14),(1,'RFI','Temel donatı detayında uyumsuzluk','reply',7),(2,'TRN','Onay için çizim gönderimi','info',10),
 (3,'TQ','Beton sınıfı ve kür koşulları','reply',5),(4,'SI','Saha erişim yolunun yeniden düzenlenmesi','action',7),(5,'SUB','Malzeme ve numune onay sunumu','approval',10),
 (6,'MOM','Haftalık koordinasyon toplantısı tutanağı','info',3),(7,'VOR','Mekanik şaft revizyonu değişiklik talebi','approval',14),(8,'NOT','İSG ve saha çalışma saatleri duyurusu','info',0),
 (9,'RFI','Cephe ankraj noktaları hakkında bilgi talebi','reply',7),(10,'LET','Hakediş ve ödeme takvimi','',14),(11,'TRN','İmalata uygun (IFC) paftalar','info',10)) t(x,typ,subj,rt,days) on t.x = (k+p.n)%12;
create temp table c on commit drop as
select m.*, pg_temp.i('mail'||m.n||'-'||k) id,
  (select id from dc_orgs where is_home and org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2') home,
  ('f0000000-0030-4000-8000-00000000000'||(1+(k%3)))::uuid ext from m;

insert into dc_mail(id, project_id, number, mail_type, subject, body, from_org, status, response_type, due_date, purpose, sent_at, created_at)
select id, pid, job||case when inc then '-EXT-' else '-ANA-' end||typ||'-'||lpad(k::text,6,'0'), typ, subj||' · '||job||' #'||k,
  'Sayın ilgili, '||lower(subj)||' konusu ekte ve aşağıda özetlenmiştir. Değerlendirmenizi rica ederiz.',
  case when inc then ext else home end, 'sent', nullif(rt,''), case when rt in ('reply','action','approval') then dt+days end,
  case when typ='TRN' then 'IFA' end, dt::timestamptz + interval '9 hours', dt::timestamptz + interval '9 hours'
from c on conflict do nothing;
insert into dc_mail_recipients(id, mail_id, kind, org_id, read_at, responded_at)
select pg_temp.i('rcp'||c.id||x.kind), c.id, x.kind, x.org, case when c.dt < date '2026-12-08' then (c.dt+1)::timestamptz end,
  case when x.kind='to' and c.rt in ('reply','action','approval') and c.dt+c.days < date '2026-12-10' and c.k%7<>0 then (c.dt+greatest(1,c.days-2))::timestamptz end
from c cross join lateral (values ('to', case when c.inc then c.home else c.ext end), ('cc', case when c.inc then null else ('f0000000-0030-4000-8000-00000000000'||(1+((c.k+1)%3)))::uuid end)) x(kind,org)
where x.org is not null on conflict do nothing;
-- replies to answered RFI / TQ / SUB / VOR
insert into dc_mail(id, project_id, number, mail_type, subject, body, from_org, status, parent_id, is_response, reply_type, sent_at, created_at)
select pg_temp.i('res'||c.id), c.pid, c.job||'-RES-'||lpad(c.k::text,6,'0'), 'RES', 'Cevap: '||c.subj||' · '||c.job||' #'||c.k, 'İlgili yazınız incelenmiştir; görüş ve onayımız ekte sunulur.',
  r.org_id, 'sent', c.id, true, 'reply', r.responded_at, r.responded_at
from c join dc_mail_recipients r on r.mail_id=c.id and r.kind='to' and r.responded_at is not null on conflict do nothing;
insert into dc_mail_recipients(id, mail_id, kind, org_id, read_at)
select pg_temp.i('rcpres'||c.id), pg_temp.i('res'||c.id), 'to', case when c.inc then c.ext else c.home end, r.responded_at + interval '1 day'
from c join dc_mail_recipients r on r.mail_id=c.id and r.kind='to' and r.responded_at is not null on conflict do nothing;
update dc_mail_recipients r set response_mail_id = pg_temp.i('res'||c.id) from c where r.mail_id=c.id and r.kind='to' and r.responded_at is not null and r.response_mail_id is null;
insert into dc_mail_docs(mail_id, revision_id, document_id, sort)
select c.id, d.current_rev_id, d.id, d.rn from c join (select id, project_id, current_rev_id, row_number() over (partition by project_id order by number) rn from dc_documents where current_rev_id is not null) d
  on d.project_id=c.pid and d.rn between (c.k*3)%140+1 and (c.k*3)%140+3
where c.typ in ('TRN','SUB') on conflict do nothing;

insert into dc_dist_rules(id, project_id, discipline, org_id, action)
select pg_temp.i('dist'||p.n||d||o.org_id), p.pid, d, o.org_id, case when o.role='client' or (o.role='contractor' and d in ('STR','ARC')) then 'action' else 'info' end
from p join dc_project_orgs o on o.project_id=p.pid cross join unnest(array['ARC','STR','MEC','ELE','HVAC','PIP','FPR','INS']) d on conflict do nothing;

insert into dc_wf_templates(id, project_id, name, note, status, outcome_rule, on_reject, reason_for_issue, steps)
select pg_temp.i('wf'||p.n||t.x), p.pid, p.job||' · '||t.name, t.note, 'active', 'final', t.rej, 'IFA',
  (select jsonb_agg(jsonb_build_object('name', s.nm, 'stage', s.stage, 'days', s.days, 'participants', jsonb_build_array(s.who), 'reviewers', jsonb_build_array(s.who), 'cc', '[]'::jsonb, 'mode', 'any') order by s.ord)
   from (select 1 ord, 'İç teknik kontrol' nm, 1 stage, 5 days, 't:'||case when p.n in (9,10) then 'TASARIM-MERKEZ' else 'AH-'||p.job||'-QC' end who
     union all select 2, 'Müşavir incelemesi', 2, 7, 'o:f0000000-0030-4000-8000-000000000002'
     union all select 3, 'İşveren onayı', 3, 7, 'o:f0000000-0030-4000-8000-000000000001' where t.x=1) s)
from p cross join (values (1,'Tasarım çizimi onayı','Üç adım: iç kontrol, müşavir, işveren','return'),(2,'Malzeme onayı','İki adım: iç kontrol, müşavir','continue')) t(x,name,note,rej) on conflict do nothing;
commit;

-- ───── 2. site locations, QC checklists, NCR assignees and links ─────
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah50:'||k),2))::uuid $$;
create temp table p on commit drop as select id pid, job_no job, right(job_no,2)::int n from projects where job_no between '20001' and '20011';
insert into site_locations(id, project_id, parent_id, code, name, kind)
select pg_temp.i('loc'||p.n||v.c), p.pid, null, p.job||'-'||v.c, v.name, v.kind from p cross join (values
 ('A','A blok','block'),('B','B blok','block'),('TH','Teknik hacim','room'),('AS','Açık saha','zone'),('CD','Aks C-D / 3-5','zone'),('KM8','Km 8+200','zone')) v(c,name,kind)
where case when p.n in (3,5,9) then v.c in ('AS','CD','KM8','TH') else v.c <> 'KM8' end on conflict do nothing;
insert into site_locations(id, project_id, parent_id, code, name, kind)
select pg_temp.i('loc'||p.n||b||'K'||f), p.pid, pg_temp.i('loc'||p.n||b), p.job||'-'||b||'-K'||f, 'Kat '||f, 'floor'
from p cross join unnest(array['A','B']) b cross join generate_series(1,5) f where p.n not in (3,5,9) on conflict do nothing;

insert into qc_checklists(id, org_id, code, name, discipline, form_type, items, note)
select pg_temp.i('cl'||v.c), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', v.c, v.name, v.d, v.f,
  (select jsonb_agg(jsonb_build_object('t', t, 'k', 'check', 'crit', o<=2) order by o) from unnest(string_to_array(v.items,'|')) with ordinality x(t,o)), 'Demo kontrol listesi'
from (values
 ('AH-CL-01','Kazı ve temel tabanı kabulü','CIV','WIR','Kazı kotu projeye uygun|Zemin emniyeti jeoteknik raporla uyumlu|Su drenajı sağlandı|Aplikasyon ölçümü kayıtlı'),
 ('AH-CL-02','Donatı kontrolü','STR','WIR','Donatı çapı ve aralığı çizime uygun|Pas payı en az 40 mm|Bindirme boyları yeterli|Donatı temiz ve paslanmamış'),
 ('AH-CL-03','Beton dökümü öncesi','STR','WIR','Kalıp ölçüleri ve düşeyliği uygun|Gömülü elemanlar yerinde|Beton sınıfı onaylı|Kür planı hazır'),
 ('AH-CL-04','Su yalıtımı','CIV','WIR','Yüzey kuru ve temiz|Bindirme en az 10 cm|Su testi yapıldı|Koruma tabakası uygulandı'),
 ('AH-CL-05','Duvar işleri','ARC','WIR','Aks ve kot kontrolü|Düşeylik toleransı uygun|Hatıl ve lento yerinde|Derz dolgusu tam'),
 ('AH-CL-06','Çelik malzeme kabulü','STR','MIR','Malzeme sertifikası mevcut|Döküm numarası eşleşiyor|Ölçüler siparişe uygun|Hasar ve korozyon yok'),
 ('AH-CL-07','Boru malzeme kabulü','PIP','MIR','Sertifika ve etiket uygun|Et kalınlığı ölçüldü|Ağız koruması mevcut|Depolama koşulu uygun'),
 ('AH-CL-08','Boru basınç testi','PIP','TEST','Test basıncı prosedüre uygun|Kaçak gözlenmedi|Manometre kalibrasyonlu|Test süresi tamamlandı'),
 ('AH-CL-09','Elektrik izolasyon testi','ELE','TEST','İzolasyon direnci sınır üstünde|Cihaz kalibrasyonlu|Faz sırası doğru|Topraklama sürekliliği'),
 ('AH-CL-10','HVAC kanal montajı','HVAC','ITR_A','Askı aralığı uygun|Sızdırmazlık yapıldı|Yangın damperi erişilebilir|İzolasyon tam'),
 ('AH-CL-11','Pompa mekanik tamamlama','MEC','ITR_A','Kaplin ayarı kayıtlı|Ankraj torku tamam|Yağlama yapıldı|Dönüş yönü kontrolü'),
 ('AH-CL-12','Devreye alma ön kontrolü','MEC','ITR_B','Enerji izni alındı|Koruma ayarları girildi|Enstrüman döngüsü test edildi|Acil durdurma çalışıyor'),
 ('AH-CL-13','Aplikasyon ve ölçüm kontrolü','CIV','SURV','Referans noktaları doğrulandı|Kot sapması toleransta|Koordinat kaydı eklendi'),
 ('AH-CL-14','Sistem devir punch turu','GEN','PUNCHWALK','Etiketleme tamam|Eksik imalat listelendi|Temizlik yapıldı|Dokümanlar teslim edildi')
) v(c,name,d,f,items) on conflict do nothing;

create temp table n on commit drop as
select x.id, x.vendor_id, x.project_id, x.wps_code, x.number, p.job, p.n from ncr x join p on p.pid=x.project_id;
insert into ncr_assignees(ncr_id, kind, ref, role)
select n.id, x.k, x.ref, x.role from n cross join lateral (values
 ('team', case when n.n in (9,10) then 'SAHA-MERKEZ' else 'AH-'||n.job||'-SAHA' end, 'responsible'),
 ('team', case when n.n in (9,10) then 'QC-MERKEZ' else 'AH-'||n.job||'-QC' end, 'approver'),
 ('vendor', n.vendor_id::text, 'watcher')) x(k,ref,role)
where x.ref is not null and not exists (select 1 from ncr_assignees a where a.ncr_id=n.id and a.role=x.role) on conflict do nothing;
insert into ncr_links(ncr_id, link_type, ref, label, suggested)
select n.id, 'po', o.id::text, o.number, false from n cross join lateral (select po.id, po.number from po where po.project_id=n.project_id
  order by (po.vendor_id is not distinct from n.vendor_id) desc, md5(po.id::text||n.id::text) limit 1) o
on conflict do nothing;
insert into ncr_links(ncr_id, link_type, ref, label, suggested)
select n.id, 'wps', n.wps_code, n.wps_code, false from n where n.wps_code is not null on conflict do nothing;
commit;

-- ───── 3. KPI targets and missing KPI snapshots ─────
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah50:'||k),2))::uuid $$;
create function pg_temp.h(k text) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,7))::bit(28)::int $$;
insert into kpi_targets(id, org_id, code, target, direction, amber_band, kind, min_n)
select pg_temp.i('kt'||d.code), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', d.code,
  coalesce(d.target_pct, case d.code when 'MRPO' then 30 when 'LTVAR' then 10 else 80 end),
  case when d.code in ('MRPO','LTVAR') then 'lower' else 'higher' end, case when d.code in ('MRPO','LTVAR') then 5 else 10 end,
  case when d.code in ('URG','MRPO','RFQS','TBE') then 'leading' else 'lagging' end, 5
from kpi_definitions d where d.active on conflict do nothing;
-- history rows are illustrative (generated around the target), not recomputed from transactions
insert into kpi_snapshots(id, org_id, project_id, period, kpi_code, version, num_count, den_count, num_amount, den_amount, detail, frozen_at)
select pg_temp.i('ks'||b.project_id||b.period||d.code), b.org_id, b.project_id, b.period, d.code, d.version,
  round(b.den_count*z.r), b.den_count,
  case d.code when 'MRPO' then 20+pg_temp.h(b.project_id||b.period||'m')%22 when 'LTVAR' then 5+pg_temp.h(b.project_id||b.period||'l')%11 else round(b.den_amount*z.r) end,
  b.den_amount, '[]'::jsonb, b.frozen_at
from kpi_snapshots b join projects pr on pr.id=b.project_id and pr.job_no between '20001' and '20011'
cross join kpi_definitions d
cross join lateral (select least(1.0, greatest(0.3, (coalesce(d.target_pct,70) - 14 + pg_temp.h(b.project_id||d.code)%18 + pg_temp.h(b.project_id||b.period||d.code)%13)/100.0)) r) z
where b.kpi_code='COMP' and d.active and d.code in ('BA','ERPONLY','IMPOSED','LTVAR','MRPO','RFQS','SOREC','TBE','TRACE','URG','WHS')
on conflict do nothing;
commit;

-- ───── 4. cost codes, common work items, cost forecasts, logistics costs, RFQ messages ─────
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah50:'||k),2))::uuid $$;
create temp table w(code text, parent text, name text) on commit drop;
insert into w values ('01',null,'Genel giderler ve şantiye yönetimi'),('02',null,'Altyapı ve hafriyat'),('03',null,'Betonarme işleri'),('03.01','03','Temel ve bodrum'),('03.02','03','Betonarme karkas'),
 ('04',null,'İnce işler'),('05',null,'Duvar ve kaplama'),('05.02','05','Duvar işleri'),('06',null,'Mekanik tesisat'),('06.01','06','Sıhhi tesisat'),('06.02','06','HVAC'),('07',null,'Elektrik tesisatı'),('07.01','07','Kuvvetli akım'),('07.02','07','Zayıf akım');
insert into cost_codes(code, name, wps_code, org_id) select code, name, code, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' from w on conflict do nothing;
insert into work_items(code, parent_code, name, unit, org_id) select code, parent, name, null, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' from w order by code on conflict do nothing;
update budget_lines b set work_code = b.wps_code from projects p where p.id=b.project_id and p.job_no between '20001' and '20012' and b.work_code is null and b.wps_code in (select code from w);

insert into cost_forecasts(id, project_id, wps_code, cost_code, etc_amount, as_of, basis, notes)
select pg_temp.i('cf'||p.job_no||b.wps_code), p.id, b.wps_code, b.wps_code,
  round(b.original_amount*(100-f.pct_complete)/100 * (1 + (right(p.job_no,2)::int % 4)*0.015), -3), date '2026-11-30', 'trend', 'Aylık maliyet gözden geçirme tahmini'
from projects p join budget_lines b on b.project_id=p.id join fin_forecast f on f.project_id=p.id and f.wps_code=b.wps_code
where p.job_no in ('20001','20002','20003','20004','20005','20006','20007','20008','20011') and b.wps_code in ('03.01','03.02','04','06.02','07.01')
  and f.pct_complete between 1 and 99 on conflict do nothing;

create temp table s on commit drop as
select s.id sid, s.scn, s.voyage_id, s.consignment_id, s.created_at::date d, coalesce(s.gross_weight,1000) kg, p.job_no job,
  case p.country when 'TR' then 'TRY' when 'DE' then 'EUR' else 'USD' end cur, row_number() over (order by s.scn) rn
from shipments s join projects p on p.id=s.project_id where p.job_no between '20001' and '20012';
insert into logistics_costs(id, level, shipment_id, voyage_id, consignment_id, invoice_no, invoice_date, company, issued_to, description, amount, currency, cost_code, created_at)
select pg_temp.i('lc'||sid||x.k), 'shipment', sid, voyage_id, consignment_id, 'DEMO-LOG-'||scn||'-'||x.k, least(d+x.lag, date '2026-12-12'), x.firm, 'Ankatepe İnşaat (demo)', x.descr,
  round((x.base + kg*x.per) * case cur when 'TRY' then 34 else 1 end, 2), cur, '01', least(d+x.lag, date '2026-12-12')
from s cross join (values (1,'Demo Nakliyat','Navlun bedeli',450,0.09,10),(2,'Demo Gümrük Müşavirliği','Gümrükleme ve elleçleme',180,0.012,18)) x(k,firm,descr,base,per,lag)
where x.k=1 or s.job not in ('20001','20003','20006','20009','20011') on conflict do nothing;
insert into cost_allocations(id, cost_id, shipment_id, amount)
select pg_temp.i('ca'||l.id), l.id, l.shipment_id, l.amount from logistics_costs l join s on s.sid=l.shipment_id
where l.invoice_no like 'DEMO-LOG-%' and not exists (select 1 from cost_allocations a where a.cost_id=l.id) on conflict do nothing;

create temp table r on commit drop as
select q.id, q.created_at, v.vendor_id from (select r.id, r.created_at, row_number() over (order by r.id) rn from rfq r join projects p on p.id=r.project_id where p.job_no between '20001' and '20012') q
cross join lateral (select vendor_id from rfq_vendors where rfq_id=q.id order by vendor_id limit 1) v where q.rn%4=0;
insert into rfq_messages(id, rfq_id, vendor_id, kind, body, created_at)
select pg_temp.i('rm'||r.id||x.k), r.id, case when x.k='answer' then null else r.vendor_id end, x.k, x.body, least(r.created_at + x.lag, timestamptz '2026-12-13')
from r cross join (values ('question','Teslim süresi ve kısmi sevkiyat kabul ediliyor mu? Teknik föy eki gerekli mi?', interval '2 days'),
  ('answer','Kısmi sevkiyat kabul edilir; teknik föy ve sertifikalar teklife eklenmelidir. Teslim tarihi RFQ ile aynıdır.', interval '3 days')) x(k,body,lag)
on conflict do nothing;
commit;

-- ───── 5. project 20012: pre-contract material requisitions (tender, budget, schedule already exist) ─────
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah50:'||k),2))::uuid $$;
create temp table r on commit drop as select v.*, p.id pid, p.job_no from projects p cross join (values
 (1,'Şantiye kurulum konteynerleri','01','2027-02-15'),(2,'Geçici elektrik ve su bağlantı malzemesi','07.01','2027-02-20'),
 (3,'Zemin etüdü sarf ve ölçüm ekipmanı','02','2027-03-01'),(4,'Stabilize dolgu ve geotekstil','02','2027-03-15')) v(k,title,wps,ros) where p.job_no='20012';
insert into mr(id, project_id, division, mr_type, commodity, title, remarks, wps_code, ros_date, status, job_no, created_at, updated_at, originator)
select pg_temp.i('mr12-'||k), pid, '200', 'MR', 'CIV1', title, 'Sözleşme öncesi hazırlık talebi', wps, ros::date, 'draft', job_no, date '2026-12-01'+k, date '2026-12-01'+k, 'e646b180-f105-490f-95d4-8504ff78e46f' from r
where not exists (select 1 from mr where id=pg_temp.i('mr12-'||k)) on conflict do nothing;
insert into mr_lines(id, mr_id, item_no, description, qty, unit, est_unit_price, currency, wps_code, cost_code, ros_date)
select pg_temp.i('mrl12-'||r.k||'-'||l.no), pg_temp.i('mr12-'||r.k), l.no, l.d, l.q, l.u, l.price, 'EUR', r.wps, r.wps, r.ros::date
from r join (values (1,1,'Ofis konteyneri 6 m',8,'ADET',4200),(1,2,'Sıhhi konteyner',3,'ADET',5600),(2,1,'Şantiye dağıtım panosu',4,'ADET',1850),(2,2,'NYY kablo 4x50',600,'M',14),
 (3,1,'Ölçüm kazığı ve işaretleme seti',20,'SET',45),(3,2,'Nivo ve aksesuar kirası',3,'AY',320),(4,1,'Stabilize dolgu',1500,'M3',22),(4,2,'Geotekstil 200 g',4000,'M2',1.3)) l(k,no,d,q,u,price) on l.k=r.k
on conflict do nothing;
commit;

-- ───── 6. client billings: advance recovery = what the issued sales invoices already deduct ─────
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah50:'||k),2))::uuid $$;
update fin_client_billings b set advance_recovery = s.advance_recovery
from acc_sales_invoices s, fin_prime_contracts c, projects p
where s.billing_id=b.id and s.status<>'cancelled' and c.id=b.contract_id and p.id=c.project_id and p.job_no between '20001' and '20011'
  and b.advance_recovery is distinct from s.advance_recovery;
-- billings not yet invoiced (latest period of running projects): same 10 % rule
with g as (select b.id, b.contract_id cid, b.period_no k, b.escalation_amount esc, sum(v.amount*l.cum_pct/100) cum
  from fin_client_billings b join fin_client_billing_lines l on l.billing_id=b.id join fin_prime_sov v on v.id=l.sov_id
  join fin_prime_contracts c on c.id=b.contract_id join projects p on p.id=c.project_id and p.job_no between '20001' and '20011' group by 1,2,3,4),
h as (select g.*, cum - coalesce(lag(cum) over (partition by cid order by k),0) + esc gross from g)
update fin_client_billings b set advance_recovery = round(h.gross*.10,2) from h
where h.id=b.id and b.advance_recovery=0 and h.gross>0 and not exists (select 1 from acc_sales_invoices s where s.billing_id=b.id);
-- completed projects recovered more than the advance on file (10 % was also taken on variations and escalation): record that additional advance
insert into acc_receipts(id, org_id, kind, party_id, cash_account_id, received_on, amount, currency, status, note)
select pg_temp.i('advx'||p.job_no), c.org_id, 'advance', c.party_id, a.cash_account_id, case p.job_no when '20009' then date '2024-03-15' else date '2023-10-16' end,
  x.rec - a.amt, c.currency, 'posted', 'Ek avans %10: onaylı değişiklik emri ve fiyat farkı karşılığı'
from projects p join fin_prime_contracts c on c.project_id=p.id
cross join lateral (select sum(advance_recovery) rec from acc_sales_invoices s where s.project_id=p.id and s.status<>'cancelled') x
cross join lateral (select sum(amount) amt, (array_agg(cash_account_id))[1] cash_account_id from acc_receipts r where r.party_id=c.party_id and r.kind='advance' and r.status='posted') a
where p.job_no in ('20009','20010') and x.rec - a.amt > 0.005 and not exists (select 1 from acc_receipts r where r.id=pg_temp.i('advx'||p.job_no));
commit;

-- ───── 7. negative bin balances: in-warehouse correction documents (item totals are unchanged) ─────
-- The earlier site returns were booked without a bin, so bin A-03 stayed negative while "no bin" stayed positive.
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah50:'||k),2))::uuid $$;
create temp table n on commit drop as
select b.inventory_item_id item, b.warehouse_id wh, b.location_id loc, -b.qty q, i.project_id, i.org_id
from stock_balance b join inventory_items i on i.id=b.inventory_item_id join projects p on p.id=i.project_id and p.job_no between '20001' and '20012'
where b.qty<0 and b.location_id is not null
  and exists (select 1 from stock_balance z where z.inventory_item_id=b.inventory_item_id and z.warehouse_id=b.warehouse_id and z.location_id is null and z.qty>=-b.qty);
insert into stock_docs(id, org_id, doc_type, number, project_id, warehouse_id, doc_date, notes, status)
select pg_temp.i('adj'||item||loc), org_id, 'adjust', 'ADJ-AH-'||upper(substr(md5(item::text),1,8)), project_id, wh, date '2026-12-14', 'Göz düzeltmesi: gözsüz girilen saha iadesi ilgili göze aktarıldı', 'approved'
from n on conflict do nothing;
insert into stock_moves(id, org_id, doc_id, inventory_item_id, warehouse_id, location_id, qty, notes)
select pg_temp.i('adjm'||item||loc||x.k), org_id, pg_temp.i('adj'||item||loc), item, wh, case x.k when 1 then loc end, x.s*q, 'Göz düzeltmesi'
from n cross join (values (1,1),(2,-1)) x(k,s) on conflict do nothing;
commit;
