-- Management gaps (0169): how the ends of the projects moved this year and what the project managers said about it, the kind of correction of the closed
-- quality reports, the meters of eight sites with their rounds, bills and charges since January, twelve subscriptions with their seats, and the figures behind
-- the lowest price of two buildings.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Run after 92 and after demo_daily_feed.sql; running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('b'||substr(md5('mg93:'||k),2))::uuid $$;
create function pg_temp.h(k text, m int) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,6))::bit(24)::int % m $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.pr(p text) returns uuid language sql stable as $$ select id from projects where job_no = p and org_id = pg_temp.o() $$;
create function pg_temp.fi(n text) returns uuid language sql stable as $$ select id from vendors where name = n and org_id = pg_temp.o() order by created_at limit 1 $$;

-- ───────────── How the programmes moved ─────────────
-- Every late work carries the delay of its project. The steps stand on the days on which the client approved more time, or on which a part came late.
with steps(job, on_day, days) as (values ('20001', date '2026-04-17', 12), ('20001', date '2026-12-04', 8), ('20003', date '2026-05-18', 25), ('20003', date '2026-08-21', 20), ('20003', date '2026-11-20', 45),
    ('20005', date '2026-03-16', 45), ('20005', date '2026-06-22', 25), ('20005', date '2026-10-14', 20), ('20005', date '2026-12-09', 30), ('20006', date '2026-06-15', 20), ('20006', date '2026-11-27', 10),
    ('20008', date '2026-04-20', 30), ('20008', date '2026-08-25', 20), ('20008', date '2026-12-11', 25)),
  late as (select s.id as schedule_id, s.org_id, s.baseline_at, p.job_no, a.code, a.name, a.bl_finish, a.finish_date from pl_schedules s join projects p on p.id = s.project_id join pl_activities a on a.schedule_id = s.id
            where s.org_id = pg_temp.o() and a.finish_date > a.bl_finish and not exists (select 1 from pl_moves m where m.schedule_id = s.id and m.moved_at < date '2026-12-24')),
  -- a work that was finished earlier took its whole delay in the steps before
  x as (select l.*, t.on_day, sum(t.days) over (partition by l.schedule_id, l.code order by t.on_day) as upto, lead(t.on_day) over (partition by l.schedule_id, l.code order by t.on_day) as next_on from late l join steps t on t.job = l.job_no and t.on_day < l.finish_date)
insert into pl_moves(id, org_id, schedule_id, code, name, old_finish, new_finish, since, moved_at, moved_by)
select pg_temp.i('move:'||q.schedule_id||q.code||q.on_day), q.org_id, q.schedule_id, q.code, q.name, q.was, q.becomes, q.baseline_at, q.on_day + time '17:20', pg_temp.w('PL-01')
  from (select x.*, coalesce(lag(case when x.next_on is null then x.finish_date else least(x.bl_finish + x.upto::int, x.finish_date) end) over (partition by x.schedule_id, x.code order by x.on_day), x.bl_finish) as was,
               case when x.next_on is null then x.finish_date else least(x.bl_finish + x.upto::int, x.finish_date) end as becomes from x) q
 where q.was <> q.becomes
on conflict do nothing;

insert into rp_words(id, org_id, project_id, body, written_by, written_at)
select pg_temp.i('word:'||w.job||w.at), pg_temp.o(), pg_temp.pr(w.job), w.body, pg_temp.w(w.who), w.at from (values
  ('20005', 'ALT-PM1', timestamptz '2026-12-10 16:40+03', 'Uzun kazıkları işveren onayladı, bitiş 30 gün kaydı. Yeni bitiş tarihi 28.02.2028. Sel zararı için verdiğimiz talebe hâlâ yanıt gelmedi.'),
  ('20003', 'ALT-PM1', timestamptz '2026-11-23 17:05+03', 'Zemin iyileştirme ek işi onaylandı, bitiş 45 gün kaydı. Kış boyunca yalnız iyileştirme ve sanat yapıları sürecek.'),
  ('20001', 'INS-PM1', timestamptz '2026-12-07 16:20+03', 'Cephe panelleri iki hafta geç geliyor, bitiş 8 gün kaydı. İç sıvayı öne aldık, bu 8 günü şubatta geri alabiliriz.'),
  ('20006', 'INS-PM1', timestamptz '2026-11-30 17:30+03', 'Ameliyathane tavanlarında tasarım değişti, bitiş 10 gün kaydı. Yeni çizimler onaylandı, sipariş verildi.'),
  ('20008', 'RU-MD', timestamptz '2026-12-14 16:55+03', 'Türbin ilk nehir seferine yetişmiyor, bitiş 25 gün kaydı. Kara yolu için teklif istedik, karar ocak ayında.'),
  ('20002', 'IQ-MD', timestamptz '2026-12-08 16:10+03', 'Program yerinde. İşverenin aralık ödemesi ocağa kalabilir. Maliyet tahmini 15 milyon TL düştü, kablo alımı bütçenin altında bağlandı.')) w(job, who, at, body)
 where pg_temp.pr(w.job) is not null
