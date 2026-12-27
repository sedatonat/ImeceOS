-- 101: only codes that malzemekodu.com has approved stay in the demo company. Runs after 100.
-- 1) The 13 materials whose new code still waited for approval there (lifts, air handling unit, chiller, boards...) become another, approved material: code and name.
-- 2) The MK-... codes of the first logistics trips become approved codes; where the site has no such material (reactor, column...) the cargo becomes another one.
-- Before it, load the codes of list 2 in Master data > Stock codes (Excel), so that the site has confirmed them. The script stops if one is missing.
-- Quantities, prices, weights and sizes stay as they were. line_history keeps the old state of requisition and order lines; the histories, tenders and defects are not touched.
-- Can be run again: it finds nothing the second time.
begin;
create temp table _pending(old text primary key, new text not null, title text not null, was text not null, name text not null) on commit drop;
insert into _pending values
  ('6WLDPR9', 'GGTNVHY', 'Yüksek fırın cüruflu çimento CEM III/A, 42,5 N, 50 kg torba', 'Fore kazık bentoniti', 'CEM III/A 42,5 N çimento'),
  ('0CV43KH', '34VL3HW', 'Islak rotorlu ikiz sirkülasyon pompası, flanşlı, frekans kontrollü, 100/120 (DN100, 12 m), PN10/PN16 flanşlı', 'Frekans kontrollü hidrofor', 'Frekans kontrollü ikiz sirkülasyon pompası'),
  ('XKXTVEG', '6GM3YFW', 'Elektrikli zincirli caraskal, 5 t, 6 m, Trifaze (400 V)', '8 kişilik yolcu asansörü', 'Elektrikli zincirli caraskal 5 t'),
  ('D7D1NLJ', '88CXJ6V', 'Elektrikli zincirli caraskal, 3 t, 6 m, Trifaze (400 V)', 'Yük asansörü 2000 kg', 'Elektrikli zincirli caraskal 3 t'),
  ('DY011M1', 'G3JR26N', 'Elektrikli halatlı caraskal (mini vinç), 600/1200 kg', 'Yürüyen merdiven', 'Elektrikli halatlı caraskal 1200 kg'),
  ('544YN1K', 'YH5WFXE', 'Kapaklı iskele platformu (merdivenli), 60x300 cm', 'Asansör kabin dekorasyonu', 'Kapaklı iskele platformu 60x300 cm'),
  ('MJX7FJ3', 'YTK05NN', 'Vinç kumanda butonyeri, 8 elemanlı, Plastik, IP65', 'Asansör kumanda panosu', 'Vinç kumanda butonyeri'),
  ('D2J897L', 'Y4FY519', 'Kanallı split klima, 60000 BTU/h', 'Klima santrali 20.000 m3/h', 'Kanallı split klima 60000 BTU/h'),
  ('PX1LK4E', 'P380RVM', 'Hava kaynaklı ısı pompası, monoblok, 30 kW, Trifaze (400 V), R32', 'Su soğutma grubu 500 kW', 'Hava kaynaklı ısı pompası 30 kW'),
  ('CT4721L', 'X97HDG4', 'Sıcaklığa dayanıklı duman egzoz fanı, Radyal, hücreli, F200 (200 °C, 120 dk), 20000 m³/h, en fazla 225 Pa', 'Jet fan', 'Duman egzoz fanı 20000 m3/h'),
  ('H3R2CF5', 'XT4YDLE', 'IP zil paneli, kart okuyuculu, 7" renkli dokunmatik ekran', 'Kartlı geçiş kontrol ünitesi', 'Kart okuyuculu IP zil paneli'),
  ('KRVWDPJ', 'M02MKMH', 'Otomatik transfer panosu, 1600 A, 4P, Açık geçişli (I-0-II)', 'AG dağıtım panosu', 'Otomatik transfer panosu 1600 A'),
  ('HH12EKL', '01E81GY', 'Reaktif güç kontrol rölesi, 12 kademe', 'Kompanzasyon panosu', 'Reaktif güç kontrol rölesi');
