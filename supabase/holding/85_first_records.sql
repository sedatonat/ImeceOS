-- 85 · First records for pages that had none: papers and qualification of the suppliers, blanket agreements, deviations from the purchasing rules, reserves, forward rates, fuel tanks, fixed assets, documents asked from suppliers.
-- Needs 0159 and the current supabase/demo_daily_feed.sql, whose functions supplier_docs, papers, deals, calls, tanks and wear continue these records every day. Can be run again: every part looks at what is there.
-- Part 1: what the suppliers we buy from have on file, and how they were qualified.
begin;
create or replace function pg_temp.h(k text) returns int language sql immutable as $$ select (hashtext(k) & 2147483647) % 100 $$;
create or replace function pg_temp.day() returns date language sql stable as $$ select coalesce((select max(run_day) from demo_feed.days), core_today()) $$;
alter table vendor_documents disable trigger vendor_document_touch;   -- it would date every check of a paper today
alter table vendor_prequal disable trigger vendor_prequal_guard;

create temp table firm on commit drop as
  select v.id, v.org_id, coalesce(v.country, 'TR') = 'TR' as home, v.approved_until, x.sub, x.since, x.worth, row_number() over (partition by x.sub order by pg_temp.h(v.id::text || 'sira'), v.id) as n
    from vendors v join lateral (select bool_or(o.po_type = 'SC') as sub, min(o.created_at)::date as since, count(*) as worth from po o join projects p on p.id = o.project_id
      where o.vendor_id = v.id and o.status not in ('draft', 'declined', 'cancelled') and p.job_no like '20%') x on x.since is not null
   where not exists (select 1 from vendor_documents d where d.vendor_id = v.id);

insert into vendor_documents(org_id, vendor_id, kind, number, issuer, signed_on, valid_until, verified_by, verified_at, created_by, created_at)
  select f.org_id, f.id, k.kind, case when k.code is not null then k.code || lpad(((hashtext(f.id::text || k.kind) & 2147483647) % 90000 + 10000)::text, 5, '0') end, k.issuer, s.signed, s.signed + k.life,
         case when s.seen < pg_temp.day() then demo_feed.who('SA-03') end, case when s.seen < pg_temp.day() then s.seen + time '08:10' + make_interval(mins => 4 * pg_temp.h(f.id::text || k.kind)) end, demo_feed.who('SA-03'), least(s.signed + 2, pg_temp.day()) + time '07:20'
    from firm f cross join (values ('tax_certificate', null, 365, 100, 'Vergi dairesi'), ('activity_certificate', 'FB-', 365, 92, 'Ticaret odası'), ('iso9001', 'QMS-', 1095, 64, 'Belgelendirme kuruluşu'), ('iso14001', 'EMS-', 1095, 30, 'Belgelendirme kuruluşu'),
           ('iso45001', 'OHS-', 1095, 38, 'Belgelendirme kuruluşu'), ('nda', null, 730, 46, null), ('code_of_conduct', null, null, 80, null), ('anti_bribery', null, null, 54, null)) k(kind, code, life, share, issuer)
    cross join lateral (select case when k.life is null then greatest(f.since - 6, date '2022-05-04') else pg_temp.day() - (k.life * ((pg_temp.h(f.id::text || k.kind || 'g') * 100 + pg_temp.h(k.kind || f.id)) % 10300) / 10000) end as signed) a
    cross join lateral (select a.signed, a.signed + 3 + pg_temp.h(k.kind || f.id::text) % 9 as seen) s
   where pg_temp.h(f.id::text || k.kind) < k.share;