on conflict do nothing;

-- ───────────── Month-end cost records: the split by code adds up to the total ─────────────
-- In some records the codes came to more than the total beside them. The totals stay; what is still to come is spread again over the codes.
update fin_forecast_snapshots f set data = q.data from (
  select x.id, jsonb_agg(x.v || jsonb_build_object('eac', round(x.act + (x.eac - x.act) * x.k, 2), 'ftc', round((x.eac - x.act) * x.k, 2)) order by x.ord) as data
    from (select y.id, d.v, d.ord, (d.v->>'act')::numeric as act, (d.v->>'eac')::numeric as eac, greatest(0, y.eac - sum((d.v->>'act')::numeric) over w) / nullif(sum((d.v->>'eac')::numeric - (d.v->>'act')::numeric) over w, 0) as k, y.eac - sum((d.v->>'eac')::numeric) over w as gap
            from fin_forecast_snapshots y cross join lateral jsonb_array_elements(y.data) with ordinality d(v, ord) where y.org_id = pg_temp.o() and y.eac is not null window w as (partition by y.id)) x
   where abs(x.gap) > 1 and x.k is not null group by x.id) q
 where f.id = q.id;

-- ───────────── Which kind of correction it was ─────────────
update ncr n set fix_kind = case left(n.root_cause_code, 3) when 'DES' then 'document' when 'MAT' then 'check' when 'COO' then 'talk' when 'ENV' then 'check' when 'SUP' then 'supplier' else 'training' end
 where n.org_id = pg_temp.o() and n.status = 'closed' and n.fix_kind is null and n.corrective_action is not null and pg_temp.h(n.id::text||'fix', 100) >= 12;

