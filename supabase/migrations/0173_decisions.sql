-- 0173: decisions on one page. What waits for the signed-in person (approval_open, approval_mine), what they have to know to decide
-- (approval_facts: budget, last price, offers, stock, leave balance), and one line in the morning for everyone who has something waiting.
-- All readers run with the rights of the reader: prices, staff and cost records stay behind their own walls.

-- ───────── What waits for me ─────────
-- Task cards that were sent to me for approval. The approver is named on the row, so the heavy row rules of the cards are not asked again.
create or replace function public.approval_cards() returns table(id uuid, key text, title text, due date, who uuid, step int, since timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, i.key, i.title, i.due_date, i.sent_by, a.step, a.created_at from tm_approvals a join tm_items i on i.id = a.item_id
   where a.decision = 'pending' and i.org_id = current_org() and is_org_member(i.org_id) and not core_is_external() and auth.uid() in (a.approver_id, a.delegated_from) and i.sent_by is distinct from auth.uid() and i.archived_at is null
$$;

-- Is there nobody but me who could take this decision? In a firm of one or two people the rule "not your own order, not your own expense" would leave the record open for ever.
create or replace function public.approval_alone(p_role text, p_perm text) returns boolean
language plpgsql stable security definer set search_path = public as $$   -- plpgsql: it stands in a row rule, plain SQL would be planned again at every call
begin
  return auth.uid() is not null and cardinality(approval_people(current_org(), p_role, p_perm, auth.uid())) = 0
     and (p_role is null or exists (select 1 from user_roles r where r.org_id = current_org() and r.role_name = p_role)
          or not exists (select 1 from org_members m join profiles p on p.id = m.user_id and p.status = 'active'   -- a role nobody holds: the administrators decide
               where m.org_id = current_org() and m.status = 'active' and m.kind = 'member' and m.user_id <> auth.uid()
                 and (p.role = 'admin' or exists (select 1 from member_profiles x join access_profiles a on a.id = x.profile_id and a.is_system and a.code = 'org_admin' where x.member_id = m.id and x.unit_id is null and x.project_id is null))));
end $$;

create or replace function public.approval_open()
returns table(kind text, id uuid, doc uuid, role_name text, step int, steps int, hold boolean, since timestamptz)
language plpgsql stable set search_path = public as $$
#variable_conflict use_column
declare me uuid := auth.uid(); org uuid := current_org(); v_admin boolean := coalesce(is_admin(), false);
begin
  if me is null or org is null or core_is_external() then return; end if;
  -- Most people hold no role: they are spared this part.
  if v_admin or is_org_admin(org) or exists (select 1 from user_roles u where u.user_id = me) or exists (select 1 from delegations d where d.to_user = me and core_today() between d.start_date and d.end_date) then
    return query
    with docs as materialized (
      select 'mr' as kind, m.id, m.created_at, m.status_changed_at as sent_at, false as own from mr m where m.status = 'waiting'
      union all select 'po', o.id, o.created_at, o.status_changed_at, not v_admin and me in (o.created_by, o.originator) from po o where o.status = 'waiting'
      union all select 'receipt', d.id, d.created_at, d.updated_at, false from stock_docs d where d.doc_type = 'receipt' and d.status = 'waiting'
    ), st as materialized (
      select 'mr' as kind, a.mr_id as doc, a.step, a.role_name, a.decision, a.decided_at from mr_approvals a where a.mr_id in (select x.id from docs x where x.kind = 'mr')
      union all select 'po', a.po_id, a.step, a.role_name, a.decision, a.decided_at from po_approvals a where a.po_id in (select x.id from docs x where x.kind = 'po')
      union all select 'receipt', a.doc_id, a.step, a.role_name, a.decision, a.decided_at from stock_doc_approvals a where a.doc_id in (select x.id from docs x where x.kind = 'receipt')
    ), cur as (select distinct on (s.kind, s.doc) s.kind, s.doc, s.role_name, s.decision from st s where s.decision in ('waiting', 'suspended') order by s.kind, s.doc, s.step),
    may as materialized (select r.role_name from (select distinct c.role_name from cur c) r where can_decide_role(me, r.role_name)),
    total as (select s.kind, s.doc, count(*)::int as steps, (count(*) filter (where s.decision = 'approved'))::int as done, max(s.decided_at) as last_at from st s group by 1, 2)
    select d.kind, d.id, d.id, c.role_name, t.done + 1, t.steps, c.decision = 'suspended',
           greatest(d.created_at, coalesce(t.last_at, d.created_at), case when t.done = 0 then coalesce(d.sent_at, d.created_at) else d.created_at end)
      from docs d join cur c on c.kind = d.kind and c.doc = d.id join may y on y.role_name = c.role_name join total t on t.kind = d.kind and t.doc = d.id
     where not coalesce(d.own, false) or approval_alone(c.role_name, null);   -- nobody decides on an order they opened themselves
  end if;
  return query select 'overage', p.step_id, p.po_id, p.kind || '|' || coalesce(p.role_name, ''), 1, 1, false, p.since from po_overage_pending() p;
  if has_perm(org, 'hr.leaves.decide') then
    return query select 'leave', l.id, l.id, null::text, 1, 1, false, l.created_at from hr_leaves l join hr_employees e on e.id = l.employee_id where l.status = 'pending' and e.user_id is distinct from me;
  end if;
  if has_perm(org, 'maliyet.expenses.decide') then
    return query select 'expense', x.id, x.id, null::text, 1, 1, false, x.created_at from exp_claims x where x.status = 'pending' and (x.requested_by <> me or (select approval_alone(null, 'maliyet.expenses.decide')));
  end if;
  return query select 'task', c.id, c.id, null::text, c.step, null::int, false, c.since from approval_cards() c;
end $$;

create or replace function public.approval_count() returns int
language sql stable set search_path = public as $$ select count(*)::int from approval_open() $$;

create or replace function public.approval_mine() returns jsonb
language sql stable set search_path = public as $$
  with o as materialized (select * from approval_open()),
  r as (
    select o.*, m.number, m.title, m.project_id, m.originator as who, m.urgency, m.ros_date as due, a.amount, a.currency, null::numeric as pct
      from o join mr m on m.id = o.doc left join lateral (
        select case when count(distinct coalesce(l.currency, 'TRY')) = 1 then sum(l.qty * l.est_unit_price) else sum(l.qty * l.est_unit_price * case when coalesce(l.currency, 'TRY') = 'TRY' then 1 else f.rate_try end) end as amount,
               case when count(distinct coalesce(l.currency, 'TRY')) = 1 then min(coalesce(l.currency, 'TRY')) else 'TRY' end as currency
          from mr_lines_r l left join v_fx_now f on f.currency = l.currency where l.mr_id = m.id and not l.deleted) a on true
     where o.kind = 'mr'
    union all
    select o.*, p.number, p.title, p.project_id, coalesce(p.originator, p.created_by), null, p.delivery_date, (select sum(l.qty * l.unit_price) from po_lines_r l where l.po_id = p.id and not l.deleted), p.currency,
           (select v.max_pct from po_overage_pending() v where v.step_id = o.id and o.kind = 'overage')
      from o join po p on p.id = o.doc where o.kind in ('po', 'overage')
    union all
    select o.*, d.number, null, d.project_id, d.created_by, null, d.doc_date, null, null, null from o join stock_docs d on d.id = o.doc where o.kind = 'receipt'
    union all
    select o.*, btrim(e.first_name || ' ' || e.last_name), concat_ws('|', l.kind, l.start_date, l.end_date, l.days), e.project_id, null, null, l.start_date, null, null, null
      from o join hr_leaves l on l.id = o.doc join hr_employees e on e.id = l.employee_id where o.kind = 'leave'
    union all
    select o.*, null, x.description, x.project_id, x.requested_by, null, x.spent_on, x.amount, x.currency, null from o join exp_claims x on x.id = o.doc where o.kind = 'expense'
    union all
    select o.*, c.key, c.title, null, c.who, null, c.due, null, null, null from o join approval_cards() c on c.id = o.doc where o.kind = 'task')
  select coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'id', r.id, 'doc', r.doc, 'number', r.number, 'title', r.title, 'project', j.job_no, 'sender', coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email),
      'urgency', r.urgency, 'due', r.due, 'amount', r.amount, 'currency', r.currency, 'pct', r.pct, 'role', r.role_name, 'step', r.step, 'steps', r.steps, 'hold', r.hold, 'since', r.since) order by r.since, r.id), '[]')
    from r left join projects j on j.id = r.project_id left join profiles p on p.id = r.who
