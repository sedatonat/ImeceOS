-- Five gaps of the supply chain: what an order really cost once freight, customs and waiting are in, orders that nobody closes, the running clock of containers,
-- the same material lying at another site while one buys it, and who carries how much work.
-- Nothing is entered twice: goods, receipts, trips, customs and cards are read where they already are.

-- ───────────── Permission ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('procurement.po.short_close', 'procurement', 'Order: cancel what is left and close it', 'Sipariş: kalanı iptal edip kapat')
on conflict do nothing;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, 'procurement.po.short_close' from public.access_profiles a
   where a.is_system and a.code = 'org_admin' or exists (select 1 from public.profile_permissions p where p.profile_id = a.id and p.permission = 'procurement.po.change')
on conflict do nothing;

-- ───────────── 1. Freight, customs and the other costs of a shipment ─────────────
-- The kind of a cost is read from the words people already wrote, in English or Turkish.
create or replace function public.lg_cost_kind(p text) returns text language sql immutable parallel safe set search_path = public as $$
  select case
    when lower(btrim(p)) in ('freight', 'inland', 'customs', 'duty', 'port', 'waiting', 'insurance') then lower(btrim(p))
    when p ~* '(demur|detention|bekleme)' then 'waiting'
    when p ~* '(inland|[iİ]ç nakliye|haulage)' then 'inland'
    when p ~* '(freight|navlun|nakliye|ta[şs][ıi]ma|transport)' then 'freight'
    when p ~* '(duty|duties|vergi)' then 'duty'
    when p ~* '(customs|g[üu]mr[üu]k)' then 'customs'
    when p ~* '(\mport|liman|terminal|ardiye|storage)' then 'port'
    when p ~* '(insurance|sigorta)' then 'insurance'
    else 'other' end
$$;
alter table public.logistics_costs add column kind text generated always as (public.lg_cost_kind(coalesce(nullif(btrim(invoice_type), ''), description))) stored;   -- older rows often have only a description
alter table public.logistics_costs add column invoice_id uuid references public.invoices(id) on delete set null;     -- the supplier invoice this cost was taken from
create index logistics_costs_invoice on public.logistics_costs(invoice_id) where invoice_id is not null;
-- An order without a shipment record (bought in the same town) can carry a cost too.
alter table public.cost_allocations alter column shipment_id drop not null;
alter table public.cost_allocations add column po_id uuid references public.po(id) on delete cascade;
alter table public.cost_allocations add constraint cost_allocations_target check (num_nonnulls(shipment_id, po_id) = 1);
create index cost_allocations_po on public.cost_allocations(po_id) where po_id is not null;
drop trigger if exists aa_fill_org on public.cost_allocations;
create trigger aa_fill_org before insert or update on public.cost_allocations for each row execute function public.core_fill_wall('org_id', 'cost_id:logistics_costs:id', 'shipment_id:shipments:id', 'po_id:po:id');

create or replace view public.v_logistics_invoice_list with (security_invoker = true) as
  select l.id, l.level, l.voyage_id, l.shipment_id, s.scn, y.name as voyage_name, l.invoice_type, l.invoice_no, l.invoice_date, l.company, l.issued_to, l.description, l.amount, l.currency, l.cost_code, l.is_backcharge, l.backcharge_date,
         coalesce(nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email) as created_by_name, l.created_at, l.kind
    from logistics_costs l left join shipments s on s.id = l.shipment_id left join voyages y on y.id = coalesce(l.voyage_id, s.voyage_id) left join profiles p on p.id = l.created_by;

-- One entry for the invoice and its shares. p: kind, company, issued_to, number, on, amount, currency, note, voyage | shipments[] | orders[], basis (weight, value, equal), invoice, cost_code, charge_back, charge_on
-- The rate of a day, or nothing when none was ever entered: a missing rate leaves one amount open instead of stopping the whole list.
create or replace function public.lg_rate(p_org uuid, p_cur text, p_day date) returns numeric language sql stable security definer set search_path = public as $$
  select case when p_cur is null or p_cur = 'TRY' then 1 else (select x.rate_try from exchange_rates x where x.currency = p_cur and (x.org_id = p_org or x.org_id is null) and x.rate_try > 0 order by (x.rate_date <= p_day) desc, abs(x.rate_date - p_day), (x.org_id is not null) desc limit 1) end
$$;
create or replace function public.lg_cost_save(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); v uuid; v_amount numeric := nullif(p->>'amount', '')::numeric; v_basis text := coalesce(nullif(p->>'basis', ''), 'weight'); v_voyage uuid := nullif(p->>'voyage', '')::uuid; n int; v_sum numeric := 0; v_all numeric; r record; v_share numeric; i int := 0; v_on date := nullif(p->>'on', '')::date;
begin
  if v_org is null or not has_perm(v_org, 'logistics.logistics_costs.create') then raise exception 'You are not authorised to enter freight and customs costs.' using errcode = '42501'; end if;
  if coalesce(p->>'kind', '') not in ('freight', 'inland', 'customs', 'duty', 'port', 'waiting', 'insurance', 'other') then raise exception 'Choose what the invoice is for.'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount.'; end if;
  if btrim(coalesce(p->>'number', '')) = '' or btrim(coalesce(p->>'company', '')) = '' then raise exception 'Enter the firm and the invoice number.'; end if;
  if v_on is null then raise exception 'Enter the date of the invoice.'; end if;
  if v_basis not in ('weight', 'value', 'equal') then raise exception 'unknown value'; end if;
  if exists (select 1 from logistics_costs c where c.org_id = v_org and upper(btrim(c.invoice_no)) = upper(btrim(p->>'number')) and lower(btrim(c.company)) = lower(btrim(p->>'company')) and c.kind = p->>'kind') then
    raise exception 'This invoice of this firm is already recorded.';
  end if;
  create temp table if not exists lg_share(shipment_id uuid, po_id uuid, weight numeric, worth numeric) on commit drop;
  truncate lg_share;
  insert into lg_share(shipment_id, weight, worth)
    select s.id, coalesce(s.gross_weight, 0), coalesce((select sum(k.qty * l.unit_price) from packs q join pack_items k on k.pack_id = q.id join po_lines l on l.id = k.po_line_id where q.shipment_id = s.id), (select sum(l.qty * l.unit_price) from po_lines l where l.po_id = s.po_id and not l.deleted), 0) * case when v_basis = 'value' then lg_rate(v_org, (select q.currency from po q where q.id = s.po_id), v_on) else 1 end
      from shipments s where s.org_id = v_org and (s.voyage_id = v_voyage or s.id in (select x::uuid from jsonb_array_elements_text(coalesce(p->'shipments', '[]')) x) or s.po_id in (select x::uuid from jsonb_array_elements_text(coalesce(p->'orders', '[]')) x));
  insert into lg_share(po_id, weight, worth)
    select o.id, 0, coalesce((select sum(l.qty * l.unit_price) from po_lines l where l.po_id = o.id and not l.deleted), 0) * case when v_basis = 'value' then lg_rate(v_org, o.currency, v_on) else 1 end from po o
     where o.org_id = v_org and o.id in (select x::uuid from jsonb_array_elements_text(coalesce(p->'orders', '[]')) x) and not exists (select 1 from shipments s where s.po_id = o.id);
  select count(*), case v_basis when 'weight' then sum(weight) when 'value' then sum(worth) end into n, v_all from lg_share;
  if v_basis = 'value' and exists (select 1 from lg_share where worth is null) then raise exception 'An exchange rate is missing for one of the orders. Share the invoice by weight or equally.'; end if;
  if n = 0 and v_voyage is null then raise exception 'Choose what was carried: a voyage, a shipment or an order.'; end if;   -- a voyage may get its shipments later
  insert into logistics_costs(org_id, level, voyage_id, shipment_id, invoice_type, invoice_no, invoice_date, company, issued_to, description, amount, currency, cost_code, is_backcharge, backcharge_date, invoice_id, created_by)
    values (v_org, case when v_voyage is not null then 'voyage' when n = 1 and (select shipment_id from lg_share) is not null then 'shipment' else 'order' end, v_voyage, case when v_voyage is null and n = 1 then (select shipment_id from lg_share) end, p->>'kind', btrim(p->>'number'), v_on, btrim(p->>'company'),
      coalesce(nullif(btrim(p->>'issued_to'), ''), (select name from organizations where id = v_org)), nullif(btrim(p->>'note'), ''), v_amount, coalesce(nullif(p->>'currency', ''), 'EUR'), nullif(btrim(p->>'cost_code'), ''), coalesce((p->>'charge_back')::boolean, false), nullif(p->>'charge_on', '')::date, nullif(p->>'invoice', '')::uuid, auth.uid()) returning id into v;
  for r in select * from lg_share order by weight desc, worth desc, shipment_id, po_id loop
    i := i + 1;
    v_share := case when i = n then v_amount - v_sum when coalesce(v_all, 0) > 0 then round(v_amount * (case v_basis when 'weight' then r.weight else r.worth end) / v_all, 2) else round(v_amount / n, 2) end;
    v_sum := v_sum + v_share;
    insert into cost_allocations(org_id, cost_id, shipment_id, po_id, amount) values (v_org, v, r.shipment_id, r.po_id, v_share);
  end loop;
  return v;
