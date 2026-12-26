-- İmece Holding: the site organisations were only engineers and crafts. A real site of 300-500 people also has its own buyers,
-- logistics and store clerks, cost control, timekeepers, HR and admin, a camp with cooks and cleaners, IT, document control,
-- a technical office, quantity surveyors, commissioning engineers, a workshop, accountants and a workplace doctor.
-- This file adds them to every working site, a mobilisation team to the projects that have not started building yet,
-- (only its office team while the project is still in its tender), and the head-office people of financing, business development and land. Insert only, fixed ids (1a000000-…-0009xxxxxxxx), safe to run twice.
-- Departments follow the job title (org_headcount, 0180).
begin;
create or replace function pg_temp.h(n bigint, salt text) returns int language sql immutable as $$ select (hashtext(salt||n)::bigint & 2147483647)::int $$;
create or replace function pg_temp.pick(a text[], n bigint, salt text) returns text language sql immutable as $$ select a[1+pg_temp.h(n,salt)%array_length(a,1)] $$;

-- Roles of a working site: title, how many on a big site (about 450 people), and how many in a mobilisation team.
create temp table role(title text, big int, mob int, worker boolean) on commit drop;
insert into role values
 ('Satın Alma Uzmanı',2,1,false),('Satın Alma Şefi',1,0,false),('Lojistik Uzmanı',2,0,false),('Ambar Memuru',2,1,false),
 ('Maliyet Kontrol Mühendisi',2,1,false),('Puantaj Memuru',3,1,false),('İnsan Kaynakları Uzmanı',1,0,false),('İdari İşler Memuru',2,1,false),
 ('Kamp Sorumlusu',1,1,false),('Aşçı',4,1,true),('Yemekhane İşçisi',4,1,true),('Temizlik Görevlisi',4,1,true),
 ('Bilgi Teknolojileri Uzmanı',1,0,false),('Doküman Kontrol Uzmanı',2,1,false),('Teknik Ofis Mühendisi',4,3,false),('Tasarım Mühendisi',1,1,false),
 ('Hakediş Mühendisi',2,1,false),('Metraj Mühendisi',2,1,false),('Devreye Alma Mühendisi',2,0,false),('Atölye Şefi',1,0,false),('Atölye Ustası',6,0,true),
 ('Muhasebe Uzmanı',2,1,false),('İşyeri Hekimi',1,0,false),
 -- only in a mobilisation team: the first people on a new site
 ('Proje Müdürü',0,1,false),('Şantiye Şefi',0,1,false),('Saha Mühendisi',0,4,false),('Planlama Mühendisi',0,1,false),('Kalite Mühendisi',0,1,false),
 ('İSG Uzmanı',0,1,false),('Harita Teknikeri',0,2,false),('Depo Sorumlusu',0,1,false),('Formen',0,2,true),('Düz İşçi',0,18,true),('Operatör',0,4,true),('Şoför',0,3,true);

-- Which kind of team each project gets: a working site (people on the timesheet) or a mobilisation team (active, nobody yet).
create temp table site on commit drop as
select p.id, p.job_no, coalesce(p.unit_id, 'a0000000-0000-4000-8000-000000000002'::uuid) as unit_id, p.country, p.org_id,
       exists (select 1 from fin_prime_contracts pc where pc.project_id = p.id) as signed,
       case when exists (select 1 from hr_employees e where e.project_id = p.id and (e.end_date is null or e.end_date >= current_date)) then 'big' else 'mob' end as kind,
       -- power plants need more commissioning engineers and a bigger workshop
       case when p.name ~* '(santral|rafineri|power|refinery)' then 3 else 1 end as plant
from projects p where p.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and p.is_active;

create temp table e on commit drop as
select row_number() over (order by s.job_no, r.title, k) + 900000 as n, s.id as project_id, s.unit_id, s.country, s.job_no, r.title, r.worker
from site s join role r on (case s.kind when 'big' then r.big * case when r.title ~ '(Devreye Alma|Atölye Ustası)' then s.plant else 1 end else r.mob end) > 0
  -- a project still in its tender has an office team, nobody on the ground yet
  and (s.kind = 'big' or s.signed or not r.worker)
cross join lateral generate_series(1, case s.kind when 'big' then r.big * case when r.title ~ '(Devreye Alma|Atölye Ustası)' then s.plant else 1 end else r.mob end) k;

