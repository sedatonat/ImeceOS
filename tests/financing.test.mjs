// Financing (0162): loans whose plan adds up, one offer out of several, instalments in the books with the change of the exchange rate, letters of credit, the use of the limits, and the banks inside the weekly cash.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const { planOf } = await import('../src/lib/financing.ts');
const { mondayOf } = await import('../src/lib/cash-weeks.ts');
const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), clerk = await user('clerk'), reader = await user('reader');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one(`select core_today()::text d`)).d, D = (n) => addDays(today, n);
const profile = async (uid, code, keys) => { await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id=$1)`, [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id; for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]); };
await profile(clerk, 'loan_clerk', ['financing.records.view', 'financing.loans.change']); await profile(reader, 'reader', []);
const site = (await one(`insert into projects(job_no, name, org_id, country) values ('S1','Site',$1,'TR') returning id`, [org])).id;
const mill = (await one(`insert into vendors(name, org_id, vendor_type) values ('Steel mill',$1,'supplier') returning id`, [org])).id, other = (await one(`insert into vendors(name, org_id, vendor_type) values ('Glass firm',$1,'supplier') returning id`, [org])).id;
await db.query(`insert into exchange_rates(currency, rate_date, rate_try) values ('USD',$1,30),('USD',$2,33) on conflict (rate_date, currency) do update set rate_try = excluded.rate_try`, [D(-60), today]);
const till = async (name, currency) => (await as(admin, `insert into acc_cash_accounts(kind, name, currency) values ('bank',$1,$2) returning id`, [name, currency]))[0].id, lira = await till('Main bank', 'TRY'), dollars = await till('Dollar account', 'USD');
const bank = async (name, kind = 'bank') => (await as(admin, `insert into fn_banks(name, kind) values ($1,$2) returning id`, [name, kind]))[0].id, first = await bank('First Bank'), second = await bank('Second Bank'), lessor = await bank('Lease firm', 'lessor');
const books = async (code) => (await one(`select coalesce(sum(l.debit - l.credit),0)::float8 v from acc_journal_lines l join acc_journals j on j.id=l.journal_id and j.status='posted' join acc_accounts a on a.id=l.account_id where j.org_id=$1 and left(a.code,3)=$2`, [org, code])).v;
const balanced = async () => assert.equal((await one(`select count(*)::int c from (select journal_id from acc_journal_lines group by 1 having abs(sum(debit) - sum(credit)) > 0.004) x`)).c, 0, 'every entry balances');
const terms = { amount: 120000, rate: 2, rate_per: 'month', plan: 'principal', every: 1, months: 3, grace: 0, tax_pct: 0, start_on: D(-60) };
const loan = async (p = {}, uid = admin, id = null, plan) => { const t = { title: 'Loan', bank_id: first, currency: 'TRY', ...terms, ...p }; return (await as(uid, 'select fn_loan_save($1,$2,$3) id', [id, JSON.stringify(t), JSON.stringify(plan ?? planOf(t))]))[0].id; };
const dues = async (l) => (await db.query('select id, no, due_on::text as due_on, principal::float8 principal, interest::float8 interest, paid_on::text as paid_on from fn_dues where loan_id=$1 order by no', [l])).rows;
const row = (l) => one('select status, money_on::text as money_on, closed_on::text as closed_on, account from fn_loans where id=$1', [l]);
const pay = (d, p = {}, uid = admin) => as(uid, 'select fn_due_pay($1,$2)', [d, JSON.stringify({ account: lira, ...p })]);

test('who may not see the limits sees nothing, and a limit belongs to those who set them', async () => {
  await as(admin, `insert into fn_limits(bank_id, kind, amount) values ($1,'all',1000000),($1,'guarantee',800000)`, [first]);
  assert.equal((await as(clerk, 'select id from fn_limits')).length, 2); assert.equal((await as(reader, 'select id from fn_limits')).length, 0); assert.equal((await as(reader, 'select * from fn_use()')).length, 0); assert.equal((await as(reader, 'select id from fn_banks')).length, 0);
  await assert.rejects(as(clerk, `insert into fn_limits(bank_id, kind, amount) values ($1,'loan',5)`, [first]), /row-level security/); await assert.rejects(as(admin, `insert into fn_limits(bank_id, kind, amount) values ($1,'all',5)`, [first]), /duplicate key/);
  await assert.rejects(as(admin, `insert into fn_loans(bank_id, title, amount, rate, months, start_on) values ($1,'x',1,1,1,$2)`, [first, today]), /row-level security/, 'a loan goes through its function');
});

test('the plan of a loan adds up to its amount, and may be corrected until money has moved', async () => {
  await assert.rejects(loan({}, reader), /not authorized/); await assert.rejects(loan({ title: '' }), /Enter the bank/); await assert.rejects(loan({}, admin, null, planOf({ ...terms, amount: 119000 })), /add up to 119,000.00, it should be 120,000.00/);
  await assert.rejects(loan({}, admin, null, [{ due_on: D(-61), principal: 120000 }]), /before the day the money comes/); await assert.rejects(loan({}, admin, null, []), /at least one payment/); await assert.rejects(loan({ running: true, start_on: D(1) }), /has not come yet/);
  const l = await loan({}, clerk); assert.deepEqual(await row(l), { status: 'offer', money_on: null, closed_on: null, account: '300' }); assert.deepEqual((await dues(l)).map((d) => [d.no, d.principal, d.interest]), [[1, 40000, 2400], [2, 40000, 1600], [3, 40000, 800]]);
  await loan({ months: 24, amount: 240000 }, clerk, l); assert.equal((await dues(l)).length, 24); assert.equal((await row(l)).account, '400', 'longer than a year'); assert.equal((await as(clerk, 'select * from fn_use()')).length, 0, 'an offer uses no limit');
  await as(clerk, 'select fn_loan_drop($1)', [l]); assert.equal((await dues(l)).length, 0);
});

test('of several offers one is chosen; the others are refused and come back when the choice is taken back', async () => {
  const need = (await as(clerk, `insert into fn_needs(title, amount, currency) values ('Three cranes',100000,'USD') returning id`))[0].id, a = await loan({ need_id: need, currency: 'USD', amount: 100000 }, clerk), b = await loan({ need_id: need, currency: 'USD', amount: 100000, bank_id: second, title: 'Other' }, clerk);
  const state = async () => [(await row(a)).status, (await row(b)).status, !!(await one('select closed_on from fn_needs where id=$1', [need])).closed_on];
  await assert.rejects(as(clerk, 'select fn_choose($1)', [a]), /not authorized/); await as(admin, 'select fn_choose($1)', [a]); assert.deepEqual(await state(), ['active', 'refused', true]);
  await assert.rejects(as(admin, 'select fn_choose($1)', [b]), /not open any more/); await assert.rejects(as(admin, 'select fn_loan_drop($1)', [a]), /Take the choice back/);
  await as(admin, 'select fn_choose($1,true)', [a]); assert.deepEqual(await state(), ['offer', 'offer', false]); await as(admin, 'select fn_choose($1)', [b]); assert.deepEqual(await state(), ['refused', 'active', true]);
});

test('money and instalments reach the books, the change of the rate too, and every step can be taken back', async () => {
  const l = await loan({ currency: 'USD', amount: 9000, fee: 100, title: 'Machines' }); await assert.rejects(as(admin, 'select fn_loan_money($1,$2)', [l, JSON.stringify({ on: D(-60), account: dollars })]), /Choose the offer first/);
  await as(admin, 'select fn_choose($1)', [l]); const money = (p) => as(admin, 'select fn_loan_money($1,$2)', [l, JSON.stringify(p)]);
  await assert.rejects(money({ on: D(-60), account: lira }), /bank account in USD/); await assert.rejects(money({ on: D(1), account: dollars }), /has not come yet/); await assert.rejects(money({ on: D(-20), account: dollars }), /before the day the money comes/);
  await assert.rejects(pay((await dues(l))[0].id, { account: dollars }), /has not come yet/);
  const start = await books('102'); await money({ on: D(-60), account: dollars }); assert.deepEqual([await books('102') - start, await books('300'), await books('780')], [8900 * 30, -270000, 3000]);
  assert.deepEqual((await as(admin, 'select kind, currency, amount::float8 a, items from fn_use() where bank_id=$1', [first])), [{ kind: 'loan', currency: 'USD', a: 9000, items: 1 }]);
  const [d1, d2, d3] = await dues(l); await assert.rejects(pay(d1.id, { account: dollars, on: D(1) }), /has not come yet/); await assert.rejects(pay(d1.id, { account: dollars }, clerk), /not authorized/);
  await pay(d1.id, { account: dollars, on: today, interest: 200 }); assert.deepEqual([await books('300'), await books('780'), await books('656')], [-180000, 3000 + 200 * 33, 9000], 'the dollar rose from 30 to 33');
  assert.equal((await dues(l))[0].interest, 200, 'what was really paid is kept'); await assert.rejects(pay(d1.id, { account: dollars }), /paid already/); await balanced();
  await as(admin, 'select fn_due_undo($1)', [d1.id]); assert.deepEqual([await books('300'), await books('780'), await books('656')], [-270000, 3000, 0]); await assert.rejects(as(admin, 'select fn_loan_drop($1)', [l]), /stands in the books/);
  await pay(d1.id, { account: dollars }); await assert.rejects(as(admin, 'select fn_loan_money_undo($1)', [l]), /Take back the instalments first/);
  await pay(d2.id, { account: dollars }); await pay(d3.id, { account: dollars }); assert.deepEqual([(await row(l)).status, (await row(l)).closed_on, await books('300')], ['closed', today, 0]);
  await as(admin, 'select fn_due_undo($1)', [d3.id]); assert.equal((await row(l)).status, 'active'); await balanced();
});

test('a loan from before is entered as running; the open part of its plan can be written anew', async () => {
  const l = await loan({ running: true }), [a, b] = await dues(l); assert.equal((await row(l)).money_on, D(-60)); await as(admin, 'select fn_due_pay($1,$2)', [a.id, JSON.stringify({ on: a.due_on <= today ? a.due_on : today, book: false })]);
  assert.equal((await one('select journal_id from fn_dues where id=$1', [a.id])).journal_id, null, 'it stood in the books already'); await assert.rejects(loan({}, admin, l), /Payments have begun/);
  await assert.rejects(as(admin, 'select fn_replan($1,$2,$3)', [l, '{}', JSON.stringify([{ due_on: today, principal: 120000 }])]), /should be 80,000.00/);
  await as(admin, 'select fn_replan($1,$2,$3)', [l, JSON.stringify({ rate: 1.5, note: 'Paid earlier' }), JSON.stringify([{ due_on: today, principal: 80000, interest: 500 }])]);
  assert.deepEqual((await dues(l)).map((d) => [d.no, d.principal, d.paid_on !== null]), [[1, 40000, true], [2, 80000, false]]); assert.equal(Number((await one('select rate from fn_loans where id=$1', [l])).rate), 1.5); assert.notEqual((await dues(l))[1].id, b.id);
});

test('the invoice of a leasing company stands for the instalment', async () => {
  const l = await loan({ kind: 'lease', bank_id: lessor, title: 'Crane', running: true }), [a, b] = await dues(l), inv = async (o = {}) => (await one(`insert into invoices(org_id, vendor_id, project_id, invoice_no, invoice_date, currency, net_amount, vat_amount, status) values ($1,$2,$3,$4,$5,$6,42400,0,'approved') returning id`, [org, other, site, o.no ?? 'L1', today, o.currency ?? 'TRY'])).id;
  assert.equal((await row(l)).account, '309'); const i = await inv(), link = (d, x) => as(admin, 'select fn_due_invoice($1,$2)', [d, x]); await assert.rejects(link(a.id, await inv({ no: 'L2', currency: 'USD' })), /invoice in TRY/); await link(a.id, i); await assert.rejects(link(b.id, i), /another instalment/);
  await assert.rejects(pay(a.id), /paid with its invoice/); const left = async () => Number((await as(admin, `select amount::float8 a from fn_use() where bank_id=$1`, [lessor]))[0].a); assert.equal(await left(), 120000);
  await db.query(`insert into fin_payments(org_id, invoice_id, paid_on, amount, cash_account_id) values ($1,$2,$3,42400,$4)`, [org, i, today, lira]); assert.equal((await one('select status from invoices where id=$1', [i])).status, 'paid'); assert.equal(await left(), 80000);
});

test('a letter of credit: documents never above the amount, and the payment closes the invoice', async () => {
  const c = (await as(admin, `insert into fn_letters(bank_id, vendor_id, project_id, currency, amount, over_pct, opened_on, ship_by, valid_until, pay_days, status, number) values ($1,$2,$3,'USD',1000,5,$4,$5,$6,0,'open','LC-1') returning id`, [second, mill, site, D(-20), D(5), D(30)]))[0].id;
  await assert.rejects(as(admin, `insert into fn_letters(bank_id, amount, status) values ($1,5,'open')`, [second]), /check constraint/); await assert.rejects(as(clerk, `insert into fn_letters(bank_id, amount) values ($1,5)`, [second]), /row-level security/);
  const draw = async (p, uid = admin) => (await as(uid, 'select fn_draw_save($1,$2) id', [c, JSON.stringify(p)]))[0].id, inv = async (v, no) => (await one(`insert into invoices(org_id, vendor_id, project_id, invoice_no, invoice_date, currency, net_amount, vat_amount, status) values ($1,$2,$3,$4,$5,'USD',600,0,'approved') returning id`, [org, v, site, no, today])).id;
  await assert.rejects(draw({ amount: 1051 }), /more than the letter of credit allows/); await assert.rejects(draw({ amount: 5, on: D(1) }), /has not come yet/); await assert.rejects(draw({ amount: 5, invoice_id: await inv(other, 'X1') }), /another supplier/);
  const i = await inv(mill, 'M1'), a = await draw({ amount: 600, invoice_id: i, on: D(-2) }), b = await draw({ amount: 450, on: today, remark: 'Two days late' }); assert.ok((await one('select pay_on::text d from fn_letter_draws where id=$1', [a])).d > today, 'five working days for the bank');
  const settle = (d, p = {}) => as(admin, 'select fn_draw_pay($1,$2)', [d, JSON.stringify({ account: dollars, ...p })]), use = async () => (await as(admin, `select amount::float8 a from fn_use() where bank_id=$1 and kind='letter'`, [second]))[0]?.a ?? 0; assert.equal(await use(), 1000);
  const p0 = await books('320'); await settle(b); assert.equal(await books('320') - p0, 450 * 33); assert.equal(await use(), 550); await settle(a); assert.equal((await one('select status from invoices where id=$1', [i])).status, 'paid'); assert.equal(await use(), 0); await assert.rejects(settle(a), /paid already/); await balanced();
  await as(admin, 'select fn_draw_undo($1)', [a]); assert.equal((await one('select status from invoices where id=$1', [i])).status, 'approved'); await as(admin, 'select fn_draw_undo($1)', [b]); assert.equal(Math.round(await books('320') - p0), 0); await as(admin, 'select fn_draw_drop($1)', [b]); await balanced();
});

test('guarantee letters are counted at the bank that wrote them, and those that could come back are named', async () => {
  const bond = (o) => db.query(`insert into fin_bonds(org_id, bond_type, direction, project_id, contract_id, bond_no, issuer_bank, amount, currency, issue_date, expiry_date, commission_pct) values ($1,$2,$3,$4,$5,$6,$7,$8,'TRY',$9,$10,2)`, [org, o.type ?? 'performance', o.dir ?? 'given', site, o.contract ?? null, o.no, o.bank ?? ' first bank ', o.amount, o.from ?? D(-50), o.to ?? D(300)]);
  const k = (await one(`insert into fin_prime_contracts(org_id, project_id, number, title, currency, advance_amount) values ($1,$2,'K1','Contract','TRY',1000) returning id`, [org, site])).id;
  await bond({ no: 'P1', amount: 500 }); await bond({ no: 'E1', amount: 100, to: D(-3) }); await bond({ no: 'A1', type: 'advance', amount: 1000, contract: k }); await bond({ no: 'N1', amount: 70, from: D(20) }); await bond({ no: 'R1', amount: 9, dir: 'received' }); await bond({ no: 'U1', amount: 40, bank: 'Unknown Bank' });
  const use = async () => (await as(admin, `select bank_id, bank, amount::float8 a, items from fn_use() where kind='guarantee' order by amount desc`)); assert.deepEqual(await use(), [{ bank_id: first, bank: null, a: 1600, items: 3 }, { bank_id: null, bank: 'Unknown Bank', a: 40, items: 1 }], 'a letter of tomorrow and one from a supplier do not count');
  const back = async () => (await as(admin, 'select number, why, free::float8 free from fn_back() order by number')).map((r) => [r.number, r.why, r.free]); assert.deepEqual(await back(), [['E1', 'expired', 100]]);
  await db.query(`insert into fin_client_billings(org_id, contract_id, period_no, period_end, status, advance_recovery) values ($1,$2,1,$3,'certified',300)`, [org, k, D(-10)]); assert.deepEqual(await back(), [['A1', 'recovered', 300], ['E1', 'expired', 100]]);
  await db.query('update projects set closing_since=$2 where id=$1', [site, D(-1)]); assert.deepEqual((await back()).map((r) => r[1]), ['closing', 'expired', 'closing', 'closing', 'closing']); assert.equal((await as(reader, 'select * from fn_back()')).length, 0); await db.query('update projects set closing_since=null where id=$1', [site]);
});

test('the weekly cash holds instalments, a loan still to come, commissions and the day of a letter of credit; it is put aside and compared', async () => {
  const items = async () => (await as(admin, 'select item, kind, ref, currency, amount::float8 a, due_on::text d, href from fin_cash_items($1)', [D(90)])), of = async (kind) => (await items()).filter((x) => x.kind === kind);
  assert.ok((await of('loans')).length >= 1); assert.ok((await of('loans')).every((x) => x.a < 0 && x.href.startsWith('/app/financing/loans?id='))); assert.equal((await of('loan_in')).length, 1, 'the chosen dollar loan whose money has not come');
  const costs = await of('bank_costs'); assert.ok(costs.length >= 1 && costs.every((x) => x.a < 0)); const inv = (await items()).find((x) => x.kind === 'suppliers' && x.ref === 'M1'); assert.equal(inv.d, (await one(`select pay_on::text d from fn_letter_draws where invoice_id is not null`)).d); assert.equal((await of('letters')).length, 0, 'it stands with its invoice');
  assert.equal((await as(clerk, 'select invoice_id, pay_on::text d from fn_letter_pays()'))[0].d, inv.d, 'the payment list tells everybody that the bank pays it');
  assert.ok((await as(admin, 'select fin_cash_keep() n'))[0].n >= 2); await assert.rejects(as(clerk, 'select fin_cash_keep()'), /not authorized/); const shot = await one(`select weeks, opening::float8 opening from fin_cash_shots where currency='TRY' and taken_on=$1`, [today]); assert.equal(shot.weeks.length, 13); assert.equal(shot.weeks[0].week, mondayOf(today)); assert.ok(shot.weeks.some((w) => w.by.loans < 0));
  const real = await as(admin, 'select currency, week::text as week, kind, amount::float8 a from fin_cash_happened($1)', [D(-70)]); assert.ok(real.some((r) => r.kind === 'loans' && r.a < 0) && real.some((r) => r.kind === 'loan_in' && r.a === 8900)); assert.equal((await as(reader, 'select * from fin_cash_happened($1)', [D(-70)])).length, 0);
  // What somebody types by hand, or from the statement of the bank, is told by the account on its other side
  const gl = async (cash) => (await one('select account_id from acc_cash_accounts where id=$1', [cash])).account_id, code = async (c) => (await one('select id from acc_accounts where org_id=$1 and code=$2', [org, c])).id;
  const typed = async (lines) => { const j = (await one(`insert into acc_journals(org_id, entry_date, description, kind, status) values ($1,$2,'By hand','manual','draft') returning id`, [org, D(-30)])).id;
    for (const [account, v, cur, fc] of lines) await db.query('insert into acc_journal_lines(org_id, journal_id, account_id, debit, credit, currency, fx_rate, amount_fc) values ($1,$2,$3,$4,$5,$6,$7,$8)', [org, j, account, Math.max(v, 0), Math.max(-v, 0), cur ?? 'TRY', fc ? Math.abs(v) / fc : 1, fc ?? null]);
    await db.query(`update acc_journals set status='posted' where id=$1`, [j]); };
  const total = async (kind) => (await as(admin, 'select coalesce(sum(amount),0)::float8 a from fin_cash_happened($1) where kind=$2', [D(-70), kind]))[0].a, cost = await total('bank_costs'), wages = await total('payroll');
  await typed([[await code('780'), 40], [await gl(lira), -40]]); await typed([[await code('335'), 70], [await gl(lira), -70]]); await typed([[await gl(dollars), 300, 'USD', 10], [await gl(lira), -300]]);
  assert.deepEqual([await total('bank_costs') - cost, await total('payroll') - wages, await total('exchange')], [-40, -70, -290], 'a commission, a salary, and dollars bought with lira');
  assert.ok(Number((await one('select fn_remind() n')).n) >= 1); assert.equal((await one('select fn_remind() n')).n, 0, 'told once');
});
