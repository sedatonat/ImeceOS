-- Documents a company wants to see before it pays: which kinds, for whom, and what is missing at the moment of payment.
-- The payment is never blocked. What was missing is written on the payment, so it can be answered for later.
alter table public.vendor_documents drop constraint vendor_documents_kind_check;
alter table public.vendor_documents add constraint vendor_documents_kind_check check (kind in ('nda', 'code_of_conduct', 'anti_bribery', 'iso9001', 'iso14001', 'iso45001', 'ce', 'tse',
  'tax_certificate', 'activity_certificate', 'financial_statement', 'insurance', 'sgk_clearance', 'tax_clearance', 'payroll', 'other'));

insert into public.permissions(key, module, name_en, name_tr) values
  ('maliyet.payment_doc_rules.manage', 'maliyet', 'Documents before payment: choose which are required', 'Ödeme öncesi belgeler: hangileri gerekli, belirle')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, 'maliyet.payment_doc_rules.manage' from public.access_profiles p where (p.is_system and p.code = 'org_admin') or p.code = 'finance_approver'
on conflict do nothing;

create table public.payment_doc_rules (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  kind       text not null check (kind in ('insurance', 'sgk_clearance', 'tax_clearance', 'payroll', 'tax_certificate', 'activity_certificate', 'iso45001')),
  applies_to text not null default 'subcontract' check (applies_to in ('subcontract', 'all')),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz,
  unique (org_id, kind)
);
create index payment_doc_rules_updated_by on public.payment_doc_rules(updated_by);
create trigger zz_touch before insert or update on public.payment_doc_rules for each row execute function public.core_touch();
alter table public.payment_doc_rules enable row level security;
revoke all on public.payment_doc_rules from anon;
create policy org_wall on public.payment_doc_rules as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy ext_wall on public.payment_doc_rules as restrictive for all to public using (not (select public.core_is_external())) with check (not (select public.core_is_external()));
create policy read on public.payment_doc_rules for select to authenticated using (public.is_org_member(org_id));
create policy add on public.payment_doc_rules for insert to authenticated with check (public.has_perm(org_id, 'maliyet.payment_doc_rules.manage'));
create policy change on public.payment_doc_rules for update to authenticated using (public.has_perm(org_id, 'maliyet.payment_doc_rules.manage')) with check (public.has_perm(org_id, 'maliyet.payment_doc_rules.manage'));
create policy remove on public.payment_doc_rules for delete to authenticated using (public.has_perm(org_id, 'maliyet.payment_doc_rules.manage'));
-- The usual set for subcontractors, as a start.
insert into public.payment_doc_rules(org_id, kind) select o.id, k from public.organizations o cross join unnest(array['insurance', 'sgk_clearance', 'tax_clearance']) k on conflict do nothing;

-- One line per required document: ok | soon (30 days) | expired | missing. A document of the company or of this project counts, the one valid longest wins.
create or replace function public.payment_doc_state(p_org uuid, p_vendor uuid, p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'until', d.valid_until, 'state', case when d.id is null then 'missing' when d.valid_until < current_date then 'expired'
      when d.valid_until <= current_date + 30 then 'soon' else 'ok' end) order by r.kind), '[]')
  from payment_doc_rules r
    left join lateral (select v.id, v.valid_until from vendor_documents v where v.org_id = p_org and v.vendor_id = p_vendor and v.kind = r.kind and (v.scope = 'company' or (v.scope = 'project' and v.project_id = p_project))
      order by v.valid_until desc nulls first limit 1) d on true
  where r.org_id = p_org and (r.applies_to = 'all' or exists (select 1 from po o where o.org_id = p_org and o.vendor_id = p_vendor and o.po_type = 'SC' and o.status not in ('draft', 'declined', 'cancelled')))
$$;
revoke all on function public.payment_doc_state(uuid, uuid, uuid) from public, anon, authenticated;

-- For the screens: the vendor and project pairs asked for, or (without a list) every vendor the rules apply to.
create or replace function public.payment_doc_checks(p_pairs jsonb default null) returns table(vendor_id uuid, project_id uuid, docs jsonb)
language plpgsql stable security definer set search_path = public as $$
declare org uuid := current_org();
begin
  if org is null or not is_org_member(org) or core_is_external() then return; end if;
  if p_pairs is not null then
    return query select distinct on (x.v, x.p) x.v, x.p, payment_doc_state(org, x.v, x.p)
      from (select (e->>'v')::uuid as v, (e->>'p')::uuid as p from jsonb_array_elements(p_pairs) e limit 1000) x join vendors on vendors.id = x.v and vendors.org_id = org;
  else
    return query select s.id, null::uuid, s.d from (select v.id, payment_doc_state(org, v.id, null) as d from vendors v
      where v.org_id = org and exists (select 1 from po o where o.vendor_id = v.id and o.status in ('approved', 'closed'))) s where s.d <> '[]';
  end if;
