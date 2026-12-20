-- 0111: report views (/app/reports) and saved templates of the RFQ report designer.
--   Every view is security_invoker: row level security (organisation wall) and the price lock apply to the reader.
--   Prices come from the "_r" views and the price-walled tables, so they are empty without the right.
-- Additive: new functions, views and one table.

-- ───────────── Helpers ─────────────
create or replace function public.rp_name(p uuid) returns text
language sql stable security invoker set search_path = public as $$
  select coalesce(nullif(trim(coalesce(first_name,'')||' '||coalesce(last_name,'')),''), email) from profiles where id = p;
$$;
-- Price of one unit of a currency in TRY on a day (latest rate not after it).
create or replace function public.rp_fx(p_currency text, p_date date) returns numeric
language sql stable security invoker set search_path = public as $$
  select case when upper(p_currency) in ('TRY', 'TL') then 1::numeric else
    (select rate_try from exchange_rates where currency = p_currency and rate_date <= coalesce(p_date, current_date) order by rate_date desc limit 1) end;
$$;
revoke all on function public.rp_name(uuid), public.rp_fx(text, date) from public, anon;
grant execute on function public.rp_name(uuid), public.rp_fx(text, date) to authenticated, service_role;

-- ───────────── One row per requisition line ─────────────
create view public.rp_mr_line with (security_invoker = true) as
select l.id, m.org_id, m.id as mr_id, m.project_id, pr.job_no as project_code, m.number as mr_number, m.number as mr_number_2, m.title, m.status as mr_status,
  m.created_at::date as mr_date, m.status_changed_at::date as status_change_date, case when m.status = 'closed' then m.status_changed_at::date end as mr_closure_date,
  (select max(a.decided_at)::date from public.mr_approvals a where a.mr_id = m.id and m.status in ('approved', 'closed')) as approved_date,
  public.rp_name(m.originator) as originator, m.budget_item as blio, m.remarks, m.blocked, m.urgency,
  l.item_no, l.rev, l.description, l.notes as item_notes, l.material_type, l.stock_code, l.cost_code, l.tag_no, l.qty, l.unit,
  l.est_unit_price, l.currency, coalesce(l.ros_date, m.ros_date) as ros_date, public.rp_name(l.buyer) as buyer, null::text as subdivision,
  null::text as blio_user,
  coalesce((select sum(p.qty) from public.po_lines p where p.mr_line_id = l.id and not p.deleted), 0) as po_qty,
  l.qty - coalesce((select sum(p.qty) from public.po_lines p where p.mr_line_id = l.id and not p.deleted), 0) as remaining_qty
from public.mr_lines_r l join public.mr m on m.id = l.mr_id left join public.projects pr on pr.id = m.project_id
where not l.deleted;

-- ───────────── One row per order line ─────────────
create view public.rp_po_line with (security_invoker = true) as
with base as (
  select l.id, o.org_id, o.id as po_id, o.project_id, pr.job_no as project_code, o.number as po_number, o.title as po_title, o.status as po_status,
    o.rev as po_rev, o.po_type, coalesce(o.opening_date, o.created_at::date) as po_date, o.delivery_date as po_etd, o.currency, o.vendor_id,
    o.division, o.budget_item, o.remarks as po_remarks, o.revision_reason, o.bidding_type, o.blanket_id, o.seq as po_seq,
    case when o.status = 'closed' then o.status_changed_at::date end as po_closure_date,
    public.rp_name(coalesce(o.originator, o.created_by)) as po_originator,
    v.name as vendor_name, v.country as vendor_country, v.city as vendor_city, v.address as vendor_address,
    v.details->>'state' as vendor_state, v.details->>'zip' as vendor_zip,
    l.mr_line_id, l.item_no, l.description, l.qty, l.unit, l.unit_price, l.vat_pct, l.cost_code, l.stock_code, l.material_type,
    coalesce(l.ros_date, ml.ros_date) as ros_date, l.drawing_no, l.tag_no, l.manufacturer, l.supplier_part_no, l.system_code, l.size_info, l.material_info,
    public.rp_name(l.buyer) as buyer, coalesce(l.category_code, ml.category_code, m.category_code) as category_code,
    l.stock_status, l.is_closed, l.initial_supply_days, l.current_supply_days, l.classification_1, l.classification_2,
    m.id as mr_id, m.number as mr_number, m.rev as mr_rev, m.title as mr_title, public.rp_name(m.originator) as mr_originator, m.budget_item as mr_blio,
    m.created_at::date as mr_date, m.urgency,
    ml.item_no as mr_item_no, ml.qty as mr_qty, ml.unit as mr_unit, ml.currency as mr_currency, ml.est_unit_price as mr_est_unit_price,
    (select max(a.decided_at)::date from public.po_approvals a where a.po_id = o.id and o.status in ('approved', 'closed')) as approved_date
  from public.po_lines_r l
  join public.po o on o.id = l.po_id
  left join public.projects pr on pr.id = o.project_id
  left join public.vendors v on v.id = o.vendor_id
  left join public.mr_lines_r ml on ml.id = l.mr_line_id
  left join public.mr m on m.id = ml.mr_id
  where not l.deleted
), rec as (
  select po_line_id, sum(received) as received_qty, sum(withdrawn + debited) as issued_qty, sum(returned) as returned_qty, sum(in_stock) as in_stock_qty
  from public.inventory_summary where po_line_id is not null group by po_line_id
), off as (
  select po_line_id, max(official_unit) as official_unit, sum(official_qty) / nullif(sum(qty), 0) as ratio
  from public.inventory_items_r where po_line_id is not null group by po_line_id
), shp as (
  select i.po_line_id, sum(i.qty) as shipped_qty,
    string_agg(distinct c.transport_mode, ', ') as transport_mode, min(c.etd) as etd, min(c.atd) as atd
  from public.pack_items i join public.packs k on k.id = i.pack_id join public.shipments s on s.id = k.shipment_id
  left join public.consignments c on c.id = s.consignment_id
  where i.po_line_id is not null group by i.po_line_id
), inv as (
  select x.po_line_id, sum(x.qty) as invoiced_qty, sum(x.qty * x.unit_price) as invoiced_amount,
    string_agg(distinct h.currency, ', ') as invoice_currency, string_agg(distinct h.invoice_no, ', ') as invoice_nos
  from public.invoice_lines x join public.invoices h on h.id = x.invoice_id where x.po_line_id is not null group by x.po_line_id
), cur as (
  select org_id, max(reporting_currency) as def_currency from public.fin_company_settings group by org_id
)
select b.*, cc.name as category_name, cd.name as cost_code_description,
  coalesce(rec.received_qty, 0) as received_qty, coalesce(rec.issued_qty, 0) as issued_qty, coalesce(rec.returned_qty, 0) as returned_qty,
  coalesce(rec.in_stock_qty, 0) as in_stock_qty, greatest(b.qty - coalesce(rec.received_qty, 0), 0) as balance_qty,
  round(100 * coalesce(rec.received_qty, 0) / nullif(b.qty, 0), 1) as received_pct,
  coalesce(shp.shipped_qty, 0) as shipped_qty, shp.transport_mode, shp.etd, shp.atd,
  inv.invoiced_qty, inv.invoiced_amount, inv.invoice_currency, inv.invoice_nos,
  round(b.qty * b.unit_price, 2) as total_price, round(b.qty * b.unit_price * b.vat_pct / 100, 2) as vat_total,
  round(b.qty * b.unit_price * (1 + b.vat_pct / 100), 2) as total_with_vat,
  round(b.mr_qty * b.mr_est_unit_price, 2) as mr_est_total,
  round(public.rp_fx(b.currency, b.po_date) / nullif(public.rp_fx('USD', b.po_date), 0), 6) as usd_rate,
  round(b.qty * b.unit_price * public.rp_fx(b.currency, b.po_date) / nullif(public.rp_fx('USD', b.po_date), 0), 2) as usd_amount,
  coalesce(cur.def_currency, 'TRY') as def_currency,
  coalesce(fs.currency, cur.def_currency, 'TRY') as project_currency,
  null::text as po_type_class, null::text as schedule_b, null::text as eccn,
  b.unit as phys_unit, off.official_unit, round(coalesce(rec.received_qty, 0) * off.ratio, 3) as off_received_qty
