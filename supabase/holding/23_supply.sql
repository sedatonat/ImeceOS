-- Ankatepe demo · supply 23: ratings, min stock, counts, subcontractor moves, KPI snapshots.
begin;
create function pg_temp.did(k text) returns uuid language sql immutable as $$ select ('d'||substr(md5('ah-sup:'||k),2))::uuid $$;
create function pg_temp.h(k text) returns int language sql immutable as $$ select ('x'||substr(md5(k),1,7))::bit(28)::int $$;
create temp table _o on commit drop as select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid org, 'e646b180-f105-490f-95d4-8504ff78e46f'::uuid adm, date '2026-12-14' today;
create temp table _po on commit drop as
select x.*, due+case when (v*7)%10<4 then -(pg_temp.h(v||':'||seq||':'||job_no)%6) when (v*7)%10<8 then pg_temp.h(v||':'||seq||':'||job_no)%14-4 else pg_temp.h(v||':'||seq||':'||job_no)%38-3 end rd
from (select po.id, po.project_id, po.vendor_id, po.number, po.job_no, po.seq, po.currency, po.status, po.title, po.commodity, po.rfq_id, po.bidding_type, po.created_at::date pod, right(po.vendor_id::text,12)::int v, right(po.project_id::text,2)::int p, r.mr_id,
  coalesce((select (rv.snapshot->'po'->>'delivery_date')::date from po_revisions rv where rv.po_id=po.id and rv.rev=0), po.delivery_date) due
  from po left join rfq r on r.id=po.rfq_id where po.vendor_id::text like 'd0000000-%') x;

insert into vendor_ratings(id,org_id,vendor_id,user_id,score,comment,created_at)
select pg_temp.did('vr:'||id), o.org, vendor_id, o.adm, greatest(2,case when (v*7)%10<4 then 8 when (v*7)%10<8 then 6 else 4 end + seq%3 - case when rd>due+7 then 1 else 0 end), case when rd>due then 'Teslim gecikti' else 'Zamanında ve uygun teslim' end, rd+5
from _o o, _po po where status='closed' and seq%3=0 on conflict do nothing;
insert into vendor_period_ratings(id,org_id,vendor_id,period,criterion,score,comment,rated_by)
select pg_temp.did('vpr:'||v||':'||q||':'||cr), o.org, ('d0000000-0000-4000-8000-'||lpad(v::text,12,'0'))::uuid, '2026-Q'||q, cr, greatest(1,least(5,case when (v*7)%10<4 then 4 when (v*7)%10<8 then 3 else 2 end + (q+length(cr)+v)%2)), 'Dönem değerlendirmesi', o.adm
from _o o, generate_series(1,80) v cross join generate_series(1,4) q cross join unnest(array['hse','documents','service']) cr where (v-1)%5<4 on conflict do nothing;

insert into min_stock(id,org_id,warehouse_id,stock_code,description,unit,min_qty,reorder_qty,notes,lead_days,daily_usage,policy,cover_days,material_group,status,requested_by,approved_by,approved_at,ordering_cost,holding_pct,holding_cost)
select pg_temp.did('min:'||wh||':'||sc), o.org, wh, sc, max(description), max(unit), greatest(1,round(sum(q)*0.08)), greatest(1,round(sum(q)*0.15)), 'Ortalama tüketime göre', 10+pg_temp.h(sc)%30, greatest(1,round(sum(q)/300)), case when pg_temp.h(sc)%2=0 then 'cover' else 'fixed' end, 20, 'Sarf / imalat',
  case when pg_temp.h(wh||sc)%7=0 then 'draft' else 'approved' end, o.adm, case when pg_temp.h(wh||sc)%7<>0 then o.adm end, case when pg_temp.h(wh||sc)%7<>0 then o.today-30 end, 1500, 20, 25