end $$;

-- What every order cost on top of the goods. Amounts of other currencies are turned into the currency of the order with the rate of the invoice day.
create or replace function public.lg_real_costs(p_from date default null) returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org where is_active() and not core_is_external() and can_see_price()),
  s as materialized (select x.id, x.po_id, x.status, x.voyage_id, v.origin_country as f, v.dest_country as t, c.ata from o join shipments x on x.org_id = o.org left join voyages v on v.id = x.voyage_id left join consignments c on c.id = x.consignment_id where x.po_id is not null),
  a as materialized (
    select coalesce(s.po_id, x.po_id) as po_id, l.id, l.kind, l.currency, l.invoice_date as day, l.invoice_no, l.company, sum(x.amount) as amount
      from o join logistics_costs l on l.org_id = o.org and not l.is_backcharge join cost_allocations x on x.cost_id = l.id left join s on s.id = x.shipment_id group by 1, 2),
  p as materialized (select q.* from po q where q.id in (select po_id from s union select po_id from a) and q.status in ('approved', 'closed') and (p_from is null or coalesce(q.opening_date, q.created_at::date) >= p_from or exists (select 1 from s where s.po_id = q.id and s.ata >= p_from))),
  g as (select l.po_id, sum(l.qty * l.unit_price) as worth from po_lines l join p on p.id = l.po_id where not l.deleted group by 1),
  k as (select s.po_id, sum(i.qty * l.unit_price) as worth from s join packs q on q.shipment_id = s.id join pack_items i on i.pack_id = q.id join po_lines l on l.id = i.po_line_id group by 1),
  m as (select s.po_id, count(*) as n, count(*) filter (where s.status = 'at_site') as here, max(s.ata) as last_on, mode() within group (order by s.f) as f, mode() within group (order by s.t) as t from s group by 1),
  -- the price agreed for the trips that carried it, shared by weight
  tw as (select c.trip_code, sum(c.weight_kg) as kg, count(*) as n from o join lg_consignment c on c.org_id = o.org group by 1),
  tr as (select c.po_code, sum(t.freight_eur * coalesce(c.weight_kg / nullif(tw.kg, 0), 1.0 / tw.n)) as eur, max(t.departed_at)::date as day from o join lg_consignment c on c.org_id = o.org join tw on tw.trip_code = c.trip_code join lg_trip t on t.code = c.trip_code and t.org_id = o.org where t.freight_eur is not null group by 1),
  r as materialized (select z.cur, z.day, lg_rate(o.org, z.cur, z.day) as rate from o, (select distinct currency as cur, day from a union select distinct p.currency, a.day from a join p on p.id = a.po_id union select distinct 'EUR', tr.day from tr union select distinct p.currency, tr.day from tr join p on p.number = tr.po_code) z where z.cur is not null and z.day is not null),
  c as (select a.po_id, jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'no', a.invoice_no, 'firm', a.company, 'on', a.day, 'amount', a.amount, 'cur', a.currency, 'own', case when a.currency = p.currency then a.amount else round(a.amount * r1.rate / r2.rate, 2) end) order by a.day, a.kind) as rows
          from a join p on p.id = a.po_id join r r1 on r1.cur = a.currency and r1.day = a.day join r r2 on r2.cur = p.currency and r2.day = a.day group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'title', p.title, 'project_id', p.project_id, 'vendor_id', p.vendor_id, 'vendor', w.name, 'cur', p.currency, 'term', coalesce(p.incoterm_code, upper(left(btrim(p.incoterms), 3))), 'worth', round(g.worth, 2),
      'carried', round(least(coalesce(k.worth, g.worth), g.worth), 2), 'n', coalesce(m.n, 0), 'here', coalesce(m.here, 0), 'last_on', m.last_on, 'from', m.f, 'to', m.t, 'agreed', round(tr.eur * r1.rate / r2.rate, 2), 'costs', coalesce(c.rows, '[]')) order by m.last_on desc nulls first, p.number), '[]')
    from p join g on g.po_id = p.id left join vendors w on w.id = p.vendor_id left join k on k.po_id = p.id left join m on m.po_id = p.id left join c on c.po_id = p.id left join tr on tr.po_code = p.number left join r r1 on r1.cur = 'EUR' and r1.day = tr.day left join r r2 on r2.cur = p.currency and r2.day = tr.day
   where g.worth > 0
$$;