$$;

-- ───────── What has to be known ─────────
-- Where the money comes from: for every budget code of the record the nearest budget (its own code or the level above), what is used of it, what other orders in
-- approval ask for, and this record. In the currency of the project, by the same rules as the cost page (src/lib/finance.ts).
create or replace function public.approval_budget(p_project uuid, p_need jsonb, p_po uuid default null) returns jsonb
language sql stable set search_path = public as $$
  with fx as materialized (select currency, rate_try from v_fx_now union all select 'TRY', 1 where not exists (select 1 from v_fx_now where currency = 'TRY')),
  cur as materialized (select s.currency, f.rate_try from fin_settings s join fx f on f.currency = s.currency where s.project_id = p_project union all select 'TRY', 1 limit 1), -- budget changes are written in it
  need as (select n.code, sum(n.amount) as v from jsonb_to_recordset(coalesce(p_need, '[]')) as n(code text, amount numeric) where n.code is not null group by 1),
  bud as materialized (
    select z.code, sum(z.v) as v from (
      select b.wps_code as code, (b.original_amount + coalesce(b.approved_changes, 0)) * coalesce(f.rate_try, 0) as v from budget_lines b left join fx f on f.currency = coalesce(b.currency, 'TRY') where b.project_id = p_project
      union all select l.wps_code, l.amount * r.rate_try from cur r, fin_budget_change_lines l join fin_budget_changes c on c.id = l.change_id where c.project_id = p_project and c.status = 'approved'
      union all select l.wps_code, l.cost_amount * r.rate_try from cur r, fin_prime_co_lines l join fin_prime_cos c on c.id = l.co_id where c.project_id = p_project and c.status = 'approved') z
     where z.code is not null group by 1 having sum(z.v) <> 0),
  up as (select n.code, n.v, g, array_to_string((string_to_array(n.code, '.'))[1:g], '.') as node from need n cross join lateral generate_series(1, cardinality(string_to_array(n.code, '.'))) g),
  pick as (select distinct on (u.code) u.code, u.v, u.node from up u where exists (select 1 from bud b where b.code = u.node or starts_with(b.code, u.node || '.')) order by u.code, u.g desc),
  node as (select k.node, sum(k.v) as this from pick k group by 1),
  used as materialized (
    select l.wps_code as code, o.status = 'waiting' as waits, l.qty * l.unit_price * coalesce(f.rate_try, 0) as v
      from po o join po_lines_r l on l.po_id = o.id and not l.deleted left join fx f on f.currency = coalesce(o.currency, 'TRY')
     where o.project_id = p_project and o.status in ('approved', 'closed', 'waiting') and o.id is distinct from p_po
    union all
    select l.wps_code, c.status = 'pending', l.amount * coalesce(f.rate_try, 0) from fin_commitment_cos c join fin_commitment_co_lines l on l.co_id = c.id left join po o on o.id = c.po_id left join fx f on f.currency = coalesce(o.currency, 'TRY')
     where c.project_id = p_project and c.status in ('approved', 'pending')
    union all
    select d.wps_code, false, d.amount * coalesce(f.rate_try, 0) from fin_direct_costs d left join fx f on f.currency = coalesce(d.currency, 'TRY') where d.project_id = p_project and d.status = 'approved')
  select jsonb_agg(jsonb_build_object('code', n.node, 'name', coalesce((select w.name from wps_nodes w where w.code = n.node order by w.org_id nulls last limit 1), (select b.description from budget_lines b where b.project_id = p_project and b.wps_code = n.node and b.description <> '' order by b.id limit 1)), 'currency', c.currency,
      'budget', round((select coalesce(sum(b.v), 0) from bud b where b.code = n.node or starts_with(b.code, n.node || '.')) / c.rate_try),
      'used', round((select coalesce(sum(u.v), 0) from used u where not u.waits and (u.code = n.node or starts_with(u.code, n.node || '.'))) / c.rate_try),
      'waiting', round((select coalesce(sum(u.v), 0) from used u where u.waits and (u.code = n.node or starts_with(u.code, n.node || '.'))) / c.rate_try),
      'this', round(n.this / c.rate_try)) order by n.this desc)
    from node n cross join cur c
