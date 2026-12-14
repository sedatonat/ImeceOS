-- 0073: configurable 3-way-match tolerances (price and quantity, separately).
-- One company row per organisation, optional rows per item category (v_match.material_type).
-- An invoice line is an exception if EITHER the price or the quantity limit is exceeded.
-- Within one dimension, when both % and absolute limits are set the stricter (smaller) applies; null = not used.
-- Seed reproduces the old hard-coded rule: price 1 %, quantity: invoiced may not exceed received (0).
create table if not exists public.match_tolerance (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  scope      text not null default 'company' check (scope in ('company','category')),
  category   text,
  price_pct  numeric(9,4) check (price_pct >= 0),
  price_abs  numeric(18,4) check (price_abs >= 0),
  qty_pct    numeric(9,4) check (qty_pct >= 0),
  qty_abs    numeric(18,4) check (qty_abs >= 0),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  check ((scope = 'company' and category is null) or (scope = 'category' and btrim(coalesce(category,'')) <> ''))
);
create unique index if not exists match_tolerance_one on public.match_tolerance(org_id, scope, coalesce(category, '')) ;
create index if not exists match_tolerance_org on public.match_tolerance(org_id);

alter table public.match_tolerance enable row level security;
revoke all on public.match_tolerance from anon;
create policy org_wall on public.match_tolerance as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.match_tolerance for select to authenticated using (public.is_org_member(org_id));
create policy admin_write on public.match_tolerance for insert to authenticated with check (public.is_org_admin(org_id));
create policy admin_change on public.match_tolerance for update to authenticated using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
create policy admin_remove on public.match_tolerance for delete to authenticated using (public.is_org_admin(org_id) and scope = 'category');

insert into public.match_tolerance(org_id, scope, price_pct, price_abs, qty_pct, qty_abs)
  select o.id, 'company', 1, null, 0, null from public.organizations o
  where not exists (select 1 from public.match_tolerance t where t.org_id = o.id and t.scope = 'company');

insert into ops.schema_versions(version) values ('0073_match_tolerance') on conflict do nothing;
