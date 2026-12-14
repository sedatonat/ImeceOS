-- Ankatepe demo · supply 22: schedule, expediting, delay causes, shipments, logistics, risks, ratings, min stock, counts, subcontractor moves, KPIs.
begin;
create function pg_temp.did(k text) returns uuid language sql immutable as $$ select ('d'||substr(md5('ah-sup:'||k),2))::uuid $$;
create function pg_temp.h(k text) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,7))::bit(28)::int $$;
create temp table _o on commit drop as select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid org, 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid adm, date '2026-12-14' today;
create temp table _po on commit drop as
select x.*, due+case when (v*7)%10<4 then -(pg_temp.h(v||':'||seq||':'||job_no)%6) when (v*7)%10<8 then pg_temp.h(v||':'||seq||':'||job_no)%14-4 else pg_temp.h(v||':'||seq||':'||job_no)%38-3 end rd
from (select po.id, po.project_id, po.vendor_id, po.number, po.job_no, po.seq, po.currency, po.status, po.title, po.commodity, po.rfq_id, po.bidding_type, po.created_at::date pod, right(po.vendor_id::text,12)::int v, right(po.project_id::text,2)::int p, r.mr_id,
  coalesce((select (rv.snapshot->'po'->>'delivery_date')::date from po_revisions rv where rv.po_id=po.id and rv.rev=0), po.delivery_date) due
  from po left join rfq r on r.id=po.rfq_id where po.vendor_id::text like 'd0000000-%') x;

insert into proc_schedule(id,org_id,project_id,package_code,title,wps_code,po_id,mr_id,buyer,expeditor,criticality,supply_risk,profit_impact,lead_weeks,lead_weeks_opt,lead_weeks_pess,approval_weeks,inspection_weeks,ros_date,expected_delivery,category_code)
select pg_temp.did('ps:'||po.id), o.org, po.project_id, 'PKG-'||po.job_no||'-'||po.seq, po.title, m.wps_code, po.id, po.mr_id, o.adm, o.adm,
  case when (v-1)/5+1 in (11,13) then 'long_lead' when m.urgency<>'normal' then 'critical' else 'normal' end, case when (v-1)/5+1 in (11,13) then 3 else 1+po.seq%2 end, 1+po.seq%3,
  greatest(1,(due-pod)/7), greatest(1,(due-pod)/7-1), (due-pod)/7+4, 2, 1, due+7, rd, m.category_code
from _o o, _po po join mr m on m.id=po.mr_id where po.status in ('approved','waiting','draft') on conflict do nothing;
insert into proc_schedule_stages(schedule_id,org_id,stage,baseline,forecast,actual,notes)
select pg_temp.did('ps:'||po.id), o.org, s, b, f, case when f<o.today then f end, 'İş programına göre'
from _o o, _po po cross join generate_series(1,11) s
cross join lateral (select case when s<=7 then po.pod-30+s*4 else po.pod+(po.due-po.pod)*(s-7)/4 end b) x
cross join lateral (select case when s<=7 then x.b else x.b+greatest(0,po.rd-po.due)*(s-7)/4 end f) y
where po.status='approved' and po.rd>=o.today-10 on conflict do nothing;
insert into expediting_log(id,org_id,po_id,kind,body,next_action_date,risk,author,created_at)
select pg_temp.did('ex:'||po.id||':'||n), o.org, po.id, (array['call','email','visit','note'])[1+(po.seq+n)%4],
  case when po.due<o.today then (array['Termin aşıldı, yazılı kurtarma planı istendi.','Fabrika ziyareti: üretim kapasitesi yetersiz.','Kısmi sevkiyat için onay verildi.'])[n] else (array['Üretim planı teyit edildi.','Hammadde temini takip ediliyor.','Sevk tarihi için yazılı teyit istendi.'])[n] end,
  o.today+(po.seq%10)-3, case when po.due<o.today then 'high' when po.rd>po.due then 'medium' else 'low' end, o.adm, least(po.pod+n*8, o.today-n%3)
