-- Camps, meals, shuttles, headcount plan, recruitment, people who start and leave (0144): five camps with about 1,300 people in bed, twelve weeks of meal
-- numbers, two invoices of each caterer, eighteen shuttle routes, the plan by trade for twelve months, eighteen openings with their candidates.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Run after 69; running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('b'||substr(md5('cp70:'||k),2))::uuid $$;
create function pg_temp.h(k text, m int) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,6))::bit(24)::int % m $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.pr(p text) returns uuid language sql stable as $$ select id from projects where job_no = p and org_id = pg_temp.o() $$;
create function pg_temp.fi(n text) returns uuid language sql stable as $$ select id from vendors where name = n and org_id = pg_temp.o() order by created_at limit 1 $$;
create function pg_temp.day() returns date language sql immutable as $$ select date '2026-12-24' $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('IK-MD'), pg_temp.w('IK-01'), pg_temp.w('IK-02'), pg_temp.w('IQ-MD'), pg_temp.w('RU-MD'))
where a.org_id = pg_temp.o() and a.code = 'camp_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

insert into vendors(id, org_id, name, vendor_type, country, city, status, created_at)
select pg_temp.i('v:'||v.name), pg_temp.o(), v.name, 'supplier', v.country, v.city, 'approved', timestamptz '2025-02-03 09:00+03'
  from (values ('Taze Tabak Toplu Yemek','TR','Ankara'),('Zap Suyu Yemek Hizmetleri','IQ','Erbil'),('Volga Tabldot Servisi','RU','Kazan'),('Güzergâh Personel Taşıma','TR','Ankara'),('Kama Şantiye Taşıma','RU','Kazan'),('Dicle Şantiye Taşıma','IQ','Musul')) v(name,country,city)
 where not exists (select 1 from vendors x where x.org_id = pg_temp.o() and x.name = v.name);

-- ───────────── Camps, prices, rooms ─────────────
insert into cp_camps(id, org_id, project_id, name, place, currency, caterer_id, pay_by, manager_id, created_by, created_at)
select pg_temp.i('camp:'||c.job), pg_temp.o(), pg_temp.pr(c.job), c.name, c.place, c.cur, pg_temp.fi(c.cat), c.pay, pg_temp.w(c.who), pg_temp.w('IK-MD'), timestamptz '2025-03-10 09:00+03'
  from (values ('20002','Santral Kampı','Ana sahanın 1,5 km kuzeyi','USD','Zap Suyu Yemek Hizmetleri','eaten','IQ-MD'),('20003','Otoyol Kampı','1. kesim, km 14','TRY','Taze Tabak Toplu Yemek','eaten','IK-02'),
    ('20004','Kazan Kampı','AVM şantiyesinin arkası','EUR','Volga Tabldot Servisi','ordered','RU-MD'),('20005','Nehir Kampı','Doğu kıyısı','USD','Zap Suyu Yemek Hizmetleri','eaten','IQ-MD'),('20008','Volga Santral Kampı','Santralin 3 km güneyi','USD','Volga Tabldot Servisi','eaten','RU-MD')) c(job,name,place,cur,cat,pay,who)
on conflict do nothing;
insert into cp_prices(camp_id, item, org_id, cost, charge)
select pg_temp.i('camp:'||p.job), p.item, pg_temp.o(), p.cost, p.charge
  from (values ('20002','bed',9.5,10.5),('20002','breakfast',3.2,3.6),('20002','lunch',5.8,6.4),('20002','dinner',5.8,6.4),('20002','night',3.9,4.3),('20003','bed',290,330),('20003','breakfast',92,105),('20003','lunch',180,200),('20003','dinner',180,200),('20003','night',125,140),
    ('20004','bed',11.5,13),('20004','breakfast',3.4,3.8),('20004','lunch',6.2,6.8),('20004','dinner',6.2,6.8),('20005','bed',9,10),('20005','breakfast',3.1,3.5),('20005','lunch',5.6,6.2),('20005','dinner',5.6,6.2),('20008','bed',10.5,12),('20008','breakfast',3.6,4),('20008','lunch',6.4,7),('20008','dinner',6.4,7)) p(job,item,cost,charge)
on conflict do nothing;
insert into cp_rooms(id, org_id, camp_id, block, floor, code, beds, kind, closed)
select pg_temp.i('room:'||b.job||b.block||f||'-'||r), pg_temp.o(), pg_temp.i('camp:'||b.job), b.block, f, b.block||'-'||(f * 100 + r), b.beds, b.kind,
    case when b.job = '20002' and b.block = 'B' and f = 2 and r = 7 then 'Su kaçağı var, tamir bekliyor' when b.job = '20003' and b.block = 'C' and f = 1 and r in (3, 4) then 'İlaçlama yapıldı, 28 Aralık''ta açılıyor' when b.job = '20008' and b.block = 'A' and f = 3 and r = 2 then 'Kalorifer çalışmıyor' end
  from (values ('20002','A',2,12,4,'worker'),('20002','B',2,12,4,'worker'),('20002','C',2,10,4,'worker'),('20002','D',2,10,2,'staff'),('20002','F',2,12,6,'worker'),('20002','M',1,6,1,'guest'),
    ('20003','A',2,11,4,'worker'),('20003','B',2,11,4,'worker'),('20003','C',2,11,4,'worker'),('20003','D',2,11,4,'worker'),('20003','E',2,17,2,'staff'),('20003','F',2,7,6,'worker'),('20003','M',1,5,1,'guest'),
    ('20004','A',2,9,4,'worker'),('20004','B',2,9,4,'worker'),('20004','C',2,7,2,'staff'),('20004','F',2,5,4,'worker'),('20005','A',2,7,4,'worker'),('20005','B',2,7,4,'worker'),('20005','C',1,13,2,'staff'),('20005','F',2,6,4,'worker'),
    ('20008','A',3,8,4,'worker'),('20008','B',3,7,4,'worker'),('20008','C',2,8,2,'staff'),('20008','F',2,6,4,'worker'),('20008','M',1,4,1,'guest')) b(job,block,floors,rooms,beds,kind), generate_series(1, b.floors) f, generate_series(1, b.rooms) r