-- ───────────── Meters ─────────────
create temp table m93(job text, code text, kind text, place text, main text, firm text, pays boolean, factor numeric, price numeric, cur text, supplier text, daily numeric, start_value numeric) on commit drop;
insert into m93 values
  ('20002','E-1001','power','Şebeke girişi, trafo 1',null,null,true,200,null,'USD','Bölge elektrik idaresi',null,18240),
  ('20002','E-1101','power','Yatakhaneler','E-1001',null,true,1,null,'USD',null,2600,412300), ('20002','E-1102','power','Yemekhane ve mutfak','E-1001',null,true,1,null,'USD',null,620,96800), ('20002','E-1103','power','Ofis ve saha aydınlatması','E-1001',null,true,1,null,'USD',null,780,121450),
  ('20002','E-1104','power','Beton santrali ve demir atölyesi','E-1001','Temel Beton Taahhüt',true,1,null,'USD',null,1450,238900), ('20002','E-1105','power','Ön montaj ve kaynak atölyesi','E-1001','İklim Mekanik',true,1,null,'USD',null,1980,305700), ('20002','E-1106','power','Kablo ve pano atölyesi','E-1001','Volt Elektrik Taahhüt',true,1,null,'USD',null,340,41200),
  ('20002','S-1001','water','Kuyu ve depo çıkışı',null,null,true,1,null,'USD','Bölge su idaresi',null,52310), ('20002','S-1101','water','Yatakhaneler','S-1001',null,true,1,null,'USD',null,46,18420), ('20002','S-1102','water','Yemekhane ve mutfak','S-1001',null,true,1,null,'USD',null,13,5210), ('20002','S-1103','water','Beton santrali','S-1001','Temel Beton Taahhüt',true,1,null,'USD',null,38,14800), ('20002','S-1104','water','Ön montaj sahası','S-1001','İklim Mekanik',true,1,null,'USD',null,7,2150),
  ('20003','E-2001','power','Şebeke girişi, ana kamp',null,null,true,120,null,'TRY','Elektrik dağıtım şirketi',null,9630),
  ('20003','E-2101','power','Yatakhaneler','E-2001',null,true,1,null,'TRY',null,2900,388100), ('20003','E-2102','power','Yemekhane ve mutfak','E-2001',null,true,1,null,'TRY',null,700,90400), ('20003','E-2103','power','Ofis, laboratuvar ve atölye','E-2001',null,true,1,null,'TRY',null,640,84250),
  ('20003','E-2104','power','Beton santrali ve demir sahası','E-2001','Dicle Betonarme',true,1,5.6,'TRY',null,1900,251800), ('20003','E-2105','power','Boru ve mekanik atölyesi','E-2001','Fırat Tesisat',true,1,5.6,'TRY',null,520,60300), ('20003','E-2106','power','Aydınlatma montaj sahası','E-2001','Sahil Elektrik',false,1,null,'TRY',null,260,22700),
  ('20003','S-2001','water','Şehir suyu, ana kamp',null,null,true,1,null,'TRY','Belediye su idaresi',null,40180), ('20003','S-2101','water','Yatakhaneler','S-2001',null,true,1,null,'TRY',null,55,20600), ('20003','S-2102','water','Yemekhane ve mutfak','S-2001',null,true,1,null,'TRY',null,15,5400), ('20003','S-2103','water','Beton santrali','S-2001','Dicle Betonarme',true,1,null,'TRY',null,48,16900),
  ('20004','E-3001','power','Şebeke girişi',null,null,true,80,null,'EUR','Bölge elektrik şebekesi',null,14870),
  ('20004','E-3101','power','Yatakhaneler','E-3001',null,true,1,null,'EUR',null,1250,204600), ('20004','E-3102','power','Yemekhane ve mutfak','E-3001',null,true,1,null,'EUR',null,380,61900), ('20004','E-3103','power','Şantiye ofisi','E-3001',null,true,1,null,'EUR',null,300,48800),
  ('20004','E-3104','power','Kaynak atölyesi','E-3001','Zvezda Montaj',true,1,null,'EUR',null,720,110200), ('20004','E-3105','power','Cephe montaj atölyesi','E-3001','Volga Montaj',true,1,null,'EUR',null,610,84500), ('20004','E-3106','power','Demir atölyesi','E-3001','Kama Stroy Subkontrakt',true,1,null,'EUR',null,540,92300),
  ('20004','G-3001','gas','Kazan dairesi',null,null,true,1,null,'EUR','Bölge gaz şebekesi',null,133400), ('20004','G-3101','gas','Kamp ısıtması','G-3001',null,true,1,null,'EUR',null,420,71200), ('20004','G-3102','gas','Isıtılan montaj holü','G-3001','Zvezda Montaj',true,1,null,'EUR',null,260,44900),
  ('20004','S-3001','water','Şehir suyu',null,null,true,1,null,'EUR','Belediye su idaresi',null,21900), ('20004','S-3101','water','Kamp','S-3001',null,true,1,null,'EUR',null,24,9800), ('20004','S-3102','water','Şantiye ve demir atölyesi','S-3001','Kama Stroy Subkontrakt',true,1,null,'EUR',null,14,5600),
  ('20005','E-4001','power','Şebeke girişi, sağ kıyı',null,null,true,100,null,'USD','Bölge elektrik idaresi',null,7720),
  ('20005','E-4101','power','Yatakhaneler','E-4001',null,true,1,null,'USD',null,1300,166500), ('20005','E-4102','power','Yemekhane ve mutfak','E-4001',null,true,1,null,'USD',null,360,45700), ('20005','E-4103','power','Şantiye ofisi','E-4001',null,true,1,null,'USD',null,240,30800),
  ('20005','E-4104','power','Kazık ve demir sahası','E-4001','Dicle Betonarme',true,1,null,'USD',null,1350,160900), ('20005','E-4105','power','Mekanik atölyesi','E-4001','Zagros Mekanik',true,1,null,'USD',null,420,38400), ('20005','E-4106','power','Şantiye panoları','E-4001','Volt Elektrik Taahhüt',false,1,null,'USD',null,260,21900),
  ('20005','S-4001','water','Nehir pompası ve arıtma çıkışı',null,null,true,1,null,'USD','Bölge su idaresi',null,24650), ('20005','S-4101','water','Yatakhaneler','S-4001',null,true,1,null,'USD',null,21,7700), ('20005','S-4102','water','Yemekhane ve mutfak','S-4001',null,true,1,null,'USD',null,7,2500), ('20005','S-4103','water','Kazık ve beton sahası','S-4001','Dicle Betonarme',true,1,null,'USD',null,36,11300),
  ('20008','E-5001','power','Şebeke girişi, trafo 1',null,null,true,150,null,'USD','Bölge elektrik şebekesi',null,16110),
  ('20008','E-5101','power','Yatakhaneler','E-5001',null,true,1,null,'USD',null,1700,291200), ('20008','E-5102','power','Yemekhane ve mutfak','E-5001',null,true,1,null,'USD',null,450,77100), ('20008','E-5103','power','Ofis ve depo','E-5001',null,true,1,null,'USD',null,380,65300),
  ('20008','E-5104','power','Türbin holü','E-5001','Zvezda Montaj',true,1,null,'USD',null,1650,248000), ('20008','E-5105','power','Demir ve kalıp atölyesi','E-5001','Kama Stroy Subkontrakt',true,1,null,'USD',null,880,151600), ('20008','E-5106','power','Boru montaj atölyesi','E-5001','Volga Montaj',true,1,null,'USD',null,760,99400),
  ('20008','G-5001','gas','Kazan dairesi',null,null,true,1,null,'USD','Bölge gaz şebekesi',null,208300), ('20008','G-5101','gas','Kamp ısıtması','G-5001',null,true,1,null,'USD',null,520,97800), ('20008','G-5102','gas','Türbin holü ısıtması','G-5001','Zvezda Montaj',true,1,null,'USD',null,610,88200),
  ('20008','S-5001','water','Şehir suyu',null,null,true,1,null,'USD','Belediye su idaresi',null,30240), ('20008','S-5101','water','Kamp','S-5001',null,true,1,null,'USD',null,29,12100), ('20008','S-5102','water','Şantiye ve demir atölyesi','S-5001','Kama Stroy Subkontrakt',true,1,null,'USD',null,19,7900),
  ('20001','E-6001','power','Şantiye trafosu',null,null,true,60,null,'TRY','Elektrik dağıtım şirketi',null,6480),
  ('20001','E-6101','power','Kule vinçler','E-6001',null,true,1,null,'TRY',null,520,71800), ('20001','E-6102','power','Şantiye ofisi','E-6001',null,true,1,null,'TRY',null,240,33200), ('20001','E-6103','power','Demir ve kalıp atölyesi','E-6001','Dicle Betonarme',true,1,null,'TRY',null,410,52400), ('20001','E-6104','power','Tesisat atölyesi','E-6001','Fırat Tesisat',true,1,null,'TRY',null,130,11900), ('20001','E-6105','power','Kablo ve pano ekibi','E-6001','Sahil Elektrik',true,1,null,'TRY',null,90,8100),
  ('20001','S-6001','water','Şehir suyu',null,null,true,1,null,'TRY','Belediye su idaresi',null,9950), ('20001','S-6101','water','Şantiye ofisi','S-6001',null,true,1,null,'TRY',null,6,2300), ('20001','S-6102','water','Beton kürü ve sıva','S-6001','Dicle Betonarme',true,1,null,'TRY',null,22,7100),
  ('20006','E-7001','power','Şantiye trafosu',null,null,true,80,null,'TRY','Elektrik dağıtım şirketi',null,11020),
  ('20006','E-7101','power','Kule vinçler','E-7001',null,true,1,null,'TRY',null,640,131700), ('20006','E-7102','power','Şantiye ofisi','E-7001',null,true,1,null,'TRY',null,310,63900), ('20006','E-7103','power','Kalıp ve demir atölyesi','E-7001','Temel Beton Taahhüt',true,1,null,'TRY',null,560,117300), ('20006','E-7104','power','Kanal ve boru atölyesi','E-7001','İklim Mekanik',true,1,null,'TRY',null,480,70600), ('20006','E-7105','power','Kablo ve pano ekibi','E-7001','Volt Elektrik Taahhüt',true,1,null,'TRY',null,210,28800),
  ('20006','S-7001','water','Şehir suyu',null,null,true,1,null,'TRY','Belediye su idaresi',null,17700), ('20006','S-7101','water','Şantiye ofisi','S-7001',null,true,1,null,'TRY',null,8,3900), ('20006','S-7102','water','Beton kürü ve harç','S-7001','Temel Beton Taahhüt',true,1,null,'TRY',null,26,12400),
  ('20007','E-8001','power','Şantiye bağlantısı',null,null,true,60,null,'EUR','Şehir elektrik şebekesi',null,2210),
  ('20007','E-8101','power','Kule vinç','E-8001',null,true,1,null,'EUR',null,420,38600), ('20007','E-8102','power','Şantiye ofisi','E-8001',null,true,1,null,'EUR',null,160,15900), ('20007','E-8103','power','Kaba inşaat ekibi','E-8001','Main Rohbau Demo',true,1,null,'EUR',null,380,34700), ('20007','E-8104','power','Tesisat ekibi','E-8001','Ruhr Haustechnik Demo',true,1,null,'EUR',null,140,6200), ('20007','E-8105','power','Kuru duvar ekibi','E-8001','Main Ausbau',true,1,null,'EUR',null,110,3900);