$$;

-- The last purchase of the same material: its price then, also in dollars of that day, so that a year of inflation does not count as a dearer offer.
create or replace function public.approval_last_buy(p_code text, p_unit text, p_po uuid)
returns table(last_price numeric, last_currency text, last_usd numeric, last_on date, last_vendor text)
language sql stable set search_path = public as $$
  select b.unit_price, b.currency, b.unit_price * case b.currency when 'USD' then 1 when 'TRY' then 1 / nullif(u.t, 0) else (select x.rate_try from exchange_rates x where x.currency = b.currency and x.rate_date <= b.day order by x.rate_date desc limit 1) / nullif(u.t, 0) end, b.day, b.name
    from (select l.unit_price, coalesce(o.currency, 'TRY') as currency, (o.created_at at time zone 'Europe/Istanbul')::date as day, v.name
            from po_lines_r l join po o on o.id = l.po_id left join vendors v on v.id = o.vendor_id
           where trim(l.stock_code) = trim(p_code) and l.unit is not distinct from p_unit and not l.deleted and l.unit_price > 0 and o.status in ('approved', 'closed') and o.id is distinct from p_po
           order by o.created_at desc limit 1) b
    cross join lateral (select (select x.rate_try from exchange_rates x where x.currency = 'USD' and x.rate_date <= b.day order by x.rate_date desc limit 1) as t) u
$$;

create or replace function public.approval_facts(p_kind text, p_id uuid) returns jsonb
language plpgsql stable set search_path = public as $$
#variable_conflict use_column
declare d uuid := p_id; h jsonb; m jsonb; v_lines jsonb; v_need jsonb; v_steps jsonb; v_quotes jsonb; v_project uuid; v_who uuid; v_cur text; v_wps text; v_rfq uuid; v_vendor uuid; v_files text := p_kind;
  v_usd numeric := (select f.rate_try from v_fx_now f where f.currency = 'USD');
