-- Ankatepe Holding demo (fictitious): VAT on client invoices is computed after the advance recovery, like
-- acc_invoice_from_billing does. The demo invoices had VAT on the full amount. Each one is corrected the accounting way:
-- collection cancelled, invoice cancelled, a correct invoice issued and collected again. Reversals carry the original
-- dates, so monthly reports stay right. Idempotent (cancelled and already correct invoices are skipped), no DELETE.
begin;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('9'||substr(md5('ah51:'||k),2))::uuid $$;
do $$
declare
  s record; r record; new_id uuid; vat numeric; recv numeric; left_ numeric; amt numeric;
  why constant text := 'KDV matrahı düzeltmesi: avans mahsubu düşülmeden hesaplanmıştı';
begin
  for s in
    select i.* from acc_sales_invoices i join projects p on p.id = i.project_id and p.job_no between '20001' and '20012'
    where i.status in ('issued','paid') and i.advance_recovery > 0 and i.vat_withheld = 0
      and abs(i.vat_amount - round((i.net_amount - i.advance_recovery) * i.vat_pct / 100, 2)) > 0.01
    order by i.invoice_date, i.number
  loop
    vat := round((s.net_amount - s.advance_recovery) * s.vat_pct / 100, 2);
    new_id := pg_temp.i(s.id::text);
    create temp table old_receipts on commit drop as
      select * from acc_receipts where sales_invoice_id = s.id and status = 'posted';
    for r in select o.id, j.id journal, j.entry_date from old_receipts o
             join acc_journals j on j.source_table = 'acc_receipts' and j.source_id = o.id and j.kind = 'auto' and j.reversed_by is null
    loop perform acc__reverse(r.journal, r.entry_date, why); end loop;
    update acc_receipts set status = 'cancelled', cancel_reason = why where id in (select id from old_receipts);
    for r in select id journal, entry_date from acc_journals
             where source_table = 'acc_sales_invoices' and source_id = s.id and kind = 'auto' and reversed_by is null
    loop perform acc__reverse(r.journal, r.entry_date, why); end loop;
    update acc_sales_invoices set status = 'cancelled', cancel_reason = why where id = s.id;

    insert into acc_sales_invoices(id, org_id, party_id, project_id, billing_id, invoice_date, due_date, currency, description,
      net_amount, vat_pct, vat_amount, vat_withheld, withholding, retention, advance_recovery, other_deductions, status, created_by)
    values (new_id, s.org_id, s.party_id, s.project_id, s.billing_id, s.invoice_date, s.due_date, s.currency, s.description,
      s.net_amount, s.vat_pct, vat, 0, s.withholding, s.retention, s.advance_recovery, s.other_deductions, 'issued', s.created_by);
    select receivable into recv from acc_sales_invoices where id = new_id;
    left_ := recv;
    for r in select * from old_receipts order by received_on, number loop
      amt := least(r.amount, left_);
      if amt > 0 then
        insert into acc_receipts(id, org_id, kind, party_id, sales_invoice_id, cash_account_id, received_on, amount, currency, status, note, created_by)
        values (pg_temp.i(r.id::text), r.org_id, r.kind, r.party_id, new_id, r.cash_account_id, r.received_on, amt, r.currency, 'posted', r.note, r.created_by);
        left_ := left_ - amt;
      end if;
    end loop;
    update fin_client_billings set paid_amount = (select sum(amount) from acc_receipts where sales_invoice_id = new_id and status = 'posted')
      where id = s.billing_id and status = 'paid';
    drop table old_receipts;
  end loop;
end $$;
commit;
