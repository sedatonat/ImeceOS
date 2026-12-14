-- 0098: insight (Wave 4 · Builder C).
--   M58   v_mr_line_status: one row per MR line with its stage (MR → RFQ → PO → shipped → received → issued) and
--         mr_line_stage_counts() for the tab counters.
--   M62   qc_findings.closed_at (set when a corrective action is closed) so the CARCLOSE KPI can measure days to close.
--   M66   KPI dictionary rows LATEMR, CANC, NCRCLOSE, CARCLOSE (computed in src/lib/kpi-insight.ts).
--   M124  NCR / CAR cause catalogue extended (supplier, procedure, training, inspection, personnel, supervision, material).
--   M73   sod_conflicts(org): users who hold two permissions that should not sit with one person (organisation-wide or
--         on one project). Needs core.sod.view.
--   c02_1 red_flags(org): irregularity flags that need data the screens cannot read (shared bank account, repeated round
--         invoices, order approved by its own originator, new vendor paid fast). Never returns the account number.
--         Needs core.red_flags.view. The board screen also lists flags computed elsewhere (split orders, unacknowledged
--         orders, expiring documents, late milestones, pending deviations).
-- Additive only. Both functions return nothing (no error) without their right. Admin users see them through the
-- ".view" rule of _decide(). Nothing here blocks a write, so seeds and imports are not affected.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('core.sod.view','core','Segregation-of-duties report: view','Görev ayrılığı raporu: görüntüle'),
  ('core.red_flags.view','core','Red-flag board: view database flags','Kırmızı bayrak panosu: veritabanı bayraklarını görüntüle')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('core.sod.view'), ('core.red_flags.view')) k(key)
  where p.is_system and p.code = 'org_admin'
on conflict do nothing;