on conflict do nothing;
insert into cp_firms(camp_id, vendor_id, org_id, beds, pays_beds, pays_empty, pays_meals)
select pg_temp.i('camp:'||f.job), pg_temp.fi(f.firm), pg_temp.o(), f.beds, f.pb, f.pe, f.pm
  from (values ('20002','Temel Beton Taahhüt',72,true,true,true),('20002','İklim Mekanik',48,true,false,true),('20002','Marmara Vinç Kiralama',4,false,false,false),('20003','Dicle Betonarme',56,true,false,true),('20003','Fırat Tesisat',24,true,true,true),
    ('20004','Kama Stroy Subkontrakt',24,true,false,true),('20004','Zvezda Montaj',16,true,false,true),('20005','Dicle Betonarme',30,true,false,true),('20005','Fırat Tesisat',16,true,true,true),('20008','Kama Stroy Subkontrakt',28,true,false,true),('20008','Zvezda Montaj',20,true,false,true)) f(job,firm,beds,pb,pe,pm)
on conflict do nothing;

-- ───────────── Who sleeps where: our people from outside the region, and the people of the firms ─────────────
create temp table slot(job text, kind text, grp text, room uuid, bed int, no int) on commit drop;
insert into slot select x.job, x.kind, x.grp, x.id, x.b, row_number() over (partition by x.job, x.grp order by x.block, x.floor, length(x.code), x.code, x.b)
  from (select p.job_no as job, r.kind, case when r.block = 'F' then 'firm' else r.kind end as grp, r.id, r.block, r.floor, r.code, b
          from cp_rooms r join cp_camps c on c.id = r.camp_id join projects p on p.id = c.project_id, generate_series(1, r.beds) b where r.org_id = pg_temp.o() and r.closed is null and r.kind <> 'guest') x
 where pg_temp.h('leer:'||x.id||x.b, 100) >= case x.job when '20003' then 2 when '20004' then 6 else 5 end;
create temp table own(emp uuid, job text, grp text, start date, no int) on commit drop;
insert into own select e.id, substring(e.note from 'Proje (\d+)'), case when t.craft then 'worker' else 'staff' end, e.start_date, row_number() over (partition by substring(e.note from 'Proje (\d+)'), t.craft order by md5(e.reg_no))
  from hr_employees e cross join lateral (select e.title in ('Kalıpçı Ustası','Demirci Ustası','Düz İşçi','Betoncu','Elektrik Teknisyeni','Tesisatçı','Kaynakçı','Operatör','Şoför','İskele Ustası','Formen') as craft) t
 where e.org_id = pg_temp.o() and e.note ~ 'Proje 2000[23458]' and e.note not like '%yerel%' and e.exit_completed_at is null and e.end_date is null and e.position_code is null;
insert into cp_stays(id, org_id, camp_id, room_id, bed, employee_id, person, from_on, arrived_on, created_by, created_at)
select pg_temp.i('stay:'||o.emp), pg_temp.o(), r.camp_id, s.room, s.bed, o.emp, 'x', a.d, a.d, pg_temp.w('IK-02'), a.d::timestamp at time zone 'Europe/Istanbul' + interval '8 hours'
  from own o join slot s on s.job = o.job and s.grp = o.grp and s.no = o.no join cp_rooms r on r.id = s.room cross join lateral (select greatest(o.start, date '2026-02-02' + pg_temp.h('an:'||o.emp, 300)) as d) a
 where not exists (select 1 from cp_stays x where x.employee_id = o.emp) on conflict do nothing;

create function pg_temp.nm(k text, c text) returns text language sql immutable as $$
  select f[1 + pg_temp.h('f:'||k, array_length(f, 1))] || ' ' || l[1 + pg_temp.h('l:'||k, array_length(l, 1))] from (select
    case c when 'RU' then array['İvan','Aleksey','Dmitri','Sergey','Nikolay','Andrey','Pavel','Maksim','Yuri','Oleg','Roman','Viktor','Anton','Kirill','Denis','İgor'] when 'IQ' then array['Omar','Haydar','Mustafa','Ali','Hüseyin','Karwan','Azad','Dilşad','Rebin','Salim','Yasin','Kasım','Ferhad','Nebil','Tarık','Samir']
      else array['Ahmet','Mehmet','Hasan','Hüseyin','İsmail','Ramazan','Murat','Yusuf','Kadir','Osman','Recep','Süleyman','Halil','Bayram','Cemal','Şaban','Veysel','Selami','Erhan','Tuncay','Uğur','Volkan','Zeki','Nuri'] end as f,
    case c when 'RU' then array['Sokolov','Lebedev','Morozov','Volkov','Zaytsev','Pavlov','Semyonov','Golubev','Vinogradov','Bogdanov','Vorobyov','Fyodorov','Mihaylov','Belyayev','Tarasov','Belov'] when 'IQ' then array['Kerim','Reşid','Cebbar','Hadi','Salih','Mahmud','Nuri','Şakir','Hamid','Cemil','Aziz','Latif','Rahman','Hüseyni','Barzan','Selman']
      else array['Yılmaz','Kaya','Demir','Şahin','Çelik','Yıldız','Aydın','Öztürk','Arslan','Doğan','Kılıç','Aslan','Çetin','Kara','Koç','Kurt','Özdemir','Şimşek','Polat','Korkmaz','Bulut','Taş','Ünal','Tekin'] end as l) n $$;