-- A subcontractor brings the clearances every month. One is late with them, one never gave the policy, one policy ends soon.
insert into vendor_documents(org_id, vendor_id, kind, number, issuer, signed_on, valid_until, verified_by, verified_at, created_by, created_at)
  select f.org_id, f.id, k.kind, to_char(s.signed, 'YYYY/MM') || '-' || lpad(((hashtext(f.id::text || k.kind || m) & 2147483647) % 9000 + 1000)::text, 4, '0'), k.issuer, s.signed, s.signed + 30, demo_feed.who('SA-03'), s.signed + 1 + time '08:30', demo_feed.who('SA-03'), s.signed + time '11:05'
    from firm f cross join (values ('sgk_clearance', 'Sosyal güvenlik kurumu', 0), ('tax_clearance', 'Vergi dairesi', 3)) k(kind, issuer, shift) cross join generate_series(0, 3) m
    cross join lateral (select pg_temp.day() - 2 - (f.n::int * 5 + k.shift) % 24 - case when f.n = 2 then 32 else 0 end - m * 29 as signed) s where f.sub and s.signed >= f.since - 20;
insert into vendor_documents(org_id, vendor_id, kind, number, issuer, signed_on, valid_until, verified_by, verified_at, created_by, created_at)
  select f.org_id, f.id, 'insurance', 'POL-' || to_char(s.signed, 'YYYY') || '-' || lpad(((hashtext(f.id::text) & 2147483647) % 900000 + 100000)::text, 6, '0'), 'Sigorta şirketi', s.signed, s.signed + 365, demo_feed.who('SA-03'), s.signed + 2 + time '09:15', demo_feed.who('SA-03'), s.signed + 1 + time '10:40'
    from firm f cross join lateral (select pg_temp.day() - case f.n when 3 then 353 else 40 + (f.n::int * 37) % 270 end as signed) s where f.sub and f.n <> 1;

-- Every supplier was qualified before the first order; the approval lasts two years. A handful got it on a condition.
create temp table pre on commit drop as
  select f.*, least(coalesce(f.approved_until, pg_temp.day() + 200) - 731, pg_temp.day() - 20 - pg_temp.h(f.id::text || 'karar')) as decided, pg_temp.h(f.id::text || 'sart') < 9 as cond from firm f where not exists (select 1 from vendor_prequal q where q.vendor_id = f.id);
insert into vendor_prequal(id, org_id, vendor_id, started_on, result, valid_until, decided_by, decided_at, notes, created_by, created_at)
  select md5('85on' || p.id)::uuid, p.org_id, p.id, p.decided - 11, case when p.cond then 'conditional' else 'approved' end, coalesce(p.approved_until, p.decided + 731), demo_feed.who('SA-MD'), p.decided + time '11:30',
         case when p.cond then 'Eksik denetim altı ay içinde tamamlanacak; o güne kadar tek siparişte üst sınır uygulanır.' end, demo_feed.who('SA-03'), p.decided - 11 + time '07:45' from pre p;
insert into vendor_prequal_checks(prequal_id, check_code, org_id, result, vendor_document_id, note, checked_by, checked_on)
  select md5('85on' || p.id)::uuid, c.code, p.org_id, case when p.cond and c.n = 5 + pg_temp.h(p.id::text) % 2 then 'nok' when not p.sub and c.code in ('hse_audit', 'visit_report') and pg_temp.h(p.id::text || c.code) < 34 then 'na' else 'ok' end,
         (select d.id from vendor_documents d where d.vendor_id = p.id and d.kind = case c.code when 'quality_audit' then 'iso9001' when 'hse_audit' then 'iso45001' when 'financials' then 'tax_certificate' end order by d.signed_on desc limit 1),
         case when p.cond and c.n = 5 + pg_temp.h(p.id::text) % 2 then 'Denetim yapılmadı, tarih istendi.' end, demo_feed.who(case when c.code in ('quality_audit') then 'KL-01' when c.code = 'hse_audit' then 'ISG-01' when c.code = 'financials' then 'MI-01' else 'SA-03' end), p.decided - 9 + c.n::int
    from pre p join prequal_policy y on y.org_id = p.org_id cross join lateral unnest(y.check_codes) with ordinality c(code, n);