from _o o, _po po cross join generate_series(1,3) n where po.status='approved' and po.rd>=o.today-30 on conflict do nothing;
insert into po_delay_causes(id,org_id,po_line_id,po_id,cause,note,set_by)
select pg_temp.did('dc:'||l.id), o.org, l.id, po.id, case when po.p in (2,4,5,8) and po.seq%4=0 then 'customs' else (array['vendor','vendor','vendor','logistics','our_side','force_majeure','design_change'])[1+po.seq%7] end, 'Hızlandırma kaydından', o.adm
from _o o, _po po join po_lines l on l.po_id=po.id where po.status in ('approved','closed') and po.rd>po.due and po.due<o.today on conflict do nothing;

-- shipments: imports of the last year and everything still on the way (part of domestic too)
create temp table _sh on commit drop as
select s.*, row_number() over(partition by p order by pod,seq)::int sn, least(rd-12, o.today-1) etd,
  case when rd<o.today then 'at_site' else (array['ready','on_way','at_port'])[1+seq%3] end st, p not in (1,3,6,9,11) intl, (array['İstanbul','Mersin','Hamburg'])[1+seq%3] orig,
  case p when 2 then 'Basra' when 4 then 'Kazan' when 5 then 'Musul' when 7 then 'Frankfurt' when 8 then 'Samara' when 10 then 'Erbil' when 1 then 'İstanbul şantiye' when 3 then 'Konya' when 6 then 'Ankara' when 9 then 'İzmir' else 'Gaziantep' end dest
from _po s, _o o where s.status in ('approved','closed') and s.rd>o.today-270 and s.rd<o.today+25 and (s.p not in (1,3,6,9,11) or s.seq%3=0 or s.rd>=o.today);
insert into voyages(id,org_id,name,description,remarks,origin_country,origin_city,dest_country,dest_city,created_at)
select pg_temp.did('voy:'||id), o.org, 'V-'||job_no||'-'||seq, 'Sevkiyat seferi '||number, 'Planlı sefer', case when orig='Hamburg' then 'DE' else 'TR' end, orig, case p when 2 then 'IQ' when 5 then 'IQ' when 10 then 'IQ' when 4 then 'RU' when 8 then 'RU' when 7 then 'DE' else 'TR' end, dest, etd-7 from _o o, _sh on conflict do nothing;
insert into consignments(id,org_id,voyage_id,number,from_place,to_place,vehicle_info,transport_mode,shipping_agent,shipment_type,contract_split,etd,atd,eta_port,ata_port,eta,ata,is_local_content,has_customs,notes)
select pg_temp.did('cns:'||id), o.org, pg_temp.did('voy:'||id), 'CNS-'||job_no||'-'||seq, orig, dest, 'DEMO-'||(100+seq), case when p=2 then 'Deniz' else 'Kara' end, 'Örnek Forwarder (demo)', 'FCL', 'Malzeme', etd, case when st<>'ready' then etd end, etd+7, case when st in ('at_port','at_site') then etd+8 end, etd+12, case when st='at_site' then rd end, not intl, intl, 'Sevk planına göre' from _o o, _sh on conflict do nothing;
-- customs; RU / IQ sometimes held
insert into customs(id,org_id,consignment_id,customs_type,expiration_date,declaration_no,declaration_date,et_in,et_out,at_in,at_out,customs_point,final_destination,importer,custom_duty,notes)
select pg_temp.did('cus:'||id), o.org, pg_temp.did('cns:'||id), 'Import', etd+90, 'DEMO-GB-'||job_no||'-'||seq, etd+6, etd+7, etd+9, case when st in ('at_port','at_site') then etd+8 end, case when st='at_site' then etd+9+case when p in (2,4,5,8) and seq%5=0 then 9 else 0 end end,
  case when p in (2,5,10) then 'İbrahim Halil / Umm Qasr' when p in (4,8) then 'Verkhny Lars' else 'Kapıkule' end, dest, 'Ankatepe İnşaat (demo)', true, case when p in (2,4,5,8) and seq%5=0 then 'Belge eksikliği nedeniyle gümrükte bekletildi' else 'Sorunsuz' end from _o o, _sh where intl on conflict do nothing;
