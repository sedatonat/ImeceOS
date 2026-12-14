-- 0074: bonds & guarantees register (bid, advance, performance, warranty, retention).
-- Same walls as the other finance tables: organisation, no external users, price wall on read.
-- Write right: new key maliyet.bonds.manage (finance approver + organisation admin); admins always pass.
insert into public.permissions(key, module, name_en, name_tr) values
  ('maliyet.bonds.manage','maliyet','Bonds & guarantees: record, change, release','Teminat mektupları: kaydet, değiştir, iade')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'maliyet.bonds.manage' from public.access_profiles p
  where p.code = 'finance_approver' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

create table if not exists public.fin_bonds (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  bond_type    text not null check (bond_type in ('bid','advance','performance','warranty','retention')),
  direction    text not null default 'received' check (direction in ('received','given')),
  project_id   uuid references public.projects(id),
  po_id        uuid references public.po(id),
  contract_id  uuid references public.fin_prime_contracts(id),
  vendor_id    uuid references public.vendors(id),
  bond_no      text,
  issuer_bank  text,
  amount       numeric(18,2) not null check (amount > 0),
  currency     text not null default 'TRY',
  issue_date   date,
  expiry_date  date,
  released_at  date,
  status       text not null default 'active' check (status in ('active','released','called','expired')),
  owner        uuid default auth.uid(),
  notes        text,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  check (expiry_date is null or issue_date is null or expiry_date >= issue_date),
  check (status <> 'released' or released_at is not null)
);
create index if not exists fin_bonds_org on public.fin_bonds(org_id);
create index if not exists fin_bonds_expiry on public.fin_bonds(expiry_date) where status = 'active';

alter table public.fin_bonds enable row level security;
revoke all on public.fin_bonds from anon;
create policy org_wall on public.fin_bonds as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.fin_bonds as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
create policy price_wall on public.fin_bonds as restrictive for select to authenticated using ((select public.can_see_price()));
create policy read on public.fin_bonds for select to authenticated using (true);
create policy add on public.fin_bonds for insert to authenticated with check (public.has_perm(org_id, 'maliyet.bonds.manage') or public.is_org_admin(org_id));
create policy change on public.fin_bonds for update to authenticated
  using (public.has_perm(org_id, 'maliyet.bonds.manage') or public.is_org_admin(org_id))
  with check (public.has_perm(org_id, 'maliyet.bonds.manage') or public.is_org_admin(org_id));
create policy remove on public.fin_bonds for delete to authenticated using (public.has_perm(org_id, 'maliyet.bonds.manage') or public.is_org_admin(org_id));

insert into ops.schema_versions(version) values ('0074_fin_bonds') on conflict do nothing;
