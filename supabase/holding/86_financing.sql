-- Financing (0162): three banks and a leasing company with their limits, five loans, a lease, two questions to the banks with their offers, five letters of credit, the commission of the guarantee letters,
-- and the weekly forecasts of the last months, so that "Did the forecast hold?" has something to say. Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md).
-- Run after supabase/demo_daily_feed.sql, whose functions carry instalments, commissions and letters of credit on from tomorrow. Running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.i(k text) returns uuid language sql immutable as $$ select ('b'||substr(md5('fn86:'||k),2))::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;
create function pg_temp.job(p text) returns uuid language sql stable as $$ select id from projects where job_no = p and org_id = pg_temp.o() $$;

insert into member_profiles(org_id, member_id, profile_id)
select a.org_id, m.id, a.id from access_profiles a join org_members m on m.org_id = a.org_id and m.user_id in (pg_temp.w('MI-03'), pg_temp.w('MI-MD'), pg_temp.w('GMY-MAL'))
 where a.org_id = pg_temp.o() and a.code = 'financing_staff' and not exists (select 1 from member_profiles x where x.member_id = m.id and x.profile_id = a.id);

-- ───────────── Banks and limits ─────────────
insert into fn_banks(id, org_id, name, kind, contact, phone, note, created_by, created_at)
select pg_temp.i('b:'||b.k), pg_temp.o(), b.name, b.kind, b.contact, b.phone, b.note, pg_temp.w('MI-MD'), b.at::timestamptz
  from (values ('demo','Demo Banka','bank','Serpil Aydemir','0212 000 10 20','Limit yazısı her yıl şubat sonunda yenilenir.','2024-02-20 10:00+03'),
    ('katilim','Örnek Katılım Bankası','bank','Levent Uysal','0216 000 30 40','Teminat mektubunda komisyonu en düşük banka.','2026-06-24 11:30+03'),
    ('kiyi','Kıyı Bankası','bank','Nihal Tan','0212 000 50 60',null,'2025-01-28 14:00+03'),
    ('lease','Demo Leasing','lessor','Orkun Baş','0212 000 70 80',null,'2025-03-03 09:40+03')) b(k,name,kind,contact,phone,note,at)
on conflict do nothing;
insert into fn_limits(id, org_id, bank_id, kind, currency, amount, valid_until, note, updated_by, updated_at)
select pg_temp.i('l:'||l.b||l.kind), pg_temp.o(), pg_temp.i('b:'||l.b), l.kind, l.cur, l.amount, l.until::date, l.note, pg_temp.w('MI-MD'), l.at::timestamptz
  from (values ('demo','all','TRY',14000000000,'2027-02-28','Aile kefaletiyle','2026-02-26 15:10+03'),('demo','guarantee','TRY',12500000000,'2027-02-28',null,'2026-02-26 15:10+03'),('demo','loan','TRY',1500000000,'2027-02-28',null,'2026-02-26 15:10+03'),
    ('katilim','guarantee','TRY',3000000000,'2027-06-30','Henüz mektup alınmadı','2026-06-24 11:35+03'),('katilim','loan','USD',10000000,'2027-06-30',null,'2026-06-24 11:35+03'),('katilim','letter','USD',40000000,'2027-06-30',null,'2026-06-24 11:35+03'),
    ('kiyi','all','TRY',1200000000,'2027-01-31',null,'2026-01-29 10:20+03'),('kiyi','loan','TRY',500000000,'2027-01-31',null,'2026-01-29 10:20+03'),('kiyi','letter','EUR',15000000,'2027-01-31',null,'2026-01-29 10:20+03'),
    ('lease','lease','EUR',6000000,'2027-12-31',null,'2025-03-03 09:45+03')) l(b,kind,cur,amount,until,note,at)
on conflict do nothing;
-- What the bank takes for the letters we gave: less for hard currency, a little more for an advance payment guarantee
update fin_bonds set commission_pct = case when currency = 'TRY' then 1.8 else 1.1 end + case bond_type when 'advance' then 0.2 when 'warranty' then -0.2 else 0 end, commission_every = 3 where org_id = pg_temp.o() and direction = 'given' and commission_pct is null;