begin
  if auth.uid() is null or core_is_external() then return null; end if;

  if p_kind in ('po', 'overage') then
    v_files := 'po';
    if p_kind = 'overage' then select r.po_id into d from po_overage_steps s join po_overage_requests r on r.id = s.request_id where s.id = p_id; end if;
    select o.project_id, coalesce(o.originator, o.created_by), coalesce(o.currency, 'TRY'), o.rfq_id, o.vendor_id,
        (select b.wps_code from budget_lines b where b.project_id = o.project_id and b.budget_item = o.budget_item and b.wps_code is not null order by b.wps_code limit 1),
        jsonb_build_object('number', o.number, 'title', o.title, 'created_at', o.created_at, 'vendor', v.name, 'currency', coalesce(o.currency, 'TRY'), 'po_type', o.po_type, 'bidding_type', o.bidding_type, 'sole_reason', o.sole_reason,
          'delivery_date', o.delivery_date, 'advance_pct', o.advance_pct, 'retention_pct', o.retention_pct, 'incoterm', nullif(concat_ws(' ', coalesce(o.incoterm_code, o.incoterms), o.incoterm_place), ''), 'rev', o.rev, 'revision_reason', o.revision_reason, 'remarks', o.remarks,
          'vendor_orders', (select count(*) from po x where x.vendor_id = o.vendor_id and x.id <> o.id and x.status in ('approved', 'closed')))
      into v_project, v_who, v_cur, v_rfq, v_vendor, v_wps, h from po o left join vendors v on v.id = o.vendor_id where o.id = d;
    if h is null then return null; end if;
    if p_kind = 'overage' then
      select h || jsonb_build_object('remarks', r.reason, 'pct', r.max_pct, 'over', (select jsonb_agg(jsonb_build_object('description', x.value->>'description', 'unit', x.value->>'unit', 'approved', x.value->'approved_qty', 'before', x.value->'previous_qty', 'qty', x.value->'this_qty', 'pct', x.value->'pct')) from jsonb_array_elements(r.lines) x))
        into h from po_overage_steps s join po_overage_requests r on r.id = s.request_id where s.id = p_id;
    end if;
    with l as materialized (
      select x.item_no, x.description, x.qty, x.unit, x.unit_price as price, x.qty * x.unit_price as total, x.vat_pct, coalesce(x.wps_code, v_wps) as wps_code, x.ros_date, case when v_cur = 'TRY' then 1 else f.rate_try end as rate,
             r.est_unit_price * case when coalesce(r.currency, 'TRY') = 'TRY' then 1 else e.rate_try end as est_try, q.id as mr_id, q.number as mr, b.*
        from po_lines_r x left join v_fx_now f on f.currency = v_cur left join mr_lines_r r on r.id = x.mr_line_id left join mr q on q.id = r.mr_id left join v_fx_now e on e.currency = r.currency
        left join lateral approval_last_buy(x.stock_code, x.unit, d) b on nullif(btrim(x.stock_code), '') is not null
       where x.po_id = d and not x.deleted
    ), c as (select l.*, coalesce(l.price * l.rate / nullif(v_usd, 0) / nullif(l.last_usd, 0), case when l.last_currency = v_cur then l.price / l.last_price end) as ratio from l)
    select (select jsonb_build_object('net', sum(c.total), 'gross', sum(c.total * (1 + coalesce(c.vat_pct, 0) / 100)), 'line_count', count(*), 'needed_on', min(c.ros_date), 'no_code', count(*) filter (where c.wps_code is null),
              'price_pct', round((sum(c.total) filter (where c.ratio > 0) / nullif(sum(c.total / c.ratio) filter (where c.ratio > 0), 0) - 1) * 100, 1), 'price_lines', count(c.ratio),
              'est_pct', round((sum(c.total * c.rate) filter (where c.est_try > 0) / nullif(sum(c.qty * c.est_try) filter (where c.est_try > 0), 0) - 1) * 100, 1)) from c),
           (select jsonb_agg(to_jsonb(t) - 'k' order by t.k) from (select row_number() over (order by c.total desc nulls last, c.item_no) as k, c.item_no, c.description, c.qty, c.unit, c.price, v_cur as currency, c.total, c.last_price, c.last_currency, c.last_on, c.last_vendor, round((c.ratio - 1) * 100, 1) as pct from c order by k limit 8) t),
           (select jsonb_agg(jsonb_build_object('code', c.wps_code, 'amount', c.total * c.rate)) from c where c.wps_code is not null and c.total is not null)
      into m, v_lines, v_need;
    m := m || jsonb_build_object('mrs', (select jsonb_agg(distinct jsonb_build_object('id', q.id, 'number', q.number)) from po_lines x join mr_lines r on r.id = x.mr_line_id join mr q on q.id = r.mr_id where x.po_id = d and not x.deleted));
    select jsonb_agg(jsonb_build_object('vendor', v.name, 'total', q.quote_total, 'currency', coalesce(q.currency, 'TRY'), 'try', round(q.quote_total * case when coalesce(q.currency, 'TRY') = 'TRY' then 1 else f.rate_try end), 'lead_days', q.lead_days, 'tech', q.tech_result, 'out', coalesce(q.status, '') = 'declined' or coalesce(q.tech_result, '') = 'rejected', 'chosen', q.vendor_id = v_vendor)
             order by q.quote_total * case when coalesce(q.currency, 'TRY') = 'TRY' then 1 else f.rate_try end nulls last, v.name)
      into v_quotes from rfq_vendors_r q join vendors v on v.id = q.vendor_id left join v_fx_now f on f.currency = q.currency where q.rfq_id = v_rfq and (q.quote_total > 0 or not can_see_price());
    select jsonb_agg(jsonb_build_object('step', a.step, 'role', a.role_name, 'decision', a.decision, 'who', a.approver, 'at', a.decided_at, 'remarks', a.remarks) order by a.step) into v_steps from po_approvals a where a.po_id = d;

  elsif p_kind = 'mr' then
    select r.project_id, r.originator, coalesce(r.wps_code, (select b.wps_code from budget_lines b where b.project_id = r.project_id and b.budget_item = r.budget_item and b.wps_code is not null order by b.wps_code limit 1)), jsonb_build_object('number', r.number, 'title', r.title, 'created_at', r.created_at, 'needed_on', r.ros_date, 'urgency', r.urgency, 'urgency_reason', r.urgency_reason, 'rev', r.rev, 'remarks', r.remarks)
      into v_project, v_who, v_wps, h from mr r where r.id = d;
    if h is null then return null; end if;
    with s as materialized (select x.mr_line_id, x.free_qty_project + x.free_qty_central as free, x.open_po_qty as coming, x.open_mr_qty as asked from v_mr_line_supply x where x.mr_id = d),
    l as materialized (
      select x.item_no, x.description, x.qty, x.unit, x.est_unit_price as price, coalesce(x.currency, 'TRY') as currency, x.qty * x.est_unit_price as total, coalesce(x.wps_code, v_wps) as wps_code, case when coalesce(x.currency, 'TRY') = 'TRY' then 1 else f.rate_try end as rate, s.free, s.coming, s.asked, b.*
        from mr_lines_r x left join v_fx_now f on f.currency = x.currency left join s on s.mr_line_id = x.id left join lateral approval_last_buy(x.stock_code, x.unit, null) b on nullif(btrim(x.stock_code), '') is not null
       where x.mr_id = d and not x.deleted
    ), c as (select l.*, case when l.price > 0 then coalesce(l.price * l.rate / nullif(v_usd, 0) / nullif(l.last_usd, 0), case when l.last_currency = l.currency then l.price / l.last_price end) end as ratio from l)
    select (select jsonb_build_object('currency', case when count(distinct c.currency) = 1 then min(c.currency) else 'TRY' end, 'net', case when count(distinct c.currency) = 1 then sum(c.total) else sum(c.total * c.rate) end, 'line_count', count(*), 'no_code', count(*) filter (where c.wps_code is null),
              'no_price', count(*) filter (where coalesce(c.price, 0) = 0), 'in_stock', count(*) filter (where c.free >= c.qty and c.qty > 0), 'part_stock', count(*) filter (where c.free > 0 and c.free < c.qty), 'coming', count(*) filter (where c.coming > 0),
              'price_pct', round((sum(c.total * c.rate) filter (where c.ratio > 0) / nullif(sum(c.total * c.rate / c.ratio) filter (where c.ratio > 0), 0) - 1) * 100, 1), 'price_lines', count(c.ratio)) from c),
           (select jsonb_agg(to_jsonb(t) - 'k' order by t.k) from (select row_number() over (order by c.total * c.rate desc nulls last, c.item_no) as k, c.item_no, c.description, c.qty, c.unit, c.price, c.currency, c.total, c.free, c.coming, c.asked, c.last_price, c.last_currency, c.last_on, c.last_vendor, round((c.ratio - 1) * 100, 1) as pct from c order by k limit 8) t),
           (select jsonb_agg(jsonb_build_object('code', c.wps_code, 'amount', c.total * c.rate)) from c where c.wps_code is not null and c.total is not null)
      into m, v_lines, v_need;
    select jsonb_agg(jsonb_build_object('step', a.step, 'role', a.role_name, 'decision', a.decision, 'who', a.approver, 'at', a.decided_at, 'remarks', a.remarks) order by a.step) into v_steps from mr_approvals a where a.mr_id = d;

  elsif p_kind = 'receipt' then
    v_files := 'stock_doc';
    select s.project_id, s.created_by, jsonb_build_object('number', s.number, 'created_at', s.created_at, 'doc_date', s.doc_date, 'warehouse', w.name, 'vendor', v.name, 'delivery_note_no', s.delivery_note_no, 'invoice_no', s.invoice_no, 'received_by', s.received_by, 'truck_no', s.truck_no, 'remarks', s.notes)
      into v_project, v_who, h from stock_docs s left join warehouses w on w.id = s.warehouse_id left join vendors v on v.id = s.vendor_id where s.id = d and s.doc_type = 'receipt';
    if h is null then return null; end if;
    with l as materialized (
      select i.description, i.unit, i.po_line_id, sum(x.qty) as qty, max(p.qty) as ordered, max(o.id::text) as po_id, max(o.number) as po,
             (select coalesce(sum(y.qty), 0) from inventory_items j join stock_moves y on y.inventory_item_id = j.id join stock_docs z on z.id = y.doc_id where j.po_line_id = i.po_line_id and z.doc_type = 'receipt' and z.status = 'approved' and z.id <> d) as before
        from stock_moves x join inventory_items i on i.id = x.inventory_item_id left join po_lines p on p.id = i.po_line_id left join po o on o.id = p.po_id where x.doc_id = d group by i.description, i.unit, i.po_line_id)
    select (select jsonb_build_object('line_count', count(*), 'over', count(*) filter (where l.before + l.qty > l.ordered + 1e-9), 'short', count(*) filter (where l.before + l.qty < l.ordered - 1e-9), 'orders', jsonb_agg(distinct jsonb_build_object('id', l.po_id, 'number', l.po)) filter (where l.po is not null)) from l),
           (select jsonb_agg(to_jsonb(t)) from (select l.description, l.unit, l.qty, l.ordered, l.before from l order by l.before + l.qty > l.ordered + 1e-9 desc nulls last, l.description limit 12) t)
      into m, v_lines;
    select jsonb_agg(jsonb_build_object('step', a.step, 'role', a.role_name, 'decision', a.decision, 'who', a.approver, 'at', a.decided_at, 'remarks', a.remarks) order by a.step) into v_steps from stock_doc_approvals a where a.doc_id = d;

  elsif p_kind = 'leave' then
    select e.project_id, null, jsonb_build_object('number', btrim(e.first_name || ' ' || e.last_name), 'job', e.title, 'unit', u.name, 'created_at', l.created_at, 'leave', l.kind, 'start', l.start_date, 'end', l.end_date, 'days', l.days, 'remarks', l.note, 'employed_since', e.start_date),
        case when l.kind = 'annual' then (select jsonb_build_object('earned', b.earned, 'used', b.used, 'remaining', b.remaining) from hr_leave_balance b where b.employee_id = e.id) else '{}' end || (
          -- those who do the same work at the same place, and how many of them are away on one of these days
          select jsonb_build_object('peers', count(*), 'away', count(*) filter (where a.is), 'away_names', to_jsonb((array_agg(btrim(y.first_name || ' ' || y.last_name) order by y.last_name, y.first_name) filter (where a.is))[1:4]))
            from hr_employees y cross join lateral (select exists (select 1 from hr_leaves z where z.employee_id = y.id and z.status = 'approved' and z.start_date <= l.end_date and z.end_date >= l.start_date) as is) a
           where y.id <> e.id and y.title = e.title and y.unit_id is not distinct from e.unit_id and y.project_id is not distinct from e.project_id and (y.end_date is null or y.end_date >= l.start_date))
      into v_project, v_who, h, m from hr_leaves l join hr_employees e on e.id = l.employee_id left join org_units u on u.id = e.unit_id where l.id = d;
    if h is null then return null; end if;

  elsif p_kind = 'expense' then
    v_files := 'exp_claim';
    select x.project_id, x.requested_by, jsonb_build_object('title', x.description, 'created_at', x.created_at, 'category', x.category, 'spent_on', x.spent_on, 'net', x.amount, 'currency', x.currency),
        (select jsonb_build_object('month_try', round(sum(y.amount * case when y.currency = 'TRY' then 1 else f.rate_try end)), 'month_count', count(*)) from exp_claims y left join v_fx_now f on f.currency = y.currency
          where y.requested_by = x.requested_by and y.status <> 'rejected' and date_trunc('month', y.spent_on) = date_trunc('month', x.spent_on))
        || jsonb_build_object('same', (select jsonb_agg(jsonb_build_object('title', y.description, 'spent_on', y.spent_on, 'status', y.status) order by y.spent_on desc) from exp_claims y
          where y.id <> x.id and y.requested_by = x.requested_by and y.amount = x.amount and y.currency = x.currency and y.status <> 'rejected' and abs(y.spent_on - x.spent_on) <= 45))
      into v_project, v_who, h, m from exp_claims x where x.id = d;
    if h is null then return null; end if;

  elsif p_kind = 'task' then
    v_files := 'tm_item';
    select i.sent_by, jsonb_build_object('number', i.key, 'title', i.title, 'created_at', i.created_at, 'due', i.due_date, 'remarks', left(i.description, 600), 'assignee', nullif(btrim(concat_ws(' ', a.first_name, a.last_name)), ''), 'checks', count(c.id), 'checked', count(c.id) filter (where c.done))
      into v_who, h from tm_items i left join profiles a on a.id = i.assignee_id left join tm_checklist c on c.item_id = i.id where i.id = d group by i.id, a.id;
    if h is null then return null; end if;
    select jsonb_agg(jsonb_build_object('step', a.step, 'label', a.label, 'decision', case a.decision when 'pending' then 'waiting' when 'rejected' then 'declined' else a.decision end, 'who', a.approver_id, 'at', a.decided_at, 'remarks', a.reason) order by a.created_at, a.step) into v_steps
      from tm_approvals a where a.item_id = d and a.decision <> 'void';
  else return null;
  end if;

  return jsonb_build_object('kind', p_kind, 'id', p_id, 'doc', d,
    'head', h || coalesce(m, '{}') || jsonb_build_object('sender', (select coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email) from profiles p where p.id = v_who)) || coalesce((select jsonb_build_object('job_no', j.job_no, 'project_name', j.name) from projects j where j.id = v_project), '{}'),
    'lines', coalesce(v_lines, '[]'), 'budget', case when v_need is not null then approval_budget(v_project, v_need, case when v_files = 'po' then d end) end, 'coded', v_need is not null, 'quotes', coalesce(v_quotes, '[]'),
    'steps', coalesce((select jsonb_agg(x.value || jsonb_build_object('by', (select coalesce(nullif(btrim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email) from profiles p where p.id = (x.value->>'who')::uuid)) order by x.ordinality) from jsonb_array_elements(v_steps) with ordinality x), '[]'),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'file', a.file_name) order by a.created_at) from (select * from attachments where doc_type = v_files and doc_id = d order by created_at limit 12) a), '[]'));
