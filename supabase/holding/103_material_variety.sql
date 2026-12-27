-- 103: requisitions of the demo play with thousands of materials instead of the same 80.
-- Until 2026-12-28 demo_feed.new_purchase copied the lines of an old requisition, so no new material ever appeared.
-- Now it writes 10 to 45 lines from demo_feed.mat, the materials the play may ask for. Quotes, order, shipment, receipt and
-- invoice carry the stock code of the requisition line, so they follow by themselves.
-- demo_feed.mat holds only codes that stand in stock_codes, approved (they come from malzemekodu.com one by one); while it has
-- fewer than 500 materials the play copies as before. A material the site has not asked for yet comes first, so that every
-- site works with thousands of codes. No line is worth more than about 900,000 TRY, so a requisition stays as large as before.
create table if not exists demo_feed.mat_group (
  c int primary key, label text not null, commodity text not null, category_code text not null, wps_code text not null, weight int not null);
insert into demo_feed.mat_group values
  (1,'Hafriyat ve Zemin','CIV1','CN01','02',3), (2,'Hazır Beton ve Çimento','CIV1','CN01','03.01',4), (3,'Demir Çelik','CIV1','RB01','03.02',8),
  (4,'Kalıp ve İskele','CIV1','FW01','03.02',5), (5,'Duvar ve Yalıtım','CIV1','CN01','05.02',6), (6,'İnce İşler','CIV1','CN01','04',8),
  (7,'Cephe ve Doğrama','CIV1','CN01','04',4), (8,'Boru, Vana ve Tesisat','M100','ME01','06.01',22), (9,'HVAC ve Mekanik Ekipman','M100','ME01','06.02',6),
  (10,'Kablo ve Pano','E100','EL01','07.01',16), (11,'Trafo ve Jeneratör','E100','EL01','07.01',1), (12,'Zayıf Akım','E100','EL01','07.02',5),
  (14,'İSG Ekipman','S100','PP01','01',4), (15,'Hırdavat ve El Aleti','GEN','HT01','01',10), (16,'Akaryakıt ve Sarf','GEN','HT01','02',3)
on conflict (c) do update set label = excluded.label, weight = excluded.weight;
create table if not exists demo_feed.mat (
  code text primary key references public.stock_codes(code) on update cascade on delete cascade,
  c int not null references demo_feed.mat_group(c), price_try numeric not null check (price_try > 0), qty_lo numeric not null, qty_hi numeric not null, used int not null default 0);
create index if not exists mat_turn on demo_feed.mat(c, used);
create table if not exists demo_feed.mat_site (project_id uuid not null, code text not null references demo_feed.mat(code) on update cascade on delete cascade, times int not null default 1, primary key (project_id, code));