-- ───────────── 2. Orders that wait to be closed ─────────────
create or replace function public.po_close_list() returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org, can_see_price() as price where is_active() and not core_is_external()),
  p as materialized (select q.*, o.price from o join po q on q.org_id = o.org and q.status = 'approved' and q.po_type is distinct from 'SC' and not coalesce(q.is_blanket, false)),
  l as materialized (select x.id, x.po_id, x.qty, x.unit_price, coalesce(x.material_type, 'permanent') = 'service' as service from p join po_lines x on x.po_id = p.id and not x.deleted),
  r as materialized (select i.po_line_id as id, coalesce(sum(m.qty) filter (where d.doc_type in ('receipt', 'vendor_return') and stock_doc_final(d.doc_type, d.status)), 0) as got, max(d.doc_date) filter (where d.doc_type = 'receipt' and d.status = 'approved') as last_on, bool_or(d.doc_type = 'receipt' and d.status in ('draft', 'waiting')) as waits
                       from l join inventory_items i on i.po_line_id = l.id join stock_moves m on m.inventory_item_id = i.id join stock_docs d on d.id = m.doc_id group by 1),
  v as materialized (select y.po_line_id as id, sum(y.qty) as billed, max(h.invoice_date) as last_on from l join invoice_lines y on y.po_line_id = l.id left join invoices h on h.id = y.invoice_id group by 1),
  -- a service never enters a warehouse: what was invoiced counts as done
  d as (select l.*, case when l.service then coalesce(v.billed, 0) else coalesce(r.got, 0) end as done, coalesce(v.billed, 0) as billed, case when l.service then v.last_on else r.last_on end as last_on, r.waits from l left join r on r.id = l.id left join v on v.id = l.id),
  t as (select d.po_id, count(*) as lines, sum(d.qty * d.unit_price) as worth, sum(greatest(d.qty - d.done, 0) * d.unit_price) as open_worth, count(*) filter (where d.qty - d.done > 1e-6) as open_lines,
               count(*) filter (where not d.service and d.done - d.billed > 1e-6) as unbilled, sum(case when d.service then 0 else greatest(d.done - d.billed, 0) * d.unit_price end) as unbilled_worth, max(d.last_on) as last_on, coalesce(bool_or(d.waits), false) as waits, bool_and(d.service) as service
          from d group by 1),
  b as (select i.po_id, count(*) filter (where i.status not in ('approved', 'paid')) as open_bills from invoices i join p on p.id = i.po_id group by 1),
  n as (select distinct on (e.po_id) e.po_id, e.body, e.created_at::date as day, e.next_action_date as next_on from expediting_log e join p on p.id = e.po_id order by e.po_id, e.created_at desc),
  h as (select s.po_id, count(*) filter (where s.status <> 'at_site') as moving from shipments s join p on p.id = s.po_id group by 1)
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'title', p.title, 'project_id', p.project_id, 'vendor_id', p.vendor_id, 'vendor', w.name, 'cur', p.currency, 'due', p.delivery_date, 'buyer', p.originator, 'worth', case when p.price then round(t.worth, 2) end, 'open_worth', case when p.price then round(t.open_worth, 2) end,
      'share', case when t.worth > 0 then round(1 - t.open_worth / t.worth, 4) end, 'lines', t.lines, 'service', t.service, 'open_lines', t.open_lines, 'unbilled', t.unbilled, 'unbilled_worth', case when p.price then round(t.unbilled_worth, 2) end, 'waits', t.waits, 'open_bills', coalesce(b.open_bills, 0), 'last_on', t.last_on, 'moving', coalesce(h.moving, 0), 'note', n.body, 'note_on', n.day, 'next_on', n.next_on) order by p.delivery_date nulls last, p.number), '[]')
    from p join t on t.po_id = p.id left join vendors w on w.id = p.vendor_id left join b on b.po_id = p.id left join n on n.po_id = p.id left join h on h.po_id = p.id
$$;

do $do$ declare d text := pg_get_functiondef('public.po_close_blockers(uuid)'::regprocedure); a text := 'to cancel the rest, revise the order and reduce the quantity'; begin
  if position(a in d) = 0 then raise exception 'patch: po_close_blockers'; end if;
  execute replace(d, a, 'if the rest will not come, use the page Orders to close');
end $do$;
-- The lines of an approved order stay locked; only the rule below may lower them to what came.
do $do$ declare d text := pg_get_functiondef('public.po_lines_lock()'::regprocedure); a text := 'if auth.uid() is null or current_setting(''role'') <> ''authenticated'' or pg_trigger_depth() > 1 then'; begin
  if position(a in d) = 0 then raise exception 'patch: po_lines_lock'; end if;
  execute replace(d, a, 'if auth.uid() is null or current_setting(''role'') <> ''authenticated'' or pg_trigger_depth() > 1 or (tg_op = ''UPDATE'' and current_setting(''app.po_short'', true) = new.po_id::text) then');
end $do$;
create or replace function public.po_line_done(p_line uuid) returns numeric language sql stable security definer set search_path = public as $$
  select case when coalesce(l.material_type, 'permanent') = 'service' then coalesce((select sum(i.qty) from invoice_lines i where i.po_line_id = l.id), 0)
              else coalesce((select sum(s.received - s.vendor_returned) from inventory_summary s where s.po_line_id = l.id), 0) end from po_lines l where l.id = p_line and l.org_id = current_org()