end $$;

-- What to look at before many leaves are approved at once: too few days left, already begun, or more than a fifth of the same trade away.
create or replace function public.approval_leaves(p_ids uuid[]) returns jsonb
language sql stable set search_path = public as $$
  with l as materialized (select l.id, l.kind, l.start_date, l.end_date, l.days, e.id as employee, e.title, e.unit_id, e.project_id from hr_leaves l join hr_employees e on e.id = l.employee_id where l.id = any (p_ids)),
  away as materialized (
    select l.id, count(*) filter (where y.id <> l.employee) as peers, count(distinct z.employee_id) as away from l
      join hr_employees y on y.title = l.title and y.unit_id is not distinct from l.unit_id and y.project_id is not distinct from l.project_id and (y.end_date is null or y.end_date >= l.start_date)
      left join hr_leaves z on z.employee_id = y.id and y.id <> l.employee and z.status = 'approved' and z.start_date <= l.end_date and z.end_date >= l.start_date group by l.id)
  select coalesce(jsonb_object_agg(l.id, jsonb_build_object('left', b.remaining, 'peers', a.peers, 'away', a.away)), '{}')
    from l join away a on a.id = l.id left join hr_leave_balance b on b.employee_id = l.employee and l.kind = 'annual'
$$;

-- ───────── One line in the morning ─────────
-- For everyone who can decide on something that waits: on the morning after something new came, and every Monday while anything is open.
create or replace function public.approval_morning() returns int
language plpgsql security definer set search_path = public as $$
declare v_day date := core_today(); n int;
begin
  with st as materialized (
    select m.org_id, 'mr' as kind, m.id, a.role_name, null::uuid as own, greatest(m.created_at, m.status_changed_at, a.last_at) as since from mr m cross join lateral (
        select (array_agg(x.role_name order by x.step) filter (where x.decision in ('waiting', 'suspended')))[1] as role_name, max(x.decided_at) as last_at from mr_approvals x where x.mr_id = m.id) a where m.status = 'waiting'
    union all select o.org_id, 'po', o.id, a.role_name, coalesce(o.originator, o.created_by), greatest(o.created_at, o.status_changed_at, a.last_at) from po o cross join lateral (
        select (array_agg(x.role_name order by x.step) filter (where x.decision in ('waiting', 'suspended')))[1] as role_name, max(x.decided_at) as last_at from po_approvals x where x.po_id = o.id) a where o.status = 'waiting'
    union all select d.org_id, 'receipt', d.id, a.role_name, null, greatest(d.created_at, a.last_at) from stock_docs d cross join lateral (
        select (array_agg(x.role_name order by x.step) filter (where x.decision in ('waiting', 'suspended')))[1] as role_name, max(x.decided_at) as last_at from stock_doc_approvals x where x.doc_id = d.id) a where d.doc_type = 'receipt' and d.status = 'waiting'),
  role as materialized (select r.org_id, r.role_name, approval_people(r.org_id, r.role_name, null, null) as people from (select distinct s.org_id, s.role_name from st s where s.role_name is not null) r),
  perm as materialized (select g.id as org_id, approval_people(g.id, null, 'hr.leaves.decide', null) as leaves, approval_people(g.id, null, 'maliyet.expenses.decide', null) as expenses from organizations g),
  item as (
    select s.org_id, u as user_id, s.kind, s.since from st s join role r on r.org_id = s.org_id and r.role_name = s.role_name cross join lateral unnest(r.people) u where s.kind <> 'po' or u is distinct from s.own
    union all select l.org_id, u, 'leave', l.created_at from hr_leaves l join hr_employees e on e.id = l.employee_id join perm p on p.org_id = l.org_id cross join lateral unnest(p.leaves) u where l.status = 'pending' and e.user_id is distinct from u
    union all select x.org_id, u, 'expense', x.created_at from exp_claims x join perm p on p.org_id = x.org_id cross join lateral unnest(p.expenses) u where x.status = 'pending' and x.requested_by <> u
    union all select i.org_id, u, 'task', a.created_at from tm_approvals a join tm_items i on i.id = a.item_id cross join lateral unnest(array_remove(array[a.approver_id, a.delegated_from], null)) u where a.decision = 'pending' and i.archived_at is null and i.sent_by is distinct from u),
  who as (
    select i.org_id, i.user_id, count(*) as n, max(i.since) as newest, count(*) filter (where i.kind = 'po') as po, count(*) filter (where i.kind = 'mr') as mr, count(*) filter (where i.kind = 'receipt') as receipt,
           count(*) filter (where i.kind = 'expense') as expense, count(*) filter (where i.kind = 'leave') as leave, count(*) filter (where i.kind = 'task') as task
      from item i join profiles p on p.id = i.user_id and p.status = 'active' group by 1, 2)
  insert into notifications(org_id, user_id, event, title, body, link, dedupe_key, created_by)
    select w.org_id, w.user_id, 'approval', 'Decisions waiting for you: ' || w.n,
           concat_ws(' · ', case when w.po > 0 then 'Orders: ' || w.po end, case when w.mr > 0 then 'Requisitions: ' || w.mr end, case when w.receipt > 0 then 'Goods receipts: ' || w.receipt end,
             case when w.expense > 0 then 'Expenses: ' || w.expense end, case when w.leave > 0 then 'Leave: ' || w.leave end, case when w.task > 0 then 'Task cards: ' || w.task end),
           '/app/approvals', 'approval:day:' || w.org_id || ':' || w.user_id || ':' || v_day, null
      from who w where extract(isodow from v_day) = 1
        or w.newest > coalesce((select max(x.created_at) from notifications x where x.user_id = w.user_id and x.dedupe_key like 'approval:day:' || w.org_id || ':%'), now() - interval '1 day')
    on conflict (dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- The number for the side menu travels with what every page reads anyway.
create or replace function public.shell_data() returns jsonb language plpgsql stable set search_path = public as $$
declare v_uid uuid := auth.uid(); v_org uuid := public.current_org();
begin
  return jsonb_build_object(
    'uid', v_uid,
    'org_id', v_org,
    'org', (select jsonb_build_object('name', g.name) from organizations g where g.id = v_org),
    'modules', (select coalesce(jsonb_agg(jsonb_build_object('module', m.module, 'enabled', m.enabled)), '[]') from org_modules m where m.org_id = v_org),
    'sees_price', can_see_price(),
    'user_roles', (select coalesce(jsonb_agg(jsonb_build_object('role_name', r.role_name, 'project_id', r.project_id)), '[]') from user_roles r where r.user_id = v_uid),
    'module_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_module_perms p),
    'field_perms', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from role_field_perms p),
    'overrides', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from user_perm_overrides p where p.user_id = v_uid),
    'my_orgs', (select coalesce(jsonb_agg(m.org_id), '[]') from org_members m where m.user_id = v_uid and m.status = 'active' and m.kind = 'member'),
    'org_admin', coalesce(is_org_admin(v_org), false),
    'counts', (select jsonb_build_object('mrOpen', count(*), 'mrWaiting', count(*) filter (where status = 'waiting')) from mr where status in ('draft', 'waiting', 'approved'))
      || jsonb_build_object(
      'poOpen', (select count(*) from po where status in ('draft', 'waiting', 'approved')),
      'rfqOpen', (select count(*) from rfq_r where status = 'open'),
      'pending', (select count(*) from profiles where status = 'pending'),
      'notif', public.notice_count(),
      'dccOpen', (select count(*) from dc_mail_recipients where user_id = v_uid and read_at is null),
      'dccTasks', (select count(*) from dc_review_tasks where user_id = v_uid and status = 'pending'),
      'msg', msg_unread(),
      'decide', approval_count()));
