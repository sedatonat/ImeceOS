-- 0112: warehouse issues and MR / PO types connect to the Equipment module.
-- The work order code on an issue / custody document is an Equipment work order (eq_work_orders.number).
-- The "integration" flag on MR / PO types means: documents of this type are followed under Equipment.

alter table public.stock_docs rename column external_wo_code to eq_wo_number;
alter view public.v_stock_doc_list rename column external_wo_code to eq_wo_number;
alter view public.v_stock_move_list rename column external_wo_code to eq_wo_number;
alter table public.mr_types rename column has_external_integration to has_equipment_link;
alter table public.po_types rename column has_external_integration to has_equipment_link;

create index stock_docs_eq_wo on public.stock_docs(eq_wo_number) where eq_wo_number is not null;

-- The work order must exist in the same organisation; its asset fills an empty equipment code.
create or replace function public.stock_doc_eq_wo() returns trigger
language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if nullif(trim(new.eq_wo_number), '') is null then new.eq_wo_number := null; return new; end if;
  select a.code into code from eq_work_orders w join eq_assets a on a.id = w.asset_id
    where w.number = new.eq_wo_number and w.org_id = new.org_id;
  if not found then raise exception 'Equipment work order not found.'; end if;
  if nullif(trim(new.equipment_code), '') is null then new.equipment_code := code; end if;
  return new;
end $$;
create trigger stock_doc_eq_wo before insert or update of eq_wo_number on public.stock_docs
  for each row execute function public.stock_doc_eq_wo();

insert into ops.schema_versions(version) values ('0112_equipment_links') on conflict do nothing;