from base b
left join rec on rec.po_line_id = b.id
left join off on off.po_line_id = b.id
left join shp on shp.po_line_id = b.id
left join inv on inv.po_line_id = b.id
left join cur on cur.org_id = b.org_id
left join public.fin_settings fs on fs.project_id = b.project_id
left join public.category_codes cc on cc.code = b.category_code and cc.org_id = b.org_id
left join public.cost_codes cd on cd.code = b.cost_code and cd.org_id = b.org_id;

-- ───────────── Requisition line × order line (flow chart, item inquiry, MR based stock) ─────────────
create view public.rp_mr_po with (security_invoker = true) as
select m.id::text || ':' || coalesce(p.id::text, '') as id, m.org_id, m.project_id, m.project_code, m.mr_id, m.mr_number, m.mr_number_2, m.title, m.mr_status,
  m.originator, m.blio, m.item_no as mr_item_no, m.mr_date, m.ros_date, m.remarks, m.mr_closure_date, m.blocked, m.description as mr_description,
  m.qty as mr_qty, m.unit as mr_unit, m.material_type, coalesce(p.buyer, m.buyer) as buyer, coalesce(p.stock_code, m.stock_code) as stock_code,
  coalesce(p.cost_code, m.cost_code) as cost_code, coalesce(p.description, m.description) as description,
  p.po_id, p.po_number, p.po_date, p.po_title, p.po_closure_date, p.vendor_name, p.item_no as po_item_no, p.description as po_description,
  p.qty as po_qty, p.unit as po_unit, p.unit_price as po_unit_price, p.total_price as po_total_price, p.currency as po_currency, p.po_remarks,
  p.transport_mode, p.etd, p.atd, p.received_qty, p.issued_qty, p.in_stock_qty, p.invoiced_qty, p.invoice_nos,
  greatest(p.qty - coalesce(p.invoiced_qty, 0), 0) as to_be_invoiced_qty, p.balance_qty as to_be_received_qty,
  round(p.balance_qty * p.unit_price, 2) as to_be_received_amount,
  res.reserve_unit, res.official_unit,
  round(p.received_qty * res.off_ratio, 3) as off_received_qty, round(p.issued_qty * res.off_ratio, 3) as off_issued_qty,
  round(p.in_stock_qty * res.off_ratio, 3) as off_stock_qty,
  pay.last_payment_date, round(100 * pay.paid / nullif(pay.po_gross, 0), 1) as payment_pct,
  wh.warehouses, wh.locations
from public.rp_mr_line m
left join public.rp_po_line p on p.mr_line_id = m.id
left join lateral (
  select max(i.unit) as reserve_unit, max(i.official_unit) as official_unit, sum(i.official_qty) / nullif(sum(i.qty), 0) as off_ratio
  from public.inventory_items_r i where i.po_line_id = p.id
) res on true
left join lateral (
  select max(f.paid_on) as last_payment_date, sum(f.amount) as paid,
    (select sum(x.qty * x.unit_price * (1 + x.vat_pct / 100)) from public.po_lines_r x where x.po_id = p.po_id and not x.deleted) as po_gross
  from public.fin_payments f join public.invoices h on h.id = f.invoice_id where h.po_id = p.po_id
) pay on true
left join lateral (
  select string_agg(distinct w.code, ', ') as warehouses, string_agg(distinct lc.code, ', ') as locations
  from public.stock_balance sb join public.inventory_items_r i on i.id = sb.inventory_item_id
  join public.warehouses w on w.id = sb.warehouse_id left join public.locations lc on lc.id = sb.location_id
  where i.po_line_id = p.id
) wh on true;

-- ───────────── Requisition line × request for quotation (without approved RFQ) ─────────────
create view public.rp_mr_rfq with (security_invoker = true) as
select m.id::text || ':' || coalesce(r.id::text, '') as id, m.project_id, m.project_code, m.mr_number, m.mr_number_2, m.item_no, m.rev, m.qty, m.po_qty, m.unit,
  m.originator, m.blio, m.buyer, m.title, m.mr_status, m.mr_date, m.status_change_date, m.description,
  r.number as rfq_number, r.status as rfq_status, r.created_at::date as rfq_date
from public.rp_mr_line m
left join lateral (
  select q.id, q.number, q.status, q.created_at from public.rfq_lines rl join public.rfq_r q on q.id = rl.rfq_id where rl.mr_line_id = m.id
) r on true
where m.mr_status = 'approved' and not exists (
  select 1 from public.rfq_lines rl join public.rfq_r q on q.id = rl.rfq_id where rl.mr_line_id = m.id and q.status = 'awarded');

-- ───────────── Approvals ─────────────
create view public.rp_mr_approvals with (security_invoker = true) as
select a.id, m.project_id, pr.job_no as project_code, m.number, m.title, m.status, m.created_at::date as doc_date, m.ros_date, m.urgency,
  (a.decision = 'approved') as is_approved, a.role_name, public.rp_name(a.approver) as approved_by,
  (select public.rp_name(d.from_user) from public.delegations d where d.to_user = a.approver and d.role_name = a.role_name
     and a.decided_at::date between d.start_date and d.end_date limit 1) as behalf_of,
  a.decided_at::date as approved_on, a.step
from public.mr_approvals a join public.mr m on m.id = a.mr_id left join public.projects pr on pr.id = m.project_id;

create view public.rp_po_approvals with (security_invoker = true) as
select a.id, o.project_id, pr.job_no as project_code, o.number, o.title, o.status, coalesce(o.opening_date, o.created_at::date) as doc_date,
  x.ros_date, x.urgency, (a.decision = 'approved') as is_approved, a.role_name, public.rp_name(a.approver) as approved_by,
  (select public.rp_name(d.from_user) from public.delegations d where d.to_user = a.approver and d.role_name = a.role_name
     and a.decided_at::date between d.start_date and d.end_date limit 1) as behalf_of,
  a.decided_at::date as approved_on, a.step
from public.po_approvals a join public.po o on o.id = a.po_id left join public.projects pr on pr.id = o.project_id
left join lateral (
  select min(coalesce(l.ros_date, ml.ros_date)) as ros_date,
    case max(case m.urgency when 'critical' then 3 when 'urgent' then 2 when 'normal' then 1 end) when 3 then 'critical' when 2 then 'urgent' when 1 then 'normal' end as urgency
  from public.po_lines l left join public.mr_lines ml on ml.id = l.mr_line_id left join public.mr m on m.id = ml.mr_id
  where l.po_id = o.id and not l.deleted
) x on true;

-- Documents in approval: the step being waited for and how long it has been waiting.
create view public.rp_mr_pending with (security_invoker = true) as
select m.id, m.project_id, pr.job_no as project_code, m.number, m.title, m.created_at::date as doc_date, m.ros_date, m.urgency,
  s.role_name as pending_on,
  current_date - coalesce((select max(a.decided_at) from public.mr_approvals a where a.mr_id = m.id), m.status_changed_at, m.created_at)::date as duration_days
from public.mr m left join public.projects pr on pr.id = m.project_id
left join lateral (select a.role_name from public.mr_approvals a where a.mr_id = m.id and a.decision = 'waiting' order by a.step limit 1) s on true
where m.status = 'waiting';

create view public.rp_po_pending with (security_invoker = true) as
select o.id, o.project_id, pr.job_no as project_code, o.number, o.title, coalesce(o.opening_date, o.created_at::date) as doc_date, x.ros_date, x.urgency,
  s.role_name as pending_on,
  current_date - coalesce((select max(a.decided_at) from public.po_approvals a where a.po_id = o.id), o.status_changed_at, o.created_at)::date as duration_days