$$;
-- The rest will not come: the order keeps what came, the open amount leaves the commitments and the old state stays readable as a revision. No new approval, because the amount only goes down.
create or replace function public.po_close_short(p_po uuid, p_reason text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare x po; v_org uuid := current_org(); v_text text;
begin
  select * into x from po where id = p_po and org_id = v_org for update;
  if x.id is null then raise exception 'Order not found.'; end if;
  if not has_perm(v_org, 'procurement.po.short_close', null, x.project_id) then raise exception 'You are not authorised to cancel the rest of an order.' using errcode = '42501'; end if;
  if x.status <> 'approved' then raise exception 'Only an approved order can be closed.'; end if;
  if x.po_type = 'SC' or coalesce(x.is_blanket, false) then raise exception 'A subcontract or a blanket agreement is not closed here.'; end if;
  v_text := case p_reason when 'vendor' then 'the supplier will not deliver the rest' when 'measure' then 'came by weight or measure, nothing is missing' when 'not_needed' then 'the rest is not needed' when 'elsewhere' then 'the rest was bought elsewhere' end;
  if v_text is null then raise exception 'Choose why the rest will not come.'; end if;
  if exists (select 1 from stock_moves m join stock_docs d on d.id = m.doc_id join inventory_items i on i.id = m.inventory_item_id where i.po_id = p_po and d.doc_type = 'receipt' and d.status in ('draft', 'waiting')) then raise exception 'A goods receipt of this order is awaiting approval. Decide it first.'; end if;
  if exists (select 1 from invoices where po_id = p_po and status not in ('approved', 'paid')) then raise exception 'An invoice of this order is not approved yet. Decide it first.'; end if;
  perform set_config('app.po_short', p_po::text, true);
  update po set rev = coalesce(rev, 0) + 1, revision_reason = 'Closed with what came: ' || v_text || coalesce(' · ' || nullif(btrim(p_note), ''), '') where id = p_po;
  -- what is no longer needed leaves the requisition as well, so that nobody buys it again
  if p_reason = 'not_needed' then
    update mr_lines m set deleted = true from po_lines l where l.po_id = p_po and not l.deleted and l.mr_line_id = m.id and not m.deleted and not exists (select 1 from po_lines y join po q on q.id = y.po_id where y.mr_line_id = m.id and not y.deleted and y.id <> l.id and q.status not in ('cancelled', 'declined'))
      and po_line_done(l.id) <= 0;
  end if;
  update po_lines l set qty = g.got, deleted = g.got <= 0 from (select y.id, po_line_done(y.id) as got from po_lines y where y.po_id = p_po and not y.deleted) g
   where l.id = g.id and l.qty - g.got > 1e-6;
  perform set_config('app.po_short', '', true);
  update po set status = 'closed', closed_reason = p_reason where id = p_po;
end $$;
-- Many at once: only those without anything open are closed; the others come back with their reason.
create or replace function public.po_close_many(p_ids uuid[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); r record; n int := 0; w text[]; kept jsonb := '[]';
begin
  for r in select id, number, project_id, status from po where org_id = v_org and id = any(p_ids) order by number loop
    if not has_perm(v_org, 'procurement.po.change', null, r.project_id) then raise exception 'You are not authorised to close an order.' using errcode = '42501'; end if;
    w := case when r.status <> 'approved' then array['Only an approved order can be closed.'] else po_close_blockers(r.id) end;
    if cardinality(w) > 0 then kept := kept || jsonb_build_object('number', r.number, 'why', w); continue; end if;
    update po set status = 'closed', closed_reason = 'complete' where id = r.id;
    n := n + 1;
  end loop;
  return jsonb_build_object('closed', n, 'kept', kept);
end $$;

-- ───────────── 3. The clock of a container ─────────────
-- It starts the day the box leaves the vessel and stops the day the empty box is handed back. Days are calendar days, both ends count.
alter table public.containers
  add column line text check (length(line) <= 120),                                                  -- the shipping line or lessor who owns the box
  add column gate_out date, add column site_on date, add column emptied_on date,
  add column return_place text check (length(return_place) <= 160),
  add column late_reason text check (late_reason in ('customs', 'documents', 'truck', 'site', 'return', 'line')),
  add column billed_days int check (billed_days >= 0), add column billed_amount numeric(14,2) check (billed_amount >= 0), add column billed_currency text check (billed_currency ~ '^[A-Z]{3}$'),
  add column billed_cost_id uuid references public.logistics_costs(id) on delete set null,
  add column note text check (length(note) <= 500);
create index containers_billed on public.containers(billed_cost_id) where billed_cost_id is not null;
create table public.lg_container_terms (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null default public.current_org() references public.organizations(id),
  line       text check (length(line) <= 120),                                                       -- empty: every line without its own terms
  country    text check (country ~ '^[A-Z]{2}$'),                                                    -- country of arrival; empty: all
  size       text check (size in ('20', '40', 'special', 'reefer')),                                 -- empty: all
  free_days  int not null check (free_days between 0 and 120),
  steps      jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 6),   -- [{"days": 5, "rate": 60}, {"rate": 100}] after the free days; the last one goes on
  currency   text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  since      date not null default current_date,
  note       text check (length(note) <= 300),
  updated_by uuid, updated_at timestamptz not null default now()
);
create unique index lg_container_terms_one on public.lg_container_terms(org_id, lower(coalesce(line, '')), coalesce(country, ''), coalesce(size, ''), since);
select public.core_setup_table('lg_container_terms', null, 'logistics.containers.change');

-- The receipt for the empty box is the proof when the line charges too many days, so a container keeps files.
do $do$ declare d text := pg_get_functiondef('public.core_file_perm(text)'::regprocedure); a text := 'when ''eq_rental_bill'' then ''equipment.rental_bills.change'''; begin
  if position(a in d) = 0 then raise exception 'patch: core_file_perm'; end if;
  execute replace(d, a, a || ' when ''container'' then ''logistics.containers.change''');
end $do$;
create or replace function public.lg_container_size(p_type text) returns text language sql immutable parallel safe set search_path = public as $$
  select case when p_type ~* '(RF|R1|RE)' then 'reefer' when p_type ~* '(OT|FR|U1|P1|PL)' then 'special' when p_type ~ '^2' then '20' else '40' end $$;
create or replace function public.lg_container_charge(p_over int, p_steps jsonb) returns numeric language sql immutable parallel safe set search_path = public as $$
  select coalesce(sum(greatest(least(coalesce(p_over, 0), x.start + coalesce(x.days, 100000)) - x.start, 0) * x.rate), 0) from (
    select s.n, (s.v->>'days')::int as days, (s.v->>'rate')::numeric as rate, coalesce(sum((s.v->>'days')::int) over (order by s.n rows between unbounded preceding and 1 preceding), 0) as start from jsonb_array_elements(coalesce(p_steps, '[]')) with ordinality s(v, n)) x $$;

create or replace function public.lg_container_clock(p_past int default 365) returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org, (now() at time zone 'Europe/Istanbul')::date as today where is_active() and not core_is_external()),
  c as materialized (select k.*, v.name as voyage, v.project_id, v.origin_country, v.dest_country, o.today from o join containers k on k.org_id = o.org left join voyages v on v.id = k.voyage_id where k.ownership <> 'shipper' and (k.export_date is null or k.export_date > o.today - p_past)),
  s as materialized (select distinct c.id as box, x.id, x.po_id, x.description, x.consignment_id from c join packs p on p.container_id = c.id join shipments x on x.id = p.shipment_id),
  w as (select s.box, (array_agg(q.project_id) filter (where q.id is not null))[1] as project_id, jsonb_agg(distinct jsonb_build_object('id', q.id, 'number', q.number)) filter (where q.id is not null) as orders, string_agg(distinct s.description, ', ') as goods from s left join po q on q.id = s.po_id group by 1),
  n as (select z.box, max(k.transport_mode) as mode, max(coalesce(k.eta_port, k.eta)) as eta from (select distinct box, consignment_id from s) z join consignments k on k.id = z.consignment_id group by 1),
  g as (select z.box, bool_and(u.at_out is not null) as cleared, max(u.at_out) as cleared_on, max(u.declaration_no) as paper, max(u.declaration_date) as paper_on, max(u.customs_point) as point from (select distinct box, consignment_id from s) z join customs u on u.consignment_id = z.consignment_id group by 1),
  h as (select distinct on (s.box) s.box, e.title, e.exc_type as kind, e.due_date from s join lg_shipment_exceptions e on e.shipment_id = s.id and e.status = 'open' order by s.box, e.created_at desc)
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'no', c.container_no, 'type', coalesce(c.container_type, c.iso_type), 'size', lg_container_size(coalesce(c.container_type, c.iso_type)), 'line', c.line, 'voyage_id', c.voyage_id, 'voyage', c.voyage, 'project_id', coalesce(c.project_id, w.project_id), 'from', c.origin_country, 'to', c.dest_country, 'mode', n.mode, 'eta', n.eta,
      'port_on', c.ata_port, 'out_on', c.gate_out, 'site_on', c.site_on, 'at_site', c.at_site, 'empty_on', c.emptied_on, 'back_on', c.export_date, 'place', c.return_place, 'free', coalesce(c.allowance_days, t.free_days), 'steps', coalesce(t.steps, '[]'), 'cur', t.currency, 'orders', coalesce(w.orders, '[]'), 'goods', w.goods,
      'cleared', g.cleared, 'cleared_on', g.cleared_on, 'paper', g.paper, 'paper_on', g.paper_on, 'point', g.point, 'trouble', h.title, 'trouble_kind', h.kind, 'reason', c.late_reason, 'billed_days', c.billed_days, 'billed', c.billed_amount, 'billed_cur', c.billed_currency, 'note', c.note) order by c.ata_port nulls last, c.container_no), '[]')
    from c left join w on w.box = c.id left join n on n.box = c.id left join g on g.box = c.id left join h on h.box = c.id
    left join lateral (select x.* from lg_container_terms x where x.org_id = c.org_id and (x.line is null or lower(x.line) = lower(coalesce(c.line, ''))) and (x.country is null or x.country = c.dest_country) and (x.size is null or x.size = lg_container_size(coalesce(c.container_type, c.iso_type))) and x.since <= coalesce(c.ata_port, c.today)
       order by (x.line is not null) desc, (x.country is not null) desc, (x.size is not null) desc, x.since desc limit 1) t on true
$$;

