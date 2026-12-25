-- Material (0167): goods that went back and their credit notes, one price request for several sites, our material at six subcontractors, concrete against the drawing, fuel norms and tanks.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Everything hangs on the orders, slips, pours and machines that are already there.
-- Run after supabase/demo_daily_feed.sql: returns, common requisitions and tank measurements come from its functions, which carry them on from tomorrow. Running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;

do $$
declare x record; r record; h record; f demo_feed.flow; d date; v uuid; v_net numeric; v_vat numeric; v_bill uuid; v_mrs uuid[]; v_docs uuid[] := '{}'; v_today date := core_today(); n int := 0; w uuid := pg_temp.w('INS-DP1'); a uuid := pg_temp.w('MI-01'); m uuid := pg_temp.w('MI-MD'); s uuid;
begin
  -- ── Goods that went back ──
  if not exists (select 1 from po_returns where org_id = pg_temp.o()) then
    for x in select * from (values
        ('20001', 'Çelik yangın kapısı', 4, date '2026-12-08', 'Kasa ölçüsü siparişten 4 cm dar', 'SA-01', 'late', null::text, 'Satış sorumlusu dekontu bu hafta kesecek'),
        ('20001', 'Fan coil cihazı', 3, date '2026-12-10', 'Fan motoru çalışmıyor', 'SA-02', 'approved', 'no', null),
        ('20002', 'İnvertör kaynak makinesi', 6, date '2026-12-04', 'Gövdesi çatlak geldi', 'SA-02', 'settled', 'no', null),
        ('20003', 'Kelebek vana DN100', 12, date '2026-12-07', 'Contası sızdırıyor', 'SA-03', 'credit', null, null),
        ('20004', 'Laminat iç kapı', 9, date '2026-12-02', 'Kaplaması kabarmış', 'SA-01', 'short', null, null),
        ('20005', 'Paraşüt tipi emniyet kemeri', 8, date '2026-12-14', 'Dikişi açık, kullanılamaz', 'SA-03', 'asked', 'yes', 'Aynı modelden sekiz yenisi yolda'),
        ('20006', 'Yangın dolabı', 7, date '2026-12-17', 'Kapağı ezik geldi', 'SA-02', 'new', null, null),
        ('20006', 'Avuç taşlama', 10, date '2026-12-21', 'Yanlış model gönderilmiş', 'SA-02', 'new', null, null)) t(job, item, qty, on_day, why, buyer, state, again, note) loop
      perform demo_feed.act_as(null);
      v := demo_feed.send_back(x.on_day, x.job, x.item, x.qty, x.why);
      if v is null then raise notice 'nothing to send back: % %', x.job, x.item; continue; end if;
      v_docs := v_docs || v;
      if x.state <> 'new' then
        perform demo_feed.act_as(pg_temp.w(x.buyer));
        perform po_return_save(v, jsonb_build_object('credit_by', x.on_day + 14, 'asked', true) || case x.again when 'yes' then jsonb_build_object('again', 'yes', 'again_by', x.on_day + 28) when 'no' then '{"again": "no"}' else '{}' end || jsonb_strip_nulls(jsonb_build_object('note', x.note)));
        if x.state = 'late' then perform po_return_save(v, '{"asked": true}'); end if;
        update po_returns set asked_on = case when x.state = 'late' then least(v_today, x.on_day + 15) else x.on_day + 1 end where doc_id = v;
        if x.state in ('approved', 'settled', 'credit', 'short') then
          select round(sum(i.over * i.price), 2) into v_net from po_return_items(v) i; select q.owed - v_net into v_vat from po_return_list(v) q;
          if x.state = 'short' then v_net := round(v_net * 0.94, 2); v_vat := round(v_vat * 0.94, 2); end if;
          perform demo_feed.act_as(a);
          s := po_return_credit(v, jsonb_build_object('no', 'ALC2026' || lpad((1840 + n * 173)::text, 6, '0'), 'on', x.on_day + 8, 'net', v_net, 'vat', v_vat)); n := n + 1;
          update invoices set created_at = x.on_day + 8 + time '11:20', received_at = x.on_day + 8 + time '11:20' where id = s;
          if x.state <> 'credit' then update invoices set status = 'approved', approved_at = x.on_day + 10 + time '09:10' where id = s; end if;
          if x.state = 'settled' then
            perform demo_feed.act_as(m);
            select y.id into v_bill from po_return_list(v) q join v_payables y on y.kind = 'invoice' and y.vendor_id = q.vendor_id and y.currency = q.currency and y.status = 'approved' and y.open_amount >= q.credit_left order by y.open_amount, y.id limit 1;
            perform po_return_settle(v, case when v_bill is null then 'refund' else 'payment' end, v_bill, x.on_day + 14);
          end if;
        end if;
      end if;
    end loop;
    -- goods that were never on an invoice, on orders that are still open: does the site want them once more?
    perform demo_feed.act_as(pg_temp.w('SA-MD')); n := 0;
    for r in select q.doc_id, q.on_day, count(*) over () as of_all from po_return_list() q where q.po_open and q.missing > 0 and q.again is null and not q.doc_id = any(v_docs) order by q.on_day, q.doc_id loop
      n := n + 1;
      continue when n > r.of_all - 2;                                                                       -- the last two wait for a decision
      perform po_return_save(r.doc_id, case when n % 4 = 0 then '{"again": "no", "note": "Depoda yeterli var, yenisi istenmedi"}' else jsonb_build_object('again', 'yes', 'again_by', case when n % 4 = 1 then greatest(r.on_day + 3, v_today - 5 - n) else v_today + 4 + n * 2 end) end);
      v_docs := v_docs || r.doc_id;
    end loop;
    perform demo_feed.act_as(null);
    update po_returns q set created_at = b.doc_date + 1 + time '08:40', updated_at = b.doc_date + 1 + time '08:40' from stock_docs b where b.id = q.doc_id and q.doc_id = any(v_docs);
    update vendor_claims c set created_at = b.doc_date + 1 + time '08:40' from stock_docs b where b.id = c.stock_doc_id and c.kind = 'return' and b.id = any(v_docs);
  end if;

  -- ── The same material for several sites ──
  if not exists (select 1 from demo_feed.flow where grp is not null) and not exists (select 1 from rfq where title like 'Ortak alım%') then
    for x in select * from (values (date '2026-12-02', 'TR', 1, 7), (date '2026-12-16', 'TR', 4, 13), (date '2026-12-17', 'IQ', 2, 13), (date '2026-12-21', 'TR', 5, 10)) t(on_day, land, theme, wait) loop
      v := demo_feed.common_need(x.on_day, x.land, x.theme, x.wait);
      select array_agg(q.mr_id) into v_mrs from demo_feed.flow q where q.mr_id in (select g.row_id from demo_feed.log g where g.table_name = 'mr' and g.run_day = x.on_day) and (q.grp = v);
      for d in select g::date from generate_series(x.on_day + 1, v_today, '1 day') g where extract(isodow from g) < 7 and not demo_feed.holiday(g::date) loop
        for r in select q.id from demo_feed.flow q where q.mr_id = any(v_mrs) and q.due <= d order by q.due, q.id loop
          select * into f from demo_feed.flow q where q.id = r.id and q.due <= d;                          -- one of them may have moved the others
          if found then perform demo_feed.advance(d, f); end if;
        end loop;
      end loop;
    end loop;
  end if;

  -- ── Our material at the subcontractors ──
  if not exists (select 1 from wh_handed where org_id = pg_temp.o()) then
    for x in select * from (values
        (1, '20001', 'M100', 'Galvaniz hava kanalı', array['Galvaniz hava kanalı'], 'M2', 'Montajı biten hava kanalı', 4::numeric, null, date '2026-10-01'),
        (2, '20002', 'M100', 'Galvaniz hava kanalı', array['Galvaniz hava kanalı'], 'M2', 'Montajı biten hava kanalı', 4, null, date '2026-11-01'),
        (3, '20006', 'M100', 'Galvaniz hava kanalı', array['Galvaniz hava kanalı'], 'M2', 'Montajı biten hava kanalı', 4, null, date '2026-09-15'),
        (4, '20003', 'CIV1', 'Nervürlü demir', array['B500C nervürlü demir Ø8-12', 'B500C nervürlü demir Ø14-32'], 'TON', 'Bağlanan donatı', 3, null, date '2026-10-10'),
        (5, '20005', 'CIV1', 'Nervürlü demir', array['B500C nervürlü demir Ø8-12', 'B500C nervürlü demir Ø14-32'], 'TON', 'Bağlanan donatı', 3, null, date '2026-09-01'),
        (6, '20004', 'M100', 'PPR boru DN40', array['PPR boru DN40'], 'M', 'Döşenen boru', 6, null, date '2026-09-01')) t(n, job, part, name, items, unit, work, waste, price, since) loop
      perform demo_feed.act_as(w);
      select o.id into s from po o where o.number = x.job || '-900-SC-' || x.part || '-00001' and o.org_id = pg_temp.o();
      continue when s is null;
      v := wh_handed_save(null, jsonb_build_object('po', s, 'name', x.name, 'items', (select jsonb_agg(z.id) from (select distinct on (i.description) i.id from inventory_items i where i.org_id = pg_temp.o() and i.description = any(x.items) order by i.description, i.id) z),
         'unit', x.unit, 'work', x.work, 'work_unit', x.unit, 'per_unit', 1, 'waste_pct', x.waste));
      update wh_handed set created_at = x.since + time '08:30', updated_at = x.since + time '08:30' where id = v;
      -- the slips name him; the newest of two sites still have to be named
      select array_agg(distinct b.id) into v_docs from stock_docs b join projects p on p.id = b.project_id and p.job_no = x.job join stock_moves q on q.doc_id = b.id join inventory_items i on i.id = q.inventory_item_id and i.description = any(x.items)
        where b.doc_type in ('withdrawal', 'return') and b.status = 'approved' and b.doc_date >= x.since and b.for_po is null and not (x.job in ('20003', '20004') and b.doc_date > date '2026-12-05');
      if v_docs is not null then perform wh_handed_name(v_docs, s); end if;
      -- counts: day, still at his place and scrap in per mille of what he got, missing in per mille
      for h in select * from (values (1, date '2026-12-05', 110, 13, -6, null, null), (2, date '2026-12-15', 100, 14, 57, null, null), (3, date '2026-10-20', 90, 12, -4, null, null), (3, date '2026-11-18', 70, 13, 32, 'charged', 'Birlikte sayıldı, fark hakedişinden düşülecek'),
          (4, date '2026-11-28', 150, 14, 4, 'accepted', 'Ölçüm payı içinde kaldı'), (5, date '2026-11-30', 60, 17, 16, 'accepted', 'Projede olmayan ek donatı bağlandı, ölçüsü tutanakta')) t(n, on_day, left_pm, scrap_pm, gap_pm, how, why) where t.n = x.n order by on_day loop
        select sum(case when q.back then -q.qty else q.qty end) into v_net from wh__handed_slips(pg_temp.o(), v) q where q.on_day <= h.on_day;
        continue when coalesce(v_net, 0) <= 0;
        n := case x.unit when 'TON' then 1 else 0 end;
        s := wh_handed_count(v, jsonb_build_object('on', h.on_day, 'left', round(v_net * h.left_pm / 1000, n), 'scrap', round(v_net * h.scrap_pm / 1000, n), 'with', 'Taşeronun saha şefi',
           'work', round((v_net - round(v_net * h.left_pm / 1000, n) - round(v_net * h.scrap_pm / 1000, n) - v_net * h.gap_pm / 1000) / (1 + x.waste / 100), n)));
        if h.how is not null and (select c.gap_qty > 0 from wh_handed_counts c where c.id = s) then
          if h.how = 'charged' then perform demo_feed.act_as(pg_temp.w('SA-MD')); end if;
          perform wh_handed_decide(s, h.how, h.why); perform demo_feed.act_as(w);
          update wh_handed_counts set decided_on = h.on_day + 3 where id = s;
          update vendor_claims c set created_at = h.on_day + 3 + time '10:15', due_date = h.on_day + 45 from wh_handed_counts z where z.id = s and c.id = z.claim_id;
        end if;
        update wh_handed_counts set created_at = h.on_day + time '13:40' where id = s;
      end loop;
    end loop;
    perform demo_feed.act_as(null);
  end if;

  -- ── Concrete against the drawing: the last ninety days ──
  if not exists (select 1 from concrete_orders where org_id = pg_temp.o() and drawing_m3 is not null) then
    -- now and then the last truck went back half full
    update concrete_orders set left_m3 = least(6, round(qty_delivered * 0.05, 1)) where org_id = pg_temp.o() and pour_date > v_today - 91 and qty_delivered > 40 and demo_feed.pct(id::text || 'kalan') < 3;
    update concrete_orders set drawing_m3 = demo_feed.form_m3(id, element, qty_delivered - coalesce(left_m3, 0)) where org_id = pg_temp.o() and pour_date > v_today - 91 and qty_delivered > 0 and not (pour_date > v_today - 6 and demo_feed.pct(id::text || 'çizim') < 60);
    for d in select g::date from generate_series(v_today - 30, v_today, '3 days') g loop perform demo_feed.pours(d); end loop;
    update concrete_orders set drawing_m3 = null where org_id = pg_temp.o() and pour_date > v_today - 6 and demo_feed.pct(id::text || 'çizim') < 60 and gap_why is null;
  end if;

  -- ── Fuel: norms, tank sizes, the first measurements ──
  if not exists (select 1 from eq_fuel_norms where org_id = pg_temp.o()) then
    insert into eq_fuel_norms(org_id, class_code, lh) select pg_temp.o(), c.code, y.lh from (values ('DOZ', 17), ('GRD', 15), ('LDR', 13), ('RLR', 13), ('MCR', 14), ('TRK', 13), ('GEN', 15), ('CMP', 13)) y(code, lh) join eq_classes c on c.code = y.code;
    update eq_assets e set tank_lt = y.lt from (values ('DOZ', 400), ('GRD', 300), ('LDR', 175), ('RLR', 220), ('MCR', 300), ('TRK', 300), ('GEN', 250), ('CMP', 185)) y(code, lt) where e.class_code = y.code and e.org_id = pg_temp.o() and e.tank_lt is null;
    for d in select g::date from generate_series(v_today - 14, v_today, '1 day') g loop perform demo_feed.dips(d); end loop;
    update eq_fuel_dips set created_at = on_day + time '06:50' where org_id = pg_temp.o();
  end if;
end $$;
commit;
