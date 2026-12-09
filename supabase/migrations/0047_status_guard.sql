-- 0047: an order or request becomes "approved" only through its approval steps.
-- Before this, anyone with the "change" right could write status = 'approved' straight onto the record.
-- Legitimate paths: the last waiting step is approved (status was 'waiting'), or the chain has only the
-- preparer's own step (status was 'draft'). Imports and seeds run without a user and are not checked.

create or replace function public.proc_guard_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; bad int; col text := case tg_table_name when 'po' then 'po_id' else 'mr_id' end;
begin
  if auth.uid() is null or current_setting('role') <> 'authenticated' then return new; end if;
  if new.status = 'approved' and old.status is distinct from 'approved' then
    execute format('select count(*), count(*) filter (where decision <> ''approved'') from public.%I where %I = $1', tg_table_name || '_approvals', col)
      into n, bad using new.id;
    if n = 0 or bad > 0 or not (old.status = 'waiting' or (old.status = 'draft' and n = 1)) then
      raise exception 'Onay adımları tamamlanmadan durum "onaylı" yapılamaz.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists zz_status_guard on public.po;
drop trigger if exists zz_status_guard on public.mr;
create trigger zz_status_guard before update of status on public.po for each row execute function public.proc_guard_status();
create trigger zz_status_guard before update of status on public.mr for each row execute function public.proc_guard_status();