insert into shipments(id,org_id,project_id,seq,description,remarks,po_id,vendor_id,sub_supplier,incoterms,net_weight,gross_weight,shipper_info,port_charge_payer,inland_payer,status,voyage_id,consignment_id,special_packing,created_at)
select pg_temp.did('shp:'||id), o.org, project_id, sn, title, 'Sipariş '||number, id, vendor_id, 'Üretici (demo)', case when intl then 'CPT' else 'DAP' end, 6000+seq*37, 6500+seq*39, 'Tedarikçi fabrikası, '||orig, 'Alıcı', 'Satıcı', st, pg_temp.did('voy:'||id), pg_temp.did('cns:'||id), seq%9=0, etd-7 from _o o, _sh on conflict do nothing;
insert into containers(id,org_id,voyage_id,container_no,container_type,tare_weight,ownership,ata_port,allowance_days,export_date,at_site)
select pg_temp.did('cnt:'||id), o.org, pg_temp.did('voy:'||id), 'DEMU'||(1000000+p*1000+seq), case when seq%2=0 then '40HC' else '20DC' end, 2300, 'rented', case when st in ('at_port','at_site') then etd+8 end, 14, case when st='at_site' and rd<o.today-30 then rd+10 end, st='at_site' from _o o, _sh where intl on conflict do nothing;
insert into packs(id,org_id,shipment_id,pack_no,pack_type,size_info,storage_cond,gross_weight,length_cm,width_cm,height_cm,volume_m3,container_id)
select pg_temp.did('pk:'||id), o.org, pg_temp.did('shp:'||id), 'PK-'||job_no||'-'||seq, (array['pallet','crate','bundle','package'])[1+seq%4], '240x120x150 cm', 'Kapalı / kuru', 6500+seq*39, 240, 120, 150, 4.32, case when intl then pg_temp.did('cnt:'||id) end from _o o, _sh on conflict do nothing;
insert into pack_items(id,org_id,pack_id,po_line_id,qty)
select pg_temp.did('pki:'||l.id), o.org, pg_temp.did('pk:'||s.id), l.id, l.qty from _o o, _sh s join po_lines l on l.po_id=s.id on conflict do nothing;
insert into inspections(id,org_id,shipment_id,inspection_type,inspection_no,forecast_date,actual_date,report_date,remarks,result,inspector,location)
select pg_temp.did('isp:'||id), o.org, pg_temp.did('shp:'||id), 'PSI', 'INS-'||job_no||'-'||seq, etd-4, case when st<>'ready' then etd-3 end, case when st<>'ready' then etd-2 end, 'Sevk öncesi muayene', case when st='ready' then 'pending' when seq%19=0 then 'failed' else 'passed' end, 'Kalite ekibi', 'Tedarikçi fabrikası' from _o o, _sh where (v-1)/5+1 in (3,9,10,11,13) on conflict do nothing;
insert into lg_shipment_exceptions(id,org_id,shipment_id,po_id,project_id,exc_type,title,cause,owner,action,due_date,status,closed_at,cost_impact,currency,created_by,created_at)
select pg_temp.did('lx:'||s.id), o.org, pg_temp.did('shp:'||s.id), s.id, s.project_id, x.t, x.title||' · '||s.number, x.cause, o.adm, x.act, case when op then o.today+(seq%7)-3 else rd+10 end, case when op then 'open' else 'closed' end, case when not op then least(rd+12,o.today) end, 250*(seq%8), s.currency, o.adm, etd+5
from _o o, _sh s cross join lateral (select s.st<>'at_site' or (s.rd>o.today-20) op, case when s.p in (2,4,5,8) and s.seq%5=0 then 2 else s.seq%5 end m) f
join (values (0,'delay','Araç gecikmesi','Sınır kapısında yoğunluk','Alternatif kapı planı'),(1,'damage','Ambalaj hasarı','Elleçleme hatası','Sigorta bildirimi'),(2,'customs_hold','Gümrükte bekleme','Menşe / uygunluk belgesi eksik','Belge tamamlanacak'),(3,'documentation','Belge uyumsuzluğu','Paket listesi farkı','Revize belge istendi'),(4,'short_over','Eksik teslim','Yükleme sayım hatası','Kalan miktar sevk edilecek')) x(m,t,title,cause,act) on x.m=f.m
where s.seq%3=0 or (s.p in (2,4,5,8) and s.seq%5=0) on conflict do nothing;

