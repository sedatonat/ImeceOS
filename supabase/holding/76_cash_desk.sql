-- Weekly cash, cheques, tax calendar, incoming invoices and changes nobody billed (0149): the bank, tax and payroll entries of five years, so that the weeks start from balances that make sense.
-- Needs supabase/demo_daily_feed.sql: the same functions carry the flow on from tomorrow. Runs again without harm; every part leaves what it already did alone.
-- Also repairs two things of the first scripts: the payments of the first years had no bank and stood on the main account 102, so the listed accounts showed money that had long been spent;
-- and 202 progress payments of subcontractors were booked before their lines existed, so only the price difference had reached the books.
-- Five parts, so that each stays short on a small server: run them one after the other.

-- ───────────── 1. Bank account, cheques to suppliers, the payment run, payrolls ─────────────
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24'); d date; x record; v uuid; v_try uuid; m record;
begin
  if exists (select 1 from acc_cash_accounts where org_id = v_org and is_default) then return; end if;
  update acc_cash_accounts set is_default = true where org_id = v_org and kind = 'bank' and currency = 'TRY';
  v_try := demo_feed.till('TRY');

  -- The work, its VAT and the retention of those progress payments, one entry a month
  for m in
    with w as (select h.id, h.po_id, h.period_no, h.period_end, h.status, nullif(l.wps_code, '') as wps, sum(k.cum_qty * l.unit_price) as work, sum(k.cum_qty * l.unit_price) * h.vat_pct / 100 as vat, sum(k.cum_qty * l.unit_price) * h.retention_pct / 100 as ret
                 from hakedis h join hakedis_lines k on k.hakedis_id = h.id join po_lines l on l.id = k.po_line_id where h.org_id = v_org group by h.id, l.wps_code),
      e as (select w.*, work - coalesce(lag(work) over s, 0) as d_work, vat - coalesce(lag(vat) over s, 0) as d_vat, ret - coalesce(lag(ret) over s, 0) as d_ret from w window s as (partition by po_id, wps order by period_no)),
      r as (select e.period_end, e.wps, o.project_id, acc__party_for_vendor(o.vendor_id) as party, o.number || ' hakediş #' || e.period_no as txt, o.currency, q.rate, e.d_work, e.d_vat, e.d_ret, round(e.d_work * q.rate, 2) as a, round(e.d_vat * q.rate, 2) as b, round(e.d_ret * q.rate, 2) as c
              from e join po o on o.id = e.po_id join acc_journals j on j.source_table = 'hakedis' and j.source_id = e.id and j.kind = 'auto' and j.status = 'posted' cross join lateral (select acc_fx_rate(v_org, o.currency, e.period_end) as rate) q
             where e.status in ('approved', 'paid') and e.d_work > 0 and not exists (select 1 from acc_journal_lines y where y.journal_id = j.id and y.wps_code is not null))
    select r.period_end as day, jsonb_agg(z.l || jsonb_build_object('project', r.project_id, 'text', z.t || r.txt, 'currency', r.currency) || case when r.currency = 'TRY' then '{}'::jsonb else jsonb_build_object('rate', r.rate, 'fc', z.fc) end order by r.txt, z.n) as lines
      from r cross join lateral (values (1, '', r.d_work, jsonb_build_object('account', acc__rule(v_org, 'subcontract_expense'), 'amount', r.a, 'wps', r.wps)), (2, 'KDV · ', r.d_vat, jsonb_build_object('account', acc__rule(v_org, 'purchase_vat'), 'amount', r.b)),
        (3, 'Teminat · ', r.d_ret, jsonb_build_object('account', acc__rule(v_org, 'subcontract_retention'), 'amount', -r.c, 'party', r.party)), (4, '', r.d_work + r.d_vat - r.d_ret, jsonb_build_object('account', acc__rule(v_org, 'payable'), 'amount', -(r.a + r.b - r.c), 'party', r.party))) z(n, t, fc, l) group by 1 order by 1 loop
    perform demo_feed.je(m.day, 'Taşeron hakedişlerinin işlenmemiş iş tutarı ' || to_char(m.day, 'MM.YYYY'), m.lines);
  end loop;

  -- Some suppliers took a cheque with a later date instead of a transfer: the invoice is closed, the money leaves on the date of the cheque
  perform demo_feed.act_as(demo_feed.who('MI-MD'));
  for x in select t.*, p.* from (select i.id, i.vendor_id, i.project_id, i.due_date, i.net_amount + i.vat_amount as total, row_number() over (order by i.due_date, i.invoice_no) as n from invoices i
        where i.org_id = v_org and i.status = 'approved' and i.currency = 'TRY' and i.due_date between date '2026-11-01' and date '2026-12-21' and i.net_amount + i.vat_amount between 2e6 and 25e6 and not exists (select 1 from fin_payments f where f.invoice_id = i.id)) t
      join (values (1, 'cheque', '8811045', date '2026-11-10', date '2026-12-10', 'paid'), (3, 'cheque', '8811046', date '2026-12-11', date '2027-01-22', null), (5, 'cheque', '8811047', date '2026-12-15', date '2026-12-28', null), (6, 'note', 'BS-2026-04', date '2026-12-17', date '2027-02-15', null),
        (7, 'cheque', '8811048', date '2026-12-18', date '2027-01-29', null), (9, 'cheque', '8811049', date '2026-12-18', date '2027-01-08', 'cancelled')) p(n, kind, no, given, due, then_) on p.n = t.n loop
    v := fin_cheque_give(jsonb_build_object('kind', x.kind, 'number', x.no, 'account', v_try, 'vendor', x.vendor_id, 'project', x.project_id, 'amount', x.total, 'on', least(x.given, v_today), 'due', x.due), jsonb_build_array(jsonb_build_object('kind', 'invoice', 'id', x.id, 'amount', x.total)));
    if x.then_ = 'paid' then perform fin_cheque_move(v, 'paid', jsonb_build_object('on', x.due));
    elsif x.then_ = 'cancelled' then
      perform fin_cheque_move(v, 'cancelled', jsonb_build_object('on', x.given, 'note', 'Tarihi yanlış yazıldı, yenisi verildi'));
      perform fin_cheque_give(jsonb_build_object('kind', x.kind, 'number', '8811050', 'account', v_try, 'vendor', x.vendor_id, 'project', x.project_id, 'amount', x.total, 'on', least(x.given, v_today), 'due', date '2027-01-18'), jsonb_build_array(jsonb_build_object('kind', 'invoice', 'id', x.id, 'amount', x.total)));
    end if;
  end loop;
  perform demo_feed.act_as(null);

  -- One payment is held, one was moved on the phone
  insert into fin_cash_dates(org_id, item, plan_on, hold, note, updated_by, updated_at)
    select v_org, 'invoice:' || t.id, case t.n when 2 then date '2027-01-08' end, t.n = 1, case t.n when 1 then 'Teminat mektubunun aslı bekleniyor' else 'Telefonda anlaşıldı, Ocak başında ödenecek' end, demo_feed.who('MI-02'), v_today - 3 + time '10:20'
      from (select i.id, row_number() over (order by i.net_amount) as n from invoices i where i.org_id = v_org and i.status = 'approved' and i.currency = 'TRY' and i.due_date between v_today - 12 and v_today - 1) t where t.n <= 2 on conflict do nothing;

  -- The payment days of the last weeks: approved invoices and progress payments that nobody had paid
  for d in select g::date from generate_series(date '2026-10-02', v_today, interval '1 day') g where extract(isodow from g) in (2, 5) order by 1 loop perform demo_feed.pay_run(d); end loop;

  -- Payrolls: approved in the first days of the next month, salaries paid on the 5th. The labour cost of these months is in the books already, so only from December on the payroll writes its own entry.
  insert into pr_settings(org_id, books_from, pay_day) values (v_org, '2026-12', 5) on conflict (org_id) do update set books_from = coalesce(pr_settings.books_from, '2026-12');
  update pr_runs r set status = 'approved', approved_at = (r.period || '-01')::date + interval '1 month 2 days 10 hours', approved_by = demo_feed.holder('finance', null, r.id::text) where r.org_id = v_org and r.period < '2026-12' and r.status <> 'approved';
  update pr_runs r set paid_on = core_next_workday(v_org, ((r.period || '-01')::date + interval '1 month')::date + 4), paid_from = v_try where r.org_id = v_org and r.period < '2026-12' and r.status = 'approved' and r.paid_on is null;

  -- Payments that were entered without a bank: each month goes to the account in its currency
  for m in select date_trunc('month', j.entry_date)::date as mon, jsonb_agg(z.l) as lines from (select date_trunc('month', j.entry_date)::date as mon, l.currency, sum(l.credit - l.debit) as amt, sum(sign(l.credit - l.debit) * l.amount_fc) as fc
        from acc_journal_lines l join acc_accounts a on a.id = l.account_id and a.code = '102' join acc_journals j on j.id = l.journal_id and j.status = 'posted' where l.org_id = v_org group by 1, 2 having abs(sum(l.credit - l.debit)) > 0.005) j(entry_date, currency, amt, fc)
      cross join lateral (values (jsonb_build_object('code', '102', 'amount', j.amt)), (jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till(j.currency)), 'amount', -j.amt, 'currency', j.currency, 'rate', case when j.currency = 'TRY' then 1 else round(j.amt / nullif(j.fc, 0), 6) end, 'fc', j.fc))) z(l) group by 1 order by 1 loop
    perform demo_feed.je(least((m.mon + interval '1 month')::date - 1, v_today), 'Banka seçilmeden girilen ödemelerin hesaplara aktarılması ' || to_char(m.mon, 'MM.YYYY'), m.lines);
  end loop;
  update fin_payments f set cash_account_id = demo_feed.till(coalesce((select i.currency from invoices i where i.id = f.invoice_id), (select o.currency from hakedis h join po o on o.id = h.po_id where h.id = f.hakedis_id))) where f.org_id = v_org and f.cash_account_id is null;
