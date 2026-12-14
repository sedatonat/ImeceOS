-- 0093: vendor compliance and quote policy (Wave 3 · W3-04, W3-07, W3-08).
--   W3-04 Quote-threshold policy (company row, a project row overrides it) and a register of procedure deviations.
--         Sending an order to approval above the threshold needs an RFQ with enough quotes, or an approved deviation
--         of the matching type. No policy row = no rule (default off). public_law is only stored in this wave.
--         The order total is net of VAT, converted with core_rate_try (the exchange_rates table that
--         src/lib/approval.ts toTry reads). v_po_split_suspects only warns.
--   W3-07 Vendor documents (NDA, code of conduct, certificates …) with scope company / project / RFQ and validity.
--         An RFQ can require a valid NDA before a vendor is invited.
--   W3-08 Vendor prequalification: header + check rows (no price fields). The decision is taken once by someone with
--         the decide right who is not the creator; approved / conditional writes vendors.approved_until.
--         Optional policy: prequalification required before a candidate is activated (default off).
-- Guards skip seeds, imports and the system (no signed-in user), as in 0047 / 0053 (w3_app_user() from 0092).
-- Messages are English with a PREFIX: ; Turkish in src/locales/tr/wave3-procurement.ts (wave3ProcurementDb).

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.quote_policy.change','procurement','Quote rule: set the company / project policy','Teklif kuralı: şirket / proje politikasını belirle'),
  ('procurement.deviations.request','procurement','Procedure deviations: request','Prosedür sapması: talep et'),
  ('procurement.deviations.approve','procurement','Procedure deviations: approve or reject','Prosedür sapması: onayla / reddet'),
  ('procurement.vendor_docs.change','procurement','Vendor documents: add and change','Tedarikçi belgeleri: ekle ve değiştir'),
  ('procurement.prequal.change','procurement','Vendor prequalification: prepare','Tedarikçi ön yeterlilik: hazırla'),
  ('procurement.prequal.decide','procurement','Vendor prequalification: decide','Tedarikçi ön yeterlilik: karar ver')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('procurement.deviations.request'), ('procurement.vendor_docs.change'), ('procurement.prequal.change')) k(key)
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('procurement.quote_policy.change'), ('procurement.deviations.approve'), ('procurement.prequal.decide')) k(key)
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- ═════════════ W3-04 · Quote-threshold policy ═════════════
create table public.proc_quote_policy (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null default public.current_org() references public.organizations(id),
  project_id           uuid references public.projects(id) on delete cascade,   -- null = company default
  currency             text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  threshold_amount     numeric(18,2) not null check (threshold_amount >= 0),
  min_quotes           int not null default 3 check (min_quotes >= 1),
  split_window_days    int not null default 30 check (split_window_days between 1 and 366),
  exempt_bidding_types text[] not null default '{framework,client_nominated}',
  public_law           boolean not null default false,                         -- stored and shown only (4734 / 4735)
  active               boolean not null default true,
  updated_by           uuid default auth.uid(),
  updated_at           timestamptz not null default now(),
  unique nulls not distinct (org_id, project_id)
);
create index proc_quote_policy_project on public.proc_quote_policy(project_id);
create trigger aa_fill_org before insert or update on public.proc_quote_policy for each row execute function public.core_fill_org('project_id:projects');
create trigger bid_eval_touch before update on public.proc_quote_policy for each row execute function public.bid_eval_touch();

create table public.proc_deviations (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  project_id     uuid references public.projects(id),
  po_id          uuid references public.po(id) on delete cascade,
  rfq_id         uuid references public.rfq(id) on delete set null,
  deviation_type text not null check (deviation_type in ('no_rfq', 'below_min_quotes', 'not_top_ranked', 'split_order', 'after_the_fact', 'other')),
  justification  text not null check (length(trim(justification)) >= 10),
  requested_by   uuid default auth.uid() references auth.users(id),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decision_note  text,
  decided_by     uuid references auth.users(id),
  decided_at     timestamptz,
  created_at     timestamptz not null default now()
);
create index proc_deviations_org on public.proc_deviations(org_id);
create index proc_deviations_po on public.proc_deviations(po_id);
create index proc_deviations_rfq on public.proc_deviations(rfq_id);
create index proc_deviations_project on public.proc_deviations(project_id);
create index proc_deviations_pending on public.proc_deviations(created_at) where status = 'pending';
create trigger aa_fill_org before insert or update on public.proc_deviations for each row execute function public.core_fill_org('po_id:po', 'project_id:projects', 'rfq_id:rfq');