end $$;

-- Why an expense was refused is kept with it, as it already is for leave.
alter table public.exp_claims add column if not exists decision_note text;
create or replace function public.exp_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' then return new; end if;
  if (to_jsonb(new) - array['status','decided_by','decided_at','paid_at','decision_note']) <> (to_jsonb(old) - array['status','decided_by','decided_at','paid_at','decision_note']) then
    raise exception 'The content of an expense claim cannot be changed.' using errcode = '42501';
  end if;
  if old.status = 'pending' and new.status in ('approved','rejected') then
    new.decided_by := auth.uid(); new.decided_at := now(); new.paid_at := null;
  elsif old.status = 'approved' and new.status = 'paid' then
    new.decided_by := old.decided_by; new.decided_at := old.decided_at; new.decision_note := old.decision_note; new.paid_at := now();
  else
    raise exception 'This action cannot be performed on this expense.' using errcode = '42501';
  end if;
  return new;
end $$;

-- The list "sent by me" shows that reason too (0131, one word changed).
create or replace function public.approval_tracker(p_all boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); org uuid := current_org(); res jsonb; v_leave boolean;
begin
  if me is null or org is null or not is_org_member(org) or core_is_external() then return '[]'; end if;
  if p_all and not has_perm(org, 'rapor.approvals.view') then raise exception 'You are not authorized for this action.' using errcode = '42501'; end if;
  v_leave := p_all and has_perm(org, 'hr.leaves.decide');
  with steps as (
    select 'mr' as kind, mr_id as doc, step, role_name, approver, decision, decided_at, remarks from mr_approvals where org_id = org
    union all select 'po', po_id, step, role_name, approver, decision, decided_at, remarks from po_approvals where org_id = org
    union all select 'receipt', doc_id, step, role_name, approver, decision, decided_at, remarks from stock_doc_approvals where org_id = org),
  docs as (
    select 'mr' as kind, id, number, title, originator as sender, status, created_at, status_changed_at, '/app/requisitions/' || id as link from mr
      where org_id = org and (p_all or originator = me) and (status = 'waiting' or (not p_all and status in ('approved', 'declined')))
    union all select 'po', id, number, title, coalesce(originator, created_by), status, created_at, status_changed_at, '/app/orders/' || id from po
      where org_id = org and (p_all or originator = me or created_by = me) and (status = 'waiting' or (not p_all and status in ('approved', 'declined')))
    union all select 'receipt', id, number, null, created_by, status, created_at, updated_at, '/app/warehouse/' || id from stock_docs
      where org_id = org and doc_type = 'receipt' and (p_all or created_by = me) and (status = 'waiting' or (not p_all and status in ('approved', 'declined')))),
  staged as (
    select d.*, cur.step, cur.role_name, cur.decision as cur_decision, last.approver as decided_by, last.decided_at, last.remarks,
      (select count(*) from steps s where s.kind = d.kind and s.doc = d.id) as steps,
      (select count(*) from steps s where s.kind = d.kind and s.doc = d.id and s.decision = 'approved') as done
    from docs d
      left join lateral (select * from steps s where s.kind = d.kind and s.doc = d.id and s.decision in ('waiting', 'suspended') order by s.step limit 1) cur on d.status = 'waiting'
      left join lateral (select * from steps s where s.kind = d.kind and s.doc = d.id and s.decided_at is not null order by s.decided_at desc limit 1) last on true
    where d.status = 'waiting' or last.decided_at > now() - interval '30 days'),
  roles as (select r.role_name, approval_people(org, r.role_name, null, null) as people from (select distinct role_name from staged where role_name is not null) r),
  perms as (select 'leave' as kind, approval_people(org, null, 'hr.leaves.decide', null) as people union all select 'expense', approval_people(org, null, 'maliyet.expenses.decide', null)),
  rows as (
    select s.kind, s.id, s.number, s.title, s.sender, case when s.status = 'waiting' then case when s.cur_decision = 'suspended' then 'suspended' else 'waiting' end else s.status end as state,
      s.role_name as role, s.done + 1 as step, s.steps, greatest(s.created_at, coalesce(s.decided_at, s.created_at), case when s.done = 0 then coalesce(s.status_changed_at, s.created_at) else s.created_at end) as since,
      case when s.kind = 'po' then array_remove(r.people, s.sender) else r.people end as people, s.decided_by, s.decided_at, s.remarks as remark, s.link
    from staged s left join roles r on r.role_name = s.role_name
    union all
    select 'leave', l.id, trim(e.first_name || ' ' || e.last_name), l.kind || '|' || l.start_date || '|' || l.end_date, e.user_id, case l.status when 'pending' then 'waiting' when 'rejected' then 'declined' else l.status end,
      null, 1, 1, l.created_at, array_remove(p.people, e.user_id), l.decided_by, l.decided_at, l.decision_note, case when p_all then '/app/hr?durum=pending' else '/app/hr' end
    from hr_leaves l join hr_employees e on e.id = l.employee_id join perms p on p.kind = 'leave'
    where l.org_id = org and case when p_all then v_leave and l.status = 'pending' else e.user_id = me and (l.status = 'pending' or (l.status in ('approved', 'rejected') and l.decided_at > now() - interval '30 days')) end
    union all
    select 'expense', x.id, null, x.description, x.requested_by, case x.status when 'pending' then 'waiting' when 'rejected' then 'declined' else 'approved' end, null, 1, 1, x.created_at,
      array_remove(p.people, x.requested_by), x.decided_by, x.decided_at, x.decision_note, '/app/cost/expenses'
    from exp_claims x join perms p on p.kind = 'expense'
    where x.org_id = org and (p_all or x.requested_by = me) and (x.status = 'pending' or (not p_all and x.decided_at > now() - interval '30 days'))
    union all
    select 'task', i.id, i.key, i.title, i.sent_by, 'waiting', null, a.step, null, a.created_at, array_remove(array[a.approver_id, a.delegated_from], null), null, null, null, '/app/tasks/i/' || i.key
    from tm_approvals a join tm_items i on i.id = a.item_id where not p_all and i.org_id = org and i.sent_by = me and a.decision = 'pending')
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'number', number, 'title', title, 'sender', approval_name(sender), 'mine', sender is not distinct from me, 'state', state, 'role', role, 'step', step, 'steps', steps,
      'since', since, 'people', (select coalesce(jsonb_agg(n order by n), '[]') from (select approval_name(u) as n from unnest(people) u limit 4) z), 'count', coalesce(cardinality(people), 0),
      'by', approval_name(decided_by), 'at', decided_at, 'remark', remark, 'link', link,
      'reminded', (select max(n.created_at) from notifications n where n.dedupe_key like 'approval-remind:' || kind || ':' || rows.id || ':%')) order by since), '[]')
    into res from rows;
  return res;