from public.po o left join public.projects pr on pr.id = o.project_id
left join lateral (select a.role_name from public.po_approvals a where a.po_id = o.id and a.decision = 'waiting' order by a.step limit 1) s on true
left join lateral (
  select min(coalesce(l.ros_date, ml.ros_date)) as ros_date,
    case max(case m.urgency when 'critical' then 3 when 'urgent' then 2 when 'normal' then 1 end) when 3 then 'critical' when 2 then 'urgent' when 1 then 'normal' end as urgency
  from public.po_lines l left join public.mr_lines ml on ml.id = l.mr_line_id left join public.mr m on m.id = ml.mr_id
  where l.po_id = o.id and not l.deleted
) x on true
where o.status = 'waiting';

create view public.rp_pending_mr_po with (security_invoker = true) as
select v.id, 'MR'::text as doc_kind, m.project_id, pr.job_no as project_code, v.number, v.title, v.status, v.created_at::date as doc_date,
  null::text as vendor_name, v.est_total as total, null::text as currency
from public.v_mr v join public.mr m on m.id = v.id left join public.projects pr on pr.id = m.project_id where v.status in ('draft', 'waiting')
union all
select v.id, 'PO', o.project_id, pr.job_no, v.number, v.title, v.status, v.created_at::date, v.vendor_name, v.gross_total, v.currency
from public.v_po v join public.po o on o.id = v.id left join public.projects pr on pr.id = o.project_id where v.status in ('draft', 'waiting');

-- ───────────── Order level ─────────────
create view public.rp_po with (security_invoker = true) as
select o.po_id as id, o.project_id, o.project_code, o.po_number, o.po_rev, o.po_title, o.po_status, o.po_type, o.po_date, o.approved_date, o.po_originator,
  o.vendor_name, o.vendor_country, o.vendor_city, o.currency, o.budget_item, o.po_closure_date,
  case when o.blanket_id is not null then o.po_seq end as release_no,
  o.mr_numbers, o.material_types, o.po_amount, o.grand_total, o.project_currency,
  round(o.po_amount * public.rp_fx(o.currency, o.po_date) / nullif(public.rp_fx(o.project_currency, o.po_date), 0), 2) as po_amount_project,
  round(o.grand_total * public.rp_fx(o.currency, o.po_date) / nullif(public.rp_fx(o.project_currency, o.po_date), 0), 2) as grand_total_project,
  o.received_pct, o.received_total, o.reserve_currency, o.po_etd,
  o.shipped_amount, round(100 * o.shipped_amount / nullif(o.po_amount, 0), 1) as shipped_pct,
  pay.payment_amount, pay.payment_date
from (
  select l.po_id, l.project_id, l.project_code, l.po_number, l.po_rev, l.po_title, l.po_status, l.po_type, l.po_date, l.approved_date, l.po_originator,
    l.vendor_name, l.vendor_country, l.vendor_city, l.currency, l.budget_item, l.po_closure_date, l.blanket_id, l.po_seq, l.project_currency,
    string_agg(distinct l.mr_number, ', ') as mr_numbers, string_agg(distinct l.material_type, ', ') as material_types,
    sum(l.total_price) as po_amount, sum(l.total_with_vat) as grand_total,
    round(100 * sum(least(l.received_qty, l.qty)) / nullif(sum(l.qty), 0), 1) as received_pct,
    round(sum(l.received_qty * l.unit_price), 2) as received_total,
    case when sum(l.received_qty) > 0 then l.currency end as reserve_currency,
    coalesce(l.po_etd, min(l.etd)) as po_etd, sum(l.shipped_qty * l.unit_price) as shipped_amount
  from public.rp_po_line l
  group by l.po_id, l.project_id, l.project_code, l.po_number, l.po_rev, l.po_title, l.po_status, l.po_type, l.po_date, l.approved_date, l.po_originator,
    l.vendor_name, l.vendor_country, l.vendor_city, l.currency, l.budget_item, l.po_closure_date, l.blanket_id, l.po_seq, l.po_etd, l.project_currency
) o
left join lateral (
  select sum(f.amount) as payment_amount, max(f.paid_on) as payment_date
  from public.fin_payments f join public.invoices h on h.id = f.invoice_id where h.po_id = o.po_id
) pay on true;

create view public.rp_po_cost_code with (security_invoker = true) as
select l.po_id::text || ':' || coalesce(l.cost_code, '') as id, l.project_id, l.project_code, l.po_number, l.po_date, l.po_title, l.po_status,
  l.cost_code, l.cost_code_description, sum(l.usd_amount) as usd_amount, l.currency, sum(l.total_price) as amount,
  l.vendor_name, l.vendor_address, l.vendor_state, l.vendor_zip, l.vendor_city, l.vendor_country, l.po_remarks as note_1, null::text as note_2,
  (l.po_status = 'closed') as is_closed
from public.rp_po_line l
group by l.po_id, l.project_id, l.project_code, l.po_number, l.po_date, l.po_title, l.po_status, l.cost_code, l.cost_code_description, l.currency,
  l.vendor_name, l.vendor_address, l.vendor_state, l.vendor_zip, l.vendor_city, l.vendor_country, l.po_remarks;

create view public.rp_cost_code with (security_invoker = true) as
select coalesce(l.project_id::text, '') || ':' || coalesce(l.cost_code, '') || ':' || l.currency || ':' || (l.po_status in ('approved', 'closed'))::text as id,
  l.project_id, l.project_code, l.cost_code as name, l.cost_code_description as description, sum(l.total_price) as total_cost, l.currency,
  (l.po_status in ('approved', 'closed')) as approved
from public.rp_po_line l
group by l.project_id, l.project_code, l.cost_code, l.cost_code_description, l.currency, (l.po_status in ('approved', 'closed'));

create view public.rp_cost_code_all with (security_invoker = true) as
select coalesce(l.project_id::text, '') || ':' || coalesce(l.cost_code, '') || ':' || l.currency as id,
  l.project_id, l.project_code, l.cost_code as name, l.cost_code_description as description, sum(l.total_price) as total_cost, l.currency
from public.rp_po_line l
group by l.project_id, l.project_code, l.cost_code, l.cost_code_description, l.currency;

create view public.rp_vendor_commitment_total with (security_invoker = true) as
select coalesce(project_id::text, '') || ':' || coalesce(vendor_name, '') || ':' || currency as id, project_id, project_code, vendor_name,
  count(*) as po_count, sum(po_amount) as po_total, sum(grand_total) as grand_total, currency, sum(received_total) as received_total
from public.rp_po group by project_id, project_code, vendor_name, currency;

create view public.rp_commitment_summary with (security_invoker = true) as
select coalesce(l.project_id::text, '') || ':' || coalesce(l.division, '') || ':' || coalesce(l.material_type, '') || ':' || l.po_status || ':' || l.def_currency as id,
  l.project_id, l.project_code, l.division, l.material_type, l.po_status, l.def_currency,
  round(sum(l.total_price * public.rp_fx(l.currency, l.po_date) / nullif(public.rp_fx(l.def_currency, l.po_date), 0)), 2) as po_total,
  round(sum(l.total_with_vat * public.rp_fx(l.currency, l.po_date) / nullif(public.rp_fx(l.def_currency, l.po_date), 0)), 2) as po_grand_total
from public.rp_po_line l
group by l.project_id, l.project_code, l.division, l.material_type, l.po_status, l.def_currency;

create view public.rp_po_last5_summary with (security_invoker = true) as
select coalesce(l.project_id::text, '') || ':' || extract(year from l.po_date)::text || ':' || coalesce(l.stock_code, l.description) || ':' || l.unit || ':' || l.currency as id,
  l.project_id, l.project_code, extract(year from l.po_date)::int as po_year, l.stock_code, coalesce(l.stock_code_text, l.description) as description,
  count(*) as line_count, sum(l.qty) as qty, l.unit, round(sum(l.total_price) / nullif(sum(l.qty), 0), 4) as avg_unit_price, sum(l.total_price) as total_price, l.currency
from (select x.*, case when x.stock_code is not null then (select s.description from public.stock_codes s where s.code = x.stock_code and s.org_id = x.org_id) end as stock_code_text
      from public.rp_po_line x where x.po_status in ('approved', 'closed') and x.po_date >= current_date - interval '5 years') l
