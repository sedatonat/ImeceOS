-- Property (0146): an office building, a warehouse park, a finished housing block and two blocks still being built (taken from the client as payment in kind).
-- 161 units, about a hundred sales with their payment plans, thirteen leases; the three tenants that accounting already invoices are linked to those invoices.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Run after 70; running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('b'||substr(md5('re71:'||k),2))::uuid $$;
create function pg_temp.h(k text, m int) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,6))::bit(24)::int % m $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.fi(n text) returns uuid language sql stable as $$ select id from vendors where name = n and org_id = pg_temp.o() order by created_at limit 1 $$;
create function pg_temp.day() returns date language sql immutable as $$ select date '2026-12-24' $$;
create function pg_temp.nm(k text) returns text language sql immutable as $$
  select (array['Aylin','Baran','Ceyda','Doruk','Elif','Fırat','Gülce','Hazal','İlkay','Kerem','Lara','Mert','Nil','Oya','Polat','Rüya','Sarp','Tuna','Umut','Vildan','Yaman','Zehra','Selin','Burcu','Cemre','Deniz','Eren','Feride','Görkem','Handan'])[1 + pg_temp.h('ad:'||k, 30)]
    || ' ' || (array['Akdere','Bozdağlı','Cevizci','Durusu','Elmalı','Fındıklı','Göğebakan','Harmancı','Irmaklı','Kavaklı','Limoncu','Meriçli','Narlı','Ovalı','Pınarbaşlı','Rüzgârlı','Söğütlü','Taşpınar','Uğurlu','Yaylacı','Zeytinli','Çamlıbel','Şenköylü','Ünyeli'])[1 + pg_temp.h('soy:'||k, 24)] $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id = pg_temp.w('GYK-GM')
 where a.org_id = pg_temp.o() and a.code = 'property_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);
-- From 1 January 2027 on, payments entered here are written in accounting as well.
update re_settings set books_from = '2027-01-01', cash_account_id = (select id from acc_cash_accounts where org_id = pg_temp.o() and currency = 'TRY' order by name limit 1) where org_id = pg_temp.o() and books_from is null;

-- ───────────── Buildings and units ─────────────
insert into re_buildings(id, org_id, name, kind, place, project_id, occupancy_on, manager_id, note, created_by, created_at)
select pg_temp.i('b:'||b.k), pg_temp.o(), b.name, b.kind, b.place, (select id from projects p where p.org_id = pg_temp.o() and p.job_no = b.job), b.occ::date, pg_temp.w('GYK-GM'), b.note, pg_temp.w('GYK-GM'), timestamptz '2025-02-03 09:00+03'
  from (values ('plaza','İmece Plaza','office','Ümraniye, İstanbul',null,'2019-06-14','Holding merkezi 1–3. katlarda; diğer katlar kiralık.'),('depo','Dudullu Depo','warehouse','Dudullu, İstanbul',null,'2016-04-02',null),
    ('goksu','Göksu Evleri','housing','Kartal, İstanbul',null,'2025-05-20',null),('bahce','Bahçe Konutları C–D','housing','Çekmeköy, İstanbul','20001',null,'Hakediş karşılığı alınan 96 daire.')) b(k,name,kind,place,job,occ,note)
on conflict do nothing;
insert into re_units(id, org_id, building_id, block, floor, code, kind, gross_m2, net_m2, offer, list_rent, free_since, note)
select pg_temp.i('u:'||u.b||u.code), pg_temp.o(), pg_temp.i('b:'||u.b), '', u.f, u.code, u.kind, u.g, u.n, u.offer, u.rent, u.free::date, u.note
  from (values ('plaza',0,'Z-01','shop',380,340,'rent',455000,null,null),('plaza',0,'Z-02','shop',210,185,'rent',255000,'2026-10-01','Vitrin camı değişti, boya yapıldı.'),
    ('plaza',1,'101','office',1150,980,'none',null,null,'İnşaat ve Altyapı şirketleri'),('plaza',2,'201','office',1150,980,'none',null,null,'Mali İşler, Satın Alma, Hukuk'),('plaza',3,'301','office',1150,980,'none',null,null,'Yönetim'),
    ('plaza',4,'401','office',560,470,'rent',425000,null,null),('plaza',4,'402','office',560,470,'rent',425000,null,null),('plaza',5,'501','office',1150,980,'rent',905000,null,null),('plaza',6,'601','office',560,470,'rent',430000,null,null),
    ('plaza',6,'602','office',560,470,'rent',430000,'2026-09-16',null),('plaza',7,'701','office',1150,980,'rent',915000,null,null),('plaza',8,'801','office',1150,980,'rent',930000,'2026-08-15','Asma tavanı yenilendi.'),
    ('depo',0,'D-1','warehouse',2900,2800,'rent',655000,null,null),('depo',0,'D-2','warehouse',1800,1740,'rent',405000,null,null),('depo',0,'D-3','warehouse',1800,1740,'none',null,null,'Makina Ekipman deposu'),('depo',0,'D-4','warehouse',1200,1150,'rent',270000,'2026-09-15',null),('depo',0,'D-5','warehouse',950,910,'rent',215000,null,null))
    u(b,f,code,kind,g,n,offer,rent,free,note) on conflict do nothing;