create temp table fp(job text, firm text, land text, n int, past int) on commit drop;
insert into fp values ('20002','Temel Beton Taahhüt','TR',58,21),('20002','İklim Mekanik','TR',51,9),('20002','Marmara Vinç Kiralama','TR',3,1),('20003','Dicle Betonarme','TR',49,14),('20003','Fırat Tesisat','TR',15,8),('20004','Kama Stroy Subkontrakt','RU',12,11),('20004','Zvezda Montaj','RU',14,4),
  ('20005','Dicle Betonarme','IQ',31,6),('20005','Fırat Tesisat','IQ',9,5),('20008','Kama Stroy Subkontrakt','RU',24,7),('20008','Zvezda Montaj','RU',20,5);
-- Those who have gone home already.
insert into cp_stays(id, org_id, camp_id, room_id, bed, vendor_id, person, from_on, arrived_on, left_on, created_by, created_at)
select pg_temp.i('past:'||f.job||f.firm||g), pg_temp.o(), pg_temp.i('camp:'||f.job), s.room, s.bed, pg_temp.fi(f.firm), pg_temp.nm('p'||f.job||f.firm||g, f.land), x.a, x.a, x.a + 25 + pg_temp.h('dl:'||f.job||f.firm||g, 80), pg_temp.w('IK-02'), x.a::timestamp at time zone 'Europe/Istanbul' + interval '8 hours'
  from fp f, generate_series(1, f.past) g join lateral (select s.room, s.bed from slot s where s.job = f.job and s.grp = 'firm' and s.no = 1 + pg_temp.h('ps:'||f.job||f.firm||g, 38)) s on true cross join lateral (select date '2026-08-10' + pg_temp.h('pa:'||f.job||f.firm||g, 26) as a) x
on conflict do nothing;
insert into cp_stays(id, org_id, camp_id, room_id, bed, vendor_id, person, from_on, arrived_on, created_by, created_at)
select pg_temp.i('firm:'||q.job||q.firm||q.g), pg_temp.o(), pg_temp.i('camp:'||q.job), s.room, s.bed, pg_temp.fi(q.firm), pg_temp.nm(q.job||q.firm||q.g, q.land), a.d, a.d, pg_temp.w('IK-02'), a.d::timestamp at time zone 'Europe/Istanbul' + interval '8 hours'
  from (select f.*, g, row_number() over (partition by f.job order by f.firm, g) as no from fp f, generate_series(1, f.n) g) q join slot s on s.job = q.job and s.grp = 'firm' and s.no = q.no
    cross join lateral (select case when pg_temp.h('nw:'||q.job||q.firm||q.g, 5) = 0 then date '2026-10-12' + pg_temp.h('nd:'||q.job||q.firm||q.g, 66) else date '2026-06-01' + pg_temp.h('od:'||q.job||q.firm||q.g, 110) end as d) a
on conflict do nothing;
-- Beds kept for people who never came, and guests who should have left.
create temp table bk(job text, firm text, land text, from_on date, arrived date, until_on date, no int) on commit drop;
insert into bk values ('20002','Temel Beton Taahhüt','TR',date '2026-12-14',null,null,1),('20002','Temel Beton Taahhüt','TR',date '2026-12-14',null,null,2),('20003','Dicle Betonarme','TR',date '2026-12-17',null,null,3),('20005','Dicle Betonarme','IQ',date '2026-12-23',null,null,4),('20008','Kama Stroy Subkontrakt','RU',date '2026-12-09',null,null,5),
  ('20008','Zvezda Montaj','RU',date '2026-12-22',null,null,6);
insert into cp_stays(id, org_id, camp_id, room_id, bed, vendor_id, person, from_on, arrived_on, until_on, created_by, created_at)
select pg_temp.i('book:'||b.no), pg_temp.o(), pg_temp.i('camp:'||b.job), s.room, s.bed, pg_temp.fi(b.firm), pg_temp.nm('bk'||b.no, b.land), b.from_on, b.arrived, b.until_on, pg_temp.w('IK-02'), (b.from_on - 3)::timestamp at time zone 'Europe/Istanbul' + interval '10 hours'
  from bk b join lateral (select s.room, s.bed from slot s where s.job = b.job and s.grp <> 'staff' and not exists (select 1 from cp_stays x where x.room_id = s.room and x.bed = s.bed and x.left_on is null) order by s.grp, s.no offset b.no limit 1) s on true on conflict do nothing;
