-- Ankatepe Holding demo (fictitious): employees, pay, payroll parameters, timesheets, payroll, leave, certificates, teams, IT, expense claims.
-- Run after 00_core.sql (and the vendor seed, ids d…). Insert only, fixed ids (1a…). No national ID, bank or private-file fields.
-- Six transactions, in this order. Temp tables and pg_temp functions live only inside each run.

-- ───── 1 · Employees, pay cards, parameters ─────
begin;
create or replace function pg_temp.i(n bigint) returns uuid language sql immutable as $$ select ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create or replace function pg_temp.h(n bigint, salt text) returns int language sql immutable as $$ select (hashtext(salt||n)::bigint & 2147483647)::int $$;
create or replace function pg_temp.u(n bigint, salt text) returns numeric language sql immutable as $$ select (pg_temp.h(n,salt)%10000)/10000.0 $$;
create or replace function pg_temp.pick(a text[], n bigint, salt text) returns text language sql immutable as $$ select a[1+pg_temp.h(n,salt)%array_length(a,1)] $$;

create temp table e on commit drop as
with g(p, act, lv, unit, cc, sd, ed) as (values
 (0,500,90,null::int,'TR',date '2006-03-01',date '2026-12-14'),(1,320,55,2,'TR','2025-03-01','2026-12-14'),(2,500,110,7,'IQ','2024-09-01','2026-12-14'),
 (3,380,60,3,'TR','2025-06-01','2026-12-14'),(4,350,80,6,'RU','2025-01-01','2026-12-14'),(5,260,45,3,'IQ','2025-04-01','2026-12-14'),
 (6,480,95,2,'TR','2024-11-01','2026-12-14'),(7,220,25,8,'DE','2025-09-01','2026-12-14'),(8,420,90,6,'RU','2025-02-01','2026-12-14'),
 (9,0,260,3,'TR','2023-02-01','2025-12-31'),(10,0,220,7,'IQ','2022-05-01','2025-06-30'),(11,210,8,2,'TR','2026-11-01','2026-12-14')),
s as (select row_number() over (order by (k>act), p, k)::int n, g.*, k::int, k>act as gone, (ed-sd) d from g, generate_series(1,act+lv) k),
t as (select s.*, case
  when p=0 and not gone then date '2026-11-30' - floor(7500*power(pg_temp.u(n,'a'),2))::int
  when p=0 then date '2008-01-01' + floor(5200*pg_temp.u(n,'a'))::int
  when p=11 then sd + floor(pg_temp.u(n,'a')*case when gone then 8 else 40 end)::int
  when p in (9,10) then sd + floor(300*pg_temp.u(n,'a'))::int
  when gone then sd + floor(d*0.6*pg_temp.u(n,'a'))::int
  when pg_temp.h(n,'r')%100<75 then sd + floor(least(d,270)*pg_temp.u(n,'a'))::int
  else sd + least(d-20, 270+floor(greatest(0,d-270)*pg_temp.u(n,'a'))::int) end as s0 from s)
select t.n, t.p, t.cc, t.gone,
 case when p=0 then (array[11,12,12,13,14,14,15,16,16,16,17,17,18,19,20,21,22,4,4,5])[1+pg_temp.h(n,'un')%20] else unit end as unit,
 (cc<>'TR' and k>4 and pg_temp.h(n,'loc')%100<55) as local, s0 as start_date,
 case when not gone then null
  when p=0 then greatest(s0+90, date '2022-06-01' + floor(1640*pg_temp.u(n,'z'))::int)
  when p in (9,10) then greatest(s0+60, ed - floor(320*pg_temp.u(n,'z'))::int)
  when p=11 then s0+20+pg_temp.h(n,'z')%10
  else least(date '2026-12-04', s0+60+pg_temp.h(n,'z')%420) end as end_date,
 case
  when p>0 and k=1 then 'Proje Müdürü'
  when p>0 and k<=4 then (array['Şantiye Şefi','Teknik Ofis Şefi','İdari İşler Şefi'])[k-1]
  when p>0 and pg_temp.h(n,'tt')%100<18 then pg_temp.pick('{Saha Mühendisi,Saha Mühendisi,Elektrik Mühendisi,Makine Mühendisi,Planlama Mühendisi,Kalite Mühendisi,İSG Uzmanı,Harita Teknikeri,Depo Sorumlusu,Formen,Formen}',n,'t')
  when p>0 then (case when pg_temp.h(n,'cr')%100<22 then 'Kalıpçı Ustası' when pg_temp.h(n,'cr')%100<25 then 'İskele Ustası' when pg_temp.h(n,'cr')%100<42 then 'Demirci Ustası'
    when pg_temp.h(n,'cr')%100<54 then 'Betoncu' when pg_temp.h(n,'cr')%100<64 then 'Elektrik Teknisyeni' when pg_temp.h(n,'cr')%100<74 then 'Tesisatçı' when pg_temp.h(n,'cr')%100<80 then 'Kaynakçı'
    when pg_temp.h(n,'cr')%100<84 then 'Operatör' when pg_temp.h(n,'cr')%100<88 then 'Şoför' else 'Düz İşçi' end)
  else null end as title
from t;

update e set title = case when unit=11 then pg_temp.pick('{Genel Müdür Yardımcısı,Direktör,Koordinatör,Yönetici Asistanı}',n,'t')
 else (case unit when 12 then 'Satın Alma' when 13 then 'Lojistik' when 14 then 'Muhasebe' when 15 then 'İnsan Kaynakları' when 16 then 'Tasarım' when 17 then 'Planlama'
   when 18 then 'Kalite' when 19 then 'İSG' when 20 then 'Bilgi Teknolojileri' when 21 then 'Hukuk' when 22 then 'Teklif' when 4 then 'Makina Ekipman' else 'Gayrimenkul' end)
   ||' '||pg_temp.pick('{Uzmanı,Uzmanı,Uzmanı,Uzman Yardımcısı,Mühendisi,Şefi,Müdürü,Sorumlusu}',n,'t') end
where title is null;