-- p_step: port, out, site, empty, back (each with a day), undo (takes back the last one), set (line, free days, place, reason, note), bill (what the line charged)
create or replace function public.lg_container_step(p_id uuid, p_step text, p jsonb default '{}') returns void language plpgsql security definer set search_path = public as $$
declare c containers; v_org uuid := current_org(); v_today date := (now() at time zone 'Europe/Istanbul')::date; d date := coalesce(nullif(p->>'on', '')::date, (now() at time zone 'Europe/Istanbul')::date); v_prev date; v uuid;
begin
  select * into c from containers where id = p_id and org_id = v_org for update;
  if c.id is null then raise exception 'Container not found.'; end if;
  if not has_perm(v_org, 'logistics.containers.change', null, (select project_id from voyages where id = c.voyage_id)) then raise exception 'You are not authorised to move a container.' using errcode = '42501'; end if;
  if p_step in ('port', 'out', 'site', 'empty', 'back') then
    if d > v_today then raise exception 'The day cannot be in the future.'; end if;
    if c.export_date is not null then raise exception 'This container was handed back already.'; end if;
    if p_step <> 'port' and c.ata_port is null then raise exception 'First record the day it reached the port.'; end if;
    v_prev := case p_step when 'out' then c.ata_port when 'site' then coalesce(c.gate_out, c.ata_port) when 'empty' then coalesce(c.site_on, c.gate_out, c.ata_port) when 'back' then coalesce(c.emptied_on, c.site_on, c.gate_out, c.ata_port) end;
    if d < v_prev then raise exception 'The day is before the step before it (%).', to_char(v_prev, 'DD.MM.YYYY'); end if;
  end if;
  if p_step = 'port' then update containers set ata_port = d where id = p_id;
  elsif p_step = 'out' then update containers set gate_out = d where id = p_id;
  elsif p_step = 'site' then update containers set site_on = d, at_site = true where id = p_id;
  elsif p_step = 'empty' then update containers set emptied_on = d, at_site = true where id = p_id;
  elsif p_step = 'back' then update containers set export_date = d, return_place = coalesce(nullif(btrim(p->>'place'), ''), return_place) where id = p_id;
  elsif p_step = 'undo' then
    if c.billed_cost_id is not null then raise exception 'The invoice of the line is recorded; the days cannot be changed any more.'; end if;
    if c.export_date is not null then update containers set export_date = null where id = p_id;
    elsif c.emptied_on is not null then update containers set emptied_on = null where id = p_id;
    elsif c.site_on is not null or c.at_site then update containers set site_on = null, at_site = false where id = p_id;
    elsif c.gate_out is not null then update containers set gate_out = null where id = p_id;
    elsif c.ata_port is not null then update containers set ata_port = null where id = p_id;
    else raise exception 'There is nothing to take back.'; end if;
  elsif p_step = 'set' then
    update containers set line = case when p ? 'line' then nullif(btrim(p->>'line'), '') else line end, allowance_days = case when p ? 'free' then nullif(p->>'free', '')::int else allowance_days end, return_place = case when p ? 'place' then nullif(btrim(p->>'place'), '') else return_place end,
      late_reason = case when p ? 'reason' then nullif(p->>'reason', '') else late_reason end, note = case when p ? 'note' then nullif(btrim(p->>'note'), '') else note end where id = p_id;
  elsif p_step = 'bill' then
    if c.billed_cost_id is not null then raise exception 'The invoice of the line is recorded already.'; end if;
    v := lg_cost_save(jsonb_build_object('kind', 'waiting', 'company', coalesce(nullif(btrim(p->>'company'), ''), c.line), 'number', p->>'number', 'on', p->>'on', 'amount', p->>'amount', 'currency', p->>'currency', 'note', c.container_no, 'charge_back', p->'charge_back',
      'shipments', coalesce((select jsonb_agg(distinct q.shipment_id) from packs q where q.container_id = p_id), '[]'), 'voyage', case when exists (select 1 from packs q where q.container_id = p_id) then null else c.voyage_id end));
    update containers set billed_days = nullif(p->>'days', '')::int, billed_amount = (p->>'amount')::numeric, billed_currency = coalesce(nullif(p->>'currency', ''), 'USD'), billed_cost_id = v where id = p_id;
  else raise exception 'unknown step'; end if;
end $$;

-- ───────────── 4. The same material at another site ─────────────
create table public.wh_asks (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org() references public.organizations(id),
  mr_line_id   uuid references public.mr_lines(id) on delete set null,                               -- the need it covers
  description  text not null check (btrim(description) <> '' and length(description) <= 500),
  stock_code   text,
  unit         text not null,
  qty          numeric(14,3) not null check (qty > 0),
  from_project_id   uuid not null references public.projects(id),
  from_warehouse_id uuid not null references public.warehouses(id),
  to_project_id     uuid not null references public.projects(id),
  needed_on    date,
  note         text check (length(note) <= 500),
  status       text not null default 'asked' check (status in ('asked', 'agreed', 'refused', 'sent', 'received', 'cancelled')),
  given_qty    numeric(14,3) check (given_qty > 0),
  send_on      date,
  answer       text check (length(answer) <= 500),
  asked_by     uuid default auth.uid(), asked_at timestamptz not null default now(),
  answered_by  uuid, answered_at timestamptz,
  transfer_id  uuid references public.project_transfers(id) on delete set null,
  updated_by   uuid, updated_at timestamptz not null default now(),
  check (from_project_id <> to_project_id)
);
create index wh_asks_open on public.wh_asks(org_id, status) where status in ('asked', 'agreed', 'sent');
select public.core_setup_table('wh_asks', null, null);

