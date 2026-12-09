-- 0046: a goods receipt that has gone to approval (or is approved) keeps its lines.
-- Until now anyone with the warehouse "change" right could edit or delete the lines of an
-- approved receipt, which silently changes stock. A refused receipt returns to draft, so the
-- warehouse can still correct it; the transfer wizard and imports are not receipts or run without a user.

create or replace function public.wh_receipt_lines_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_doc uuid := case when tg_op = 'DELETE' then old.doc_id else new.doc_id end; v_old uuid := case when tg_op = 'UPDATE' then old.doc_id else null end; d record;
begin
  if auth.uid() is null then return case when tg_op = 'DELETE' then old else new end; end if;
  for d in select doc_type, status, number, created_at from stock_docs where id in (v_doc, coalesce(v_old, v_doc)) loop
    -- a receipt created in this very transaction (sample data, imports) is not locked yet
    if d.doc_type = 'receipt' and d.status in ('waiting', 'approved') and d.created_at < now() then
      raise exception 'Onaya çıkmış / onaylı giriş belgesinin (%) kalemleri değiştirilemez.', d.number using errcode = '42501';
    end if;
  end loop;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists zz_receipt_lock on public.stock_moves;
create trigger zz_receipt_lock before insert or update or delete on public.stock_moves for each row execute function public.wh_receipt_lines_lock();