-- Head office: financing, business development and land had nobody.
insert into e(n, project_id, unit_id, country, job_no, title, worker)
select 990000 + row_number() over (), null, ('a0000000-0000-4000-8000-'||lpad(u::text,12,'0'))::uuid, 'TR', null, t, false
from (values ('Finansman Müdürü',14),('Finansman Uzmanı',14),('Finansman Uzmanı',14),('Hazine Uzmanı',14),
             ('İş Geliştirme Müdürü',22),('İş Geliştirme Uzmanı',22),('İş Geliştirme Uzmanı',22),('Ortaklıklar Uzmanı',22),
             ('Kamulaştırma Uzmanı',21),('Kamulaştırma Uzmanı',21),('Arsa ve Komşuluk Uzmanı',21)) v(t, u);

insert into hr_employees(id, org_id, unit_id, project_id, reg_no, first_name, last_name, title, start_date, note, annual_leave_days)
select ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', unit_id, project_id, 'AH-'||n,
 case when country = 'RU' and pg_temp.h(n,'loc')%100 < 50 then pg_temp.pick('{Ivan,Sergey,Dmitry,Alexey,Andrey,Pavel,Nikolay,Rustam,Marat,Olga,Elena,Anna,Irina}',n,'fn')
      when country = 'IQ' and pg_temp.h(n,'loc')%100 < 50 then pg_temp.pick('{Ahmed,Mohammed,Ali,Hussein,Haider,Karrar,Mustafa,Omar,Yasir,Zainab,Noor,Sara}',n,'fn')
      when country = 'DE' and pg_temp.h(n,'loc')%100 < 40 then pg_temp.pick('{Lukas,Jonas,Felix,Paul,Tim,Jan,David,Anna,Lena,Julia,Laura,Marie}',n,'fn')
      else pg_temp.pick('{Ahmet,Mehmet,Mustafa,Ali,Hüseyin,Hasan,İbrahim,Osman,Murat,Emre,Burak,Serkan,Onur,Kerem,Volkan,Tolga,Cem,Barış,Deniz,Yusuf,Ayşe,Fatma,Zeynep,Elif,Merve,Selin,Esra,Gamze,Derya,Büşra,Ceren,Halil,Recep,Ramazan,Sinan,Gökhan}',n,'fn') end,
 case when country = 'RU' and pg_temp.h(n,'loc')%100 < 50 then pg_temp.pick('{Ivanov,Smirnov,Kuznetsov,Popov,Sokolov,Lebedev,Morozov,Volkov,Zakharov,Nurmuhametov}',n,'ln')
      when country = 'IQ' and pg_temp.h(n,'loc')%100 < 50 then pg_temp.pick('{Al-Basri,Al-Mosuli,Hassan,Kadhim,Jabbar,Abbas,Salman,Kareem,Jasim,Naji}',n,'ln')
      when country = 'DE' and pg_temp.h(n,'loc')%100 < 40 then pg_temp.pick('{Müller,Schmidt,Schneider,Fischer,Weber,Becker,Wagner,Hoffmann,Koch,Richter}',n,'ln')
      else pg_temp.pick('{Yılmaz,Kaya,Demir,Şahin,Çelik,Yıldız,Yıldırım,Öztürk,Aydın,Özdemir,Arslan,Doğan,Kılıç,Aslan,Çetin,Kara,Koç,Kurt,Özkan,Şimşek,Polat,Korkmaz,Erdoğan,Güneş,Aksoy,Taş,Bulut,Keskin,Turan,Ünal,Akın,Duman,Tekin,Uçar}',n,'ln') end,
 title, date '2026-12-01' - (pg_temp.h(n,'sd') % 420), case when job_no is null then 'Merkez, İstanbul' else 'Proje '||job_no end, 14
from e on conflict do nothing;

insert into hr_employee_pay(id, org_id, employee_id, valid_from, wage_kind, wage, note, created_by)
select ('1a000000-0000-4000-8000-'||lpad((n*10+7)::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 date '2026-12-01' - (pg_temp.h(n,'sd') % 420), 'gross',
 round((case when title ~ 'Müdür' then 165000 when title ~ 'Şef|Hekim' then 110000 when title ~ 'Mühendis' then 85000
   when title ~ 'Uzman|Sorumlu|Memur|Formen' then 62000 when title ~ 'Usta|Operatör|Aşçı' then 48000 else 38000 end + (pg_temp.h(n,'w')%40)*250) / 50) * 50,
 'İşe giriş ücreti (demo)', (select user_id from hr_employees where position_code = 'IK-MD' limit 1)
from e on conflict do nothing;
commit;