-- Needs nobody has ordered yet, with every other site that holds more of the same than it uses in 90 days and still needs itself.
create or replace function public.wh_elsewhere(p_mr uuid default null) returns jsonb language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org, (now() at time zone 'Europe/Istanbul')::date as today, can_see_price() as price where is_active() and not core_is_external()),
  b as materialized (
    select w.project_id, m.warehouse_id, i.id as item, nullif(btrim(coalesce(i.stock_code, l.stock_code)), '') as code, lower(btrim(i.description)) as name, coalesce(i.unit, '') as unit, i.unit_price, i.currency, sum(m.qty) as qty, max(d.doc_date) as moved_on, coalesce(-sum(m.qty) filter (where d.doc_type = 'withdrawal' and d.doc_date > o.today - 90), 0) as used
      from o join stock_moves m on m.org_id = o.org join stock_docs d on d.id = m.doc_id and stock_doc_final(d.doc_type, d.status) join inventory_items i on i.id = m.inventory_item_id join warehouses w on w.id = m.warehouse_id and w.project_id is not null and coalesce(w.include_in_stock_totals, true) left join po_lines l on l.id = i.po_line_id group by 1, 2, 3, 4, 5, 6),
  q as (select inventory_item_id as item, warehouse_id, sum(held_qty) as held from o join v_wh_qc_blocked z on z.org_id = o.org group by 1, 2),
  st as materialized (
    select b.project_id, b.name, b.unit, max(b.code) as code, sum(b.qty) - coalesce(sum(q.held), 0) as here, sum(b.used) as used, max(b.moved_on) as moved_on, (array_agg(b.warehouse_id order by b.qty desc))[1] as warehouse_id, (array_agg(b.unit_price order by b.qty desc))[1] as price, (array_agg(b.currency order by b.qty desc))[1] as cur
      from b left join q on q.item = b.item and q.warehouse_id = b.warehouse_id group by 1, 2, 3 having sum(b.qty) > 0),
  need as materialized (
    select l.id, l.mr_id, m.number, l.item_no, m.project_id, l.description, lower(btrim(l.description)) as name, coalesce(l.unit, '') as unit, nullif(btrim(l.stock_code), '') as code, coalesce(l.ros_date, m.ros_date) as need_on, m.status, m.originator, l.est_unit_price, l.currency,
           l.qty - coalesce((select sum(y.qty) from po_lines y join po z on z.id = y.po_id where y.mr_line_id = l.id and not y.deleted and z.status not in ('cancelled', 'declined')), 0) - coalesce((select sum(coalesce(k.given_qty, k.qty)) from wh_asks k where k.mr_line_id = l.id and k.status in ('asked', 'agreed', 'sent', 'received')), 0) as qty, l.qty as whole
      from o join mr m on m.org_id = o.org and (m.status in ('waiting', 'approved') or m.id = p_mr and m.status = 'draft') join mr_lines l on l.mr_id = m.id and not l.deleted
       and not exists (select 1 from po_lines y join po z on z.id = y.po_id where y.mr_line_id = l.id and not y.deleted and z.status not in ('cancelled', 'declined'))),
  own as (select project_id, name, unit, sum(greatest(qty, 0)) as qty from need group by 1, 2, 3),
  given as (select from_project_id as project_id, lower(btrim(description)) as name, unit, sum(coalesce(given_qty, qty)) as qty from o join wh_asks k on k.org_id = o.org and k.status in ('asked', 'agreed') group by 1, 2, 3),
  spare as materialized (select st.*, st.here - st.used - coalesce(own.qty, 0) - coalesce(given.qty, 0) as qty from st left join own on own.project_id = st.project_id and own.name = st.name and own.unit = st.unit left join given on given.project_id = st.project_id and given.name = st.name and given.unit = st.unit),
  hit as (
    select need.id, spare.project_id, spare.name from need join spare on spare.name = need.name and spare.unit = need.unit and spare.project_id <> need.project_id and spare.qty > 0 where need.qty > 0 and (p_mr is null or need.mr_id = p_mr)
    union select need.id, spare.project_id, spare.name from need join spare on spare.code = need.code and spare.unit = need.unit and spare.project_id <> need.project_id and spare.qty > 0 where need.qty > 0 and (p_mr is null or need.mr_id = p_mr))
  select coalesce(jsonb_agg(jsonb_build_object('id', need.id, 'mr_id', need.mr_id, 'mr', need.number, 'item', need.item_no, 'project_id', need.project_id, 'name', need.description, 'unit', need.unit, 'code', need.code, 'qty', need.qty, 'whole', need.whole, 'need_on', need.need_on, 'status', need.status, 'who', need.originator,
      'price', case when o.price then need.est_unit_price end, 'cur', need.currency, 'at', x.at) order by need.need_on nulls last, need.number, need.item_no), '[]')
    from o, need join lateral (select jsonb_agg(jsonb_build_object('project_id', s.project_id, 'warehouse_id', s.warehouse_id, 'here', s.here, 'spare', round(s.qty, 3), 'moved_on', s.moved_on, 'price', case when o.price then s.price end, 'cur', s.cur)
        order by (select country from projects where id = s.project_id) is distinct from (select country from projects where id = need.project_id), least(s.qty, need.qty) desc, s.qty desc) as at
      from hit h join spare s on s.project_id = h.project_id and s.name = h.name and s.unit = need.unit where h.id = need.id) x on x.at is not null
$$;

create or replace function public.wh__tell(p_ids uuid[], p_title text, p_link text, p_key text) returns void language sql security definer set search_path = public as $$
  insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) select distinct u, 'info', p_title, p_link, false, p_key || ':' || u, auth.uid() from unnest(p_ids) u where u is not null and u is distinct from auth.uid() on conflict (dedupe_key) do nothing $$;

-- p: line, from, warehouse, qty, needed_on, note
create or replace function public.wh_ask(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); l record; v uuid; v_from uuid := nullif(p->>'from', '')::uuid; v_wh uuid := nullif(p->>'warehouse', '')::uuid; v_qty numeric := nullif(p->>'qty', '')::numeric;
begin
  select x.id, x.description, x.unit, x.stock_code, m.project_id, m.number, coalesce(x.ros_date, m.ros_date) as need_on into l from mr_lines x join mr m on m.id = x.mr_id where x.id = nullif(p->>'line', '')::uuid and m.org_id = v_org and not x.deleted;
  if l.id is null then raise exception 'Requisition line not found.'; end if;
  if not (has_perm(v_org, 'procurement.mr.create', null, l.project_id) or has_perm(v_org, 'warehouse.project_transfers.create', null, l.project_id)) then raise exception 'You are not authorised to ask another site for material.' using errcode = '42501'; end if;
  if coalesce(v_qty, 0) <= 0 then raise exception 'Enter a quantity.'; end if;
  if not exists (select 1 from warehouses w where w.id = v_wh and w.org_id = v_org and w.project_id = v_from) then raise exception 'Choose the site and the warehouse that has it.'; end if;
  if exists (select 1 from wh_asks k where k.mr_line_id = l.id and k.from_project_id = v_from and k.status in ('asked', 'agreed')) then raise exception 'This site was asked already for this line.'; end if;
  insert into wh_asks(org_id, mr_line_id, description, stock_code, unit, qty, from_project_id, from_warehouse_id, to_project_id, needed_on, note, asked_by)
    values (v_org, l.id, l.description, l.stock_code, coalesce(l.unit, ''), v_qty, v_from, v_wh, l.project_id, coalesce(nullif(p->>'needed_on', '')::date, l.need_on), nullif(btrim(p->>'note'), ''), auth.uid()) returning id into v;
  perform wh__tell((select array_agg(r.user_id) from user_roles r where r.org_id = v_org and r.role_name = 'warehouse_manager' and (r.project_id is null or r.project_id = v_from)), 'Another site asks for material: ' || l.description, '/app/wms/surplus?v=asks', 'wh-ask:' || v);
  return v;
