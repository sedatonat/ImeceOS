-- Five gaps around material. What went back to a supplier: did the money come, did the goods come again. The same material asked for by several sites
-- in the same weeks, bought once. What our store gave to a subcontractor against what his work needs. Concrete from the drawing to the invoice.
-- Fuel: litres per hour against the norm, and the tank against its book.

-- ───────────── Permissions ─────────────
insert into public.permissions(key, module, name_en, name_tr) values
  ('warehouse.handed.change', 'warehouse', 'Material given to subcontractors: accounts and counts', 'Taşerona verilen malzeme: hesap ve sayım')
on conflict do nothing;
do $do$ declare d text := pg_get_functiondef('public.core_module_profiles(uuid)'::regprocedure); a text := $a$'contracts.damages.create') and a.code = 'standard'$a$; begin
  if position('warehouse.handed.change' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_module_profiles'; end if;
    execute replace(d, a, $b$'contracts.damages.create', 'warehouse.handed.change') and a.code = 'standard'$b$);
  end if;
end $do$;
select public.core_module_profiles(id) from public.organizations;
insert into public.profile_permissions(org_id, profile_id, permission)
  select a.org_id, a.id, 'warehouse.handed.change' from public.access_profiles a where a.is_system and a.code in ('org_admin', 'standard') on conflict do nothing;