end $$;
revoke all on function public.payment_doc_checks(jsonb) from public, anon;
grant execute on function public.payment_doc_checks(jsonb) to authenticated, service_role;

alter table public.fin_payments add column doc_gaps jsonb;   -- required documents that were missing or expired when this was paid
create or replace function public.fin_payment_docs() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid; p uuid; o uuid; g jsonb;
begin
  if new.invoice_id is not null then select vendor_id, project_id, org_id into v, p, o from invoices where id = new.invoice_id;
  else select k.vendor_id, k.project_id, h.org_id into v, p, o from hakedis h join po k on k.id = h.po_id where h.id = new.hakedis_id; end if;
  select jsonb_agg(x) into g from jsonb_array_elements(payment_doc_state(o, v, p)) x where x->>'state' in ('missing', 'expired');
  new.doc_gaps := g;
  return new;
end $$;
create trigger ab_payment_docs before insert on public.fin_payments for each row execute function public.fin_payment_docs();
revoke all on function public.fin_payment_docs() from public, anon, authenticated;

-- An invoice or progress payment can also be marked as paid without a payment record; then the gaps are kept on the record itself.
alter table public.invoices add column doc_gaps jsonb, add column doc_gaps_on date;
alter table public.hakedis add column doc_gaps jsonb, add column doc_gaps_on date;
create or replace function public.paid_record_docs() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid; p uuid; g jsonb; was text := case when tg_op = 'UPDATE' then old.status end;
begin
  if new.status is distinct from 'paid' then new.doc_gaps := null; new.doc_gaps_on := null; return new; end if;
  if was = 'paid' then new.doc_gaps := old.doc_gaps; new.doc_gaps_on := old.doc_gaps_on; return new; end if;
  new.doc_gaps := null; new.doc_gaps_on := null;
  if exists (select 1 from fin_payments f where coalesce(f.invoice_id, f.hakedis_id) = new.id) then return new; end if;   -- kept on the payment
  if tg_table_name = 'invoices' then v := new.vendor_id; p := new.project_id;
  else select vendor_id, project_id into v, p from po where id = new.po_id; end if;
  select jsonb_agg(x) into g from jsonb_array_elements(payment_doc_state(new.org_id, v, p)) x where x->>'state' in ('missing', 'expired');
  if g is not null then new.doc_gaps := g; new.doc_gaps_on := current_date; end if;
  return new;
end $$;
revoke all on function public.paid_record_docs() from public, anon, authenticated;
create trigger zy_paid_docs before insert or update on public.invoices for each row execute function public.paid_record_docs();
create trigger zy_paid_docs before insert or update on public.hakedis for each row execute function public.paid_record_docs();

-- Everything that was paid with a gap, from either way of paying.
create view public.v_paid_with_gaps with (security_invoker = true) as
select f.id, coalesce(i.vendor_id, o.vendor_id) as vendor_id, coalesce(i.invoice_no, o.number || ' #' || h.period_no) as ref, f.paid_on, f.amount, coalesce(i.currency, o.currency) as currency, f.doc_gaps
from public.fin_payments f left join public.invoices i on i.id = f.invoice_id left join public.hakedis h on h.id = f.hakedis_id left join public.po o on o.id = h.po_id where f.doc_gaps is not null
union all select i.id, i.vendor_id, i.invoice_no, i.doc_gaps_on, round(i.net_amount + i.vat_amount, 2), i.currency, i.doc_gaps from public.invoices i where i.doc_gaps is not null
union all select h.id, o.vendor_id, o.number || ' #' || h.period_no, h.doc_gaps_on, v.payable, o.currency, h.doc_gaps
from public.hakedis h join public.po o on o.id = h.po_id left join public.v_hakedis_payable v on v.id = h.id where h.doc_gaps is not null;
revoke all on public.v_paid_with_gaps from anon;
grant select on public.v_paid_with_gaps to authenticated, service_role;

insert into ops.schema_versions(version) values ('0132_payment_documents') on conflict do nothing;