insert into cp_stays(id, org_id, camp_id, room_id, bed, vendor_id, person, from_on, arrived_on, until_on, created_by, created_at)
select pg_temp.i('guest:'||g.job||g.no), pg_temp.o(), r.camp_id, r.id, 1, pg_temp.fi(g.firm), pg_temp.nm('gu'||g.job||g.no, g.land), g.a, g.a, g.u, pg_temp.w('IK-02'), g.a::timestamp at time zone 'Europe/Istanbul'
  from (values ('20002','İklim Mekanik','TR',1,date '2026-12-15',date '2026-12-19'),('20002','Marmara Vinç Kiralama','TR',2,date '2026-12-21',date '2026-12-28'),('20003','Fırat Laboratuvar','TR',1,date '2026-12-22',date '2026-12-26'),('20008','Zvezda Montaj','RU',1,date '2026-12-10',date '2026-12-20')) g(job,firm,land,no,a,u)
  join cp_rooms r on r.camp_id = pg_temp.i('camp:'||g.job) and r.code = 'M-'||(100 + g.no) on conflict do nothing;

-- ───────────── Meals of twelve weeks ─────────────
create temp table bd on commit drop as
select s.camp_id, s.vendor_id, d::date as day, count(*)::int as n from cp_stays s, generate_series(date '2026-10-01', pg_temp.day(), interval '1 day') d where s.org_id = pg_temp.o() and s.arrived_on <= d and (s.left_on is null or s.left_on > d) group by 1, 2, 3;
insert into cp_meals(id, org_id, camp_id, day, meal, vendor_id, ordered, eaten)
select pg_temp.i('meal:'||x.camp_id||x.day||x.meal||coalesce(x.vendor_id::text, '')), pg_temp.o(), x.camp_id, x.day, x.meal, x.vendor_id, (ceil(x.n * x.more / 5) * 5)::int, case when x.day < pg_temp.day() then x.n end
  from (select b.camp_id, b.vendor_id, b.day, m.meal, case c.name when 'Kazan Kampı' then 1.17 when 'Nehir Kampı' then 1.09 else 1.05 end + pg_temp.h('mo:'||b.day||m.meal, 5) / 100.0 as more,
      round((b.n + case when m.meal = 'lunch' and b.vendor_id is null then case c.name when 'Santral Kampı' then 205 when 'Kazan Kampı' then 128 when 'Nehir Kampı' then 98 when 'Volga Santral Kampı' then 176 else 24 end when m.meal = 'lunch' then b.n * 0.35 else 0 end)
        * case when extract(isodow from b.day) = 7 then m.sun else m.work end * (0.95 + pg_temp.h('my:'||b.camp_id||b.day||m.meal||coalesce(b.vendor_id::text, ''), 9) / 100.0))::int as n
      from bd b join cp_camps c on c.id = b.camp_id join (values ('breakfast',0.88,0.62),('lunch',0.93,0.38),('dinner',0.9,0.74),('night',0.16,0.0)) m(meal,work,sun) on m.meal <> 'night' or b.vendor_id is null and c.name in ('Santral Kampı','Otoyol Kampı')) x
 where x.n > 0 on conflict do nothing;
insert into cp_bills(camp_id, month, org_id, invoice_no, breakfast, lunch, dinner, night, note)
select b.camp_id, b.m, pg_temp.o(), x.no, b.b + x.b, b.l + x.l, b.d + x.d, nullif(b.n + x.n, 0), x.note
  from (select q.camp_id, date_trunc('month', q.day)::date as m, sum(case when c.pay_by = 'ordered' then q.ordered else q.eaten end) filter (where meal = 'breakfast') as b, sum(case when c.pay_by = 'ordered' then q.ordered else q.eaten end) filter (where meal = 'lunch') as l,
      sum(case when c.pay_by = 'ordered' then q.ordered else q.eaten end) filter (where meal = 'dinner') as d, coalesce(sum(case when c.pay_by = 'ordered' then q.ordered else q.eaten end) filter (where meal = 'night'), 0) as n from cp_meals q join cp_camps c on c.id = q.camp_id where q.org_id = pg_temp.o() group by 1, 2) b
  join (values ('20002',date '2026-10-01','ZSY-0609',0,0,0,0,null),('20002',date '2026-11-01','ZSY-0634',0,612,0,0,null),('20003',date '2026-10-01','TTY-2610-042',0,0,184,0,'Fark ekim sonunda iade faturasıyla kapandı.'),('20003',date '2026-11-01','TTY-2611-039',0,0,0,0,null),
    ('20004',date '2026-10-01','VTS-1187',0,0,0,0,null),('20004',date '2026-11-01','VTS-1231',0,145,0,0,null),('20005',date '2026-10-01','ZSY-0610',0,0,0,0,null),('20008',date '2026-10-01','VTS-1188',0,0,0,0,null),('20008',date '2026-11-01','VTS-1232',310,0,295,0,null)) x(job,m,no,b,l,d,n,note) on b.camp_id = pg_temp.i('camp:'||x.job) and b.m = x.m
on conflict do nothing;

-- What was charged to the firms, through the same function the page uses.
select set_config('test.uid', pg_temp.w('IK-MD')::text, true), set_config('request.jwt.claim.sub', pg_temp.w('IK-MD')::text, true), set_config('request.jwt.claims', json_build_object('sub', pg_temp.w('IK-MD'), 'role', 'authenticated')::text, true) is not null;
do $$ declare r record; begin
  for r in select f.camp_id, f.vendor_id, m from cp_firms f join cp_camps c on c.id = f.camp_id, unnest(array[date '2026-10-01', date '2026-11-01']) m where f.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and (f.pays_beds or f.pays_meals) and (m < date '2026-11-01' or c.name in ('Santral Kampı','Volga Santral Kampı'))
             and not exists (select 1 from cp_charges x where x.camp_id = f.camp_id and x.vendor_id = f.vendor_id and x.month = m) order by m, c.name loop
    perform public.cp_charge(r.camp_id, r.vendor_id, r.m);
  end loop;