group by l.project_id, l.project_code, extract(year from l.po_date), l.stock_code, coalesce(l.stock_code, l.description), coalesce(l.stock_code_text, l.description), l.unit, l.currency;

create view public.rp_po_invoice with (security_invoker = true) as
select x.id, o.project_id, pr.job_no as project_code, o.number as po_number, o.title as po_title, v.name as vendor_name, l.item_no, x.description,
  h.invoice_no, h.invoice_date, x.qty as invoiced_qty, x.unit_price, x.qty * x.unit_price as amount, h.currency, h.status as invoice_status,
  h.due_date, h.paid_date
from public.invoice_lines x join public.invoices h on h.id = x.invoice_id join public.po o on o.id = h.po_id
left join public.po_lines l on l.id = x.po_line_id left join public.projects pr on pr.id = o.project_id left join public.vendors v on v.id = h.vendor_id;

create view public.rp_po_payment with (security_invoker = true) as
select f.id, o.project_id, pr.job_no as project_code, o.number as po_number, o.title as po_title, v.name as vendor_name, h.invoice_no, h.invoice_date,
  f.paid_on, f.amount, h.currency, f.note
from public.fin_payments f join public.invoices h on h.id = f.invoice_id join public.po o on o.id = h.po_id
left join public.projects pr on pr.id = o.project_id left join public.vendors v on v.id = h.vendor_id;

-- ───────────── Reserves × order lines ─────────────
create view public.rp_reserve with (security_invoker = true) as
with base as (
  select coalesce(i.id::text, '') || ':' || coalesce(l.id::text, '') as id, coalesce(i.org_id, l.org_id) as org_id, i.id as item_id, l.id as po_line_id,
    coalesce(i.project_id, l.project_id) as project_id, i.inv_no, coalesce(i.stock_code, l.stock_code) as stock_code,
    coalesce(i.material_type, l.material_type) as material_type, coalesce(i.classification_1, l.classification_1) as classification_1,
    coalesce(i.classification_2, l.classification_2) as classification_2, coalesce(i.description, l.description) as description,
    l.po_number, l.po_title, l.po_date, l.po_status, l.po_id, l.cost_code, l.item_no as po_item_no, l.description as po_description,
    coalesce(l.vendor_name, v.name) as vendor_name, coalesce(i.manufacturer, l.manufacturer) as manufacturer, coalesce(public.rp_name(i.buyer), l.buyer) as buyer,
    l.mr_id, l.mr_number, l.mr_item_no, l.mr_originator, l.mr_blio, l.mr_qty, l.mr_unit, l.qty as po_qty, l.unit as po_unit,
    coalesce(i.drawing_no, l.drawing_no) as drawing_no, l.ros_date, coalesce(i.supplier_part_no, l.supplier_part_no) as supplier_part_no,
    l.initial_supply_days, l.current_supply_days, l.size_info, i.qty as reserve_qty, coalesce(i.unit, l.unit) as unit,
    i.official_unit, i.official_qty, coalesce(i.currency, l.currency) as currency, coalesce(i.unit_price, l.unit_price) as unit_price,
    i.official_qty / nullif(i.qty, 0) as off_ratio
  from public.inventory_items_r i
  full join public.rp_po_line l on l.id = i.po_line_id
  left join public.vendors v on v.id = i.vendor_id
)
select b.*, pr.job_no as project_code,
  coalesce(s.received, 0) as received_qty, coalesce(s.withdrawn, 0) as withdrawn_qty, coalesce(s.withdrawn + s.debited, 0) as issued_qty,
  coalesce(s.returned, 0) as returned_qty, coalesce(s.in_stock, 0) as in_stock_qty,
  round(coalesce(s.received, 0) * b.off_ratio, 3) as off_received_qty, round(coalesce(s.withdrawn, 0) * b.off_ratio, 3) as off_withdrawn_qty,
  round(coalesce(s.withdrawn + s.debited, 0) * b.off_ratio, 3) as off_issued_qty, round(coalesce(s.returned, 0) * b.off_ratio, 3) as off_returned_qty,
  round(coalesce(s.in_stock, 0) * b.off_ratio, 3) as off_stock_qty,
  round(b.reserve_qty * b.unit_price, 2) as reserve_amount, round(coalesce(s.received, 0) * b.unit_price, 2) as received_amount,
  round(coalesce(s.withdrawn + s.debited, 0) * b.unit_price, 2) as issued_amount, round(coalesce(s.in_stock, 0) * b.unit_price, 2) as stock_amount,
  u.unsatisfactory_qty, u.over_qty, u.short_qty, u.damaged_qty,
  greatest(b.po_qty - coalesce(s.received, 0), 0) as balance_qty, round(b.po_qty * b.unit_price, 2) as po_total_amount,
  null::text as subdivision, b.vendor_name as vendor_name_2, b.mr_number as mr_number_2
from base b
left join public.projects pr on pr.id = b.project_id
left join public.inventory_summary s on s.id = b.item_id
left join lateral (
  select sum(x.qty) filter (where x.uosd_type = 'unsatisfactory') as unsatisfactory_qty, sum(x.qty) filter (where x.uosd_type = 'over') as over_qty,
    sum(x.qty) filter (where x.uosd_type = 'short') as short_qty, sum(x.qty) filter (where x.uosd_type = 'damaged') as damaged_qty
  from public.uosd_items x where x.inventory_item_id = b.item_id
) u on true;

-- ───────────── Warehouse movements ─────────────
create view public.rp_move with (security_invoker = true) as
select m.id, d.id as doc_id, d.doc_type, d.number, d.doc_date, coalesce(d.project_id, r.project_id) as project_id, pr.job_no as project_code,
  d.requested_by, d.issued_by, d.received_by, d.returned_by, d.transferred_by,
  coalesce(d.received_by, d.issued_by, d.returned_by, d.transferred_by) as done_by,
  d.work_order, d.equipment_code, d.invoice_no, d.delivery_note_no, d.notes as doc_notes, m.notes as line_notes, m.serial_no, m.section,
  m.lot_no, m.expiry_date, m.qty, abs(m.qty) as abs_qty, w.code as warehouse_code, w.name as warehouse_name, lc.code as location_code,
  r.item_id, r.inv_no, r.stock_code, r.description, r.material_type, r.classification_1, r.classification_2, r.po_number, r.po_date, r.po_line_id, r.po_item_no,
  r.vendor_name, coalesce(dv.name, r.vendor_name) as supplier_name, r.manufacturer, r.buyer, r.cost_code, r.mr_number, r.mr_number as mr_number_2,
  r.mr_originator, r.mr_blio, r.mr_qty, r.mr_unit, mr.created_at::date as mr_date, mr.title as mr_title, mr.remarks as mr_remarks,
  r.po_qty, r.po_unit, r.reserve_qty, r.received_qty as total_received_qty, r.reserve_qty - r.received_qty as unreceived_qty, r.in_stock_qty,
  r.unit, r.official_unit, r.official_qty,
  round(r.official_qty, 3) as off_reserve_qty, round(r.received_qty * r.off_ratio, 3) as off_total_received_qty,
  round(abs(m.qty) * r.off_ratio, 3) as off_qty, round((r.reserve_qty - r.received_qty) * r.off_ratio, 3) as off_unreceived_qty,
  r.currency, r.unit_price, round(abs(m.qty) * r.unit_price, 2) as amount, round(r.po_qty * r.unit_price, 2) as line_total_amount,
  round(r.unit_price * public.rp_fx(r.currency, d.doc_date) / nullif(public.rp_fx(coalesce(cs.def_currency, 'TRY'), d.doc_date), 0), 4) as def_unit_price,
  round(abs(m.qty) * r.unit_price * public.rp_fx(r.currency, d.doc_date) / nullif(public.rp_fx(coalesce(cs.def_currency, 'TRY'), d.doc_date), 0), 2) as def_amount,
  round(r.unit_price * public.rp_fx(r.currency, d.doc_date) / nullif(public.rp_fx('USD', d.doc_date), 0), 4) as usd_unit_price,
  round(abs(m.qty) * r.unit_price * public.rp_fx(r.currency, d.doc_date) / nullif(public.rp_fx('USD', d.doc_date), 0), 2) as usd_amount,
  coalesce(ret.returned, 0) as returned_from_line, abs(m.qty) - coalesce(ret.returned, 0) as remaining_qty,
  round(coalesce(ret.returned, 0) * r.off_ratio, 3) as off_returned_qty, round((abs(m.qty) - coalesce(ret.returned, 0)) * r.off_ratio, 3) as off_remaining_qty,
  m.expiry_date - current_date as days_to_expiry, d.created_at::date as entry_date