-- Approvals that end first are being renewed.
insert into vendor_prequal(id, org_id, vendor_id, started_on, result, notes, created_by, created_at)
  select md5('85ye' || p.id)::uuid, p.org_id, p.id, pg_temp.day() - 4 - 3 * r.n::int, 'pending', 'Onay süresi dolmadan yenileniyor.', demo_feed.who('SA-03'), pg_temp.day() - 4 - 3 * r.n::int + time '08:05'
    from (select id, row_number() over (order by approved_until, id) as n from pre where approved_until is not null) r join pre p on p.id = r.id where r.n <= 5;
insert into vendor_prequal_checks(prequal_id, check_code, org_id, result, vendor_document_id, checked_by, checked_on)
  select q.id, c.code, q.org_id, 'ok', (select d.id from vendor_documents d where d.vendor_id = q.vendor_id and d.kind = case c.code when 'quality_audit' then 'iso9001' when 'financials' then 'tax_certificate' end order by d.signed_on desc limit 1), demo_feed.who('SA-03'), least(q.started_on + c.n::int, pg_temp.day())
    from vendor_prequal q join prequal_policy y on y.org_id = q.org_id cross join lateral unnest(y.check_codes) with ordinality c(code, n) where q.result = 'pending' and q.id = md5('85ye' || q.vendor_id)::uuid and c.n <= (pg_temp.day() - q.started_on) / 4 on conflict do nothing;
alter table vendor_documents enable trigger vendor_document_touch;
alter table vendor_prequal enable trigger vendor_prequal_guard;
commit;

-- Part 2: blanket agreements and the sites that asked to join them, deviations from the purchasing rules, material that came before its order, agreed exchange rates.
begin;
create or replace function pg_temp.h(k text) returns int language sql immutable as $$ select (hashtext(k) & 2147483647) % 100 $$;
create or replace function pg_temp.day() returns date language sql stable as $$ select coalesce((select max(run_day) from demo_feed.days), core_today()) $$;
create temp table deal on commit drop as
  select x.*, md5('85ba' || x.n)::uuid as id, p.id as project, p.org_id, v.vendor_id, pg_temp.day() + x.first as start_date, pg_temp.day() + x.last as end_date, least(pg_temp.day() + x.first - 24, pg_temp.day() - 6) as made
    from (values (1, 'Hazır Beton ve Çimento', 'Hazır beton çerçeve anlaşması', '20001', 'approved', -340, 24, 0.97, 'CIV1', 'SA-01', 'Fatura tarihinden 45 gün sonra', 'Fiyatlar pompa hariç, şantiye teslimidir.'),
                 (2, 'Hazır Beton ve Çimento', 'Hazır beton çerçeve anlaşması, yeni dönem', '20001', 'waiting', 25, 389, 1.14, 'CIV1', 'SA-01', 'Fatura tarihinden 45 gün sonra', 'Biten anlaşmanın yerine geçer; miktarlar son on iki ayın alımına göredir.'),
                 (3, 'Demir Çelik', 'İnşaat demiri çerçeve anlaşması', '20003', 'approved', -170, 194, 0.98, 'CIV1', 'SA-02', 'Fatura tarihinden 30 gün sonra', 'Fiyat, her ayın ilk iş günü demir endeksine göre güncellenir.'),
                 (4, 'Akaryakıt ve Sarf', 'Akaryakıt ve sarf çerçeve anlaşması', '20003', 'approved', -290, 74, 0.96, 'U100', 'SA-02', 'Haftalık ekstre, 15 gün vade', 'Motorin fiyatı teslim günü pompa fiyatına göre belirlenir.'),
                 (5, 'İSG Ekipman', 'Kişisel koruyucu donanım çerçeve anlaşması', '20001', 'approved', -80, 650, 0.93, 'GEN', 'SA-03', 'Fatura tarihinden 60 gün sonra', 'Beden değişimi 15 gün içinde ücretsizdir.'),
                 (6, 'Kalıp ve İskele', 'Kalıp ve iskele çerçeve anlaşması', '20001', 'closed', -560, -196, 0.95, 'T100', 'SA-01', 'Fatura tarihinden 45 gün sonra', null),
                 (7, 'Kablo ve Pano', 'Kablo ve pano çerçeve anlaşması', '20006', 'waiting', 8, 372, 0.97, 'E100', 'SA-02', 'Fatura tarihinden 60 gün sonra', 'Bakır fiyatı yüzde 5’ten çok değişirse fiyatlar yeniden görüşülür.'),
                 (8, 'Hırdavat ve El Aleti', 'El aleti çerçeve anlaşması', '20012', 'declined', 5, 369, 1.09, 'GEN', 'SA-03', 'Fatura tarihinden 30 gün sonra', 'Fiyatlar son alımların üstünde; yeniden teklif istendi.'),
                 (9, 'Duvar ve Yalıtım', 'Duvar ve yalıtım çerçeve anlaşması', '20012', 'draft', 20, 384, 0.98, 'CIV1', 'SA-01', 'Fatura tarihinden 45 gün sonra', null))
         x(n, grp, title, job, status, first, last, share, commodity, buyer, terms, remarks) join projects p on p.job_no = x.job
    cross join lateral (select o.vendor_id from po o join vendors f on f.id = o.vendor_id and f.status = 'active' where split_part(o.title, ' siparişi', 1) = x.grp and o.currency = 'TRY' and o.status in ('approved', 'closed') group by 1 order by count(*) desc, 1 limit 1) v
   where not exists (select 1 from ba);