end $$;
select set_config('test.uid', '', true), set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true);
alter table vendor_claims disable trigger vendor_claim_guard;
update vendor_claims v set created_at = (c.month + interval '1 month 5 days')::timestamp at time zone 'Europe/Istanbul' + interval '10 hours', due_date = (c.month + interval '1 month 35 days')::date, status = case when c.month = date '2026-10-01' and x.name <> 'Kama Stroy Subkontrakt' then 'offset' when c.month = date '2026-10-01' then 'agreed' else 'open' end,
    closed_by = case when c.month = date '2026-10-01' and x.name <> 'Kama Stroy Subkontrakt' then pg_temp.w('MI-01') end, closed_at = case when c.month = date '2026-10-01' and x.name <> 'Kama Stroy Subkontrakt' then timestamptz '2026-12-07 15:00+03' end
  from cp_charges c join vendors x on x.id = c.vendor_id where v.id = c.claim_id and v.org_id = pg_temp.o() and v.status = 'open' and v.created_at > now() - interval '1 hour';
alter table vendor_claims enable trigger vendor_claim_guard;
update cp_charges c set created_at = v.created_at from vendor_claims v where v.id = c.claim_id and c.org_id = pg_temp.o() and c.created_at <> v.created_at;

-- ───────────── Shuttles ─────────────
create temp table rt(no int, job text, name text, a text, b text, l time, k time, seats int, firm text, price numeric, cur text, n int) on commit drop;
insert into rt values (1,'20001','Doğu hattı','Yeni mahalle','Şantiye','07:00','18:10',46,'Güzergâh Personel Taşıma',6400,'TRY',39),(2,'20001','Batı hattı','Otogar','Şantiye','07:05','18:10',46,'Güzergâh Personel Taşıma',6400,'TRY',35),(3,'20001','Ofis servisi','Metro istasyonu','Şantiye','08:10','18:30',16,'Güzergâh Personel Taşıma',3100,'TRY',12),
  (4,'20002','Kamp – ana saha 1','Santral Kampı','Ana saha','06:40','18:10',46,'Dicle Şantiye Taşıma',165,'USD',42),(5,'20002','Kamp – ana saha 2','Santral Kampı','Ana saha','06:45','18:10',46,'Dicle Şantiye Taşıma',165,'USD',44),(6,'20002','Kamp – türbin sahası','Santral Kampı','Türbin sahası','06:50','18:20',46,'Dicle Şantiye Taşıma',165,'USD',19),
  (7,'20002','Kamp – trafo merkezi','Santral Kampı','Türbin sahası','06:55','18:20',27,'Dicle Şantiye Taşıma',110,'USD',12),(8,'20002','İlçe hattı','İlçe merkezi','Ana saha','06:20','18:15',46,'Dicle Şantiye Taşıma',165,'USD',37),(9,'20002','Köy hattı','Yakın köyler','Ana saha','06:25','18:15',27,'Dicle Şantiye Taşıma',110,'USD',9),
  (10,'20003','Kamp – 1. kesim','Otoyol Kampı','1. kesim','06:30','18:00',46,'Güzergâh Personel Taşıma',6100,'TRY',45),(11,'20003','Kamp – 2. kesim','Otoyol Kampı','2. kesim','06:30','18:00',46,'Güzergâh Personel Taşıma',6500,'TRY',40),(12,'20003','Kamp – viyadük','Otoyol Kampı','Viyadük','06:35','18:05',46,'Güzergâh Personel Taşıma',6500,'TRY',28),
  (13,'20006','Merkez hattı','Şehir merkezi','Hastane şantiyesi','06:50','18:10',46,'Güzergâh Personel Taşıma',6200,'TRY',43),(14,'20006','Sanayi hattı','Sanayi sitesi','Hastane şantiyesi','06:55','18:10',46,'Güzergâh Personel Taşıma',6200,'TRY',21),(15,'20006','Kuzey hattı','Kuzey mahalleleri','Hastane şantiyesi','06:55','18:10',46,'Güzergâh Personel Taşıma',6200,'TRY',22),
  (16,'20008','Kamp – santral 1','Volga Santral Kampı','Santral','07:00','19:00',46,'Kama Şantiye Taşıma',210,'USD',41),(17,'20008','Kamp – santral 2','Volga Santral Kampı','Santral','07:10','19:00',46,'Kama Şantiye Taşıma',210,'USD',38),(18,'20005','Şehir hattı','Şehir merkezi','Doğu kıyısı','06:15','17:45',27,null,95,'USD',23);
insert into cp_routes(id, org_id, project_id, name, from_place, to_place, leaves_at, back_at, seats, plate, vendor_id)
select pg_temp.i('route:'||r.no), pg_temp.o(), pg_temp.pr(r.job), r.name, r.a, r.b, r.l, r.k, r.seats, 'DEMO-S'||lpad(r.no::text, 2, '0'), pg_temp.fi(r.firm) from rt r on conflict do nothing;
insert into cp_route_costs(route_id, org_id, day_price, currency) select pg_temp.i('route:'||r.no), pg_temp.o(), r.price, r.cur from rt r on conflict do nothing;
insert into cp_rides(route_id, day, org_id, riders)
select pg_temp.i('route:'||r.no), d::date, pg_temp.o(), greatest(0, least(r.seats, r.n - 3 + pg_temp.h('ri:'||r.no||d, 7))) from rt r, generate_series(date '2026-11-16', pg_temp.day() - 1, interval '1 day') d where extract(isodow from d) < 7 on conflict do nothing;