create temp table who93 on commit drop as select j.job, pg_temp.pr(j.job) as project_id, (select c.id from cp_camps c where c.project_id = pg_temp.pr(j.job) and c.is_active order by c.created_at, c.id limit 1) as camp_id, coalesce((select c.manager_id from cp_camps c where c.project_id = pg_temp.pr(j.job) and c.is_active order by c.created_at, c.id limit 1), pg_temp.w('IK-02')) as who,
    not exists (select 1 from cp_meters x where x.project_id = pg_temp.pr(j.job)) as is_new from (select distinct job from m93) j;
insert into cp_meters(id, org_id, project_id, camp_id, kind, code, place, main_id, vendor_id, pays, factor, price, currency, supplier, start_on, start_value, created_by, created_at)
select pg_temp.i('meter:'||m.code), pg_temp.o(), w.project_id, case when m.place in ('Yatakhaneler', 'Yemekhane ve mutfak', 'Kamp', 'Kamp ısıtması') then w.camp_id end, m.kind, m.code, m.place, case when m.main is not null then pg_temp.i('meter:'||m.main) end, pg_temp.fi(m.firm), m.pays, m.factor, m.price, m.cur, m.supplier, date '2026-01-01', m.start_value, w.who, timestamptz '2026-01-05 10:00+03'
  from m93 m join who93 w on w.job = m.job where w.is_new and w.project_id is not null order by m.main is not null, m.code