insert into re_units(id, org_id, building_id, block, floor, code, kind, layout, gross_m2, net_m2, offer, list_price, free_since)
select pg_temp.i('u:'||b.k||bl||((f - 1) * 4 + x.i)), pg_temp.o(), pg_temp.i('b:'||b.k), bl, f, ((f - 1) * 4 + x.i)::text, 'flat', x.lay, x.g, x.n, 'sale', round(x.price * (1 + b.up * (f - 1)), -4), b.since::date
  from (values ('goksu', array['A','B'], 6, 0.012, '2025-03-01'),('bahce', array['C','D'], 12, 0.01, '2025-06-01')) b(k, blocks, floors, up, since), unnest(b.blocks) bl, generate_series(1, b.floors) f,
    lateral (select * from (values ('goksu',1,'2+1',95,78,8200000),('goksu',2,'2+1',98,80,8450000),('goksu',3,'3+1',132,108,11400000),('goksu',4,'3+1',135,111,11650000),('bahce',1,'1+1',64,50,5100000),('bahce',2,'2+1',98,79,7600000),('bahce',3,'3+1',134,109,10300000),('bahce',4,'4+1',172,141,13400000)) v(k,i,lay,g,n,price) where v.k = b.k) x
on conflict do nothing;

-- ───────────── Sales ─────────────
create temp table pick on commit drop as
  select u.id, b.k, u.list_price as list, row_number() over (partition by b.k order by md5('sira:'||u.id)) as r from re_units u join (values ('goksu'),('bahce')) b(k) on u.building_id = pg_temp.i('b:'||b.k);
update re_units u set offer = 'rent', list_price = null, list_rent = round(p.list * 0.0052, -3) from pick p where p.id = u.id and p.k = 'goksu' and p.r <= 4 and u.offer = 'sale';
create temp table sale on commit drop as
  select pg_temp.i('d:'||x.id) as id, x.id as unit_id, x.k, x.r, x.signed, x.list_amount, round(x.list_amount * (1 - case when x.r in (21, 37) and x.k = 'bahce' then 7.5 else pg_temp.h('ind:'||x.id, 6) end / 100), -4) as amount, x.plan,
      case when x.plan = 'offset' then case when x.r = 45 then 'Fırat Tesisat' else 'Dicle Betonarme' end end as firm,
      0 as late
    from (select p.*, d.signed, round(p.list * (0.72 + 0.28 * (d.signed - date '2025-03-10') / 654.0), -4) as list_amount,
            case when p.k = 'bahce' and p.r in (40, 45, 50) then 'offset' when p.k = 'bahce' then case when h < 45 then 'long' when h < 70 then 'year' when h < 90 then 'steps' else 'cash' end else case when h < 45 then 'loan' when h < 68 then 'cash' else 'year' end end as plan
          from pick p cross join lateral (select case p.k when 'goksu' then date '2025-03-10' + ((p.r - 8) * 15.3)::int else date '2025-06-12' + ((p.r - 1) * 9.6)::int end + pg_temp.h('gun:'||p.id, 7) as signed, pg_temp.h('plan:'||p.id, 100) as h) d
         where p.k = 'goksu' and p.r > 7 or p.k = 'bahce' and p.r <= 58) x;
