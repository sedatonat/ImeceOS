-- Holding demo (site/quality, ids f0000000-…): insert-only, fictitious. Run in numeric order. Applied 2026-12-14.
begin;
insert into eq_assets(id,org_id,code,name,class_code,ownership,make,model,year,serial_no,plate,capacity,vendor_id,status,yard,location,hour_meter,odometer,meter_at,telematics_id,tracker_code,purchase_date,purchase_cost,book_value,rate_hour,rate_standby_hour,rate_day,rate_month,currency,note)
select ('f0000000-0020-4000-8000-'||lpad(g::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','AH-'||c.code||'-'||lpad(g::text,3,'0'),c.name||' '||g,c.code,own,(array['Demo Heavy','Demo Power','Demo Lift','Demo Trans'])[1+g%4],c.code||'-'||(100+g%9*10),2016+g%10,'SER-'||(70000+g),
 'AH '||lpad(g::text,4,'0'),(array['5 t','20 t','50 t','100 kVA','12 m','30 m3/h'])[1+g%6],case when own<>'OWN' then ('f0000000-00ff-4000-8000-'||lpad((case when own='RENT' then 12 else 6 end)::text,12,'0'))::uuid end,'AVAILABLE','Ankatepe Makina merkez parkı (demo)','Şantiye parkı',800+g*23%5000,1000+g*517%90000,timestamptz '2026-12-13 18:00+03',
 'TM-'||(9000+g),'TRK-'||(5000+g),date '2016-03-01'+(g%10)*365,40000+(g*1777)%400000,20000+(g*977)%200000,45+g%60,20+g%25,coalesce(c.rate_day,300+g%400),coalesce(c.rate_month,5000+g*31%9000),'EUR','Demo filo kaydı.'
from generate_series(1,180) g join (select code,name,rate_day,rate_month,row_number() over(order by sort,code) rn from eq_classes where org_id is null and code<>'OTH') c on c.rn=1+g%18
cross join lateral (select case when g%11=0 then 'RENT' when g%17=0 then 'RENT_WET' else 'OWN' end own) o
on conflict do nothing;
insert into eq_documents(id,org_id,asset_id,doc_type,number,issuer,issued_on,expires_on,note,created_by)
select ('f0000000-0021-4000-8000-'||right(a.id::text,9)||lpad(u.i::text,3,'0'))::uuid,a.org_id,a.id,u.t,u.t||'-'||right(a.code,3),'Yetkili kuruluş (demo)',date '2026-01-15'+(u.i*7+length(a.code))::int,date '2027-01-05'+(right(a.id::text,3)::int*7)%340,'Güncel belge dosyada.','e646b180-f105-490f-95d4-8504ff78e46f'
from eq_assets a join eq_classes c on c.code=a.class_code and c.org_id is null cross join lateral unnest(c.required_docs) with ordinality u(t,i)
where a.id::text like 'f0000000-0020-%'
on conflict do nothing;
insert into eq_operators(id,org_id,name,employer_vendor_id,employee_no,phone,cert_type,cert_no,cert_expires,classes,is_active,note)
select ('f0000000-0022-4000-8000-'||lpad(g::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',(array['Ali','Mehmet','Hasan','Yusuf','Ömer','Kemal','Emre','Burak','Serkan','Murat','Kadir','Sinan'])[1+g%12]||' '||(array['Yıldız','Demir','Kaya','Şahin','Aydın','Arslan','Koç','Kurt','Aslan','Polat','Er'])[1+g%11],
 'f0000000-00ff-4000-8000-000000000006','OP-'||(1000+g),'—',case when g%4=0 then 'DRIVER' else 'MYK' end,'MYK-'||(50000+g),date '2027-01-10'+(g*13)%700,array[(array['EXC','DOZ','LDR','GRD','RLR','MCR','TRK','VEH','TLH','PMP'])[1+g%10]],true,'Demo operatör.'
from generate_series(1,130) g on conflict do nothing;
insert into eq_requests(id,org_id,project_id,class_code,qty,description,wps_code,cost_code,need_from,need_to,operator_required,priority,status,source,mr_code,decision_note,requested_name,created_at)
select ('f0000000-0023-4000-8000-'||lpad(g::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',('b0000000-0000-4000-8000-'||lpad((array[1,2,3,4,5,6,7,8,11])[1+g%9]::text,12,'0'))::uuid,(array['EXC','DOZ','LDR','GRD','RLR','MCR','TCR','PLT','TLH','PMP','TRK','VEH','GEN','CMP'])[1+g%14],1+g%3,
 'Saha iş programı gereği ekipman talebi.',(array['02','03','06','07'])[1+g%4],(array['01-010','03-100','05-020'])[1+g%3],d+14,d+104,g%2=0,(array['NORMAL','HIGH','NORMAL','URGENT','LOW'])[1+g%5],
 case when g<=12 then 'REQUESTED' when g%19=0 then 'REJECTED' when g%13=0 then 'PARTIAL' when g<=30 then 'APPROVED' else 'FULFILLED' end,case when g%7=0 then 'RENT' else 'OWN' end,'MR-EQ-'||lpad(g::text,4,'0'),case when g%19=0 then 'Mevcut ekipman yeterli görüldü.' else 'Planlama ile uygun bulundu.' end,'Saha şefi (demo)',d::timestamptz
from generate_series(1,200) g cross join lateral (select date '2026-12-10'-g*3 d) x on conflict do nothing;
insert into eq_rentals(id,org_id,vendor_id,project_id,class_code,description,wet,mr_code,po_code,rate_basis,rate,currency,min_days,markup_pct,on_hire,planned_off_hire,off_hire,status,note,asset_id)
select ('f0000000-0024-4000-8000-'||right(a.id::text,12))::uuid,a.org_id,a.vendor_id,('b0000000-0000-4000-8000-'||lpad((array[1,2,3,4,5,6,7,8])[1+right(a.id::text,3)::int%8]::text,12,'0'))::uuid,a.class_code,a.name||' kiralama',a.ownership='RENT_WET','MR-KR-'||right(a.code,3),'PO-KR-'||right(a.code,3),'MONTH',a.rate_month,'EUR',30,5,date '2026-01-05',date '2027-03-31',null,'ON_HIRE','Aylık hakediş ile takip edilir.',a.id
from eq_assets a where a.id::text like 'f0000000-0020-%' and a.ownership<>'OWN' on conflict do nothing;
insert into eq_assignments(id,org_id,asset_id,project_id,wps_code,cost_code,start_date,end_date,actual_start,actual_end,status,charge_basis,rate_hour,rate_standby_hour,rate_day,rate_month,currency,trip_code,note,created_at)
select ('f0000000-0025-4000-8000-'||lpad((g*10+k)::text,12,'0'))::uuid,a.org_id,a.id,('b0000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,(array['02','03','06','07'])[1+g%4],(array['01-010','03-100','05-020'])[1+g%3],sd,ed,case when st<>'PLANNED' then sd end,case when st='RETURNED' then ed end,st,
 c.charge_basis,a.rate_hour,a.rate_standby_hour,a.rate_day,a.rate_month,'EUR','TRIP-'||(g*10+k),'Planlama onaylı görevlendirme.',(sd-7)::timestamptz
from eq_assets a join eq_classes c on c.code=a.class_code and c.org_id is null cross join lateral (select right(a.id::text,3)::int g) i cross join generate_series(0,1) k
cross join lateral (select case when k=0 then (array[9,10])[1+g%2] else (array[1,2,3,4,5,6,8,7])[1+g%8] end n) p
cross join lateral (select case when k=0 then case when g%2=0 then date '2023-03-06' else date '2022-06-06' end+g%90 else date '2026-01-05'+g%120 end sd,case when k=0 then case when g%2=0 then date '2025-11-28' else date '2025-05-30' end else date '2027-06-30' end ed,
 case when k=0 then 'RETURNED' when g%29=0 then 'PLANNED' when g%31=0 then 'MOBILIZING' else 'ON_SITE' end st) s
where a.id::text like 'f0000000-0020-%' and (k=1 and g%9<>0 or k=0) on conflict do nothing;
insert into eq_usage(id,org_id,asset_id,assignment_id,project_id,work_date,work_hours,standby_hours,breakdown_hours,meter_end,odometer_end,fuel_lt,operator_id,operator_name,wps_code,cost_code,source,note,created_by,created_at)
select ('f0000000-0026-4000-8000-'||lpad((right(s.id::text,5)::int*10000+(d-s.start_date))::text,12,'0'))::uuid,s.org_id,s.asset_id,s.id,s.project_id,d,wh,greatest(0,9-wh-bh),bh,500+(d-date '2022-01-01')*6+i%500,a.odometer+(d-date '2026-12-13')*20,round(wh*(8+i%14),1),
 o.id,o.name,s.wps_code,s.cost_code,(array['OPERATOR','TELEMATICS','MANUAL'])[1+h%3],case when bh>0 then 'Arıza nedeniyle duruş.' when wh<4 then 'İş cephesi bekleme.' else 'Normal vardiya.' end,'e646b180-f105-490f-95d4-8504ff78e46f',d::timestamptz+interval '19 hours'
from eq_assignments s join eq_assets a on a.id=s.asset_id cross join lateral (select right(a.id::text,3)::int i) x
cross join lateral generate_series(s.start_date,least(coalesce(s.actual_end,date '2026-12-13'),date '2026-12-13'),interval '1 day') t cross join lateral (select t::date d) y
cross join lateral (select hashtext(s.id::text||d::text)&2147483647 h) z
cross join lateral (select case when h%37=0 then 4.0 else 0 end::numeric bh) b
cross join lateral (select case when h%37=0 then 3.0 else 4+h%11*0.5 end::numeric wh) w
join eq_operators o on o.id=('f0000000-0022-4000-8000-'||lpad((1+i%130)::text,12,'0'))::uuid
where s.id::text like 'f0000000-0025-%' and s.status in ('ON_SITE','RETURNED') and extract(isodow from d)<>7 and (d>date '2026-10-31' and s.status='ON_SITE' or (d-s.start_date)%9=0)
on conflict do nothing;
insert into eq_pm_plans(id,org_id,class_code,name,every_hours,every_days,tasks,is_active)
select ('f0000000-0027-4000-8000-'||lpad(row_number() over(order by c.code,k)::text,12,'0'))::uuid,'417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',c.code,c.name||case k when 1 then ' periyodik bakım' else ' yıllık genel bakım' end,case k when 1 then coalesce(c.pm_hours,250) end,case k when 1 then 90 else 365 end,array['Yağ ve filtre değişimi','Hidrolik kontrol','Güvenlik donanımı testi','Elektrik kontrolü'],true
from eq_classes c, generate_series(1,2) k where c.org_id is null on conflict do nothing;
insert into eq_work_orders(id,org_id,asset_id,project_id,kind,title,description,priority,status,requested_by,mechanic,meter_at,opened_at,started_at,done_at,down_start,down_end,labor_hours,labor_cost,parts_cost,external_cost,currency,po_code,warranty,note,created_by,created_at)
select ('f0000000-0028-4000-8000-'||lpad((i*100+g)::text,12,'0'))::uuid,a.org_id,a.id,('b0000000-0000-4000-8000-'||lpad((array[1,2,3,4,5,6,8,7])[1+i%8]::text,12,'0'))::uuid,kd,
 case kd when 'BREAKDOWN' then (array['Hidrolik hortum patlağı','Motor hararet arızası','Alternatör arızası','Lastik / palet hasarı','Şanzıman sorunu'])[1+(i+g)%5] when 'PM' then 'Periyodik bakım '||(250*(1+g%4))||' saat' when 'CM' then 'Planlı onarım: aşınan parça değişimi' else 'Muayene bulgusu giderilmesi' end,
 'Atölye iş emri; yapılan işlemler ve parçalar kayıt altında.',case when kd='BREAKDOWN' then 'HIGH' when g%7=0 then 'CRIT' else 'MED' end,st,'Saha formeni (demo)','Makina teknisyeni '||(1+i%9)||' (demo)',800+g*250,ts,case when st<>'OPEN' then ts+interval '4 hours' end,case when st='DONE' then ts+make_interval(days=>1+(i+g)%4) end,
 case when kd='BREAKDOWN' then ts end,case when kd='BREAKDOWN' and st='DONE' then ts+make_interval(days=>1+(i+g)%4) end,2+(i+g)%14,(2+(i+g)%14)*35,80+(i*g*37)%2500,case when g%5=0 then 350 else 0 end,'EUR','PO-BK-'||i||'-'||g,g%13=0,case when st='WAIT_PARTS' then 'Yedek parça bekleniyor.' else 'İşlem kaydedildi.' end,'e646b180-f105-490f-95d4-8504ff78e46f',ts
from eq_assets a cross join lateral (select right(a.id::text,3)::int i) x cross join generate_series(1,10) g
cross join lateral (select case when g%3=0 then 'BREAKDOWN' when g=7 then 'INSPECTION' when g=5 then 'CM' else 'PM' end kd, timestamptz '2026-12-12 09:00+03'-make_interval(days=>(10-g)*75+i%60) ts) y
cross join lateral (select case when ts<timestamptz '2026-11-25' then 'DONE' when i%5=0 then 'WAIT_PARTS' when i%7=0 then 'OPEN' when i%9=0 then 'IN_PROGRESS' else 'DONE' end st) z
where a.id::text like 'f0000000-0020-%' on conflict do nothing;
insert into eq_inspections(id,org_id,asset_id,project_id,kind,insp_date,inspector,company,result,items,meter,report_no,next_due,note,created_by,created_at)
select ('f0000000-0029-4000-8000-'||lpad((i*100+g)::text,12,'0'))::uuid,a.org_id,a.id,('b0000000-0000-4000-8000-'||lpad((array[1,2,3,4,5,6,8,7])[1+i%8]::text,12,'0'))::uuid,case when g%6=0 then 'PERIODIC' when g=1 then 'MOBILIZATION' else 'DAILY' end,d,'Muayene sorumlusu (demo)','Bağımsız muayene kuruluşu (demo)',r,
 jsonb_build_array(jsonb_build_object('text','Frenler ve direksiyon','ok',true),jsonb_build_object('text','Hidrolik sızıntı','ok',r='PASS'),jsonb_build_object('text','Emniyet donanımı','ok',true)),800+g*200,'MR-'||i||'-'||g,d+30,case when r='PASS' then 'Uygun.' else 'Küçük eksikler giderilecek.' end,'e646b180-f105-490f-95d4-8504ff78e46f',d::timestamptz
from eq_assets a cross join lateral (select right(a.id::text,3)::int i) x cross join generate_series(1,12) g cross join lateral (select date '2026-12-10'-(12-g)*30-i%20 d, case when (i+g)%17=0 then 'PASS_NOTES' else 'PASS' end r) y
where a.id::text like 'f0000000-0020-%' on conflict do nothing;
insert into eq_tool_checkouts(id,org_id,asset_id,to_kind,to_name,project_id,out_at,due_back,back_at,out_condition,back_condition,status,note,created_by)
select ('f0000000-002a-4000-8000-'||lpad((right(a.id::text,3)::int*100+g)::text,12,'0'))::uuid,a.org_id,a.id,'PERSON','Saha teknisyeni '||g||' (demo)',('b0000000-0000-4000-8000-'||lpad((1+g%8)::text,12,'0'))::uuid,t,t::date+14,case when g<8 then t+interval '10 days' end,'Sağlam, eksiksiz.',case when g<8 then 'Sağlam.' end,case when g<8 then 'RETURNED' else 'OUT' end,'Zimmet formu imzalandı.','e646b180-f105-490f-95d4-8504ff78e46f'
from eq_assets a, generate_series(1,8) g cross join lateral (select timestamptz '2026-12-05 09:00+03'-make_interval(days=>(8-g)*30) t) x where a.id::text like 'f0000000-0020-%' and a.class_code in ('TOL','MSR') on conflict do nothing;
insert into eq_charges(id,org_id,period,project_id,asset_id,assignment_id,wps_code,cost_code,basis,qty_work,qty_standby,rate,rate_standby,fuel_lt,fuel_amount,amount,currency,status,posted_at,posted_by)
select ('f0000000-002b-4000-8000-'||lpad(row_number() over(order by assignment_id,to_char(work_date,'YYYY-MM'))::text,12,'0'))::uuid,org_id,to_char(work_date,'YYYY-MM'),project_id,asset_id,assignment_id,max(wps_code),max(cost_code),'HOUR',sum(work_hours),sum(standby_hours),45,20,sum(fuel_lt),round(sum(fuel_lt)*1.3,2),round(sum(work_hours)*45+sum(standby_hours)*20,2),'EUR',
 case when to_char(work_date,'YYYY-MM')<'2026-12' then 'POSTED' else 'DRAFT' end,case when to_char(work_date,'YYYY-MM')<'2026-12' then timestamptz '2026-12-03' end,case when to_char(work_date,'YYYY-MM')<'2026-12' then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end
from eq_usage where id::text like 'f0000000-0026-%' and work_date>=date '2026-01-01' group by org_id,project_id,asset_id,assignment_id,to_char(work_date,'YYYY-MM')
on conflict do nothing;
commit;