insert into lg_carrier(code,org_id,name,country,owner_name,rating,fleet,founded)
select 'AH'||n, o.org, (array['Ankaray Nakliyat','Bozkır Lojistik','Tuna Hat Taşımacılık','Zagros Freight'])[n]||' (demo)', (array['TR','TR','DE','IQ'])[n], 'Demo Yönetici '||n, 3.8+n*0.2, 20+n*8, 2008+n from _o o, generate_series(1,4) n on conflict do nothing;
insert into lg_vehicle(id,org_id,carrier_code,plate,type,model,year,gps_device_id) select 'AH-VEH-'||n, o.org, 'AH'||(1+n%4), 'DEMO-'||(700+n), 'TIR', 'Çekici (demo)', 2019+n%6, 'GPS-AH-'||n from _o o, generate_series(1,24) n on conflict do nothing;
insert into lg_driver(id,org_id,carrier_code,name,licence,src_licence,languages,experience_y) select 'AH-DRV-'||n, o.org, 'AH'||(1+n%4), (array['Hasan','Kemal','Osman','Serkan','Yusuf','İlker'])[1+n%6]||' '||(array['Acar','Polat','Güneş','Kurt','Taş'])[1+n%5], 'CE', 'SRC3', 'TR, EN', 4+n%15 from _o o, generate_series(1,24) n on conflict do nothing;
create temp table _tr on commit drop as
select s.*, row_number() over(order by p,seq)::int rn, 'AH-TRP-'||job_no||'-'||seq code, case when st='at_site' then 'UNLOADED' when st='at_port' then 'CUSTOMS' when st='ready' then 'PLANNED' when rd>due then 'DELAYED' else 'IN_TRANSIT' end ts,
  case p when 2 then 30.5 when 4 then 55.8 when 5 then 36.3 when 7 then 50.1 when 8 then 53.2 when 10 then 36.2 when 1 then 41.1 when 3 then 37.9 when 9 then 38.4 when 11 then 37.1 else 39.9 end la,
  case p when 2 then 47.8 when 4 then 49.1 when 5 then 43.1 when 7 then 8.7 when 8 then 50.1 when 10 then 44.0 when 1 then 28.7 when 3 then 32.5 when 9 then 27.1 when 11 then 37.4 else 32.8 end ln,
  case p when 2 then 2700 when 4 then 3100 when 5 then 1800 when 7 then 2200 when 8 then 3300 when 10 then 1900 when 1 then 60 when 3 then 660 else 600 end km
from _sh s, _o o where s.rd>o.today-45;
insert into lg_project(code,org_id,name,country,city,lat,lng,client) select distinct on (job_no) job_no, o.org, 'Ankatepe proje '||job_no||' (demo)', case p when 2 then 'IQ' when 5 then 'IQ' when 4 then 'RU' when 8 then 'RU' when 7 then 'DE' else 'TR' end, dest, la, ln, 'Proje işvereni (demo)' from _o o, _tr on conflict do nothing;
insert into lg_trip(code,org_id,project_code,corridor,corridor_name,route_km,km_done,vehicle_id,driver_id,load_type,status,origin,destination,lat,lng,place,next_point,departed_at,eta_contract,eta_carrier,eta_system,ros,ros_risk,freight_eur,last_src,last_ping)
select code, o.org, job_no, 'AH', orig||' → '||dest, km, case ts when 'UNLOADED' then km when 'PLANNED' then 0 else km*6/10 end, 'AH-VEH-'||(1+rn%24), 'AH-DRV-'||(1+rn%24), case when seq%4=0 then 'LTL' else 'FTL' end, ts, orig, dest,
  case ts when 'UNLOADED' then la when 'PLANNED' then 41.0 else (41.0+la)/2 end, case ts when 'UNLOADED' then ln when 'PLANNED' then 29.0 else (29.0+ln)/2 end,
  case ts when 'UNLOADED' then dest when 'PLANNED' then orig when 'CUSTOMS' then 'Sınır gümrüğü' else 'Güzergâh üzerinde' end, dest, case when ts<>'PLANNED' then etd end, due, etd+12, rd, due+7, rd>due+7, km*1.4, 'OPS', least(etd+10,o.today)