-- A named action sometimes writes a record whose own guard asks for another permission: who approves invoices closes a credit note, but may not edit invoices.
-- Such a function checks its permission first, names the guard it has to pass (`ime.may`) and takes the name back right after the write. A request cannot set it.
do $do$ declare d text; a text; r record; begin
  d := pg_get_functiondef('public.core_check_action()'::regprocedure); a := $a$if not has_perm(v_org, v_key, null, (r->>'project_id')::uuid) then$a$;
  if position('ime.may' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_check_action'; end if;
    execute replace(d, a, $b$if not coalesce(v_key = any(string_to_array(current_setting('ime.may', true), ' ')), false) and not has_perm(v_org, v_key, null, (r->>'project_id')::uuid) then$b$);
  end if;
  d := pg_get_functiondef('public.core_check_child()'::regprocedure); a := $a$if not (has_perm(v_org, v_base || '.change', null, v_project)$a$;
  if position('ime.may' in d) = 0 then
    if position(a in d) = 0 then raise exception 'patch: core_check_child'; end if;
    execute replace(d, a, $b$if not (coalesce(v_base || '.change' = any(string_to_array(current_setting('ime.may', true), ' ')), false) or has_perm(v_org, v_base || '.change', null, v_project)$b$);
  end if;
  -- Older functions with the same gap: an accountant who takes an e-invoice of a supplier without a tax number, and four named actions of purchasing.
  for r in select * from (values
      ('edoc_take', 'procurement.vendors.change', $a$update vendors set tax_no = i.sender_vkn where id = firm and nullif(btrim(tax_no), '') is null;$a$, true, true),
      ('rfq_issue_addendum', 'procurement.rfq.change', 'if p_new_due is not null then update rfq set due_date = p_new_due where id = p_rfq; end if;', true, true),
      ('rfq_open_round', 'procurement.rfq.change', 'if p_due is not null then update rfq set due_date = p_due where id = p_rfq; end if;', true, true),
      ('rfq_unlock_criteria', 'procurement.rfq.change', 'update rfq set criteria_locked_at = null, criteria_locked_by = null where id = p_rfq;', true, true),
      ('po_close_short', 'procurement.po.change procurement.mr.change', $a$perform set_config('app.po_short', p_po::text, true);$a$, true, false),
      ('po_close_short', '', $a$update po set status = 'closed', closed_reason = p_reason where id = p_po;$a$, false, true)) v(f, keys, what, opens, shuts) loop
    d := pg_get_functiondef(('public.' || r.f)::regproc);
    continue when position('ime.may' in d) > 0 and (r.opens or position(r.what || $a$ perform set_config('ime.may', '', true);$a$ in d) > 0);
    if position(r.what in d) = 0 then raise exception 'patch: %', r.f; end if;
    execute replace(d, r.what, case when r.opens then format('perform set_config(''ime.may'', %L, true); ', r.keys) else '' end || r.what || case when r.shuts then $a$ perform set_config('ime.may', '', true);$a$ else '' end);
  end loop;
end $do$;

-- ───────────── 1. Goods that went back to a supplier ─────────────
create table public.po_returns (
  doc_id      uuid primary key references public.stock_docs(id) on delete cascade,
  org_id      uuid not null default public.current_org() references public.organizations(id),
  value       numeric(18,2) check (value >= 0),                                                      -- with VAT: what they owed us on the day we asked
  credit_by   date,                                                                                  -- the day by which their credit note (or our return invoice) is due
  again       text check (again in ('yes', 'no')),                                                   -- do we want the same goods once more?
  again_by    date,
  asked_on    date,
  asked       int not null default 0 check (asked between 0 and 99),
  note        text check (length(note) <= 500),
  credit_id   uuid references public.invoices(id) on delete set null,                                -- the credit note stands among the invoices, with a minus
  claim_id    uuid references public.vendor_claims(id) on delete set null,
  short_why   text check (length(short_why) <= 300),                                                 -- the note is lower than the goods, and we leave it at that
  closed_on   date,
  closed_how  text check (closed_how in ('payment', 'refund')),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  check ((closed_on is null) = (closed_how is null))
);
select public.core_setup_table('po_returns', null, null);
-- A bill that was settled with a credit note: no money left the bank for this part.
alter table public.fin_payments add column credit_id uuid references public.invoices(id) on delete set null;
create index fin_payments_credit_id on public.fin_payments(credit_id) where credit_id is not null;
do $do$ declare d text; begin
  d := pg_get_functiondef('public.acc__post_payment(uuid)'::regprocedure);
  if position('credit_id' in d) = 0 then
    if position('if not found then return null; end if;' in d) = 0 then raise exception 'patch: acc__post_payment'; end if;
    execute replace(d, 'if not found then return null; end if;', $b$if not found or p.credit_id is not null then return null; end if;   -- the credit note has its own voucher$b$);
  end if;
  d := pg_get_functiondef('public.acc_month_end(uuid)'::regprocedure);
  if position('x.credit_id' in d) = 0 then
    if position('from fin_payments x where x.org_id = org and x.paid_on between a and b and not exists' in d) = 0 or position('paid_on between a and b and cash_account_id is null' in d) = 0 then raise exception 'patch: acc_month_end'; end if;
    d := replace(d, 'from fin_payments x where x.org_id = org and x.paid_on between a and b and not exists', 'from fin_payments x where x.org_id = org and x.credit_id is null and x.paid_on between a and b and not exists');
    execute replace(d, 'paid_on between a and b and cash_account_id is null', 'paid_on between a and b and cash_account_id is null and credit_id is null');
  end if;
  d := pg_get_functiondef('public.fin_cash_base()'::regprocedure);
  if position('f.credit_id' in d) = 0 then
    if position('f.paid_on > o.d - 91' in d) = 0 then raise exception 'patch: fin_cash_base'; end if;
    execute replace(d, 'f.paid_on > o.d - 91', 'f.credit_id is null and f.paid_on > o.d - 91');
  end if;
end $do$;

-- One line of an order that came back out of the store: how much of it stands on their invoices although we do not have it.
-- When one order line was returned several times, the newest return carries what is still billed.
create or replace function public.po__return_lines(p_org uuid, p_doc uuid default null)
returns table(doc_id uuid, po_line_id uuid, item text, unit text, qty numeric, price numeric, vat numeric, over numeric, ordered numeric, got numeric, billed numeric)
language sql stable security definer set search_path = public as $$
  with r as materialized (
      select d.id as doc_id, d.doc_date, d.number, i.po_line_id, min(i.description) as item, min(i.unit) as unit, sum(-m.qty) as qty, max(i.unit_price) as price
        from stock_docs d join stock_moves m on m.doc_id = d.id join inventory_items i on i.id = m.inventory_item_id
       where d.org_id = p_org and d.doc_type = 'vendor_return' and stock_doc_final(d.doc_type, d.status) and m.qty < 0 group by 1, 2, 3, 4),
    k as materialized (select distinct x.po_line_id as id from r x where x.po_line_id is not null and (p_doc is null or exists (select 1 from r y where y.doc_id = p_doc and y.po_line_id = x.po_line_id))),
    g as materialized (select k.id, coalesce(sum(m.qty), 0) as got from k join inventory_items i on i.po_line_id = k.id join stock_moves m on m.inventory_item_id = i.id join stock_docs d on d.id = m.doc_id and d.doc_type in ('receipt', 'project_in', 'vendor_return') and stock_doc_final(d.doc_type, d.status) group by 1),
    b as materialized (select k.id, sum(l.qty) as qty, sum(l.qty * l.unit_price) filter (where l.qty > 0) / nullif(sum(l.qty) filter (where l.qty > 0), 0) as price from k join invoice_lines l on l.po_line_id = k.id group by 1),
    a as (select r.*, coalesce(g.got, 0) as got, coalesce(b.qty, 0) as billed, coalesce(b.price, r.price, 0) as at, l.qty as ordered, coalesce(l.vat_pct, 20) as vat, coalesce(l.deleted, false) as gone,
             coalesce(sum(r.qty) over (partition by r.po_line_id order by r.doc_date desc, r.number desc, r.doc_id rows between unbounded preceding and 1 preceding), 0) as newer
        from r left join g on g.id = r.po_line_id left join b on b.id = r.po_line_id left join po_lines l on l.id = r.po_line_id)
  select a.doc_id, a.po_line_id, a.item, a.unit, a.qty, round(a.at, 4), a.vat, case when a.po_line_id is null then 0 else greatest(0, least(a.qty, a.billed - a.got - a.newer)) end, case when a.gone then 0 else a.ordered end, a.got, a.billed
    from a where (p_doc is null or a.doc_id = p_doc)
$$;

-- Every slip with goods that went back, with what is still open: the money on their invoice, the goods on our order.
create or replace function public.po_return_list(p_doc uuid default null)
returns table(doc_id uuid, number text, on_day date, project_id uuid, vendor_id uuid, vendor text, po_id uuid, po text, po_open boolean, currency text, item text, items int, qty numeric, unit text, why text,
  worth numeric, owes boolean, owed numeric, missing numeric, missing_value numeric, bill_id uuid, bill_no text, bill_status text, payable numeric,
  value numeric, credit_by date, again text, again_by date, asked_on date, asked int, note text, credit_id uuid, credit_no text, credit_on date, credit numeric, credit_status text, credit_left numeric,
  claim_id uuid, claim_status text, short_why text, closed_on date, closed_how text, came_on date, by_id uuid)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, coalesce((select can_see_price()), false) as sees where is_active() and not core_is_external()),
    l as materialized (select x.* from o cross join lateral po__return_lines(o.id, p_doc) x),
    s as materialized (select l.doc_id, min(l.item) as item, count(*)::int as items, sum(l.qty) as qty, min(l.unit) as unit, sum(l.qty * l.price) as worth, sum(l.over * l.price * (1 + l.vat / 100)) as owed,
             sum(greatest(0, least(l.qty, l.ordered - l.got))) as missing, sum(greatest(0, least(l.qty, l.ordered - l.got)) * l.price) as missing_value, min(l.po_line_id::text)::uuid as one from l group by 1),
    pay as materialized (select v.vendor_id, v.currency, sum(v.open_amount) as open from o join v_payables v on v.status = 'approved' and v.open_amount > 0 join vendors w on w.id = v.vendor_id and w.org_id = o.id group by 1, 2)
  select d.id, d.number, d.doc_date, d.project_id, coalesce(d.vendor_id, p.vendor_id), v.name, p.id, p.number, coalesce(p.status = 'approved', false), coalesce(p.currency, i.currency), s.item, s.items, s.qty, s.unit, coalesce(d.notes, d.date_reason),
      case when o.sees then round(s.worth, 2) end, s.owed > 0, case when o.sees then round(s.owed, 2) end, s.missing, case when o.sees then round(s.missing_value, 2) end, b.id, b.invoice_no, b.status, case when o.sees then coalesce(pay.open, 0) end,
      case when o.sees then r.value end, r.credit_by, r.again, r.again_by, r.asked_on, coalesce(r.asked, 0), r.note, c.id, c.invoice_no, c.invoice_date, case when o.sees then -round(c.net_amount + c.vat_amount, 2) end, c.status,
      case when o.sees then greatest(0, -round(c.net_amount + c.vat_amount, 2) - coalesce((select sum(f.amount) from fin_payments f where f.credit_id = c.id), 0)) end,
      k.id, k.status, r.short_why, r.closed_on, r.closed_how,
      case when s.missing <= 0 then (select max(x.doc_date) from stock_docs x join stock_moves y on y.doc_id = x.id join inventory_items z on z.id = y.inventory_item_id where z.po_line_id = s.one and x.doc_type = 'receipt' and x.status = 'approved' and x.doc_date >= d.doc_date) end, coalesce(r.created_by, d.created_by)
    from o join stock_docs d on d.org_id = o.id and d.doc_type = 'vendor_return' and stock_doc_final(d.doc_type, d.status) and (p_doc is null or d.id = p_doc) join s on s.doc_id = d.id
      left join lateral (select x.po_id, x.vendor_id, x.currency from inventory_items x join stock_moves m on m.inventory_item_id = x.id where m.doc_id = d.id order by x.po_id nulls last, x.id limit 1) i on true
      left join po p on p.id = i.po_id left join vendors v on v.id = coalesce(d.vendor_id, p.vendor_id, i.vendor_id) left join po_returns r on r.doc_id = d.id left join invoices c on c.id = r.credit_id left join vendor_claims k on k.id = r.claim_id
      left join lateral (select y.id, y.invoice_no, y.status from invoice_lines x join invoices y on y.id = x.invoice_id where x.po_line_id = s.one and x.qty > 0 order by y.invoice_date desc, y.id limit 1) b on true
      left join pay on pay.vendor_id = v.id and pay.currency = coalesce(p.currency, i.currency)
$$;

create or replace function public.po_return_items(p_doc uuid) returns table(po_line_id uuid, item text, unit text, qty numeric, price numeric, over numeric, missing numeric)
language sql stable security definer set search_path = public as $$
  select l.po_line_id, l.item, l.unit, l.qty, case when (select can_see_price()) then l.price end, l.over, greatest(0, least(l.qty, l.ordered - l.got))
    from (select current_org() as id where is_active() and not core_is_external()) o cross join lateral po__return_lines(o.id, p_doc) l order by l.item, l.po_line_id
$$;

create or replace function public.po__return(p_doc uuid, p_org uuid) returns stock_docs language plpgsql set search_path = public as $$
declare d stock_docs;
begin
  select * into d from stock_docs where id = p_doc and org_id = p_org and doc_type = 'vendor_return';
  if d.id is null then raise exception 'Record not found'; end if;
  if not stock_doc_final(d.doc_type, d.status) then raise exception 'The return slip is not approved yet'; end if;
  return d;
end $$;

-- What we want for a return: their credit note by a day, the goods once more by a day, or neither. The amount becomes a claim against the supplier.
create or replace function public.po_return_save(p_doc uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('procurement.vendor_claims.change'); d stock_docs; r po_returns; owes numeric; cur text; ven uuid; ord uuid; c uuid;
begin
  d := po__return(p_doc, o);
  select * into r from po_returns where doc_id = p_doc for update;
  if r.closed_on is not null then raise exception 'This return is settled'; end if;
  select round(coalesce(sum(l.over * l.price * (1 + l.vat / 100)), 0), 2) into owes from po__return_lines(o, p_doc) l;
  select x.po_id, coalesce(d.vendor_id, x.vendor_id), coalesce(x.currency, 'TRY') into ord, ven, cur from inventory_items x join stock_moves m on m.inventory_item_id = x.id where m.doc_id = p_doc order by x.po_id nulls last, x.id limit 1;
  if p ? 'credit_by' and nullif(p->>'credit_by', '') is not null and (p->>'credit_by')::date < d.doc_date then raise exception 'The day lies before the return'; end if;
  if p ? 'again_by' and nullif(p->>'again_by', '') is not null and (p->>'again_by')::date < d.doc_date then raise exception 'The day lies before the return'; end if;
  insert into po_returns(doc_id, org_id) values (p_doc, o) on conflict (doc_id) do nothing;
  update po_returns x set credit_by = case when p ? 'credit_by' then nullif(p->>'credit_by', '')::date else x.credit_by end,
      again = case when p ? 'again' then nullif(p->>'again', '') else x.again end, again_by = case when p ? 'again' and coalesce(p->>'again', '') <> 'yes' then null when p ? 'again_by' then nullif(p->>'again_by', '')::date else x.again_by end,
      note = case when p ? 'note' then nullif(btrim(p->>'note'), '') else x.note end, short_why = case when p ? 'short_why' then nullif(btrim(p->>'short_why'), '') else x.short_why end,
      value = case when x.credit_id is null then owes else x.value end,
      asked_on = case when (p->>'asked')::boolean then core_today() else x.asked_on end, asked = case when (p->>'asked')::boolean then least(x.asked + 1, 99) else x.asked end
    where x.doc_id = p_doc returning * into r;
  if r.credit_by is not null and owes > 0 and r.credit_id is null and ven is not null then
    if r.claim_id is null then
      insert into vendor_claims(org_id, vendor_id, po_id, stock_doc_id, kind, amount, currency, due_date, owner, notes) values (o, ven, ord, p_doc, 'return', owes, cur, r.credit_by, auth.uid(), 'İade ' || d.number) returning id into c;
      update po_returns set claim_id = c where doc_id = p_doc;
    else
      update vendor_claims set amount = owes, due_date = r.credit_by where id = r.claim_id and status in ('open', 'agreed') and (amount, due_date) is distinct from (owes, r.credit_by);
    end if;
  end if;
end $$;

-- The credit note came (in Turkey: our return invoice went out). It stands among the invoices with a minus, waits for the same approval as every invoice, and lowers cost and debt.
create or replace function public.po_return_credit(p_doc uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('maliyet.invoices.create'); d stock_docs; r po_returns; net numeric := (p->>'net')::numeric; vat numeric := coalesce((p->>'vat')::numeric, 0); full_net numeric; v uuid; cur text; ven uuid; ord uuid; prj uuid; nr text := nullif(btrim(p->>'no'), ''); dt date := (p->>'on')::date;
begin
  d := po__return(p_doc, o);
  select * into r from po_returns where doc_id = p_doc for update;
  if r.credit_id is not null then raise exception 'The credit note of this return is already here'; end if;
  if nr is null then raise exception 'Enter the number of the credit note'; end if;
  if dt is null or dt < d.doc_date or dt > core_today() then raise exception 'The day of the credit note lies between the return and today'; end if;
  if coalesce(net, 0) <= 0 or vat < 0 then raise exception 'Enter an amount greater than zero.'; end if;
  select sum(l.over * l.price) into full_net from po__return_lines(o, p_doc) l;
  if coalesce(full_net, 0) <= 0 then raise exception 'Nothing of this return stands on an invoice: there is no money to come back'; end if;
  if net > full_net * 1.02 + 1 then raise exception 'The credit note is higher than the goods that went back (%)', to_char(round(full_net, 2), 'FM999,999,999,990.00'); end if;
  select x.po_id, coalesce(d.vendor_id, x.vendor_id), coalesce(q.currency, x.currency, 'TRY'), coalesce(q.project_id, d.project_id) into ord, ven, cur, prj from inventory_items x join stock_moves m on m.inventory_item_id = x.id left join po q on q.id = x.po_id where m.doc_id = p_doc order by x.po_id nulls last, x.id limit 1;
  if exists (select 1 from invoices where vendor_id = ven and invoice_no = nr) then raise exception 'The same invoice number is already recorded for this vendor (duplicate invoice).'; end if;
  insert into invoices(org_id, project_id, vendor_id, po_id, invoice_no, invoice_date, due_date, currency, net_amount, vat_amount, status, notes)
    values (o, prj, ven, ord, nr, dt, dt, cur, -round(net, 2), -round(vat, 2), 'matched', 'Alacak dekontu · iade ' || d.number) returning id into v;
  insert into invoice_lines(org_id, invoice_id, po_line_id, description, qty, unit_price) select o, v, l.po_line_id, left(l.item, 300), -l.over, round(l.price * net / full_net, 6) from po__return_lines(o, p_doc) l where l.over > 0;
  insert into po_returns(doc_id, org_id, value, credit_id) values (p_doc, o, null, v)
    on conflict (doc_id) do update set credit_id = v;
  update po_returns x set value = coalesce(nullif(x.value, 0), round(full_net * (1 + vat / nullif(net, 0)), 2)) where x.doc_id = p_doc;
  update vendor_claims set status = 'agreed' where id = r.claim_id and status = 'open';
  return v;
end $$;
create or replace function public.po_return_uncredit(p_doc uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('maliyet.invoices.create'); r po_returns; s text;
begin
  select * into r from po_returns where doc_id = p_doc and org_id = o for update;
  if r.credit_id is null then raise exception 'Record not found'; end if;
  select status into s from invoices where id = r.credit_id;
  if s in ('approved', 'paid') then raise exception 'The credit note is approved and stays'; end if;
  perform set_config('ime.may', 'maliyet.invoices.change maliyet.invoices.delete', true);
  delete from invoice_lines where invoice_id = r.credit_id;
  delete from invoices where id = r.credit_id;
  perform set_config('ime.may', '', true);
  update vendor_claims set status = 'open' where id = r.claim_id and status = 'agreed';
end $$;
-- The money is back: taken off a bill we owed them, or paid back to our bank (that entry comes with the bank statement).
create or replace function public.po_return_settle(p_doc uuid, p_how text, p_invoice uuid default null, p_on date default null) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('maliyet.invoices.decide'); r po_returns; c invoices; b record; rest numeric; dt date := coalesce(p_on, core_today()); take numeric;
begin
  select * into r from po_returns where doc_id = p_doc and org_id = o for update;
  if r.credit_id is null then raise exception 'First the credit note has to be here'; end if;
  if r.closed_on is not null then raise exception 'This return is settled'; end if;
  if p_how not in ('payment', 'refund') then raise exception 'Choose how the money came back'; end if;
  select * into c from invoices where id = r.credit_id for update;
  if c.status <> 'approved' then raise exception 'The credit note is not approved yet'; end if;
  if dt < c.invoice_date or dt > core_today() then raise exception 'The day lies between the credit note and today'; end if;
  rest := -round(c.net_amount + c.vat_amount, 2) - coalesce((select sum(amount) from fin_payments where credit_id = c.id), 0);
  if p_how = 'payment' then
    select v.id, v.ref, v.open_amount into b from v_payables v join invoices i on i.id = v.id and i.org_id = o where v.id = p_invoice and v.kind = 'invoice' and v.vendor_id = c.vendor_id and v.currency = c.currency and v.status = 'approved' and v.open_amount > 0;
    if b.id is null then raise exception 'Choose an open invoice of the same supplier'; end if;
    take := least(rest, b.open_amount);
    insert into fin_payments(org_id, invoice_id, paid_on, amount, note, credit_id) values (o, b.id, dt, take, 'Alacak dekontu ' || c.invoice_no, c.id);
    rest := rest - take;
  else rest := 0; end if;
  if rest <= 0.005 then
    perform set_config('ime.may', 'maliyet.invoices.change', true);
    update invoices set status = 'paid', paid_date = dt where id = c.id;
    perform set_config('ime.may', '', true);
    update po_returns set closed_on = dt, closed_how = p_how where doc_id = p_doc;
    perform set_config('ime.final', 'on', true);
    update vendor_claims set status = case p_how when 'payment' then 'offset' else 'refunded' end where id = r.claim_id and status in ('open', 'agreed');
    perform set_config('ime.final', '', true);
  end if;
end $$;

-- ───────────── 2. The same material for several sites ─────────────
create table public.rfq_skips (
  org_id      uuid not null default public.current_org() references public.organizations(id),
  stock_code  text not null check (length(stock_code) between 1 and 60),
  why         text not null check (length(btrim(why)) between 3 and 300),
  until       date not null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (org_id, stock_code)
);
select public.core_setup_table('rfq_skips', null, 'procurement.rfq.create');
-- Approved lines nobody has ordered yet, with the open price request they already stand in.
create or replace function public.rfq_together() returns table(line_id uuid, mr_id uuid, mr text, project_id uuid, code text, item text, unit text, qty numeric, need_on date, guess numeric, currency text, category text, rfq_id uuid, rfq text, rfq_line_id uuid, rfq_due date)
language sql stable set search_path = public as $$
  select l.id, m.id, m.number, m.project_id, l.stock_code, l.description, l.unit, b.remaining, coalesce(l.ros_date, m.ros_date), r.est_unit_price, l.currency, coalesce(l.category_code, m.category_code), q.id, q.number, q.line, q.due_date
    from mr m join mr_lines l on l.mr_id = m.id and not l.deleted and l.stock_code is not null join mr_lines_r r on r.id = l.id join mr_line_balance b on b.mr_line_id = l.id and b.remaining > 0
      left join lateral (select x.id, x.number, y.id as line, x.due_date from rfq_lines y join rfq x on x.id = y.rfq_id and x.status = 'open' where y.mr_line_id = l.id order by x.created_at desc, x.id limit 1) q on true
   where m.status = 'approved'
$$;
-- What each site paid last for these materials.
create or replace function public.rfq_last_paid(p_codes text[], p_days int default 540) returns table(code text, project_id uuid, po_id uuid, po text, vendor text, on_day date, qty numeric, price numeric, currency text, unit text)
language sql stable set search_path = public as $$
  select distinct on (l.stock_code, o.project_id) l.stock_code, o.project_id, o.id, o.number, v.name, coalesce(o.opening_date, o.created_at::date), l.qty, l.unit_price, o.currency, l.unit
    from po_lines_r l join po o on o.id = l.po_id and o.status in ('approved', 'closed') left join vendors v on v.id = o.vendor_id
   where l.stock_code = any(p_codes) and not l.deleted and l.unit_price > 0 and coalesce(o.opening_date, o.created_at::date) > core_today() - p_days
   order by l.stock_code, o.project_id, coalesce(o.opening_date, o.created_at::date) desc, l.id
$$;
-- The same material bought by several sites of one country, each on its own: what was paid above the price another site got within 45 days before or after.
create or replace function public.rfq_apart(p_days int default 180) returns table(code text, item text, unit text, currency text, country text, orders int, projects int, qty numeric, spent numeric, low numeric, high numeric, lost numeric, low_po uuid, low_no text, low_project uuid, low_on date)
language sql stable set search_path = public as $$
  with x as materialized (select l.stock_code as code, l.description as item, l.unit, o.currency, p.country, o.id as po, o.number as no, o.project_id, coalesce(o.opening_date, o.created_at::date) as d, l.qty, l.unit_price as price
      from po_lines_r l join po o on o.id = l.po_id and o.status in ('approved', 'closed') and o.po_type is distinct from 'SC' join projects p on p.id = o.project_id
     where not l.deleted and l.stock_code is not null and l.unit_price > 0 and l.qty > 0 and coalesce(o.opening_date, o.created_at::date) > core_today() - p_days),
    w as (select x.*, min(price) over (partition by code, unit, currency, country order by d range between interval '45 days' preceding and interval '45 days' following) as near,
        min(price) over (partition by code, unit, currency, country, project_id order by d range between interval '45 days' preceding and interval '45 days' following) as own from x),
    g as (select code, min(item) as item, unit, currency, country, count(distinct po)::int as orders, count(distinct project_id)::int as projects, sum(qty) as qty, round(sum(qty * price), 2) as spent, min(price) as low, max(price) as high, round(sum(case when near < own then (price - near) * qty else 0 end), 2) as lost
      from w group by code, unit, currency, country having count(distinct project_id) > 1)
  select g.code, g.item, g.unit, g.currency, g.country, g.orders, g.projects, g.qty, g.spent, g.low, g.high, g.lost, c.po, c.no, c.project_id, c.d
    from g join lateral (select * from x where x.code = g.code and x.unit = g.unit and x.currency = g.currency and x.country = g.country and x.price = g.low order by x.d desc, x.po limit 1) c on true where g.lost > 0 order by g.currency, g.lost desc, g.code, g.country, g.unit
$$;
-- One price request with the lines of several sites. Every site gets its own order later; the price is the same.
create or replace function public.rfq_from_lines(p_lines uuid[], p_title text, p_due date) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('procurement.rfq.create'); v uuid; prj uuid; cat text; n int; says text; bad text;
begin
  if coalesce(cardinality(p_lines), 0) = 0 then raise exception 'Choose at least one line'; end if;
  if nullif(btrim(p_title), '') is null then raise exception 'Enter a title'; end if;
  if p_due is not null and p_due < core_today() then raise exception 'The closing day lies in the past'; end if;
  perform 1 from mr_lines l where l.id = any(p_lines) for share;
  select count(*) into n from rfq_together() t where t.line_id = any(p_lines);
  if n < cardinality(p_lines) or exists (select 1 from mr_lines l join mr m on m.id = l.mr_id where l.id = any(p_lines) and m.org_id <> o) then raise exception 'One of the lines is ordered or cancelled by now. Open the page again.'; end if;
  select string_agg(distinct t.rfq, ', ') into bad from rfq_together() t where t.line_id = any(p_lines) and t.rfq_id is not null;
  if bad is not null then raise exception 'One of the lines already stands in a price request: %', bad; end if;
  select t.project_id into prj from rfq_together() t where t.line_id = any(p_lines) group by 1 order by sum(t.qty * coalesce(t.guess, 0)) desc, sum(t.qty) desc, 1 limit 1;
  select t.category into cat from rfq_together() t where t.line_id = any(p_lines) and t.category is not null group by 1 order by count(*) desc, 1 limit 1;
  select string_agg(z.txt, E'\n' order by z.txt) into says from (select p.job_no || ' · ' || p.name || ': ' || string_agg(t.item || ', ' || trim_scale(t.qty) || ' ' || t.unit || coalesce(', ' || to_char(t.need_on, 'DD.MM.YYYY'), ''), '; ' order by t.need_on, t.item) as txt
    from rfq_together() t join projects p on p.id = t.project_id where t.line_id = any(p_lines) group by p.id, p.job_no, p.name) z;
  insert into rfq(org_id, title, project_id, category_code, buyer, originator, due_date, created_by, instructions) values (o, left(btrim(p_title), 200), prj, cat, auth.uid(), auth.uid(), p_due, auth.uid(), left(says, 2000)) returning id into v;
  insert into rfq_lines(org_id, rfq_id, mr_line_id, item_no, description, qty, unit, stock_code, category_code, required_date)
    select o, v, t.line_id, row_number() over (order by t.code, p.job_no, t.need_on, t.line_id), t.item, t.qty, t.unit, t.code, t.category, t.need_on from rfq_together() t join projects p on p.id = t.project_id where t.line_id = any(p_lines);
  delete from rfq_skips where org_id = o and stock_code in (select l.stock_code from mr_lines l where l.id = any(p_lines));
  return v;
end $$;

-- ───────────── 3. Material our store gives to a subcontractor ─────────────
alter table public.stock_docs add column for_po uuid references public.po(id) on delete set null;      -- a slip out of (or back into) the store: for which subcontract
create index stock_docs_for_po on public.stock_docs(for_po) where for_po is not null;
create table public.wh_handed (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  project_id  uuid not null references public.projects(id),
  po_id       uuid not null references public.po(id) on delete cascade,
  name        text not null check (length(btrim(name)) between 2 and 120),
  items       text[] not null check (cardinality(items) between 1 and 40),                           -- names of the store items that belong to it, in plain letters (core_plain)
  unit        text not null check (length(unit) between 1 and 12),
  work        text not null check (length(btrim(work)) between 2 and 120),                           -- what is measured: fixed rebar, m² of wall
  work_unit   text not null check (length(work_unit) between 1 and 12),
  per_unit    numeric(14,6) not null check (per_unit > 0),                                           -- material for one unit of finished work, by the drawing
  waste_pct   numeric(5,2) not null default 0 check (waste_pct between 0 and 60),                    -- what the contract allows on top
  price       numeric(18,4) check (price >= 0),                                                      -- what one missing unit costs him
  currency    text check (currency ~ '^[A-Z]{3}$'),
  note        text check (length(note) <= 500),
  closed_on   date,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
create unique index wh_handed_name on public.wh_handed(po_id, lower(btrim(name)));
create table public.wh_handed_counts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  handed_id   uuid not null references public.wh_handed(id) on delete cascade,
  on_day      date not null,
  work_qty    numeric(16,3) not null check (work_qty >= 0),                                          -- finished work from the first day until this one
  left_qty    numeric(16,3) not null default 0 check (left_qty >= 0),                                -- still lying at his place, counted together
  scrap_qty   numeric(16,3) not null default 0 check (scrap_qty >= 0),                               -- scrap that was weighed, from the first day
  given_qty   numeric(16,3) not null,                                                                -- from the slips of the store
  back_qty    numeric(16,3) not null,
  need_qty    numeric(16,3) not null,                                                                -- the work, its material and the waste he may have
  gap_qty     numeric(16,3) generated always as (given_qty - back_qty - left_qty - scrap_qty - need_qty) stored,
  with_whom   text check (length(with_whom) <= 120),
  decided     text check (decided in ('accepted', 'charged')),
  why         text check (length(why) <= 300),
  decided_by  uuid references auth.users(id) on delete set null,
  decided_on  date,
  claim_id    uuid references public.vendor_claims(id) on delete set null,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (handed_id, on_day),
  check ((decided is null) = (decided_on is null))
);
select public.core_setup_table('wh_handed', null, null);
select public.core_setup_table('wh_handed_counts', null, null);
alter table public.vendor_claims drop constraint if exists vendor_claims_kind_check;
alter table public.vendor_claims add constraint vendor_claims_kind_check check (kind = any (array['overbilling', 'fx_difference', 'return', 'damage', 'penalty', 'advance_refund', 'camp', 'property', 'material']));

-- Every slip that belongs to an account: out of the store with a plus, back into it with a minus.
create or replace function public.wh__handed_slips(p_org uuid, p_id uuid default null) returns table(handed_id uuid, doc_id uuid, number text, on_day date, back boolean, item text, qty numeric, value numeric, currency text)
language sql stable security definer set search_path = public as $$
  select h.id, d.id, d.number, d.doc_date, d.doc_type = 'return', i.description, sum(abs(m.qty)), sum(abs(m.qty) * i.unit_price), min(i.currency)
    from wh_handed h join stock_docs d on d.org_id = h.org_id and d.for_po = h.po_id and d.doc_type in ('withdrawal', 'return') and stock_doc_final(d.doc_type, d.status)
      join stock_moves m on m.doc_id = d.id join inventory_items i on i.id = m.inventory_item_id and core_plain(i.description) = any(h.items)
   where h.org_id = p_org and (p_id is null or h.id = p_id) group by h.id, d.id, i.description
$$;
create or replace function public.wh_handed_list() returns table(id uuid, project_id uuid, po_id uuid, po text, vendor_id uuid, vendor text, name text, items text[], unit text, work text, work_unit text, per_unit numeric, waste_pct numeric, price numeric, currency text, note text, closed_on date,
  given numeric, back numeric, last_slip date, paid_price numeric, paid_currency text, count_id uuid, count_on date, work_qty numeric, left_qty numeric, scrap_qty numeric, need_qty numeric, gap_qty numeric, count_given numeric, count_back numeric, decided text, why text, claim_id uuid, since numeric, counts int)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, coalesce((select can_see_price()), false) as sees where is_active() and not core_is_external()),
    s as materialized (select x.* from o cross join lateral wh__handed_slips(o.id) x),
    t as materialized (select s.handed_id, sum(s.qty) filter (where not s.back) as given, sum(s.qty) filter (where s.back) as back, max(s.on_day) as last_slip, array_agg(distinct s.item) as names,
        round(sum(s.value) filter (where not s.back) / nullif(sum(s.qty) filter (where not s.back), 0), 4) as price, min(s.currency) as currency from s group by 1)
  select h.id, h.project_id, h.po_id, p.number, v.id, v.name, h.name, coalesce(t.names, h.items), h.unit, h.work, h.work_unit, h.per_unit, h.waste_pct, case when o.sees then h.price end, h.currency, h.note, h.closed_on,
      coalesce(t.given, 0), coalesce(t.back, 0), t.last_slip, case when o.sees then t.price end, t.currency, c.id, c.on_day, c.work_qty, c.left_qty, c.scrap_qty, c.need_qty, c.gap_qty, c.given_qty, c.back_qty, c.decided, c.why, c.claim_id,
      coalesce((select sum(case when s.back then -s.qty else s.qty end) from s where s.handed_id = h.id and s.on_day > c.on_day), 0), (select count(*)::int from wh_handed_counts z where z.handed_id = h.id)
    from o join wh_handed h on h.org_id = o.id join po p on p.id = h.po_id join vendors v on v.id = p.vendor_id left join t on t.handed_id = h.id
      left join lateral (select * from wh_handed_counts z where z.handed_id = h.id order by z.on_day desc limit 1) c on true
$$;
create or replace function public.wh_handed_slips(p_id uuid) returns table(doc_id uuid, number text, on_day date, back boolean, item text, qty numeric)
language sql stable security definer set search_path = public as $$
  select s.doc_id, s.number, s.on_day, s.back, s.item, s.qty from (select current_org() as id where is_active() and not core_is_external()) o cross join lateral wh__handed_slips(o.id, p_id) s order by s.on_day desc, s.number desc, s.item limit 400
$$;
-- What the store gives out on a project, to choose the items of an account from: the name and one item that carries it.
create or replace function public.wh_handed_items(p_project uuid) returns table(id uuid, item text, unit text, slips int)
language sql stable security definer set search_path = public as $$
  select (array_agg(i.id order by i.id))[1], i.description, i.unit, count(distinct d.id)::int
    from (select current_org() as id where is_active() and not core_is_external()) o join stock_docs d on d.org_id = o.id and d.project_id = p_project and d.doc_type = 'withdrawal' and stock_doc_final(d.doc_type, d.status) and d.doc_date > core_today() - 730
      join stock_moves m on m.doc_id = d.id join inventory_items i on i.id = m.inventory_item_id group by i.description, i.unit order by i.unit, i.description limit 300
$$;
-- Slips out of the store that fit an account of the project but name nobody.
create or replace function public.wh_handed_loose() returns table(doc_id uuid, number text, on_day date, project_id uuid, item text, unit text, qty numeric, taken_by text, po_id uuid, po text, vendor text)
language sql stable security definer set search_path = public as $$
  select distinct on (d.doc_date, d.number, d.id) d.id, d.number, d.doc_date, d.project_id, i.description, i.unit, -m.qty, coalesce(d.requested_by, d.received_by), p.id, p.number, v.name
    from (select current_org() as id where is_active() and not core_is_external()) o join wh_handed h on h.org_id = o.id and h.closed_on is null join po p on p.id = h.po_id join vendors v on v.id = p.vendor_id
      join stock_docs d on d.org_id = o.id and d.project_id = h.project_id and d.for_po is null and d.doc_type = 'withdrawal' and stock_doc_final(d.doc_type, d.status) and d.doc_date > core_today() - 60
      join stock_moves m on m.doc_id = d.id join inventory_items i on i.id = m.inventory_item_id and core_plain(i.description) = any(h.items)
   order by d.doc_date desc, d.number desc, d.id, h.created_at limit 200
$$;
create or replace function public.wh_handed_name(p_docs uuid[], p_po uuid) returns int language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('warehouse.handed.change'); n int;
begin
  if p_po is not null and not exists (select 1 from po where id = p_po and org_id = o and po_type = 'SC') then raise exception 'Choose a subcontract'; end if;
  perform set_config('ime.may', 'warehouse.stock_docs.change', true);
  update stock_docs d set for_po = p_po where d.id = any(p_docs) and d.org_id = o and d.doc_type in ('withdrawal', 'return') and d.for_po is distinct from p_po and (p_po is null or d.project_id = (select project_id from po where id = p_po));
  get diagnostics n = row_count;
  perform set_config('ime.may', '', true);
  if n = 0 then raise exception 'Nothing was changed'; end if;
  return n;
end $$;
create or replace function public.wh_handed_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('warehouse.handed.change'); v uuid := p_id; q po; names text[];
begin
  select array_agg(distinct core_plain(i.description)) into names from inventory_items i where i.org_id = o and i.id::text in (select jsonb_array_elements_text(coalesce(p->'items', '[]')));
  if p_id is null then
    select * into q from po where id = (p->>'po')::uuid and org_id = o and po_type = 'SC' and status in ('approved', 'closed');
    if q.id is null then raise exception 'Choose a subcontract'; end if;
    if names is null then raise exception 'Choose the items of the store that belong to it'; end if;
    insert into wh_handed(org_id, project_id, po_id, name, items, unit, work, work_unit, per_unit, waste_pct, price, currency, note)
      values (o, q.project_id, q.id, btrim(p->>'name'), names, btrim(p->>'unit'), btrim(p->>'work'), btrim(p->>'work_unit'), (p->>'per_unit')::numeric, coalesce((p->>'waste_pct')::numeric, 0), (p->>'price')::numeric, coalesce(nullif(p->>'currency', ''), q.currency), nullif(btrim(p->>'note'), '')) returning id into v;
  else
    update wh_handed h set name = coalesce(nullif(btrim(p->>'name'), ''), h.name), items = coalesce(names, h.items), unit = coalesce(nullif(btrim(p->>'unit'), ''), h.unit), work = coalesce(nullif(btrim(p->>'work'), ''), h.work), work_unit = coalesce(nullif(btrim(p->>'work_unit'), ''), h.work_unit),
        per_unit = coalesce((p->>'per_unit')::numeric, h.per_unit), waste_pct = coalesce((p->>'waste_pct')::numeric, h.waste_pct), price = case when p ? 'price' then (p->>'price')::numeric else h.price end, currency = coalesce(nullif(p->>'currency', ''), h.currency), note = case when p ? 'note' then nullif(btrim(p->>'note'), '') else h.note end
      where h.id = p_id and h.org_id = o and h.closed_on is null;
    if not found then raise exception 'Record not found'; end if;
  end if;
  return v;
exception when unique_violation then raise exception 'This subcontract already has an account with this name';
end $$;
create or replace function public.wh_handed_close(p_id uuid, p_open boolean default false) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('warehouse.handed.change');
begin
  if not p_open and exists (select 1 from (select c.decided, c.gap_qty from wh_handed_counts c where c.handed_id = p_id order by c.on_day desc limit 1) z where z.decided is null and z.gap_qty > 0) then raise exception 'The last count is not decided yet'; end if;
  update wh_handed set closed_on = case when p_open then null else core_today() end where id = p_id and org_id = o;
  if not found then raise exception 'Record not found'; end if;
end $$;
create or replace function public.wh_handed_count(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('warehouse.handed.change'); h wh_handed; dt date := coalesce((p->>'on')::date, core_today()); g numeric; b numeric; w numeric := (p->>'work')::numeric; prev wh_handed_counts; v uuid;
begin
  select * into h from wh_handed where id = p_id and org_id = o for update;
  if h.id is null then raise exception 'Record not found'; end if;
  if h.closed_on is not null then raise exception 'The account is closed'; end if;
  if dt > core_today() then raise exception 'This day has not come yet'; end if;
  if w is null or w < 0 then raise exception 'Enter the finished work'; end if;
  select * into prev from wh_handed_counts where handed_id = p_id order by on_day desc limit 1;
  if prev.on_day >= dt then raise exception 'There is already a count on % or later', to_char(prev.on_day, 'DD.MM.YYYY'); end if;
  if prev.id is not null and prev.decided is null and prev.gap_qty > 0 then raise exception 'First decide on the count of %', to_char(prev.on_day, 'DD.MM.YYYY'); end if;
  if prev.id is not null and w < prev.work_qty then raise exception 'The finished work is counted from the first day: it cannot be lower than at the last count (%)', trim_scale(prev.work_qty); end if;
  if prev.id is not null and coalesce((p->>'scrap')::numeric, 0) < prev.scrap_qty then raise exception 'The scrap is counted from the first day: it cannot be lower than at the last count (%)', trim_scale(prev.scrap_qty); end if;
  select coalesce(sum(s.qty) filter (where not s.back), 0), coalesce(sum(s.qty) filter (where s.back), 0) into g, b from wh__handed_slips(o, p_id) s where s.on_day <= dt;
  insert into wh_handed_counts(org_id, handed_id, on_day, work_qty, left_qty, scrap_qty, given_qty, back_qty, need_qty, with_whom)
    values (o, p_id, dt, w, coalesce((p->>'left')::numeric, 0), coalesce((p->>'scrap')::numeric, 0), g, b, round(w * h.per_unit * (1 + h.waste_pct / 100), 3), nullif(btrim(p->>'with'), '')) returning id into v;
  return v;
end $$;
create or replace function public.wh_handed_undo(p_count uuid) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('warehouse.handed.change'); c wh_handed_counts;
begin
  select * into c from wh_handed_counts where id = p_count and org_id = o for update;
  if c.id is null then raise exception 'Record not found'; end if;
  if exists (select 1 from wh_handed_counts x where x.handed_id = c.handed_id and x.on_day > c.on_day) then raise exception 'Only the last count can be taken back'; end if;
  if c.claim_id is not null and exists (select 1 from vendor_claims where id = c.claim_id and status <> 'open') then raise exception 'The claim against the subcontractor is already settled'; end if;
  delete from vendor_claims where id = c.claim_id;
  delete from wh_handed_counts where id = p_count;
end $$;
-- What is missing: accepted with a reason, or charged to the subcontractor as a claim that his next payment meets.
create or replace function public.wh_handed_decide(p_count uuid, p_how text, p_why text) returns void language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('warehouse.handed.change'); c wh_handed_counts; h wh_handed; q po; before numeric; missing numeric; k uuid; rate numeric;
begin
  select * into c from wh_handed_counts where id = p_count and org_id = o for update;
  if c.id is null then raise exception 'Record not found'; end if;
  if c.decided is not null then raise exception 'This count is already decided'; end if;
  if c.gap_qty <= 0 then raise exception 'Nothing is missing on this count'; end if;
  select * into h from wh_handed where id = c.handed_id; select * into q from po where id = h.po_id;
  if p_how = 'accepted' then
    if length(btrim(coalesce(p_why, ''))) < 3 then raise exception 'Write why we accept it'; end if;
  elsif p_how = 'charged' then
    if not has_perm(o, 'procurement.vendor_claims.change') then raise exception 'You are not authorised: claims against suppliers' using errcode = '42501'; end if;
    -- counts run from the first day: what was charged before is not charged twice
    select coalesce(sum(x.gap_qty), 0) into before from (select y.gap_qty from wh_handed_counts y where y.handed_id = c.handed_id and y.on_day < c.on_day and y.gap_qty > 0 and y.decided is not null order by y.on_day desc limit 1) x;
    missing := c.gap_qty - before;
    if missing <= 0 then raise exception 'Nothing new is missing since the last count'; end if;
    rate := coalesce(h.price, (select round(sum(s.value) filter (where not s.back) / nullif(sum(s.qty) filter (where not s.back), 0), 4) from wh__handed_slips(o, h.id) s));
    if coalesce(rate, 0) <= 0 then raise exception 'Enter the price of one unit on the account first'; end if;
    insert into vendor_claims(org_id, vendor_id, po_id, kind, amount, currency, due_date, owner, notes) values (o, q.vendor_id, q.id, 'material', round(missing * rate, 2), coalesce(h.currency, q.currency), core_today() + 30, auth.uid(), h.name || ' · ' || trim_scale(missing) || ' ' || h.unit || ' · ' || to_char(c.on_day, 'DD.MM.YYYY')) returning id into k;
  else raise exception 'Choose what happens with the missing material'; end if;
  update wh_handed_counts set decided = p_how, why = nullif(btrim(p_why), ''), decided_by = auth.uid(), decided_on = core_today(), claim_id = k where id = p_count;
end $$;

-- ───────────── 4. Concrete: drawing, order, tickets, invoice ─────────────
alter table public.concrete_orders add column drawing_m3 numeric(12,2) check (drawing_m3 > 0),                                                         -- the volume of the form on the drawing
  add column left_m3 numeric(12,2) check (left_m3 >= 0),                                                                                              -- came, but was not poured here: sent back or poured elsewhere
  add column gap_why text check (gap_why in ('form', 'level', 'spill', 'pump', 'soil', 'ticket', 'measure', 'other')), add column gap_note text check (length(gap_note) <= 300);
create table public.st_pour_limits (
  org_id   uuid not null default public.current_org() references public.organizations(id),
  element  text not null check (length(element) between 2 and 30),
  pct      numeric(5,2) not null check (pct between 0 and 50),
  primary key (org_id, element)
);
select public.core_setup_table('st_pour_limits', null, 'saha.jobs.change');

-- ───────────── 5. Fuel ─────────────
-- The norm of a class in this company: litres in one working hour, 0 for what burns none. The classes themselves are shared by all companies of an installation.
create table public.eq_fuel_norms (
  org_id      uuid not null default public.current_org() references public.organizations(id),
  class_code  text not null references public.eq_classes(code) on delete cascade,
  lh          numeric(6,2) not null check (lh between 0 and 500),
  primary key (org_id, class_code)
);
select public.core_setup_table('eq_fuel_norms', null, 'equipment.eq_assets.change');
alter table public.eq_assets add column fuel_lh numeric(6,2) check (fuel_lh >= 0), add column tank_lt numeric(8,1) check (tank_lt > 0);
create table public.eq_fuel_dips (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org() references public.organizations(id),
  tank_id     uuid not null references public.liquid_tanks(id) on delete cascade,
  on_day      date not null,
  litres      numeric(12,1) not null check (litres >= 0),                                            -- read on the stick or the gauge
  book        numeric(12,1) not null,                                                                -- what the slips of the store say on that day
  note        text check (length(note) <= 300),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (tank_id, on_day)
);
select public.core_setup_table('eq_fuel_dips', null, null);
create or replace function public.eq__tank_book(p_location uuid, p_on date) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(m.qty), 0) from stock_moves m join stock_docs d on d.id = m.doc_id where m.location_id = p_location and stock_doc_final(d.doc_type, d.status) and d.doc_date <= p_on
$$;
-- Machines: litres and hours of the days in between, the norm of the machine or of its class, and days with fuel on which it did not work.
create or replace function public.eq_fuel(p_from date, p_to date) returns table(asset_id uuid, code text, name text, class_code text, class text, project_id uuid, litres numeric, work_hours numeric, idle_hours numeric, days int, norm numeric, own_norm boolean, tank_lt numeric, idle_days int, idle_litres numeric, over_tank int, biggest numeric)
language sql stable set search_path = public as $$
  select a.id, a.code, a.name, a.class_code, c.name, (array_agg(u.project_id order by u.work_date desc))[1], sum(u.fuel_lt), sum(coalesce(u.work_hours, 0)), sum(coalesce(u.standby_hours, 0)), count(distinct u.work_date) filter (where u.fuel_lt > 0)::int, coalesce(a.fuel_lh, f.lh), a.fuel_lh is not null, a.tank_lt,
      count(*) filter (where u.fuel_lt > 0 and coalesce(u.work_hours, 0) = 0)::int, coalesce(sum(u.fuel_lt) filter (where coalesce(u.work_hours, 0) = 0), 0), count(*) filter (where u.fuel_lt > a.tank_lt)::int, max(u.fuel_lt)
    from eq_usage u join eq_assets a on a.id = u.asset_id left join eq_classes c on c.code = a.class_code left join eq_fuel_norms f on f.org_id = a.org_id and f.class_code = a.class_code
   where u.work_date between p_from and p_to group by a.id, c.name, f.lh having sum(u.fuel_lt) > 0 or sum(u.work_hours) > 0
$$;
create or replace function public.eq_fuel_tanks(p_days int default 30) returns table(id uuid, name text, project_id uuid, location_id uuid, capacity numeric, min_level numeric, level numeric, dip_id uuid, dip_on date, dip numeric, dip_book numeric, dip_note text, prev_on date, prev_dip numeric, came numeric, went numeric, machines numeric)
language sql stable security definer set search_path = public as $$
  with o as materialized (select current_org() as id, core_today() as d where is_active() and not core_is_external())
  select t.id, t.name, w.project_id, t.location_id, t.capacity, t.min_level, eq__tank_book(t.location_id, o.d), x.id, x.on_day, x.litres, x.book, x.note, y.on_day, y.litres,
      coalesce(m.came, 0), coalesce(m.went, 0), coalesce((select sum(u.fuel_lt) from eq_usage u where u.project_id = w.project_id and u.work_date > o.d - p_days), 0)
    from o join liquid_tanks t on t.org_id = o.id join warehouses w on w.id = t.warehouse_id
      left join lateral (select * from eq_fuel_dips z where z.tank_id = t.id order by z.on_day desc limit 1) x on true
      left join lateral (select * from eq_fuel_dips z where z.tank_id = t.id and z.on_day < x.on_day order by z.on_day desc limit 1) y on true
      left join lateral (select sum(q.qty) filter (where q.qty > 0) as came, -sum(q.qty) filter (where q.qty < 0) as went from stock_moves q join stock_docs d on d.id = q.doc_id where q.location_id = t.location_id and stock_doc_final(d.doc_type, d.status) and d.doc_date > o.d - p_days) m on true
$$;
create or replace function public.eq_fuel_dip(p_tank uuid, p_on date, p_litres numeric, p_note text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid := core_may('warehouse.liquid_tanks.change'); t liquid_tanks; v uuid; dt date := coalesce(p_on, core_today());
begin
  select * into t from liquid_tanks where id = p_tank and org_id = o;
  if t.id is null then raise exception 'Record not found'; end if;
  if dt > core_today() then raise exception 'This day has not come yet'; end if;
  if p_litres is null or p_litres < 0 then raise exception 'Enter the litres you read'; end if;
  if t.capacity > 0 and p_litres > t.capacity * 1.02 then raise exception 'The tank holds only % litres', trim_scale(t.capacity); end if;
  insert into eq_fuel_dips(org_id, tank_id, on_day, litres, book, note) values (o, p_tank, dt, round(p_litres, 1), round(eq__tank_book(t.location_id, dt), 1), nullif(btrim(p_note), ''))
    on conflict (tank_id, on_day) do update set litres = excluded.litres, book = excluded.book, note = excluded.note, created_by = auth.uid(), created_at = now() returning id into v;
  return v;
end $$;

-- ───────────── Reminders ─────────────
create or replace function public.po_material_remind() returns int language plpgsql security definer set search_path = public as $$
declare r record; today date := core_today(); n int := 0; k int;
begin
  for r in
    select x.org_id, x.created_by as who, 'procurement' as module, 'The credit note for returned goods did not come: ' || d.number as title, '/app/procurement/returns?id=' || d.id as link, 'return:credit:' || d.id || ':' || x.credit_by as rec
      from po_returns x join stock_docs d on d.id = x.doc_id where x.credit_id is null and x.closed_on is null and x.value > 0 and x.credit_by between today - 5 and today - 1
    union all select x.org_id, x.created_by, 'procurement', 'Goods that were to come again are late: ' || d.number, '/app/procurement/returns?id=' || d.id, 'return:again:' || d.id || ':' || x.again_by
      from po_returns x join stock_docs d on d.id = x.doc_id where x.again = 'yes' and x.again_by between today - 5 and today - 1 and exists (select 1 from po__return_lines(x.org_id, x.doc_id) l where l.ordered - l.got > 0.001)
    union all select h.org_id, h.created_by, 'warehouse', 'Count the material of a subcontractor: ' || h.name || ' · ' || p.number, '/app/wms/handed?id=' || h.id, 'handed:count:' || h.id || ':' || to_char(today, 'YYYY-MM')
      from wh_handed h join po p on p.id = h.po_id where h.closed_on is null and extract(day from today) = 25 and coalesce((select max(c.on_day) from wh_handed_counts c where c.handed_id = h.id), h.created_at::date) < today - 25 loop
    continue when r.who is null or not exists (select 1 from org_modules m where m.org_id = r.org_id and m.module = r.module and m.enabled) or not exists (select 1 from org_members m where m.org_id = r.org_id and m.user_id = r.who and m.status = 'active');
    insert into notifications(user_id, event, title, link, critical, dedupe_key, created_by) values (r.who, 'due', r.title, r.link, false, r.rec || ':' || r.who, null) on conflict (dedupe_key) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;
do $$ begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'po-material-remind';
    perform cron.schedule('po-material-remind', '4 6 * * *', 'select public.po_material_remind()');
  end if;
end $$;

revoke all on function public.po__return_lines(uuid, uuid), public.po__return(uuid, uuid), public.wh__handed_slips(uuid, uuid), public.eq__tank_book(uuid, date), public.po_material_remind() from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('po_return_list', 'po_return_items', 'po_return_save', 'po_return_credit', 'po_return_uncredit', 'po_return_settle', 'rfq_together', 'rfq_last_paid', 'rfq_apart', 'rfq_from_lines',
      'wh_handed_list', 'wh_handed_slips', 'wh_handed_items', 'wh_handed_loose', 'wh_handed_name', 'wh_handed_save', 'wh_handed_close', 'wh_handed_count', 'wh_handed_undo', 'wh_handed_decide', 'eq_fuel', 'eq_fuel_tanks', 'eq_fuel_dip') loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0167_material_gaps') on conflict do nothing;
