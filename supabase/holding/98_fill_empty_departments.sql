-- 98: no department box of an active project may stay empty. For each project and department that
-- org_headcount() gives no one, add one person with a matching title (a tender-stage project gets its
-- first office team member). Run after 97_site_staff.sql and migration 0180.
begin;
create or replace function pg_temp.h(n bigint, salt text) returns int language sql immutable as $$ select (hashtext(salt||n)::bigint & 2147483647)::int $$;
create or replace function pg_temp.pick(a text[], n bigint, salt text) returns text language sql immutable as $$ select a[1+pg_temp.h(n,salt)%array_length(a,1)] $$;
select set_config('request.jwt.claims', '{"sub":"e646b180-f105-490f-95d4-8504ff78e46f","role":"authenticated"}', true);
create temp table need on commit drop as
with d(dept, title) as (values ('sa','Satın Alma Uzmanı'),('lo','Lojistik Uzmanı'),('wms','Ambar Memuru'),('ka','Kalite Mühendisi'),('ma','Maliyet Kontrol Mühendisi'),
  ('hse','İSG Uzmanı'),('payroll','Puantaj Memuru'),('camp','Kamp Sorumlusu'),('completions','Devreye Alma Mühendisi'),('fabrication','Atölye Şefi'),
  ('equipment','Makine Mühendisi'),('acc','Muhasebe Uzmanı'),('hr','İnsan Kaynakları Uzmanı'),('it','Bilgi Teknolojileri Uzmanı'),('dokuman','Doküman Kontrol Uzmanı'),
  ('design','Teknik Ofis Mühendisi'),('contracts','Hakediş Mühendisi'),('saha','Saha Mühendisi'))
select row_number() over (order by p.job_no, d.dept) + 980000 as n, p.id as project_id, coalesce(p.unit_id, 'a0000000-0000-4000-8000-000000000002'::uuid) as unit_id, p.country, p.job_no, d.title
from projects p cross join d
where p.org_id = '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2' and p.is_active
  and not exists (select 1 from org_headcount() h where h.project_id = p.id and h.dept = d.dept and h.staff + h.worker > 0);
insert into hr_employees(id, org_id, unit_id, project_id, reg_no, first_name, last_name, title, start_date, note, annual_leave_days)
select ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', unit_id, project_id, 'AH-'||n,
 pg_temp.pick('{Ahmet,Mehmet,Mustafa,Ali,Hasan,Murat,Emre,Burak,Serkan,Onur,Kerem,Tolga,Cem,Deniz,Ayşe,Zeynep,Elif,Merve,Selin,Esra,Derya,Ceren}',n,'fn'),
 pg_temp.pick('{Yılmaz,Kaya,Demir,Şahin,Çelik,Yıldız,Öztürk,Aydın,Arslan,Doğan,Kılıç,Çetin,Koç,Kurt,Polat,Korkmaz,Aksoy,Bulut,Keskin,Turan}',n,'ln'),
 title, date '2026-12-01' - (pg_temp.h(n,'sd') % 300), 'Proje '||job_no, 14
from need on conflict do nothing;
insert into hr_employee_pay(id, org_id, employee_id, valid_from, wage_kind, wage, note, created_by)
select ('1a000000-0000-4000-8000-'||lpad((n*10+7)::text,12,'0'))::uuid, '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2', ('1a000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 date '2026-12-01' - (pg_temp.h(n,'sd') % 300), 'gross',
 round((case when title ~ 'Şef' then 110000 when title ~ 'Mühendis' then 85000 else 62000 end + (pg_temp.h(n,'w')%40)*250) / 50) * 50,
 'İşe giriş ücreti (demo)', (select user_id from hr_employees where position_code = 'IK-MD' limit 1)
from need on conflict do nothing;
commit;
