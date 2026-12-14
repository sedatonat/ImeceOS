-- 0079: weighted vendor scorecard (no price), periodic 1–5 ratings for HSE / documents / service, KPI targets.
-- The existing vendor_ratings table and quick rating stay as they are.

insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.vendor_scores.change','procurement','Vendor scorecard: rate HSE / documents / service','Tedarikçi karnesi: İSG / doküman / hizmet puanla'),
  ('procurement.vendor_score_weights.manage','procurement','Vendor scorecard: set weights and bands','Tedarikçi karnesi: ağırlık ve bantları belirle'),
  ('procurement.kpi_targets.manage','procurement','KPI targets: set target, direction and owner','KPI hedefleri: hedef, yön ve sorumlu belirle')
on conflict do nothing;

insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.vendor_scores.change' from public.access_profiles p where p.code = 'standard'
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k from public.access_profiles p
  cross join (values ('procurement.vendor_scores.change'), ('procurement.vendor_score_weights.manage'), ('procurement.kpi_targets.manage')) x(k)
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- Weights: one company default row (category_code null) and optional rows per category code.
create table public.vendor_score_weights (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  category_code text,
  w_quality     numeric(6,2) not null default 30 check (w_quality >= 0),
  w_delivery    numeric(6,2) not null default 30 check (w_delivery >= 0),
  w_hse         numeric(6,2) not null default 15 check (w_hse >= 0),
  w_documents   numeric(6,2) not null default 15 check (w_documents >= 0),
  w_service     numeric(6,2) not null default 10 check (w_service >= 0),
  band_preferred numeric(5,2) not null default 85 check (band_preferred between 0 and 100),
  band_approved  numeric(5,2) not null default 60 check (band_approved between 0 and 100),
  updated_by    uuid default auth.uid(),
  updated_at    timestamptz not null default now(),
  check (w_quality + w_delivery + w_hse + w_documents + w_service > 0),
  check (band_approved <= band_preferred)
);
create unique index vendor_score_weights_key on public.vendor_score_weights(org_id, coalesce(category_code, ''));

-- Periodic user ratings, 1–5, one per person, vendor, period and criterion.
create table public.vendor_period_ratings (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  vendor_id  uuid not null references public.vendors(id) on delete cascade,
  period     text not null check (period ~ '^\d{4}-(Q[1-4]|\d{2})$'),
  criterion  text not null check (criterion in ('hse','documents','service')),
  score      smallint not null check (score between 1 and 5),
  comment    text,
  rated_by   uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (vendor_id, period, criterion, rated_by)
);
create index vendor_period_ratings_vendor on public.vendor_period_ratings(vendor_id, period);

-- KPI targets per organisation
create table public.kpi_targets (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  code       text not null,
  target     numeric(12,2) not null,
  direction  text not null default 'higher' check (direction in ('higher','lower')),
  amber_band numeric(12,2) not null default 10 check (amber_band >= 0),
  owner      uuid references auth.users(id),
  kind       text not null default 'lagging' check (kind in ('leading','lagging')),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (org_id, code)
);

do $$ declare t text; begin
  foreach t in array array['vendor_score_weights','vendor_period_ratings','kpi_targets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create index %I on public.%I(org_id)', t || '_org', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', t);
  end loop;
end $$;

create policy add on public.vendor_score_weights for insert to authenticated with check (public.has_perm(org_id, 'procurement.vendor_score_weights.manage'));
create policy change on public.vendor_score_weights for update to authenticated
  using (public.has_perm(org_id, 'procurement.vendor_score_weights.manage')) with check (public.has_perm(org_id, 'procurement.vendor_score_weights.manage'));
create policy remove on public.vendor_score_weights for delete to authenticated using (public.has_perm(org_id, 'procurement.vendor_score_weights.manage'));

create policy add on public.vendor_period_ratings for insert to authenticated
  with check (rated_by = auth.uid() and public.has_perm(org_id, 'procurement.vendor_scores.change')
    and exists (select 1 from public.vendors v where v.id = vendor_id));
create policy change on public.vendor_period_ratings for update to authenticated
  using (rated_by = auth.uid()) with check (rated_by = auth.uid() and public.has_perm(org_id, 'procurement.vendor_scores.change'));
create policy remove on public.vendor_period_ratings for delete to authenticated using (rated_by = auth.uid());

create policy add on public.kpi_targets for insert to authenticated with check (public.has_perm(org_id, 'procurement.kpi_targets.manage'));
create policy change on public.kpi_targets for update to authenticated
  using (public.has_perm(org_id, 'procurement.kpi_targets.manage')) with check (public.has_perm(org_id, 'procurement.kpi_targets.manage'));
create policy remove on public.kpi_targets for delete to authenticated using (public.has_perm(org_id, 'procurement.kpi_targets.manage'));

-- New supply KPIs in the shared dictionary (computed in src/lib/kpi.ts).
insert into public.kpi_definitions(code, name, family, formula, source, weighting, target_pct, weight) values
 ('OTD','On-time delivery','Supply','Delivered PO lines whose last approved receipt is on or before the ORIGINAL committed date / delivered PO lines with a committed date.','v_vendor_perf_lines (po_revisions first snapshot, stock receipts)','count',90,1),
 ('OTIF','On time in full','Supply','Delivered PO lines received on time AND with the full ordered quantity / delivered PO lines with a committed date.','v_vendor_perf_lines','count',85,1),
 ('PERFECT','Perfect order','Supply','Delivered PO lines on time, in full and with no rejected (UOS&D unsatisfactory/damaged) quantity / delivered PO lines.','v_vendor_perf_lines, uosd_items','count',80,1),
 ('MRPO','MR to PO cycle time (days)','Supply','Average days from MR creation to the first approval of the PO that orders its lines. Lower is better.','mr, mr_lines, po_lines, po_approvals','count',null,0),
 ('LTVAR','Lead-time variance (days)','Supply','Standard deviation of lead time (PO issue to last receipt) over delivered PO lines. Lower is better.','v_vendor_perf_lines','count',null,0)
on conflict (code) do nothing;

insert into ops.schema_versions(version) values ('0079_vendor_scorecard_kpi_targets') on conflict do nothing;