create temp table due(id uuid, deal uuid, kind text, due_on date, amount numeric) on commit drop;
insert into due(deal, kind, due_on, amount)
  select s.id, x.kind, x.due_on, round(s.amount * x.share, -3) from sale s cross join lateral (
    select 'down' as kind, s.signed as due_on, case s.plan when 'long' then 0.30 when 'year' then 0.40 when 'steps' then 0.50 when 'offset' then 0.25 when 'loan' then 0.30 else 0.30 end as share
    union all select 'loan', s.signed + 25 + pg_temp.h('kredi:'||s.id, 16), 0.70 where s.plan = 'loan'
    union all select 'other', s.signed + 30, 0.70 where s.plan = 'cash'
    union all select 'instalment', (s.signed + make_interval(months => m))::date, 0.60 / t.n from (select least(20, (extract(year from age(date '2027-08-31', s.signed)) * 12 + extract(month from age(date '2027-08-31', s.signed)))::int) as n) t, generate_series(1, t.n) m where s.plan = 'long'
    union all select 'delivery', date '2027-09-30', 0.10 where s.plan in ('long', 'steps')
    union all select 'instalment', (s.signed + make_interval(months => m))::date, 0.60 / 12 from generate_series(1, 12) m where s.plan = 'year'
    union all select 'interim', (s.signed + make_interval(months => m * 6))::date, 0.20 from generate_series(1, 2) m where s.plan = 'steps'
    union all select 'instalment', (s.signed + make_interval(months => m))::date, 0.075 from generate_series(1, 10) m where s.plan = 'offset') x;
update due d set amount = d.amount + s.amount - t.total from sale s, (select deal, sum(amount) as total, max(due_on) as last from due group by 1) t where t.deal = d.deal and s.id = d.deal and d.due_on = t.last;
update due set id = pg_temp.i('q:'||deal||due_on||kind);
-- Six buyers are behind with one, two or three monthly payments.
update sale s set late = (array[1, 1, 1, 2, 2, 3])[x.n] from (select s.id, row_number() over (order by md5('gecik:'||s.id)) as n from sale s where s.plan in ('long', 'year') and s.k = 'bahce'
  and (select count(*) from due d where d.deal = s.id and d.kind = 'instalment' and d.due_on between date '2026-09-20' and pg_temp.day() - 1) >= 3) x where x.id = s.id and x.n <= 6;
create temp table num on commit drop as
  select id, 'SZ-' || lpad(row_number() over (order by signed, id)::text, 4, '0') as number from (select id, signed from sale union all select pg_temp.i('x:1'), date '2026-03-06' union all select pg_temp.i('x:2'), date '2026-04-20') a;
insert into re_deals(id, org_id, unit_id, kind, number, person, phone, vendor_id, signed_on, amount, currency, seller_id, note, list_amount, allowed_by, prepaid, promised_on, handed_on, deed_on, created_by, created_at)
select s.id, pg_temp.o(), s.unit_id, 'sale', n.number, coalesce(s.firm, pg_temp.nm(s.id::text)), case when s.firm is null then '0500 000 ' || lpad(pg_temp.h('tel:'||s.id, 10000)::text, 4, '0') end, pg_temp.fi(s.firm), s.signed, s.amount, 'TRY', pg_temp.w('GYK-GM'),
    case when s.k = 'bahce' and s.r in (21, 37) then 'İki daire birlikte alındı, genel müdürlük onayıyla.' end, s.list_amount, case when s.k = 'bahce' and s.r in (21, 37) then pg_temp.w('GYK-GM') end, s.k = 'bahce' or s.signed < date '2025-05-20',
    case when s.k = 'bahce' then date '2027-09-30' when s.signed < date '2025-05-20' then date '2025-06-15' end, case when s.k = 'goksu' and greatest(s.signed + 20, date '2025-06-02') <= pg_temp.day() then greatest(s.signed + 20, date '2025-06-02') end,
    case when s.k = 'goksu' and t.last <= pg_temp.day() - 12 and s.r not in (12, 19, 27) then greatest(t.last + 4, date '2025-06-10') end, pg_temp.w('GYK-GM'), s.signed::timestamp at time zone 'Europe/Istanbul' + interval '10 hours'
  from sale s join num n on n.id = s.id join (select deal, max(due_on) as last from due group by 1) t on t.deal = s.id on conflict do nothing;
