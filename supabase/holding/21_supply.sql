-- Ankatepe demo · supply 21: goods receipts, issues, transfers, returns, QC holds, UOS&D, invoices, payments.
begin;
create function pg_temp.did(k text) returns uuid language sql immutable as $$ select ('d'||substr(md5('ah-sup:'||k),2))::uuid $$;
create function pg_temp.h(k text) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,7))::bit(28)::int $$;
create temp table _o on commit drop as select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid org, 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid adm, date '2026-12-14' today;
-- my orders with vendor number, original committed date and simulated actual delivery date rd
create temp table _po on commit drop as
select x.*, due+case when (v*7)%10<4 then -(pg_temp.h(v||':'||seq||':'||job_no)%6) when (v*7)%10<8 then pg_temp.h(v||':'||seq||':'||job_no)%14-4 else pg_temp.h(v||':'||seq||':'||job_no)%38-3 end rd
from (select po.id, po.project_id, po.vendor_id, po.number, po.job_no, po.seq, po.currency, po.status, po.title, po.created_at::date pod, right(po.vendor_id::text,12)::int v, right(po.project_id::text,2)::int p,
  coalesce((select (r.snapshot->'po'->>'delivery_date')::date from po_revisions r where r.po_id=po.id and r.rev=0), po.delivery_date) due
  from po where po.vendor_id::text like 'd0000000-%') x;
insert into locations(id,org_id,warehouse_id,code)
select pg_temp.did('loc:'||p||':'||n), o.org, ('c0000000-0000-4000-8000-'||lpad(p::text,12,'0'))::uuid, 'A-0'||n from _o o, generate_series(1,11) p cross join generate_series(1,6) n on conflict do nothing;
create temp table _l on commit drop as
select po.id po_id, po.p, po.project_id, po.vendor_id, po.number, po.job_no, po.seq, po.v, po.rd, po.status, l.id lid, l.item_no i, l.qty, l.unit_price, l.vat_pct, l.description, l.wps_code, ii.id item,
  ('c0000000-0000-4000-8000-'||lpad(po.p::text,12,'0'))::uuid wh, pg_temp.did('loc:'||po.p||':'||(1+(po.seq+l.item_no::int)%6)) loc,
  case when po.status<>'closed' and pg_temp.h(l.id::text)%9=0 then greatest(1,floor(l.qty*0.6)) else l.qty end q,
  case when (((po.v*7)%10>=8 and pg_temp.h('r'||l.id)%6=0) or pg_temp.h('r'||l.id)%60=0) and l.qty>=10 then floor(l.qty*0.1) else 0 end rej
from _po po join po_lines l on l.po_id=po.id join inventory_items ii on ii.po_line_id=l.id, _o o
where po.status in ('approved','closed') and po.rd<o.today;
insert into stock_docs(id,org_id,doc_type,number,project_id,warehouse_id,vendor_id,doc_date,received_by,invoice_no,delivery_note_no,truck_no,notes,pallets,gate_arrived_at,gate_entered_at,free_minutes,status,created_by,created_at)
select distinct pg_temp.did('grn:'||po_id), o.org, 'receipt', 'MRR-'||job_no||'-'||lpad(seq::text,5,'0'), project_id, wh, vendor_id, rd, 'Ambar sorumlusu', 'FT-'||number, 'IRS-'||job_no||'-'||seq, 'DEMO-'||(100+seq), 'Sevk irsaliyesi ile teslim alındı',
  2+seq%20, rd + time '08:00' + (seq%300)*interval '1 minute', rd + time '08:00' + (seq%300+20+seq%170)*interval '1 minute', 120, 'approved', o.adm, rd::timestamptz from _o o, _l on conflict do nothing;
