-- 0102: warehouse transfers are saved in one transaction. A refused line now leaves nothing behind.
-- Security invoker: row level security and the stock guards apply exactly as before.

-- One transfer line: out of the source warehouse and into the destination, both or neither.
create or replace function public.transfer_line(p_doc uuid, p_line jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  d stock_docs%rowtype;
  v_out uuid;
  v_item uuid := (p_line->>'item')::uuid;
  v_qty numeric := (p_line->>'qty')::numeric;
begin
  select * into d from stock_docs where id = p_doc and doc_type = 'transfer';
  if not found then raise exception 'TRANSFER: Transfer document not found.'; end if;
  if v_qty is null or v_qty <= 0 then raise exception 'TRANSFER: Enter a quantity.'; end if;
  insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, serial_no, section, expiry_date, notes)
  values (d.id, v_item, d.warehouse_id, nullif(p_line->>'location', '')::uuid, -v_qty, p_line->>'serial_no', p_line->>'section', (p_line->>'expiry_date')::date, p_line->>'notes')
  returning id into v_out;
  insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, ref_move_id, serial_no, section, expiry_date, notes)
  values (d.id, v_item, d.to_warehouse_id, nullif(p_line->>'to_location', '')::uuid, v_qty, v_out, p_line->>'serial_no', p_line->>'section', (p_line->>'expiry_date')::date, p_line->>'notes');
end $$;

-- The wizard: document and all lines together.
create or replace function public.complete_transfer(p_doc jsonb, p_lines jsonb) returns table(id uuid, number text)
language plpgsql security invoker set search_path = public as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_number text;
  v_line jsonb;
begin
  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then raise exception 'TRANSFER: Select at least one line with a quantity.'; end if;
  insert into stock_docs(doc_type, number, warehouse_id, to_warehouse_id, transferred_by, notes, pallets, status)
  values ('transfer', 'TR-' || lpad(((select count(*) from stock_docs s where s.doc_type = 'transfer') + 1)::text, 5, '0'),
    (p_doc->>'from')::uuid, (p_doc->>'to')::uuid, p_doc->>'by', p_doc->>'notes', greatest(coalesce((p_doc->>'pallets')::int, 1), 1), 'approved')
  returning stock_docs.id, stock_docs.number into v_id, v_number;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    perform transfer_line(v_id, v_line);
  end loop;
  return query select v_id, v_number;
end $$;

revoke all on function public.transfer_line(uuid, jsonb), public.complete_transfer(jsonb, jsonb) from public, anon;
grant execute on function public.transfer_line(uuid, jsonb), public.complete_transfer(jsonb, jsonb) to authenticated;

insert into ops.schema_versions(version) values ('0102_atomic_transfer') on conflict do nothing;