insert into vendor_claims(id, org_id, vendor_id, kind, amount, currency, status, due_date, owner, notes, created_at, closed_by, closed_at)
select pg_temp.i('c:'||d.id), pg_temp.o(), pg_temp.fi(s.firm), 'property', d.amount, 'TRY', case when d.due_on < date '2026-12-01' then 'offset' else 'open' end, d.due_on, pg_temp.w('GYK-GM'), n.number || ' · ' || to_char(d.due_on, 'DD.MM.YYYY'), (d.due_on - 6)::timestamp at time zone 'Europe/Istanbul' + interval '9 hours',
    case when d.due_on < date '2026-12-01' then pg_temp.w('MI-01') end, case when d.due_on < date '2026-12-01' then (d.due_on + 9)::timestamp at time zone 'Europe/Istanbul' + interval '15 hours' end
  from due d join sale s on s.id = d.deal join num n on n.id = s.id where s.plan = 'offset' and d.kind = 'instalment' and d.due_on <= date '2026-12-31' and exists (select 1 from re_deals x where x.id = s.id) on conflict do nothing;
insert into re_dues(id, org_id, deal_id, kind, due_on, amount, claim_id)
select d.id, pg_temp.o(), d.deal, d.kind, d.due_on, d.amount, c.id from due d join re_deals x on x.id = d.deal left join vendor_claims c on c.id = pg_temp.i('c:'||d.id) on conflict do nothing;
insert into re_receipts(id, org_id, deal_id, received_on, amount, method, claim_id, created_by, created_at)
select pg_temp.i('r:'||d.id), pg_temp.o(), d.deal, t.d, d.amount, case when c.id is not null then 'offset' when d.kind = 'loan' then 'loan' when pg_temp.h('yol:'||d.id, 100) < 6 then 'cheque' when pg_temp.h('yol:'||d.id, 100) < 11 then 'card' else 'transfer' end, c.id, pg_temp.w('GYK-GM'), t.d::timestamp at time zone 'Europe/Istanbul' + interval '14 hours'
  from (select d.*, row_number() over (partition by d.deal order by d.due_on desc) as back from due d where d.due_on <= pg_temp.day() - 1) d join sale s on s.id = d.deal left join vendor_claims c on c.id = pg_temp.i('c:'||d.id)
    cross join lateral (select case when c.id is not null then (c.closed_at at time zone 'Europe/Istanbul')::date else least(d.due_on + pg_temp.h('gec:'||d.id, 5), pg_temp.day()) end as d) t
 where d.back > s.late and (c.id is null or c.status = 'offset') on conflict do nothing;
-- Two buyers who gave up: one within fourteen days, one after five months (a part of the price is kept; the rest goes back within 180 days).
insert into re_deals(id, org_id, unit_id, kind, number, person, phone, signed_on, amount, seller_id, list_amount, prepaid, promised_on, status, closed_on, close_reason, refund, refund_by, refunded_on, created_by, created_at)
select pg_temp.i('x:'||c.n), pg_temp.o(), p.id, 'sale', n.number, pg_temp.nm('vaz'||c.n), '0500 000 ' || lpad(pg_temp.h('vaz'||c.n, 10000)::text, 4, '0'), c.signed::date, round(p.list * c.f, -4), pg_temp.w('GYK-GM'), round(p.list * c.f, -4), true, date '2027-09-30', 'cancelled', c.off::date, c.why,
    round(p.list * c.f, -4) * 0.30 - round(p.list * c.f, -4) * c.keep, c.by::date, c.paid::date, pg_temp.w('GYK-GM'), c.signed::timestamp at time zone 'Europe/Istanbul' + interval '10 hours'
  from (values (1,63,'2026-03-06','2026-03-15','Cayma süresi içinde vazgeçti',0,'2026-03-29','2026-03-24',0.88),(2,64,'2026-04-20','2026-10-12','İş için yurt dışına taşınıyor',0.04,'2027-04-10',null,0.90)) c(n,r,signed,off,why,keep,by,paid,f)
    join pick p on p.k = 'bahce' and p.r = c.r join num n on n.id = pg_temp.i('x:'||c.n) on conflict do nothing;