insert into stock_moves(id,org_id,doc_id,inventory_item_id,warehouse_id,location_id,qty,expiry_date,notes,created_at)
select pg_temp.did('mv:'||lid), o.org, pg_temp.did('grn:'||po_id), item, wh, loc, q, case when description like '%çimento%' or description like '%katkı%' then rd+180 end, case when q<qty then 'Kısmi teslimat' else 'Tam teslimat' end, rd::timestamptz from _o o, _l on conflict do nothing;
insert into stock_doc_approvals(id,org_id,doc_id,step,role_name,approver,decision,decided_at,remarks)
select pg_temp.did('grna:'||d.po_id||':'||a.s), o.org, pg_temp.did('grn:'||d.po_id), a.s, a.r, o.adm, 'approved', d.rd, 'Uygun'
from _o o, (select distinct po_id, rd from _l) d cross join (values (0,'originator'),(1,'warehouse_manager'),(2,'buyer'),(3,'qc_manager')) a(s,r) on conflict do nothing;
-- QC holds on fresh receipts (today's open quality work)
insert into wh_qc_holds(id,org_id,receipt_move_id,doc_id,inventory_item_id,warehouse_id,qty,held_at,inspection_ref,notes,created_by)
select pg_temp.did('qch:'||lid), o.org, pg_temp.did('mv:'||lid), pg_temp.did('grn:'||po_id), item, wh, q, rd, 'MIR-'||job_no||'-'||seq, 'Sertifika ve numune sonucu bekleniyor', o.adm
from _o o, _l where i=1 and rd>o.today-20 on conflict do nothing;
-- movements out: two issues, occasional transfer / site return / vendor return of rejected goods
create temp table _m on commit drop as
select 'wd1' x, 'withdrawal' t, l.*, l.rd+3 dd, -floor((q-rej)*0.45) mq from _l l, _o o where l.rd+3<o.today and not (i=1 and rd>o.today-20)
union all select 'wd2','withdrawal', l.*, l.rd+18, -floor((q-rej)*case when status='closed' then 0.52 else 0.30 end) from _l l, _o o where l.rd+18<o.today
union all select 'trf','transfer', l.*, l.rd+25, -floor(q*0.03) from _l l, _o o where l.rd+25<o.today and seq%30=0 and i=2
union all select 'ret','return', l.*, l.rd+30, floor(q*0.04) from _l l, _o o where l.rd+30<o.today and seq%25=0 and i=1
union all select 'vr','vendor_return', l.*, l.rd+2, -rej from _l l, _o o where rej>0 and l.rd+2<o.today;
delete from _m where mq=0;
insert into stock_docs(id,org_id,doc_type,number,project_id,warehouse_id,to_warehouse_id,vendor_id,doc_date,requested_by,issued_by,received_by,returned_by,transferred_by,work_order,equipment_code,notes,status,created_by,created_at)
select distinct pg_temp.did(x||':'||po_id), o.org, t, upper(x)||'-'||job_no||'-'||lpad(seq::text,5,'0'), project_id, wh, case when t='transfer' then ('c0000000-0000-4000-8000-'||lpad((p%8+1)::text,12,'0'))::uuid end,
  case when t='vendor_return' then vendor_id end, dd, 'Saha ekibi '||(1+seq%6), 'Ambar sorumlusu', case when t='withdrawal' then 'Formen '||(1+seq%9) end, case when t='return' then 'Saha ekibi' end, case when t='transfer' then 'Ambar sorumlusu' end,
  'WO-'||job_no||'-'||wps_code, 'EQ-'||(1+seq%12), case t when 'vendor_return' then 'Hasarlı / reddedilen malzeme iadesi' else 'İş programı imalatı' end, 'approved', o.adm, dd::timestamptz from _o o, _m on conflict do nothing;
insert into stock_moves(id,org_id,doc_id,inventory_item_id,warehouse_id,location_id,qty,ref_move_id,section,notes,created_at)
select pg_temp.did('omv:'||x||':'||lid), o.org, pg_temp.did(x||':'||po_id), item, wh, loc, mq, pg_temp.did('mv:'||lid), 'Blok '||(1+seq%5), wps_code, dd::timestamptz from _o o, _m on conflict do nothing;
insert into stock_moves(id,org_id,doc_id,inventory_item_id,warehouse_id,qty,notes,created_at)
select pg_temp.did('imv:'||lid), o.org, pg_temp.did(x||':'||po_id), item, ('c0000000-0000-4000-8000-'||lpad((p%8+1)::text,12,'0'))::uuid, -mq, 'Transfer girişi', dd::timestamptz from _o o, _m where t='transfer' on conflict do nothing;
insert into uosd(id,org_id,number,receipt_id,opened_by,opening_date,status,notes)
select distinct pg_temp.did('uosd:'||po_id), o.org, 'UOSD-'||job_no||'-'||lpad(seq::text,5,'0'), pg_temp.did('grn:'||po_id), 'Ambar sorumlusu', rd, case when rd<o.today-45 then 'closed' else 'open' end, 'Teslimatta hasar / eksik tespiti'
from _o o, _l where rej>0 or q<qty on conflict do nothing;
insert into uosd_items(id,org_id,uosd_id,inventory_item_id,receipt_move_id,uosd_type,qty,notes)
select pg_temp.did('uosdi:'||lid), o.org, pg_temp.did('uosd:'||po_id), item, pg_temp.did('mv:'||lid), case when rej=0 then 'short' when seq%3=0 then 'unsatisfactory' else 'damaged' end, case when rej>0 then rej else qty-q end,
  case when rej=0 then 'Eksik miktar, bakiye bekleniyor' else 'Hasarlı / şartname dışı, iade edildi' end from _o o, _l where rej>0 or q<qty on conflict do nothing;
-- supplier invoices for accepted quantities
create temp table _inv on commit drop as
select po_id, project_id, vendor_id, number, seq, rd, sum(round((q-rej)*unit_price,2)) net, sum(round((q-rej)*unit_price*vat_pct/100,2)) vat,
  least(rd+3, date '2026-12-14') dt from _l group by 1,2,3,4,5,6;
insert into invoices(id,org_id,project_id,vendor_id,po_id,invoice_no,invoice_date,due_date,currency,net_amount,vat_amount,status,paid_date,notes,created_by,created_at)
select pg_temp.did('inv:'||i.po_id), o.org, i.project_id, i.vendor_id, i.po_id, 'FT-'||i.number, dt, dt+45, po.currency, net, vat,
  case when dt>o.today-10 then 'received' when i.seq%40=7 then 'exception' else 'approved' end,
  null, 'Mal kabul ile eşleştirildi', o.adm, dt::timestamptz
from _o o, _inv i join _po po on po.id=i.po_id on conflict do nothing;
insert into invoice_lines(id,org_id,invoice_id,po_line_id,description,qty,unit_price,cost_code,wps_code)
select pg_temp.did('invl:'||lid), o.org, pg_temp.did('inv:'||po_id), lid, description, q-rej, unit_price, wps_code, wps_code from _o o, _l on conflict do nothing;
insert into fin_payments(id,org_id,invoice_id,paid_on,amount,note)
select pg_temp.did('fp:'||i.po_id), o.org, v.id, v.due_date, v.net_amount+v.vat_amount, 'Banka havalesi' from _o o, _inv i join invoices v on v.id=pg_temp.did('inv:'||i.po_id) where v.status='approved' and v.due_date<o.today on conflict do nothing;
select (select count(*) from _l) lines, (select count(*) from _inv) inv, (select count(*) from _m) outm, pg_size_pretty(pg_database_size(current_database())) sz;
commit;