-- ═════════════ M58 · MR line status list ═════════════
-- Stage keys (in process order): mr_draft, mr_approval, mr_approved (approved, no RFQ / order yet), rfq, awarded
-- (RFQ awarded, no order yet), po_approval, ordered, shipped, qc_hold, received, part_issued, issued, cancelled.
-- received_qty is net of vendor returns. Shipments belong to the order, not to the line, so the shipment columns are
-- the newest shipment of the line's latest order. promised_date is the ORIGINAL committed date (v_vendor_perf_lines).
create or replace view public.v_mr_line_status with (security_invoker = true) as
with inv as materialized (
  select s.po_line_id, sum(s.received) as received, sum(s.withdrawn) as withdrawn, sum(s.vendor_returned) as vret
    from public.inventory_summary s where s.po_line_id is not null group by s.po_line_id
), hold as materialized (
  select it.po_line_id, sum(greatest(x.qty - coalesce(x.released_qty, 0) - coalesce(x.rejected_qty, 0), 0)) as hold_qty
    from public.wh_qc_holds x join public.inventory_items it on it.id = x.inventory_item_id
   where x.status = 'pending' and it.po_line_id is not null group by it.po_line_id
), perf as materialized (
  select vp.po_line_id, vp.committed_date from public.v_vendor_perf_lines vp
), pol as (
  select p.mr_line_id, p.id as po_line_id, p.qty, o.id as po_id, o.number as po_number, o.status as po_status, o.created_at as po_created,
         v.name as vendor_name,
         coalesce(i.received, 0) - coalesce(i.vret, 0) as received, coalesce(i.withdrawn, 0) as withdrawn, coalesce(h.hold_qty, 0) as hold_qty,
         coalesce(vp.committed_date, o.delivery_date, p.ros_date) as promised_date
    from public.po_lines_r p
    join public.po o on o.id = p.po_id
    left join public.vendors v on v.id = o.vendor_id
    left join inv i on i.po_line_id = p.id
    left join hold h on h.po_line_id = p.id
    left join perf vp on vp.po_line_id = p.id
   where not p.deleted and p.mr_line_id is not null and o.status not in ('cancelled', 'declined')
), agg as (
  select mr_line_id, count(*) as po_count, sum(qty) as ordered_qty, sum(received) as received_qty, sum(withdrawn) as issued_qty, sum(hold_qty) as qc_hold_qty,
         min(promised_date) as promised_date,
         (array_agg(po_id order by po_created desc))[1] as po_id, (array_agg(po_number order by po_created desc))[1] as po_number,
         (array_agg(po_status order by po_created desc))[1] as po_status, (array_agg(vendor_name order by po_created desc))[1] as vendor_name
    from pol group by mr_line_id
), rq as (
  select rl.mr_line_id, (array_agg(r.number order by r.created_at desc))[1] as rfq_number, (array_agg(r.status order by r.created_at desc))[1] as rfq_status
    from public.rfq_lines rl join public.rfq_r r on r.id = rl.rfq_id group by rl.mr_line_id
), sh as (
  select s.po_id, (array_agg(s.scn order by s.created_at desc))[1] as shipment_number, (array_agg(s.status order by s.created_at desc))[1] as shipment_status,
         bool_or(s.status <> 'at_site') as in_transit
    from public.shipments s where s.po_id is not null group by s.po_id
), base as (
  select l.id as mr_line_id, l.mr_id, m.org_id, m.project_id, m.job_no, m.number as mr_number, m.status as mr_status, l.item_no, l.description, l.stock_code,
         l.qty, l.unit, l.buyer, coalesce(nullif(trim(coalesce(b.first_name, '') || ' ' || coalesce(b.last_name, '')), ''), b.email) as buyer_name,
         coalesce(l.ros_date, m.ros_date) as ros_date, m.urgency,
         rq.rfq_number, rq.rfq_status,
         a.po_id, a.po_number, a.po_status, a.vendor_name, coalesce(a.ordered_qty, 0) as ordered_qty, a.promised_date,
         sh.shipment_number, sh.shipment_status, coalesce(sh.in_transit, false) as in_transit,
         coalesce(a.received_qty, 0) as received_qty, coalesce(a.qc_hold_qty, 0) as qc_hold_qty, coalesce(a.issued_qty, 0) as issued_qty
    from public.mr_lines_r l
    join public.mr m on m.id = l.mr_id
    left join public.profiles b on b.id = l.buyer
    left join agg a on a.mr_line_id = l.id
    left join rq on rq.mr_line_id = l.id
    left join sh on sh.po_id = a.po_id
   where not l.deleted
)
select b.mr_line_id, b.mr_id, b.org_id, b.project_id, b.job_no, b.mr_number, b.mr_status, b.item_no, b.description, b.stock_code, b.qty, b.unit,
       b.buyer, b.buyer_name, b.ros_date, b.urgency, b.rfq_number, b.rfq_status, b.po_id, b.po_number, b.po_status, b.vendor_name, b.ordered_qty,
       b.promised_date, b.shipment_number, b.shipment_status, b.received_qty, b.qc_hold_qty, b.issued_qty,
       greatest(b.qty - b.received_qty, 0) as balance_qty,
       (b.ros_date - current_date) as days_to_ros,
       case
         when b.mr_status = 'declined' then 'cancelled'
         when b.mr_status = 'draft' then 'mr_draft'
         when b.mr_status = 'waiting' then 'mr_approval'
         when b.po_id is not null and b.received_qty > 0 and b.issued_qty >= b.received_qty then 'issued'
         when b.po_id is not null and b.received_qty > 0 and b.qc_hold_qty > 0 then 'qc_hold'
         when b.po_id is not null and b.received_qty > 0 and b.issued_qty > 0 then 'part_issued'
         when b.po_id is not null and b.received_qty > 0 then 'received'
         when b.po_id is not null and b.in_transit then 'shipped'
         when b.po_id is not null and b.po_status in ('draft', 'waiting') then 'po_approval'
         when b.po_id is not null then 'ordered'
         when b.rfq_status = 'open' then 'rfq'
         when b.rfq_number is not null then 'awarded'
         else 'mr_approved'
       end as stage
  from base b;