insert into ba(id, org_id, project_id, vendor_id, title, commodity, originator, country, city, delivery_location, start_date, end_date, currency, payment_terms, remarks, status, status_changed_at, created_by, created_at)
  select id, org_id, project, vendor_id, title, commodity, demo_feed.who(buyer), 'TR', 'İstanbul', 'Şantiye teslimi', start_date, end_date, 'TRY', terms, remarks, status,
         case status when 'approved' then least(start_date - 5, pg_temp.day()) + time '09:20' when 'closed' then end_date + 1 + time '08:00' when 'waiting' then pg_temp.day() - n % 3 + time '07:50' when 'declined' then pg_temp.day() - 2 + time '10:15' end, demo_feed.who(buyer), made + time '07:30' from deal order by made, n;
insert into ba_items(org_id, ba_id, item_no, description, qty, unit, unit_price)
  select d.org_id, d.id, row_number() over (partition by d.id order by l.worth desc), l.description, l.qty, l.unit, l.price from deal d cross join lateral (
    select l.description, l.unit, greatest(round(sum(l.qty) / case l.unit when 'KG' then 20 else 1 end, -1), 10) as qty, round((array_agg(l.unit_price order by o.created_at desc))[1] * d.share, 2) as price, sum(l.qty * l.unit_price) as worth from po o join po_lines l on l.po_id = o.id and not l.deleted
     where split_part(o.title, ' siparişi', 1) = d.grp and o.currency = 'TRY' and o.status in ('approved', 'closed') and o.created_at between least(d.start_date, pg_temp.day()) - 420 and least(d.start_date + 60, pg_temp.day()) and l.unit_price > 0 group by 1, 2) l;