from public.stock_moves m
join public.stock_docs d on d.id = m.doc_id
join public.rp_reserve r on r.item_id = m.inventory_item_id
left join public.projects pr on pr.id = coalesce(d.project_id, r.project_id)
left join public.vendors dv on dv.id = d.vendor_id
left join public.warehouses w on w.id = m.warehouse_id left join public.locations lc on lc.id = m.location_id
left join public.mr mr on mr.id = r.mr_id
left join lateral (select max(reporting_currency) as def_currency from public.fin_company_settings f where f.org_id = d.org_id) cs on true
left join lateral (select sum(x.qty) as returned from public.stock_moves x where x.ref_move_id = m.id and x.qty > 0 and d.doc_type = 'debit') ret on true
where public.stock_doc_final(d.doc_type, d.status);

-- One row per reserve and place (warehouse, location).
create view public.rp_location_stock with (security_invoker = true) as
select a.inventory_item_id::text || ':' || a.warehouse_id::text || ':' || coalesce(a.location_id::text, '') as id,
  r.org_id, r.project_id, r.project_code, w.code as warehouse_code, w.name as warehouse_name, lc.code as location_code, l.expiry_date, l.lot_no,
  r.stock_code, r.classification_1, r.classification_2, r.description, r.inv_no, r.reserve_qty, a.received_qty, a.in_transfer_qty, a.out_transfer_qty,
  a.received_qty + a.in_transfer_qty as in_total_qty, a.withdrawn_qty, a.in_stock_qty, a.debit_qty, r.unit, r.official_unit,
  round(r.official_qty, 3) as off_reserve_qty, round(a.received_qty * r.off_ratio, 3) as off_received_qty,
  round(a.in_transfer_qty * r.off_ratio, 3) as off_in_transfer_qty, round(a.out_transfer_qty * r.off_ratio, 3) as off_out_transfer_qty,
  round((a.received_qty + a.in_transfer_qty) * r.off_ratio, 3) as off_in_total_qty, round(a.withdrawn_qty * r.off_ratio, 3) as off_withdrawn_qty,
  round(a.in_stock_qty * r.off_ratio, 3) as off_stock_qty,
  r.po_number, r.material_type, r.po_item_no, r.po_qty, r.po_unit, r.unit_price, round(r.reserve_qty * r.unit_price, 2) as total_price,
  round(a.in_stock_qty * r.unit_price, 2) as stock_amount,
  round(r.unit_price * fx.def_rate, 4) as def_unit_price, round(r.reserve_qty * r.unit_price * fx.def_rate, 2) as def_total_price,
  round(a.in_stock_qty * r.unit_price * fx.def_rate, 2) as def_stock_amount,
  round(r.unit_price * fx.usd_rate, 4) as usd_unit_price, round(r.reserve_qty * r.unit_price * fx.usd_rate, 2) as usd_total_price,
  round(a.in_stock_qty * r.unit_price * fx.usd_rate, 2) as usd_stock_amount,
  r.currency, r.cost_code, r.supplier_part_no, r.vendor_name, r.mr_originator, r.mr_blio,
  round(a.debit_qty * r.unit_price, 2) as debit_amount
from (
  select m.inventory_item_id, m.warehouse_id, m.location_id,
    coalesce(sum(m.qty) filter (where d.doc_type in ('receipt', 'project_in')), 0) as received_qty,
    coalesce(sum(m.qty) filter (where d.doc_type = 'transfer' and m.qty > 0), 0) as in_transfer_qty,
    -coalesce(sum(m.qty) filter (where d.doc_type = 'transfer' and m.qty < 0), 0) as out_transfer_qty,
    -coalesce(sum(m.qty) filter (where d.doc_type in ('withdrawal', 'debit')), 0) as withdrawn_qty,
    greatest(-coalesce(sum(m.qty) filter (where d.doc_type = 'debit'), 0)
      - coalesce(sum(m.qty) filter (where d.doc_type = 'return' and exists (select 1 from public.stock_moves x join public.stock_docs xd on xd.id = x.doc_id where x.id = m.ref_move_id and xd.doc_type = 'debit')), 0), 0) as debit_qty,
    sum(m.qty) as in_stock_qty
  from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
  where public.stock_doc_final(d.doc_type, d.status)
  group by m.inventory_item_id, m.warehouse_id, m.location_id
) a
join public.rp_reserve r on r.item_id = a.inventory_item_id
left join public.warehouses w on w.id = a.warehouse_id left join public.locations lc on lc.id = a.location_id
left join lateral (
  select x.lot_no, x.expiry_date from public.stock_moves x
  where x.inventory_item_id = a.inventory_item_id and x.warehouse_id = a.warehouse_id and x.location_id is not distinct from a.location_id and x.qty > 0
  order by x.expiry_date nulls last, x.created_at desc limit 1) l on true
left join lateral (
  select public.rp_fx(r.currency, current_date) / nullif(public.rp_fx(coalesce((select max(reporting_currency) from public.fin_company_settings f where f.org_id = r.org_id), 'TRY'), current_date), 0) as def_rate,
    public.rp_fx(r.currency, current_date) / nullif(public.rp_fx('USD', current_date), 0) as usd_rate) fx on true;

-- Totals per stock code (or description when there is no code), project and unit.
create view public.rp_stock_general with (security_invoker = true) as
select coalesce(r.project_id::text, '') || ':' || coalesce(r.stock_code, r.description) || ':' || r.unit || ':' || coalesce(r.official_unit, '') as id,
  r.project_id, r.project_code, r.stock_code, coalesce(max(s.description), min(r.description)) as description,
  sum(r.received_qty) as received_qty, sum(r.issued_qty) as issued_qty, sum(r.in_stock_qty) as in_stock_qty, r.unit,
  sum(r.off_received_qty) as off_received_qty, sum(r.off_issued_qty) as off_issued_qty, sum(r.off_stock_qty) as off_stock_qty,
  r.official_unit, max(u.name) as official_unit_alias
from public.rp_reserve r
left join public.stock_codes s on s.code = r.stock_code and s.org_id = r.org_id
left join public.units u on u.code = r.official_unit and u.org_id = r.org_id
where r.item_id is not null
group by r.project_id, r.project_code, r.stock_code, coalesce(r.stock_code, r.description), r.unit, r.official_unit;

create view public.rp_stock_priced with (security_invoker = true) as
select coalesce(r.project_id::text, '') || ':' || coalesce(r.stock_code, r.description) || ':' || r.unit || ':' || coalesce(r.currency, '') as id,
  r.project_id, r.project_code, r.stock_code, coalesce(max(s.description), min(r.description)) as description,
  sum(r.received_qty) as received_qty, sum(r.issued_qty) as issued_qty, sum(r.in_stock_qty) as in_stock_qty, r.unit,
  sum(r.received_amount) as received_amount, sum(r.issued_amount) as issued_amount, sum(r.stock_amount) as stock_amount, r.currency
from public.rp_reserve r left join public.stock_codes s on s.code = r.stock_code and s.org_id = r.org_id
where r.item_id is not null
group by r.project_id, r.project_code, r.stock_code, coalesce(r.stock_code, r.description), r.unit, r.currency;