do $$
declare t text;
begin
  foreach t in array array['proc_quote_policy','proc_deviations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
  end loop;
end $$;
create policy read on public.proc_quote_policy for select to authenticated using (public.is_org_member(org_id));
create policy add on public.proc_quote_policy for insert to authenticated with check (public.has_perm(org_id, 'procurement.quote_policy.change'));
create policy change on public.proc_quote_policy for update to authenticated
  using (public.has_perm(org_id, 'procurement.quote_policy.change')) with check (public.has_perm(org_id, 'procurement.quote_policy.change'));
create policy remove on public.proc_quote_policy for delete to authenticated using (public.has_perm(org_id, 'procurement.quote_policy.change'));

create policy read on public.proc_deviations for select to authenticated using (public.is_org_member(org_id));
create policy add on public.proc_deviations for insert to authenticated with check (public.has_perm(org_id, 'procurement.deviations.request'));
create policy change on public.proc_deviations for update to authenticated
  using (public.has_perm(org_id, 'procurement.deviations.request') or public.has_perm(org_id, 'procurement.deviations.approve'))
  with check (public.has_perm(org_id, 'procurement.deviations.request') or public.has_perm(org_id, 'procurement.deviations.approve'));
create policy remove on public.proc_deviations for delete to authenticated
  using (status = 'pending' and requested_by = auth.uid());

-- Insert: always pending, requester = the user, project from the order. Update: the decision needs the approve right,
-- is taken once, and not by the requester; a decided deviation is frozen.
create or replace function public.proc_deviation_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.decided_by := null; new.decided_at := null; new.decision_note := null;
    new.requested_by := coalesce(auth.uid(), new.requested_by); new.created_at := now();
    if new.po_id is not null then
      select coalesce(new.project_id, o.project_id), coalesce(new.rfq_id, o.rfq_id) into new.project_id, new.rfq_id from po o where o.id = new.po_id;
    end if;
    return new;
  end if;
  new.requested_by := old.requested_by; new.created_at := old.created_at; new.org_id := old.org_id;
  if old.status <> 'pending' then
    if not w3_app_user() then return new; end if;
    raise exception 'DEV: this deviation has already been decided.';
  end if;
  if new.status is distinct from old.status then
    if w3_app_user() then
      if not has_perm(old.org_id, 'procurement.deviations.approve') then
        raise exception 'DEV: approving or rejecting a deviation needs the approve right.';
      end if;
      if auth.uid() = old.requested_by then
        raise exception 'DEV: the requester cannot approve their own deviation.';
      end if;
    end if;
    new.decided_by := auth.uid(); new.decided_at := now();
  else
    new.decided_by := null; new.decided_at := null;
  end if;
  return new;
end $$;
create trigger proc_deviation_guard before insert or update on public.proc_deviations for each row execute function public.proc_deviation_guard();

-- Effective policy of a project: its own row, else the company row.
create or replace function public.proc_quote_policy_for(p_org uuid, p_project uuid) returns public.proc_quote_policy
language sql stable security definer set search_path = public as $$
  select * from proc_quote_policy q
   where q.org_id = p_org and (q.project_id = p_project or q.project_id is null)
   order by q.project_id nulls last limit 1;
$$;
revoke all on function public.proc_quote_policy_for(uuid, uuid) from public, anon;
grant execute on function public.proc_quote_policy_for(uuid, uuid) to authenticated, service_role;

-- Order net total (VAT excluded) in another currency, at the latest rate.
create or replace function public.po_net_in(p_po uuid, p_currency text) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.qty * l.unit_price), 0) * core_rate_try(o.org_id, o.currency) / nullif(core_rate_try(o.org_id, p_currency), 0)
    from po o left join po_lines l on l.po_id = o.id and not coalesce(l.deleted, false)
   where o.id = p_po
   group by o.org_id, o.currency;