insert into hr_employees(id, org_id, unit_id, reg_no, first_name, last_name, title, start_date, end_date, note, annual_leave_days, exit_completed_at, exit_completed_by)
select pg_temp.i(n), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', ('a0000000-0000-4000-8000-'||lpad(unit::text,12,'0'))::uuid, 'AH-'||lpad(n::text,5,'0'),
 case when not local then pg_temp.pick('{Ahmet,Mehmet,Mustafa,Ali,Hüseyin,Hasan,İbrahim,Osman,Murat,Emre,Burak,Serkan,Onur,Kerem,Volkan,Tolga,Cem,Barış,Deniz,Yusuf,Ayşe,Fatma,Zeynep,Elif,Merve,Selin,Esra,Gamze,Derya,Büşra,Ceren}',n,'fn')
  when cc='RU' then pg_temp.pick('{Ivan,Sergey,Dmitry,Alexey,Andrey,Pavel,Nikolay,Rustam,Marat,Olga,Elena,Anna,Irina}',n,'fn')
  when cc='IQ' then pg_temp.pick('{Ahmed,Mohammed,Ali,Hussein,Haider,Karrar,Mustafa,Omar,Yasir,Zainab,Noor,Sara}',n,'fn')
  else pg_temp.pick('{Lukas,Jonas,Felix,Paul,Tim,Jan,David,Anna,Lena,Julia,Laura,Marie}',n,'fn') end,
 case when not local then pg_temp.pick('{Yılmaz,Kaya,Demir,Şahin,Çelik,Yıldız,Yıldırım,Öztürk,Aydın,Özdemir,Arslan,Doğan,Kılıç,Aslan,Çetin,Kara,Koç,Kurt,Özkan,Şimşek,Polat,Korkmaz,Erdoğan,Güneş,Aksoy,Taş,Bulut,Keskin,Turan,Ünal}',n,'ln')
  when cc='RU' then pg_temp.pick('{Ivanov,Smirnov,Kuznetsov,Popov,Sokolov,Lebedev,Morozov,Volkov,Zakharov,Nurmuhametov}',n,'ln')
  when cc='IQ' then pg_temp.pick('{Al-Basri,Al-Mosuli,Hassan,Kadhim,Jabbar,Abbas,Salman,Kareem,Jasim,Naji}',n,'ln')
  else pg_temp.pick('{Müller,Schmidt,Schneider,Fischer,Weber,Becker,Wagner,Hoffmann,Koch,Richter}',n,'ln') end,
 title, start_date, end_date,
 case when p=0 then 'Merkez, İstanbul' else 'Proje '||(20000+p)||case when local then ' · yerel personel' else '' end end
  || case when gone then ' · ' || pg_temp.pick('{istifa,istifa,sözleşme sonu,proje sonu,performans,sağlık nedeni,emeklilik}',n,'why') else '' end,
 case when start_date < date '2011-12-01' then 26 when start_date < date '2020-12-01' then 20 else 14 end,
 case when gone then (end_date + time '17:00')::timestamptz end, case when gone then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end
from e on conflict do nothing;

insert into hr_employee_pay(id, org_id, employee_id, valid_from, wage_kind, wage, note, created_by)
select pg_temp.i(e.n*10+v.ix), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', pg_temp.i(e.n), greatest(v.f, e.start_date), 'gross',
 round((case when e.title ~ 'Müdür|Direktör' then 165000 when e.title ~ 'Şef|Koordinatör' then 110000 when e.title ~ 'Mühendis' then 85000
   when e.title ~ 'Uzman|Tekniker|Sorumlu|Formen|Asistan' then 62000 when e.title ~ 'Usta|Operatör|Kaynak|Teknisyen' then 48000 else 38000 end + (pg_temp.h(e.n,'w')%40)*250) * v.k / 50)*50,
 case when v.f <= e.start_date then 'İşe giriş ücreti (demo)' else 'Dönemsel ücret artışı (demo)' end, 'e646b180-f105-490f-95d4-8504ff78e46f'
from e, (values (1,date '2022-01-01',date '2022-06-30',0.18),(2,'2022-07-01','2022-12-31',0.23),(3,'2023-01-01','2023-06-30',0.35),(4,'2023-07-01','2023-12-31',0.45),
 (5,'2024-01-01','2024-12-31',0.65),(6,'2025-01-01','2025-12-31',0.80),(7,'2026-01-01','2026-12-31',1.0)) v(ix,f,t,k)
where not e.local and e.start_date <= v.t and coalesce(e.end_date, date '2026-12-14') >= greatest(v.f, date '2022-05-01')
on conflict do nothing;

insert into pr_params(id, org_id, valid_from, min_wage_gross, sgk_floor, sgk_ceiling, tax_brackets, severance_ceiling, note, responsible, created_by)
select pg_temp.i(v.ix), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', v.f, v.mw, v.mw, v.mw*7.5,
 jsonb_build_array(jsonb_build_object('upto',v.b,'rate',0.15), jsonb_build_object('upto',v.b*2.2,'rate',0.20), jsonb_build_object('upto',v.b*8,'rate',0.27),
   jsonb_build_object('upto',v.b*27,'rate',0.35), jsonb_build_object('upto',null,'rate',0.40)), v.sev,
 'Demo: geçmiş dönem için yaklaşık değerler, doğrulanmalı.', 'Demo bordro sorumlusu', 'e646b180-f105-490f-95d4-8504ff78e46f'
from (values (1,date '2022-01-01',5004.00,32000,10848.59),(2,'2022-07-01',6471.00,32000,15371.40),(3,'2023-01-01',10008.00,70000,19982.83),
 (4,'2023-07-01',13414.50,70000,23489.83),(5,'2024-01-01',20002.50,110000,35058.58)) v(ix,f,mw,b,sev)
on conflict do nothing;

insert into pr_settings(org_id, employer_name, monthly_hours, overtime_factor) values ('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2','Ankatepe Holding (demo)',225,1.5) on conflict do nothing;
insert into hr_settings(org_id, saturday_workday) values ('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', true) on conflict do nothing;
commit;

-- ───── 2 · Timesheets (crew headcounts counted from the employee table) ─────
begin;
create temp table ts on commit drop as
with pr(p, cc, sd, ed) as (values (1,'TR',date '2025-03-01',date '2026-12-14'),(2,'IQ','2024-09-01','2026-12-14'),(3,'TR','2025-06-01','2026-12-14'),
 (4,'RU','2025-01-01','2026-12-14'),(5,'IQ','2025-04-01','2026-12-14'),(6,'TR','2024-11-01','2026-12-14'),(7,'DE','2025-09-01','2026-12-14'),
 (8,'RU','2025-02-01','2026-12-14'),(9,'TR','2023-02-01','2025-12-31'),(10,'IQ','2022-05-01','2025-06-30'),(11,'TR','2026-11-01','2026-12-14')),
