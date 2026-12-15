-- 0103: the same view, but the order columns are part of the grouping, so a filter such as
-- `po_id in (...)` is applied before the stock movements are summed instead of after.
create or replace view public.inventory_summary with (security_invoker = true) as
select i.id, i.inv_no, i.po_id, i.po_line_id, i.description, i.qty, i.unit,
  coalesce(sum(m.qty) filter (where m.doc_type = 'receipt'), 0::numeric) as received,
  - coalesce(sum(m.qty) filter (where m.doc_type = 'withdrawal'), 0::numeric) as withdrawn,
  - coalesce(sum(m.qty) filter (where m.doc_type = 'debit'), 0::numeric) as debited,
  coalesce(sum(m.qty) filter (where m.doc_type = 'return'), 0::numeric) as returned,
  - coalesce(sum(m.qty) filter (where m.doc_type = 'vendor_return'), 0::numeric) as vendor_returned,
  coalesce(sum(m.qty), 0::numeric) as in_stock
from public.inventory_items i
left join (
  select sm.inventory_item_id, sm.qty, sd.doc_type
  from public.stock_moves sm join public.stock_docs sd on sd.id = sm.doc_id
  where public.stock_doc_final(sd.doc_type, sd.status)
) m on m.inventory_item_id = i.id
group by i.id, i.po_id, i.po_line_id, i.inv_no, i.description, i.qty, i.unit;

insert into ops.schema_versions(version) values ('0103_inventory_summary_speed') on conflict do nothing;
