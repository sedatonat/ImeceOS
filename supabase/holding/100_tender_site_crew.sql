-- 100: projects still in their tender (no client contract yet) also have people on the ground: a site
-- preparation crew (survey, fencing, access road, camp set-up, soil investigation). Adds workers to every
-- active project that has staff but no workers. Run after 98_fill_empty_departments.sql.
begin;
create or replace function pg_temp.h(n bigint, salt text) returns int language sql immutable as $$ select (hashtext(salt||n)::bigint & 2147483647)::int $$;
create or replace function pg_temp.pick(a text[], n bigint, salt text) returns text language sql immutable as $$ select a[1+pg_temp.h(n,salt)%array_length(a,1)] $$;
create temp table crew on commit drop as
with r(title, k) as (values ('Formen',3),('Düz İşçi',28),('İnşaat Ustası',6),('Operatör',6),('Şoför',4),('Kaynakçı',3),('Elektrik Teknisyeni',2),
                            ('Aşçı',2),('Yemekhane İşçisi',3),('Temizlik Görevlisi',3),('Bekçi',3),('Atölye Ustası',2))
select row_number() over (order by p.job_no, r.title, g) + 970000 as n, p.id as project_id,
       coalesce(p.unit_id, 'a0000000-0000-4000-8000-000000000002'::uuid) as unit_id, p.job_no, r.title
from projects p cross join r cross join lateral generate_series(1, r.k) g
where p.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and p.is_active
  and exists (select 1 from hr_employees e where e.project_id = p.id and (e.end_date is null or e.end_date >= current_date))
  and not exists (select 1 from hr_employees e where e.project_id = p.id and (e.end_date is null or e.end_date >= current_date)
                  and e.title ~* '(usta|işçi|operatör|formen|şoför|kaynakçı|teknisyen)');
insert into hr_employees(id, org_id, unit_id, project_id, reg_no, first_name, last_name, title, start_date, note, annual_leave_days)
select ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', unit_id, project_id, 'AH-'||n,
 pg_temp.pick('{Ahmet,Mehmet,Mustafa,Ali,Hüseyin,Hasan,İbrahim,Osman,Murat,Emre,Yusuf,Halil,Recep,Ramazan,İsmail,Bayram,Kadir,Şükrü,Veli,Erkan,Cengiz,Metin,Orhan,Adem}',n,'fn'),
 pg_temp.pick('{Yılmaz,Kaya,Demir,Şahin,Çelik,Yıldız,Öztürk,Aydın,Arslan,Doğan,Kılıç,Çetin,Koç,Kurt,Polat,Korkmaz,Aksoy,Bulut,Keskin,Turan,Tekin,Uçar,Duman,Akın}',n,'ln'),
 title, date '2026-12-01' - (pg_temp.h(n,'sd') % 120), 'Proje '||job_no||', saha hazırlık ekibi', 14
from crew on conflict do nothing;
insert into hr_employee_pay(id, org_id, employee_id, valid_from, wage_kind, wage, note, created_by)
select ('1a000000-0000-4000-8000-'||lpad((n*10+7)::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 date '2026-12-01' - (pg_temp.h(n,'sd') % 120), 'gross',
 round((case when title ~ 'Formen' then 62000 when title ~ 'Usta|Operatör|Aşçı|Kaynakçı|Teknisyen' then 48000 else 38000 end + (pg_temp.h(n,'w')%40)*250) / 50) * 50,
 'İşe giriş ücreti (demo)', (select user_id from hr_employees where position_code = 'IK-MD' limit 1)
from crew on conflict do nothing;
commit;