on conflict do nothing;
-- the first round, then one on the first day of every month; the road project has not been read since the first of November
insert into cp_readings(org_id, meter_id, on_day, value, created_by, created_at)
select pg_temp.o(), pg_temp.i('meter:'||m.code), date '2026-02-01', round(m.start_value + 31 * m.daily * demo_feed.season(m.kind, p.country, date '2026-01-16')), w.who, timestamptz '2026-02-01 09:30+03' from m93 m join who93 w on w.job = m.job join projects p on p.id = w.project_id where w.is_new and m.main is not null
on conflict do nothing;
insert into cp_readings(org_id, meter_id, on_day, value, created_by, created_at)
select pg_temp.o(), x.id, date '2026-02-01', round(x.start_value + s.used * 1.06 / x.factor), w.who, timestamptz '2026-02-01 09:30+03' from who93 w join cp_meters x on x.project_id = w.project_id and x.main_id is null
  join (select y.main_id, sum(r.value - y.start_value) as used from cp_meters y join cp_readings r on r.meter_id = y.id and r.on_day = date '2026-02-01' group by 1) s on s.main_id = x.id where w.is_new
on conflict do nothing;
do $$ declare d date; w record; begin
  for d in select generate_series(date '2026-03-01', date '2026-12-01', interval '1 month')::date loop
    if d = date '2026-09-01' then                                                                     -- the counter of the batching plant broke in the middle of August
      insert into cp_readings(org_id, meter_id, on_day, value, new_from, note, created_by, created_at) select x.org_id, x.id, date '2026-08-14', r.value + 13 * 2010, 0, 'Sayaç arızalandı, yenisi takıldı.', w1.who, timestamptz '2026-08-14 11:20+03'
        from cp_meters x join who93 w1 on w1.project_id = x.project_id and w1.is_new join cp_readings r on r.meter_id = x.id and r.on_day = date '2026-08-01' where x.code = 'E-1104' on conflict do nothing;
    end if;
    for w in select * from who93 z where z.is_new and (z.job <> '20003' or d < date '2026-12-01') order by z.job loop perform demo_feed.meter_round(w.project_id, d, w.who); end loop;
  end loop;
end $$;
-- a leak behind the river pump in November, and a counter under ice whose number was estimated
update cp_readings r set value = r.value + 520 from cp_meters x join who93 w on w.project_id = x.project_id and w.is_new where x.id = r.meter_id and x.code = 'S-4001' and r.on_day = date '2026-12-01';
update cp_readings r set guess = true, note = 'Sayaç kuyusu buz tuttu, tahmin yazıldı.' from cp_meters x join who93 w on w.project_id = x.project_id and w.is_new where x.id = r.meter_id and x.code = 'S-3102' and r.on_day = date '2026-12-01';