-- ───────────── Loans, the lease and the offers ─────────────
do $$
declare v_org uuid := pg_temp.o(); clerk uuid := pg_temp.w('MI-03'); boss uuid := pg_temp.w('GMY-MAL'); a uuid; n uuid; x record; r numeric; v_try uuid := demo_feed.till('TRY');
begin
  if exists (select 1 from fn_loans where org_id = v_org) then return; end if;
  -- The money of this one has stood on account 400 since the summer; until now a line typed into the weekly cash stood for its instalments
  perform demo_feed.act_as(clerk);
  a := fn_loan_save(null, jsonb_build_object('running', true, 'bank_id', pg_temp.i('b:demo'), 'title', 'İşletme sermayesi kredisi', 'number', 'DB-2026-7741', 'amount', 880000000, 'rate', 1.905, 'rate_per', 'month', 'plan', 'equal', 'every', 1, 'months', 24, 'tax_pct', 5, 'start_on', '2026-12-24', 'account', '400',
    'collateral', 'Aile kefaleti, Tuzla arsası ipoteği', 'note', 'Temmuz, ekim ve aralıkta alınan krediler 24 Aralık’ta tek plana bağlandı.'), demo_feed.loan_plan(880000000, 1.905, 5, '2026-12-24', '2027-01-15', 24));
  delete from fin_cash_lines where org_id = v_org and name = 'Demo Banka kredisi taksiti';
  -- Paid back early on the same day; its interest was paid from the account every quarter
  a := fn_loan_save(null, jsonb_build_object('running', true, 'bank_id', pg_temp.i('b:demo'), 'title', 'Bahar dönemi kredisi', 'number', 'DB-2026-5120', 'amount', 500000000, 'rate', 2.6, 'rate_per', 'month', 'plan', 'interest', 'every', 3, 'months', 12, 'tax_pct', 5, 'start_on', '2026-04-01', 'account', '400',
    'note', 'Vadesinden üç ay önce kapatıldı.'), jsonb_build_array(jsonb_build_object('due_on', '2026-07-01', 'principal', 0, 'interest', 39000000, 'tax', 1950000), jsonb_build_object('due_on', '2026-10-01', 'principal', 0, 'interest', 39000000, 'tax', 1950000), jsonb_build_object('due_on', '2026-12-24', 'principal', 500000000, 'interest', 36400000, 'tax', 1820000)));
  for x in select id, due_on from fn_dues where loan_id = a order by no loop perform fn_due_pay(x.id, jsonb_build_object('on', x.due_on, 'book', false)); end loop;
  -- Tower cranes on a lease: twenty of thirty-six instalments are paid; what is left goes into the books today, so that the next ones find their account
  a := fn_loan_save(null, jsonb_build_object('running', true, 'bank_id', pg_temp.i('b:lease'), 'kind', 'lease', 'title', 'Üç kule vinç', 'number', 'DL-25-0318', 'currency', 'EUR', 'amount', 2400000, 'rate', 6.9, 'rate_per', 'year', 'plan', 'equal', 'every', 1, 'months', 36, 'tax_pct', 0, 'start_on', '2025-03-20', 'account', '309', 'project_id', pg_temp.job('20001'),
    'note', 'Son taksitten sonra vinçler 1 avroya devralınacak.'), demo_feed.loan_plan(2400000, 0.575, 0, '2025-03-20', '2025-05-05', 36));
  for x in select id, due_on from fn_dues where loan_id = a and due_on <= date '2026-12-24' order by no loop perform fn_due_pay(x.id, jsonb_build_object('on', x.due_on, 'book', false)); end loop;
  select acc_fx_rate(v_org, 'EUR', '2025-03-20') into r;
  select round(sum(principal), 2) as fc into x from fn_dues where loan_id = a and paid_on is null;
  perform demo_feed.act_as(null);
  perform demo_feed.je('2026-12-25', 'Leasing borcunun açılışı · Üç kule vinç', jsonb_build_array(jsonb_build_object('code', '260', 'amount', round(x.fc * r, 2)), jsonb_build_object('code', '309', 'amount', -round(x.fc * r, 2), 'currency', 'EUR', 'rate', r, 'fc', x.fc)));
  -- A short loan at the second bank, for the weeks until the January claims are paid
  perform demo_feed.act_as(clerk);
  a := fn_loan_save(null, jsonb_build_object('bank_id', pg_temp.i('b:kiyi'), 'title', 'Ocak maaş ve vergi kredisi', 'number', 'KB-88213', 'amount', 150000000, 'rate', 2.35, 'rate_per', 'month', 'plan', 'end', 'every', 1, 'months', 1, 'tax_pct', 5, 'fee', 375000, 'start_on', '2026-12-25', 'account', '300'),
    jsonb_build_array(jsonb_build_object('due_on', '2027-01-27', 'principal', 150000000, 'interest', 3877500, 'tax', 193875)));
  perform demo_feed.act_as(boss); perform fn_choose(a);
  perform demo_feed.act_as(clerk); perform fn_loan_money(a, jsonb_build_object('on', '2026-12-25', 'account', v_try));

  -- Decided a week ago: three offers for the new machines, the money comes in January
  n := pg_temp.i('n:machines');
  insert into fn_needs(id, org_id, title, project_id, currency, amount, needed_on, note, created_by, created_at) values (n, v_org, 'Beton pompası ve mobil vinç alımı', pg_temp.job('20005'), 'USD', 6000000, '2027-01-14', 'İki beton pompası, bir 200 tonluk mobil vinç. Gelir dolar olduğu için kredi de dolar istendi.', clerk, timestamptz '2026-12-07 10:15+03');
  for x in select * from (values ('demo',8.4,'year',24,'equal',1,120000,'Ekipman rehni','İşlem masrafı %2',0), ('kiyi',9.1,'year',24,'equal',1,15000,'Ekipman rehni',null,0), ('katilim',8.6,'year',24,'equal',1,0,'Ekipman rehni','Kâr payı oranı sabit',1)) t(b,rate,per,months,plan,every,fee,collateral,note,pick) order by pick loop
    a := fn_loan_save(null, jsonb_build_object('bank_id', pg_temp.i('b:'||x.b), 'need_id', n, 'title', 'Beton pompası ve mobil vinç alımı', 'currency', 'USD', 'amount', 6000000, 'rate', x.rate, 'rate_per', x.per, 'plan', x.plan, 'every', x.every, 'months', x.months, 'tax_pct', 0, 'fee', x.fee, 'start_on', '2027-01-14', 'account', '400', 'project_id', pg_temp.job('20005'),
      'collateral', x.collateral, 'note', x.note), demo_feed.loan_plan(6000000, x.rate / 12, 0, '2027-01-14', '2027-02-14', x.months));
  end loop;
  perform demo_feed.act_as(boss); perform fn_choose(a);
  update fn_needs set closed_on = '2026-12-18' where id = n;
  -- Still open: the lowest rate is not the cheapest one, and a loan in dollars depends on the exchange rate
  n := pg_temp.i('n:bridge');
  insert into fn_needs(id, org_id, title, project_id, currency, amount, needed_on, note, created_by, created_at) values (n, v_org, 'Nehir Köprüsü işletme sermayesi', pg_temp.job('20005'), 'TRY', 300000000, '2027-02-10', 'İşveren 60 günde ödüyor; şubat ve martta çelik ve beton faturaları üst üste geliyor.', clerk, timestamptz '2026-12-21 09:30+03');
  perform demo_feed.act_as(clerk);
  for x in select * from (values ('demo','TRY',300000000,2.1,'month',5,4500000,'Aile kefaleti','Dosya masrafı %1,5'), ('kiyi','TRY',300000000,2.02,'month',5,9600000,'Hakediş temliki','Komisyon ve dosya masrafı %3,2 peşin kesiliyor'), ('katilim','TRY',300000000,2.18,'month',5,0,'Aile kefaleti','Masraf yok, kâr payı oranı sabit'), ('katilim','USD',8700000,9.4,'year',0,43500,'Hakediş temliki','Dolar seçeneği')) t(b,cur,amount,rate,per,tax,fee,collateral,note) loop
    perform fn_loan_save(null, jsonb_build_object('bank_id', pg_temp.i('b:'||x.b), 'need_id', n, 'title', 'Nehir Köprüsü işletme sermayesi', 'currency', x.cur, 'amount', x.amount, 'rate', x.rate, 'rate_per', x.per, 'plan', 'equal', 'every', 1, 'months', 12, 'tax_pct', x.tax, 'fee', x.fee, 'start_on', '2027-02-10', 'account', '300', 'project_id', pg_temp.job('20005'),
      'collateral', x.collateral, 'note', x.note), demo_feed.loan_plan(x.amount, case x.per when 'year' then x.rate / 12 else x.rate end, x.tax, '2027-02-10', '2027-03-10', 12));
  end loop;
  perform demo_feed.act_as(null);
  update fn_loans set created_at = case when need_id = n then timestamptz '2026-12-23 15:20+03' when need_id is not null then timestamptz '2026-12-14 16:40+03' else least(created_at, start_on + time '11:00') end where org_id = v_org;