end $$;

revoke all on function public.approval_cards(), public.approval_alone(text, text), public.approval_open(), public.approval_count(), public.approval_mine(), public.approval_budget(uuid, jsonb, uuid), public.approval_last_buy(text, text, uuid), public.approval_facts(text, uuid), public.approval_leaves(uuid[]) from public, anon;
grant execute on function public.approval_cards(), public.approval_alone(text, text), public.approval_open(), public.approval_count(), public.approval_mine(), public.approval_budget(uuid, jsonb, uuid), public.approval_last_buy(text, text, uuid), public.approval_facts(text, uuid), public.approval_leaves(uuid[]) to authenticated, service_role;
revoke all on function public.approval_morning() from public, anon, authenticated;
grant execute on function public.approval_morning() to service_role;

-- Those who run the company see what waits everywhere, the money, the contracts and the risks, and change nothing. Until now only the administrator had these views.
-- What is personal (pay, staff files, applicants, beds) is not in it.
create or replace function public.core_management_profile(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into access_profiles(org_id, code, name) values (p_org, 'management', 'Genel yönetim') on conflict (org_id, code) do nothing returning id into v;
  if v is null then return; end if;   -- only once: what an administrator changes later stays
  insert into profile_permissions(org_id, profile_id, permission)
    select p_org, v, k.key from permissions k where k.key in ('rapor.approvals.view', 'rapor.risks.view', 'rapor.decisions.view', 'rapor.saved_reports.share', 'core.work.view', 'core.red_flags.view', 'core.sod.view', 'maliyet.cash.view',
      'financing.records.view', 'acc.books.view', 'edoc.documents.view', 'contracts.cases.view', 'tender.tenders.view', 'ventures.records.view', 'land.records.view', 'property.deals.view', 'property.floor.view', 'it.subs.view', 'anaveri.health.view', 'hr.moves.view')
  on conflict do nothing;
end $$;
revoke all on function public.core_management_profile(uuid) from public, anon, authenticated;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := 'perform core_purchasing_profile(p_org);'; begin
  if position('core_management_profile' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(d, a, a || ' perform core_management_profile(p_org);'); end if;
end $do$;
select public.core_management_profile(id) from public.organizations;

do $do$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('approval-morning', '30 5 * * 1-6', 'select public.approval_morning()'); end if;   -- 08:30 in Istanbul
end $do$;

insert into ops.schema_versions(version) values ('0173_decisions') on conflict do nothing;