-- the bills of the suppliers: electricity, water and gas at the prices of the country; the last one of the power station counts more than the meter shows
insert into cp_meter_bills(org_id, meter_id, from_on, to_on, qty, amount, number, created_by, created_at)
select x.org_id, x.id, u.month, (u.month + interval '1 month')::date - 1, q.qty, round(q.qty * case x.currency || x.kind when 'TRYpower' then 4.67 * 1.015 ^ (extract(month from u.month) - 1) when 'TRYwater' then 82 * 1.015 ^ (extract(month from u.month) - 1) when 'EURpower' then case when w.job = '20007' then 0.286 else 0.071 end when 'EURgas' then 0.11 when 'EURwater' then 0.62
         when 'USDgas' then 0.1 when 'USDwater' then case when w.job = '20008' then 0.58 else 1.15 end else case when w.job = '20008' then 0.068 else 0.092 end end::numeric, 2),
       left(x.code, 1) || substr(x.code, 3, 1) || '-' || to_char(u.month, 'YYMM') || '-' || lpad((pg_temp.h(x.code||u.month, 90) * 7 + 11)::text, 3, '0'), w.who, (u.month + interval '1 month 8 days')::date + time '14:05'
  from who93 w join cp_meters x on x.project_id = w.project_id and x.main_id is null
    join cp__meter_use(pg_temp.o(), array(select generate_series(date '2026-01-01', date '2026-11-01', interval '1 month')::date)) u on u.meter_id = x.id and u.used > 0
    cross join lateral (select round(u.used * case when x.code = 'E-1001' and u.month = date '2026-11-01' then 1.09 else 1 end) as qty) q
 where w.is_new and (w.job <> '20003' or u.month < date '2026-11-01')
on conflict do nothing;

-- what the firms were charged month by month; the shopping centre in Kazan has not done it for November
alter table vendor_claims disable trigger vendor_claim_guard;
do $$ declare w record; d date; f record; begin
  for w in select * from who93 z where z.is_new order by z.job loop
    perform demo_feed.act_as(w.who);
    for d in select generate_series(date '2026-01-01', date '2026-11-01', interval '1 month')::date loop
      continue when d = date '2026-11-01' and w.job in ('20003', '20004');
      for f in select z.vendor_id from cp_meter_firms(d) z where z.project_id = w.project_id and z.charge_id is null and z.ready and z.amount > 0 order by z.vendor_id loop perform cp_meter_charge(w.project_id, f.vendor_id, d); end loop;
    end loop;
    perform demo_feed.act_as(null);
  end loop;
end $$;
update vendor_claims v set created_at = (c.month + interval '1 month 9 days')::timestamp at time zone 'Europe/Istanbul' + interval '15 hours', due_date = (c.month + interval '1 month 39 days')::date,
       status = case when c.month < date '2026-10-01' or c.month = date '2026-10-01' and pg_temp.h(v.id::text, 100) < 60 then 'offset' when c.month = date '2026-10-01' then 'agreed' else 'open' end,
       closed_by = case when c.month < date '2026-10-01' or c.month = date '2026-10-01' and pg_temp.h(v.id::text, 100) < 60 then pg_temp.w('MI-01') end, closed_at = case when c.month < date '2026-10-01' or c.month = date '2026-10-01' and pg_temp.h(v.id::text, 100) < 60 then (c.month + interval '2 months 3 days')::timestamp at time zone 'Europe/Istanbul' + interval '14 hours' end
  from cp_meter_charges c join who93 w on w.project_id = c.project_id and w.is_new where c.claim_id = v.id and v.created_at > now() - interval '1 hour';
update cp_meter_charges c set created_at = v.created_at from vendor_claims v join who93 w on w.is_new where v.id = c.claim_id and c.project_id = w.project_id and c.created_at <> v.created_at;
alter table vendor_claims enable trigger vendor_claim_guard;