grant select on public.v_mr_line_status to authenticated, service_role;

-- Counts for the stage tabs in one pass (RLS applies: security invoker).
create or replace function public.mr_line_stage_counts(p_job text default null) returns table(stage text, n bigint)
language sql stable security invoker set search_path = public as $$
  select v.stage, count(*) from public.v_mr_line_status v where p_job is null or v.job_no = p_job group by v.stage;
$$;
grant execute on function public.mr_line_stage_counts(text) to authenticated, service_role;

-- ═════════════ M62 · Corrective-action close time ═════════════
alter table public.qc_findings add column if not exists closed_at timestamptz;
update public.qc_findings set closed_at = verified_at::timestamptz where status = 'CLOSED' and closed_at is null and verified_at is not null;

create or replace function public.qc_finding_closed_at() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'CLOSED' and (tg_op = 'INSERT' or old.status is distinct from 'CLOSED') then
    new.closed_at := coalesce(new.closed_at, now());
  elsif new.status <> 'CLOSED' then
    new.closed_at := null;     -- reopened
  end if;
  return new;
end $$;
drop trigger if exists qc_finding_closed_at on public.qc_findings;
create trigger qc_finding_closed_at before insert or update of status on public.qc_findings
  for each row execute function public.qc_finding_closed_at();

-- ═════════════ M66 · KPI dictionary ═════════════
insert into public.kpi_definitions(code, name, family, formula, source, weighting, target_pct, weight) values
 ('LATEMR','Late requisitions','Supply','Approved MRs whose time from approval to the required-on-site date is shorter than the package lead time + approval weeks + inspection weeks (procurement schedule). Does not depend on the urgency the requester declared. MRs without a schedule are not counted. Lower is better.','mr, mr_approvals, proc_schedule','count',null,0),
 ('CANC','Cancelled order share','Supply','Approved or closed orders (and cancelled ones) that were cancelled or lost lines after approval / all such orders. Lower is better.','po, po_lines','count',null,0),
 ('NCRCLOSE','NCR time to close (days)','Quality','Average days from NCR creation to close, for NCRs closed in the period. Lower is better.','ncr','count',null,0),
 ('CARCLOSE','Corrective action close time (days)','Quality','Average days from audit finding (CAR) creation to close, for findings closed in the period. Lower is better.','qc_findings','count',null,0)
on conflict (code) do nothing;

-- ═════════════ M124 · Cause catalogue ═════════════
insert into public.qc_root_causes(code, category, name, sort) values
  ('SUP-01', 'SUPPLIER', 'Tedarikçi: sevk / markalama hatası', 90),
  ('SUP-02', 'SUPPLIER', 'Tedarikçi: imalat hatası', 91),
  ('SUP-03', 'SUPPLIER', 'Tedarikçi: fabrika muayenesi yetersiz', 92),
  ('SUP-04', 'SUPPLIER', 'Tedarikçi: eksik belge / sertifika', 93),
  ('PRC-01', 'PROCEDURE', 'Prosedür yok / güncel değil', 100),
  ('PRC-02', 'PROCEDURE', 'Prosedüre uyulmadı', 101),
  ('TRN-01', 'TRAINING', 'Eğitim eksik', 110),
  ('INS-01', 'INSPECTION', 'Muayene atlandı / geç yapıldı', 120),
  ('INS-02', 'INSPECTION', 'Muayene hatası (yanlış kabul)', 121),
  ('PER-01', 'PERSONNEL', 'Personel hatası', 130),
  ('SPV-01', 'SUPERVISION', 'Gözetim eksikliği', 140),
  ('MAT-04', 'MATERIAL', 'Tanımlama / izlenebilirlik eksik', 33),
  ('MAT-05', 'MATERIAL', 'Miktar eksik', 34)
