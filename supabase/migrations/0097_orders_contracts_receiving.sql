-- 0097: orders, contracts and receiving (Wave 4 · M121, c02_1 scope guard, M120, M23, M24, M117, M122).
--   M121  Segregation of duties: whoever created, approved or originated an order cannot post its goods receipt
--         (trigger on stock_moves). Override right: warehouse.receipt.own_po (company administrators by default).
--   c02_1 Scope guard: an order line cannot exceed the approved requisition line (minus what is already ordered on
--         other live lines). Blanket release lines are not counted (the blanket line carries the quantity).
--         An approved procedure deviation of type 'over_mr_qty' lets one order go over.
--   M120  Contract stages: editable step list (company template, owner role per step) and the steps done per order.
--         Alert view for orders without a signed copy that already have an approved / paid invoice or are old.
--   M23   Order contract terms (delay damages, warranty, acceptance …) and a clause checklist from a company library.
--   M120 + M23 share one company policy, po_contract_policy. NO ROW = NO RULE. Each gate has its own switch,
--         default off, so no existing organisation changes behaviour until an administrator turns it on.
--   M24   Payment plan lines can be tied to a milestone, to delivery or to a recorded acceptance. A line cannot become
--         "due" before its condition is met. Existing lines stay plain date lines.
--   M117  MR quality gate: a category can be marked critical; lines of a critical category need a standard / spec
--         reference before the requisition is sent for approval; a goods receipt of such lines needs the acceptance
--         of the requisition originator before it is approved.
--   M122  Vendor claims (overbilling, FX difference, return, damage, penalty, advance refund) with status, aged
--         balance per vendor and currency, and reconciliation records. No prices or scores are touched.
-- Guards skip seeds, imports and the system (no signed-in user), as in 0092 (w3_app_user()).
-- Messages are English with a PREFIX: ; Turkish in src/locales/tr/wave4-orders.ts (wave4OrdersDb).

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('warehouse.receipt.own_po','warehouse','Goods receipt: receive an order you created or approved','Mal kabul: kendi açtığı / onayladığı siparişin malını teslim al'),
  ('procurement.contract_policy.change','procurement','Contract rules: change policy, step list and clause library','Sözleşme kuralları: politika, adım listesi ve madde kütüphanesini değiştir'),
  ('procurement.contract_steps.change','procurement','Contract stages: mark steps done','Sözleşme aşamaları: adımı tamamlandı işaretle'),
  ('procurement.po_terms.change','procurement','Order contract terms and clause checklist: change','Sipariş sözleşme şartları ve madde kontrolü: değiştir'),
  ('procurement.payment_plan.accept','procurement','Payment plan: record acceptance','Ödeme planı: kabulü kaydet'),
  ('procurement.mr_quality.accept_any','procurement','Receipt quality gate: accept on behalf of the requisition originator','Kalite kapısı: talep sahibi adına kabul et'),
  ('procurement.vendor_claims.change','procurement','Vendor claims: record and change','Tedarikçi alacağı: kaydet ve değiştir'),
  ('procurement.vendor_claims.settle','procurement','Vendor claims: close, offset or write off','Tedarikçi alacağı: kapat, mahsup et veya sil')