emp as (select substring(note from 'Proje 200(\d\d)')::int p, start_date s, coalesce(end_date,'2099-01-01') f,
  case when title in ('Kalıpçı Ustası','İskele Ustası') then 1 when title='Demirci Ustası' then 2 when title='Betoncu' then 3 when title='Elektrik Teknisyeni' then 4
   when title='Tesisatçı' then 5 when title='Kaynakçı' then 6 when title in ('Operatör','Şoför') then 7 when title='Düz İşçi' then 8 end c
 from hr_employees where id::text like '1a%' and note like 'Proje %'),
eid(a, b) as (values (date '2022-05-02',date '2022-05-04'),('2022-07-09','2022-07-12'),('2023-04-21','2023-04-23'),('2023-06-28','2023-07-01'),
 ('2024-04-10','2024-04-12'),('2024-06-16','2024-06-19'),('2025-03-30','2025-04-01'),('2025-06-06','2025-06-09'),('2026-03-20','2026-03-22'),('2026-05-27','2026-05-30')),
ram(a, b) as (values (date '2023-03-23',date '2023-04-20'),('2024-03-11','2024-04-09'),('2025-03-01','2025-03-29'),('2026-02-18','2026-03-19'),('2022-05-01','2022-05-01')),
ev(p, a, b, hf, ot, txt) as (values (8,date '2026-01-12',date '2026-01-18',0.2,0,'Aşırı soğuk (-30°C), dış işler durdu'),
 (2,'2025-05-12','2025-05-14',0.35,0,'Kum fırtınası, saha çalışması kısıtlandı'),(3,'2026-04-06','2026-04-11',0.4,0,'Sel ve yoğun yağış'),
 (6,'2026-06-08','2026-06-13',0.6,0,'Taşeron ödeme anlaşmazlığı, iş yavaşlatma'),(5,'2025-11-17','2025-11-21',0.5,0,'Güvenlik kısıtı, sahaya erişim sınırlı'),
 (4,'2026-10-01','2026-12-14',1.0,3,'Gecikme telafisi için uzun mesai'),(9,'2025-10-01','2025-12-31',1.0,3,'Teslim öncesi yoğunluk'),
 (10,'2025-05-01','2025-06-30',1.0,2,'Açılış öncesi yoğunluk'),(1,'2026-09-14','2026-09-19',0.75,0,'İSG denetimi sonrası iskele yenileme')),
days as (select pr.p, pr.cc, d::date d from pr, generate_series(pr.sd, pr.ed, interval '1 day') d
 where extract(isodow from d) <> case when pr.cc='IQ' then 5 else 7 end
   and not (pr.cc in ('TR','IQ') and exists (select 1 from eid where d::date between a and b))
   and to_char(d,'MM-DD') <> all(case pr.cc when 'TR' then array['01-01','04-23','05-01','05-19','07-15','08-30','10-29'] when 'IQ' then array['01-01','01-06','05-01','10-03']
     when 'RU' then array['01-01','01-02','01-03','01-04','01-05','01-06','01-07','01-08','02-23','03-08','05-01','05-09','06-12','11-04'] else array['01-01','05-01','10-03','12-25','12-26'] end)),
cr(c, crew, trade, wps, cost) as (values (1,'Kalıp ve iskele ekibi','formwork','03.02','03-100'),(2,'Demir ekibi','rebar','03.02','03-200'),(3,'Beton ekibi','concrete','03.03','03-300'),
 (4,'Elektrik ekibi','electrician','05.01','16-100'),(5,'Tesisat ekibi','fitter','06.01','15-100'),(6,'Kaynak ekibi','welder','05.02','05-100'),
 (7,'Operatör ve şoför ekibi','operator','02.01','02-100'),(8,'Genel işçi ekibi','general','01.01','01-100'),
 (9,'Taşeron kaba inşaat','formwork','03.01','03-100'),(10,'Taşeron elektrik','electrician','05.01','16-100'),(11,'Taşeron mekanik','fitter','06.01','15-100')),
own as (select d.p, d.cc, d.d, emp.c, count(*) n from days d join emp on emp.p=d.p and d.d between emp.s and emp.f and emp.c is not null group by 1,2,3,4),
allc as (select p, cc, d, c, n::numeric n from own
 union all select o.p, o.cc, o.d, v.c, sum(o.n)*v.sh from own o, (values (9,0.12),(10,0.06),(11,0.08)) v(c,sh) group by 1,2,3,4, v.sh),
k as (select a.*, cr.crew, cr.trade, cr.wps, cr.cost, ev.txt, coalesce(ev.hf,1.0) hf, coalesce(ev.ot,0) eot, extract(month from a.d)::int m,
  extract(isodow from a.d)::int dow, (a.cc='IQ' and exists (select 1 from ram where a.d between ram.a and ram.b)) isram,
  (hashtext(a.p||'-'||a.c||'-'||a.d)::bigint & 2147483647)::int h
 from allc a join cr using (c) left join ev on ev.p=a.p and a.d between ev.a and ev.b)
select row_number() over (order by d, p, c)::int rn, p, d, c, crew, trade, wps, cost,
 greatest(1, round(n * (0.89 + h%9/100.0) * hf
   * case when cc='RU' and m in (12,1,2) then case when c in (1,2,3,9) then 0.65 else 0.82 end when cc='TR' and m in (1,2) then case when c in (1,2,3,9) then 0.8 else 0.93 end
       when cc='DE' and m=1 then 0.88 when cc='IQ' and m in (7,8) then 0.92 when m=8 then 0.95 else 1 end
   * case when cc in ('RU','DE') and dow=6 then 0.45 else 1 end))::int headcount,
 case when isram then 6 when cc='RU' and m in (12,1,2) then 7 else 8 end::numeric hours,
 case when isram or txt like 'Aşırı%' then 0 when eot>0 then case when dow=6 then eot+1 else eot end
   when m between 5 and 10 and cc<>'DE' and h%10<4 then 2 when cc<>'DE' and h%10=0 then 1 when cc='DE' and h%20=0 then 1 else 0 end::numeric ot,
 coalesce(txt, case when isram then 'Ramazan: kısaltılmış mesai' when cc='RU' and m in (12,1,2) then 'Kış koşulları, kısa gün'
   when cc='IQ' and m in (7,8) then 'Yüksek sıcaklık, öğle arası uzatıldı' when h%97=0 then 'Malzeme bekleme' when h%89=0 then 'Ekipman arızası, kısmi duruş'
   when h%53=0 then 'Devamsızlık yüksek' else 'Plana uygun çalışma' end) note
from k;