-- Which sites buy under them: the first ones asked to join, some still wait for the answer.
create temp table ask on commit drop as
  select d.id as ba, d.org_id, p.id as project, x.status, x.reason, case when x.status = 'waiting' then pg_temp.day() - x.ago else least(d.start_date + x.ago, pg_temp.day() - 4) end as day
    from (values (1, '20006', 'approved', 12, null), (1, '20011', 'approved', 40, null), (1, '20003', 'declined', 65, 'Santral bu şantiyeye 60 km uzakta; beton yolda priz almaya başlar.'), (3, '20001', 'approved', 6, null), (3, '20006', 'approved', 9, null), (3, '20011', 'waiting', 2, null),
                 (4, '20001', 'approved', 15, null), (4, '20012', 'waiting', 1, null), (5, '20003', 'approved', 4, null), (5, '20006', 'approved', 5, null), (5, '20012', 'approved', 21, null), (6, '20006', 'approved', 10, null)) x(n, job, status, ago, reason)
    join deal d on d.n = x.n join projects p on p.job_no = x.job;
insert into ba_requests(org_id, ba_id, project_id, applicant_user, status, reason, created_at, decided_by, decided_at)
  select org_id, ba, project, demo_feed.holder('project_manager', project, ba::text), status, reason, day + time '08:40', case when status <> 'waiting' then demo_feed.who('SA-MD') end, case when status <> 'waiting' then day + 2 + time '11:10' end from ask;
insert into ba_projects(org_id, ba_id, project_id) select org_id, ba, project from ask where status = 'approved' on conflict do nothing;

-- Orders that left the purchasing rules, each with its reason and the answer of the purchasing manager.
alter table proc_deviations disable trigger proc_deviation_guard;   -- it would date every request today
create temp table ord on commit drop as
  select o.id, o.org_id, o.project_id, o.rfq_id, o.status, o.created_at, split_part(o.title, ' siparişi', 1) as grp, q.n as quotes, w.worth, pg_temp.h(o.id::text || 'usul') as h, case when o.created_by in (select user_id from hr_employees where position_code in ('SA-01', 'SA-02', 'SA-03')) then o.created_by else demo_feed.who('SA-0' || 1 + pg_temp.h(o.id::text) % 3) end as buyer
    from po o join projects p on p.id = o.project_id and p.job_no like '20%' cross join lateral (select count(distinct q.vendor_id) as n from rfq_quotes q where q.rfq_id = o.rfq_id) q
    cross join lateral (select coalesce(sum(l.qty * l.unit_price), 0) * case o.currency when 'TRY' then 1 else coalesce(acc_fx_rate(o.org_id, o.currency, o.created_at::date), 1) end as worth from po_lines l where l.po_id = o.id and not l.deleted) w
   where o.po_type = 'PO' and o.created_at > pg_temp.day() - 330 and o.status in ('approved', 'closed', 'waiting', 'draft') and not exists (select 1 from proc_deviations);
create temp table dev on commit drop as
  select distinct on (y.id) y.* from (
    select 1 as pick, 'below_min_quotes' as kind, case when grp in ('Trafo ve Jeneratör', 'Asansör ve Yürüyen Merdiven') then 'Bu kapasitede tek yetkili satıcı var; ikinci teklif alınamadı.' else 'Davet edilen firmaların ikisi teklif vermedi; teslim tarihi yeni bir tur beklemeye uygun değildi.' end as why, row_number() over (order by h, id) as n, 14 as most, o.* from ord o where quotes < 3 and worth >= 2500000 and status in ('approved', 'closed')
    union all select 2, 'not_top_ranked', 'En ucuz teklifin teslimi dört hafta geçti; ikinci sıradaki firma seçildi.', row_number() over (order by h, id), 5, o.* from ord o where quotes >= 3 and worth >= 1500000 and status in ('approved', 'closed')
    union all select 3, 'after_the_fact', 'Arıza yüzünden malzeme aynı gün alındı, sipariş sonradan açıldı.', row_number() over (order by worth, id), 4, o.* from ord o where grp in ('Hırdavat ve El Aleti', 'Akaryakıt ve Sarf') and status in ('approved', 'closed')
    union all select 4, 'over_mr_qty', 'Talepte fire payı unutulmuş; miktar yüzde 6 artırıldı.', row_number() over (order by h desc, id), 3, o.* from ord o where grp in ('Duvar ve Yalıtım', 'Demir Çelik') and status in ('approved', 'closed')
    union all select 5, 'split_order', 'Teslimler ayrı katlara olduğu için sipariş ikiye bölündü.', row_number() over (order by h desc, id), 2, o.* from ord o where grp in ('Cephe ve Doğrama', 'İnce İşler') and status in ('approved', 'closed')
    union all select 6, 'below_min_quotes', 'Tek teklif geldi; iki firmadan cevap beklenirse montaj tarihi kaçar.', row_number() over (order by created_at desc, id), 4, o.* from ord o where status in ('draft', 'waiting') and quotes < 3) y where y.n <= y.most order by y.id, y.pick;