end $$;

-- ───────────── 2. Taxes and premiums since the first payroll ─────────────
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24'); v_try uuid := demo_feed.till('TRY'); m date; e date; p text; r record; v_due date; v_sent date; v numeric; x record; t record;
begin
  if exists (select 1 from acc_tax_items where org_id = v_org) then return; end if;
  update acc_tax_rules set since = case when code in ('vat', 'payroll_tax', 'sgk') then date '2022-05-04' else date '2026-01-01' end where org_id = v_org;
  perform demo_feed.act_as(demo_feed.who('MI-01'));
  for m in select g::date from generate_series(date '2022-05-01', date '2026-11-01', interval '1 month') g order by 1 loop
    e := (m + interval '1 month')::date - 1; p := to_char(m, 'YYYY-MM');
    -- the labour cost was written as paid on the spot; its tax and premium part is a debt until the end of the next month
    select round((w.totals->>'income_tax')::numeric + (w.totals->>'stamp_tax')::numeric, 2) as tax, round((w.totals->>'sgk_employee')::numeric + (w.totals->>'sgk_employer')::numeric + (w.totals->>'unemp_employee')::numeric + (w.totals->>'unemp_employer')::numeric, 2) as sgk into x from pr_runs w where w.org_id = v_org and w.period = p;
    if x.tax > 0 then perform demo_feed.je(e, 'Bordro ' || to_char(m, 'MM.YYYY') || ': vergi ve SGK payı', jsonb_build_array(jsonb_build_object('account', (select account_id from acc_cash_accounts where id = v_try), 'amount', x.tax + x.sgk), jsonb_build_object('code', '360', 'amount', -x.tax), jsonb_build_object('code', '361', 'amount', -x.sgk))); end if;
    for r in select * from acc_tax_rules where org_id = v_org and freq = 'month' and (code in ('vat', 'payroll_tax', 'sgk') or m >= date '2025-12-01' and code in ('stamp', 'vat_held')) order by case code when 'vat' then 9 else 1 end loop
      v_due := core_next_workday(v_org, case when r.day = 0 then (m + interval '2 months')::date - 1 else (m + interval '1 month')::date + r.day - 1 end);
      v_sent := v_due - 1 - demo_feed.pct(p || r.code) % 3;
      v := case r.code when 'payroll_tax' then x.tax when 'sgk' then x.sgk when 'stamp' then 900000 + demo_feed.pct(p) * 8150.25 when 'vat_held' then 2400000 + demo_feed.pct(p || 'k') * 26110.4 end;
      continue when r.code in ('payroll_tax', 'sgk') and coalesce(v, 0) = 0;
      if r.code in ('stamp', 'vat_held') then perform demo_feed.je(e, r.name || ' ' || p, jsonb_build_array(jsonb_build_object('code', case r.code when 'stamp' then '770' else '191' end, 'amount', v), jsonb_build_object('code', '360', 'amount', -v))); end if;
      if v_sent > v_today then
        if r.code in ('stamp', 'vat_held') then perform acc_tax_save(r.id, p, jsonb_build_object('amount', v)); end if;
        continue;
      end if;
      perform acc_tax_save(r.id, p, jsonb_build_object('amount', v, 'filed', v_sent));
      if r.code = 'vat' then select i.amount into v from acc_tax_items i where i.rule_id = r.id and i.period = p; end if;
      if v > 0 and v_due <= v_today then perform acc_tax_save(r.id, p, jsonb_build_object('amount', v, 'filed', v_sent, 'paid', v_due, 'account', v_try)); end if;
    end loop;
  end loop;
  -- the other lines of 2026: vehicles, property, provisional and corporate tax (a year with a loss), e-ledger certificates
  for t in select d.* from acc_tax_due(date '2026-01-01', v_today + 40) d join acc_tax_rules k on k.id = d.rule_id where k.source = 'manual' and k.code not in ('stamp', 'vat_held') and d.filed_on is null order by d.due_on loop
    v := case when t.code like 'vehicle%' then case when t.period < '2027' then 1864300 else 2318400 end when t.code like 'property%' then 642750 else 0 end;
    if t.due_on > v_today then
      if t.code = 'vehicle_1' then perform acc_tax_save(t.rule_id, t.period, jsonb_build_object('amount', v, 'note', '2027 tarifesiyle 214 araç')); end if;
      continue;
    end if;
    if v > 0 then perform demo_feed.je(t.due_on, t.name || ' ' || t.period, jsonb_build_array(jsonb_build_object('code', '770', 'amount', v), jsonb_build_object('code', '360', 'amount', -v))); end if;
    perform acc_tax_save(t.rule_id, t.period, jsonb_build_object('amount', case when t.pays then v end, 'filed', t.due_on - 1 - demo_feed.pct(t.period || t.code) % 3, 'paid', case when v > 0 then t.due_on end, 'account', case when v > 0 then v_try end, 'note', case when t.pays and v = 0 then 'Zarar: ödeme çıkmadı' end));
  end loop;
  perform demo_feed.act_as(null);
