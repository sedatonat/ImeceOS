-- Ankatepe demo · supply 20: vendors, MR, RFQ, quotes, evaluation, PO, approvals, payment plan, revisions. Fictitious, INSERT only.
begin;
create function pg_temp.did(k text) returns uuid language sql immutable as $$ select ('d'||substr(md5('ah-sup:'||k),2))::uuid $$;
create function pg_temp.h(k text) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,7))::bit(28)::int $$;
create function pg_temp.pj(n int) returns uuid language sql immutable as $$ select ('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create function pg_temp.vd(n int) returns uuid language sql immutable as $$ select ('d0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create temp table _o on commit drop as select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid org, 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid adm, date '2026-12-14' today;
create temp table _prj(p int,job text,cur text,cc text,s date,e date,amt numeric,n int) on commit drop;
insert into _prj values (1,'20001','TRY','TR','2025-03-01','2027-09-30',4200e6,230),(2,'20002','USD','IQ','2024-09-01','2027-12-31',620e6,300),
(3,'20003','TRY','TR','2025-06-01','2028-05-31',6800e6,210),(4,'20004','EUR','RU','2025-01-01','2027-06-30',145e6,200),(5,'20005','USD','IQ','2025-04-01','2027-10-31',98e6,130),
(6,'20006','TRY','TR','2024-11-01','2027-11-30',7500e6,300),(7,'20007','EUR','DE','2025-09-01','2028-12-31',210e6,80),(8,'20008','USD','RU','2025-02-01','2028-01-31',380e6,200),
(9,'20009','TRY','TR','2023-02-01','2025-12-31',1900e6,120),(10,'20010','USD','IQ','2022-05-01','2025-06-30',85e6,100),(11,'20011','TRY','TR','2026-11-01','2029-03-31',3100e6,14);
-- c, label, commodity, category code, wps, phase window (share of project duration), lead days, items name~unit~TRY price~maker
create temp table _cat(c int,label text,com text,ccode text,wps text,lo numeric,hi numeric,lead int,items text[]) on commit drop;
insert into _cat values
(1,'Hafriyat ve Zemin','CIV1','CN01','02',0,.3,14,array['Kırmataş alt temel~M3~650~Taşocağı','Geotekstil 200 gr~M2~38~Geosentetik','Koruge drenaj borusu DN200~M~210~Plastik','Fore kazık bentoniti~TON~9500~Mineral','Stabilize dolgu malzemesi~M3~480~Taşocağı']),
(2,'Hazır Beton ve Çimento','CIV1','CN01','03.01',.05,.65,10,array['C30/37 hazır beton~M3~3200~Santral','C40/50 hazır beton~M3~3650~Santral','CEM I 42,5 R çimento~TON~3900~Çimento','Süper akışkanlaştırıcı katkı~KG~62~Kimya','Kür malzemesi~KG~48~Kimya']),
(3,'Demir Çelik','CIV1','RB01','03.02',.05,.6,30,array['B500C nervürlü demir Ø8-12~TON~27500~Haddehane','B500C nervürlü demir Ø14-32~TON~26800~Haddehane','Q188 hasır çelik~TON~29000~Haddehane','S355 yapısal profil~TON~41000~Haddehane','Ankraj bulonu M24~EA~320~Bağlantı']),
(4,'Kalıp ve İskele','CIV1','FW01','03.02',.05,.6,35,array['18 mm film kaplı plywood~M2~950~Ahşap','H20 ahşap kalıp kirişi~M~260~Ahşap','Perde kalıp paneli~M2~4200~Kalıp','Cephe iskelesi takımı~M2~1100~İskele','Teleskopik dikme~EA~850~İskele']),
(5,'Duvar ve Yalıtım','CIV1','CN01','05.02',.3,.8,21,array['Gazbeton blok 20 cm~M3~3400~Yapı','Taşyünü levha 5 cm~M2~230~Yalıtım','Bitümlü membran 4 mm~M2~210~Yalıtım','XPS levha 5 cm~M2~190~Yalıtım','Hazır örgü harcı~TON~4200~Yapı']),
(6,'İnce İşler','CIV1','CN01','04',.45,1,40,array['60x60 porselen karo~M2~620~Seramik','Alçıpan levha 12,5 mm~M2~120~Yapı','İç cephe boyası~KG~95~Boya','Laminat iç kapı~EA~7800~Ahşap','Asma tavan sistemi~M2~540~Yapı']),
(7,'Cephe ve Doğrama','CIV1','CN01','04',.4,.95,60,array['Alüminyum giydirme cephe paneli~M2~9800~Cephe','Low-e ısıcam ünitesi~M2~3600~Cam','Alüminyum pencere doğraması~M2~6400~Cephe','Kompozit cephe kaplaması~M2~2900~Cephe','Çelik yangın kapısı~EA~14500~Metal']),
(8,'Sıhhi Tesisat','M100','ME01','06.01',.2,.85,35,array['Dikişsiz çelik boru DN150~M~1650~Boru','PPR boru DN40~M~95~Plastik','Kelebek vana DN100~EA~3900~Armatür','Yangın dolabı~EA~6200~Yangın','Frekans kontrollü hidrofor~EA~185000~Pompa']),
(9,'HVAC ve Mekanik Ekipman','M100','ME01','06.02',.35,.9,90,array['Galvaniz hava kanalı~M2~780~Klima','Klima santrali 20.000 m3/h~EA~980000~Klima','Su soğutma grubu 500 kW~EA~3900000~Klima','Fan coil cihazı~EA~14800~Klima','Jet fan~EA~62000~Fan']),
(10,'Kablo ve Pano','E100','EL01','07.01',.25,.85,45,array['NYY kablo 4x95~M~1250~Kablo','N2XH kablo 3x2,5~M~62~Kablo','Kablo tavası 300 mm~M~340~Metal','AG dağıtım panosu~EA~145000~Pano','Busbar 1600 A~M~7200~Pano']),
(11,'Trafo ve Jeneratör','E100','EL01','07.01',.35,.85,120,array['1600 kVA kuru tip trafo~EA~1850000~Trafo','OG metal mahfazalı hücre~EA~620000~Şalt','1000 kVA dizel jeneratör~EA~4200000~Jeneratör','KGK 200 kVA~EA~1150000~Güç','Kompanzasyon panosu~EA~210000~Pano']),
(12,'Zayıf Akım','E100','EL01','07.02',.45,.95,45,array['Cat6 data kablosu~M~22~Kablo','Adresli yangın dedektörü~EA~1400~Güvenlik','IP kamera~EA~5200~Güvenlik','Kartlı geçiş kontrol ünitesi~EA~9800~Güvenlik','Seslendirme hoparlörü~EA~1100~Ses']),
(13,'Asansör ve Yürüyen Merdiven','M100','ME01','06.02',.35,.85,150,array['8 kişilik yolcu asansörü~EA~1950000~Asansör','Yük asansörü 2000 kg~EA~2700000~Asansör','Yürüyen merdiven~EA~2400000~Asansör','Asansör kabin dekorasyonu~EA~180000~Asansör','Asansör kumanda panosu~EA~240000~Asansör']),
(14,'İSG Ekipman','S100','PP01','01',0,1,10,array['Baret~EA~240~İSG','Paraşüt tipi emniyet kemeri~EA~2100~İSG','Çelik burunlu bot~EA~1650~İSG','Reflektif yelek~EA~140~İSG','Yangın söndürücü 6 kg~EA~1300~Yangın']),
(15,'Hırdavat ve El Aleti','GEN','HT01','01',0,1,12,array['Kırıcı delici~EA~14500~Alet','Avuç taşlama~EA~4200~Alet','İnvertör kaynak makinesi~EA~18500~Alet','Kesme diski~EA~45~Sarf','Dübel ve bağlantı seti~EA~380~Sarf']),
(16,'Akaryakıt ve Sarf','GEN','HT01','02',0,1,5,array['Motorin~LT~46~Enerji','Hidrolik yağ~LT~190~Enerji','Kaynak elektrodu~KG~115~Sarf','Oksijen tüpü~EA~950~Gaz','Şantiye konteyneri~EA~185000~Prefabrik']);
create temp table _item on commit drop as select c, ordinality::int ni, split_part(x,'~',1) item, split_part(x,'~',2) unit, split_part(x,'~',3)::numeric price, split_part(x,'~',4) maker from _cat cross join unnest(items) with ordinality u(x,ordinality);

insert into vendors(id,org_id,name,legal_name,vendor_type,tax_no,country,city,address,email,website,status,category_codes,contact_name,payment_terms,approved_until,notes,status_reason,status_date,materials,brands)
select pg_temp.vd(v), o.org, x.nm, x.nm||' Ticaret A.Ş.', 'supplier', 'DEMO-'||(900000+v), x.cc, x.city, 'Demo Sanayi Bölgesi '||v||'. Sokak, '||x.city, 'satis'||v||'@example.com', 'https://vendor'||v||'.example.com',
  st, array[c.ccode], (array['Ali','Ayşe','Mehmet','Zeynep','Murat','Elif','Can','Deniz'])[1+v%8]||' '||(array['Yılmaz','Kaya','Demir','Şahin','Aydın','Arslan','Koç'])[1+v%7],
  (array['30 gün','60 gün','%20 avans, kalan teslimde','Akreditif 90 gün'])[1+v%4], case when st='active' then date '2027-01-15'+v*6 end, 'Kurgusal demo tedarikçi',
  case st when 'passive' then 'İki yıldır sipariş yok' when 'disabled' then 'Tasfiye süreci' when 'blacklist' then 'Sahte sertifika tespiti' when 'candidate' then 'Ön yeterlik bekliyor' else 'Onaylı tedarikçi' end,
  date '2026-03-01'+v, (select string_agg(item,', ') from _item i where i.c=c.c), x.nm
from _o o, generate_series(1,80) v join _cat c on c.c=1+(v-1)/5
cross join lateral (select (array['Akyıldız','Borakaya','Çınarlı','Demirtepe','Erguvan','Fırtına','Göktaş','Hisarlı','Ilgaz','Karlıdağ','Nehirsu','Ozanlar','Palamut','Sarpkaya','Tanyeli','Yelkenci'])[1+(v-1)%5*3+(v-1)/5%4]||' '||c.label||' (demo)' nm,
  (array['TR','TR','RU','IQ','DE'])[1+(v-1)%5] cc, (array['İstanbul','Ankara','Kazan','Erbil','Duisburg'])[1+(v-1)%5] city,
  case when (v-1)%5<4 then 'active' else (array['candidate','passive','disabled','blacklist'])[1+c.c%4] end st) x
on conflict do nothing;

-- one purchase chain per (project,k), spread over the elapsed duration
create temp table _d on commit drop as
with a as (select p.*, k, p.s + 3 + ((least(o.today - 1, p.e - 150) - p.s - 3) * (k-1) / (p.n-1)) d0, o.today from _prj p, _o o, generate_series(1,p.n) k)
select a.p,a.k,a.job,a.cur,a.cc,a.amt,a.s,a.e,a.d0, a.today - a.d0 age, ct.c, pg_temp.h(a.job||':'||a.k) r
from a cross join lateral (select c from _cat where ((a.d0-a.s)::numeric/(a.e-a.s)) between lo and hi order by pg_temp.h(a.job||'/'||a.k||'/'||c) limit 1) ct;
create temp table _doc on commit drop as
select d.*, c.wps, c.com, c.ccode, c.label,
  case when age<=5 then 'draft' when age<=12 then 'wait' when r%41=0 then 'declined' when age<=28 then 'rfq' when age<=38 then 'powait' else 'po' end st,
  case when r%17=0 then 'critical' when r%9=0 then 'urgent' else 'normal' end urg,
  d0+22+r%8 pod, case when r%9=0 or r%17=0 then c.lead/2+3 else c.lead end lead,
  case when d.c in (11,13) then 0 else (r/7)%4 end j, (d.c in (11,13) or r%23=0) sole
from _d d join _cat c using(c);
create temp table _ln on commit drop as
with l as (select d.p,d.k,d.c,d.job,d.cur,d.r,i, it.item,it.unit,it.maker, it.price, (it.c*10+it.ni) sc,
  it.price / case d.cur when 'USD' then 40 when 'EUR' then 45 else 1 end * case when d.urg<>'normal' then 1.05 else 1 end * (1+((d.r+i*3)%11-5)/100.0) pr,
  -- line weight: equal spend per line, varied
  (0.3+((d.r/3+i*37)%100)/60.0) w
  from _doc d cross join generate_series(1,3+d.r%3) i join _item it on it.c=d.c and it.ni=1+(d.r+i)%5),
 f as (select p, sum(w) sw from l group by p)
select l.p,l.k,l.c,l.i,l.item,l.unit,l.maker,l.sc,l.job, round(l.pr::numeric,2) price,
  greatest(1, round(x.amt*0.28*least(1,(date '2026-12-14'-x.s)::numeric/(x.e-x.s))*l.w/f.sw/l.pr))::numeric qty
from l join f using(p) join _prj x using(p);

insert into mr(id,org_id,project_id,division,mr_type,commodity,seq,title,remarks,wps_code,ros_date,status,originator,created_at,updated_at,urgency,urgency_reason,category_code,budget_item)
select pg_temp.did('mr:'||p||':'||k), o.org, pg_temp.pj(p), '200', 'MR', com, k+100, label||' talebi · '||(select item from _ln l where l.p=d.p and l.k=d.k and l.i=1),
  'Saha talebi, iş programına göre', wps, pod+lead+7,
  case st when 'draft' then 'draft' when 'wait' then 'waiting' when 'declined' then 'declined' else 'approved' end, o.adm, d0, d0, urg,
  case urg when 'critical' then 'Kritik yolda, imalat durma riski' when 'urgent' then 'Saha programı öne çekildi' end, ccode, job||'-'||wps
from _o o, _doc d on conflict do nothing;

insert into mr_lines(id,org_id,mr_id,item_no,description,qty,unit,est_unit_price,currency,ros_date,material_type,cost_code,wps_code,buyer,manufacturer,stock_code,material_info,size_info,drawing_no,tag_no,system_code,notes)
select pg_temp.did('mrl:'||p||':'||k||':'||i), o.org, pg_temp.did('mr:'||p||':'||k), i, item, qty, unit, round(price*1.04,2), d.cur, d.pod+d.lead+7, 'material', d.wps, d.wps, o.adm, maker||' üretici (demo)', 'ST-'||sc,
  'Teknik şartnameye uygun, sertifikalı', unit, 'DRW-'||job||'-'||d.wps||'-'||(10+i), 'T-'||d.c||'-'||k||'-'||i, 'SYS-'||d.wps, 'Metraj listesine göre'
from _o o, _ln l join _doc d using(p,k,c,job) on conflict do nothing;

insert into mr_approvals(id,org_id,mr_id,step,role_name,approver,decision,decided_at,remarks)
select pg_temp.did('mra:'||p||':'||k||':'||a.s), o.org, pg_temp.did('mr:'||p||':'||k), a.s, a.role, case when x.ok then o.adm end,
  case when x.ok then 'approved' when st='declined' and a.s=1 then 'declined' else 'waiting' end, case when x.ok then d0+a.s end, case when st='declined' and a.s=1 then 'Bütçe kalemi aşıldı' when x.ok then 'Uygun' end
from _o o, _doc d cross join (values (0,'originator'),(1,'cost_control'),(2,'budget_owner'),(3,'materials_manager')) a(s,role)
cross join lateral (select (st in ('rfq','powait','po') or (a.s=0 and st<>'draft')) ok) x on conflict do nothing;

create temp table _rfq on commit drop as select d.*, (c-1)*5 base from _doc d where st in ('rfq','powait','po');
insert into rfq(id,org_id,mr_id,project_id,number,title,due_date,qa_deadline,status,created_by,buyer,created_at,rfq_type,budget,category_code,tbe_required,eval_criteria)
select pg_temp.did('rfq:'||p||':'||k), o.org, pg_temp.did('mr:'||p||':'||k), pg_temp.pj(p), 'RFQ-'||job||'-'||lpad(k::text,4,'0'), label||' teklif talebi '||k,
  case when st='rfq' then o.today+(r%10)-2 else d0+18 end, case when st='rfq' then o.today+(r%5)-4 else d0+12 end, case st when 'rfq' then 'open' else 'awarded' end, o.adm, o.adm, d0+4, 'competitive',
  (select round(sum(qty*price)*1.08) from _ln l where l.p=r.p and l.k=r.k), ccode, true, 'Teknik %40, ticari %60; teslim süresi ve ödeme koşulu'
from _o o, _rfq r on conflict do nothing;
insert into rfq_lines(id,org_id,rfq_id,mr_line_id,item_no,description,qty,unit)
select pg_temp.did('rfql:'||p||':'||k||':'||i), o.org, pg_temp.did('rfq:'||p||':'||k), pg_temp.did('mrl:'||p||':'||k||':'||i), i, item, qty, unit
from _o o, _rfq r join _ln l using(p,k,c,job) on conflict do nothing;
-- t=0 is the winner; sole source invites one company
create temp table _rv on commit drop as
select r.p,r.k,r.c,r.job,r.cur,r.d0,r.st,r.r,r.lead, t, r.base+1+(r.j+t)%4 v from _rfq r cross join generate_series(0,2) t where (not sole or t=0);
insert into rfq_vendors(rfq_id,org_id,vendor_id,currency,lead_days,status,invited_at,tech_result,tech_notes,payment_terms,validity_date,delivery_terms)
select pg_temp.did('rfq:'||p||':'||k), o.org, pg_temp.vd(v), cur, lead+t*4, case when st='rfq' and t>0 and (r+t)%2=0 then 'invited' when t=2 and r%13=0 then 'declined' else 'quoted' end, d0+4,
  case when st='rfq' then 'pending' when t=2 and r%5=0 then 'conditional' else 'accepted' end, case when t=2 and r%5=0 then 'Teslim süresi şartlı' else 'Şartnameye uygun' end,
  (array['60 gün','30 gün','%20 avans'])[1+t], d0+90, (array['DAP şantiye','CPT','EXW'])[1+t]
from _o o, _rv on conflict do nothing;
insert into rfq_quotes(id,org_id,rfq_id,rfq_line_id,vendor_id,unit_price,currency,lead_days,compliant,round,remarks)
select pg_temp.did('q:'||p||':'||k||':'||i||':'||t), o.org, pg_temp.did('rfq:'||p||':'||k), pg_temp.did('rfql:'||p||':'||k||':'||i), pg_temp.vd(v),
  round(price*(1+t*0.05+((i+t+k)%3)*0.008),2), r.cur, r.lead+t*4, true, 1, 'Birim fiyat teslim dahil'
from _o o, _rv r join _ln l using(p,k,c,job) where not (st='rfq' and t>0 and (r+t)%2=0) and not (t=2 and r%13=0) on conflict do nothing;
insert into rfq_awards(rfq_line_id,org_id,vendor_id,qty)
select pg_temp.did('rfql:'||p||':'||k||':'||i), o.org, pg_temp.vd(r.v), qty from _o o, _rv r join _ln l using(p,k,c,job) where t=0 and st in ('powait','po') on conflict do nothing;
insert into rfq_bid_eval(rfq_id,org_id,currency,technical_weight,commercial_weight,financing_rate_pct,min_tech_score,updated_by)
select pg_temp.did('rfq:'||p||':'||k), o.org, cur, 40, 60, case cur when 'TRY' then 42 else 8 end, 60, o.adm from _o o, _rfq on conflict do nothing;
insert into rfq_bid_eval_vendors(rfq_id,vendor_id,org_id,tech_score,fx_rate,freight,duty,installation,warranty_credit,other_adjust,advance_pct,advance_months,notes,updated_by)
select pg_temp.did('rfq:'||p||':'||k), pg_temp.vd(v), o.org, 90-t*7-r%5, 1, round((300+t*500)::numeric*case cur when 'TRY' then 10 else 1 end), case when t=1 then 400 else 0 end, 0, case when t=0 then 150 else 0 end, 0, case when t=2 then 20 else 0 end, case when t=2 then 3 else 0 end, 'TCO değerlendirmesi', o.adm
from _o o, _rv where st<>'rfq' and r%2=0 on conflict do nothing;

-- purchase orders; every 16th approved order carries revision 1 (price +7 %, delivery +14 days)
create temp table _po on commit drop as
select d.*, base.v, (st='po' and r%16=3) rev, pod+lead due,
  case when (base.v*7)%10<4 then -(pg_temp.h(base.v||':'||(k+100)||':'||job)%6) when (base.v*7)%10<8 then pg_temp.h(base.v||':'||(k+100)||':'||job)%14-4 else pg_temp.h(base.v||':'||(k+100)||':'||job)%38-3 end delay
from _doc d cross join lateral (select (d.c-1)*5+1+d.j v) base where st in ('powait','po');
insert into po(id,org_id,project_id,vendor_id,number,job_no,division,po_type,commodity,seq,title,currency,incoterms,status,rev,revision_reason,created_by,originator,created_at,rfq_id,bidding_type,sole_reason,delivery_place,delivery_date,retention_pct,advance_pct,remarks,budget_item,print_template)
select pg_temp.did('po:'||p||':'||k), o.org, pg_temp.pj(p), pg_temp.vd(v), job||'-200-PO-'||com||'-'||lpad((k+100)::text,5,'0'), job, '200','PO', com, k+100,
  label||' siparişi · '||(select item from _ln l where l.p=d.p and l.k=d.k and l.i=1), cur, case when cc='TR' then 'DAP' else 'CPT' end,
  case when st='powait' then case when r%2=0 then 'draft' else 'waiting' end when p in (9,10) or due+delay<o.today-60 then 'closed' else 'approved' end,
  case when rev then 1 else 0 end, case when rev then 'Hammadde fiyat artışı ve termin güncellemesi' end, o.adm, o.adm, pod, pg_temp.did('rfq:'||p||':'||k),
  case when sole then 'sole_source' when r%29=0 then 'framework' else 'competitive' end, case when sole then 'Tek yetkili üretici / proje onaylı marka' end,
  'Şantiye ambarı '||job, due + case when rev then 14 else 0 end, 10, 20, case when urg<>'normal' then 'Acil sipariş' else 'Sözleşme şartlarına göre' end, job||'-'||wps, 'standard'
from _o o, _po d on conflict do nothing;
insert into po_lines(id,org_id,po_id,mr_line_id,item_no,description,qty,unit,unit_price,vat_pct,ros_date,material_type,cost_code,wps_code,cost_type,buyer,manufacturer,stock_code,supplier_part_no,drawing_no,tag_no,size_info,material_info,system_code,notes)
select pg_temp.did('pol:'||p||':'||k||':'||i), o.org, pg_temp.did('po:'||p||':'||k), pg_temp.did('mrl:'||p||':'||k||':'||i), i, item, qty, unit, case when po.rev then round(price*1.07,2) else price end,
  case po.cc when 'TR' then 20 when 'DE' then 19 when 'RU' then 20 else 0 end, po.pod+po.lead+7, 'material', po.wps, po.wps, 'MAT', o.adm, maker||' üretici (demo)', 'ST-'||sc, 'P-'||sc||'-'||po.v, 'DRW-'||job||'-'||po.wps||'-'||(10+i), 'T-'||po.c||'-'||k||'-'||i, unit, 'Sertifikalı', 'SYS-'||po.wps, 'Ambalajlı teslim'
from _o o, _po po join _ln l using(p,k,c,job) on conflict do nothing;
insert into po_approvals(id,org_id,po_id,step,role_name,approver,decision,decided_at,remarks)
select pg_temp.did('poa:'||p||':'||k||':'||a.s), o.org, pg_temp.did('po:'||p||':'||k), a.s, a.role, case when x.ok then o.adm end, case when x.ok then 'approved' else 'waiting' end, case when x.ok then pod + a.s/2 end, case when x.ok then 'Uygun' end
from _o o, _po d cross join (values (0,'originator'),(1,'procurement_manager'),(2,'cost_control'),(3,'project_manager'),(4,'general_manager')) a(s,role)
cross join lateral (select (st='po' or a.s=0 or (a.s=1 and r%3=0)) ok) x where not (st='powait' and r%2=0) on conflict do nothing;
insert into po_payment_plan(id,org_id,po_id,description,pay_type,amount,due_date)
select pg_temp.did('pay:'||p||':'||k||':'||x.t), o.org, pg_temp.did('po:'||p||':'||k), x.d, x.t, round(tot.a*x.f,2), po.due + x.off
from _o o, _po po cross join lateral (select sum(qty*case when po.rev then round(price*1.07,2) else price end) a from _ln l where l.p=po.p and l.k=po.k) tot
cross join (values ('advance','Avans %20',0.2,-40),('delivery','Teslimatta %70',0.7,30),('retention','Teminat kesintisi %10',0.1,365)) x(t,d,f,off) on conflict do nothing;
insert into po_revisions(id,org_id,po_id,rev,snapshot,created_by,created_at)
select pg_temp.did('rev:'||p||':'||k), o.org, pg_temp.did('po:'||p||':'||k), 0, jsonb_build_object('po',jsonb_build_object('delivery_date',due,'status','approved','currency',cur),
  'lines',(select jsonb_agg(jsonb_build_object('id',pg_temp.did('pol:'||p||':'||k||':'||i),'item_no',i,'description',item,'qty',qty,'unit',unit,'unit_price',price)) from _ln l where l.p=po.p and l.k=po.k),'plan','[]'::jsonb), o.adm, pod+20
from _o o, _po po where rev on conflict do nothing;
insert into po_change_log(id,org_id,po_id,rev,line_id,item_no,field,old_value,new_value,reason,changed_by,changed_at)
select pg_temp.did('chg:'||p||':'||k||':'||i), o.org, pg_temp.did('po:'||p||':'||k), 1, pg_temp.did('pol:'||p||':'||k||':'||i), i, 'unit_price', price::text, round(price*1.07,2)::text, 'Hammadde fiyat artışı', o.adm, pod+20
from _o o, _po po join _ln l using(p,k,c,job) where po.rev
union all select pg_temp.did('chg:'||p||':'||k||':d'), o.org, pg_temp.did('po:'||p||':'||k), 1, null, null, 'delivery_date', due::text, (due+14)::text, 'Üretici termin güncellemesi', o.adm, pod+20 from _o o, _po po where rev
on conflict do nothing;
commit;