-- ───────────── Trades and the headcount plan ─────────────
insert into hr_trade_titles(org_id, title, trade)
select pg_temp.o(), t.title, t.trade from (values ('Kalıpçı Ustası','formwork'),('İskele Ustası','formwork'),('Demirci Ustası','rebar'),('Betoncu','concrete'),('Düz İşçi','general'),('Elektrik Teknisyeni','electrician'),('Tesisatçı','fitter'),('Kaynakçı','welder'),('Operatör','operator'),('Şoför','operator'),('Formen','foreman')) t(title,trade) on conflict do nothing;
create temp table lv(job text, trade text, n numeric) on commit drop;
insert into lv select p.job_no, x.trade, avg(x.n) from (select project_id, trade, work_date, sum(headcount) as n from timesheets where org_id = pg_temp.o() and work_date between date '2026-11-02' and date '2026-12-12' group by 1, 2, 3) x join projects p on p.id = x.project_id where p.job_no <> '20011' or x.work_date >= date '2026-12-07' group by 1, 2;
-- Rough work goes down where the shell is closing, pipes, cables and welds go up; the new housing project starts from nothing.
insert into hr_headcount(project_id, trade, month, org_id, planned)
select pg_temp.pr(l.job), l.trade, m.d::date, pg_temp.o(), greatest(0, round(l.n * greatest(0, case when m.k < 3 then case l.job when '20011' then (array[0, 0.7, 1.05])[m.k + 1] else 1 end else 0 end * (0.97 + pg_temp.h('hc:'||l.job||l.trade||m.k, 9) / 100.0) + case when m.k >= 3 then 1 + (m.k - 2) * g.step + (pg_temp.h('hc:'||l.job||l.trade||m.k, 5) - 2) / 100.0 else 0 end))::int)
  from lv l join (values ('20001','rough',-0.05),('20001','fit',0.04),('20002','rough',-0.11),('20002','fit',0.14),('20003','rough',0.05),('20003','fit',0.03),('20004','rough',0.02),('20004','fit',0.09),('20005','rough',0.04),('20005','fit',0.02),('20006','rough',-0.09),('20006','fit',0.12),
      ('20007','rough',0.07),('20007','fit',0.05),('20008','rough',0.06),('20008','fit',0.1),('20011','rough',0.24),('20011','fit',0.12)) g(job,part,step) on g.job = l.job and g.part = case when l.trade in ('electrician','fitter','welder') then 'fit' else 'rough' end
   cross join lateral (select d, (row_number() over (order by d) - 1)::int as k from generate_series(date '2026-10-01', date '2027-09-01', interval '1 month') d) m
on conflict do nothing;

-- ───────────── Recruitment ─────────────
alter table hr_openings disable trigger ab_moved;
create temp table op(no int, title text, trade text, job text, unit text, n int, needed date, reason text, st text, by_who text, owner text, asked date, detail text, answer text, cand int, hired int) on commit drop;
insert into op values (1,'Kaynakçı','welder','20002','İmece Altyapı',8,date '2026-11-16','new','filled','ALT-PM1','IK-02',date '2026-10-06','Argon kaynağı, 6G belgesi olmalı. Ana buhar hattı için.',null,14,8),(2,'Elektrik Teknisyeni','electrician','20006','İmece İnşaat',12,date '2027-01-11','new','open','INS-PM1','IK-01',date '2026-11-23','Kablo tavası ve kablo çekimi, hastane tecrübesi tercih edilir.',null,17,5),
  (3,'Tesisatçı','fitter','20006','İmece İnşaat',10,date '2027-01-18','new','open','INS-PM1','IK-01',date '2026-11-30','Medikal gaz ve sıhhi tesisat.',null,11,2),(4,'Kalite Mühendisi',null,'20008','İmece Rusya Şubesi',1,date '2027-01-11','replace','open','RU-MD','IK-02',date '2026-12-01','Rusça bilen, basınçlı hat tecrübesi olan.',null,5,0),
  (5,'Kalıpçı Ustası','formwork','20011','İmece İnşaat',40,date '2027-02-01','new','open','INS-PM1','IK-01',date '2026-12-02','Tünel kalıp ekibi. 20002 ve 20006''da boşalacak ekiplere de bakılsın.',null,9,1),(6,'Demirci Ustası','rebar','20011','İmece İnşaat',30,date '2027-02-01','new','open','INS-PM1','IK-01',date '2026-12-02',null,null,6,0),
  (7,'Planlama Mühendisi',null,'20011','İmece İnşaat',1,date '2027-01-04','new','filled','INS-PM1','IK-01',date '2026-11-10','Primavera bilen.',null,6,1),(8,'İSG Uzmanı',null,'20011','İmece İnşaat',2,date '2027-01-04','new','open','ISG-MD','IK-01',date '2026-11-24','En az B sınıfı belge.',null,7,1),
  (9,'Operatör','operator','20003','İmece Altyapı',6,date '2027-03-01','new','asked','ALT-SS1',null,date '2026-12-21','Finişer ve silindir. Sezon martta başlıyor.',null,0,0),(10,'Kaynakçı','welder','20008','İmece Rusya Şubesi',10,date '2027-02-15','new','asked','RU-MD',null,date '2026-12-22','Ana buhar hattı başlıyor.',null,0,0),
  (11,'Harita Teknikeri',null,'20003','İmece Altyapı',1,date '2026-12-15','replace','open','ALT-SS1','IK-02',date '2026-11-02','Ayrılan arkadaşın yerine.',null,4,0),(12,'Satın Alma Uzmanı',null,null,'Satın Alma',1,date '2027-02-01','new','cancelled','SA-MD',null,date '2026-11-17','Yurt dışı tedarik için.','2027 bütçesinde bu kadro yok; martta yeniden bakılacak.',0,0),
  (13,'Betoncu','concrete','20005','İmece Irak Şubesi',8,date '2026-12-21','new','open','IQ-MD','IK-02',date '2026-11-25','Yerel ekip.',null,10,5),(14,'Muhasebe Uzmanı',null,null,'Mali İşler',1,date '2027-01-15','replace','open','MI-MD','IK-01',date '2026-12-03',null,null,6,0),
  (15,'Düz İşçi','general','20004','İmece Rusya Şubesi',10,date '2026-12-01','new','filled','RU-MD','IK-02',date '2026-10-26',null,null,12,10),(16,'Depo Sorumlusu',null,'20011','İmece İnşaat',1,date '2027-01-04','new','filled','LJ-MD','IK-01',date '2026-12-04',null,null,4,1),
  (17,'Elektrik Mühendisi',null,'20002','İmece Altyapı',2,date '2027-01-18','new','open','ALT-PM1','IK-02',date '2026-12-07','Devreye alma tecrübesi.',null,5,0),(18,'Saha Mühendisi',null,'20007','İmece Almanya Şubesi',1,date '2027-02-01','new','asked','DE-MD',null,date '2026-12-23','Almanca şart, cephe tecrübesi.',null,0,0);