end $$;

-- ───────────── 3. Cheques of customers, invoices on the desk, changes the client accepted ─────────────
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24'); v uuid; v2 uuid; v_try uuid := demo_feed.till('TRY'); x record; f record; ord po; v_net numeric; n int := 0; v_id uuid; v_doc uuid; k record;
begin
  if exists (select 1 from fin_cheques where org_id = v_org and side = 'in') then return; end if;
  perform demo_feed.act_as(demo_feed.who('MI-01'));
  -- scrap from the sites is sold to a dealer who pays with cheques
  insert into acc_parties(id, org_id, code, name, kind, payment_days, tax_no, tax_office, note) values (md5('party-scrap')::uuid, v_org, 'AH-M20', 'Kurgu Geri Dönüşüm', 'customer', 45, 'DEMO-800020', 'Demo VD', 'Hurda alıcısı (kurgusal)') on conflict do nothing;
  for x in select * from (values (1, date '2026-10-20', 1180000, '2204518', date '2026-10-21', date '2026-12-08'), (2, date '2026-11-25', 890000, '2204531', date '2026-11-26', date '2026-12-21'), (3, date '2026-12-16', 1365000, '2204560', date '2026-12-17', date '2027-01-25')) t(n, day, amount, no, got, due) loop
    insert into acc_sales_invoices(org_id, party_id, project_id, invoice_date, due_date, currency, description, net_amount, vat_pct, vat_amount, status, created_by)
      values (v_org, md5('party-scrap')::uuid, (select id from projects where org_id = v_org and job_no = (array['20006', '20001', '20003'])[x.n]), x.day, x.day + 45, 'TRY', 'Şantiye hurdası satışı ' || to_char(x.day, 'MM/YYYY'), x.amount, 0, 0, 'draft', demo_feed.who('MI-01')) returning id into v;
    update acc_sales_invoices set status = 'issued' where id = v;
    v2 := fin_cheque_take(jsonb_build_object('number', x.no, 'bank', 'Demo Katılım Bankası', 'party', md5('party-scrap')::uuid, 'amount', x.amount, 'on', x.got, 'due', x.due, 'same_place', x.n <> 3), jsonb_build_array(jsonb_build_object('id', v, 'amount', x.amount)));
    if x.n = 2 then perform fin_cheque_move(v2, 'bank', jsonb_build_object('on', date '2026-12-18', 'account', v_try)); perform fin_cheque_move(v2, 'collected', jsonb_build_object('on', date '2026-12-22')); end if;
    if x.n = 1 then
      perform demo_feed.act_as(demo_feed.who('MI-MD'));
      perform fin_cheque_move(v2, 'endorsed', jsonb_build_object('on', date '2026-10-28', 'vendor', (select i.vendor_id from invoices i join vendors w on w.id = i.vendor_id and w.country = 'TR' where i.org_id = v_org and i.currency = 'TRY' and i.status = 'paid' order by i.invoice_date desc, i.id limit 1)));
      perform demo_feed.act_as(demo_feed.who('MI-01'));
    end if;
  end loop;
  -- tenants: one pays its rent with a cheque, one has a cheque at the bank, the late one gave a cheque that came back unpaid and a note after it
  for x in select s.id, s.party_id, s.receivable, p.name, row_number() over (partition by s.party_id order by s.invoice_date) as n, count(*) over (partition by s.party_id) as many from acc_sales_invoices s join acc_parties p on p.id = s.party_id
             where s.org_id = v_org and s.status = 'issued' and s.billing_id is null and s.currency = 'TRY' and s.party_id <> md5('party-scrap')::uuid and s.invoice_date >= date '2026-08-01' order by p.name, s.invoice_date loop
    if x.many = 1 and x.name like 'Lale%' then perform fin_cheque_take(jsonb_build_object('number', '5530912', 'bank', 'Kurgu Bankası', 'party', x.party_id, 'amount', x.receivable, 'on', date '2026-12-16', 'due', date '2027-01-15'), jsonb_build_array(jsonb_build_object('id', x.id, 'amount', x.receivable)));
    elsif x.many = 1 then
      v := fin_cheque_take(jsonb_build_object('number', '7719034', 'bank', 'Demo Katılım Bankası', 'party', x.party_id, 'amount', x.receivable, 'on', date '2026-12-15', 'due', v_today), jsonb_build_array(jsonb_build_object('id', x.id, 'amount', x.receivable)));
      perform fin_cheque_move(v, 'bank', jsonb_build_object('on', v_today - 1, 'account', v_try));
    elsif x.n = 1 then
      v := fin_cheque_take(jsonb_build_object('number', '4471203', 'bank', 'Kurgu Bankası', 'party', x.party_id, 'amount', x.receivable, 'on', date '2026-10-06', 'due', date '2026-12-15'), jsonb_build_array(jsonb_build_object('id', x.id, 'amount', x.receivable)));
      perform fin_cheque_move(v, 'bank', jsonb_build_object('on', date '2026-12-14', 'account', v_try));
      perform fin_cheque_move(v, 'bounced', jsonb_build_object('on', date '2026-12-16', 'note', 'Hesapta karşılığı yok'));
    elsif x.n = 2 then perform fin_cheque_take(jsonb_build_object('kind', 'note', 'number', 'SN-2026-11', 'party', x.party_id, 'amount', x.receivable, 'on', date '2026-12-18', 'due', date '2027-01-31'), jsonb_build_array(jsonb_build_object('id', x.id, 'amount', x.receivable)));
    end if;
  end loop;
  perform demo_feed.act_as(null);

  -- ── E-invoices that came since November: recorded ones are tied to their record
  insert into edoc_inbox(org_id, kind, scenario, ettn, number, sender_vkn, sender_name, issue_date, currency, payable_amount, net_amount, vat_amount, order_ref, received_at, status, vendor_id, po_id, invoice_id, answered_by, answered_at)
    select v_org, 'efatura', case when demo_feed.pct(i.id::text) < 65 then 'TICARI' else 'TEMEL' end, md5('came' || i.id)::uuid, i.invoice_no, coalesce(nullif(btrim(w.tax_no), ''), 'DEMO-910000'), w.name, i.invoice_date, i.currency, i.net_amount + i.vat_amount, i.net_amount, i.vat_amount, q.number, c.came, 'accepted', i.vendor_id, i.po_id, i.id,
        demo_feed.who(case when demo_feed.pct(i.id::text || 'w') < 50 then 'MI-01' else 'MI-02' end), least(c.came + make_interval(days => 1 + demo_feed.pct(i.id::text || 'd') % 4), v_today + time '08:00')
      from invoices i join vendors w on w.id = i.vendor_id and w.country = 'TR' left join po q on q.id = i.po_id cross join lateral (select (least(greatest(coalesce((i.received_at at time zone 'Europe/Istanbul')::date, i.invoice_date), i.invoice_date), v_today - 1) + time '09:00' + make_interval(mins => demo_feed.pct(i.id::text) * 4)) at time zone 'Europe/Istanbul' as came) c
     where i.org_id = v_org and i.invoice_date >= date '2026-11-01' and i.invoice_date < v_today and i.status <> 'cancelled' and coalesce(i.po_id, i.vendor_id) is not null and not exists (select 1 from eq_rental_bills b where b.invoice_id = i.id) on conflict do nothing;
  -- two that were objected to, three despatch notes
  insert into edoc_inbox(org_id, kind, scenario, ettn, number, sender_vkn, sender_name, issue_date, currency, payable_amount, net_amount, vat_amount, received_at, status, by_letter, answer_note, answered_by, answered_at) values
    (v_org, 'efatura', 'TEMEL', md5('no-1')::uuid, 'KRG2026000000412', 'DEMO-990012', 'Kurgu Reklam Ajansı', date '2026-11-18', 'TRY', 118800, 99000, 19800, timestamptz '2026-11-19 09:40+03', 'rejected', true, 'Şirketimiz sizden mal ya da hizmet almamıştır. Sipariş kaydı yoktur.', demo_feed.who('MI-01'), timestamptz '2026-11-23 15:10+03'),
    (v_org, 'efatura', 'TICARI', md5('no-2')::uuid, 'KBN2026000001187', 'DEMO-990031', 'Kurgu Beton Numune', date '2026-12-03', 'TRY', 246000, 205000, 41000, timestamptz '2026-12-04 11:05+03', 'rejected', false, 'Aynı deney raporu için ikinci kez fatura kesilmiştir.', demo_feed.who('MI-02'), timestamptz '2026-12-08 10:30+03') on conflict do nothing;
  insert into edoc_inbox(org_id, kind, scenario, ettn, number, sender_vkn, sender_name, issue_date, currency, order_ref, received_at, status, vendor_id, po_id)
    select v_org, 'eirsaliye', 'TEMEL', md5('desp' || q.id)::uuid, 'IRS2026' || lpad((demo_feed.pct(q.id::text) * 7919 % 1000000)::text, 9, '0'), coalesce(nullif(btrim(w.tax_no), ''), 'DEMO-910000'), w.name, v_today - 1 - q.n, q.currency, q.number, (v_today - q.n + time '07:50') at time zone 'Europe/Istanbul', 'received', w.id, q.id
      from (select o.id, o.number, o.currency, o.vendor_id, row_number() over (order by o.delivery_date desc, o.id)::int as n from po o join vendors z on z.id = o.vendor_id and z.country = 'TR' where o.org_id = v_org and o.status = 'approved' and o.delivery_date <= v_today) q join vendors w on w.id = q.vendor_id where q.n <= 3 on conflict do nothing;
  -- goods that came to site in the last days: their invoices are on the desk
  for f in select g.*, row_number() over (order by g.due, g.id) as n from demo_feed.flow g join po q on q.id = g.po_id join vendors w on w.id = q.vendor_id and w.country = 'TR' where g.stage = 'invoice' and g.inbox_id is null order by g.due, g.id limit 5 loop
    select * into ord from po where id = f.po_id;
    select round(sum(sm.qty * ii.unit_price) * case when f.n = 2 then 1.06 else 1 end, 2) into v_net from stock_moves sm join inventory_items ii on ii.id = sm.inventory_item_id where sm.doc_id = f.doc_id;
    v_id := demo_feed.e_invoice(v_today - (array[2, 6, 1, 9, 1])[f.n], ord.vendor_id, 'DF-' || to_char(v_today, 'YYMMDD') || '-' || substr(replace(f.id::text, '-', ''), 1, 6) || '-INV', ord.currency, v_net, 0.2, case when f.n <> 3 then ord.number end, case when f.n = 3 then 'TEMEL' else 'TICARI' end);
    update demo_feed.flow set stage = 'take', due = v_today + (array[2, 1, 4, 3, 3])[f.n], inbox_id = v_id where id = f.id;
  end loop;
  -- one that came twice, one from a firm nobody knows (the last day to object is tomorrow)
  select i.vendor_id, i.invoice_no, i.currency, i.net_amount into k from invoices i join vendors w on w.id = i.vendor_id and w.country = 'TR' where i.org_id = v_org and i.status in ('approved', 'paid') and i.currency = 'TRY' and i.invoice_date between v_today - 45 and v_today - 20 and i.net_amount between 1e6 and 9e6 order by i.invoice_date desc, i.id limit 1;
  if k.vendor_id is not null then perform demo_feed.e_invoice(v_today - 3, k.vendor_id, k.invoice_no, k.currency, k.net_amount, 0.2, null, 'TICARI'); end if;
  insert into edoc_inbox(org_id, kind, scenario, ettn, number, sender_vkn, sender_name, issue_date, currency, payable_amount, net_amount, vat_amount, received_at)
    values (v_org, 'efatura', 'TEMEL', md5('nobody-1')::uuid, 'KRG2026000000498', 'DEMO-990047', 'Kurgu Temizlik ve Bakım', v_today - 8, 'TRY', 100800, 84000, 16800, (v_today - 7 + time '10:15') at time zone 'Europe/Istanbul') on conflict do nothing;

  -- ── The client accepted three changes that had waited for months: one is not in the contract lines, one was never billed, one only partly
  for x in select c.id, c.number, c.title, c.contract_id, c.org_id, t.way, t.day from (values ('20003', 'PCO-0002', 'line', date '2026-11-20'), ('20005', 'PCO-0002', 'none', date '2026-12-09'), ('20002', 'PCO-0002', 'part', date '2026-09-18')) t(job, no, way, day) join projects p on p.job_no = t.job and p.org_id = v_org join fin_prime_cos c on c.project_id = p.id and c.number = t.no and c.status = 'submitted' loop
    update fin_prime_cos set status = 'approved', approved_at = x.day + time '14:00', approved_by = demo_feed.who('GMY-PRJ') where id = x.id;
    continue when x.way = 'none';
    insert into fin_prime_sov(contract_id, co_id, code, description, wps_code, amount, sort, org_id) select x.contract_id, x.id, x.number || '.' || row_number() over (order by l.id), coalesce(l.description, x.title), l.wps_code, l.revenue_amount, 1000, x.org_id from fin_prime_co_lines l where l.co_id = x.id and l.revenue_amount <> 0;
    if x.way = 'part' then insert into fin_client_billing_lines(billing_id, sov_id, cum_pct, org_id) select (select b.id from fin_client_billings b where b.contract_id = x.contract_id and b.status = 'submitted' order by b.period_no desc limit 1), s.id, 45, x.org_id from fin_prime_sov s where s.co_id = x.id; end if;
  end loop;
