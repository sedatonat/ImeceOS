-- İmece Holding: two figures of the years before the daily play were wrong. This file only brings the functions; nothing changes until one of them is called.
--
-- 1. Material was booked twice: as the invoices of the suppliers and once more as a monthly direct cost of the same package (30_finance.sql, 977 records). Every project looked far over its budget and the company made a loss every year.
--    The second booking goes. What its vouchers took out of the bank becomes what a holding does with spare cash: money sent to the companies of the group (account 133). Bank balances stay as they are.
--    The two finished projects also stop expecting what is left of their budget to be spent.
--        select demo_feed.material_once();      undo: select demo_feed.give_back_figures('material');
-- 2. Every machine burned the same 12 to 15 litres an hour, the tower crane and the total station too, and nobody wrote fuel after 12 December. Each day now carries what the machine needs for its hours, as the daily play writes it, and the monthly charges follow.
--        select demo_feed.fuel_as_worked();     undo: select demo_feed.give_back_figures('fuel');
begin;
create table if not exists demo_feed.figures_backup (id bigint generated always as identity primary key, what text not null, tbl text not null, was jsonb not null, at timestamptz not null default now());

create or replace function demo_feed.material_once() returns jsonb language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare o uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; v_acc uuid; n int; v numeric; b int;
begin
  if exists (select 1 from demo_feed.figures_backup where what = 'material') then raise exception 'The material was put right already.'; end if;
  drop table if exists pg_temp.mc;
  create temp table mc on commit drop as select d.id, j.id as voucher, 'Grup şirketine nakit aktarımı · ' || to_char(j.entry_date, 'MM/YYYY') as txt from fin_direct_costs d join acc_journals j on j.source_table = 'fin_direct_costs' and j.source_id = d.id and j.kind = 'auto' and j.reversed_by is null
    where d.org_id = o and d.import_batch = 'AH30' and d.cost_type = 'MAT' and d.source = 'demo';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'No material cost was found.'; end if;
  select id into v_acc from acc_accounts where org_id = o and code = '133';
  if v_acc is null then
    insert into acc_accounts(org_id, code, name, kind, party_mode, allow_sub, is_system) values (o, '133', 'Bağlı ortaklıklardan alacaklar', 'asset', 'optional', true, true) returning id into v_acc;
    insert into demo_feed.figures_backup(what, tbl, was) values ('material', 'acc_accounts', jsonb_build_object('id', v_acc));
  end if;
  set local session_replication_role = replica;  -- closed months stay closed, no notice and no new voucher
  insert into demo_feed.figures_backup(what, tbl, was) select 'material', 'fin_direct_costs', to_jsonb(d) from fin_direct_costs d join mc on mc.id = d.id;
  insert into demo_feed.figures_backup(what, tbl, was) select 'material', 'work_events', to_jsonb(w) from work_events w join mc on w.record_type = 'fin_direct_costs' and w.record_id = mc.id::text;
  insert into demo_feed.figures_backup(what, tbl, was) select 'material', 'acc_journals', jsonb_build_object('id', j.id, 'description', j.description, 'kind', j.kind, 'source_table', j.source_table, 'source_id', j.source_id) from acc_journals j join mc on mc.voucher = j.id;
  insert into demo_feed.figures_backup(what, tbl, was) select 'material', 'acc_journal_lines', jsonb_build_object('id', l.id, 'account_id', l.account_id, 'project_id', l.project_id, 'wps_code', l.wps_code, 'description', l.description) from acc_journal_lines l join mc on mc.voucher = l.journal_id;
  insert into demo_feed.figures_backup(what, tbl, was) select distinct on (s.id) 'material', 'acc_statement_lines', jsonb_build_object('id', s.id, 'text', s.text) from acc_statement_lines s join acc_statement_links k on k.line_id = s.id join acc_journal_lines l on l.id = k.journal_line_id join mc on mc.voucher = l.journal_id;
  select sum(l.debit) into v from acc_journal_lines l join mc on mc.voucher = l.journal_id;
  update acc_statement_lines s set text = 'GİDEN EFT GRUP ŞİRKETİ CARİ HESAP ' || right(mc.txt, 7) from acc_statement_links k join acc_journal_lines l on l.id = k.journal_line_id join mc on mc.voucher = l.journal_id where k.line_id = s.id;
  get diagnostics b = row_count;
  update acc_journal_lines l set description = mc.txt, project_id = null, wps_code = null, account_id = case when l.debit > 0 then v_acc else l.account_id end from mc where mc.voucher = l.journal_id;
  update acc_journals j set description = mc.txt, kind = 'manual', source_table = null, source_id = null from mc where mc.voucher = j.id;
  insert into demo_feed.figures_backup(what, tbl, was) select 'material', 'fin_forecast', jsonb_build_object('project_id', f.project_id, 'wps_code', f.wps_code, 'method', f.method) from fin_forecast f join projects p on p.id = f.project_id where p.org_id = o and p.job_no in ('20009', '20010') and f.method = 'auto' and f.pct_complete = 100;
  update fin_forecast f set method = 'performance' from projects p where p.id = f.project_id and p.org_id = o and p.job_no in ('20009', '20010') and f.method = 'auto' and f.pct_complete = 100;
  delete from work_events w using mc where w.record_type = 'fin_direct_costs' and w.record_id = mc.id::text;
  delete from fin_direct_costs d using mc where mc.id = d.id;
  return jsonb_build_object('costs', n, 'try', v, 'bank_lines', b);
end $function$;