create view public.rp_vendor_stock with (security_invoker = true) as
select coalesce(r.project_id::text, '') || ':' || coalesce(r.vendor_name, '') || ':' || coalesce(r.stock_code, r.description) || ':' || r.unit || ':' || coalesce(r.official_unit, '') as id,
  r.vendor_name, r.project_id, r.project_code, r.stock_code, min(r.description) as description,
  sum(r.po_qty) as po_qty, min(r.po_unit) as po_unit,
  coalesce(sum(r.received_qty) filter (where r.po_line_id is not null), 0) as po_received_qty,
  coalesce(sum(r.received_qty) filter (where r.po_line_id is null), 0) as direct_received_qty,
  sum(r.received_qty) as received_qty, sum(r.issued_qty) as issued_qty, sum(r.in_stock_qty) as in_stock_qty, r.unit,
  sum(r.off_received_qty) as off_received_qty, sum(r.off_issued_qty) as off_issued_qty, sum(r.off_stock_qty) as off_stock_qty, r.official_unit,
  greatest(coalesce(sum(r.po_qty), 0) - coalesce(sum(r.received_qty) filter (where r.po_line_id is not null), 0), 0) as undelivered_qty
from public.rp_reserve r
group by r.vendor_name, r.project_id, r.project_code, r.stock_code, coalesce(r.stock_code, r.description), r.unit, r.official_unit;

-- A reserve belongs to the groups of the reserve itself and of its stock code.
create view public.rp_reserve_group with (security_invoker = true) as
select r.id || ':' || g.code as id, g.code as group_code, g.name as group_name, r.project_id, r.project_code, r.stock_code, r.inv_no, r.description,
  r.reserve_qty, r.unit, r.received_qty, r.issued_qty as withdrawn_qty, r.in_stock_qty
from public.rp_reserve r
join public.material_groups g on g.org_id = r.org_id and (
  g.code = any(coalesce((select i.group_codes from public.inventory_items_r i where i.id = r.item_id), '{}'))
  or exists (select 1 from public.stock_code_groups x where x.org_id = r.org_id and x.stock_code = r.stock_code and x.group_code = g.code)
  or exists (select 1 from public.stock_codes c where c.org_id = r.org_id and c.code = r.stock_code and c.group_code = g.code))
where r.item_id is not null;

create view public.rp_group_totals with (security_invoker = true) as
select coalesce(project_id::text, '') || ':' || group_code || ':' || unit as id, project_id, project_code, group_code, group_name,
  sum(reserve_qty) as inventory_qty, unit, sum(received_qty) as received_qty, sum(withdrawn_qty) as withdrawn_qty, sum(in_stock_qty) as in_stock_qty
from public.rp_reserve_group group by project_id, project_code, group_code, group_name, unit;

-- Minimum quantity of a stock code: its minimum stock rules, otherwise the value on the material.
create view public.rp_min_qty with (security_invoker = true) as
select org_id, stock_code, sum(min_qty) as min_qty from public.min_stock where stock_code is not null and status = 'approved' group by org_id, stock_code
union all
select s.org_id, s.code, s.min_stock_qty from public.stock_codes s
where s.min_stock_qty is not null and not exists (select 1 from public.min_stock m where m.org_id = s.org_id and m.stock_code = s.code and m.status = 'approved');

create view public.rp_below_min with (security_invoker = true) as
select r.id, r.project_id, r.project_code, r.inv_no, r.stock_code, r.description, r.received_qty, r.reserve_qty, r.unit, r.withdrawn_qty, r.in_stock_qty,
  r.off_received_qty, r.official_qty, r.official_unit, r.off_withdrawn_qty, r.off_stock_qty, n.min_qty, r.mr_blio
from public.rp_reserve r join public.rp_min_qty n on n.org_id = r.org_id and n.stock_code = r.stock_code
where r.item_id is not null
  and (select coalesce(sum(s.in_stock), 0) from public.inventory_summary s join public.inventory_items_r i on i.id = s.id where i.stock_code = r.stock_code and i.org_id = r.org_id) < n.min_qty;

create view public.rp_min_stock with (security_invoker = true) as
select l.id, l.project_id, l.project_code, l.inv_no, l.stock_code, l.description,
  round(n.min_qty * r.off_ratio, 3) as off_min_qty, l.official_unit, l.off_stock_qty, l.in_stock_qty, l.unit, l.warehouse_code, l.location_code, n.min_qty
from public.rp_location_stock l
join public.rp_min_qty n on n.org_id = l.org_id and n.stock_code = l.stock_code
join public.rp_reserve r on r.inv_no = l.inv_no and r.org_id = l.org_id;

create view public.rp_slow_total with (security_invoker = true) as
select coalesce(l.project_id::text, '') || ':' || coalesce(l.warehouse_name, '') || ':' || coalesce(l.currency, '') as id,
  l.project_id, l.project_code, l.warehouse_name, sum(l.stock_amount) as total_amount, l.currency
from public.rp_location_stock l
where l.in_stock_qty > 0 and not exists (
  select 1 from public.stock_moves m join public.stock_docs d on d.id = m.doc_id
  join public.inventory_items_r i on i.id = m.inventory_item_id
  where i.inv_no = l.inv_no and i.org_id = l.org_id and m.created_at > now() - interval '180 days' and public.stock_doc_final(d.doc_type, d.status))
group by l.project_id, l.project_code, l.warehouse_name, l.currency;

create view public.rp_stock_card with (security_invoker = true) as
select s.code || ':' || coalesce(s.org_id::text, '') as id, p.project_codes as project_code, p.project_ids, s.code as stock_code, s.description, s.unit,
  (select string_agg(g.name, ', ' order by g.name) from public.material_groups g where g.org_id = s.org_id and (g.code = s.group_code
     or g.code in (select x.group_code from public.stock_code_groups x where x.org_id = s.org_id and x.stock_code = s.code))) as groups,
  s.size_info, s.color, public.rp_name(coalesce(s.updated_by, s.created_by)) as updated_by, coalesce(s.updated_at, s.created_at)::date as updated_at
from public.stock_codes s
left join lateral (
  select string_agg(distinct pr.job_no, ', ') as project_codes, coalesce(array_agg(distinct pr.id) filter (where pr.id is not null), '{}') as project_ids
  from public.inventory_items_r i join public.projects pr on pr.id = i.project_id where i.stock_code = s.code and i.org_id = s.org_id
) p on true;

create view public.rp_commodity_detail with (security_invoker = true) as
select l.id, l.project_id, l.project_code, l.division, o.commodity, l.po_number, l.item_no, l.description, l.qty, l.unit,
  l.total_price, l.received_qty, round(l.received_qty * l.unit_price, 2) as received_amount, l.currency
from public.rp_po_line l join public.po o on o.id = l.po_id;

create view public.rp_commodity_total with (security_invoker = true) as
select coalesce(project_id::text, '') || ':' || coalesce(division, '') || ':' || coalesce(commodity, '') || ':' || currency as id,
  project_id, project_code, division, commodity, count(distinct po_number) as po_count, sum(total_price) as total_price,
  sum(received_amount) as received_amount, currency
from public.rp_commodity_detail group by project_id, project_code, division, commodity, currency;

create view public.rp_receipt_month with (security_invoker = true) as
select coalesce(m.project_id::text, '') || ':' || to_char(m.doc_date, 'YYYY-MM') as id, m.project_id, m.project_code, to_char(m.doc_date, 'YYYY-MM') as month,
  count(distinct m.doc_id) as receipt_count, count(*) as line_count, sum(m.abs_qty) as qty,
  round(avg(m.entry_date - m.doc_date), 1) as avg_entry_days
from public.rp_move m where m.doc_type = 'receipt'
group by m.project_id, m.project_code, to_char(m.doc_date, 'YYYY-MM');

create view public.rp_transfer with (security_invoker = true) as
select v.*, coalesce(d.project_id, i.project_id) as project_id
from public.v_transfer_item_list v
join public.stock_docs d on d.id = v.doc_id
join public.stock_moves m on m.id = v.id
join public.inventory_items_r i on i.id = m.inventory_item_id;

