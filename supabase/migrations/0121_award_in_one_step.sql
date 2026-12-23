-- 0121: the award of an RFQ is saved in one step. Before, the old award was deleted first and the new one written after;
-- when a rule refused the new one (declaration missing, open question, sealed bid) the old award was already gone.
-- Runs with the caller's own rights: row security and every award guard still decide. Lines of a vendor with a live order stay.
create or replace function public.rfq_save_awards(p_rfq uuid, p_rows jsonb) returns integer
language plpgsql security invoker set search_path = public as $$
declare v_new int; v_all int;
begin
  if not exists (select 1 from rfq where id = p_rfq) then raise exception 'RFQ not found' using errcode = 'P0002'; end if;
  delete from rfq_awards a using rfq_lines l where l.id = a.rfq_line_id and l.rfq_id = p_rfq and rfq_live_po(p_rfq, a.vendor_id) is null;
  insert into rfq_awards(rfq_line_id, vendor_id, qty)
    select l.id, r.vendor_id, r.qty from jsonb_to_recordset(coalesce(p_rows, '[]')) as r(rfq_line_id uuid, vendor_id uuid, qty numeric)
      join rfq_lines l on l.id = r.rfq_line_id and l.rfq_id = p_rfq;
  get diagnostics v_new = row_count;
  if v_new <> jsonb_array_length(coalesce(p_rows, '[]')) then raise exception 'An item does not belong to this RFQ' using errcode = '22023'; end if;
  select count(*) into v_all from rfq_awards a join rfq_lines l on l.id = a.rfq_line_id where l.rfq_id = p_rfq;
  update rfq set status = case when v_all > 0 then 'awarded' else 'open' end where id = p_rfq;
  if not found then raise exception 'You may not award this RFQ' using errcode = '42501'; end if;
  return v_new;
end $$;
revoke all on function public.rfq_save_awards(uuid, jsonb) from public, anon;
grant execute on function public.rfq_save_awards(uuid, jsonb) to authenticated;

insert into ops.schema_versions(version) values ('0121_award_in_one_step') on conflict do nothing;
