-- 0080: supply risk register (5×5) and an optional category code on procurement schedule packages
-- (used by the single-source alert; falls back to the MR category when empty).

alter table public.proc_schedule add column if not exists category_code text;

insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.supply_risks.change','procurement','Supply risk register: add and change','Tedarik risk kaydı: ekle ve değiştir')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.supply_risks.change' from public.access_profiles p
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

create table public.supply_risks (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  project_id    uuid references public.projects(id),
  title         text not null check (btrim(title) <> ''),
  schedule_id   uuid references public.proc_schedule(id) on delete set null,
  po_id         uuid references public.po(id) on delete set null,
  vendor_id     uuid references public.vendors(id) on delete set null,
  item          text,
  category      text not null default 'other' check (category in ('single_source','capacity','quality','delivery','financial','geopolitical','logistics','compliance','other')),
  probability   smallint not null check (probability between 1 and 5),
  impact        smallint not null check (impact between 1 and 5),
  score         smallint generated always as (probability * impact) stored,
  response      text not null default 'treat' check (response in ('tolerate','treat','transfer','terminate')),
  owner         uuid references auth.users(id),
  action        text,
  review_due    date,
  status        text not null default 'open' check (status in ('open','closed')),
  residual_probability smallint check (residual_probability between 1 and 5),
  residual_impact      smallint check (residual_impact between 1 and 5),
  created_by    uuid not null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index supply_risks_open on public.supply_risks(review_due) where status = 'open';

alter table public.supply_risks enable row level security;
revoke all on public.supply_risks from anon;
create index supply_risks_org on public.supply_risks(org_id);
create policy org_wall on public.supply_risks as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.supply_risks for select to authenticated using (public.is_org_member(org_id));
-- Linked records must be visible to the writer (their own walls keep them inside the organisation).
create policy add on public.supply_risks for insert to authenticated
  with check (created_by = auth.uid() and public.has_perm(org_id, 'procurement.supply_risks.change')
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id))
    and (schedule_id is null or exists (select 1 from public.proc_schedule s where s.id = schedule_id))
    and (po_id is null or exists (select 1 from public.po o where o.id = po_id))
    and (vendor_id is null or exists (select 1 from public.vendors v where v.id = vendor_id)));
create policy change on public.supply_risks for update to authenticated
  using (public.has_perm(org_id, 'procurement.supply_risks.change'))
  with check (public.has_perm(org_id, 'procurement.supply_risks.change')
    and (project_id is null or exists (select 1 from public.projects p where p.id = project_id))
    and (schedule_id is null or exists (select 1 from public.proc_schedule s where s.id = schedule_id))
    and (po_id is null or exists (select 1 from public.po o where o.id = po_id))
    and (vendor_id is null or exists (select 1 from public.vendors v where v.id = vendor_id)));

create or replace function public.supply_risk_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.created_by := old.created_by;
  return new;
end $$;
create trigger supply_risk_touch before update on public.supply_risks for each row execute function public.supply_risk_touch();

insert into ops.schema_versions(version) values ('0080_supply_risk_register') on conflict do nothing;