insert into re_receipts(id, org_id, deal_id, received_on, amount, method, created_by, created_at)
select pg_temp.i('xr:'||d.id), pg_temp.o(), d.id, d.signed_on, d.amount * 0.30, 'transfer', pg_temp.w('GYK-GM'), d.created_at from re_deals d where d.id in (pg_temp.i('x:1'), pg_temp.i('x:2')) on conflict do nothing;
insert into re_holds(id, org_id, unit_id, person, phone, until_on, note, created_by, created_at)
select pg_temp.i('h:'||p.id), pg_temp.o(), p.id, pg_temp.nm('ayir'||p.id), '0500 000 ' || lpad(pg_temp.h('ayir'||p.id, 10000)::text, 4, '0'), v.until::date, v.note, pg_temp.w('GYK-GM'), (v.until::date - 7)::timestamp at time zone 'Europe/Istanbul' + interval '16 hours'
  from (values ('bahce',59,'2026-12-22','Kredi ön onayını bekliyor'),('bahce',60,'2026-12-26',null),('bahce',61,'2026-12-29','Eşiyle birlikte cumartesi gelecek'),('bahce',62,'2027-01-02',null),('goksu',5,'2026-12-28','Oturduğu evi satıyor')) v(k,r,until,note) join pick p on p.k = v.k and p.r = v.r
 where not exists (select 1 from re_holds h where h.unit_id = p.id) on conflict do nothing;
insert into re_calls(id, org_id, deal_id, called_on, promise_on, note, created_by, created_at)
select pg_temp.i('call:'||s.id||v.on), pg_temp.o(), s.id, v.on::date, v.promise::date, v.note, pg_temp.w('GYK-GM'), v.on::timestamp at time zone 'Europe/Istanbul' + interval '11 hours'
  from (values (2,1,'2026-12-10',null,'Telefonu açmadı, mesaj bırakıldı'),(2,1,'2026-12-17','2026-12-28','Arabasını satınca ikisini birden ödeyecek'),(3,1,'2026-11-24','2026-12-05','Ay başında öder'),(3,1,'2026-12-09','2026-12-20','Kardeşi ödeyecek'),(1,1,'2026-12-21','2026-12-31','Maaşı ay sonunda yatıyor')) v(late,n,"on",promise,note)
    join (select s.id, s.late, row_number() over (partition by s.late order by s.id) as n from sale s where s.late > 0) s on s.late = v.late and s.n = v.n on conflict do nothing;