from _o o, _tr on conflict do nothing;
insert into lg_trip_leg(trip_code,org_id,seq,name,lat,lng)
select code, o.org, n, case n when 1 then orig||' yükleme' else dest||' teslim' end, case n when 1 then 41.0 else la end, case n when 1 then 29.0 else ln end from _o o, _tr cross join generate_series(1,2) n on conflict do nothing;
insert into lg_consignment(trip_code,org_id,owner,shipment_code,package_code,po_code,po_line_no,mr_code,supplier,item_code,description,qty,uom,weight_kg,volume_m3,wps_code,pickup,drop_point)
select t.code, o.org, 'OWN', s.scn, 'PK-'||t.job_no||'-'||t.seq, t.number, l.item_no, m.number, v.name, l.stock_code, l.description, l.qty, l.unit, 2000+l.item_no*350, 1.4, l.wps_code, t.orig, t.dest
from _o o, _tr t join po_lines l on l.po_id=t.id join shipments s on s.id=pg_temp.did('shp:'||t.id) join vendors v on v.id=t.vendor_id left join mr m on m.id=t.mr_id
where not exists (select 1 from lg_consignment x where x.trip_code=t.code);

insert into supply_risks(id,org_id,project_id,title,schedule_id,po_id,vendor_id,item,category,probability,impact,response,owner,action,review_due,status,residual_probability,residual_impact,created_by,created_at)
select pg_temp.did('sr:'||po.id), o.org, po.project_id, x.title||' · '||po.number, s.id, po.id, po.vendor_id, po.title, x.cat, 2+po.seq%4, 2+po.seq%3, (array['treat','treat','transfer','tolerate','terminate'])[1+po.seq%5], o.adm, x.act,
  o.today+(po.seq%40)-12, case when po.status='closed' or po.rd<o.today then 'closed' else 'open' end, 1+po.seq%2, 2, o.adm, po.pod
from _o o, _po po left join proc_schedule s on s.po_id=po.id
cross join lateral (select case when po.bidding_type='sole_source' then 'single_source' when po.p in (4,8) then 'geopolitical' when po.p in (2,5) then 'logistics' when po.rd>po.due then 'delivery' else (array['quality','financial','capacity','compliance'])[1+po.seq%4] end cat) c
join (values ('single_source','Tek kaynak bağımlılığı','Alternatif tedarikçi onayı'),('geopolitical','Yaptırım ve sınır riski','Alternatif güzergâh ve ödeme kanalı'),('logistics','Gümrük ve nakliye riski','Belge ön kontrolü'),('delivery','Teslim gecikmesi','Haftalık hızlandırma'),('quality','Kalite uygunsuzluğu','Sevk öncesi muayene'),('financial','Tedarikçi mali durumu','Teminat mektubu'),('capacity','Üretim kapasitesi','Kapasite teyidi'),('compliance','Sertifika uygunluğu','Belge denetimi')) x(cat,title,act) on x.cat=c.cat
where po.status in ('approved','closed') and (po.bidding_type='sole_source' and po.seq%2=0 or (po.status='approved' and po.rd>=o.today and po.seq%3=0) or po.seq%25=0) on conflict do nothing;
commit;