on conflict (code) do nothing;

-- ═════════════ M73 · Segregation-of-duties conflicts ═════════════
-- Default conflict pairs. Both keys must exist in permissions; a pair with a missing key is ignored.
create or replace function public.sod_default_rules() returns table(code text, perm_a text, perm_b text, reason text)
language sql immutable as $$
  select * from (values
    ('MR_REQ_APPR',   'procurement.mr.create',          'procurement.mr_approvals.decide',   'Can raise and approve a requisition'),
    ('PO_CREATE_APPR','procurement.po.create',          'procurement.po.approve',            'Can create and approve an order'),
    ('PO_CREATE_DEC', 'procurement.po.create',          'procurement.po_approvals.decide',   'Can create an order and decide its approval step'),
    ('PO_APPR_RECV',  'procurement.po.approve',         'warehouse.receipt.post',            'Can approve an order and post its goods receipt'),
    ('PO_CREATE_RECV','procurement.po.create',          'warehouse.receipt.post',            'Can create an order and post its goods receipt'),
    ('VENDOR_PO',     'procurement.vendors.create',     'procurement.po.create',             'Can create a vendor and place orders with it'),
    ('VENDOR_APPR',   'procurement.vendors.change',     'procurement.po.approve',            'Can change vendor data and approve orders'),
    ('RFQ_UNLOCK',    'procurement.rfq.change',         'procurement.bid_eval.unlock',       'Can change an RFQ and unlock its evaluation criteria'),
    ('DEV_REQ_APPR',  'procurement.deviations.request', 'procurement.deviations.approve',    'Can request and approve a procedure deviation'),
    ('STOCK_DOC_APPR','warehouse.stock_docs.create',    'warehouse.stock_doc_approvals.decide','Can create and approve a stock document'),
    ('COUNT_ADJUST',  'warehouse.cycle_counts.create',  'warehouse.stock_doc_approvals.decide','Can run a stock count and approve the adjustment'),
    ('QC_HOLD_RECV',  'warehouse.receipt.post',         'warehouse.qc_holds.change',         'Can post a receipt and release its QC hold')
  ) v(code, perm_a, perm_b, reason)
  where exists (select 1 from public.permissions p where p.key = v.perm_a) and exists (select 1 from public.permissions p where p.key = v.perm_b);
$$;