end $$;

-- ───────────── Letters of credit ─────────────
insert into fn_letters(id, org_id, bank_id, number, po_id, vendor_id, project_id, goods, currency, amount, over_pct, opened_on, ship_by, valid_until, present_days, pay_days, papers, status, note, created_by, created_at)
select pg_temp.i('c:'||c.po), pg_temp.o(), pg_temp.i('b:'||c.b), c.number, p.id, p.vendor_id, p.project_id, c.goods, p.currency, coalesce(c.amount, round(t.net, 2)), c.over, c.opened::date, c.ship::date, c.until::date, 21, c.pay,
    E'Ticari fatura, 3 asıl\nTam takım deniz konşimentosu\nMenşe şahadetnamesi\nÇeki listesi\nSigorta poliçesi', c.status, c.note, pg_temp.w('MI-03'), c.at::timestamptz
  from (values ('20002-200-PO-M100-00360','katilim','AKR-2026-0041','Klima santrali 20.000 m3/h',null::numeric,5,'2026-11-25','2027-01-06','2027-01-27',0,'open',null,'2026-11-18 11:00+03'),
    ('20002-200-PO-M100-00380','katilim','AKR-2026-0040','Kelebek vana DN100',null,5,'2026-11-20','2026-12-15','2027-01-05',30,'open',null,'2026-11-16 09:30+03'),
    ('20007-200-PO-E100-00168','kiyi','AKR-2026-0039','N2XH kablo 3x2,5',369301.03,0,'2026-11-05','2026-12-05','2026-12-26',60,'open',null,'2026-10-30 15:45+03'),
    ('20008-200-PO-E100-00277','katilim','AKR-2026-0038','AG dağıtım panosu',null,5,'2026-11-03','2026-11-28','2026-12-19',0,'closed',null,'2026-10-28 10:10+03'),
    ('20008-200-PO-M100-00289','katilim',null,'Jet fan',null,5,null,'2027-02-20','2027-03-15',30,'asked','Proforma bankada, metin tedarikçiyle konuşuluyor.','2026-12-22 14:20+03')) c(po,b,number,goods,amount,over,opened,ship,until,pay,status,note,at)
  join po p on p.number = c.po and p.org_id = pg_temp.o() cross join lateral (select sum(l.qty * l.unit_price) as net from po_lines l where l.po_id = p.id and not l.deleted) t
