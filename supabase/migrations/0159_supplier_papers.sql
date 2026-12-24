-- 0159 · Papers of the suppliers, and who decides in purchasing.
-- A clearance is valid for a month. With one warning of 30 days for every paper it was "ending soon" from the day it came, and an expired paper left the alert centre silently.
-- The warning now follows the life of the paper: a quarter of it, at least 7 and at most 30 days before the end.
create or replace function public.vendor_doc_warn_on(p_signed date, p_until date) returns date
language sql immutable as $$ select p_until - least(30, greatest(7, coalesce((p_until - p_signed) / 4, 30))) $$;

create or replace function public.payment_doc_state(p_org uuid, p_vendor uuid, p_project uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j order by x.kind), '[]') from (
    select r.kind, jsonb_build_object('kind', r.kind, 'until', d.valid_until, 'state', case when d.id is null then 'missing' when d.valid_until < public.core_today() then 'expired'
        when public.vendor_doc_warn_on(d.signed_on, d.valid_until) <= public.core_today() then 'soon' else 'ok' end) as j
      from payment_doc_rules r
        left join lateral (select v.id, v.signed_on, v.valid_until from vendor_documents v where v.org_id = p_org and v.vendor_id = p_vendor and v.kind = r.kind and (v.scope = 'company' or (v.scope = 'project' and v.project_id = p_project))
          order by v.valid_until desc nulls first limit 1) d on true
      where r.org_id = p_org and r.kind <> 'sgk_month' and (r.applies_to = 'all' or exists (select 1 from po o where o.org_id = p_org and o.vendor_id = p_vendor and o.po_type = 'SC' and o.status not in ('draft', 'declined', 'cancelled')))
    union all
    select r.kind, jsonb_build_object('kind', r.kind, 'until', null, 'state', g.state) from payment_doc_rules r cross join lateral (select pr_firm_gap(p_org, p_vendor, p_project) as state) g where r.org_id = p_org and r.kind = 'sgk_month' and g.state is not null) x
$$;
revoke all on function public.payment_doc_state(uuid, uuid, uuid) from public, anon, authenticated;

-- The paper that counts: of each kind and scope only the newest; the earlier ones are history.
create or replace view public.v_vendor_docs_now with (security_invoker = true) as
  select distinct on (d.vendor_id, d.kind, d.scope, d.project_id, d.rfq_id) d.id, d.org_id, d.vendor_id, v.name as vendor_name, v.status as vendor_status, d.kind, d.scope, d.project_id, d.rfq_id, d.number, d.signed_on, d.valid_until,
         public.vendor_doc_warn_on(d.signed_on, d.valid_until) as warn_on
    from public.vendor_documents d join public.vendors v on v.id = d.vendor_id
   order by d.vendor_id, d.kind, d.scope, d.project_id, d.rfq_id, d.valid_until desc nulls first, d.created_at desc;
revoke all on public.v_vendor_docs_now from anon;
grant select on public.v_vendor_docs_now to authenticated;

-- Approving a blanket agreement, letting a site join one, accepting a deviation from the rules and qualifying a supplier belong to the person who runs purchasing.
-- Until now every member could approve agreements with the standard profile, and nobody but the administrator could decide on deviations.
create or replace function public.core_purchasing_profile(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into access_profiles(org_id, code, name) values (p_org, 'purchasing_lead', 'Satın alma yönetimi') on conflict (org_id, code) do nothing returning id into v;
  if v is null then return; end if;   -- only once: what an administrator changes later stays
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, v, k.key from permissions k where k.key in ('procurement.ba.decide', 'procurement.ba_requests.decide', 'procurement.ba.view_confidential', 'procurement.deviations.approve', 'procurement.prequal.decide', 'procurement.quote_policy.change', 'procurement.po_reserves.attach')
  on conflict do nothing;
end $$;
revoke all on function public.core_purchasing_profile(uuid) from public, anon, authenticated;
-- A company opened from now on gets the profile too, and its standard profile comes without these three decisions; from the existing ones they are taken once.
do $do$ declare d text := pg_get_functiondef('public.core_standard_profile(uuid)'::regprocedure); a text := $a$'maliyet.expenses.decide')$a$; begin
  if position('procurement.prequal.decide' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_standard_profile'; end if;
    execute replace(d, a, $b$'maliyet.expenses.decide','procurement.ba.decide','procurement.ba_requests.decide','procurement.prequal.decide')$b$); end if;
end $do$;
delete from public.profile_permissions x using public.access_profiles a
 where a.id = x.profile_id and a.code = 'standard' and x.permission in ('procurement.ba.decide', 'procurement.ba_requests.decide', 'procurement.prequal.decide');
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := 'perform rk_defaults(p_org);'; begin
  if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
  if position('core_purchasing_profile' in d) = 0 then execute replace(d, a, a || ' perform core_purchasing_profile(p_org);'); end if;
end $do$;
select public.core_purchasing_profile(id) from public.organizations;

-- The notice about a punch item writes its day as every other text does: day.month.year.
do $do$ declare d text := pg_get_functiondef('public.qc_punch_notify()'::regprocedure); a text := $a$' · due ' || new.due_date$a$; begin
  if position(a in d) = 0 and position('DD.MM.YYYY' in d) = 0 then raise exception 'patch: qc_punch_notify'; end if;
  execute replace(d, a, $b$' · due ' || to_char(new.due_date, 'DD.MM.YYYY')$b$);
end $do$;

insert into ops.schema_versions(version) values ('0159_supplier_papers') on conflict do nothing;
