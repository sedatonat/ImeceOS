-- SOPS008XA · Kurul 46 · Maliyet & Finans demo verisi (proje 10001). Önce 0030_finance.sql + 0031_finance_options.sql + 0032_finance_vat_fx.sql, sonra seed_demo.sql uygulanmış olmalı.
-- Tekrar çalıştırılabilir: projenin fin_ kayıtlarını silip yeniden yazar. Firma adları kurgusaldır.
insert into public.wps_nodes(code, name, parent_code) values ('99', 'Yedek akçe (contingency)', null) on conflict (code) do nothing;

do $$
declare
  pj uuid; po2 uuid; po1 uuid; k uuid; ce1 uuid; ce2 uuid; ce3 uuid; ce4 uuid; co uuid; b uuid; i int; m text;
  s01 uuid; s0301 uuid; s0302 uuid; s0502 uuid; s0601 uuid; s0602 uuid; s0701 uuid; s0702 uuid;
  mo text := to_char(current_date, 'YYYY-MM');
begin
  select id into pj from projects where job_no = '10001';
  if pj is null then raise notice 'Proje 10001 yok; önce seed_demo.sql'; return; end if;
  select id into po1 from po where project_id = pj and title like 'Hazır beton%' limit 1;
  select id into po2 from po where project_id = pj and po_type = 'SC' limit 1;

  -- temizle
  delete from fin_periods where project_id = pj; delete from fin_cvr_adjustments where project_id = pj;
  delete from fin_forecast_snapshots where project_id = pj; delete from fin_forecast where project_id = pj;
  delete from fin_direct_costs where project_id = pj; delete from fin_commitment_cos where project_id = pj;
  delete from fin_prime_cos where project_id = pj; delete from fin_prime_contracts where project_id = pj;
  delete from fin_budget_changes where project_id = pj; delete from fin_change_events where project_id = pj;
  delete from fin_counters where project_id = pj; delete from fin_settings where project_id = pj;

  -- bütçe: maliyet türü + yedek akçe satırı, sonra kilit
  update budget_lines set cost_type = case when wps_code = '01' then 'OVH' when wps_code = '03.01' then 'MAT' else 'SUB' end where project_id = pj;
  delete from budget_lines where project_id = pj and wps_code = '99';
  insert into budget_lines(project_id, wps_code, cost_type, description, original_amount) values (pj, '99', 'OTH', 'Yedek akçe (%3)', 8400000);
  update po_lines set cost_type = 'MAT' where po_id = po1;
  insert into fin_settings(project_id, currency, budget_locked, locked_at, contingency_wps, client_name, retention_pct, advance_pct, vat_pct)
    values (pj, 'TRY', true, now() - interval '7 months', '99', 'Örnek Yatırım A.Ş.', 5, 10, 20);

  -- işveren sözleşmesi ve hakediş planı (SOV)
  insert into fin_prime_contracts(project_id, number, title, client_name, currency, retention_pct, advance_amount, vat_pct, payment_days, start_date, end_date)
    values (pj, 'PC-01', 'Karma kullanım binası anahtar teslim', 'Örnek Yatırım A.Ş.', 'TRY', 5, 32400000, 20, 45, (current_date - interval '8 months')::date, (current_date + interval '16 months')::date) returning id into k;
  insert into fin_prime_sov(contract_id, code, description, wps_code, amount, sort) values (k,'A.01','Şantiye kurulumu, genel giderler','01',22000000,1) returning id into s01;
  insert into fin_prime_sov(contract_id, code, description, wps_code, qty, unit, unit_price, amount, sort) values (k,'B.01','Temel ve bodrum betonarme','03.01',5400,'M3',9630,52002000,2) returning id into s0301;
  insert into fin_prime_sov(contract_id, code, description, wps_code, qty, unit, unit_price, amount, sort) values (k,'B.02','Betonarme karkas','03.02',11200,'M3',10000,112000000,3) returning id into s0302;
  insert into fin_prime_sov(contract_id, code, description, wps_code, qty, unit, unit_price, amount, sort) values (k,'C.01','Tuğla duvar','05.02',18500,'M2',892,16502000,4) returning id into s0502;
  insert into fin_prime_sov(contract_id, code, description, wps_code, amount, sort) values (k,'D.01','Sıhhi tesisat','06.01',36000000,5) returning id into s0601;
  insert into fin_prime_sov(contract_id, code, description, wps_code, amount, sort) values (k,'D.02','HVAC','06.02',44000000,6) returning id into s0602;
  insert into fin_prime_sov(contract_id, code, description, wps_code, amount, sort) values (k,'E.01','Kuvvetli akım','07.01',31000000,7) returning id into s0701;
  insert into fin_prime_sov(contract_id, code, description, wps_code, amount, sort) values (k,'E.02','Zayıf akım','07.02',10500000,8) returning id into s0702;

  -- değişiklik olayları
  insert into fin_change_events(project_id, number, title, origin, origin_ref, scope, ce_type, status, description, created_at)
    values (pj,'CE-0001','Bodrum perdelerinde ek su yalıtımı katmanı','CLIENT','ANA-SI-000004','out','owner_change','closed','İşveren talebiyle bitümlü membran üzerine ikinci kat',now() - interval '95 days') returning id into ce1;
  insert into fin_change_event_lines(event_id, wps_code, cost_type, description, rom_cost, rom_revenue) values (ce1,'03.01','MAT','İkinci kat membran + işçilik',1850000,2400000);
  insert into fin_change_events(project_id, number, title, origin, origin_ref, scope, ce_type, status, description, created_at)
    values (pj,'CE-0002','HVAC kanal güzergâhı değişikliği (kiriş çakışması)','RFI','ANA-RFI-000012','out','owner_change','open','RFI cevabıyla 3. ve 4. katta kanal güzergâhı değişti',now() - interval '20 days') returning id into ce2;
  insert into fin_change_event_lines(event_id, wps_code, cost_type, description, po_id, rom_cost, rom_revenue) values (ce2,'06.02','SUB','Ek kanal ve askı',po2,1200000,1550000);
  insert into fin_change_events(project_id, number, title, origin, origin_ref, scope, ce_type, status, description, created_at)
    values (pj,'CE-0003','Temel kazısında kaya çıktı','SITE',null,'in','contingency','closed','Zemin etüdünde öngörülmeyen kaya; kırıcı ve ek nakliye',now() - interval '150 days') returning id into ce3;
  insert into fin_change_event_lines(event_id, wps_code, cost_type, description, rom_cost) values (ce3,'03.01','EQP','Hidrolik kırıcı + ek nakliye',2100000);
  insert into fin_change_events(project_id, number, title, origin, origin_ref, scope, ce_type, status, created_at)
    values (pj,'CE-0004','Zayıf akım kablo tavası revizyonu','DESIGN','10001-ELE-DWG-0212','tbd','owner_change','open',now() - interval '4 days') returning id into ce4;
  insert into fin_change_event_lines(event_id, wps_code, cost_type, description, rom_cost, rom_revenue) values (ce4,'07.02','SUB','Tava genişletme',450000,0);

  -- işveren değişiklikleri (PCO)
  insert into fin_prime_cos(project_id, contract_id, event_id, number, title, status, submitted_at, approved_at, created_at)
    values (pj,k,ce1,'PCO-0001','Bodrum ek su yalıtımı','approved',now() - interval '80 days',now() - interval '60 days',now() - interval '85 days') returning id into co;
  insert into fin_prime_co_lines(co_id, wps_code, cost_type, description, revenue_amount, cost_amount) values (co,'03.01','MAT','İkinci kat membran',2400000,1850000);
  insert into fin_prime_sov(contract_id, co_id, code, description, wps_code, amount, sort) values (k,co,'PCO-0001.1','Bodrum ek su yalıtımı','03.01',2400000,1000);
  insert into fin_prime_cos(project_id, contract_id, event_id, number, title, status, submitted_at, created_at)
    values (pj,k,ce2,'PCO-0002','HVAC kanal güzergâhı değişikliği','submitted',now() - interval '10 days',now() - interval '15 days') returning id into co;
  insert into fin_prime_co_lines(co_id, wps_code, cost_type, description, revenue_amount, cost_amount) values (co,'06.02','SUB','Ek kanal ve askı',1550000,1200000);

  -- taahhüt değişiklikleri (CCO)
  if po2 is not null then
    insert into fin_commitment_cos(project_id, po_id, event_id, number, title, status, created_at) values (pj,po2,ce2,'CCO-0001','HVAC kanal güzergâhı (taşeron)','pending',now() - interval '12 days') returning id into co;
    insert into fin_commitment_co_lines(co_id, wps_code, cost_type, description, amount) values (co,'06.02','SUB','Ek kanal 620 m2 + askı',1200000);
    insert into fin_commitment_cos(project_id, po_id, number, title, status, approved_at, created_at) values (pj,po2,'CCO-0002','Ek pis su hattı (otopark)','approved',now() - interval '40 days',now() - interval '45 days') returning id into co;
    insert into fin_commitment_co_lines(co_id, wps_code, cost_type, description, amount) values (co,'06.01','SUB','Ø160 PVC 240 m',350000);
  end if;

  -- bütçe değişiklikleri (BCH)
  insert into fin_budget_changes(project_id, number, title, kind, reason, status, approved_at, created_at) values (pj,'BCH-0001','Tuğla duvar metrajı düştü, karkasa aktarım','transfer','Mimari revizyon C: iç bölmeler alçıpana döndü','approved',now() - interval '120 days',now() - interval '125 days') returning id into b;
  insert into fin_budget_change_lines(change_id, wps_code, cost_type, amount, note) values (b,'05.02','SUB',-1000000,'Kaynak'),(b,'03.02','SUB',1000000,'Hedef');
  insert into fin_budget_changes(project_id, number, title, kind, reason, event_id, status, approved_at, created_at) values (pj,'BCH-0002','CE-0003 · Temel kazısında kaya','contingency','Değişiklik olayı CE-0003',ce3,'approved',now() - interval '140 days',now() - interval '145 days') returning id into b;
  insert into fin_budget_change_lines(change_id, wps_code, cost_type, amount, note) values (b,'03.01','EQP',2100000,'Kırıcı + nakliye'),(b,'99',null,-2100000,'Yedek akçeden');
  insert into fin_budget_changes(project_id, number, title, kind, reason, status, created_at) values (pj,'BCH-0003','Kuvvetli akım pano revizyonu','contingency','Trafo merkezi yer değişikliği','pending',now() - interval '3 days') returning id into b;
  insert into fin_budget_change_lines(change_id, wps_code, cost_type, amount, note) values (b,'07.01','SUB',600000,'Ek pano'),(b,'99',null,-600000,'Yedek akçeden');

  -- işveren hakedişleri (IPA)
  insert into fin_client_billings(contract_id, period_no, period_end, status, retention_pct, advance_recovery, vat_pct, certified_amount, certified_at, due_date, paid_date, paid_amount)
    values (k,1,(date_trunc('month', current_date) - interval '2 months' - interval '1 day')::date,'paid',5,2200000,20,0,now() - interval '70 days',(date_trunc('month', current_date) - interval '1 month' + interval '14 days')::date,(date_trunc('month', current_date) - interval '1 month' + interval '16 days')::date,0) returning id into b;
  insert into fin_client_billing_lines(billing_id, sov_id, cum_pct) values (b,s01,15),(b,s0301,30),(b,s0302,0),(b,s0502,0),(b,s0601,0),(b,s0602,0),(b,s0701,0),(b,s0702,0);
  -- ödenecek tutarları hesapla: (dönem brüt − teminat − avans) + KDV(brüt − avans)
  update fin_client_billings set certified_amount = round((22000000*0.15 + 52002000*0.30) * 0.95 - 2200000 + (22000000*0.15 + 52002000*0.30 - 2200000) * 0.20), paid_amount = round((22000000*0.15 + 52002000*0.30) * 0.95 - 2200000 + (22000000*0.15 + 52002000*0.30 - 2200000) * 0.20) where id = b;
  insert into fin_client_billings(contract_id, period_no, period_end, status, retention_pct, advance_recovery, vat_pct, certified_at, due_date)
    values (k,2,(date_trunc('month', current_date) - interval '1 day')::date,'certified',5,3100000,20,now() - interval '6 days',(date_trunc('month', current_date) + interval '44 days')::date) returning id into b;
  insert into fin_client_billing_lines(billing_id, sov_id, cum_pct) values (b,s01,25),(b,s0301,45),(b,s0302,6),(b,s0502,0),(b,s0601,10),(b,s0602,8),(b,s0701,0),(b,s0702,0);
  update fin_client_billings set certified_amount = round(
      ((22000000*0.10 + 52002000*0.15 + 112000000*0.06 + 36000000*0.10 + 44000000*0.08) * 0.95) - 3100000
    + ((22000000*0.10 + 52002000*0.15 + 112000000*0.06 + 36000000*0.10 + 44000000*0.08) - 3100000) * 0.20) where id = b;
  insert into fin_client_billing_lines(billing_id, sov_id, cum_pct) select b, id, 0 from fin_prime_sov where contract_id = k and co_id is not null;
  insert into fin_client_billings(contract_id, period_no, period_end, status, retention_pct, advance_recovery, vat_pct)
    values (k,3,(date_trunc('month', current_date) + interval '1 month' - interval '1 day')::date,'draft',5,3600000,20) returning id into b;
  insert into fin_client_billing_lines(billing_id, sov_id, cum_pct) values (b,s01,32),(b,s0301,55),(b,s0302,12),(b,s0502,0),(b,s0601,14),(b,s0602,12),(b,s0701,0),(b,s0702,0);
  insert into fin_client_billing_lines(billing_id, sov_id, cum_pct) select b, id, 100 from fin_prime_sov where contract_id = k and co_id is not null;

  -- doğrudan maliyet: 7 ay şantiye bordrosu + masraflar
  for i in 1..7 loop
    m := to_char(current_date - make_interval(months => i), 'YYYY-MM');
    insert into fin_direct_costs(project_id, number, cost_date, dc_type, wps_code, cost_type, description, amount, status, approved_at)
      values (pj, 'DC-' || lpad((i*2-1)::text, 6, '0'), (m || '-25')::date, 'PAYROLL', '01', 'LAB', 'Şantiye kadrosu bordrosu ' || m, 920000 + i*15000, 'approved', now() - make_interval(months => i - 1));
    update fin_direct_costs set source = 'accounting', source_ref = 'acc:' || pj || ':MUH-' || m || '-0412', import_batch = 'ACC-DEMO-' || m where project_id = pj and number = 'DC-' || lpad((i*2-1)::text, 6, '0');
    insert into fin_direct_costs(project_id, number, cost_date, dc_type, wps_code, cost_type, description, amount, status, approved_at)
      values (pj, 'DC-' || lpad((i*2)::text, 6, '0'), (m || '-20')::date, 'EXPENSE', '01', 'OVH', 'Şantiye işletme giderleri (enerji, su, güvenlik) ' || m, 310000, 'approved', now() - make_interval(months => i - 1));
  end loop;
  insert into fin_direct_costs(project_id, number, cost_date, dc_type, wps_code, cost_type, description, amount, status) values
    (pj,'DC-000015',current_date - 3,'PETTY','03.01','MAT','Kasa: su yalıtımı sarf malzemesi',48500,'pending'),
    (pj,'DC-000016',current_date - 2,'EXPENSE','06.02','SRV','Kanal sızdırmazlık test hizmeti',96000,'pending');

  -- tahmin
  insert into fin_forecast(project_id, wps_code, method, curve, start_month, end_month, note) values
    (pj,'01','auto','linear',to_char(current_date - interval '8 months','YYYY-MM'),to_char(current_date + interval '16 months','YYYY-MM'),null),
    (pj,'03.01','committed','front',to_char(current_date - interval '8 months','YYYY-MM'),to_char(current_date + interval '2 months','YYYY-MM'),'Kalan iş sipariş ve taşeronla karşılandı'),
    (pj,'05.02','auto','bell',to_char(current_date + interval '3 months','YYYY-MM'),to_char(current_date + interval '9 months','YYYY-MM'),null),
    (pj,'06.01','auto','bell',to_char(current_date - interval '2 months','YYYY-MM'),to_char(current_date + interval '12 months','YYYY-MM'),null),
    (pj,'07.01','auto','back',to_char(current_date + interval '2 months','YYYY-MM'),to_char(current_date + interval '14 months','YYYY-MM'),null),
    (pj,'07.02','auto','back',to_char(current_date + interval '6 months','YYYY-MM'),to_char(current_date + interval '15 months','YYYY-MM'),null),
    (pj,'99','manual_etc','linear',to_char(current_date,'YYYY-MM'),to_char(current_date + interval '16 months','YYYY-MM'),'Kalan yedek akçenin %70''i kullanılır varsayımı');
  update fin_forecast set manual_value = 3990000 where project_id = pj and wps_code = '99';
  insert into fin_forecast(project_id, wps_code, method, manual_value, curve, start_month, end_month, note) values
    (pj,'03.02','manual_eac',101500000,'bell',to_char(current_date - interval '1 month','YYYY-MM'),to_char(current_date + interval '10 months','YYYY-MM'),'Demir fiyat artışı ve karkas taşeronu revize teklifi');
  insert into fin_forecast(project_id, wps_code, method, pct_complete, curve, start_month, end_month, note) values
    (pj,'06.02','performance',9,'bell',to_char(current_date - interval '2 months','YYYY-MM'),to_char(current_date + interval '12 months','YYYY-MM'),'Kanal imalatında verim teklifin %8 altında');

  -- aylık tahmin görüntüleri ve kapalı dönemler
  for i in 2..5 loop
    m := to_char(current_date - make_interval(months => i), 'YYYY-MM');
    insert into fin_forecast_snapshots(project_id, period, revised_budget, projected_budget, committed, actual, eac, revenue, note)
      values (pj, m, 290756000, 290756000, 58000000 - i*1500000, 9000000 - i*1500000, 292000000 + (5-i)*870000, 328402000, 'Dönem kapanışı');
    insert into fin_periods(project_id, period, status, closed_at, cvr) values (pj, m, 'closed', (m || '-28')::date + interval '9 days',
      jsonb_build_object('adjValue', 19900000 - i*3000000, 'adjCost', 17800000 - i*2800000, 'margin', 2100000 - i*200000, 'eac', 292000000 + (5-i)*870000, 'forecastMargin', 36402000 - (5-i)*870000, 'revenue', 328402000, 'value', 19900000 - i*3000000, 'cost', 17800000 - i*2800000, 'pct', 0.05, 'earned', 14000000, 'overUnder', 500000));
  end loop;

  -- geçen ayın CVR düzeltmeleri (dönem açık, kapanış bekliyor)
  m := to_char(current_date - interval '1 month', 'YYYY-MM');
  insert into fin_cvr_adjustments(project_id, period, kind, wps_code, amount, reason) values
    (pj, m, 'ACCRUAL', '03.01', 650000, 'Ay sonu dökümlerinin faturası gelmedi (irsaliyeler ambarda)'),
    (pj, m, 'PROVISION', '06.02', 400000, 'Kanal verim kaybı için karşılık'),
    (pj, m, 'UNCERT_VALUE', '03.02', 1800000, 'Ay sonu yapılmış, hakedişe girmemiş karkas imalatı');

  -- C-16 / C-17: fiyat farkı + stopaj (opsiyon açık), firma raporlama para birimi
  insert into fin_company_settings(id, reporting_currency, fx_mode) values (true, 'EUR', 'current') on conflict (org_id, id) do update set reporting_currency = excluded.reporting_currency, fx_mode = excluded.fx_mode;
  update fin_prime_contracts set escalation_enabled = true, escalation_b = 0.90, withholding_enabled = true, withholding_pct = 3, vat_wh_enabled = true, vat_wh_num = 4, vat_wh_den = 10,
    escalation_weights = '[{"code":"UFE","name":"Yİ-ÜFE genel","weight":0.40,"base":3421.50},{"code":"IS","name":"İşçilik endeksi","weight":0.30,"base":100},{"code":"DEM","name":"İnşaat demiri","weight":0.20,"base":2985.10},{"code":"CIM","name":"Çimento","weight":0.10,"base":2710.30}]'::jsonb
    where id = k;
  update fin_client_billings set escalation_indices = '{"UFE":3490.20,"IS":102.5,"DEM":3051.70,"CIM":2742.90}'::jsonb where contract_id = k and period_no = 1;
  update fin_client_billings set escalation_indices = '{"UFE":3561.80,"IS":104.0,"DEM":3120.40,"CIM":2790.10}'::jsonb where contract_id = k and period_no = 2;
  update fin_client_billings set escalation_indices = '{"UFE":3622.40,"IS":108.0,"DEM":3188.00,"CIM":2831.60}'::jsonb where contract_id = k and period_no = 3;
  -- fiyat farkı tutarı: bu dönem iş × 0,90 × (Pn − 1); stopaj (iş + fiyat farkı) × %3
  update fin_client_billings b set escalation_amount = round(x.pg * 0.90 * (x.pn - 1), 2), withholding_amount = round((x.pg + x.pg * 0.90 * (x.pn - 1)) * 0.03, 2)
    from (select bl.id,
            (select coalesce(sum(s.amount * (l.cum_pct - coalesce(pl.cum_pct, 0)) / 100), 0) from fin_client_billing_lines l join fin_prime_sov s on s.id = l.sov_id
               left join fin_client_billings pb on pb.contract_id = bl.contract_id and pb.period_no = bl.period_no - 1
               left join fin_client_billing_lines pl on pl.billing_id = pb.id and pl.sov_id = l.sov_id where l.billing_id = bl.id) as pg,
            0.40 * (bl.escalation_indices->>'UFE')::numeric / 3421.50 + 0.30 * (bl.escalation_indices->>'IS')::numeric / 100
          + 0.20 * (bl.escalation_indices->>'DEM')::numeric / 2985.10 + 0.10 * (bl.escalation_indices->>'CIM')::numeric / 2710.30 as pn
          from fin_client_billings bl where bl.contract_id = k) x
    where b.id = x.id;
  -- onaylanan tutar = matrah − teminat − stopaj − avans + KDV(matrah − avans) × (1 − 4/10 tevkifat)
  update fin_client_billings b set vat_withheld_amount = round((y.base - b.advance_recovery) * b.vat_pct / 100 * 0.4, 2),
    certified_amount = case when b.status in ('certified', 'paid') then round(y.base - y.base * b.retention_pct / 100 - b.withholding_amount - b.advance_recovery + (y.base - b.advance_recovery) * b.vat_pct / 100 * 0.6) end
    from (select bl.id, (select coalesce(sum(s.amount * (l.cum_pct - coalesce(pl.cum_pct, 0)) / 100), 0) from fin_client_billing_lines l join fin_prime_sov s on s.id = l.sov_id
               left join fin_client_billings pb on pb.contract_id = bl.contract_id and pb.period_no = bl.period_no - 1
               left join fin_client_billing_lines pl on pl.billing_id = pb.id and pl.sov_id = l.sov_id where l.billing_id = bl.id) + bl.escalation_amount as base
          from fin_client_billings bl where bl.contract_id = k) y
    where b.id = y.id;
  update fin_client_billings set paid_amount = certified_amount where contract_id = k and status = 'paid';

  insert into fin_counters(project_id, prefix, n) values (pj,'CE',4),(pj,'PCO',2),(pj,'CCO',2),(pj,'BCH',3),(pj,'DC',16)
    on conflict (project_id, prefix) do update set n = excluded.n;
end $$;