on conflict do nothing;
-- What these orders say about the payment: one line, against documents (the sample plan was 20 % advance, 70 % on delivery, 10 % retention)
select demo_feed.by_letter(c.id) from fn_letters c where c.org_id = pg_temp.o();
-- The documents: one set waits for its day, one belongs to an invoice, one was paid at sight (before the books of the module, so without an entry)
insert into fn_letter_draws(id, org_id, letter_id, docs_on, amount, pay_on, invoice_id, remark, paid_on, cash_account_id, created_by, created_at)
select pg_temp.i('d:'||d.po), c.org_id, c.id, d.docs::date, c.amount, d.pay::date, case when d.inv then (select i.id from invoices i where i.po_id = c.po_id and i.currency = c.currency and i.status in ('received','matched','approved') order by i.invoice_date limit 1) end, d.remark, d.paid::date, case when d.paid is not null then demo_feed.till(c.currency) end, pg_temp.w('MI-03'), d.docs::date + time '14:30'
  from (values ('20002-200-PO-M100-00380','2026-12-21','2027-01-20',false,'Çeki listesindeki ağırlık konşimentodan farklıydı; tedarikçi düzeltilmişini gönderdi.',null),('20007-200-PO-E100-00168','2026-12-10','2027-02-08',true,null,null),('20008-200-PO-E100-00277','2026-12-03','2026-12-10',false,null,'2026-12-10')) d(po,docs,pay,inv,remark,paid)
  join fn_letters c on c.id = pg_temp.i('c:'||d.po)