insert into hr_openings(id, org_id, number, title, trade, project_id, unit_id, people, needed_on, reason, detail, status, owner_id, answer, opened_on, closed_on, created_by, created_at)
select pg_temp.i('open:'||o.no), pg_temp.o(), 'OP-'||lpad(o.no::text, 4, '0'), o.title, o.trade, pg_temp.pr(o.job), (select id from org_units u where u.org_id = pg_temp.o() and u.name = o.unit order by id limit 1), o.n, o.needed, o.reason, o.detail, o.st, pg_temp.w(o.owner), o.answer,
    case when o.st in ('open', 'filled') then o.asked + 2 end, case when o.st = 'filled' then least(o.asked + 34, pg_temp.day() - 9) when o.st = 'cancelled' then o.asked + 6 end, pg_temp.w(o.by_who), o.asked::timestamp at time zone 'Europe/Istanbul' + interval '10 hours' from op o on conflict do nothing;
alter table hr_openings enable trigger ab_moved;
alter table hr_candidates disable trigger zz_fills;
insert into hr_candidates(id, org_id, opening_id, name, phone, source, stage, stage_on, refused_by, note, created_by, created_at)
select pg_temp.i('cand:'||o.no||'-'||g), pg_temp.o(), pg_temp.i('open:'||o.no), pg_temp.nm('ca'||o.no||g, case when o.job in ('20004','20008') then 'RU' when o.job = '20005' then 'IQ' else 'TR' end), '0555 000 '||lpad((o.no * 7 % 100)::text, 2, '0')||' '||lpad(g::text, 2, '0'),
    (array['portal','referral','portal','agency','former','walkin'])[1 + pg_temp.h('so:'||o.no||g, 6)], s.st, case when s.st in ('new', 'talk', 'offer') then pg_temp.day() - 1 - least(pg_temp.h('sd:'||o.no||g, 16), pg_temp.h('se:'||o.no||g, 16)) else least(pg_temp.day() - 1, o.asked + 4 + pg_temp.h('sd:'||o.no||g, 24)) end, case when s.st = 'refused' then case when pg_temp.h('rb:'||o.no||g, 3) = 0 then 'them' else 'us' end end,
    case when s.st = 'refused' then (array['Belgesi yok','Ücrette anlaşılamadı','Tecrübesi yetersiz','Uzakta çalışmak istemiyor'])[1 + pg_temp.h('no:'||o.no||g, 4)] when s.st = 'offer' then 'Teklif yazılı gönderildi, cevap bekleniyor.' when s.st = 'talk' then 'Telefonla görüşüldü.' end, pg_temp.w(coalesce(o.owner, 'IK-01')), o.asked::timestamp at time zone 'Europe/Istanbul' + interval '3 days'
  from op o, generate_series(1, o.cand) g cross join lateral (select case when g <= o.hired then 'hired' when o.st = 'filled' then 'refused' else (array['new','talk','offer','refused','talk','new'])[1 + pg_temp.h('st:'||o.no||g, 6)] end as st) s on conflict do nothing;
alter table hr_candidates enable trigger zz_fills;

-- ───────────── People who start: the candidates who said yes ─────────────
create temp table jn(k text, start date, no int) on commit drop;
insert into jn select x.k, x.d, row_number() over (order by x.d, x.k)
  from (values ('2-1',date '2026-12-21'),('2-2',date '2026-12-21'),('13-1',date '2026-12-21'),('13-2',date '2026-12-21'),('2-3',date '2026-12-24'),('16-1',date '2026-12-28'),('2-4',date '2026-12-28'),('2-5',date '2026-12-28'),('8-1',date '2026-12-29'),('7-1',date '2027-01-04'),('3-1',date '2027-01-04'),('3-2',date '2027-01-04'),('5-1',date '2027-01-05'),('13-3',date '2026-12-28')) x(k,d);