$$;
revoke all on function public.po_net_in(uuid, text) from public, anon;
grant execute on function public.po_net_in(uuid, text) to service_role;

create or replace function public.po_quote_rule_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare p proc_quote_policy; v_total numeric; v_cnt int := 0; v_need text;
begin
  if not w3_app_user() then return new; end if;
  p := proc_quote_policy_for(new.org_id, new.project_id);
  if p.id is null or not p.active then return new; end if;
  if new.bidding_type is not null and new.bidding_type = any(p.exempt_bidding_types) then return new; end if;
  v_total := coalesce(po_net_in(new.id, p.currency), 0);
  if v_total < p.threshold_amount then return new; end if;
  if new.rfq_id is null then
    v_need := 'no_rfq';
  else
    select count(distinct vendor_id) into v_cnt from rfq_vendors where rfq_id = new.rfq_id and status = 'quoted';
    if v_cnt >= p.min_quotes then return new; end if;
    v_need := 'below_min_quotes';
  end if;
  if exists (select 1 from proc_deviations d where d.po_id = new.id and d.status = 'approved' and d.deviation_type = v_need) then
    return new;
  end if;
  raise exception 'QUOTE: order total % is above the % threshold; % quote(s) required, % found. Record an approved deviation.',
    to_char(round(v_total, 2), 'FM999G999G999G990D00') || ' ' || p.currency,
    to_char(p.threshold_amount, 'FM999G999G999G990D00') || ' ' || p.currency, p.min_quotes, v_cnt;
end $$;
create trigger w3_po_quote_rule before update of status on public.po
  for each row when (old.status is distinct from new.status and (new.status = 'waiting' or (new.status = 'approved' and old.status = 'draft')))
  execute function public.po_quote_rule_guard();

-- Possible order splitting: same vendor and commodity within the policy window, every order below the threshold,
-- together at or above it. Warning only. Prices come through po_lines_r (empty without the price right).
create or replace view public.v_po_split_suspects with (security_invoker = true) as
with po_net as not materialized (
  select o.id, o.org_id, o.project_id, o.vendor_id, o.commodity, o.currency, o.bidding_type, o.created_at::date as po_date,
    (select coalesce(sum(l.qty * l.unit_price), 0) from public.po_lines_r l where l.po_id = o.id and not l.deleted) as net
  from public.po o
  where o.status not in ('cancelled', 'declined') and o.vendor_id is not null
)
select a.id as po_id, a.org_id, a.project_id, a.vendor_id, a.commodity, p.currency, p.threshold_amount, p.split_window_days,
  w.n as orders_in_window, round(w.total, 2) as total_in_window, w.po_ids
from po_net a
cross join lateral public.proc_quote_policy_for(a.org_id, a.project_id) p
cross join lateral (
  select count(*) as n, sum(b.net * public.core_rate_try(b.org_id, b.currency) / nullif(public.core_rate_try(b.org_id, p.currency), 0)) as total,
         array_agg(b.id order by b.po_date) as po_ids
  from po_net b
  where b.org_id = a.org_id and b.vendor_id = a.vendor_id and b.commodity is not distinct from a.commodity
    and b.po_date between a.po_date - p.split_window_days and a.po_date + p.split_window_days
    and not (coalesce(b.bidding_type, '') = any(p.exempt_bidding_types))
    and b.net * public.core_rate_try(b.org_id, b.currency) / nullif(public.core_rate_try(b.org_id, p.currency), 0) < p.threshold_amount
) w
where p.id is not null and p.active and p.threshold_amount > 0
  and not (coalesce(a.bidding_type, '') = any(p.exempt_bidding_types))
  and a.net * public.core_rate_try(a.org_id, a.currency) / nullif(public.core_rate_try(a.org_id, p.currency), 0) < p.threshold_amount
  and w.n >= 2 and w.total >= p.threshold_amount;
revoke all on public.v_po_split_suspects from anon;
grant select on public.v_po_split_suspects to authenticated, service_role;