from _o o, (select m.warehouse_id wh, l.stock_code sc, l.description, l.unit, m.qty q from stock_moves m join stock_docs d on d.id=m.doc_id and d.doc_type='receipt' join inventory_items i on i.id=m.inventory_item_id join po_lines l on l.id=i.po_line_id where i.vendor_id::text like 'd0000000-%') x
where pg_temp.h(sc)%3<>0 group by o.org,o.adm,o.today,wh,sc on conflict do nothing;
create temp table _bal on commit drop as
select m.warehouse_id wh, m.inventory_item_id item, max(m.location_id::text)::uuid loc, sum(m.qty) bal, pg_temp.h(m.inventory_item_id::text) hh from stock_moves m join inventory_items i on i.id=m.inventory_item_id where i.vendor_id::text like 'd0000000-%' group by 1,2 having sum(m.qty)>0;
insert into cycle_counts(id,org_id,warehouse_id,number,count_date,counted_by,status,created_by,submitted_by,approved_by,approved_at)
select pg_temp.did('cc:'||w.wh||':'||n), o.org, w.wh, 'CC-'||right(w.wh::text,2)||'-'||n, date '2026-07-01'+n*27, 'Ambar sayım ekibi', case when n<5 then 'closed' when n=5 then 'counted' else 'open' end, o.adm, case when n<6 then o.adm end, case when n<5 then o.adm end, case when n<5 then date '2026-07-02'+n*27 end
from _o o, (select distinct wh from _bal) w cross join generate_series(1,6) n on conflict do nothing;
insert into cycle_count_items(id,org_id,count_id,inventory_item_id,location_id,system_qty,counted_qty,location_ok,label_ok,notes)
select pg_temp.did('cci:'||b.item||':'||n), o.org, pg_temp.did('cc:'||b.wh||':'||n), b.item, b.loc, b.bal, case when n=6 then null when n=5 and b.hh%9=0 then greatest(b.bal-2,0) else b.bal end, case when n<6 then true end, case when n<6 then b.hh%11<>0 end, 'Döngüsel sayım'
from _o o, _bal b cross join generate_series(1,6) n where b.hh%6=n-1 and b.hh%2=0 on conflict do nothing;
insert into subcon_material_moves(id,org_id,project_id,number,move_date,vendor_id,direction,list_received,items,gate,plate,checked_by,notes,status)
select pg_temp.did('scm:'||p||':'||n), o.org, ('b0000000-0000-4000-8000-'||lpad(p::text,12,'0'))::uuid, 'SCM-AH-'||p||'-'||n, o.today-n*9-p, ('d0000000-0000-4000-8000-'||lpad((36+(p+n)%4)::text,12,'0'))::uuid, case when n%3=0 then 'out' else 'in' end, n>1,
  (array['İskele elemanları ve el aletleri','Kaynak makineleri ve kablo makaraları','Yalıtım malzemesi 40 rulo','Montaj ekipmanı ve sehpalar'])[1+(p+n)%4], 'Ana kapı', 'DEMO-'||(500+p*40+n), 'Güvenlik görevlisi', case when n=4 then 'Liste ile sayım uyuşmuyor' else 'Kontrol edildi' end, case when n=1 then 'expected' when n=4 then 'mismatch' else 'checked' end
from _o o, generate_series(1,11) p cross join generate_series(1,30) n where p not in (9,10) or n>25 on conflict do nothing;

-- monthly KPI snapshots computed from the loaded orders and receipts
create temp table _k on commit drop as
select po.project_id, to_char(po.rd,'YYYY-MM') per, count(*) n, count(*) filter (where po.rd<=po.due) otd, count(*) filter (where po.rd<=po.due and sm.qty>=l.qty) otif,
  count(*) filter (where po.rd<=po.due and sm.qty>=l.qty and u.id is null) perf
from _po po join po_lines l on l.po_id=po.id join stock_moves sm on sm.id=pg_temp.did('mv:'||l.id) left join uosd_items u on u.id=pg_temp.did('uosdi:'||l.id), _o o where po.rd<o.today group by 1,2
union all select project_id, to_char(pod,'YYYY-MM'), count(*), count(*) filter (where bidding_type in ('competitive','e_auction')), -1, -1 from _po where status in ('approved','closed') group by 1,2;
insert into kpi_snapshots(id,org_id,project_id,period,kpi_code,version,num_count,den_count,num_amount,den_amount,detail,frozen_by,frozen_at)
select pg_temp.did('kpi:'||k.project_id||':'||k.per||':'||x.code), o.org, k.project_id, k.per, x.code, 1, x.num, k.n, x.num, k.n, '[]'::jsonb, o.adm, (k.per||'-01')::date+interval '1 month 2 days'
from _o o, _k k cross join lateral (select * from (values ('OTD',k.otd),('OTIF',k.otif),('PERFECT',k.perf)) a(code,num) where k.otif>=0 union all select 'COMP', k.otd where k.otif<0) x where k.per<'2026-12' on conflict do nothing;
commit;

-- balance correction: site return for items that would otherwise show negative stock
begin;
create temp table _n on commit drop as select inventory_item_id item, warehouse_id wh, -sum(qty) q, row_number() over() rn from stock_moves where id::text like 'd%' group by 1,2 having sum(qty)<0;
insert into stock_docs(id,org_id,doc_type,number,project_id,warehouse_id,doc_date,returned_by,received_by,requested_by,issued_by,work_order,equipment_code,notes,status,created_by)
select ('d'||substr(md5('ah-fix:'||n.item),2))::uuid, i.org_id, 'return', 'RET-FIX-'||n.rn, i.project_id, n.wh, date '2026-12-14', 'Saha ekibi', 'Ambar sorumlusu', 'Saha ekibi', 'Ambar sorumlusu', 'WO-RET-'||n.rn, 'EQ-1', 'Kullanılmayan malzeme iadesi', 'approved', 'e646b180-f105-490f-95d4-8504ff78e46f' from _n n join inventory_items i on i.id=n.item on conflict do nothing;
insert into stock_moves(id,org_id,doc_id,inventory_item_id,warehouse_id,qty,notes)
select ('d'||substr(md5('ah-fixm:'||n.item),2))::uuid, i.org_id, ('d'||substr(md5('ah-fix:'||n.item),2))::uuid, n.item, n.wh, n.q, 'Saha iadesi' from _n n join inventory_items i on i.id=n.item on conflict do nothing;
commit;