end $$;

-- ───────────── 4. Currency and financing: no account below zero in any month ─────────────
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24'); m date; d date; n int := 0; lo record; r_usd numeric; r_eur numeric; u numeric; e numeric; t numeric; v numeric;
begin
  if exists (select 1 from acc_journals where org_id = v_org and description = 'Sermaye artırımı') then return; end if;
  for m in select g::date from generate_series(date '2022-02-01', date_trunc('month', v_today), interval '1 month') g order by 1 loop
    d := core_next_workday(v_org, m);
    select min(q.bal) filter (where q.currency = 'USD') as usd, min(q.bal) filter (where q.currency = 'EUR') as eur, min(q.bal) filter (where q.currency = 'TRY') as lira into lo from (
      select c.currency, j.entry_date, sum(sum(case when c.currency = 'TRY' then l.debit - l.credit when l.currency = c.currency then sign(l.debit - l.credit) * l.amount_fc else 0 end)) over (partition by c.currency order by j.entry_date) as bal
        from acc_cash_accounts c join acc_journal_lines l on l.account_id = c.account_id join acc_journals j on j.id = l.journal_id and j.status = 'posted' and j.entry_date <= least((m + interval '1 month')::date - 1, v_today) where c.org_id = v_org and c.kind = 'bank' group by 1, 2) q
     where q.entry_date >= m or q.entry_date = (select max(j2.entry_date) from acc_journals j2 where j2.org_id = v_org and j2.entry_date < m);
    perform demo_feed.treasury(d, coalesce(lo.usd, 5e6), coalesce(lo.eur, 3e6), lo.lira, (array['500', '400', '331'])[1 + n % 3]);
    if exists (select 1 from acc_journals j where j.org_id = v_org and j.entry_date = d and j.description in ('Sermaye artırımı', 'Banka kredisi kullanımı', 'Ortaklardan alınan borç')) then n := n + 1; end if;
    if (m + interval '1 month')::date - 1 <= v_today then perform demo_feed.value((m + interval '1 month')::date - 1); end if;
  end loop;
  -- the balances of today: a little currency for the next weeks, the rest in lira
  r_usd := acc_fx_rate(v_org, 'USD', v_today - 2); r_eur := acc_fx_rate(v_org, 'EUR', v_today - 2);
  u := demo_feed.bank('USD', v_today) - 14e6; e := demo_feed.bank('EUR', v_today) - 4.9e6;
  u := round(u / 1e5) * 1e5; e := round(e / 1e5) * 1e5;
  if u <> 0 then perform demo_feed.je(v_today - 2, case when u > 0 then 'Döviz satışı · ' else 'Döviz alımı · ' end || replace(to_char(abs(u), 'FM999,999,990'), ',', '.') || ' USD', jsonb_build_array(jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till('USD')), 'amount', -round(u * r_usd, 2), 'currency', 'USD', 'rate', r_usd, 'fc', abs(u)), jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till('TRY')), 'amount', round(u * r_usd, 2)))); end if;
  if e <> 0 then perform demo_feed.je(v_today - 2, case when e > 0 then 'Döviz satışı · ' else 'Döviz alımı · ' end || replace(to_char(abs(e), 'FM999,999,990'), ',', '.') || ' EUR', jsonb_build_array(jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till('EUR')), 'amount', -round(e * r_eur, 2), 'currency', 'EUR', 'rate', r_eur, 'fc', abs(e)), jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till('TRY')), 'amount', round(e * r_eur, 2)))); end if;
  v := round((520e6 - demo_feed.bank('TRY', v_today)) / 1e7) * 1e7;
  if v <> 0 then perform demo_feed.je(v_today - 2, case when v > 0 then 'Banka kredisi kullanımı' else 'Banka kredisi erken geri ödeme' end, jsonb_build_array(jsonb_build_object('account', (select account_id from acc_cash_accounts where id = demo_feed.till('TRY')), 'amount', v), jsonb_build_object('code', '400', 'amount', -v))); end if;