create or replace function demo_feed.fuel_as_worked() returns jsonb language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare o uuid := '417b4d1a-b55f-47ac-bb4f-d5ffb7b00cc2'; n int; c int; a numeric; z numeric;
begin
  if exists (select 1 from demo_feed.figures_backup where what = 'fuel') then raise exception 'The fuel was put right already.'; end if;
  set local session_replication_role = replica;
  -- What burns nothing has the norm 0: tower cranes, welders, instruments and tools.
  with x as (insert into eq_fuel_norms(org_id, class_code, lh) select o, c.code, 0 from eq_classes c where c.code in ('TCR', 'WLD', 'MSR', 'TOL') and not exists (select 1 from eq_fuel_norms f where f.org_id = o and f.class_code = c.code) returning class_code)
    insert into demo_feed.figures_backup(what, tbl, was) select 'fuel', 'eq_fuel_norms', jsonb_build_object('class_code', x.class_code) from x;
  drop table if exists pg_temp.fu;
  create temp table fu on commit drop as select u.id, u.assignment_id, to_char(u.work_date, 'YYYY-MM') as period, u.fuel_lt as was, coalesce(demo_feed.fuel(u.work_date, u.asset_id, u.work_hours, u.standby_hours), 0) as lt from eq_usage u where u.org_id = o;
  select sum(was), sum(lt) into a, z from fu;
  insert into demo_feed.figures_backup(what, tbl, was) select 'fuel', 'eq_usage', jsonb_object_agg(q.id, q.was) from (select f.*, row_number() over (order by f.id) / 1000 as part from fu f where f.was <> f.lt) q group by q.part;
  update eq_usage u set fuel_lt = f.lt from fu f where f.id = u.id and f.was <> f.lt;
  get diagnostics n = row_count;
  insert into demo_feed.figures_backup(what, tbl, was) select 'fuel', 'eq_charges', jsonb_build_object('id', e.id, 'fuel_lt', e.fuel_lt, 'fuel_amount', e.fuel_amount, 'amount', e.amount) from eq_charges e where e.org_id = o and e.fuel_lt > 0;
  with m as (select f.assignment_id, f.period, sum(f.lt) as lt from fu f where f.assignment_id is not null group by 1, 2), y as (select e.id, coalesce(m.lt, 0) as lt, round(coalesce(m.lt, 0) * e.fuel_amount / e.fuel_lt, 2) as money from eq_charges e left join m on m.assignment_id = e.assignment_id and m.period = e.period where e.org_id = o and e.fuel_lt > 0)
    update eq_charges e set fuel_lt = y.lt, fuel_amount = y.money, amount = e.amount - e.fuel_amount + y.money from y where y.id = e.id;
  get diagnostics c = row_count;
  return jsonb_build_object('days', n, 'charges', c, 'litres_before', a, 'litres_now', z);
end $function$;

create or replace function demo_feed.give_back_figures(p_what text) returns int language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare n int := 0; c int;
begin
  set local session_replication_role = replica;
  insert into fin_direct_costs select (jsonb_populate_record(null::fin_direct_costs, b.was)).* from demo_feed.figures_backup b where b.what = p_what and b.tbl = 'fin_direct_costs'; get diagnostics c = row_count; n := n + c;
  insert into work_events overriding system value select (jsonb_populate_record(null::work_events, b.was)).* from demo_feed.figures_backup b where b.what = p_what and b.tbl = 'work_events'; get diagnostics c = row_count; n := n + c;
  update acc_journals j set description = b.was->>'description', kind = b.was->>'kind', source_table = b.was->>'source_table', source_id = (b.was->>'source_id')::uuid from demo_feed.figures_backup b where b.what = p_what and b.tbl = 'acc_journals' and j.id = (b.was->>'id')::uuid; get diagnostics c = row_count; n := n + c;
  update acc_journal_lines l set account_id = (b.was->>'account_id')::uuid, project_id = (b.was->>'project_id')::uuid, wps_code = b.was->>'wps_code', description = b.was->>'description' from demo_feed.figures_backup b where b.what = p_what and b.tbl = 'acc_journal_lines' and l.id = (b.was->>'id')::uuid; get diagnostics c = row_count; n := n + c;
  update acc_statement_lines s set text = b.was->>'text' from demo_feed.figures_backup b where b.what = p_what and b.tbl = 'acc_statement_lines' and s.id = (b.was->>'id')::uuid; get diagnostics c = row_count; n := n + c;
  update fin_forecast f set method = b.was->>'method' from demo_feed.figures_backup b where b.what = p_what and b.tbl = 'fin_forecast' and f.project_id = (b.was->>'project_id')::uuid and f.wps_code = b.was->>'wps_code'; get diagnostics c = row_count; n := n + c;
  delete from acc_accounts a using demo_feed.figures_backup b where b.what = p_what and b.tbl = 'acc_accounts' and a.id = (b.was->>'id')::uuid and not exists (select 1 from acc_journal_lines l where l.account_id = a.id);
  update eq_usage u set fuel_lt = x.lt::numeric from demo_feed.figures_backup b cross join lateral jsonb_each_text(b.was) x(id, lt) where b.what = p_what and b.tbl = 'eq_usage' and u.id = x.id::uuid; get diagnostics c = row_count; n := n + c;
  update eq_charges e set fuel_lt = (b.was->>'fuel_lt')::numeric, fuel_amount = (b.was->>'fuel_amount')::numeric, amount = (b.was->>'amount')::numeric from demo_feed.figures_backup b where b.what = p_what and b.tbl = 'eq_charges' and e.id = (b.was->>'id')::uuid; get diagnostics c = row_count; n := n + c;
  delete from eq_fuel_norms f using demo_feed.figures_backup b where b.what = p_what and b.tbl = 'eq_fuel_norms' and f.class_code = b.was->>'class_code' and f.lh = 0;
  delete from demo_feed.figures_backup where what = p_what;
  return n;
end $function$;
commit;