-- ───────────── Leases ─────────────
create temp table lease(k text, b text, code text, person text, starts date, ends date, rent numeric, old numeric, raised date, vat numeric, pay int, dep numeric, dep_by text, raise text, notice date, leaves date, late int, status text, closed date, why text, back numeric, back_by date, back_on date, note text) on commit drop;
insert into lease values
  ('lale','plaza','501','Lale Ofis Hizmetleri','2021-01-01','2028-12-31',850000,586200,'2026-01-01',20,15,2550000,'letter','cpi',null,null,0,'active',null,null,null,null,null,'Beşinci yıl doldu, kira emsale göre yenilendi.'),
  ('poyraz','plaza','Z-01','Poyraz Perakende','2021-01-01','2027-12-31',420000,289700,'2026-01-01',20,15,840000,'letter','cpi',null,null,0,'active',null,null,null,null,null,'Beşinci yıl doldu, kira emsale göre yenilendi.'),
  ('mavi','depo','D-1','Mavi Depoculuk','2021-01-01','2026-12-31',610000,420700,'2026-01-01',20,15,1220000,'cash','cpi',null,null,4,'active',null,null,null,null,null,'Beşinci yıl doldu, kira emsale göre yenilendi.'),
  ('pusula','plaza','401','Pusula Ofis Danışmanlık','2024-02-01','2027-01-31',372000,278000,'2026-02-01',20,5,1116000,'letter','cpi',null,null,0,'active',null,null,null,null,null,null),
  ('kibrit','plaza','402','Kibrit Yazılım Atölyesi','2025-06-01','2028-05-31',388000,293500,'2026-06-01',20,5,587000,'cash','cpi',null,null,0,'active',null,null,null,null,null,null),
  ('cetvel','plaza','601','Cetvel Mimarlık Ofisi','2026-03-01','2029-02-28',398000,398000,null,20,5,796000,'cash','cpi',null,null,1,'active',null,null,null,null,null,null),
  ('fener','plaza','701','Fener Sigorta Aracılık','2023-09-01','2027-08-31',790000,600000,'2026-09-01',20,5,1800000,'letter','cpi','2026-11-20','2027-02-28',0,'active',null,null,null,null,null,null),
  ('durak','depo','D-2','Paket Durağı Lojistik','2025-01-15','2028-01-14',372000,276000,'2026-01-15',20,15,552000,'cash','cpi',null,null,0,'active',null,null,null,null,null,null),
  ('karton','depo','D-5','Karton Kule Ambalaj','2024-03-01','2027-02-28',205000,154000,'2026-03-01',20,5,308000,'cash','cpi',null,null,0,'active',null,null,null,null,null,null),
  ('ev1','goksu','1',null,'2025-08-01','2027-07-31',58000,44000,'2026-08-01',0,1,88000,'cash','cpi',null,null,0,'active',null,null,null,null,null,null),
  ('ev2','goksu','2',null,'2025-10-15','2027-10-14',46500,35500,'2026-10-15',0,15,71000,'cash','cpi',null,null,2,'active',null,null,null,null,null,null),
  ('ev3','goksu','3',null,'2026-01-10','2027-01-09',52000,52000,null,0,10,104000,'cash','cpi',null,null,0,'active',null,null,null,null,null,null),
  ('ev4','goksu','4',null,'2026-06-15','2027-06-14',61000,61000,null,0,15,122000,'cash','fixed',null,null,0,'active',null,null,null,null,null,null),
  ('mor','plaza','Z-02','Mor Defter Kırtasiye','2023-10-01','2026-09-30',212000,161000,'2025-10-01',20,5,322000,'cash','cpi','2026-07-06','2026-09-30',0,'ended','2026-09-30','Mağazasını kapattı',322000,'2026-10-30',null,null),
  ('teker','depo','D-4','Üç Tekerlek Dağıtım','2024-09-15','2026-09-14',198000,152000,'2025-09-15',20,15,304000,'cash','cpi','2026-06-01','2026-09-14',0,'ended','2026-09-14','Daha büyük depoya taşındı',304000,'2026-10-14','2026-10-02',null);
insert into re_deals(id, org_id, unit_id, kind, number, person, phone, party_id, signed_on, amount, currency, vat_pct, seller_id, note, list_amount, start_on, end_on, pay_day, deposit, deposit_by, raise_by, raise_pct, raised_on, notice_on, leave_on, status, closed_on, close_reason, refund, refund_by, refunded_on, created_by, created_at)
select pg_temp.i('l:'||l.k), pg_temp.o(), u.id, 'lease', 'KR-' || lpad(row_number() over (order by l.starts, l.k)::text, 4, '0'), coalesce(l.person, pg_temp.nm('kira'||l.k)), '0500 000 ' || lpad(pg_temp.h('kira'||l.k, 10000)::text, 4, '0'), (select p.id from acc_parties p where p.org_id = pg_temp.o() and p.name = l.person limit 1),
    l.starts, l.rent, 'TRY', l.vat, pg_temp.w('GYK-GM'), l.note, u.list_rent, l.starts, l.ends, l.pay, l.dep, l.dep_by, l.raise, case when l.raise = 'fixed' then 25 end, l.raised, l.notice, l.leaves, l.status, l.closed, l.why, l.back, l.back_by, l.back_on, pg_temp.w('GYK-GM'), greatest(l.starts, date '2025-02-03')::timestamp at time zone 'Europe/Istanbul' + interval '10 hours'
  from lease l join lateral (select u.id, u.list_rent from re_units u where l.b <> 'goksu' and u.id = pg_temp.i('u:'||l.b||l.code) or l.b = 'goksu' and u.id = (select p.id from pick p where p.k = 'goksu' and p.r::text = l.code)) u on true on conflict do nothing;
insert into re_rent_steps(id, org_id, deal_id, from_on, old_amount, amount, cap, note, created_by, created_at)
select pg_temp.i('s:'||l.k), pg_temp.o(), pg_temp.i('l:'||l.k), l.raised, l.old, l.rent, r.pct, l.note, pg_temp.w('GYK-GM'), (l.raised - 9)::timestamp at time zone 'Europe/Istanbul' + interval '10 hours'
  from lease l left join re_rates r on r.org_id = pg_temp.o() and r.country = 'TR' and r.month = date_trunc('month', l.raised)::date where l.raised is not null on conflict do nothing;