-- ───────────── Subscriptions ─────────────
create temp table s93(k int, name text, supplier text, use_for text, per text, seats int, price numeric, every text, cur text, owner text, renews date, months int, notice int, self boolean, used date, who text, idle int, note text) on commit drop;
insert into s93 values
  (1, 'Ofis ve e-posta paketi', 'Yelkovan Yazılım Demo', 'E-posta, yazı, tablo ve dosya paylaşımı', 'seat', 540, 11.70, 'month', 'USD', 'BT-MD', date '2027-03-01', 12, 30, true, date '2026-12-08', '.', 5, null),
  (2, 'Çizim programı', 'Gökkuzgun Yazılım Demo', 'Mimari ve statik çizimler', 'seat', 78, 1690, 'year', 'EUR', 'BT-01', date '2027-01-18', 12, 45, true, date '2026-12-08', '^Tasarım', 19, 'Fiyat, üç yıllık sözleşmenin ikinci yılı.'),
  (3, 'Bina modelleme programı', 'Gökkuzgun Yazılım Demo', 'Üç boyutlu model ve çakışma kontrolü', 'seat', 34, 2950, 'year', 'EUR', 'BT-01', date '2027-02-10', 12, 30, true, date '2026-12-08', '^Tasarım (Mühendisi|Şefi|Müdürü)', 26, null),
  (4, 'Planlama programı', 'Kerteriz Yazılım Demo', 'İş programları', 'seat', 52, 1450, 'year', 'USD', 'BT-02', date '2027-01-31', 12, 21, true, date '2026-12-08', '^Planlama', 9, null),
  (5, 'PDF inceleme ve işaretleme', 'Yelkovan Yazılım Demo', 'Çizim ve belge üzerine not', 'seat', 150, 240, 'year', 'USD', 'BT-02', date '2027-06-15', 12, 30, true, date '2026-12-08', '^(Tasarım|Kalite|Teklif|Satın Alma Mühendisi)', 14, null),
  (6, 'Metraj ve keşif programı', 'Kerteriz Yazılım Demo', 'İhale metrajı ve birim fiyat', 'seat', 26, 980, 'year', 'EUR', 'BT-01', date '2027-02-20', 12, 30, true, date '2026-12-08', '^Teklif', 22, null),
  (7, 'Görüntülü toplantı', 'Yelkovan Yazılım Demo', 'Şantiyelerle toplantı', 'whole', null, 650, 'month', 'USD', 'BT-MD', date '2027-08-01', 12, 30, true, null, null, 0, null),
  (8, 'Bulut yedekleme', 'Poyraz Bulut Demo', 'Sunucuların ve belgelerin yedeği', 'whole', null, 1240, 'month', 'EUR', 'BT-MD', date '2027-09-01', 24, 60, true, null, null, 0, null),
  (9, 'Uzaktan destek', 'Poyraz Bulut Demo', 'Şantiyedeki bilgisayarlara uzaktan yardım', 'whole', null, 2400, 'year', 'EUR', 'BT-02', date '2027-05-12', 12, 30, true, null, null, 0, null),
  (10, 'Şifre kasası', 'Kerteriz Yazılım Demo', 'Ortak hesapların şifreleri', 'seat', 90, 48, 'year', 'USD', 'BT-MD', date '2027-04-20', 12, 14, true, date '2026-12-08', '^(Bilgi Teknolojileri|Muhasebe|Direktör|Genel Müdür Yardımcısı)', 8, null),
  (11, 'Drone harita işleme', 'Gökkuzgun Yazılım Demo', 'Şantiye fotoğraflarından harita ve hacim', 'seat', 6, 3100, 'year', 'USD', 'BT-01', date '2027-01-12', 12, 0, false, date '2026-12-08', '^Planlama Mühendisi', 0, 'Kendiliğinden yenilenmiyor, yeniden satın almak gerekiyor.'),
  (12, 'Yapı analiz programı', 'Kerteriz Yazılım Demo', 'Statik hesaplar', 'seat', 22, 3600, 'year', 'EUR', 'BT-01', date '2027-11-30', 12, 60, true, date '2026-12-08', '^Tasarım (Mühendisi|Şefi)', 31, null);