insert into proc_deviations(org_id, project_id, po_id, rfq_id, deviation_type, justification, requested_by, status, decision_note, decided_by, decided_at, created_at)
  select org_id, project_id, id, rfq_id, kind, why, buyer, s.status, case when s.status = 'rejected' then 'Önce üçüncü teklif alınsın.' end, case when s.status <> 'pending' then demo_feed.who('SA-MD') end, case when s.status <> 'pending' then asked + interval '26 hours' end, asked
    from dev cross join lateral (select case when pick = 6 and n < 4 then 'pending' when pick = 6 or (pick = 1 and n = 7) then 'rejected' else 'approved' end as status, case when pick = 6 and n < 4 then greatest(created_at + interval '5 hours', pg_temp.day() - 3 + n::int + time '08:20') else created_at + interval '5 hours' end as asked) s;
alter table proc_deviations enable trigger proc_deviation_guard;

-- Material that reached the site before its order was written; four are tied to the order by now.
insert into po_reserves(org_id, project_id, description, buyer, vendor_id, qty, received_qty, withdrawn_qty, unit, stock_code, po_id, created_at)
  select x.org_id, x.project_id, x.description, x.buyer, x.vendor_id, x.want, round(x.want * case when x.n % 4 = 3 then 0.6 else 1 end), round(x.want * case x.n % 4 when 0 then 0.8 when 1 then 0.5 when 2 then 0.25 else 0 end), x.unit, x.stock_code, case when x.n > 5 then x.id end, x.made
    from (select o.id, o.org_id, o.project_id, l.description, o.vendor_id, l.unit, l.stock_code, greatest(least(round(l.qty * 0.15), case l.unit when 'EA' then 160 when 'M3' then 120 when 'KG' then 900 else 2500 end), 2) as want, demo_feed.who('SA-0' || 1 + pg_temp.h(o.id::text) % 3) as buyer, o.created_at - interval '3 days' as made, row_number() over (order by o.created_at desc, o.id) as n
            from po o join projects p on p.id = o.project_id and p.job_no like '20%' and p.is_active cross join lateral (select l.* from po_lines l where l.po_id = o.id and not l.deleted and l.unit <> '%' and l.qty > 20 order by pg_temp.h(l.id::text), l.id limit 1) l
           where o.status = 'approved' and o.po_type = 'PO' and split_part(o.title, ' siparişi', 1) in ('Hazır Beton ve Çimento', 'Hırdavat ve El Aleti', 'Akaryakıt ve Sarf', 'Sıhhi Tesisat', 'Duvar ve Yalıtım') and pg_temp.h(o.id::text || 'rezerv') < 45) x
   where x.n <= 9 and not exists (select 1 from po_reserves) order by x.made;
update po_reserves set attached_at = least(created_at + interval '4 days', now()) where po_id is not null and attached_at > created_at + interval '4 days';