create temp table _trip(old text primary key, new text not null, was text, name text) on commit drop;
insert into _trip values
  ('MK-02.10.050', 'E4GFFTR', null, null), ('MK-02.30.010', '56MKJF2', 'Prekast beton bariyer New Jersey', 'Su dolgulu plastik yol bariyeri'),
  ('MK-03.10.016', '7RG5R6V', null, null), ('MK-03.10.025', 'CG2MJ1R', null, null), ('MK-03.20.042', 'RMYP0W5', null, null),
  ('MK-05.10.300', 'HXT3JM3', null, null), ('MK-05.10.400', 'DE4XYHD', null, null), ('MK-05.30.040', '74FRYJY', null, null),
  ('MK-06.10.038', 'C1GFEYC', 'Prekast köprü kirişi 38 m (I-kiriş)', 'HEB 1000 S355JR profil'),
  ('MK-08.10.012', 'K76T475', 'Çelik boru API 5L X52 12" SCH40', 'Dikişsiz çelik boru DN300 SCH40'),
  ('MK-08.10.024', '7TY2VNE', 'Çelik boru API 5L X60 24" STD', 'Dikişsiz çelik boru DN600 SCH20'), ('MK-08.20.016', '5MJVJC5', null, null),
  ('MK-08.30.006', '132T0R4', null, null), ('MK-08.40.010', 'KCVE6JW', 'Flanş ve fitting seti #150', 'Kör flanş DN80 Class 150'),
  ('MK-08.50.003', '10MWCRC', 'Spiral sargılı conta 3"-24" (karışık)', 'Spiral sarımlı conta DN150'),
  ('MK-09.10.101', 'X83L6L0', 'Reaktör R-101 (hidrokraker)', 'Dizel jeneratör 2500 kVA'),
  ('MK-09.10.301', 'CYM3574', 'Distilasyon kolonu C-301 alt segment', 'Dizel jeneratör 2000 kVA'),
  ('MK-09.10.510', '96YD2DP', 'Buhar tamburu D-510', 'Dizel jeneratör 1500 kVA'),
  ('MK-09.10.705', 'LVMJ1JH', 'LNG yükleme kolu modülü LA-705', 'Dizel jeneratör 1250 kVA'),
  ('MK-09.20.401', 'PH2JT04', 'Kompresör paketi K-401 (skid)', 'Basınçlı hava tankı 3000 L'),
  ('MK-09.30.020', 'HFWDG1P', 'Pompa mekanik salmastra yedek seti', 'Dalgıç pompa 0,75 kW'),
  ('MK-10.20.090', 'F1FTNKF', 'Güç transformatörü 132/33 kV 90 MVA', 'Yağlı transformatör 2500 kVA'),
  ('MK-10.40.300', 'JVV4VYM', 'Kablo tavası 300 mm sıcak daldırma galvaniz', 'Kablo tavası 300 mm'), ('MK-10.60.050', 'NEGGK0N', null, null),
  ('MK-10.70.001', 'TDEXPJL', 'Saha IT ekipmanı (switch, kamera)', 'IP kamera'),
  ('MK-11.10.100', 'TKTCVJT', 'Basınç transmitteri 4-20 mA HART', 'Fark basınç transmitteri 4-20 mA'),
  ('MK-11.20.004', 'EN8H46W', 'Termokupl K tipi 4 uçlu', 'Boru yüzey sıcaklık sensörü 4-20 mA'), ('MK-12.10.100', 'T7XLWT0', null, null),
  ('MK-12.20.005', 'R90WWTF', null, null), ('MK-14.10.006', '6VK23EM', null, null),
  ('MK-14.20.349', '2XTMXX9', 'Paletli ekskavatör 49 t (kiralık, mobilizasyon)', 'Dizel jeneratör 660 kVA'),
  ('MK-14.30.010', 'VPNM3VE', 'KKD kiti (baret, gözlük, eldiven)', 'Baret'),
  ('MK-14.30.022', 'MRMEMDP', 'Ofis konteyneri mobilya seti', 'Metal soyunma dolabı');

