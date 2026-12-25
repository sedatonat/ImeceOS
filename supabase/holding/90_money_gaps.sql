-- Money (0166): the statements of the three banks since November, the clients who are late, the last account of four finished subcontracts, and what the motorway really costs against its bid.
-- Fictitious demo data, team accounts only (docs/organizasyon/EKIP.md). Everything is built on the vouchers, invoices and subcontracts that are already there.
-- Run after supabase/demo_daily_feed.sql: the working days are played with its functions, which carry everything on from tomorrow. Running it again adds nothing.
begin;
create function pg_temp.o() returns uuid language sql immutable as $$ select '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'::uuid $$;
create function pg_temp.w(p text) returns uuid language sql stable as $$ select user_id from hr_employees where position_code = p and org_id = pg_temp.o() $$;

-- What the contracts give us when the client pays late: interest in per cent a year, and the days after which the work may stop
update ct_terms t set late_pct = w.pct, stop_days = w.days from (values ('20001', 42::numeric, 45), ('20002', 7.5, 56), ('20003', 42, 60), ('20004', 8, 45), ('20005', 7.5, 56), ('20006', 42, 45), ('20007', 9, 30), ('20008', 7, 56), ('20009', 42, 60), ('20010', 7, 56), ('20011', 42, 60), ('20012', 9, 30)) w(job, pct, days)
  join projects p on p.job_no = w.job and p.org_id = pg_temp.o() where t.project_id = p.id and t.late_pct is null and t.stop_days is null;