-- ═════════════ W3-07 · Vendor documents / NDA ═════════════
create table public.vendor_documents (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  vendor_id   uuid not null references public.vendors(id) on delete cascade,
  kind        text not null check (kind in ('nda', 'code_of_conduct', 'anti_bribery', 'iso9001', 'iso14001', 'iso45001', 'ce', 'tse',
                                            'tax_certificate', 'activity_certificate', 'financial_statement', 'insurance', 'other')),
  scope       text not null default 'company' check (scope in ('company', 'project', 'rfq')),
  project_id  uuid references public.projects(id),
  rfq_id      uuid references public.rfq(id) on delete cascade,
  number      text,
  issuer      text,
  signed_on   date,
  valid_until date,
  file_path   text,
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  notes       text,
  created_by  uuid default auth.uid() references auth.users(id),
  created_at  timestamptz not null default now(),
  check (scope <> 'project' or project_id is not null),
  check (scope <> 'rfq' or rfq_id is not null),
  check (valid_until is null or signed_on is null or valid_until >= signed_on)
);
create index vendor_documents_vendor_kind on public.vendor_documents(vendor_id, kind);
create index vendor_documents_valid_until on public.vendor_documents(valid_until);
create index vendor_documents_org on public.vendor_documents(org_id);
create index vendor_documents_project on public.vendor_documents(project_id);
create index vendor_documents_rfq on public.vendor_documents(rfq_id);
create trigger aa_fill_org before insert or update on public.vendor_documents for each row execute function public.core_fill_org('vendor_id:vendors', 'project_id:projects', 'rfq_id:rfq');

alter table public.vendor_documents enable row level security;
revoke all on public.vendor_documents from anon;
create policy org_wall on public.vendor_documents as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.vendor_documents for select to authenticated using (public.is_org_member(org_id));
create policy add on public.vendor_documents for insert to authenticated with check (public.has_perm(org_id, 'procurement.vendor_docs.change'));
create policy change on public.vendor_documents for update to authenticated
  using (public.has_perm(org_id, 'procurement.vendor_docs.change')) with check (public.has_perm(org_id, 'procurement.vendor_docs.change'));
create policy remove on public.vendor_documents for delete to authenticated using (public.has_perm(org_id, 'procurement.vendor_docs.change'));

-- Who verified and when is stamped by the server; the creator is fixed.
create or replace function public.vendor_document_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at; end if;
  if new.verified_at is not null and (tg_op = 'INSERT' or old.verified_at is null) then new.verified_by := auth.uid(); new.verified_at := now();
  elsif new.verified_at is null then new.verified_by := null;
  elsif tg_op = 'UPDATE' then new.verified_by := old.verified_by; new.verified_at := old.verified_at;
  end if;
  if new.scope = 'company' then new.project_id := null; new.rfq_id := null; elsif new.scope = 'project' then new.rfq_id := null; end if;
  return new;
end $$;
create trigger vendor_document_touch before insert or update on public.vendor_documents for each row execute function public.vendor_document_touch();

-- Valid document of a kind for a vendor: company scope, or the given project / RFQ; not expired.
create or replace function public.vendor_valid_doc(p_vendor uuid, p_kind text, p_project uuid, p_rfq uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from vendor_documents d
    where d.vendor_id = p_vendor and d.kind = p_kind and (d.valid_until is null or d.valid_until >= current_date)
      and (d.scope = 'company' or (d.scope = 'project' and d.project_id = p_project) or (d.scope = 'rfq' and d.rfq_id = p_rfq)));
$$;
revoke all on function public.vendor_valid_doc(uuid, text, uuid, uuid) from public, anon;
grant execute on function public.vendor_valid_doc(uuid, text, uuid, uuid) to authenticated, service_role;

alter table public.rfq add column if not exists nda_required boolean not null default false;
grant select (nda_required) on public.rfq to authenticated;
create or replace view public.rfq_r with (security_invoker = true) as
select t.id, t.mr_id, t.number, t.title, t.due_date, t.status, t.created_by, t.created_at, t.project_id, t.rfq_type, t.buyer,
  t.qa_deadline, t.cancel_reason, t.cancel_code, t.category_code, t.eval_criteria,
  public.price_rfq(t.id)::numeric(18,2) as budget, t.tbe_required, t.qty_tolerance_pct, t.org_id,
  t.criteria_locked_at, t.criteria_locked_by, t.nda_required