insert into hr_employees(id, org_id, reg_no, first_name, last_name, title, unit_id, phone, start_date, note, created_at)
select pg_temp.i('emp:'||j.k), pg_temp.o(), 'AH-'||lpad(((select max(substring(e.reg_no from 'AH-(\d+)')::int) from hr_employees e where e.org_id = pg_temp.o() and e.reg_no ~ '^AH-\d+$') + j.no)::text, 5, '0'), split_part(c.name, ' ', 1), split_part(c.name, ' ', 2), o.title, o.unit_id, c.phone, j.start,
    'Proje '||p.job_no||case when o.title in ('Betoncu', 'Depo Sorumlusu') and j.k <> '13-3' then ' · yerel personel' else '' end, (j.start - 9)::timestamp at time zone 'Europe/Istanbul'
  from jn j join hr_candidates c on c.id = pg_temp.i('cand:'||j.k) join hr_openings o on o.id = c.opening_id left join projects p on p.id = o.project_id where not exists (select 1 from hr_employees x where x.id = pg_temp.i('emp:'||j.k));
update hr_candidates c set employee_id = pg_temp.i('emp:'||j.k) from jn j where c.id = pg_temp.i('cand:'||j.k) and c.employee_id is null;

-- ───────────── People who leave ─────────────
create temp table lf(emp uuid, day date) on commit drop;
insert into lf select x.id, x.d from (
  select e.id, (array[date '2026-12-12',date '2026-12-15',date '2026-12-18',date '2026-12-20',date '2026-12-22',date '2026-12-23',date '2026-12-31',date '2026-12-31'])[row_number() over (order by md5('lf'||e.reg_no))] as d from own o join hr_employees e on e.id = o.emp join cp_stays s on s.employee_id = e.id and s.left_on is null where o.grp = 'worker'
  union all select e.id, (array[date '2026-12-15',date '2026-12-21',date '2026-12-31',date '2027-01-08'])[row_number() over (order by md5('lo'||e.reg_no))] from hr_employees e where e.org_id = pg_temp.o() and e.title in ('Saha Mühendisi','Planlama Mühendisi','Tasarım Mühendisi','Satın Alma Mühendisi') and e.position_code is null and e.user_id is null
      and e.end_date is null and e.exit_completed_at is null and exists (select 1 from it_assets i where i.employee_id = e.id and i.status = 'in_use')
  union all select e.id, (array[date '2026-12-19',date '2027-01-05'])[row_number() over (order by md5('lt'||e.reg_no))] from hr_employees e where e.org_id = pg_temp.o() and e.position_code is null and e.user_id is null and e.end_date is null and e.exit_completed_at is null and exists (select 1 from eq_tool_checkouts t where t.employee_id = e.id and t.status = 'OUT')) x
 where x.d is not null and not exists (select 1 from hr_employees q where q.org_id = pg_temp.o() and q.end_date > date '2026-12-24');
update hr_employees e set end_date = l.day from (select emp, min(day) as day from lf group by 1) l where l.emp = e.id and e.end_date is null;

-- What has been ticked so far: everything whose day has passed, but for a few that were forgotten.
update hr_move_rules set since = date '2026-11-20' where org_id = pg_temp.o() and since > date '2026-11-20';
insert into hr_move_done(employee_id, rule_id, org_id, done_on, done_by)
select e.id, r.id, pg_temp.o(), least(pg_temp.day(), x.due - case when r.days > 0 then pg_temp.h('dd:'||e.reg_no||r.code, 6) else 0 end), pg_temp.w(case r.dept when 'hse' then 'ISG-01' when 'finance' then 'MI-02' when 'camp' then 'IK-02' when 'site' then 'INS-SS1' else 'IK-01' end)
  from hr_employees e join hr_move_rules r on r.org_id = e.org_id and not r.auto and (r.kind = 'join' and e.start_date between date '2026-11-20' and date '2027-01-10' or r.kind = 'leave' and e.end_date between date '2026-11-20' and date '2027-01-10')
    cross join lateral (select case r.kind when 'join' then e.start_date else e.end_date end + r.days as due, not exists (select 1 from hr_trade_titles t where t.org_id = e.org_id and t.title = e.title) as office) x
 where e.org_id = pg_temp.o() and (r.who = 'all' or (r.who = 'office') = x.office) and x.due <= pg_temp.day() + case when r.days > 0 then 4 else 0 end and pg_temp.h('dn:'||e.reg_no||r.code, 1000) >= case when r.code in ('sgk_in', 'sgk_in_site', 'sgk_out', 'contract') then 14 else 35 end on conflict do nothing;
-- Not everybody works with the program, and the local crew sleeps at home.
insert into hr_move_done(employee_id, rule_id, org_id, done_on, done_by, note)
select e.id, r.id, pg_temp.o(), least(pg_temp.day(), e.start_date), pg_temp.w(case r.code when 'bed_in' then 'IK-02' else 'BT-01' end), case r.code when 'bed_in' then 'Evinden geliyor' else 'Programı kullanmayacak' end
  from hr_employees e join hr_move_rules r on r.org_id = e.org_id and r.kind = 'join' and r.auto where e.org_id = pg_temp.o() and e.start_date between date '2026-11-20' and date '2027-01-10'
   and (r.code = 'bed_in' and e.note like '%yerel%' or r.code = 'account_in' and e.user_id is null and e.start_date < date '2026-12-20' and not exists (select 1 from hr_trade_titles t where t.org_id = e.org_id and t.title = e.title)) on conflict do nothing;
commit;