-- One row per user, rule and scope. project_id null = the whole organisation; a project row appears only when the
-- conflict exists on that project and not already organisation-wide. is_admin = holds the organisation-admin profile.
create or replace function public.sod_conflicts(p_org uuid default public.current_org())
returns table(user_id uuid, rule_code text, perm_a text, perm_b text, reason text, project_id uuid, is_admin boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_org is null or not has_perm(p_org, 'core.sod.view') then return; end if;
  return query
  with mem as (
    select m.id as member_id, m.user_id as uid,
           exists (select 1 from member_profiles mp join access_profiles ap on ap.id = mp.profile_id and ap.is_system and ap.code = 'org_admin'
                    where mp.member_id = m.id and mp.unit_id is null and mp.project_id is null) as adm
      from org_members m where m.org_id = p_org and m.status = 'active' and m.kind = 'member'
  ), r as (select * from sod_default_rules()),
  org_wide as (
    select mem.uid, r.code, r.perm_a, r.perm_b, r.reason, mem.adm
      from mem cross join r
     where (select d.allowed from _decide(mem.uid, p_org, r.perm_a, null, null) d)
       and (select d.allowed from _decide(mem.uid, p_org, r.perm_b, null, null) d)
  ), per_project as (
    select mem.uid, r.code, r.perm_a, r.perm_b, r.reason, mem.adm, pr.id as pid
      from mem cross join r cross join (select x.id from projects x where x.org_id = p_org) pr
     where not exists (select 1 from org_wide o where o.uid = mem.uid and o.code = r.code)
       and (select d.allowed from _decide(mem.uid, p_org, r.perm_a, null, pr.id) d)
       and (select d.allowed from _decide(mem.uid, p_org, r.perm_b, null, pr.id) d)
  )
  select o.uid, o.code, o.perm_a, o.perm_b, o.reason, null::uuid, o.adm from org_wide o
  union all
  select pp.uid, pp.code, pp.perm_a, pp.perm_b, pp.reason, pp.pid, pp.adm from per_project pp;
end $$;
revoke all on function public.sod_conflicts(uuid) from public, anon;
grant execute on function public.sod_conflicts(uuid) to authenticated, service_role;

-- ═════════════ Red flags that need protected data ═════════════
-- flag: shared_account | round_invoices | self_approved_po | new_vendor_paid_fast. severity: r red, a amber.
-- p_fast_days: a vendor whose first paid invoice comes this many days after the vendor was created.
create or replace function public.red_flags(p_org uuid default public.current_org(), p_fast_days int default 14, p_round_min int default 3, p_days int default 90)
returns table(flag text, severity text, ref_type text, ref_id uuid, label text, detail text, flag_date date)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or p_org is null or not has_perm(p_org, 'core.red_flags.view') then return; end if;
  return query
  -- (a) the same bank account on more than one vendor; the number itself is never returned
  select 'shared_account'::text, 'r'::text, 'vendor'::text, v.id, v.name,
         'Shares a bank account with ' || (c.n - 1) || ' other vendor(s)', v.created_at::date
    from vendors v
    join (select upper(regexp_replace(x.bank_iban, '\s', '', 'g')) as k, count(*) as n
            from vendors x where x.org_id = p_org and coalesce(trim(x.bank_iban), '') <> '' group by 1 having count(*) > 1) c
      on c.k = upper(regexp_replace(v.bank_iban, '\s', '', 'g'))
   where v.org_id = p_org
  union all
  -- (f) round-number invoices that repeat: whole thousands, at least p_round_min in the last 12 months
  select 'round_invoices', 'a', 'vendor', v.id, v.name,
         g.n || ' invoices in whole thousands in the last 12 months', g.last_date
    from (select i.vendor_id, count(*) as n, max(i.invoice_date) as last_date from invoices i
           where i.org_id = p_org and i.vendor_id is not null and i.net_amount >= 1000 and i.net_amount = trunc(i.net_amount) and mod(i.net_amount, 1000) = 0
             and i.invoice_date >= current_date - 365
           group by i.vendor_id having count(*) >= p_round_min) g
    join vendors v on v.id = g.vendor_id
  union all
  -- (c) an order approved by the user who is its originator, in the last p_days days
  select 'self_approved_po', 'r', 'po', o.id, o.number,
         'Approved by its own originator', max(a.decided_at)::date
    from po o join po_approvals a on a.po_id = o.id and a.decision = 'approved' and a.approver = o.originator
   where o.org_id = p_org and o.originator is not null and a.decided_at >= now() - make_interval(days => p_days)
   group by o.id, o.number
  union all
  -- (d) a vendor paid within p_fast_days of being created
  select 'new_vendor_paid_fast', 'a', 'vendor', v.id, v.name,
         'First paid invoice ' || (f.first_paid - v.created_at::date) || ' day(s) after the vendor was created', f.first_paid
    from vendors v
    join (select i.vendor_id, min(i.paid_date) as first_paid from invoices i where i.org_id = p_org and i.paid_date is not null group by i.vendor_id) f on f.vendor_id = v.id
   where v.org_id = p_org and f.first_paid - v.created_at::date between 0 and p_fast_days;
end $$;
revoke all on function public.red_flags(uuid, int, int, int) from public, anon;
grant execute on function public.red_flags(uuid, int, int, int) to authenticated, service_role;

insert into ops.schema_versions(version) values ('0098_insight_status_flags_sod') on conflict do nothing;
notify pgrst, 'reload schema';