do $$
declare c record; ls jsonb; v_open numeric; v_sum numeric; d date; v_today date := core_today(); v_typo text; v_first text; f record; v uuid; r record;
begin
  -- ── Bank statements ──
  if not exists (select 1 from acc_statements where org_id = pg_temp.o()) then
    insert into acc_statement_rules(org_id, words, side, account_id, says, created_by, created_at)
      select a.org_id, w.words, w.side, a.id, w.says, pg_temp.w('MI-01'), '2026-12-01 10:05+03' from (values ('MASRAFI', 'out', '653', 'Havale ve EFT masrafı'), ('HESAP İŞLETİM', 'out', '653', 'Hesap işletim ücreti'), ('MEVDUAT FAİZİ', 'in', '642', 'Vadesiz mevduat faizi'), ('FAİZ STOPAJI', 'out', '193', 'Faiz stopajı')) w(words, side, code, says)
        join acc_accounts a on a.code = w.code and a.org_id = pg_temp.o();
    perform demo_feed.act_as(pg_temp.w('MI-01'));
    for c in select x.* from acc_cash_accounts x where x.kind = 'bank' and x.is_active and x.org_id = pg_temp.o() loop
      ls := demo_feed.at_bank(c.id, '2026-11-01', '2026-11-30');
      select coalesce(sum(case when c.currency = 'TRY' then l.debit - l.credit else sign(l.debit - l.credit) * coalesce(l.amount_fc, 0) end), 0) into v_open from acc_journal_lines l join acc_journals j on j.id = l.journal_id and j.status = 'posted' where l.account_id = c.account_id and j.entry_date < '2026-11-01';
      -- a payment of the last days of October reached the bank in November
      select sum((x->>'amount')::numeric), v_open - coalesce(sum((x->>'amount')::numeric) filter (where (x->>'before')::boolean), 0) into v_sum, v_open from jsonb_array_elements(ls) x;
      perform acc_statement_add(jsonb_build_object('account', c.id, 'from', '2026-11-01', 'to', '2026-11-30', 'opening', v_open, 'closing', v_open + v_sum, 'file', 'ekstre-' || lower(c.currency) || '-2026-11.xlsx', 'hash', md5(c.id::text || '2026-11'), 'lines', ls));
    end loop;
    -- two things to look at: an amount with two digits in the wrong order, and a tenant who paid without a word
    select substring(b.text from 'fatura (\S+)') into v_typo from acc_cash_accounts x cross join lateral acc__bank_lines(x.org_id, x.id, v_today - 9, v_today - 2) b where x.kind = 'bank' and x.currency = 'TRY' and x.org_id = pg_temp.o() and b.source_table = 'fin_payments' and b.text ~ 'fatura \S+' and demo_feed.pct('bank:miss:' || b.id) >= 3
      and substr(abs(b.amount)::text, 2, 1) <> substr(abs(b.amount)::text, 3, 1) order by abs(b.amount) limit 1;
    select i.id::text into v_first from acc_sales_invoices i join acc_parties p on p.id = i.party_id where i.org_id = pg_temp.o() and i.status = 'issued' and i.currency = 'TRY' and i.due_date < v_today - 30 and exists (select 1 from re_deals e where e.party_id = p.id) order by i.due_date limit 1;
    for d in select g::date from generate_series(date '2026-12-01', v_today, '1 day') g loop
      perform set_config('demo.bank_typo', coalesce(v_typo, ''), true);
      if d = v_today then perform set_config('demo.bank_first', coalesce(v_first, ''), true); end if;
      perform demo_feed.statements(d);
    end loop;
    perform set_config('demo.bank_typo', '', true), set_config('demo.bank_first', '', true);
    -- the play wrote everything today; the records carry the morning they stand for
    update acc_statements s set created_at = core_next_workday(s.org_id, s.to_on + 1) + time '06:20' + demo_feed.pct(s.id::text) * interval '30 seconds' where s.org_id = pg_temp.o();
    update acc_statement_links k set linked_at = s.created_at + interval '4 minutes' from acc_statement_lines l join acc_statements s on s.id = l.statement_id where l.id = k.line_id and k.org_id = pg_temp.o();
    update acc_statement_lines l set note = 'Bankaya soruldu, dekont bekleniyor', noted_by = pg_temp.w('MI-03'), noted_on = v_today - 2 where l.org_id = pg_temp.o() and l.ref like 'TM%' and not exists (select 1 from acc_statement_links k where k.line_id = l.id);
  end if;

  -- ── Clients who are late ──
  if not exists (select 1 from acc_chases where org_id = pg_temp.o()) then
    for d in select g::date from generate_series(date '2026-09-01', v_today, '1 day') g loop perform demo_feed.chases(d); end loop;
    perform demo_feed.act_as(pg_temp.w('MI-01'));
    -- one client does not agree with a price adjustment
    select i.id, i.party_id into r from acc_sales_invoices i join acc_parties p on p.id = i.party_id where i.org_id = pg_temp.o() and i.status = 'issued' and p.name like 'Orta Volga%' and i.due_date < v_today order by i.due_date desc limit 1;
    if r.id is not null then perform acc_chase_add(jsonb_build_object('party', r.party_id, 'invoice', r.id, 'kind', 'dispute', 'on', v_today - 8, 'person', 'Irina Petrova', 'says', 'Fiyat farkı tablosuna itiraz ettiler, endeks hesabını yeniden istediler.')); end if;
    update acc_chases x set created_at = x.on_day + time '08:15' + demo_feed.pct(x.id::text) * interval '3 minutes' where x.org_id = pg_temp.o();
  end if;
  perform demo_feed.act_as(null);

  -- ── The last account with four subcontractors ──
  if not exists (select 1 from fin_finals where org_id = pg_temp.o()) then
    for f in select w.*, p.id as po, p.project_id from (values
        ('20009', 'CIV1', date '2026-02-16', date '2025-12-31', 12, 2.5::numeric, 6), ('20009', 'M100', '2026-03-09', '2025-12-31', 24, 2.5, 3), ('20010', 'CIV1', '2025-09-15', '2025-07-31', 18, 2.5, 6)) w(job, wps, opened, taken, months, keep, marks)
        join projects j on j.job_no = w.job and j.org_id = pg_temp.o() join po p on p.project_id = j.id and p.po_type = 'SC' and p.number like '%' || w.wps || '%' loop
      perform demo_feed.act_as(pg_temp.w('PL-01'));
      select * into r from fin_final_list(f.po);
      v := fin_final_save(jsonb_build_object('po', f.po, 'taken_on', f.taken));
      perform fin_final_save(jsonb_build_object('id', v, 'taken_on', f.taken, 'defects_until', (f.taken + make_interval(months => f.months))::date, 'keep_pct', f.keep, 'owner', pg_temp.w('PL-01')));
      insert into fin_final_marks(final_id, key, org_id, done_on, note, done_by) select v, k.key, pg_temp.o(), f.opened + 9 * k.n::int, k.note, pg_temp.w('PL-01') from unnest(array['measure', 'papers', 'sgk', 'wages', 'site', 'release'], array['Son metraj iki tarafça imzalandı', null, 'İlişiksizlik yazısı geldi', null, 'Konteynerler ve kalıp söküldü', null]) with ordinality k(key, note, n) where k.n <= f.marks;
      insert into fin_final_points(org_id, final_id, what, theirs, ours, settled, settled_on, why, created_by, created_at)
        select pg_temp.o(), v, x.what, round(r.work * x.a, -2), round(r.work * x.b, -2), case when f.job = '20010' or f.wps = 'CIV1' or x.n = 1 then round(r.work * (x.b + (x.a - x.b) * 0.4), -2) end, case when f.job = '20010' or f.wps = 'CIV1' or x.n = 1 then f.opened + 40 + x.n * 11 end, case when f.job = '20010' or f.wps = 'CIV1' or x.n = 1 then 'Ortak ölçüm yapıldı, iki taraf bu tutarda anlaştı' end, pg_temp.w('PL-01'), f.opened + 3 + x.n * interval '1 hour'
          from (values (1, 'Temel altı fazla kazı ve dolgu', 0.0061, 0.0018), (2, 'Çizim gecikmesi yüzünden bekleyen ekip', 0.0094, 0.0), (3, 'Beton yüzey tamirleri', -0.0004, -0.0031), (4, 'Fiyat farkı endeksinin son iki ayı', 0.0039, 0.0022)) x(n, what, a, b) where not (f.wps = 'M100' and x.n = 3);
      -- what the points explain, and for one of them something nobody has written down yet
      update fin_finals set theirs = round(r.work + r.extra + (select sum(theirs) from fin_final_points where final_id = v) + case when f.job = '20009' and f.wps = 'M100' then r.work * 0.011 else 0 end, -2) where id = v;
      update fin_finals set opened_on = f.opened, created_at = f.opened + time '10:00', updated_at = null, updated_by = null where id = v;
      if f.job = '20010' or f.wps = 'CIV1' then
        perform demo_feed.act_as(pg_temp.w('MI-MD'));
        perform fin_final_agree(jsonb_build_object('id', v, 'agreed', round(r.work + r.extra + (select sum(settled) from fin_final_points where final_id = v), 2), 'on', case when f.job = '20010' then v_today - 9 else v_today - 1 end, 'signed_by', coalesce((select x.contact_name from vendors x where x.id = r.vendor_id), r.vendor)));
      end if;
      if f.job = '20010' then
        perform demo_feed.act_as(pg_temp.w('PL-01'));
        insert into demo_feed.log(run_day, project_id, table_name, row_id) values (v_today - 2, f.project_id, 'hakedis', fin_final_bill(v));
      end if;
    end loop;
    perform demo_feed.act_as(null);
  end if;
end $$;

-- ── What the motorway really costs, against the unit prices of the bid ──
insert into td_actuals(item_id, org_id, unit_cost, qty, source, note, on_day, entered_by)
select i.id, i.org_id, round((coalesce(i.labour_hours, 0) * coalesce(f.labour_rate, 0) + coalesce(i.material, 0) + coalesce(i.machine, 0) + coalesce(i.subcontract, 0)) * (0.93 + (demo_feed.pct('held' || i.sort) % 34) / 100.0), 2), round(i.qty * (0.96 + (demo_feed.pct('grown' || i.sort) % 14) / 100.0), 1),
       (array['orders', 'bills', 'site', 'typed'])[1 + demo_feed.pct('from' || i.sort) % 4], null, date '2026-12-15', pg_temp.w('PL-02')
  from td_items i join td_files f on f.tender_id = i.tender_id join projects p on p.id = f.project_id and p.org_id = pg_temp.o() where demo_feed.pct('known' || i.sort) < 78 on conflict do nothing;
commit;
