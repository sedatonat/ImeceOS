-- 0182: a stock code typed by hand has to be in the stock codes, which come only from malzemekodu.com.
-- Requisition and order lines were checked by their screens; reserves, minimum stock, warehouse items, agreements and rates were not.
-- Work of the database itself (no signed-in user) is not checked, nor a code that a requisition or an order of the company already carries.
create or replace function public.stock_code_known() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid := coalesce(new.org_id, current_org());
begin
  if auth.uid() is null or coalesce(new.stock_code, '') = '' then return new; end if;
  if tg_op = 'UPDATE' and new.stock_code is not distinct from old.stock_code then return new; end if;
  if exists (select 1 from stock_codes s where s.org_id = v_org and s.code = new.stock_code)
    or exists (select 1 from mr_lines l where l.org_id = v_org and l.stock_code = new.stock_code)
    or exists (select 1 from po_lines l where l.org_id = v_org and l.stock_code = new.stock_code) then return new; end if;
  raise exception '% is not in the stock codes. Add it in Master data > Stock codes first; its code comes from malzemekodu.com.', new.stock_code;
end $$;
revoke all on function public.stock_code_known() from public, anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['mr_lines', 'po_lines', 'rfq_lines', 'po_reserves', 'min_stock', 'inventory_items', 'wh_asks', 'ba_items', 'forward_rates'] loop
    execute format('drop trigger if exists b_stock_code_known on public.%I', t);
    execute format('create trigger b_stock_code_known before insert or update of stock_code on public.%I for each row execute function public.stock_code_known()', t);
  end loop;
end $$;

insert into ops.schema_versions(version) values ('0182_known_stock_codes') on conflict do nothing;