on conflict do nothing;

-- ───────────── The forecasts of the last thirteen Mondays ─────────────
-- What happened, seen some weeks before: the farther away, the more a client was expected to pay and the less a supplier; for the weeks still to come the forecast of today.
do $$
declare v_org uuid := pg_temp.o(); v_today date := core_today(); v_mon date := v_today - (extract(isodow from v_today)::int - 1);
begin
  if exists (select 1 from fin_cash_shots where org_id = v_org and taken_on < v_mon) then return; end if;
  perform demo_feed.act_as(pg_temp.w('MI-MD'));
  insert into fin_cash_shots(org_id, taken_on, currency, opening, weeks)
    with real as materialized (select h.currency, h.week, h.kind, h.amount from fin_cash_happened(v_mon - 91) h where h.kind <> 'exchange' and h.week < v_mon),
      ahead as materialized (select i.currency, i.plan_on - (extract(isodow from i.plan_on)::int - 1) as week, i.kind, sum(i.amount) as amount from fin_cash_items(v_mon + 90) i where not i.held group by 1, 2, 3),
      f as (select * from real union all select * from ahead where week >= v_mon),
      s as (select m::date as mon, c.currency from generate_series(v_mon - 84, v_mon, interval '1 week') m cross join (select distinct currency from acc_cash_accounts where org_id = v_org and kind = 'bank' and is_active) c),
      w as (select s.mon, s.currency, (s.mon + k * 7) as week, k from s cross join generate_series(0, 12) k),
      e as (select w.mon, w.currency, w.week, f.kind, round(f.amount * (1 + least(w.k, 6) / 4.0 * case when f.kind in ('clients', 'next_billings') then 0.24 when f.kind = 'property' then 0.12 when f.kind in ('suppliers', 'orders', 'usual') then -0.16 when f.kind = 'subcontractors' then 0.07 when f.kind in ('taxes', 'payroll', 'loans') then 0.01 else -0.05 end
          + (demo_feed.pct(w.mon::text || w.week || f.kind || w.currency) - 50) / 1000.0), 2) as amount from w join f on f.currency = w.currency and f.week = w.week)
    select v_org, w.mon, w.currency, round(demo_feed.bank(w.currency, w.mon - 1), 2), jsonb_agg(jsonb_build_object('week', w.week, 'by', coalesce((select jsonb_object_agg(e.kind, e.amount) from e where e.mon = w.mon and e.currency = w.currency and e.week = w.week), '{}')) order by w.week) from w group by 1, 2, 3
  on conflict do nothing;
  perform demo_feed.act_as(null);
end $$;
commit;