from public.rfq t;
grant select on public.rfq_r to authenticated, service_role;

create or replace function public.rfq_nda_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; v_name text;
begin
  if not w3_app_user() then return new; end if;
  select id, project_id, nda_required into r from rfq where id = new.rfq_id;
  if not coalesce(r.nda_required, false) or vendor_valid_doc(new.vendor_id, 'nda', r.project_id, r.id) then return new; end if;
  select name into v_name from vendors where id = new.vendor_id;
  raise exception 'NDA: % has no valid confidentiality agreement for this RFQ.', v_name;
end $$;
create trigger w3_rfq_nda_guard before insert on public.rfq_vendors for each row execute function public.rfq_nda_guard();

-- ═════════════ W3-08 · Vendor prequalification ═════════════
create table public.prequal_policy (
  id                      uuid primary key default gen_random_uuid(),
  org_id                  uuid not null default public.current_org() references public.organizations(id),
  check_codes             text[] not null default '{reputation,financials,references,visit_report,quality_audit,hse_audit,risk_analysis}',
  required_for_activation boolean not null default false,
  valid_months            int not null default 24 check (valid_months between 1 and 120),
  updated_by              uuid default auth.uid(),
  updated_at              timestamptz not null default now()
);
create unique index prequal_policy_org on public.prequal_policy(org_id);
create trigger bid_eval_touch before update on public.prequal_policy for each row execute function public.bid_eval_touch();

create table public.vendor_prequal (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  vendor_id     uuid not null references public.vendors(id) on delete cascade,
  category_code text,
  started_on    date not null default current_date,
  result        text not null default 'pending' check (result in ('pending', 'approved', 'conditional', 'rejected')),
  valid_until   date,
  decided_by    uuid references auth.users(id),
  decided_at    timestamptz,
  notes         text,
  created_by    uuid default auth.uid() references auth.users(id),
  created_at    timestamptz not null default now()
);
create index vendor_prequal_vendor on public.vendor_prequal(vendor_id);
create index vendor_prequal_org on public.vendor_prequal(org_id);
create trigger aa_fill_org before insert or update on public.vendor_prequal for each row execute function public.core_fill_org('vendor_id:vendors');

create table public.vendor_prequal_checks (
  prequal_id         uuid not null references public.vendor_prequal(id) on delete cascade,
  check_code         text not null,
  org_id             uuid not null default public.current_org() references public.organizations(id),
  result             text not null check (result in ('ok', 'nok', 'na')),
  vendor_document_id uuid references public.vendor_documents(id) on delete set null,
  qc_audit_id        uuid,
  note               text,
  checked_by         uuid default auth.uid() references auth.users(id),
  checked_on         date not null default current_date,
  primary key (prequal_id, check_code)
);
create index vendor_prequal_checks_org on public.vendor_prequal_checks(org_id);
create index vendor_prequal_checks_doc on public.vendor_prequal_checks(vendor_document_id);
create trigger aa_fill_org before insert or update on public.vendor_prequal_checks for each row execute function public.core_fill_org('prequal_id:vendor_prequal');

do $$
declare t text;
begin
  foreach t in array array['prequal_policy','vendor_prequal','vendor_prequal_checks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', t);
  end loop;
end $$;
create policy add on public.prequal_policy for insert to authenticated with check (public.has_perm(org_id, 'procurement.prequal.decide'));
create policy change on public.prequal_policy for update to authenticated
  using (public.has_perm(org_id, 'procurement.prequal.decide')) with check (public.has_perm(org_id, 'procurement.prequal.decide'));

create policy add on public.vendor_prequal for insert to authenticated with check (public.has_perm(org_id, 'procurement.prequal.change'));
create policy change on public.vendor_prequal for update to authenticated
  using (public.has_perm(org_id, 'procurement.prequal.change') or public.has_perm(org_id, 'procurement.prequal.decide'))
  with check (public.has_perm(org_id, 'procurement.prequal.change') or public.has_perm(org_id, 'procurement.prequal.decide'));
create policy remove on public.vendor_prequal for delete to authenticated
  using (result = 'pending' and public.has_perm(org_id, 'procurement.prequal.change'));