create or replace function demo_feed.new_purchase(p_day date, p_project uuid) returns void
language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare t mr%rowtype; g demo_feed.mat_group; v_mr uuid; l record; i int := 0; k text; n int; v_rate numeric; v_cur text; v_many boolean;
begin
  v_many := (select count(*) >= 500 from (select 1 from demo_feed.mat limit 500) q);
  select m.* into t from mr m where m.project_id = p_project and m.status = 'approved'
     and not exists (select 1 from demo_feed.log y where y.row_id = m.id)
     and exists (select 1 from mr_lines x where x.mr_id = m.id and not coalesce(x.deleted, false) and x.qty > 0)
     -- several requisitions a day: not the same material twice on one day
     and (v_many or not exists (select 1 from mr c join demo_feed.log y on y.row_id = c.id and y.table_name = 'mr' and y.run_day = p_day where c.project_id = p_project and c.title = m.title))
   order by demo_feed.pct(m.id::text || p_day), m.id limit 1;
  if not found then return; end if;

  if v_many then
    -- how many this site has asked for today makes each requisition of the day a different one
    k := p_project::text || p_day || (select count(*) from demo_feed.log y where y.run_day = p_day and y.table_name = 'mr' and y.project_id = p_project);
    select y.* into g from demo_feed.mat_group y where exists (select 1 from demo_feed.mat m where m.c = y.c)
      order by -ln((('x' || substr(md5(k || y.c), 1, 7))::bit(28)::int + 1) / 268435457.0) / y.weight limit 1;
    v_cur := coalesce((select x.currency from mr_lines x where x.mr_id = t.id and x.currency is not null limit 1), 'TRY');
    v_rate := case v_cur when 'USD' then 40 when 'EUR' then 45 else 1 end;
    n := 10 + ('x' || substr(md5(k || 'n'), 1, 7))::bit(28)::int % 36;
  end if;
  v_mr := demo_feed.ins(p_day, p_project, 'mr', jsonb_build_object('project_id', p_project, 'org_id', t.org_id, 'division', t.division, 'mr_type', t.mr_type,
     'commodity', case when v_many then g.commodity else t.commodity end, 'category_code', case when v_many then g.category_code else t.category_code end,
     'title', t.title, 'wps_code', case when v_many then g.wps_code else t.wps_code end, 'budget_item', t.budget_item,
     'originator', t.originator, 'status', 'waiting', 'rev', 0, 'ros_date', p_day + 60, 'urgency', t.urgency));

  if v_many then
    for l in select m.code, m.price_try, m.qty_lo, m.qty_hi, s.description, coalesce(s.unit, 'EA') as unit from demo_feed.mat m join stock_codes s on s.code = m.code and s.status = 'approved'
                left join demo_feed.mat_site z on z.project_id = p_project and z.code = m.code
              where m.c = g.c order by coalesce(z.times, 0), md5(m.code || k) limit n loop
      i := i + 1;
      perform demo_feed.ins(p_day, p_project, 'mr_lines', jsonb_build_object('mr_id', v_mr, 'org_id', t.org_id, 'item_no', i, 'rev', 0, 'description', l.description,
         'qty', greatest(1, round(least(l.qty_lo + (l.qty_hi - l.qty_lo) * demo_feed.pct(v_mr::text || i) / 100.0, (100000 + 8000 * demo_feed.pct(v_mr::text || i || 'worth')) / l.price_try))), 'unit', l.unit, 'material_type', 'material',
         'stock_code', l.code, 'cost_code', g.wps_code, 'wps_code', g.wps_code,
         'drawing_no', case when demo_feed.pct(v_mr::text || i || 'drawing') < 60 then demo_feed.drawing_for(p_project, v_mr::text || i) end,
         'est_unit_price', round(l.price_try / v_rate, 2), 'currency', v_cur, 'ros_date', p_day + 60));
      update demo_feed.mat set used = used + 1 where code = l.code;
      insert into demo_feed.mat_site values (p_project, l.code) on conflict (project_id, code) do update set times = demo_feed.mat_site.times + 1;
      if i = 1 then update mr set title = g.label || ' talebi · ' || left(l.description, 80) where id = v_mr; end if;
    end loop;
  else
    for l in select * from mr_lines x where x.mr_id = t.id and not coalesce(x.deleted, false) and x.qty > 0 order by x.item_no limit 4 loop
      i := i + 1;
      perform demo_feed.ins(p_day, p_project, 'mr_lines', jsonb_build_object('mr_id', v_mr, 'org_id', l.org_id, 'item_no', i, 'rev', 0, 'description', l.description,
         'qty', greatest(1, round(l.qty * (50 + demo_feed.pct(v_mr::text || i)) / 100.0)), 'unit', l.unit, 'material_type', l.material_type, 'item_code', l.item_code,
         'stock_code', l.stock_code, 'cost_code', l.cost_code, 'wps_code', coalesce(l.wps_code, t.wps_code), 'standard_ref', l.standard_ref,
         'drawing_no', case when demo_feed.pct(v_mr::text || i || 'drawing') < 60 then demo_feed.drawing_for(p_project, v_mr::text || i) end,
         'est_unit_price', coalesce(l.est_unit_price, (select p.unit_price from po_lines p where p.mr_line_id = l.id limit 1), 100),
         'currency', coalesce(l.currency, 'TRY'), 'ros_date', p_day + 60));
    end loop;
  end if;
  perform demo_feed.approvals('mr_approvals', 'mr_id', v_mr, t.org_id, array['originator', 'cost_control', 'budget_owner', 'materials_manager']);
  insert into demo_feed.flow(project_id, kind, stage, due, mr_id) values (p_project, 'buy', 'mr_approval', p_day + 1 + demo_feed.pct(v_mr::text || 'a') % 2, v_mr);
end $function$;
