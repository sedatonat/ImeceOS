-- 0081: weighted bid evaluation and total cost of ownership (TCO) on the RFQ quote comparison.
-- Company policy row (default weights, financing rate, minimum technical score) is editable; each RFQ can override it.
-- Per bidder: technical score and the cost elements that make up TCO. The existing technical result
-- (rfq_vendors.tech_result, 'rejected' = fail) stays the pass/fail gate; the existing bid tab is unchanged.

insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.bid_eval.change','procurement','Bid evaluation: enter technical scores and TCO costs','Teklif değerlendirme: teknik puan ve TCO maliyetlerini gir'),
  ('procurement.bid_eval.policy','procurement','Bid evaluation: set company default weights','Teklif değerlendirme: şirket varsayılan ağırlıklarını belirle')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.bid_eval.change' from public.access_profiles p
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'procurement.bid_eval.policy' from public.access_profiles p
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- Company default (one row per organisation; no row = built-in defaults in src/lib/bid-eval.ts).
create table public.bid_eval_policy (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null default public.current_org() references public.organizations(id),
  technical_weight   numeric(6,2) not null default 40 check (technical_weight >= 0),
  commercial_weight  numeric(6,2) not null default 60 check (commercial_weight >= 0),
  financing_rate_pct numeric(6,2) not null default 0 check (financing_rate_pct >= 0),   -- annual cost of money, %
  min_tech_score     numeric(5,2) not null default 60 check (min_tech_score between 0 and 100),
  updated_by         uuid default auth.uid(),
  updated_at         timestamptz not null default now(),
  check (technical_weight + commercial_weight > 0)
);
create unique index bid_eval_policy_org on public.bid_eval_policy(org_id);

-- Per RFQ settings (copied from the company default when first saved; then edited per RFQ).
create table public.rfq_bid_eval (
  rfq_id             uuid primary key references public.rfq(id) on delete cascade,
  org_id             uuid not null default public.current_org() references public.organizations(id),
  currency           text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),           -- evaluation (RFQ) currency
  technical_weight   numeric(6,2) not null default 40 check (technical_weight >= 0),
  commercial_weight  numeric(6,2) not null default 60 check (commercial_weight >= 0),
  financing_rate_pct numeric(6,2) not null default 0 check (financing_rate_pct >= 0),
  min_tech_score     numeric(5,2) not null default 60 check (min_tech_score between 0 and 100),
  updated_by         uuid default auth.uid(),
  updated_at         timestamptz not null default now(),
  check (technical_weight + commercial_weight > 0)
);

-- Per bidder inputs. Amounts are in the bidder's quote currency; fx_rate converts them to the RFQ currency
-- (null = latest exchange rates). Warranty / other credit is deducted from TCO.
create table public.rfq_bid_eval_vendors (
  rfq_id           uuid not null references public.rfq(id) on delete cascade,
  vendor_id        uuid not null references public.vendors(id),
  org_id           uuid not null default public.current_org() references public.organizations(id),
  tech_score       numeric(5,2) check (tech_score between 0 and 100),
  fx_rate          numeric(18,8) check (fx_rate > 0),
  freight          numeric(18,2) not null default 0 check (freight >= 0),
  duty             numeric(18,2) not null default 0 check (duty >= 0),
  installation     numeric(18,2) not null default 0 check (installation >= 0),
  warranty_credit  numeric(18,2) not null default 0 check (warranty_credit >= 0),
  other_adjust     numeric(18,2) not null default 0,              -- + extra cost / − credit
  advance_pct      numeric(5,2) not null default 0 check (advance_pct between 0 and 100),
  advance_months   numeric(5,1) check (advance_months >= 0),     -- months the advance is paid before delivery
  notes            text,
  updated_by       uuid default auth.uid(),
  updated_at       timestamptz not null default now(),
  primary key (rfq_id, vendor_id)
);
create index rfq_bid_eval_vendors_org on public.rfq_bid_eval_vendors(org_id);

do $$
declare t text;
begin
  foreach t in array array['bid_eval_policy','rfq_bid_eval','rfq_bid_eval_vendors'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;
create index rfq_bid_eval_org on public.rfq_bid_eval(org_id);

create policy read on public.bid_eval_policy for select to authenticated using (public.is_org_member(org_id));
create policy add on public.bid_eval_policy for insert to authenticated with check (public.has_perm(org_id, 'procurement.bid_eval.policy'));
create policy change on public.bid_eval_policy for update to authenticated
  using (public.has_perm(org_id, 'procurement.bid_eval.policy')) with check (public.has_perm(org_id, 'procurement.bid_eval.policy'));

-- RFQ rows: visible / writable only when the RFQ itself is visible to the user (the RFQ's own rules apply).
create policy read on public.rfq_bid_eval for select to authenticated
  using (public.is_org_member(org_id) and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy add on public.rfq_bid_eval for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy change on public.rfq_bid_eval for update to authenticated
  using (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id))
  with check (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id));

create policy read on public.rfq_bid_eval_vendors for select to authenticated
  using (public.is_org_member(org_id) and exists (select 1 from public.rfq r where r.id = rfq_id));
create policy add on public.rfq_bid_eval_vendors for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.bid_eval.change')
    and exists (select 1 from public.rfq r where r.id = rfq_id)
    and exists (select 1 from public.vendors v where v.id = vendor_id));
create policy change on public.rfq_bid_eval_vendors for update to authenticated
  using (public.has_perm(org_id, 'procurement.bid_eval.change') and exists (select 1 from public.rfq r where r.id = rfq_id))
  with check (public.has_perm(org_id, 'procurement.bid_eval.change')
    and exists (select 1 from public.rfq r where r.id = rfq_id)
    and exists (select 1 from public.vendors v where v.id = vendor_id));

create or replace function public.bid_eval_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger bid_eval_touch before update on public.bid_eval_policy for each row execute function public.bid_eval_touch();
create trigger bid_eval_touch before update on public.rfq_bid_eval for each row execute function public.bid_eval_touch();
create trigger bid_eval_touch before update on public.rfq_bid_eval_vendors for each row execute function public.bid_eval_touch();

insert into ops.schema_versions(version) values ('0081_bid_evaluation_tco') on conflict do nothing;