end $$;
-- p_yes: with quantity and the day it leaves; no: with a reason
create or replace function public.wh_ask_answer(p_id uuid, p_yes boolean, p_qty numeric default null, p_on date default null, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare k wh_asks; v_org uuid := current_org();
begin
  select * into k from wh_asks where id = p_id and org_id = v_org for update;
  if k.id is null then raise exception 'Request not found.'; end if;
  if not has_perm(v_org, 'warehouse.project_transfers.create', null, k.from_project_id) then raise exception 'You are not authorised to answer for this site.' using errcode = '42501'; end if;
  if k.status not in ('asked', 'agreed') then raise exception 'This request was answered already.'; end if;
  if p_yes then
    if coalesce(p_qty, k.qty) <= 0 or coalesce(p_qty, k.qty) > k.qty then raise exception 'The quantity cannot be more than what was asked (%).', trim(trailing '.' from trim(trailing '0' from k.qty::text)); end if;
    if p_on is null then raise exception 'Enter the day it leaves.'; end if;
    update wh_asks set status = 'agreed', given_qty = coalesce(p_qty, k.qty), send_on = p_on, answer = nullif(btrim(p_note), ''), answered_by = auth.uid(), answered_at = now() where id = p_id;
  else
    if btrim(coalesce(p_note, '')) = '' then raise exception 'Write why it cannot be given.'; end if;
    update wh_asks set status = 'refused', given_qty = null, send_on = null, answer = btrim(p_note), answered_by = auth.uid(), answered_at = now() where id = p_id;
  end if;
  perform wh__tell(array[k.asked_by], case when p_yes then 'The site will send it: ' else 'The site cannot give it: ' end || k.description, '/app/wms/surplus?v=asks', 'wh-ask-answer:' || p_id || ':' || p_yes);
end $$;
create or replace function public.wh_ask_cancel(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare k wh_asks; v_org uuid := current_org();
begin
  select * into k from wh_asks where id = p_id and org_id = v_org for update;
  if k.id is null then raise exception 'Request not found.'; end if;
  if k.asked_by is distinct from auth.uid() and not has_perm(v_org, 'warehouse.project_transfers.create', null, k.to_project_id) then raise exception 'Only the site that asked can take the request back.' using errcode = '42501'; end if;
  if k.status not in ('asked', 'agreed') then raise exception 'It is on its way or finished; it cannot be taken back.'; end if;
  update wh_asks set status = 'cancelled' where id = p_id;
end $$;
-- The material leaves: the oldest lots of that warehouse go out as a transfer between projects, and the receiving site takes them in with its own button.
create or replace function public.wh_ask_send(p_id uuid, p_on date default null) returns text language plpgsql security definer set search_path = public as $$
declare k wh_asks; v_org uuid := current_org(); v_left numeric; r record; v_take numeric; v_lines jsonb := '[]'; t record; v_day date := coalesce(p_on, (now() at time zone 'Europe/Istanbul')::date);
begin
  select * into k from wh_asks where id = p_id and org_id = v_org for update;
  if k.id is null then raise exception 'Request not found.'; end if;
  if not has_perm(v_org, 'warehouse.project_transfers.create', null, k.from_project_id) then raise exception 'You are not authorised to answer for this site.' using errcode = '42501'; end if;
  if k.status <> 'agreed' then raise exception 'First say yes to the request.'; end if;
  v_left := k.given_qty;
  for r in select i.id, b.location_id, b.qty from stock_balance b join inventory_items i on i.id = b.inventory_item_id and i.org_id = v_org and i.project_id = k.from_project_id left join po_lines l on l.id = i.po_line_id
            where b.warehouse_id = k.from_warehouse_id and b.qty > 0 and (lower(btrim(i.description)) = lower(btrim(k.description)) and coalesce(i.unit, '') = k.unit or nullif(btrim(coalesce(i.stock_code, l.stock_code)), '') = nullif(btrim(k.stock_code), '')) order by i.created_at, i.id loop
    exit when v_left <= 0;
    v_take := least(v_left, r.qty);
    v_lines := v_lines || jsonb_build_object('item', r.id, 'qty', v_take, 'location', r.location_id);
    v_left := v_left - v_take;
  end loop;
  if v_left > 0 then raise exception 'There is not enough in this warehouse any more; % are missing.', trim(trailing '.' from trim(trailing '0' from v_left::text)); end if;
  select * into t from new_project_transfer(jsonb_build_object('from_project', k.from_project_id, 'to_project', k.to_project_id, 'warehouse', k.from_warehouse_id, 'date', v_day, 'requested_by', approval_name(k.asked_by), 'issued_by', approval_name(auth.uid())), v_lines);
  update wh_asks set status = 'sent', transfer_id = t.id, send_on = v_day where id = p_id;
  perform wh__tell(array[k.asked_by], 'On its way from the other site: ' || k.description, '/app/warehouse/project-transfers/' || t.id, 'wh-ask-sent:' || p_id);
  return t.number;
end $$;
create or replace function public.wh_ask_follow() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    update wh_asks set status = case new.status when 'accepted' then 'received' when 'rejected' then 'agreed' else status end, transfer_id = case when new.status = 'rejected' then null else transfer_id end where transfer_id = new.id and status = 'sent';
  end if;
  return null;
end $$;
create trigger zz_ask_follow after update of status on public.project_transfers for each row execute function public.wh_ask_follow();

-- ───────────── 5. Workload ─────────────
-- A routine that nobody did yesterday is not two routines today: the rule can say that a new card closes the old one as "not done".
alter table public.tm_recurrences add column replace_old boolean not null default false;
create or replace function public.tm__skip(p_rule uuid, p_keep uuid) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with old as materialized (select id, org_id, status from tm_items where recurrence_id = p_rule and id is distinct from p_keep and resolved_at is null and archived_at is null and status not in ('APPROVAL_CHIEF', 'APPROVAL_MANAGER')),
  kids as (update tm_items i set status = 'DONE', resolution = 'skipped', resolved_at = now() from old where i.parent_id = old.id and i.resolved_at is null returning 1),
  done as (update tm_items i set status = 'DONE', resolution = 'skipped', resolved_at = now() from old where i.id = old.id returning 1),
  h as (insert into tm_history(org_id, item_id, actor_id, field, old_value, new_value) select org_id, id, auth.uid(), 'resolution', status, 'skipped' from old returning 1)
  select count(*) into n from old;
  return n;
end $$;
do $do$ declare d text := pg_get_functiondef('public.tm_spawn_card(public.tm_recurrences, date)'::regprocedure); a text := '  update tm_recurrences set last_run = p_day where id = r.id;
  return v_key;'; begin
  if position(a in d) = 0 then raise exception 'patch: tm_spawn_card'; end if;
  execute replace(d, a, '  if r.replace_old and r.mode = ''on_schedule'' then perform tm__skip(r.id, v_id); end if;
' || a);
end $do$;

-- Reading the cards asked for every single card "may this person see it?"; for people of another company that took seconds on every task page.
-- The same rule as tm_can_see, but the person's spaces and cards are looked up once for the whole list.
create or replace function public.tm_my_cards() returns uuid[] language sql stable security definer set search_path = public as $$
  with me as materialized (select auth.uid() as id, tm_is_external() as ext)
  select coalesce(array_agg(distinct x.id), '{}') from (
    select i.id from me join tm_items i on i.assignee_id = me.id
    union all select a.item_id from me join tm_item_assignees a on a.user_id = me.id
    union all select i.id from me join tm_items i on i.reporter_id = me.id where not me.ext
    union all select i.id from me join tm_items i on i.related_ids @> array[me.id] where not me.ext
    union all select a.item_id from me join tm_approvals a on a.decision <> 'void' and me.id in (a.approver_id, a.delegated_from) where not me.ext) x
$$;
create or replace function public.tm_my_closed_spaces() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(s.id), '{}') from tm_spaces s where s.org_id = current_org() and (is_admin() or exists (select 1 from tm_space_members m where m.space_id = s.id and m.user_id = auth.uid())) $$;
drop policy tm_read on public.tm_items;
create policy tm_read on public.tm_items for select to authenticated using ((select is_active()) and (
  (not confidential and not (select tm_is_external()) and space_id = any ((select tm_my_spaces())::uuid[]))
  or (confidential and not (select tm_is_external()) and space_id = any ((select tm_my_spaces())::uuid[]) and space_id = any ((select tm_my_closed_spaces())::uuid[]))
  or assignee_id = (select auth.uid()) or (not (select tm_is_external()) and (reporter_id = (select auth.uid()) or related_ids @> array[(select auth.uid())]))   -- read from the row itself: a card just written is not in the list below yet
  or id = any ((select tm_my_cards())::uuid[])));

-- Open cards as the reader may see them (row rules apply): the ones with an owner, routines without an owner as one row each, other cards without an owner.
-- A card with open sub-cards is counted through its sub-cards. Without an estimate the time class (A to F) stands in.
create or replace function public.tm_workload() returns jsonb language sql stable set search_path = public as $$
  with i as materialized (select x.id, x.key, x.title, x.space_id, x.type_code, x.priority, x.status, x.assignee_id, x.start_date, x.due_date, x.updated_at::date as moved, x.recurrence_id, x.parent_id,
      coalesce(x.estimate_min, case x.time_class when 'A' then 5 when 'B' then 15 when 'C' then 30 when 'D' then 60 when 'E' then 120 when 'F' then 240 end) as mins from tm_items x where x.resolved_at is null and x.archived_at is null),
  leaf as materialized (select i.*, s.key as space, s.name as space_name, s.project_id from i join tm_spaces s on s.id = i.space_id where not exists (select 1 from i c where c.parent_id = i.id)),
  one as (select l.*, jsonb_build_object('id', l.id, 'key', l.key, 'title', l.title, 'space', l.space, 'project_id', l.project_id, 'type', l.type_code, 'prio', l.priority, 'status', l.status, 'who', l.assignee_id, 'start', l.start_date, 'due', l.due_date, 'mins', l.mins, 'moved', l.moved) as j from leaf l)
  select jsonb_build_object(
    'cards', (select coalesce(jsonb_agg(j order by due_date nulls last, key), '[]') from one where assignee_id is not null),
    'loose', (select coalesce(jsonb_agg(j order by due_date nulls last, key), '[]') from one where assignee_id is null and recurrence_id is null),
    'rules', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title, 'space', s.key, 'space_name', s.name, 'freq', r.freq, 'weekdays', r.weekdays, 'at', r.at_time, 'who', r.assignee_id, 'active', r.active, 'replace', r.replace_old, 'mine', tm_can_run_space(r.space_id), 'open', c.n, 'free', c.free, 'first', c.first, 'last', c.last) order by c.n desc, r.title), '[]')
       from tm_recurrences r join tm_spaces s on s.id = r.space_id join (select recurrence_id, count(*) as n, count(*) filter (where assignee_id is null) as free, min(due_date) as first, max(due_date) as last from leaf where recurrence_id is not null group by 1) c on c.recurrence_id = r.id where r.active and r.assignee_id is null or c.free > 0 or c.n > 1))