-- ───────────── Shipment ─────────────
-- One row per order line × shipment × container (lines without a shipment are kept).
create view public.rp_ship_line with (security_invoker = true) as
select l.id::text || ':' || coalesce(x.shipment_id::text, '') || ':' || coalesce(x.container_id::text, '') as id,
  l.project_id, l.project_code, l.po_id, l.po_number, l.po_rev, coalesce(l.po_etd, l.etd) as po_etd, l.ros_date, s.scn, y.name as voyage_name,
  l.description, l.vendor_name, l.item_no, l.unit_price, l.currency, l.unit, l.qty, l.total_price, l.po_originator, l.cost_code, l.mr_number,
  l.mr_number as mr_number_2, l.mr_rev, x.qty as shipped_qty, nullif(l.shipped_qty, 0) as total_shipped_qty, l.qty - l.shipped_qty as balance_qty,
  round(100 * l.shipped_qty / nullif(l.qty, 0), 1) as shipped_ratio, round(x.qty * l.unit_price, 2) as shipped_amount,
  round(l.shipped_qty * l.unit_price, 2) as shipped_total_amount, l.po_title, y.origin_country, y.origin_city, c.transport_mode, c.vehicle_info,
  c.etd, c.atd, c.eta_port, c.ata_port, c.eta, c.ata, c.ata as ata_2, s.remarks, s.remarks as scn_remarks, null::text as imp_no, k.container_no,
  w.content as container_content, w.weight as container_weight, k.ata_port as container_ata_port, k.allowance_days as container_allowance,
  k.container_type, coalesce(t.length_ft::text, '') as container_size, k.export_date as container_export_date,
  case when k.id is null then null when k.export_date is not null then 'exported' when k.at_site then 'at_site' when k.ata_port is not null then 'at_port' else 'on_way' end as container_status,
  l.schedule_b, l.eccn, l.buyer, x.shipment_id
from public.rp_po_line l
left join (
  select i.po_line_id, p.shipment_id, p.container_id, sum(i.qty) as qty
  from public.pack_items i join public.packs p on p.id = i.pack_id where i.po_line_id is not null group by i.po_line_id, p.shipment_id, p.container_id
) x on x.po_line_id = l.id
left join public.shipments s on s.id = x.shipment_id
left join public.consignments c on c.id = s.consignment_id
left join public.voyages y on y.id = s.voyage_id
left join public.containers k on k.id = x.container_id
left join public.ref_container_types t on t.iso_code = k.iso_type
left join lateral (
  select string_agg(p.pack_no, ', ' order by p.pack_no) as content, coalesce(k.tare_weight, 0) + coalesce(sum(p.gross_weight), 0) as weight
  from public.packs p where p.container_id = k.id
) w on k.id is not null;

create view public.rp_shipment with (security_invoker = true) as
select s.id, s.project_id, pr.job_no as project_code, s.status, s.scn, c.number as consignment_number, c.vehicle_info, y.name as voyage_name,
  coalesce(s.creation_date, s.created_at::date) as scn_date, o.number as po_number, s.description, v.name as vendor_name, c.contract_split,
  coalesce(s.incoterm_code, s.incoterms) as incoterms, y.origin_country, c.transport_mode, s.gross_weight, s.weight_unit,
  c.etd, c.atd, c.eta_port, c.ata_port, c.eta, c.ata,
  (select string_agg(p.pack_no, ', ' order by p.pack_no) from public.packs p where p.shipment_id = s.id) as package_numbers,
  (select string_agg(distinct k.container_no, ', ') from public.packs p join public.containers k on k.id = p.container_id where p.shipment_id = s.id) as container_numbers,
  c.shipment_type, c.from_place, c.to_place, s.remarks
from public.shipments s
left join public.projects pr on pr.id = s.project_id
left join public.consignments c on c.id = s.consignment_id
left join public.voyages y on y.id = s.voyage_id
left join public.po o on o.id = s.po_id
left join public.vendors v on v.id = s.vendor_id;

create view public.rp_container with (security_invoker = true) as
select k.id, x.project_ids, x.project_code, x.scn, x.consignment_number, y.name as voyage_name, k.container_no,
  (select string_agg(p.pack_no, ', ' order by p.pack_no) from public.packs p where p.container_id = k.id) as content,
  k.ata_port, x.vehicle_info, x.transport_mode, k.container_type, k.allowance_days,
  case when k.export_date is not null then 'exported' when k.at_site then 'at_site' when k.ata_port is not null then 'at_port' else 'on_way' end as container_status,
  k.export_date, x.atd, x.ata, x.shipment_type, k.ownership, k.at_site
from public.containers k
left join public.voyages y on y.id = k.voyage_id
left join lateral (
  select array_remove(array_agg(distinct coalesce(s.project_id, y.project_id)), null) as project_ids,
    string_agg(distinct pr.job_no, ', ') as project_code, string_agg(distinct s.scn, ', ') as scn,
    string_agg(distinct c.number, ', ') as consignment_number, string_agg(distinct c.vehicle_info, ', ') as vehicle_info,
    string_agg(distinct c.transport_mode, ', ') as transport_mode, min(c.atd) as atd, max(c.ata) as ata, string_agg(distinct c.shipment_type, ', ') as shipment_type
  from (select 1) one
  left join public.packs p on p.container_id = k.id
  left join public.shipments s on s.id = p.shipment_id
  left join public.consignments c on c.id = s.consignment_id
  left join public.projects pr on pr.id = coalesce(s.project_id, y.project_id)
) x on true;

create view public.rp_ship_stats with (security_invoker = true) as
select coalesce(s.project_id::text, '') as id, count(*) filter (where s.status = 'ready') as ready_count, count(*) filter (where s.status = 'on_way') as on_way_count,
  count(*) filter (where s.status = 'at_port') as at_port_count, count(*) filter (where s.status = 'at_site') as at_site_count, s.project_id, pr.job_no as project_code
from public.shipments s left join public.projects pr on pr.id = s.project_id group by s.project_id, pr.job_no;

create view public.rp_ship_total with (security_invoker = true) as
select coalesce(x.shipment_id::text, '') || ':' || coalesce(x.container_no, '') || ':' || x.currency as id, x.project_id, x.project_code, x.container_no, x.scn,
  max(s.description) as description, x.vendor_name, sum(x.shipped_amount) as total_value, x.currency, x.vehicle_info, max(c.waybill_no) as waybill_no,
  max(c.number) as consignment_number
from public.rp_ship_line x
join public.shipments s on s.id = x.shipment_id left join public.consignments c on c.id = s.consignment_id
group by x.shipment_id, x.project_id, x.project_code, x.container_no, x.scn, x.vendor_name, x.currency, x.vehicle_info;

create view public.rp_spool with (security_invoker = true) as
select l.id::text || ':' || coalesce(k.id::text, '') || ':' || coalesce(x.shipment_id::text, '') as id, l.project_id, l.project_code, l.po_number,
  l.supplier_part_no, l.description, l.system_code, null::text as spool_type, l.material_info, l.qty, l.unit, l.tag_no, l.drawing_no, y.name as voyage_name, s.scn,
  k.item_no as pack_item_no, k.qty as pack_item_qty, k.unit as pack_item_unit, k.description as pack_item_description, l.manufacturer, l.tag_no as tag_no_2,
  l.drawing_no as drawing_no_2, k.weight_coef, l.size_info, null::text as size_2, null::text as group_info, null::text as ref_1, null::text as ref_2,
  null::text as ref_3, null::text as ref_4, c.eta, c.ata
from public.rp_po_line l
left join public.po_pack_items k on k.po_line_id = l.id
left join (
  select i.po_pack_item_id, p.shipment_id from public.pack_items i join public.packs p on p.id = i.pack_id where i.po_pack_item_id is not null group by i.po_pack_item_id, p.shipment_id
) x on x.po_pack_item_id = k.id
left join public.shipments s on s.id = x.shipment_id left join public.consignments c on c.id = s.consignment_id left join public.voyages y on y.id = s.voyage_id
where k.id is not null or l.system_code is not null;

-- ───────────── Blanket agreements ─────────────
-- "With MR": call-off lines of blanket orders that come from a requisition.
-- "Without MR": agreement items, and blanket order lines without a requisition.
create view public.rp_ba_lines with (security_invoker = true) as
select l.id, l.project_id, l.project_code, l.item_no, coalesce(b.number, l.po_number) as ba_number, l.mr_number, l.description, l.vendor_name,
  l.qty, l.unit_price, l.unit, l.currency, p.brand, p.model, (l.mr_number is not null) as has_mr