insert into re_dues(id, org_id, deal_id, kind, due_on, amount) select pg_temp.i('dep:'||l.k), pg_temp.o(), pg_temp.i('l:'||l.k), 'deposit', l.starts, l.dep from lease l where l.dep_by = 'cash' and l.status = 'active' on conflict do nothing;
insert into re_receipts(id, org_id, deal_id, received_on, amount, created_by, created_at) select pg_temp.i('depr:'||l.k), pg_temp.o(), pg_temp.i('l:'||l.k), l.starts, l.dep, pg_temp.w('GYK-GM'), greatest(l.starts, date '2025-02-03')::timestamp at time zone 'Europe/Istanbul' + interval '11 hours' from lease l where l.dep_by = 'cash' on conflict do nothing;
insert into re_dues(id, org_id, deal_id, kind, due_on, period, amount, invoice_id)
select pg_temp.i('m:'||l.k||m.m), pg_temp.o(), pg_temp.i('l:'||l.k), 'rent', greatest(m.m::date + l.pay - 1, l.starts), m.m::date, round(case when m.m::date + l.pay - 1 < l.raised then l.old else l.rent end * (1 + l.vat / 100), 2),
    (select s.id from acc_sales_invoices s join acc_parties p on p.id = s.party_id where p.org_id = pg_temp.o() and p.name = l.person and s.invoice_date = m.m::date and s.status <> 'cancelled' limit 1)
  from lease l, lateral (select least(coalesce(l.closed, l.leaves, 'infinity'), l.ends, (coalesce(l.raised, l.starts) + interval '1 year')::date - 1) as last) e, generate_series(date_trunc('month', greatest(l.starts, date '2026-01-01'))::timestamp, e.last::timestamp, interval '1 month') m(m)
 where m.m < date_trunc('month', e.last + 1) on conflict do nothing;
-- What accounting received for the three linked tenants; for the others the rents of 2026.
insert into re_receipts(id, org_id, deal_id, received_on, amount, method, receipt_id, created_by, created_at)
select pg_temp.i('ar:'||r.id), pg_temp.o(), q.deal_id, r.received_on, r.amount, 'transfer', r.id, r.created_by, r.created_at from re_dues q join acc_receipts r on r.sales_invoice_id = q.invoice_id and r.status = 'posted' where q.org_id = pg_temp.o() on conflict do nothing;
insert into re_receipts(id, org_id, deal_id, received_on, amount, method, created_by, created_at)
select pg_temp.i('mr:'||q.id), pg_temp.o(), q.deal_id, t.d, q.amount, 'transfer', pg_temp.w('GYK-GM'), t.d::timestamp at time zone 'Europe/Istanbul' + interval '14 hours'
  from (select q.*, l.late, row_number() over (partition by q.deal_id order by q.due_on desc) as back from re_dues q join lease l on pg_temp.i('l:'||l.k) = q.deal_id where q.kind = 'rent' and q.invoice_id is null and q.due_on <= pg_temp.day() - 1 and l.k not in ('lale', 'poyraz', 'mavi')) q
    cross join lateral (select least(q.due_on + pg_temp.h('gec:'||q.id, 6), pg_temp.day()) as d) t where q.back > q.late on conflict do nothing;
insert into re_calls(id, org_id, deal_id, called_on, promise_on, note, created_by, created_at)
select pg_temp.i('lcall:'||v.k||v.on), pg_temp.o(), pg_temp.i('l:'||v.k), v.on::date, v.promise::date, v.note, pg_temp.w('GYK-GM'), v.on::timestamp at time zone 'Europe/Istanbul' + interval '11 hours'
  from (values ('mavi','2026-10-21','2026-11-10','İki kirayı birlikte ödeyecekler'),('mavi','2026-11-19','2026-12-04','Muhasebe müdürü değişmiş, yeni kişi arayacak'),('mavi','2026-12-14',null,'Sözleşme bu ay bitiyor; borç kapanmadan yenilenmeyeceği söylendi'),('ev2','2026-12-18','2026-12-30','Yeni işe başladı, ay sonunda öder')) v(k,"on",promise,note) on conflict do nothing;
commit;