-- The bank's rate for the days on which the larger orders in foreign money are paid.
insert into forward_rates(org_id, po_id, rate_date, from_currency, to_currency, rate, created_by, created_at)
  select x.org_id, x.id, x.due, x.currency, 'TRY', round(x.spot * (1 + 0.0008 * (x.due - pg_temp.day())), 4), demo_feed.who('MI-03'), least(x.approved + 1, pg_temp.day()) + time '12:10'
    from (select o.id, o.org_id, o.currency, o.delivery_date + 30 as due, o.created_at::date + 6 as approved, acc_fx_rate(o.org_id, o.currency, pg_temp.day()) as spot, row_number() over (order by w.worth desc, o.id) as n from po o join vendors v on v.id = o.vendor_id and coalesce(v.country, 'TR') = 'TR'
            cross join lateral (select sum(l.qty * l.unit_price) as worth from po_lines l where l.po_id = o.id and not l.deleted) w where o.status = 'approved' and o.currency in ('USD', 'EUR') and o.po_type = 'PO' and o.delivery_date > pg_temp.day()) x
   where x.n <= 12 and not exists (select 1 from forward_rates) order by x.due;
commit;

-- Part 3: a diesel tank for every running site, filled from the barrels that stood in the store.
begin;
create or replace function pg_temp.h(k text) returns int language sql immutable as $$ select (hashtext(k) & 2147483647) % 100 $$;
create or replace function pg_temp.day() returns date language sql stable as $$ select coalesce((select max(run_day) from demo_feed.days), core_today()) $$;
create temp table tank on commit drop as
  select w.id as warehouse, w.org_id, p.id as project, p.job_no, b.stock, md5('85tk' || p.job_no)::uuid as id, md5('85lc' || p.job_no)::uuid as place, md5('85tr' || p.job_no)::uuid as doc, c.capacity,
         round(least(c.capacity * case p.job_no when '20005' then 14 else 42 + pg_temp.h(p.job_no || 'dolu') * 46 / 100 end / 100, b.stock * 0.8), -1) as level
    from warehouses w join projects p on p.id = w.project_id and p.is_active and p.job_no like '20%'
    cross join lateral (select sum(floor(s.qty)) as stock from stock_balance s join inventory_items i on i.id = s.inventory_item_id and i.description ilike 'motorin%' where s.warehouse_id = w.id and s.location_id is not null and s.qty >= 1) b
    cross join lateral (select case when b.stock > 60000 then 30000 when b.stock > 15000 then 20000 else 10000 end as capacity) c
   where b.stock >= 4000 and not exists (select 1 from liquid_tanks);
insert into locations(id, warehouse_id, code, org_id) select place, warehouse, 'TNK-01', org_id from tank;
insert into liquid_tanks(id, org_id, name, warehouse_id, location_id, unit, capacity, min_level) select id, org_id, 'Motorin tankı ' || job_no, warehouse, place, 'LT', capacity, capacity * 0.2 from tank;
insert into stock_docs(id, doc_type, number, project_id, doc_date, warehouse_id, to_warehouse_id, transferred_by, notes, created_by, created_at, status, is_liquid, org_id)
  select doc, 'transfer', 'TRF-' || job_no || '-TNK01', project, d.day, warehouse, warehouse, 'Ambar sorumlusu', 'Tank dolumu', demo_feed.who('INS-DP1'), d.day + time '08:15', 'approved', true, org_id
    from tank cross join lateral (select pg_temp.day() - 5 - pg_temp.h(job_no || 'gun') % 6 as day) d;
create temp table fill on commit drop as
  select t.doc, t.org_id, t.warehouse, t.place, q.inventory_item_id, q.location_id, least(q.qty, t.level - q.before) as qty from tank t cross join lateral (
    select s.inventory_item_id, s.location_id, floor(s.qty) as qty, coalesce(sum(floor(s.qty)) over (order by s.qty desc, s.inventory_item_id, s.location_id rows between unbounded preceding and 1 preceding), 0) as before
      from stock_balance s join inventory_items i on i.id = s.inventory_item_id and i.description ilike 'motorin%' where s.warehouse_id = t.warehouse and s.location_id is not null and s.location_id <> t.place and s.qty >= 1) q where q.before < t.level;
insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, org_id)
  select f.doc, f.inventory_item_id, f.warehouse, m.place, m.qty, f.org_id from fill f cross join lateral (values (f.location_id, -f.qty), (f.place, f.qty)) m(place, qty);
commit;

-- Part 4: the machines the company owns, in the books. The register opens with October 2026 and the depreciation of the last two closed months is booked.
begin;
-- Half-yearly rates of the years before the first record (approximate), so that an old machine is not booked at the rate of 2022.
insert into exchange_rates(rate_date, currency, rate_try)
  select x.day::date, c.currency, case c.currency when 'EUR' then x.eur else x.usd end from (values ('2016-01-01', 3.17, 2.92), ('2016-07-01', 3.20, 2.89), ('2017-01-01', 3.71, 3.52), ('2017-07-01', 4.02, 3.52), ('2018-01-01', 4.52, 3.78), ('2018-07-01', 5.35, 4.60), ('2019-01-01', 6.06, 5.28),
     ('2019-07-01', 6.55, 5.75), ('2020-01-01', 6.65, 5.94), ('2020-07-01', 7.69, 6.85), ('2021-01-01', 9.01, 7.34), ('2021-07-01', 10.33, 8.69), ('2022-01-01', 15.09, 13.32)) x(day, eur, usd) cross join (values ('EUR'), ('USD')) c(currency)
   where not exists (select 1 from exchange_rates r where r.currency = c.currency and r.rate_date = x.day::date);
do $$
declare v_first date := '2026-10-01'; v record; q record;
begin
  if exists (select 1 from acc_fixed_assets) then return; end if;
  perform demo_feed.act_as(demo_feed.who('MI-01'));
  perform acc_assets_from_equipment(v_first, 60);
  perform demo_feed.act_as(null);
  select sum(a.cost) filter (where c.code = '253') as machines, sum(a.cost) filter (where c.code = '254') as vehicles, sum(a.opening_amount) as worn into v from acc_fixed_assets a join acc_accounts c on c.id = a.account_id;
  perform demo_feed.je(v_first - 1, 'Demirbaş listesinin açılışı', jsonb_build_array(jsonb_build_object('code', '253', 'amount', v.machines), jsonb_build_object('code', '254', 'amount', v.vehicles), jsonb_build_object('code', '257', 'amount', -v.worn), jsonb_build_object('code', '570', 'amount', v.worn - v.machines - v.vehicles)));
  for q in select p.id from acc_periods p where p.start_date >= v_first and p.end_date < date_trunc('month', core_today()) order by p.start_date loop
    perform demo_feed.act_as(demo_feed.who('MI-01'));
    perform acc_depreciation_run(q.id);
    perform demo_feed.act_as(null);
  end loop;
end $$;
commit;

-- Part 5: documents asked from the suppliers of equipment; the daily flow played over the last five months.
do $$
declare v_day date := coalesce((select max(run_day) from demo_feed.days), core_today()); d date;
begin
  if exists (select 1 from dc_sd_packages) then return; end if;
  for d in select g::date from generate_series(v_day - 150, v_day, interval '1 day') g loop perform demo_feed.supplier_docs(d); end loop;
end $$;

-- Part 6: the head of purchasing decides on blanket agreements, deviations and the qualification of suppliers (the profile comes with 0159).
insert into member_profiles(org_id, member_id, profile_id)
  select m.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id = demo_feed.who('SA-MD')
   where a.code = 'purchasing_lead' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

-- Part 7: the calls about late orders had stopped in the middle of the month; the working days since then are caught up.
do $$
declare v_day date := coalesce((select max(run_day) from demo_feed.days), core_today()); d date;
begin
  for d in select g::date from generate_series(greatest(v_day - 28, (select max(created_at)::date + 1 from expediting_log)), v_day, interval '1 day') g loop perform demo_feed.calls(d); end loop;
end $$;