on conflict do nothing;
-- Everyone with the standard profile (and administrators) can work the day-to-day records; the rest is administrator only.
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('procurement.contract_steps.change'), ('procurement.po_terms.change'), ('procurement.vendor_claims.change')) k(key)
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('warehouse.receipt.own_po'), ('procurement.contract_policy.change'), ('procurement.payment_plan.accept'),
                     ('procurement.mr_quality.accept_any'), ('procurement.vendor_claims.settle')) k(key)
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- ═════════════ Deviation types: add 'over_mr_qty' and 'contract_gate' (keeps whatever the list already holds) ═════════════
do $$
declare v_def text; v_list text[];
begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.proc_deviations'::regclass and conname = 'proc_deviations_deviation_type_check';
  select coalesce(array_agg(distinct m[1]), '{}') into v_list from regexp_matches(coalesce(v_def, ''), '''([a-z_]+)''::text', 'g') m;
  v_list := array(select distinct x from unnest(v_list || array['over_mr_qty', 'contract_gate']) x order by x);
  alter table public.proc_deviations drop constraint if exists proc_deviations_deviation_type_check;
  execute format('alter table public.proc_deviations add constraint proc_deviations_deviation_type_check check (deviation_type = any (%L::text[]))', v_list);
end $$;

-- ═════════════ M121 · Segregation of duties on goods receipt ═════════════
-- The order of an inventory item: did this user create, originate or approve it?
create or replace function public.po_user_involved(p_po uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (
    select 1 from po o where o.id = p_po
      and (o.created_by = p_user or o.originator = p_user
           or exists (select 1 from po_approvals a where a.po_id = o.id and a.approver = p_user and a.decision = 'approved')));
$$;
revoke all on function public.po_user_involved(uuid, uuid) from public, anon;
grant execute on function public.po_user_involved(uuid, uuid) to authenticated, service_role;

create or replace function public.wh_receipt_sod_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare d record; v_po uuid; v_no text;
begin
  if not w3_app_user() then return new; end if;
  select doc_type, created_by, org_id into d from stock_docs where id = new.doc_id;
  if d.doc_type is distinct from 'receipt' then return new; end if;
  select i.po_id, o.number into v_po, v_no from inventory_items i join po o on o.id = i.po_id where i.id = new.inventory_item_id;
  if v_po is null then return new; end if;
  if (po_user_involved(v_po, auth.uid()) or po_user_involved(v_po, d.created_by))
     and not has_perm(d.org_id, 'warehouse.receipt.own_po') then
    raise exception 'SOD: you created or approved order %; another person must receive its goods.', v_no;
  end if;
  return new;
end $$;
create trigger w4_receipt_sod before insert or update of inventory_item_id, doc_id on public.stock_moves
  for each row execute function public.wh_receipt_sod_guard();

-- Report: receipts where the receiver also created or approved the order (also lists history).
create or replace view public.v_receipt_sod with (security_invoker = true) as
select d.id as doc_id, d.number as doc_number, d.doc_date, d.created_by, o.id as po_id, o.number as po_number, o.project_id, o.org_id
from public.stock_docs d
join lateral (select distinct i.po_id from public.stock_moves m join public.inventory_items i on i.id = m.inventory_item_id
               where m.doc_id = d.id and i.po_id is not null) x on true
join public.po o on o.id = x.po_id
where d.doc_type = 'receipt' and public.po_user_involved(o.id, d.created_by);
revoke all on public.v_receipt_sod from anon;
grant select on public.v_receipt_sod to authenticated, service_role;

-- ═════════════ c02_1 · Order quantity cannot exceed the approved requisition ═════════════
create or replace function public.po_line_scope_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_qty numeric; v_mr text; v_item numeric; v_other numeric;
begin
  if not w3_app_user() or new.mr_line_id is null or coalesce(new.deleted, false) or new.blanket_line_id is not null then return new; end if;
  select l.qty, m.number, l.item_no into v_qty, v_mr, v_item from mr_lines l join mr m on m.id = l.mr_id where l.id = new.mr_line_id;
  if v_qty is null then return new; end if;
  select coalesce(sum(pl.qty), 0) into v_other
    from po_lines pl join po o on o.id = pl.po_id
   where pl.mr_line_id = new.mr_line_id and not pl.deleted and pl.blanket_line_id is null and pl.id <> new.id
     and o.status not in ('cancelled', 'declined');
  if v_other + new.qty > v_qty + 1e-9 then
    if exists (select 1 from proc_deviations d where d.po_id = new.po_id and d.status = 'approved' and d.deviation_type = 'over_mr_qty') then
      return new;
    end if;
    raise exception 'SCOPE: ordered quantity exceeds the approved requisition (% item %): approved %, already ordered %, this line %.',
      v_mr, trim(trailing '.' from trim(trailing '0' from v_item::text)), v_qty, v_other, new.qty;
  end if;
  return new;
end $$;
create trigger w4_po_line_scope before insert or update of qty, mr_line_id, deleted on public.po_lines
  for each row execute function public.po_line_scope_guard();

-- ═════════════ Contract rules: policy, step list, clause library ═════════════
create table public.po_contract_policy (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  stages_enabled boolean not null default false,   -- M120: required steps before the order goes to approval; unsigned alert
  terms_enabled  boolean not null default false,   -- M23: terms and required clauses before the order goes to approval
  gate_threshold numeric(18,2) not null default 0 check (gate_threshold >= 0),   -- net order total; 0 = every order
  currency       text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  unsigned_days  int not null default 30 check (unsigned_days between 1 and 365),
  stages_from    date not null default current_date,   -- the unsigned alert looks only at orders approved from this date
  updated_by     uuid default auth.uid(),
  updated_at     timestamptz not null default now()
);
create unique index po_contract_policy_org on public.po_contract_policy(org_id);
create trigger bid_eval_touch before update on public.po_contract_policy for each row execute function public.bid_eval_touch();

create table public.contract_step_templates (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null default public.current_org() references public.organizations(id),
  code                text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  name_en             text not null,
  name_tr             text not null,
  owner_role          text not null default 'procurement' check (owner_role in ('procurement', 'doc_control', 'contracts', 'finance', 'legal', 'project')),
  sort                int not null default 100,
  required            boolean not null default true,
  before_approval     boolean not null default true,    -- must be done before the order goes to approval (when the gate is on)
  is_signed_marker    boolean not null default false,   -- "signed copy": the unsigned alert looks for this step
  active              boolean not null default true,
  unique (org_id, code)
);
create index contract_step_templates_org on public.contract_step_templates(org_id);

create table public.contract_clause_library (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  code        text not null check (code ~ '^[a-z0-9_]{2,40}$'),
  title_en    text not null,
  title_tr    text not null,
  required    boolean not null default false,
  min_amount  numeric(18,2) not null default 0 check (min_amount >= 0),   -- required only for orders at or above this (policy currency)
  sort        int not null default 100,
  active      boolean not null default true,
  unique (org_id, code)
);
create index contract_clause_library_org on public.contract_clause_library(org_id);

create table public.po_contract_steps (
  po_id     uuid not null references public.po(id) on delete cascade,
  step_code text not null,
  org_id    uuid not null default public.current_org() references public.organizations(id),
  done_at   timestamptz not null default now(),
  done_by   uuid default auth.uid() references auth.users(id),
  note      text,
  primary key (po_id, step_code)
);
create index po_contract_steps_org on public.po_contract_steps(org_id);
create trigger aa_fill_org before insert or update on public.po_contract_steps for each row execute function public.core_fill_org('po_id:po');

create table public.po_terms (
  po_id                uuid primary key references public.po(id) on delete cascade,
  org_id               uuid not null default public.current_org() references public.organizations(id),
  ld_pct_per_week      numeric(5,2) check (ld_pct_per_week >= 0),     -- delay damages, % of order value per week of delay (0 = none agreed)
  ld_cap_pct           numeric(5,2) check (ld_cap_pct between 0 and 100),
  warranty_months      int check (warranty_months >= 0),
  warranty_start       text check (warranty_start in ('delivery', 'acceptance')),
  acceptance_criteria  text,
  price_adjustment     text not null default 'fixed' check (price_adjustment in ('fixed', 'index', 'formula')),
  force_majeure        boolean not null default false,
  return_freight_by    text check (return_freight_by in ('vendor', 'buyer')),
  governing_law        text,
  arbitration          text,
  signed_by_authorised boolean not null default false,
  updated_by           uuid default auth.uid() references auth.users(id),
  updated_at           timestamptz not null default now()
);
create index po_terms_org on public.po_terms(org_id);
create trigger aa_fill_org before insert or update on public.po_terms for each row execute function public.core_fill_org('po_id:po');

create table public.po_clause_checks (
  po_id       uuid not null references public.po(id) on delete cascade,
  clause_code text not null,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  status      text not null check (status in ('ok', 'na')),
  note        text,
  checked_by  uuid default auth.uid() references auth.users(id),
  checked_at  timestamptz not null default now(),
  primary key (po_id, clause_code)
);
create index po_clause_checks_org on public.po_clause_checks(org_id);
create trigger aa_fill_org before insert or update on public.po_clause_checks for each row execute function public.core_fill_org('po_id:po');

do $$
declare t text;
begin
  foreach t in array array['po_contract_policy','contract_step_templates','contract_clause_library','po_contract_steps','po_terms','po_clause_checks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', t);
  end loop;
  foreach t in array array['po_contract_policy','contract_step_templates','contract_clause_library'] loop
    execute format('create policy add on public.%I for insert to authenticated with check (public.has_perm(org_id, ''procurement.contract_policy.change''))', t);
    execute format('create policy change on public.%I for update to authenticated using (public.has_perm(org_id, ''procurement.contract_policy.change'')) with check (public.has_perm(org_id, ''procurement.contract_policy.change''))', t);
  end loop;
  foreach t in array array['contract_step_templates','contract_clause_library'] loop
    execute format('create policy remove on public.%I for delete to authenticated using (public.has_perm(org_id, ''procurement.contract_policy.change''))', t);
  end loop;
  foreach t in array array['po_contract_steps','po_clause_checks'] loop
    execute format('create policy add on public.%I for insert to authenticated with check (public.has_perm(org_id, ''procurement.contract_steps.change'') and exists (select 1 from public.po o where o.id = po_id))', t);
    execute format('create policy change on public.%I for update to authenticated using (public.has_perm(org_id, ''procurement.contract_steps.change'')) with check (public.has_perm(org_id, ''procurement.contract_steps.change''))', t);
    execute format('create policy remove on public.%I for delete to authenticated using (public.has_perm(org_id, ''procurement.contract_steps.change''))', t);
  end loop;
end $$;
-- Clause checks are part of the terms: the terms right is enough for them too.
drop policy add on public.po_clause_checks; drop policy change on public.po_clause_checks; drop policy remove on public.po_clause_checks;
create policy add on public.po_clause_checks for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.po_terms.change') and exists (select 1 from public.po o where o.id = po_id));
create policy change on public.po_clause_checks for update to authenticated
  using (public.has_perm(org_id, 'procurement.po_terms.change')) with check (public.has_perm(org_id, 'procurement.po_terms.change'));
create policy remove on public.po_clause_checks for delete to authenticated using (public.has_perm(org_id, 'procurement.po_terms.change'));
create policy add on public.po_terms for insert to authenticated
  with check (public.has_perm(org_id, 'procurement.po_terms.change') and exists (select 1 from public.po o where o.id = po_id));
create policy change on public.po_terms for update to authenticated
  using (public.has_perm(org_id, 'procurement.po_terms.change')) with check (public.has_perm(org_id, 'procurement.po_terms.change'));
create policy remove on public.po_terms for delete to authenticated using (public.has_perm(org_id, 'procurement.po_terms.change'));

-- Steps and terms are stamped by the server; a closed order is frozen.
create or replace function public.po_contract_touch() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_po uuid := case when tg_op = 'DELETE' then old.po_id else new.po_id end; v_status text;
begin
  if w3_app_user() then
    select status into v_status from po where id = v_po;
    if v_status = 'closed' then raise exception 'TERMS: the order is closed; its contract records cannot be changed.'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_table_name = 'po_contract_steps' then
    new.done_by := coalesce(auth.uid(), new.done_by); if tg_op = 'INSERT' then new.done_at := now(); end if;
  elsif tg_table_name = 'po_clause_checks' then
    new.checked_by := coalesce(auth.uid(), new.checked_by); new.checked_at := now();
  else
    new.updated_by := coalesce(auth.uid(), new.updated_by); new.updated_at := now();
  end if;
  return new;
end $$;
create trigger po_contract_touch before insert or update or delete on public.po_contract_steps for each row execute function public.po_contract_touch();
create trigger po_contract_touch before insert or update or delete on public.po_clause_checks for each row execute function public.po_contract_touch();
create trigger po_contract_touch before insert or update or delete on public.po_terms for each row execute function public.po_contract_touch();

-- Default step list and clause library for one organisation (only when it has none). Internal.
create or replace function public.contract_seed_defaults(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from contract_step_templates where org_id = p_org) then
    insert into contract_step_templates(org_id, code, name_en, name_tr, owner_role, sort, required, before_approval, is_signed_marker) values
      (p_org, 'firm_check',       'Company check',                                'Firma kontrolü',                          'procurement', 10, true, true,  false),
      (p_org, 'credit_check',     'Credit check',                                 'Kredi kontrolü',                          'finance',     20, true, true,  false),
      (p_org, 'document_set',     'Required documents collected',                 'Gerekli belgelerin toplanması',           'doc_control', 30, true, true,  false),
      (p_org, 'commercial_terms', 'Commercial terms agreed',                      'Ticari şartlar',                          'procurement', 40, true, true,  false),
      (p_org, 'draft',            'Contract draft',                               'Sözleşme taslağı',                        'contracts',   50, true, true,  false),
      (p_org, 'negotiation',      'Negotiation',                                  'Pazarlık',                                'procurement', 60, true, true,  false),
      (p_org, 'dispatch',         'Sent to the vendor',                           'Satıcıya gönderim',                       'contracts',   70, true, false, false),
      (p_org, 'originals',        'Originals received',                           'Asılların gelmesi',                       'doc_control', 80, true, false, false),
      (p_org, 'signed_copy',      'Signed copy uploaded to the document system',  'İmzalı kopyanın doküman sistemine yüklenmesi', 'doc_control', 90, true, false, true);
  end if;
  if not exists (select 1 from contract_clause_library where org_id = p_org) then
    insert into contract_clause_library(org_id, code, title_en, title_tr, required, sort) values
      (p_org, 'schedule',      'Delivery schedule and shipment lots',        'Teslim programı ve sevkiyat partileri',      false, 10),
      (p_org, 'price',         'Price and price adjustment',                 'Fiyat ve fiyat ayarlaması',                  false, 20),
      (p_org, 'quality',       'Quality control and inspection',             'Kalite kontrol ve muayene',                  false, 30),
      (p_org, 'delivery_place','Delivery place and transfer of risk',        'Teslim yeri ve risk devri',                  false, 40),
      (p_org, 'delay_damages', 'Delay damages',                              'Gecikme cezası',                             true,  50),
      (p_org, 'warranty',      'Warranty',                                   'Garanti',                                    true,  60),
      (p_org, 'acceptance',    'Acceptance criteria and procedure',          'Kabul ölçütleri ve süreci',                  true,  70),
      (p_org, 'bonds',         'Bonds and guarantees',                       'Teminatlar',                                 false, 80),
      (p_org, 'termination',   'Termination',                                'Fesih',                                      false, 90),
      (p_org, 'force_majeure', 'Force majeure',                              'Mücbir sebep',                               false, 100),
      (p_org, 'change',        'Change management',                          'Değişiklik yönetimi',                        false, 110),
      (p_org, 'law',           'Governing law and dispute resolution',       'Yetkili hukuk ve uyuşmazlık çözümü',         false, 120),
      (p_org, 'authority',     'Signatory authority',                        'İmza yetkisi',                               false, 130);
  end if;
end $$;
revoke all on function public.contract_seed_defaults(uuid) from public, anon, authenticated;
grant execute on function public.contract_seed_defaults(uuid) to service_role;

-- Called by the contract rules screen: fills the defaults for the caller's organisation when it has none.
create or replace function public.contract_defaults_ensure() returns void
language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org();
begin
  if auth.uid() is null or v_org is null then return; end if;
  if not has_perm(v_org, 'procurement.contract_policy.change') then return; end if;
  perform contract_seed_defaults(v_org);
end $$;
revoke all on function public.contract_defaults_ensure() from public, anon;
grant execute on function public.contract_defaults_ensure() to authenticated, service_role;

select public.contract_seed_defaults(id) from public.organizations;

-- ═════════════ M120 / M23 · Gate: required steps, terms and clauses before an order goes to approval ═════════════
create or replace function public.po_contract_gate() returns trigger
language plpgsql security definer set search_path = public as $$
declare p po_contract_policy; v_total numeric; v_miss text;
begin
  if not w3_app_user() or new.blanket_id is not null then return new; end if;
  select * into p from po_contract_policy where org_id = new.org_id;
  if p.id is null or not (p.stages_enabled or p.terms_enabled) then return new; end if;
  v_total := coalesce(po_net_in(new.id, p.currency), 0);
  if v_total < p.gate_threshold then return new; end if;
  if exists (select 1 from proc_deviations d where d.po_id = new.id and d.status = 'approved' and d.deviation_type = 'contract_gate') then return new; end if;
  if p.stages_enabled then
    select string_agg(t.name_en, ', ' order by t.sort) into v_miss from contract_step_templates t
     where t.org_id = new.org_id and t.active and t.required and t.before_approval
       and not exists (select 1 from po_contract_steps s where s.po_id = new.id and s.step_code = t.code);
    if v_miss is not null then
      raise exception 'CONTRACT: contract steps not done before approval: %.', v_miss;
    end if;
  end if;
  if p.terms_enabled then
    if not exists (select 1 from po_terms x where x.po_id = new.id and x.ld_pct_per_week is not null and x.warranty_months is not null
                    and nullif(btrim(coalesce(x.acceptance_criteria, '')), '') is not null) then
      raise exception 'TERMS: enter the delay damages, warranty and acceptance terms before the order goes to approval.';
    end if;
    select string_agg(c.title_en, ', ' order by c.sort) into v_miss from contract_clause_library c
     where c.org_id = new.org_id and c.active and c.required and c.min_amount <= v_total
       and not exists (select 1 from po_clause_checks k where k.po_id = new.id and k.clause_code = c.code);
    if v_miss is not null then
      raise exception 'TERMS: required contract clauses are not checked: %.', v_miss;
    end if;
  end if;
  return new;
end $$;
create trigger w4_po_contract_gate before update of status on public.po
  for each row when (old.status is distinct from new.status and (new.status = 'waiting' or (new.status = 'approved' and old.status = 'draft')))
  execute function public.po_contract_gate();

-- Orders with the stages rule on, no signed copy, and an approved / paid invoice or approved more than N days ago.
create or replace view public.v_po_unsigned with (security_invoker = true) as
select o.id as po_id, o.org_id, o.number, o.title, o.vendor_id, o.project_id, 'payment'::text as reason, a.approved_on,
  (select min(i.invoice_date) from public.invoices i where i.po_id = o.id and i.status in ('approved', 'paid')) as since
from public.po o
join public.po_contract_policy p on p.org_id = o.org_id and p.stages_enabled
join lateral (select max(x.decided_at)::date as approved_on from public.po_approvals x where x.po_id = o.id and x.decision = 'approved') a on a.approved_on >= p.stages_from
where o.status in ('approved', 'closed')
  and not exists (select 1 from public.po_contract_steps s join public.contract_step_templates t on t.org_id = s.org_id and t.code = s.step_code and t.is_signed_marker where s.po_id = o.id)
  and exists (select 1 from public.invoices i where i.po_id = o.id and i.status in ('approved', 'paid'))
union all
select o.id, o.org_id, o.number, o.title, o.vendor_id, o.project_id, 'waiting'::text, a.approved_on, a.approved_on
from public.po o
join public.po_contract_policy p on p.org_id = o.org_id and p.stages_enabled
join lateral (select max(x.decided_at)::date as approved_on from public.po_approvals x where x.po_id = o.id and x.decision = 'approved') a on a.approved_on >= p.stages_from
where o.status = 'approved' and o.blanket_id is null
  and a.approved_on < current_date - p.unsigned_days
  and not exists (select 1 from public.po_contract_steps s join public.contract_step_templates t on t.org_id = s.org_id and t.code = s.step_code and t.is_signed_marker where s.po_id = o.id)
  and not exists (select 1 from public.invoices i where i.po_id = o.id and i.status in ('approved', 'paid'));
revoke all on public.v_po_unsigned from anon;
grant select on public.v_po_unsigned to authenticated, service_role;

-- ═════════════ M24 · Payment plan tied to milestone, delivery or acceptance ═════════════
alter table public.po_payment_plan add column if not exists trigger_type text not null default 'date' check (trigger_type in ('date', 'milestone', 'delivery', 'acceptance'));
alter table public.po_payment_plan add column if not exists milestone_id uuid references public.milestones(id) on delete set null;
alter table public.po_payment_plan add column if not exists pct numeric(6,2) check (pct between 0 and 100);
alter table public.po_payment_plan add column if not exists status text not null default 'not_due' check (status in ('not_due', 'due', 'claimed', 'paid'));
alter table public.po_payment_plan add column if not exists accepted_at date;
alter table public.po_payment_plan add column if not exists accepted_by uuid references auth.users(id);
create index if not exists po_payment_plan_milestone on public.po_payment_plan(milestone_id) where milestone_id is not null;

-- Has every goods line of the order arrived (net of returns to the vendor)? Services are left out.
create or replace function public.po_delivery_complete(p_po uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(bool_and(coalesce((select sum(s.received - s.vendor_returned) from inventory_summary s where s.po_line_id = pl.id), 0) >= pl.qty - 1e-6), false)
    from po_lines pl where pl.po_id = p_po and not pl.deleted and coalesce(pl.material_type, 'permanent') <> 'service';
$$;
revoke all on function public.po_delivery_complete(uuid) from public, anon;
grant execute on function public.po_delivery_complete(uuid) to authenticated, service_role;

-- Why a plan line is not due yet (null = its condition is met).
create or replace function public.po_plan_condition(p_type text, p_po uuid, p_milestone uuid, p_accepted date) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_actual date; v_found boolean;
begin
  if p_type = 'milestone' then
    if p_milestone is null then return 'no milestone is linked'; end if;
    select actual_date, true into v_actual, v_found from milestones where id = p_milestone;
    if not coalesce(v_found, false) or v_actual is null then return 'the milestone is not completed'; end if;
  elsif p_type = 'delivery' then
    if not po_delivery_complete(p_po) then return 'the goods have not been fully received'; end if;
  elsif p_type = 'acceptance' then
    if p_accepted is null then return 'the acceptance is not recorded'; end if;
  end if;
  return null;
end $$;
revoke all on function public.po_plan_condition(text, uuid, uuid, date) from public, anon;
grant execute on function public.po_plan_condition(text, uuid, uuid, date) to authenticated, service_role;

create or replace function public.po_plan_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_why text; v_app boolean := w3_app_user();
begin
  if v_app and new.trigger_type in ('milestone', 'acceptance') and new.milestone_id is not null
     and not exists (select 1 from milestones m where m.id = new.milestone_id and m.doc_type = 'po' and m.doc_id = new.po_id) then
    raise exception 'PLAN: the milestone does not belong to this order.';
  end if;
  if tg_op = 'INSERT' then
    if v_app then new.status := 'not_due'; new.accepted_at := null; new.accepted_by := null; end if;
    return new;
  end if;
  if new.accepted_at is distinct from old.accepted_at then
    if v_app then
      if not has_perm(old.org_id, 'procurement.payment_plan.accept') then
        raise exception 'PLAN: recording acceptance needs the acceptance right.';
      end if;
      new.accepted_by := case when new.accepted_at is null then null else auth.uid() end;
    end if;
    if new.accepted_at is not null and new.trigger_type = 'acceptance' and old.status = 'not_due' then new.status := 'due'; end if;
  end if;
  if v_app and old.status <> 'not_due'
     and (new.trigger_type, new.milestone_id, new.amount) is distinct from (old.trigger_type, old.milestone_id, old.amount) then
    raise exception 'PLAN: a payment line that is already due or paid cannot change its trigger or amount.';
  end if;
  if new.status is distinct from old.status and v_app then
    if (old.status, new.status) not in (('not_due', 'due'), ('due', 'claimed'), ('due', 'paid'), ('claimed', 'paid'), ('due', 'not_due'), ('claimed', 'due')) then
      raise exception 'PLAN: a payment line cannot move from % to %.', old.status, new.status;
    end if;
    if new.status = 'due' and old.status = 'not_due' then
      v_why := po_plan_condition(new.trigger_type, new.po_id, new.milestone_id, new.accepted_at);
      if v_why is not null then raise exception 'PLAN: this payment line is not due yet: %.', v_why; end if;
    end if;
  end if;
  return new;
end $$;
create trigger w4_po_plan_guard before insert or update on public.po_payment_plan for each row execute function public.po_plan_guard();

-- A completed milestone makes its payment lines due.
create or replace function public.milestone_plan_due() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update po_payment_plan set status = 'due' where milestone_id = new.id and trigger_type = 'milestone' and status = 'not_due';
  return null;
end $$;
create trigger w4_milestone_plan_due after update of actual_date on public.milestones
  for each row when (new.doc_type = 'po' and new.actual_date is not null and old.actual_date is distinct from new.actual_date)
  execute function public.milestone_plan_due();

-- Delivery-triggered lines become due once the goods have arrived (called from the contract tab).
create or replace function public.po_plan_refresh(p_po uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or (select org_id from po where id = p_po) is distinct from current_org() then return 0; end if;
  if not po_delivery_complete(p_po) then return 0; end if;
  update po_payment_plan set status = 'due' where po_id = p_po and trigger_type = 'delivery' and status = 'not_due';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.po_plan_refresh(uuid) from public, anon;
grant execute on function public.po_plan_refresh(uuid) to authenticated, service_role;

-- ═════════════ M117 · MR quality gate ═════════════
alter table public.category_codes add column if not exists critical_spec boolean not null default false;
alter table public.mr_lines add column if not exists standard_ref text;
alter table public.mr_lines add column if not exists sample_required boolean not null default false;
alter table public.mr_lines add column if not exists acceptance_test text;
alter table public.mr_lines add column if not exists spec_doc_id uuid references public.dc_documents(id) on delete set null;
grant select (standard_ref, sample_required, acceptance_test, spec_doc_id) on public.mr_lines to authenticated;
create index if not exists mr_lines_spec_doc on public.mr_lines(spec_doc_id) where spec_doc_id is not null;

create or replace view public.mr_lines_r with (security_invoker = true) as
select t.id, t.mr_id, t.item_no, t.rev, t.description, t.material_type, t.item_code, t.cost_code, t.wps_code, t.qty, t.unit,
  (public.price_mr_lines(t.id))::numeric(18,4) as est_unit_price,
  t.currency, t.ros_date, t.tag_no, t.drawing_no, t.notes, t.deleted, t.created_at, t.buyer, t.manufacturer, t.system_code,
  t.size_info, t.supplier_part_no, t.material_info, t.stock_code, t.rfq_qty, t.entered_qty, t.entered_unit, t.work_code, t.org_id,
  t.standard_ref, t.sample_required, t.acceptance_test, t.spec_doc_id
from public.mr_lines t;
grant select on public.mr_lines_r to authenticated, service_role;

-- A requisition of a critical category cannot be sent for approval while a line has no standard / specification.
create or replace function public.mr_quality_gate() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_miss text;
begin
  if not w3_app_user() or new.category_code is null then return new; end if;
  if not exists (select 1 from category_codes c where c.code = new.category_code and c.critical_spec) then return new; end if;
  select string_agg(trim(trailing '.' from trim(trailing '0' from l.item_no::text)), ', ' order by l.item_no) into v_miss from mr_lines l
   where l.mr_id = new.id and not l.deleted and nullif(btrim(coalesce(l.standard_ref, '')), '') is null and l.spec_doc_id is null;
  if v_miss is not null then
    raise exception 'QGATE: lines % need a standard or specification reference (critical category %).', v_miss, new.category_code;
  end if;
  return new;
end $$;
create trigger w4_mr_quality_gate before update of status on public.mr
  for each row when (old.status is distinct from new.status and new.status in ('waiting', 'approved'))
  execute function public.mr_quality_gate();

-- (Category codes are shared by all organisations: no org_id on category_codes, so the flag is company-wide.)
-- Acceptance of a goods receipt by the originator of each critical requisition it contains.
create table public.mr_receipt_acceptance (
  doc_id     uuid not null references public.stock_docs(id) on delete cascade,
  mr_id      uuid not null references public.mr(id) on delete cascade,
  org_id     uuid not null default public.current_org() references public.organizations(id),
  decision   text not null check (decision in ('accepted', 'rejected')),
  note       text,
  decided_by uuid default auth.uid() references auth.users(id),
  decided_at timestamptz not null default now(),
  primary key (doc_id, mr_id),
  check (decision = 'accepted' or length(btrim(coalesce(note, ''))) >= 5)
);
create index mr_receipt_acceptance_org on public.mr_receipt_acceptance(org_id);
create index mr_receipt_acceptance_mr on public.mr_receipt_acceptance(mr_id);
create trigger aa_fill_org before insert or update on public.mr_receipt_acceptance for each row execute function public.core_fill_org('doc_id:stock_docs', 'mr_id:mr');
alter table public.mr_receipt_acceptance enable row level security;
revoke all on public.mr_receipt_acceptance from anon;
create policy org_wall on public.mr_receipt_acceptance as restrictive for all to public
  using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.mr_receipt_acceptance for select to authenticated using (public.is_org_member(org_id));
create policy add on public.mr_receipt_acceptance for insert to authenticated
  with check (decided_by = auth.uid() and (public.has_perm(org_id, 'procurement.mr_quality.accept_any')
    or exists (select 1 from public.mr m where m.id = mr_id and m.originator = auth.uid())));
create policy change on public.mr_receipt_acceptance for update to authenticated
  using (public.has_perm(org_id, 'procurement.mr_quality.accept_any') or exists (select 1 from public.mr m where m.id = mr_id and m.originator = auth.uid()))
  with check (decided_by = auth.uid());

create or replace function public.mr_receipt_acceptance_touch() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  if tg_op = 'UPDATE' then new.doc_id := old.doc_id; new.mr_id := old.mr_id; end if;
  select status into v_status from stock_docs where id = new.doc_id;
  if w3_app_user() and v_status = 'approved' then raise exception 'QGATE: the receipt is already approved; the acceptance cannot change.'; end if;
  if auth.uid() is not null then new.decided_by := auth.uid(); end if;
  new.decided_at := now();
  return new;
end $$;
create trigger mr_receipt_acceptance_touch before insert or update on public.mr_receipt_acceptance for each row execute function public.mr_receipt_acceptance_touch();

-- Receipt lines that belong to a critical-category requisition: one row per receipt and requisition.
create or replace view public.v_receipt_acceptance with (security_invoker = true) as
select d.id as doc_id, d.number as doc_number, d.status as doc_status, d.doc_date, d.org_id,
  m.id as mr_id, m.number as mr_number, m.originator, m.project_id, a.decision, a.note, a.decided_by, a.decided_at
from public.stock_docs d
join lateral (select distinct ml.mr_id from public.stock_moves sm
                join public.inventory_items i on i.id = sm.inventory_item_id
                join public.po_lines pl on pl.id = i.po_line_id
                join public.mr_lines ml on ml.id = pl.mr_line_id
               where sm.doc_id = d.id) x on true
join public.mr m on m.id = x.mr_id
join public.category_codes c on c.code = m.category_code and c.critical_spec
left join public.mr_receipt_acceptance a on a.doc_id = d.id and a.mr_id = m.id
where d.doc_type = 'receipt';
revoke all on public.v_receipt_acceptance from anon;
grant select on public.v_receipt_acceptance to authenticated, service_role;

create or replace function public.wh_receipt_accept_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if not w3_app_user() then return new; end if;
  for r in select mr_number, decision from v_receipt_acceptance where doc_id = new.id loop
    if r.decision is null then
      raise exception 'QGATE: receipt % has items of critical requisition %; its originator must accept them before approval.', new.number, r.mr_number;
    elsif r.decision = 'rejected' then
      raise exception 'QGATE: the originator of requisition % rejected receipt %.', r.mr_number, new.number;
    end if;
  end loop;
  return new;
end $$;
create trigger w4_receipt_accept before update of status on public.stock_docs
  for each row when (new.doc_type = 'receipt' and new.status = 'approved' and old.status is distinct from 'approved')
  execute function public.wh_receipt_accept_guard();

-- ═════════════ M122 · Vendor claims and offset register ═════════════
create table public.vendor_claims (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  vendor_id   uuid not null references public.vendors(id),
  po_id       uuid references public.po(id) on delete set null,
  invoice_id  uuid references public.invoices(id) on delete set null,
  ncr_id      uuid references public.ncr(id) on delete set null,
  stock_doc_id uuid references public.stock_docs(id) on delete set null,
  kind        text not null check (kind in ('overbilling', 'fx_difference', 'return', 'damage', 'penalty', 'advance_refund')),
  amount      numeric(18,2) not null check (amount > 0),     -- owed by the vendor to us
  currency    text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  status      text not null default 'open' check (status in ('open', 'agreed', 'credit_note', 'offset', 'refunded', 'written_off')),
  due_date    date,
  owner       uuid references auth.users(id),
  notes       text,
  created_by  uuid default auth.uid() references auth.users(id),
  created_at  timestamptz not null default now(),
  closed_by   uuid references auth.users(id),
  closed_at   timestamptz,
  check (status <> 'written_off' or length(btrim(coalesce(notes, ''))) >= 5)
);
create index vendor_claims_org on public.vendor_claims(org_id);
create index vendor_claims_vendor on public.vendor_claims(vendor_id);
create index vendor_claims_po on public.vendor_claims(po_id);
create index vendor_claims_invoice on public.vendor_claims(invoice_id);
create index vendor_claims_ncr on public.vendor_claims(ncr_id);
create index vendor_claims_doc on public.vendor_claims(stock_doc_id);
create index vendor_claims_open on public.vendor_claims(vendor_id, due_date) where status in ('open', 'agreed');
create trigger aa_fill_org before insert or update on public.vendor_claims for each row
  execute function public.core_fill_org('vendor_id:vendors', 'po_id:po', 'invoice_id:invoices', 'ncr_id:ncr', 'stock_doc_id:stock_docs');

create table public.vendor_reconciliations (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null default public.current_org() references public.organizations(id),
  vendor_id      uuid not null references public.vendors(id),
  as_of          date not null default current_date,
  currency       text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  our_balance    numeric(18,2) not null,
  vendor_balance numeric(18,2) not null,
  diff           numeric(18,2) generated always as (our_balance - vendor_balance) stored,
  notes          text,
  created_by     uuid default auth.uid() references auth.users(id),
  created_at     timestamptz not null default now()
);
create index vendor_reconciliations_org on public.vendor_reconciliations(org_id);
create index vendor_reconciliations_vendor on public.vendor_reconciliations(vendor_id);
create trigger aa_fill_org before insert or update on public.vendor_reconciliations for each row execute function public.core_fill_org('vendor_id:vendors');

do $$
declare t text;
begin
  foreach t in array array['vendor_claims','vendor_reconciliations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy org_wall on public.%I as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()))', t);
    execute format('create policy read on public.%I for select to authenticated using (public.is_org_member(org_id))', t);
    execute format('create policy add on public.%I for insert to authenticated with check (public.has_perm(org_id, ''procurement.vendor_claims.change''))', t);
    execute format('create policy change on public.%I for update to authenticated using (public.has_perm(org_id, ''procurement.vendor_claims.change'')) with check (public.has_perm(org_id, ''procurement.vendor_claims.change''))', t);
  end loop;
end $$;
create policy remove on public.vendor_claims for delete to authenticated using (status = 'open' and public.has_perm(org_id, 'procurement.vendor_claims.change'));
create policy remove on public.vendor_reconciliations for delete to authenticated using (public.has_perm(org_id, 'procurement.vendor_claims.change'));

-- Insert: always open, creator = the user. Update: closing needs the settle right; a closed claim is frozen.
create or replace function public.vendor_claim_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_closing boolean;
begin
  if tg_op = 'INSERT' then
    if w3_app_user() then new.status := 'open'; new.closed_by := null; new.closed_at := null; new.created_by := auth.uid(); end if;
    new.created_at := now();
    return new;
  end if;
  new.created_by := old.created_by; new.created_at := old.created_at; new.org_id := old.org_id; new.vendor_id := old.vendor_id;
  v_closing := new.status in ('credit_note', 'offset', 'refunded', 'written_off');
  if old.status in ('credit_note', 'offset', 'refunded', 'written_off') then
    if w3_app_user() then raise exception 'CLAIM: this claim is closed and cannot be changed.'; end if;
    return new;
  end if;
  if v_closing and w3_app_user() then
    if not has_perm(old.org_id, 'procurement.vendor_claims.settle') then
      raise exception 'CLAIM: closing, offsetting or writing off a claim needs the settle right.';
    end if;
  end if;
  if v_closing then new.closed_by := coalesce(auth.uid(), new.closed_by); new.closed_at := now();
  else new.closed_by := null; new.closed_at := null; end if;
  return new;
end $$;
create trigger vendor_claim_guard before insert or update on public.vendor_claims for each row execute function public.vendor_claim_guard();

-- Open balance and ageing per vendor and currency (ageing by the date the claim was recorded).
create or replace view public.v_vendor_claim_balance with (security_invoker = true) as
select c.org_id, c.vendor_id, c.currency,
  sum(c.amount) as open_amount,
  count(*) as open_count,
  coalesce(sum(c.amount) filter (where c.due_date < current_date), 0) as overdue_amount,
  coalesce(sum(c.amount) filter (where current_date - c.created_at::date <= 30), 0) as age_0_30,
  coalesce(sum(c.amount) filter (where current_date - c.created_at::date between 31 and 60), 0) as age_31_60,
  coalesce(sum(c.amount) filter (where current_date - c.created_at::date between 61 and 90), 0) as age_61_90,
  coalesce(sum(c.amount) filter (where current_date - c.created_at::date > 90), 0) as age_90_plus,
  min(c.due_date) as first_due
from public.vendor_claims c
where c.status in ('open', 'agreed')
group by c.org_id, c.vendor_id, c.currency;
revoke all on public.v_vendor_claim_balance from anon;
grant select on public.v_vendor_claim_balance to authenticated, service_role;

insert into ops.schema_versions(version) values ('0097_orders_contracts_receiving') on conflict do nothing;
notify pgrst, 'reload schema';