$$;

-- Hands several cards and routines to one person at once: one message, not one for every card. Cards the caller may not change stay and are counted.
create or replace function public.tm_hand_out(p_cards uuid[], p_rules uuid[], p_to uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); r tm_items; q record; n int := 0; m int := 0; k int := 0;
begin
  if not is_active() or tm_is_external() then raise exception 'You are not allowed to take this step.' using errcode = '42501'; end if;
  if not exists (select 1 from org_members where org_id = v_org and user_id = p_to and status = 'active' and kind = 'member') then raise exception 'Choose a person.'; end if;
  for q in select id, space_id from tm_recurrences where org_id = v_org and id = any(coalesce(p_rules, '{}')) loop
    if not tm_can_run_space(q.space_id) then m := m + 1; continue; end if;
    update tm_recurrences set assignee_id = p_to where id = q.id;
    k := k + 1;
  end loop;
  for r in select * from tm_items i where i.org_id = v_org and i.resolved_at is null and i.archived_at is null and i.assignee_id is distinct from p_to
            and (i.id = any(coalesce(p_cards, '{}')) or i.assignee_id is null and i.recurrence_id = any(coalesce(p_rules, '{}'))) loop
    if not tm_can_edit(r) then m := m + 1; continue; end if;
    update tm_items set assignee_id = p_to where id = r.id;
    insert into tm_history(org_id, item_id, actor_id, field, old_value, new_value) values (v_org, r.id, auth.uid(), 'assignee_id', r.assignee_id::text, p_to::text);
    n := n + 1;
  end loop;
  if n + k = 0 then raise exception 'You are not allowed to take this step.' using errcode = '42501'; end if;
  if p_to is distinct from auth.uid() then
    insert into notifications(user_id, event, title, link, created_by) values (p_to, 'task_assigned', 'Cards were given to you: ' || (n + k), '/app/tasks', auth.uid());
  end if;
  return jsonb_build_object('cards', n, 'rules', k, 'kept', m);
end $$;
-- The pile of a routine: only the newest card stays open, the older ones are closed as "not done"; from now on this happens by itself.
create or replace function public.tm_clear_piles(p_rules uuid[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org uuid := current_org(); q record; n int := 0; m int := 0;
begin
  for q in select id, space_id from tm_recurrences where org_id = v_org and id = any(coalesce(p_rules, '{}')) loop
    if not tm_can_run_space(q.space_id) then m := m + 1; continue; end if;
    update tm_recurrences set replace_old = true where id = q.id;
    n := n + tm__skip(q.id, (select i.id from tm_items i where i.recurrence_id = q.id and i.resolved_at is null and i.archived_at is null order by i.due_date desc nulls last, i.created_at desc limit 1));
  end loop;
  if n = 0 and m > 0 then raise exception 'You are not allowed to take this step.' using errcode = '42501'; end if;
  return jsonb_build_object('closed', n, 'kept', m);
end $$;

-- Who is away: only the days, not the kind of leave.
create or replace function public.tm_away(p_from date, p_to date) returns table(user_id uuid, from_on date, to_on date) language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as org where is_active() and not core_is_external())
  select m.user_id, l.start_date, l.end_date from o join hr_leaves l on l.org_id = o.org and l.status = 'approved' and l.end_date >= p_from and l.start_date <= p_to join hr_employees e on e.id = l.employee_id
    join org_members m on m.org_id = o.org and m.user_id = coalesce(e.user_id, e.id) and m.status = 'active'
$$;

revoke all on function public.wh__tell(uuid[], text, text, text), public.wh_ask_follow(), public.tm__skip(uuid, uuid) from public, anon, authenticated;
revoke all on function public.tm_my_cards(), public.tm_my_closed_spaces() from public, anon;
grant execute on function public.tm_my_cards(), public.tm_my_closed_spaces() to authenticated;
revoke all on function public.po_line_done(uuid), public.lg_rate(uuid, text, date) from public, anon, authenticated;                     -- only for the functions above
revoke all on function public.lg_cost_save(jsonb), public.lg_real_costs(date), public.po_close_list(), public.po_close_short(uuid, text, text), public.po_close_many(uuid[]), public.lg_container_clock(int), public.lg_container_step(uuid, text, jsonb), public.wh_elsewhere(uuid), public.wh_ask(jsonb),
  public.wh_ask_answer(uuid, boolean, numeric, date, text), public.wh_ask_cancel(uuid), public.wh_ask_send(uuid, date), public.tm_away(date, date), public.tm_workload(), public.tm_hand_out(uuid[], uuid[], uuid), public.tm_clear_piles(uuid[]) from public, anon;
grant execute on function public.lg_cost_save(jsonb), public.lg_real_costs(date), public.po_close_list(), public.po_close_short(uuid, text, text), public.po_close_many(uuid[]), public.lg_container_clock(int), public.lg_container_step(uuid, text, jsonb), public.wh_elsewhere(uuid), public.wh_ask(jsonb),
  public.wh_ask_answer(uuid, boolean, numeric, date, text), public.wh_ask_cancel(uuid), public.wh_ask_send(uuid, date), public.tm_away(date, date), public.tm_workload(), public.tm_hand_out(uuid[], uuid[], uuid), public.tm_clear_piles(uuid[]) to authenticated;

insert into ops.schema_versions(version) values ('0150_supply_gaps') on conflict do nothing;