do $$ declare v text; begin
  select string_agg(t.old || ' > ' || t.new, ', ') into v from _trip t where not exists (select 1 from stock_codes s where s.code = t.new and s.status = 'approved');
  if v is not null then raise exception 'Not in the stock codes yet, or not approved: %', v; end if;
end $$;

-- The 13 rows take the approved code where they stand; none of the waiting codes is left behind.
update stock_codes s set code = p.new, description = p.title, status = 'approved',
  attributes = coalesce(s.attributes, '{}') || jsonb_build_object('source', 'malzemekodu.com', 'old_codes', coalesce(s.attributes->'old_codes', '[]') || to_jsonb(p.old))
from _pending p where s.code = p.old;
update stock_codes s set attributes = coalesce(s.attributes, '{}') || jsonb_build_object('source', 'malzemekodu.com', 'old_codes', coalesce(s.attributes->'old_codes', '[]') || to_jsonb(t.old))
from _trip t where s.code = t.new and not coalesce(s.attributes->'old_codes', '[]') ? t.old;

update mr_lines l set stock_code = p.new, description = replace(l.description, p.was, p.name) from _pending p where l.stock_code = p.old or (l.stock_code = p.new and strpos(l.description, p.was) > 0);
update po_lines l set stock_code = p.new, description = replace(l.description, p.was, p.name) from _pending p where l.stock_code = p.old or (l.stock_code = p.new and strpos(l.description, p.was) > 0);

-- Every other record that carries one of the codes or names: titles, cargo, invoices, inspections, messages...
create temp table _swap on commit drop as
  select old as a, new as b from _pending union all select was, name from _pending union all select old, new from _trip union all select was, name from _trip where was is not null;
create or replace function pg_temp.swapped(t text, inside_json boolean) returns text language plpgsql as $$
declare r record; begin
  for r in select a, b from _swap order by length(a) desc, a loop
    t := replace(t, case when inside_json then replace(r.a, '"', '\"') else r.a end, r.b);
  end loop;
  return t;
end $$;
set local session_replication_role = replica;
do $$ declare c record; pat text; begin
  select string_agg(regexp_replace(a, '([.()\[\]+*?|^$\\])', '\\\1', 'g'), '|') into pat from _swap;
  for c in select k.table_name t, k.column_name f, k.data_type = 'jsonb' j from information_schema.columns k
    where k.table_schema = 'public' and k.data_type in ('text', 'jsonb') and k.is_generated = 'NEVER' and k.column_name <> 'source_hash' and k.table_name in ('ba_items', 'fn_letters', 'inventory_items', 'invoice_lines',
      'lg_consignment', 'lg_demo_chain', 'lg_tracker', 'min_stock', 'mr', 'msg_messages', 'ncr', 'notifications', 'po', 'po_pack_items', 'po_reserves', 'proc_schedule', 'qc_inspections',
      'rfq', 'rfq_lines', 'rfq_skips', 'forward_rates', 'shipments', 'supply_risks', 'vendors', 'wh_asks') loop
    if c.j then execute format('update %I set %I = pg_temp.swapped(%I::text, true)::jsonb where replace(%I::text, ''\"'', ''~~'') ~ $1', c.t, c.f, c.f, c.f) using replace(pat, '"', '~~');
    else execute format('update %I set %I = pg_temp.swapped(%I, false) where %I ~ $1', c.t, c.f, c.f, c.f) using pat; end if;
  end loop;
end $$;
set local session_replication_role = origin;

do $$ declare n int; begin
  select count(*) into n from (select stock_code c from mr_lines union all select stock_code from po_lines union all select stock_code from rfq_lines union all select stock_code from min_stock
    union all select stock_code from po_reserves union all select stock_code from wh_asks union all select item_code from lg_consignment) x
    where x.c is not null and x.c <> '' and not exists (select 1 from stock_codes s where s.code = x.c and s.status = 'approved');
  if n > 0 then raise exception '% records still carry a code that is not approved', n; end if;
end $$;
commit;