end $$;

-- ───────────── 5. The weekly cash page: least amounts, what the banks show, lines that no record knows ─────────────
do $$
declare v_org uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_today date := least((now() at time zone 'Europe/Istanbul')::date, date '2026-12-24');
begin
  if exists (select 1 from fin_cash_counts where org_id = v_org) then return; end if;
  insert into fin_cash_floors(org_id, currency, amount) values (v_org, 'TRY', 150000000), (v_org, 'USD', 4000000), (v_org, 'EUR', 2500000) on conflict do nothing;
  insert into fin_cash_counts(org_id, cash_account_id, on_date, amount, created_by, created_at) select v_org, c.id, v_today, round(demo_feed.bank(c.currency, v_today), 2) + case c.currency when 'TRY' then 1164000 else 0 end, demo_feed.who('MI-02'), v_today + time '08:30' from acc_cash_accounts c where c.org_id = v_org and c.kind = 'bank' and c.is_active on conflict do nothing;
  insert into fin_cash_lines(org_id, name, currency, amount, first_on, every, until, sure, created_by, created_at) values
    (v_org, 'Demo Banka kredisi taksiti', 'TRY', -46500000, date '2027-01-15', 'month', date '2028-12-15', 'known', demo_feed.who('MI-MD'), v_today - 6 + time '11:00'),
    (v_org, 'Merkez ofis kirası', 'TRY', -1450000, date '2027-01-04', 'month', date '2027-12-04', 'known', demo_feed.who('MI-02'), v_today - 6 + time '11:05'),
    (v_org, 'Araç ve makine sigortaları yenileme', 'TRY', -9200000, date '2027-02-10', 'once', null, 'likely', demo_feed.who('MI-02'), v_today - 5 + time '09:20'),
    (v_org, 'Tuzla arsası satış kaporası', 'TRY', 35000000, date '2027-02-24', 'once', null, 'estimate', demo_feed.who('GMY-MAL'), v_today - 2 + time '16:40');
end $$;
select (select count(*) from fin_cheques) as cheques, (select count(*) from acc_tax_items) as taxes, (select count(*) from edoc_inbox) as inbox, (select round(demo_feed.bank('TRY', date '2026-12-24') / 1e6, 1)) as try_m, (select round(demo_feed.bank('USD', date '2026-12-24') / 1e6, 1)) as usd_m, (select round(demo_feed.bank('EUR', date '2026-12-24') / 1e6, 1)) as eur_m;