insert into it_subs(id, org_id, name, supplier, use_for, per, seats, price, every, currency, owner_id, renews_on, months, notice_days, self_renews, used_on, note, created_by, created_at)
select pg_temp.i('sub:'||s.k), pg_temp.o(), s.name, s.supplier, s.use_for, s.per, s.seats, s.price, s.every, s.cur, pg_temp.w(s.owner), s.renews, s.months, s.notice, s.self, s.used, s.note, pg_temp.w('BT-MD'), timestamptz '2026-01-12 10:30+03' from s93 s
on conflict do nothing;
-- the seats: by job title in the head office; some of the people who left since the summer still hold theirs
insert into it_sub_people(id, org_id, sub_id, employee_id, since, last_used)
select pg_temp.i('seat:'||q.k||q.id), pg_temp.o(), pg_temp.i('sub:'||q.k), q.id, q.since,
       case when q.end_date < date '2026-12-24' then greatest(q.since, q.end_date - pg_temp.h(q.id::text||q.k, 9)) when pg_temp.h(q.k||q.id::text||'boş', 100) < q.idle then case when pg_temp.h(q.k||q.id::text||'hiç', 3) > 0 then greatest(q.since, q.used - 75 - pg_temp.h(q.id::text||q.k, 120)) end else greatest(q.since, q.used - pg_temp.h(q.k||q.id::text||'gün', 13)) end
  from (select s.k, s.idle, s.seats, s.used, e.id, e.end_date, greatest(e.start_date, date '2024-01-15' + pg_temp.h(e.id::text||s.k, 420)) as since, row_number() over (partition by s.k order by e.end_date is null or e.end_date >= date '2026-12-24', case when s.k = 1 then 0 else pg_temp.h(e.id::text||s.k||'sıra', 1000) end, e.id) as rn
          from s93 s join hr_employees e on e.org_id = pg_temp.o() and e.project_id is null and coalesce(e.title, '') ~ s.who and e.start_date < date '2026-12-01'
            and (e.end_date is null or e.end_date >= date '2026-12-24' or e.end_date > date '2026-07-01' and pg_temp.h(e.id::text||s.k||'iade', 100) < 70) where s.per = 'seat') q
 where q.rn <= q.seats - q.seats / 30
on conflict do nothing;
insert into it_sub_turns(id, org_id, sub_id, on_day, what, seats, yearly, why, by_user, created_at)
select pg_temp.i('turn:'||t.k||t.on_day), pg_temp.o(), pg_temp.i('sub:'||t.k), t.on_day, t.what, t.seats, t.seats_paid * s.price * case when s.every = 'month' then 12 else 1 end, t.why, case when t.what <> 'self' then pg_temp.w('BT-MD') end, t.on_day + time '05:02'
  from (values (1, date '2025-03-01', 'keep', 520, 520, 'Bütün merkez kullanıyor.'), (1, date '2026-03-01', 'keep', 540, 540, 'Yeni başlayanlar için 20 lisans eklendi.'), (2, date '2026-01-18', 'self', 78, 78, null), (3, date '2026-02-10', 'keep', 34, 34, 'Hastane projesinin modeli sürüyor.'), (4, date '2026-01-31', 'fewer', 52, 52, 'Kapanan iki projenin lisansları bırakıldı.'),
      (5, date '2026-06-15', 'keep', 150, 150, null), (6, date '2026-02-20', 'self', 26, 26, null), (7, date '2026-08-01', 'keep', null, 1, 'Şantiyelerle haftalık toplantılar bununla yapılıyor.'), (9, date '2026-05-12', 'keep', null, 1, null), (10, date '2026-04-20', 'keep', 90, 90, null), (11, date '2026-01-12', 'keep', 6, 6, 'Otoyol ve köprü projeleri için yeniden alındı.'), (12, date '2026-11-30', 'self', 22, 22, null)) t(k, on_day, what, seats, seats_paid, why) join s93 s on s.k = t.k
 where exists (select 1 from it_subs x where x.id = pg_temp.i('sub:'||t.k))
on conflict do nothing;
-- one is decided already
update it_subs set next_step = 'fewer', next_seats = 20, next_why = 'Altı lisans aylardır boş duruyor.', decided_on = date '2026-12-15', decided_by = pg_temp.w('BT-MD') where id = pg_temp.i('sub:6') and next_step is null and renews_on = date '2027-02-20' and decided_on is null;

-- ───────────── The lowest price ─────────────
insert into re_floors(building_id, org_id, share_pct, cost, land, other, sell_pct, margin_pct, month_cost, last_sale, note, updated_by, updated_at)
select b.id, b.org_id, f.share, f.cost, f.land, f.other, f.sell, f.margin, f.month_cost, f.last_sale, f.note, pg_temp.w('GYK-GM'), timestamptz '2026-12-08 11:15+03'
  from (values ('Bahçe Konutları C–D', 17.2, null::numeric, 0, 4500000, 3, 12, 280000, date '2027-09-30', 'Pay, iki bloğun inşaat alanına göre: 17,2. Arsa projenin maliyetinde.'), ('Göksu Evleri', null, 262000000, 48000000, 0, 3, 10, 60000, date '2027-03-31', 'Bitmiş bina: maliyet kesin hesaptan alındı.')) f(name, share, cost, land, other, sell, margin, month_cost, last_sale, note)
    join re_buildings b on b.org_id = pg_temp.o() and b.name = f.name
on conflict do nothing;
commit;
