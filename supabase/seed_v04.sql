-- v0.4 yol haritası uygulandı: örnek veriler (anonim) ve geri bildirim durumları
do $$
declare pid uuid; v1 uuid; v2 uuid;
begin
  select id into pid from public.projects order by (job_no::text = '10001') desc, created_at limit 1;
  select id into v1 from public.vendors where name ilike 'Örnek%' order by name limit 1;
  select id into v2 from public.vendors where name ilike 'Örnek%' order by name offset 1 limit 1;
  delete from public.rentals where number like 'KRA-DEMO-%';
  insert into public.rentals(project_id, number, item, category, qty, unit, vendor_id, start_date, planned_end, returned_date, rate, rate_period, currency, min_period, location, owner, status) values
  (pid,'KRA-DEMO-001','Cephe iskelesi (modüler)','scaffold',1800,'m2',v1,current_date-120,current_date-15,null,4.5,'month','TRY',3,'Kuzey cephe','Cephe ekibi','on_hire'),
  (pid,'KRA-DEMO-002','Makaslı platform 12 m','lifting',2,'ad',v2,current_date-40,current_date+20,null,950,'week','TRY',1,'Galeri boşluğu','Elektrik ekibi','on_hire'),
  (pid,'KRA-DEMO-003','Jeneratör 250 kVA','power',1,'ad',v2,current_date-90,current_date-30,current_date-28,1200,'day','TRY',7,'Şantiye girişi','Mobilizasyon','returned'),
  (pid,'KRA-DEMO-004','Ofis konteyneri','container',4,'ad',v1,current_date-200,current_date-5,null,300,'month','TRY',6,'Saha ofisi','İdari işler','off_hire_req');
  update public.proc_schedule set supply_risk = 3, profit_impact = 3, lead_weeks = 16 where id = (select id from public.proc_schedule order by package_code limit 1);
  update public.proc_schedule set supply_risk = 3, profit_impact = 1, lead_weeks = 12 where id = (select id from public.proc_schedule order by package_code offset 1 limit 1);
  update public.proc_schedule set supply_risk = 1, profit_impact = 3, lead_weeks = 6 where id = (select id from public.proc_schedule order by package_code offset 2 limit 1);
  update public.proc_schedule set supply_risk = 1, profit_impact = 1, lead_weeks = 2 where id = (select id from public.proc_schedule order by package_code offset 3 limit 1);
  update public.truck_orders set gate_arrived_at = requested_at - interval '30 minutes', gate_entered_at = requested_at + interval '3 hours', free_minutes = 120, demurrage_note = 'Kapı yoğunluğu; vinç meşgul' where number = 'ARC-DEMO-002';
  update public.truck_orders set gate_arrived_at = requested_at, gate_entered_at = requested_at + interval '40 minutes', free_minutes = 120 where number = 'ARC-DEMO-001';
  delete from public.budget_lines where description like '(demo iş kalemi)%';
  insert into public.budget_lines(project_id, wps_code, description, original_amount, currency, work_code, qty, unit)
  select pid, w.code, '(demo iş kalemi) ' || x.n, x.a, 'TRY', x.c, x.q, 'm2'
  from (values ('18.01.02','Epoksi · bodrum',420000,3200),('18.01.02','Epoksi · otopark rampası',96000,700),('18.01.01','Yükseltilmiş döşeme · ofis katları',1850000,5400),('18.02.01','Granit · giriş holü',640000,900)) as x(c,n,a,q)
  cross join lateral (select code from public.wps_nodes order by code limit 1) w;
end $$;
update public.feedback set status = 'released', release_note = v.n
from (values
 ('Sipariş birimi malzeme kodundan gelmeli','Talep ve sipariş satırında birim stok kodundan gelir; farklı birim girilirse tanımlı dönüşümle çevrilir (girilen değer iz olarak kalır), dönüşüm yoksa kaydedilmez. "Birim ↔ stok kodu uyumsuzluğu" raporu.'),
 ('BOQ''da alt kademeler ve proje genelinde ortak kod','Maliyet → Ortak iş kalemleri: alt kademeli kod kataloğu; bütçe, talep ve sipariş satırı aynı kodu taşır; üst kademe altlarının toplamı. "Ortak iş kalemi toplamları" raporu.'),
 ('İskele ve ekipman kiralamalarında süre takibi','Saha → Kiralamalar: başlangıç, planlanan iade, iade, birim süre ücreti; süresi geçen uyarı merkezinde; "Kiralama süresi ve tahmini tutar" raporu.'),
 ('Tedarik takvimine zorluk derecesi (Kraljic: risk × etki)','Satın alma takvimi: tedarik riski × kâr etkisi → stratejik / darboğaz / kaldıraç / rutin; liste ve grafik bu sırayla; tedarik süresi (hafta).'),
 ('Merkez depoya giden malzemede etiket (şantiye, PO, kalem, miktar)','Transferde palet sayısı girilir; "Palet etiketleri": gönderen şantiye, alıcı depo, transfer no, palet i/N, PO no, PO kalemi, tanım, miktar, QR.'),
 ('Kalıcı malzeme kabulünde teslim fotoğrafı zorunlu','Malzeme girişine ek yüklenir (teslim fotoğrafı, irsaliye kopyası, imzalı tarama); kalıcı malzemede fotoğraf yoksa MRR onaya çıkmaz.'),
 ('Kapıda bekleyen araç için bekleme süresi (demuraj riski)','Araç talebi ve malzeme girişinde kapıya geliş / içeri alınma saati; ücretsiz süreyi aşan bekleme uyarı merkezinde ve "Kapıda araç bekleme" raporunda.')
) as v(t, n)
where feedback.title = v.t and feedback.release_version = 'v0.4';
