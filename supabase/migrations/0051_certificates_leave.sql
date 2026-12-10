-- 0051: yearly leave allowance, and personal certificates that expire.
-- Yıllık izin hakkı ve süresi dolan personel belgeleri.

alter table public.hr_employees add column annual_leave_days numeric not null default 14 check (annual_leave_days >= 0);

create table public.hr_certificates (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  employee_id uuid not null,
  name        text not null check (btrim(name) <> ''),
  issued_on   date,
  expires_on  date,
  note        text,
  created_at  timestamptz not null default now(),
  check (issued_on is null or expires_on is null or expires_on >= issued_on),
  foreign key (org_id, employee_id) references public.hr_employees(org_id, id) on delete cascade
);
alter table public.hr_certificates enable row level security;
revoke all on public.hr_certificates from anon;
create index hr_certificates_org on public.hr_certificates(org_id, expires_on);
create policy org_wall on public.hr_certificates as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.hr_certificates for select to authenticated
  using (public.hr_is_self(employee_id) or public.has_perm(org_id, 'hr.employees.view'));
create policy add on public.hr_certificates for insert to authenticated with check (public.has_perm(org_id, 'hr.employees.change'));
create policy change on public.hr_certificates for update to authenticated
  using (public.has_perm(org_id, 'hr.employees.change')) with check (public.has_perm(org_id, 'hr.employees.change'));
create policy remove on public.hr_certificates for delete to authenticated using (public.has_perm(org_id, 'hr.employees.change'));