with ven as (select id, row_number() over (order by id) r, count(*) over () c from vendors where org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and id::text like 'd%')
insert into timesheets(id, org_id, project_id, work_date, crew, trade, vendor_id, wps_code, cost_code, headcount, hours, overtime_hours, notes, created_by, created_at)
select ('1a000000-0000-4000-8000-'||lpad(ts.rn::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', ('b0000000-0000-4000-8000-'||lpad(ts.p::text,12,'0'))::uuid,
 d, crew, trade, ven.id, wps, cost, headcount, hours, ot, note, 'e646b180-f105-490f-95d4-8504ff78e46f', d + time '15:00'
from ts left join ven on ts.c>8 and ven.r = 1 + (ts.p*10+ts.c) % ven.c
on conflict do nothing;
commit;

-- ───── 3a · Payroll 2022-05 to 2023-12 (draft) ─────
begin;
set local statement_timeout = '600s';
create or replace function pg_temp.tax(x numeric, br jsonb) returns numeric language sql immutable as $$
 select coalesce(sum(greatest(0, least(x, coalesce((e->>'upto')::numeric, 1e12)) - lo) * (e->>'rate')::numeric),0)
 from (select e, coalesce((lag(e) over (order by o)->>'upto')::numeric,0) lo from jsonb_array_elements(br) with ordinality t(e,o)) q $$;
create temp table l on commit drop as
with emp as (select id, start_date s, end_date f, substring(note from 'Proje 200(\d\d)')::int p,
  case when title in ('Kalıpçı Ustası','İskele Ustası') then 'Kalıp ve iskele ekibi' when title='Demirci Ustası' then 'Demir ekibi' when title='Betoncu' then 'Beton ekibi' when title='Elektrik Teknisyeni' then 'Elektrik ekibi'
   when title='Tesisatçı' then 'Tesisat ekibi' when title='Kaynakçı' then 'Kaynak ekibi' when title in ('Operatör','Şoför') then 'Operatör ve şoför ekibi' when title='Düz İşçi' then 'Genel işçi ekibi' end crew
 from hr_employees where id::text like '1a%'),
ot as (select right(project_id::text,2)::int p, crew, date_trunc('month',work_date)::date ms, sum(overtime_hours) h from timesheets where id::text like '1a%' group by 1,2,3),
mon as (select g::date ms, (g + interval '1 month - 1 day')::date me from generate_series(date '2022-05-01', date '2023-12-01', interval '1 month') g),
b as (select mon.ms, extract(year from mon.ms)::int*100+extract(month from mon.ms)::int per, emp.id, c.wage, emp.p, pa.*,
  case when emp.s<=mon.ms and (emp.f is null or emp.f>=mon.me) then 30 else greatest(0, least(30, extract(day from least(coalesce(emp.f,mon.me),mon.me))::int - extract(day from greatest(emp.s,mon.ms))::int + 1)) end days,
  least(60, coalesce(ot.h,0)*0.8) oth
 from mon join emp on emp.s<=mon.me and (emp.f is null or emp.f>=mon.ms)
 join lateral (select wage from hr_employee_pay y where y.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and y.employee_id=emp.id and y.valid_from<=mon.me order by y.valid_from desc limit 1) c on true
 join lateral (select id params_id, min_wage_gross mw, sgk_floor flo, sgk_ceiling cei, tax_brackets br from pr_params z where (z.org_id is null or z.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2') and z.valid_from<=mon.me order by z.valid_from desc, z.org_id nulls last limit 1) pa on true
 left join ot on ot.p=emp.p and ot.crew=emp.crew and ot.ms=mon.ms),
g as (select b.*, round(wage*days/30,2) base, round(wage/225*1.5*oth*days/30,2) otp,
  case when p in (2,4,5,7,8,10) then round(wage*0.15*days/30,2) else 0 end ad from b where days>0),
s as (select g.*, base+otp+ad tg, least(greatest(base+otp+ad, round(flo*days/30,2)), cei) sb from g),
t as (select s.*, round(sb*0.14,2) se, round(sb*0.01,2) ue from s),
w as (select t.*, tg-se-ue tb from t),
c as (select w.*, sum(tb) over win cum, sum(round(mw*0.85,2)) over win cmw from w window win as (partition by id, per/100 order by per)),
x as (select c.*, round(pg_temp.tax(cum,br)-pg_temp.tax(cum-tb,br),2) itc, round(pg_temp.tax(cmw,br)-pg_temp.tax(cmw-round(mw*0.85,2),br),2) exm from c)
select x.*, greatest(0,itc-exm) it, least(itc,exm) ite, greatest(0, round((tg-mw)*0.00759,2)) st, round(least(tg,mw)*0.00759,2) ste,
 case when days>=20 and hashtext('d'||id::text)%33=0 then 750.00 else 0 end ded,
 case when days>=20 and (hashtext('a'||id::text||per)::bigint & 2147483647)%20=0 then round(wage*0.2,-2) else 0 end adv,
 round(sb*0.1575,2) ser, round(sb*0.02,2) uer
from x;

insert into pr_runs(id, org_id, period, status, params_id, totals, note, created_by, created_at)
select ('1a000000-0000-4000-8000-'||lpad(per::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', (per/100)||'-'||lpad((per%100)::text,2,'0'), 'draft', (array_agg(params_id))[1],
 jsonb_build_object('people',count(*),'total_gross',sum(tg),'net_pay',sum(tg-se-ue-it-st),'payout',sum(tg-se-ue-it-st-ded-adv),'income_tax',sum(it),'stamp_tax',sum(st),
  'sgk_employee',sum(se),'unemp_employee',sum(ue),'sgk_employer',sum(ser),'unemp_employer',sum(uer),'employer_cost',sum(tg+ser+uer)),
 'Demo bordro · puantajdaki fazla mesai dahil', 'e646b180-f105-490f-95d4-8504ff78e46f', min(ms) + interval '1 month'
from l group by per on conflict do nothing;

insert into pr_lines(org_id, run_id, employee_id, days, gross, overtime_hours, overtime_pay, additions, total_gross, sgk_base, sgk_employee, unemp_employee, tax_base, cum_tax_base, cum_mw_base,
 income_tax, income_tax_exempt, stamp_tax, stamp_exempt, net_pay, deductions, advances, payout, sgk_employer, unemp_employer, employer_cost, detail)
select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', r.id, l.id, days, wage, round(oth*days/30,2), otp, ad, tg, sb, se, ue, tb, cum, cmw, it, ite, st, ste, tg-se-ue-it-st, ded, adv, tg-se-ue-it-st-ded-adv, ser, uer, tg+ser+uer,
 jsonb_build_object('wage_kind','gross','wage',wage)
from l join pr_runs r on r.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and r.id=('1a000000-0000-4000-8000-'||lpad(l.per::text,12,'0'))::uuid and r.status='draft'
on conflict do nothing;
commit;

-- ───── 3b · Payroll 2024-2025 (draft) ─────
begin;
set local statement_timeout = '600s';
create or replace function pg_temp.tax(x numeric, br jsonb) returns numeric language sql immutable as $$
 select coalesce(sum(greatest(0, least(x, coalesce((e->>'upto')::numeric, 1e12)) - lo) * (e->>'rate')::numeric),0)
 from (select e, coalesce((lag(e) over (order by o)->>'upto')::numeric,0) lo from jsonb_array_elements(br) with ordinality t(e,o)) q $$;
create temp table l on commit drop as
with emp as (select id, start_date s, end_date f, substring(note from 'Proje 200(\d\d)')::int p,
  case when title in ('Kalıpçı Ustası','İskele Ustası') then 'Kalıp ve iskele ekibi' when title='Demirci Ustası' then 'Demir ekibi' when title='Betoncu' then 'Beton ekibi' when title='Elektrik Teknisyeni' then 'Elektrik ekibi'
   when title='Tesisatçı' then 'Tesisat ekibi' when title='Kaynakçı' then 'Kaynak ekibi' when title in ('Operatör','Şoför') then 'Operatör ve şoför ekibi' when title='Düz İşçi' then 'Genel işçi ekibi' end crew
 from hr_employees where id::text like '1a%'),
ot as (select right(project_id::text,2)::int p, crew, date_trunc('month',work_date)::date ms, sum(overtime_hours) h from timesheets where id::text like '1a%' group by 1,2,3),
mon as (select g::date ms, (g + interval '1 month - 1 day')::date me from generate_series(date '2024-01-01', date '2025-12-01', interval '1 month') g),
b as (select mon.ms, extract(year from mon.ms)::int*100+extract(month from mon.ms)::int per, emp.id, c.wage, emp.p, pa.*,
  case when emp.s<=mon.ms and (emp.f is null or emp.f>=mon.me) then 30 else greatest(0, least(30, extract(day from least(coalesce(emp.f,mon.me),mon.me))::int - extract(day from greatest(emp.s,mon.ms))::int + 1)) end days,
  least(60, coalesce(ot.h,0)*0.8) oth
 from mon join emp on emp.s<=mon.me and (emp.f is null or emp.f>=mon.ms)
 join lateral (select wage from hr_employee_pay y where y.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and y.employee_id=emp.id and y.valid_from<=mon.me order by y.valid_from desc limit 1) c on true
 join lateral (select id params_id, min_wage_gross mw, sgk_floor flo, sgk_ceiling cei, tax_brackets br from pr_params z where (z.org_id is null or z.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2') and z.valid_from<=mon.me order by z.valid_from desc, z.org_id nulls last limit 1) pa on true
 left join ot on ot.p=emp.p and ot.crew=emp.crew and ot.ms=mon.ms),
g as (select b.*, round(wage*days/30,2) base, round(wage/225*1.5*oth*days/30,2) otp,
  case when p in (2,4,5,7,8,10) then round(wage*0.15*days/30,2) else 0 end ad from b where days>0),
s as (select g.*, base+otp+ad tg, least(greatest(base+otp+ad, round(flo*days/30,2)), cei) sb from g),
t as (select s.*, round(sb*0.14,2) se, round(sb*0.01,2) ue from s),
w as (select t.*, tg-se-ue tb from t),
c as (select w.*, sum(tb) over win cum, sum(round(mw*0.85,2)) over win cmw from w window win as (partition by id, per/100 order by per)),
x as (select c.*, round(pg_temp.tax(cum,br)-pg_temp.tax(cum-tb,br),2) itc, round(pg_temp.tax(cmw,br)-pg_temp.tax(cmw-round(mw*0.85,2),br),2) exm from c)
select x.*, greatest(0,itc-exm) it, least(itc,exm) ite, greatest(0, round((tg-mw)*0.00759,2)) st, round(least(tg,mw)*0.00759,2) ste,
 case when days>=20 and hashtext('d'||id::text)%33=0 then 750.00 else 0 end ded,
 case when days>=20 and (hashtext('a'||id::text||per)::bigint & 2147483647)%20=0 then round(wage*0.2,-2) else 0 end adv,
 round(sb*0.1575,2) ser, round(sb*0.02,2) uer
from x;

insert into pr_runs(id, org_id, period, status, params_id, totals, note, created_by, created_at)
select ('1a000000-0000-4000-8000-'||lpad(per::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', (per/100)||'-'||lpad((per%100)::text,2,'0'), 'draft', (array_agg(params_id))[1],
 jsonb_build_object('people',count(*),'total_gross',sum(tg),'net_pay',sum(tg-se-ue-it-st),'payout',sum(tg-se-ue-it-st-ded-adv),'income_tax',sum(it),'stamp_tax',sum(st),
  'sgk_employee',sum(se),'unemp_employee',sum(ue),'sgk_employer',sum(ser),'unemp_employer',sum(uer),'employer_cost',sum(tg+ser+uer)),
 'Demo bordro · puantajdaki fazla mesai dahil', 'e646b180-f105-490f-95d4-8504ff78e46f', min(ms) + interval '1 month'
from l group by per on conflict do nothing;

insert into pr_lines(org_id, run_id, employee_id, days, gross, overtime_hours, overtime_pay, additions, total_gross, sgk_base, sgk_employee, unemp_employee, tax_base, cum_tax_base, cum_mw_base,
 income_tax, income_tax_exempt, stamp_tax, stamp_exempt, net_pay, deductions, advances, payout, sgk_employer, unemp_employer, employer_cost, detail)
select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', r.id, l.id, days, wage, round(oth*days/30,2), otp, ad, tg, sb, se, ue, tb, cum, cmw, it, ite, st, ste, tg-se-ue-it-st, ded, adv, tg-se-ue-it-st-ded-adv, ser, uer, tg+ser+uer,
 jsonb_build_object('wage_kind','gross','wage',wage)
from l join pr_runs r on r.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and r.id=('1a000000-0000-4000-8000-'||lpad(l.per::text,12,'0'))::uuid and r.status='draft'
on conflict do nothing;
commit;

-- ───── 3c · Payroll 2026-01 to 11 (draft) ─────
begin;
set local statement_timeout = '600s';
create or replace function pg_temp.tax(x numeric, br jsonb) returns numeric language sql immutable as $$
 select coalesce(sum(greatest(0, least(x, coalesce((e->>'upto')::numeric, 1e12)) - lo) * (e->>'rate')::numeric),0)
 from (select e, coalesce((lag(e) over (order by o)->>'upto')::numeric,0) lo from jsonb_array_elements(br) with ordinality t(e,o)) q $$;
create temp table l on commit drop as
with emp as (select id, start_date s, end_date f, substring(note from 'Proje 200(\d\d)')::int p,
  case when title in ('Kalıpçı Ustası','İskele Ustası') then 'Kalıp ve iskele ekibi' when title='Demirci Ustası' then 'Demir ekibi' when title='Betoncu' then 'Beton ekibi' when title='Elektrik Teknisyeni' then 'Elektrik ekibi'
   when title='Tesisatçı' then 'Tesisat ekibi' when title='Kaynakçı' then 'Kaynak ekibi' when title in ('Operatör','Şoför') then 'Operatör ve şoför ekibi' when title='Düz İşçi' then 'Genel işçi ekibi' end crew
 from hr_employees where id::text like '1a%'),
ot as (select right(project_id::text,2)::int p, crew, date_trunc('month',work_date)::date ms, sum(overtime_hours) h from timesheets where id::text like '1a%' group by 1,2,3),
mon as (select g::date ms, (g + interval '1 month - 1 day')::date me from generate_series(date '2026-01-01', date '2026-11-01', interval '1 month') g),
b as (select mon.ms, extract(year from mon.ms)::int*100+extract(month from mon.ms)::int per, emp.id, c.wage, emp.p, pa.*,
  case when emp.s<=mon.ms and (emp.f is null or emp.f>=mon.me) then 30 else greatest(0, least(30, extract(day from least(coalesce(emp.f,mon.me),mon.me))::int - extract(day from greatest(emp.s,mon.ms))::int + 1)) end days,
  least(60, coalesce(ot.h,0)*0.8) oth
 from mon join emp on emp.s<=mon.me and (emp.f is null or emp.f>=mon.ms)
 join lateral (select wage from hr_employee_pay y where y.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and y.employee_id=emp.id and y.valid_from<=mon.me order by y.valid_from desc limit 1) c on true
 join lateral (select id params_id, min_wage_gross mw, sgk_floor flo, sgk_ceiling cei, tax_brackets br from pr_params z where (z.org_id is null or z.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2') and z.valid_from<=mon.me order by z.valid_from desc, z.org_id nulls last limit 1) pa on true
 left join ot on ot.p=emp.p and ot.crew=emp.crew and ot.ms=mon.ms),
g as (select b.*, round(wage*days/30,2) base, round(wage/225*1.5*oth*days/30,2) otp,
  case when p in (2,4,5,7,8,10) then round(wage*0.15*days/30,2) else 0 end ad from b where days>0),
s as (select g.*, base+otp+ad tg, least(greatest(base+otp+ad, round(flo*days/30,2)), cei) sb from g),
t as (select s.*, round(sb*0.14,2) se, round(sb*0.01,2) ue from s),
w as (select t.*, tg-se-ue tb from t),
c as (select w.*, sum(tb) over win cum, sum(round(mw*0.85,2)) over win cmw from w window win as (partition by id, per/100 order by per)),
x as (select c.*, round(pg_temp.tax(cum,br)-pg_temp.tax(cum-tb,br),2) itc, round(pg_temp.tax(cmw,br)-pg_temp.tax(cmw-round(mw*0.85,2),br),2) exm from c)
select x.*, greatest(0,itc-exm) it, least(itc,exm) ite, greatest(0, round((tg-mw)*0.00759,2)) st, round(least(tg,mw)*0.00759,2) ste,
 case when days>=20 and hashtext('d'||id::text)%33=0 then 750.00 else 0 end ded,
 case when days>=20 and (hashtext('a'||id::text||per)::bigint & 2147483647)%20=0 then round(wage*0.2,-2) else 0 end adv,
 round(sb*0.1575,2) ser, round(sb*0.02,2) uer
from x;

insert into pr_runs(id, org_id, period, status, params_id, totals, note, created_by, created_at)
select ('1a000000-0000-4000-8000-'||lpad(per::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', (per/100)||'-'||lpad((per%100)::text,2,'0'), 'draft', (array_agg(params_id))[1],
 jsonb_build_object('people',count(*),'total_gross',sum(tg),'net_pay',sum(tg-se-ue-it-st),'payout',sum(tg-se-ue-it-st-ded-adv),'income_tax',sum(it),'stamp_tax',sum(st),
  'sgk_employee',sum(se),'unemp_employee',sum(ue),'sgk_employer',sum(ser),'unemp_employer',sum(uer),'employer_cost',sum(tg+ser+uer)),
 'Demo bordro · puantajdaki fazla mesai dahil', 'e646b180-f105-490f-95d4-8504ff78e46f', min(ms) + interval '1 month'
from l group by per on conflict do nothing;

insert into pr_lines(org_id, run_id, employee_id, days, gross, overtime_hours, overtime_pay, additions, total_gross, sgk_base, sgk_employee, unemp_employee, tax_base, cum_tax_base, cum_mw_base,
 income_tax, income_tax_exempt, stamp_tax, stamp_exempt, net_pay, deductions, advances, payout, sgk_employer, unemp_employer, employer_cost, detail)
select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', r.id, l.id, days, wage, round(oth*days/30,2), otp, ad, tg, sb, se, ue, tb, cum, cmw, it, ite, st, ste, tg-se-ue-it-st, ded, adv, tg-se-ue-it-st-ded-adv, ser, uer, tg+ser+uer,
 jsonb_build_object('wage_kind','gross','wage',wage)
from l join pr_runs r on r.org_id='417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and r.id=('1a000000-0000-4000-8000-'||lpad(l.per::text,12,'0'))::uuid and r.status='draft'
on conflict do nothing;
commit;

-- ───── 4 · Leave, certificates, teams, IT, expense claims ─────
begin;
set local statement_timeout = '600s';
create or replace function pg_temp.i(n bigint) returns uuid language sql immutable as $$ select ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
create or replace function pg_temp.h(n bigint, salt text) returns int language sql immutable as $$ select (hashtext(salt||n)::bigint & 2147483647)::int $$;
create or replace function pg_temp.pick(a text[], n bigint, salt text) returns text language sql immutable as $$ select a[1+pg_temp.h(n,salt)%array_length(a,1)] $$;
create temp table e on commit drop as
select right(id::text,12)::int n, id, start_date s, coalesce(end_date, date '2026-12-14') f, end_date is null act, title,
 coalesce(substring(note from 'Proje 200(\d\d)')::int,0) p, note like '%yerel%' local from hr_employees where id::text like '1a%';

with a as (
 select e.*, y, v.slot, e.n*100+(y-2020)*3+v.slot k from e, generate_series(2022,2026) y, (values (0),(1)) v(slot)
 where y between extract(year from e.s) and extract(year from e.f)),
b as (select a.*, case when slot=0 then 'annual' else pg_temp.pick('{sick,sick,sick,excuse,excuse,unpaid,other,annual}',k,'lk') end kind,
 case when slot=0 then make_date(y,1,1) + (case when pg_temp.h(k,'sea')%100<55 then 170+pg_temp.h(k,'d')%90 when pg_temp.h(k,'sea')%100<70 then 80+pg_temp.h(k,'d')%20 else pg_temp.h(k,'d')%350 end)
      else make_date(y,1,1) + pg_temp.h(k,'d2')%355 end sd
 from a where (slot=0 and pg_temp.h(k,'take')%100<80) or (slot=1 and pg_temp.h(k,'take')%100<28)),
c as (select b.*, sd + case when kind='annual' then 3+pg_temp.h(k,'len')%11 else pg_temp.h(k,'len')%3 end ed from b where sd>=s+case when slot=0 then 90 else 0 end and sd<=f),
p as (select c.n*100+90 k, id, 'annual' kind, date '2026-12-15'+pg_temp.h(n,'pd')%80 sd, date '2026-12-15'+pg_temp.h(n,'pd')%80+2+pg_temp.h(n,'pl')%9 ed, 'pending' st from (select * from e where act and pg_temp.h(n,'pp')%100<6) c),
u as (select k, id, kind, sd, ed, case when pg_temp.h(k,'st')%100<3 then 'rejected' when pg_temp.h(k,'st')%100<6 then 'cancelled' else 'approved' end st from c union all select * from p),
w as (select u.*, _hr_working_days('417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', sd, ed) wd from u)
insert into hr_leaves(id, org_id, employee_id, kind, start_date, end_date, days, status, note, decided_by, decided_at, decision_note, created_at)
select pg_temp.i(k), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', id, kind, sd, ed, wd, st,
 case kind when 'annual' then pg_temp.pick('{Yaz tatili,Aile ziyareti,Bayram izni,Kişisel plan,Memleket ziyareti (rotasyon)}',k,'nt') when 'sick' then pg_temp.pick('{Grip,Bel ağrısı,İş göremezlik raporu,Diş tedavisi,Hafif iş kazası sonrası istirahat}',k,'nt')
   when 'excuse' then pg_temp.pick('{Evlilik,Doğum,Vefat,Resmî işlem}',k,'nt') when 'unpaid' then 'Ailevi nedenle ücretsiz izin' else 'Vize ve çalışma izni işlemleri' end,
 case when st in ('approved','rejected') then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end,
 case when st in ('approved','rejected') then least(sd-3, date '2026-12-12')::timestamptz end,
 case st when 'approved' then 'Uygun görüldü' when 'rejected' then 'İş programı yoğun, tarih değiştirilmeli' end,
 least(sd-12, date '2026-12-13')::timestamptz
from w where wd>0 on conflict do nothing;

with x as (
 select n, id, s, act, v.g, case v.g when 1 then 'İSG temel eğitimi' when 2 then case
     when title in ('Operatör','Şoför') then 'Operatör / sürücü belgesi' when title='Kaynakçı' then 'Kaynakçı sertifikası' when title ~ 'Elektrik' then 'Elektrik yetki belgesi'
     when title ~ 'Usta|Betoncu|Tesisat|İşçi' then 'Mesleki yeterlilik belgesi' when title ~ 'İSG' then 'İş güvenliği uzmanlık belgesi' else 'İlk yardımcı sertifikası' end
   else 'Çalışma izni ve vize' end nm
 from e, (values (1),(2),(3)) v(g) where v.g=1 or (v.g=2 and p>0) or (v.g=3 and p in (2,4,5,7,8,10) and not local)),
y as (select x.*, case when act and pg_temp.h(n*10+g,'ce')%1000<25 then date '2026-12-13' - pg_temp.h(n+g,'c1')%45
   when act and pg_temp.h(n*10+g,'ce')%1000<90 then date '2026-12-15' + pg_temp.h(n+g,'c2')%30
   else date '2027-01-20' + pg_temp.h(n+g,'c3')%case when g=2 then 1400 else 340 end end ex from x)
insert into hr_certificates(id, org_id, employee_id, name, issued_on, expires_on, note)
select pg_temp.i(n*10+g), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', id, nm, ex - case when g=2 then 1825 else 365 end, ex,
 case when ex<date '2026-12-14' then 'Süresi doldu, yenileme randevusu bekleniyor' when ex<date '2027-01-15' then 'Yenileme başvurusu yapılacak' else 'Geçerli; aslı İK dosyasında' end
from y on conflict do nothing;

insert into teams(code, name, scope, project_id, department, description, org_id)
select 'AH-'||(20000+p)||'-'||t.c, t.nm||' · '||(20000+p), 'project', ('b0000000-0000-4000-8000-'||lpad(p::text,12,'0'))::uuid, t.d, t.nm||' ekibi (demo)', '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'
from unnest(array[1,2,3,4,5,6,7,8,11]) p, (values ('SAHA','Saha yönetimi','Saha'),('QC','Kalite','QC'),('SA','Şantiye satın alma','Satın alma')) t(c,nm,d)
on conflict do nothing;
insert into teams(code, name, scope, department, description, org_id)
select 'AH-'||c, nm||' (holding)', 'central', nm, 'Holding merkez '||nm||' ekibi (demo)', '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'
from (values ('IK','İnsan Kaynakları'),('BT','Bilgi Teknolojileri'),('MALI','Mali İşler'),('LOJ','Lojistik'),('PLAN','Planlama')) v(c,nm)
on conflict do nothing;

with staff as (select id, n, p from e where act and (p=0 or title ~ 'Mühendis|Müdür|Şef|Uzman|Tekniker|Sorumlu|Formen')),
a as (
 select 'laptop' k, id emp, p, n*10+1 m from staff
 union all select 'monitor', id, p, n*10+2 from staff where p=0 or pg_temp.h(n,'mon')%4=0
 union all select 'phone', e.id, e.p, e.n*10+3 from e where act and title ~ 'Müdür|Şef|Formen|Direktör|Koordinatör'
 union all select case when g<=50 then 'printer' else 'switch' end, null, (array[0,1,2,3,4,5,6,7,8,11])[1+g%10], 900000+g from generate_series(1,130) g
 union all select case when g%3=0 then 'monitor' when g%3=1 then 'laptop' else 'phone' end, null, 0, 910000+g from generate_series(1,180) g),
b as (select a.*, row_number() over (order by m) r, case when m>910000 then case when m%4=0 then 'retired' else 'stock' end when pg_temp.h(m,'rep')%45=0 then 'repair' else 'in_use' end st from a)
insert into it_assets(id, org_id, tag, kind, model, serial_no, holder, status, warranty_end, note, employee_id, created_at)
select pg_temp.i(r), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2',
 'AH-'||case k when 'laptop' then 'LT' when 'monitor' then 'MN' when 'phone' then 'TL' when 'printer' then 'PR' else 'SW' end||'-'||lpad(r::text,5,'0'), k,
 case k when 'laptop' then pg_temp.pick('{İş dizüstü 14 inç,İş dizüstü 15 inç,Mobil iş istasyonu 16 inç}',m,'m') when 'monitor' then pg_temp.pick('{24 inç monitör,27 inç monitör}',m,'m')
   when 'phone' then 'Akıllı telefon' when 'printer' then 'Çok işlevli yazıcı' else '24 port ağ anahtarı' end,
 'DEMO-'||lpad(r::text,6,'0'),
 case when emp is null and st in ('in_use','repair') then case when p=0 then 'Merkez ortak kullanım' else 'Şantiye '||(20000+p)||' ortak kullanım' end end,
 st, (date '2022-06-01' + pg_temp.h(m,'buy')%1600) + 1095,
 case st when 'stock' then 'BT deposunda yedek' when 'retired' then 'Ömrünü tamamladı, hurdaya ayrıldı' when 'repair' then pg_temp.pick('{Serviste: ekran kırığı,Serviste: batarya değişimi,Serviste: anakart arızası}',m,'rn') else case when p=0 then 'Merkez' else 'Şantiye '||(20000+p) end||' zimmeti' end,
 case when st in ('in_use','repair') then emp end, (date '2022-06-01' + pg_temp.h(m,'buy')%1600)::timestamptz
from b on conflict do nothing;

with x as (select g n, pg_temp.pick('{hardware,software,account,network,other}',g,'tc') c, pg_temp.pick('{low,normal,normal,normal,urgent}',g,'tp') pr,
  case when g<=1180 then case when g%17=0 then 'cancelled' else 'done' end when g<=1225 then 'in_progress' else 'open' end st,
  case when g<=1180 then timestamptz '2025-01-06 08:00+03' + (g*14.3||' hours')::interval else timestamptz '2026-12-08 09:00+03' + ((g-1180)*1.9||' hours')::interval end at
 from generate_series(1,1250) g)
insert into it_tickets(id, org_id, title, description, category, priority, status, requested_by, answer, created_at, closed_at)
select pg_temp.i(n), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', t, t||' · '||pg_temp.pick('{Merkez İstanbul,Şantiye 20001,Şantiye 20002,Şantiye 20004,Şantiye 20006,Şantiye 20008}',n,'loc')||' (demo talep)',
 c, pr, st, 'e646b180-f105-490f-95d4-8504ff78e46f',
 case st when 'done' then pg_temp.pick('{Sorun giderildi.,Parça değiştirildi.,Ayar yapıldı ve test edildi.,Yetki tanımlandı.}',n,'an') when 'in_progress' then 'İnceleniyor.' when 'cancelled' then 'Talep sahibi vazgeçti.' else 'Sıraya alındı.' end,
 at, case when st in ('done','cancelled') then at + ((2+pg_temp.h(n,'cl')%40)||' hours')::interval end
from (select x.*, pg_temp.pick(case c when 'hardware' then '{Dizüstü açılmıyor,Yazıcı kağıt sıkıştırıyor,İkinci monitör talebi,Klavye arızası}'::text[]
  when 'software' then '{Çizim programı lisansı gerekiyor,E-posta istemcisi donuyor,Güncelleme hatası,Planlama yazılımı kurulumu}'::text[]
  when 'account' then '{Parola sıfırlama,Yeni personel hesabı,Ortak klasör yetkisi}'::text[]
  when 'network' then '{Şantiye internet bağlantısı yavaş,VPN bağlanmıyor,Kablosuz ağ kopuyor}'::text[]
  else '{Toplantı odası ekranı,Telefon hattı talebi,Projeksiyon arızası}'::text[] end, n, 'tt') t from x) x
on conflict do nothing;

with pr(p, sd, ed) as (values (1,date '2025-03-01',date '2026-12-12'),(2,'2024-09-01','2026-12-12'),(3,'2025-06-01','2026-12-12'),(4,'2025-01-01','2026-12-12'),(5,'2025-04-01','2026-12-12'),
 (6,'2024-11-01','2026-12-12'),(7,'2025-09-01','2026-12-12'),(8,'2025-02-01','2026-12-12'),(9,'2023-02-01','2025-12-20'),(10,'2022-05-01','2025-06-20'),(11,'2026-11-01','2026-12-12')),
x as (select row_number() over (order by p, g)::int n, p, sd + floor((ed-sd)*(g-1)/greatest(1,(ed-sd)/5)::numeric)::int d
 from pr, lateral generate_series(1,greatest(1,(ed-sd)/5)) g),
y as (select x.*, pg_temp.pick('{travel,meal,lodging,fuel,material,other}',n,'ec') c, case when d>date '2026-11-15' and n%2=0 then 'pending' when n%23=0 then 'rejected' when d>date '2026-11-01' then 'approved' else 'paid' end st from x)
insert into exp_claims(id, org_id, requested_by, project_id, spent_on, category, description, amount, currency, status, decided_by, decided_at, paid_at, created_at)
select pg_temp.i(n), '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', 'e646b180-f105-490f-95d4-8504ff78e46f', ('b0000000-0000-4000-8000-'||lpad(p::text,12,'0'))::uuid, d, c,
 (case c when 'travel' then 'Şantiye - merkez seyahati' when 'meal' then 'Ekip yemeği' when 'lodging' then 'Konaklama' when 'fuel' then 'Araç yakıtı' when 'material' then 'Acil sarf malzemesi' else 'Resmî harç ve kırtasiye' end)||' · '||(20000+p)||' (demo)',
 case when p in (2,4,5,7,8,10) then 20+pg_temp.h(n,'ea')%600 else 300+pg_temp.h(n,'ea')%12000 end,
 case when p in (2,5,8,10) then 'USD' when p in (4,7) then 'EUR' else 'TRY' end, st,
 case when st<>'pending' then 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid end, case when st<>'pending' then (d+2)::timestamptz end, case when st='paid' then (d+9)::timestamptz end, (d+1)::timestamptz
from y on conflict do nothing;
commit;