create policy add on public.vendor_prequal_checks for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.prequal.change') and exists (select 1 from public.vendor_prequal q where q.id = prequal_id));
create policy change on public.vendor_prequal_checks for update to authenticated
  using (public.has_perm(org_id, 'procurement.prequal.change')) with check (public.has_perm(org_id, 'procurement.prequal.change'));
create policy remove on public.vendor_prequal_checks for delete to authenticated using (public.has_perm(org_id, 'procurement.prequal.change'));

-- Insert: pending, no decision. Update: the result changes once, by someone with the decide right who did not create it.
-- Approved / conditional: valid_until = given date or today + policy months, and the vendor's approved_until follows it.
create or replace function public.vendor_prequal_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_months int;
begin
  if tg_op = 'INSERT' then
    if w3_app_user() then
      new.result := 'pending'; new.valid_until := null; new.decided_by := null; new.decided_at := null; new.created_by := auth.uid();
    end if;
    new.created_at := now();
    return new;
  end if;
  new.created_by := old.created_by; new.created_at := old.created_at; new.vendor_id := old.vendor_id; new.org_id := old.org_id;
  if new.result is not distinct from old.result then
    if old.result <> 'pending' and w3_app_user()
       and (new.category_code, new.started_on, new.valid_until) is distinct from (old.category_code, old.started_on, old.valid_until) then
      raise exception 'PREQ: this prequalification has already been decided.';
    end if;
    new.decided_by := old.decided_by; new.decided_at := old.decided_at;
    return new;
  end if;
  if w3_app_user() then
    if old.result <> 'pending' then raise exception 'PREQ: this prequalification has already been decided.'; end if;
    if not has_perm(old.org_id, 'procurement.prequal.decide') then
      raise exception 'PREQ: deciding a prequalification needs the decide right.';
    end if;
    if auth.uid() = old.created_by then
      raise exception 'PREQ: the person who prepared the prequalification cannot decide it.';
    end if;
  end if;
  new.decided_by := auth.uid(); new.decided_at := now();
  if new.result in ('approved', 'conditional') then
    select valid_months into v_months from prequal_policy where org_id = old.org_id;
    new.valid_until := coalesce(new.valid_until, (current_date + make_interval(months => coalesce(v_months, 24)))::date);
    update vendors set approved_until = new.valid_until where id = old.vendor_id;
  elsif new.result = 'pending' then
    new.decided_by := null; new.decided_at := null;
  end if;
  return new;
end $$;
create trigger vendor_prequal_guard before insert or update on public.vendor_prequal for each row execute function public.vendor_prequal_guard();

-- Check rows change only while the prequalification is pending.
create or replace function public.vendor_prequal_check_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_res text;
begin
  if not w3_app_user() then return case when tg_op = 'DELETE' then old else new end; end if;
  select result into v_res from vendor_prequal where id = case when tg_op = 'DELETE' then old.prequal_id else new.prequal_id end;
  if v_res is distinct from 'pending' then raise exception 'PREQ: this prequalification has already been decided.'; end if;
  if tg_op <> 'DELETE' then new.checked_by := auth.uid(); end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger vendor_prequal_check_guard before insert or update or delete on public.vendor_prequal_checks for each row execute function public.vendor_prequal_check_guard();

-- Activation of a candidate vendor needs a valid approved / conditional prequalification when the policy says so.
create or replace function public.vendor_activation_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not w3_app_user() then return new; end if;
  if old.status = 'candidate' and new.status = 'active'
     and coalesce((select required_for_activation from prequal_policy where org_id = old.org_id), false)
     and not exists (select 1 from vendor_prequal q where q.vendor_id = old.id and q.result in ('approved', 'conditional')
                     and (q.valid_until is null or q.valid_until >= current_date)) then
    raise exception 'PREQ: % needs an approved prequalification before activation.', old.name;
  end if;
  return new;
end $$;
create trigger w3_vendor_activation_guard before update of status on public.vendors for each row execute function public.vendor_activation_guard();

insert into ops.schema_versions(version) values ('0093_vendor_compliance_policy') on conflict do nothing;