from public.rp_po_line l
join public.po o on o.id = l.po_id and (o.is_blanket or o.blanket_id is not null)
left join public.po b on b.id = o.blanket_id
join public.po_lines_r p on p.id = l.id
union all
select i.id, a.project_id, a.project_code, i.item_no, a.number, null, i.description, a.vendor_name, i.qty, i.unit_price, i.unit, h.currency, i.brand, i.model, false
from public.ba_items_r i join public.v_ba a on a.id = i.ba_id join public.ba h on h.id = i.ba_id;

-- ───────────── Request for quotation ─────────────
create view public.rp_rfq with (security_invoker = true) as
select r.id, r.project_id, pr.job_no as project_code, r.number, r.number as number_2, r.title, r.status, r.status_changed_at::date as status_change_date,
  (r.rfq_type in ('competitive', 'competitive_rfq')) as competitive, r.created_at::date as opening_date,
  public.rp_name(coalesce(r.originator, r.created_by)) as originator, null::text as eauction_no, r.due_date as bid_due_date,
  v.invited, v.bidders, round(100.0 * v.bidders / nullif(v.invited, 0), 1) as success_pct,
  round(100 * q.first_total / nullif(q.second_total, 0), 1) as first_second_pct,
  (select round(100.0 * count(*) filter (where exists (select 1 from public.po_lines pl join public.po o on o.id = pl.po_id
      where o.rfq_id = r.id and pl.mr_line_id = rl.mr_line_id and not pl.deleted)) / nullif(count(*), 0), 1)
    from public.rfq_lines rl where rl.rfq_id = r.id) as in_po_pct,
  ''::text as blank,
  r.rfq_type, r.category_code, r.division, r.commodity, r.budget, r.currency, r.qa_deadline, public.rp_name(r.buyer) as buyer,
  c.name as company_name, r.incoterm_code, r.country, r.city, r.delivery_address, r.payment_terms, r.pricing_type, r.price_validity, r.sealed_bid,
  r.latest_delivery_date, m.number as mr_number,
  (select string_agg(x.name, ', ' order by x.name) from public.rfq_vendors w join public.vendors x on x.id = w.vendor_id where w.rfq_id = r.id) as invited_vendors,
  (select count(*) from public.rfq_lines rl where rl.rfq_id = r.id) as line_count,
  (select string_agg(o.number, ', ') from public.po o where o.rfq_id = r.id) as po_numbers
from public.rfq_r r
left join public.projects pr on pr.id = r.project_id
left join public.companies c on c.id = r.company_id
left join public.mr m on m.id = r.mr_id
left join lateral (
  select count(*) as invited, count(*) filter (where w.status = 'quoted' or public.rfq_has_quote(r.id, w.vendor_id)) as bidders
  from public.rfq_vendors w where w.rfq_id = r.id
) v on true
left join lateral (
  select (array_agg(t.quote_total order by t.quote_total))[1] as first_total, (array_agg(t.quote_total order by t.quote_total))[2] as second_total
  from public.rfq_vendors_r t where t.rfq_id = r.id and t.quote_total > 0
) q on true;

create view public.rp_bid with (security_invoker = true) as
select l.id::text || ':' || q.vendor_id::text as id, r.project_id, pr.job_no as project_code, r.number as rfq_number, l.item_no, l.description,
  v.name as vendor_name, l.qty, l.unit, q.currency,
  (array_agg(q.unit_price order by q.round, q.created_at))[1] as start_price,
  (array_agg(q.unit_price order by q.round desc, q.created_at desc))[1] as end_price
from public.rfq_quotes q
join public.rfq_lines l on l.id = q.rfq_line_id
join public.rfq_r r on r.id = l.rfq_id
left join public.projects pr on pr.id = r.project_id
join public.vendors v on v.id = q.vendor_id
group by l.id, q.vendor_id, r.project_id, pr.job_no, r.number, l.item_no, l.description, v.name, l.qty, l.unit, q.currency;

create view public.rp_vendor_suggest with (security_invoker = true) as
select v.id::text || ':' || coalesce(c.code, '') as id, c.code as category_code, cc.name as category_name, v.name as vendor_name,
  coalesce(v.source_id, upper(left(v.id::text, 8))) as vendor_no, v.country, v.city,
  (select round(avg(x.score), 2) from public.vendor_ratings x where x.vendor_id = v.id) as avg_rating
from public.vendors v
left join lateral unnest(v.category_codes) c(code) on true
left join public.category_codes cc on cc.code = c.code and cc.org_id = v.org_id
where v.status <> 'candidate' and v.merged_into is null;

do $$ declare v text; begin
  for v in select viewname from pg_views where schemaname = 'public' and viewname like 'rp\_%' loop
    execute format('revoke all on public.%I from anon', v);
    execute format('grant select on public.%I to authenticated, service_role', v);
  end loop;
end $$;

-- ───────────── Saved templates of the RFQ report designer ─────────────
create table public.rfq_report_templates (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org() references public.organizations(id),
  label         text not null check (length(trim(label)) > 0),
  allow_editing boolean not null default false,
  is_default    boolean not null default false,
  config        jsonb not null default '{}',
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_by    uuid references auth.users(id) on delete set null,
  updated_at    timestamptz,
  unique (org_id, label)
);
create index rfq_report_templates_created_by on public.rfq_report_templates(created_by);
create index rfq_report_templates_updated_by on public.rfq_report_templates(updated_by);
create trigger zz_touch before insert or update on public.rfq_report_templates for each row execute function public.core_touch();

-- One default template per organisation; only the creator changes who may edit.
create or replace function public.rp_template_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and pg_trigger_depth() = 1 and old.created_by is distinct from auth.uid()
     and (new.allow_editing, new.created_by) is distinct from (old.allow_editing, old.created_by) then
    raise exception 'Only the creator of the template can change who may edit it.' using errcode = '42501';
  end if;
  if new.is_default and pg_trigger_depth() = 1 then
    update rfq_report_templates set is_default = false where org_id = new.org_id and id <> new.id and is_default;
  end if;
  return new;
end $$;
create trigger ab_guard before insert or update on public.rfq_report_templates for each row execute function public.rp_template_guard();

insert into public.permissions(key, module, name_en, name_tr) values
  ('rapor.rfq_report_templates.create', 'rapor', 'RFQ report template: save new', 'Teklif raporu şablonu: yeni kaydet'),
  ('rapor.rfq_report_templates.change', 'rapor', 'RFQ report template: change', 'Teklif raporu şablonu: değiştir'),
  ('rapor.rfq_report_templates.delete', 'rapor', 'RFQ report template: delete', 'Teklif raporu şablonu: sil')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select p.org_id, p.id, k.key from public.access_profiles p
  cross join (values ('rapor.rfq_report_templates.create'), ('rapor.rfq_report_templates.change'), ('rapor.rfq_report_templates.delete')) k(key)
  where p.code = 'standard' or (p.is_system and p.code = 'org_admin')
on conflict do nothing;

alter table public.rfq_report_templates enable row level security;
revoke all on public.rfq_report_templates from anon;
create policy org_wall on public.rfq_report_templates as restrictive for all to public using (org_id = (select public.current_org())) with check (org_id = (select public.current_org()));
create policy read on public.rfq_report_templates for select to authenticated using (public.is_org_member(org_id));
create policy add on public.rfq_report_templates for insert to authenticated with check (public.has_perm(org_id, 'rapor.rfq_report_templates.create'));
create policy change on public.rfq_report_templates for update to authenticated
  using (public.has_perm(org_id, 'rapor.rfq_report_templates.change') and (created_by = (select auth.uid()) or allow_editing))
  with check (public.has_perm(org_id, 'rapor.rfq_report_templates.change'));
create policy remove on public.rfq_report_templates for delete to authenticated
  using (public.has_perm(org_id, 'rapor.rfq_report_templates.delete') and (created_by = (select auth.uid()) or allow_editing));

insert into ops.schema_versions(version) values ('0111_reports') on conflict do nothing;
