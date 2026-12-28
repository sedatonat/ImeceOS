// The money desk (0149): cheques and notes, payroll and taxes in the books, thirteen weeks of cash, changes nobody billed and the desk for incoming invoices.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const { addMonths } = await import('../src/lib/finance.ts');
const W = await import('../src/lib/cash-weeks.ts');
const Q = await import('../src/lib/cheques.ts');
const T = await import('../src/lib/taxes.ts');
const I = await import('../src/lib/incoming.ts');
const { readUbl } = await import('../src/lib/edoc/read-ubl.ts');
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
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d;
const profile = async (uid, code, keys) => { await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id=$1)`, [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id; for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]); };
await profile(clerk, 'cash_clerk', ['maliyet.cash.view', 'maliyet.cash.change']); await profile(reader, 'reader', []);
const site = (await one(`insert into projects(job_no, name, org_id, country) values ('S1','Site',$1,'TR') returning id`, [org])).id;
const vendor = async (name) => (await one(`insert into vendors(name, org_id, vendor_type) values ($1,$2,'supplier') returning id`, [name, org])).id;
const steel = await vendor('Steel firm'), glass = await vendor('Glass firm');
const customer = (await as(admin, `insert into acc_parties(kind, name) values ('customer','Client') returning id`))[0].id;
await db.query(`insert into exchange_rates(currency, rate_date, rate_try) values ('USD',$1,30),('USD',$2,31) on conflict (rate_date, currency) do update set rate_try = excluded.rate_try`, [addDays(today, -20), today]);
const bank = (await as(admin, `insert into acc_cash_accounts(kind, name, is_default) values ('bank','Main bank',true) returning id`))[0].id, dollars = (await as(admin, `insert into acc_cash_accounts(kind, name, currency) values ('bank','Dollar account','USD') returning id`))[0].id;
let n = 0;
const sale = async (amount) => { const id = (await as(admin, `insert into acc_sales_invoices(party_id, project_id, description, net_amount, vat_pct, invoice_date, due_date) values ($1,$2,'Work',$3,0,$4,$4) returning id`, [customer, site, amount, today]))[0].id; await as(admin, `update acc_sales_invoices set status='issued' where id=$1`, [id]); return id; };
const invoice = async (vendor_id, amount, p = {}) => (await one(`insert into invoices(org_id, vendor_id, project_id, invoice_no, invoice_date, due_date, currency, net_amount, vat_amount, status, po_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
  [org, vendor_id, site, p.no ?? `F${++n}`, p.on ?? today, p.due ?? addDays(today, 10), p.currency ?? 'TRY', amount, p.vat ?? 0, p.status ?? 'approved', p.po ?? null])).id;
/** What stands on an account (by the first three figures) in lira, debit less credit. */
const books = async (code) => (await one(`select coalesce(sum(l.debit - l.credit),0)::float8 v from acc_journal_lines l join acc_journals j on j.id=l.journal_id and j.status='posted' join acc_accounts a on a.id=l.account_id where j.org_id=$1 and left(a.code,3)=$2`, [org, code])).v;
const balanced = async () => assert.equal((await one(`select count(*)::int c from (select journal_id from acc_journal_lines group by 1 having abs(sum(debit) - sum(credit)) > 0.004) x`)).c, 0, 'every entry balances');
const take = async (p, pays = [], uid = admin) => (await as(uid, 'select fin_cheque_take($1,$2) id', [JSON.stringify({ number: `C${++n}`, bank: 'A Bank', party: customer, amount: 1000, on: addDays(today, -20), due: addDays(today, 10), ...p }), JSON.stringify(pays)]))[0].id;
const give = async (p, pays = [], uid = admin) => (await as(uid, 'select fin_cheque_give($1,$2) id', [JSON.stringify({ number: `C${++n}`, account: bank, vendor: steel, amount: 1000, on: addDays(today, -20), due: addDays(today, 10), ...p }), JSON.stringify(pays)]))[0].id;
const move = (id, to, p = {}, uid = admin) => as(uid, 'select fin_cheque_move($1,$2,$3)', [id, to, JSON.stringify(p)]);
const cheque = (id) => one('select status, cash_account_id, endorsed_to from fin_cheques where id=$1', [id]);

test('a cheque from a customer closes the invoice at once and becomes money only when the bank pays', async () => {
  const s = await sale(700), before = await books('102'), c = await take({}, [{ id: s, amount: 700 }]);
  assert.equal((await one('select status from acc_sales_invoices where id=$1', [s])).status, 'paid'); assert.equal(await books('101'), 1000); assert.equal(await books('102'), before, 'not money yet');
  assert.deepEqual((await db.query('select kind, amount::float8 a from acc_receipts where cheque_id=$1 order by amount', [c])).rows, [{ kind: 'on_account', a: 300 }, { kind: 'invoice', a: 700 }], 'what is left stands on the account of the customer');
  await assert.rejects(move(c, 'paid'), /does not follow the present state/); await assert.rejects(move(c, 'collected', { account: dollars }), /in the currency of the cheque/); await assert.rejects(move(c, 'collected', { account: bank, on: addDays(today, 1) }), /has not come yet/);
  await move(c, 'bank', { account: bank }); assert.equal(await books('101'), 1000, 'handing it to the bank changes nothing in the books');
  await move(c, 'collected'); assert.deepEqual([await books('101'), await books('102') - before, (await cheque(c)).status], [0, 1000, 'collected'], 'the account given to the bank is remembered');
  await as(admin, 'select fin_cheque_undo($1)', [c]); assert.deepEqual([await books('101'), await books('102') - before, (await cheque(c)).status], [1000, 0, 'bank']);
  await move(c, 'collected'); assert.equal(await books('101'), 0, 'the step can be taken again after it was undone');
  await as(admin, 'select fin_cheque_undo($1)', [c]);
  await assert.rejects(move(c, 'bounced'), /Write the reason/); await move(c, 'bounced', { note: 'No cover' });
  assert.equal((await one('select status from acc_sales_invoices where id=$1', [s])).status, 'issued', 'the invoice is open again'); assert.equal(await books('101'), 0); await assert.rejects(as(admin, 'select fin_cheque_undo($1)', [c]), /cannot be undone/);
  await balanced();
});

test('a cheque passed on pays a supplier, and both sides open again when it comes back', async () => {
  const s = await sale(1000), f = await invoice(glass, 600), c = await take({}, [{ id: s, amount: 1000 }]);
  await assert.rejects(move(c, 'endorsed', {}), /supplier who takes the cheque/); await assert.rejects(move(c, 'endorsed', { vendor: steel, pays: [{ kind: 'invoice', id: f, amount: 600 }] }), /belongs to another supplier/);
  await assert.rejects(move(c, 'endorsed', { vendor: glass, pays: [{ kind: 'invoice', id: f, amount: 1200 }] }), /add up to more/);
  await move(c, 'endorsed', { vendor: glass, pays: [{ kind: 'invoice', id: f, amount: 600 }] });
  assert.equal((await one('select status from invoices where id=$1', [f])).status, 'paid'); assert.equal(await books('101'), 0); assert.equal((await cheque(c)).endorsed_to, glass);
  await move(c, 'bounced', { note: 'No cover' });
  assert.equal((await one('select status from invoices where id=$1', [f])).status, 'approved'); assert.equal((await one('select status from acc_sales_invoices where id=$1', [s])).status, 'issued'); assert.equal(await books('101'), 0); await balanced();
});

test('our own cheque closes the invoice, leaves the bank on its day and can be cancelled', async () => {
  const f = await invoice(steel, 800), before = await books('102'), owed = await books('320'), c = await give({}, [{ kind: 'invoice', id: f, amount: 800 }]);
  assert.equal((await one('select status from invoices where id=$1', [f])).status, 'paid'); assert.deepEqual([await books('103'), await books('102')], [-1000, before]); assert.equal(await books('320') - owed, 1000, 'the rest is on the account of the supplier');
  await move(c, 'paid'); assert.deepEqual([await books('103'), await books('102')], [0, before - 1000]); await as(admin, 'select fin_cheque_undo($1)', [c]); assert.deepEqual([await books('103'), await books('102')], [-1000, before]);
  await as(admin, 'select fin_cheque_edit($1,$2)', [c, JSON.stringify({ number: 'C-new', due: addDays(today, 20) })]); assert.equal((await one('select due_on::text d from fin_cheques where id=$1', [c])).d, addDays(today, 20));
  await move(c, 'cancelled', { note: 'Written wrongly' }); assert.equal((await one('select status from invoices where id=$1', [f])).status, 'approved'); assert.equal(await books('103'), 0); assert.equal(await books('320'), owed); await balanced();
  const usd = await invoice(steel, 100, { currency: 'USD' }); await assert.rejects(give({}, [{ kind: 'invoice', id: usd, amount: 100 }]), /different currencies/);
  // Taken at 30, paid at 31: the difference is a loss on exchange, and nothing stays on the account of cheques
  const loss = await books('656'), d = await give({ account: dollars, amount: 100 }, [{ kind: 'invoice', id: usd, amount: 100 }]); await move(d, 'paid'); assert.equal(await books('103'), 0); assert.equal(await books('656') - loss, 100); await balanced();
});

test('who may do what with a cheque, and what the list shows', async () => {
  await assert.rejects(take({}, [], reader), /not authorized/i); await assert.rejects(take({}, [], clerk), /not authorized/i, 'taking money needs the right of the accounting too');
  const f = await invoice(steel, 50); await assert.rejects(give({ amount: 50 }, [{ kind: 'invoice', id: f, amount: 50 }], clerk), /not authorized/i);
  await assert.rejects(as(admin, `insert into fin_cheques(side, number, party_id, amount, entered_on, due_on, status) values ('in','X',$1,1,$2,$2,'portfolio')`, [customer, today]), /row-level security/, 'only through the steps');
  const c = await take({ number: 'SAME' }); await assert.rejects(take({ number: 'same' }), /fin_cheques_number|duplicate/);
  assert.equal((await as(reader, 'select * from fin_cheque_list()')).length, 0); const row = (await as(clerk, 'select *, show_by::text s, due_on::text d from fin_cheque_list()')).find((x) => x.id === c); assert.equal(row.who, 'Client', 'the name is seen without the accounting books'); assert.ok(row.s >= addDays(row.d, 10));
});

test('an approved payroll reaches the books from the month the company chose, and is paid once', async () => {
  const month = addMonths(today.slice(0, 7), -1), old = addMonths(month, -1), man = async (code) => (await one(`insert into hr_employees(org_id, reg_no, first_name, last_name, start_date, project_id) values ($1,$2,$2,'X','2025-01-01',$3) returning id`, [org, code, site])).id, a = await man('P1');
  const run = async (period) => { const id = (await one(`insert into pr_runs(org_id, period, created_by, totals) values ($1,$2,$3,'{"payout":700,"income_tax":100,"stamp_tax":10,"sgk_employee":140,"sgk_employer":200,"unemp_employee":10,"unemp_employer":20}') returning id`, [org, period, clerk])).id;
    await db.query('insert into pr_lines(run_id, employee_id, org_id, days, employer_cost, payout) values ($1,$2,$3,30,1220,700)', [id, a, org]); await db.query(`update pr_runs set status='calculated', calculated_by=$2 where id=$1`, [id, clerk]); await db.query(`update pr_runs set status='approved', approved_by=$2 where id=$1`, [id, admin]); return id; };
  await db.query(`insert into pr_settings(org_id, books_from) values ($1,$2) on conflict (org_id) do update set books_from=$2`, [org, month]);
  await run(old); assert.equal(await books('720'), 0, 'months before the start are not posted');
  const r = await run(month); assert.deepEqual([await books('720'), await books('335'), await books('360'), await books('361'), await books('196')], [1220, -700, -110, -370, -40], 'cost, net pay, taxes, premiums and what was cut for advances');
  assert.equal((await one(`select count(distinct project_id)::int c from acc_journal_lines l join acc_journals j on j.id=l.journal_id where j.source_table='pr_runs' and l.debit>0`)).c, 1);
  const pay = (id, on, uid = admin) => as(uid, 'select pr_run_pay($1,$2,$3)', [id, on, bank]), before = await books('102');
  await assert.rejects(pay(r, today, reader), /not authorized/i); await assert.rejects(pay(r, addDays(today, 1)), /has not come yet/);
  await pay(r, today, clerk); assert.deepEqual([await books('335'), await books('102') - before], [0, -700]); await pay(r, addDays(today, -1)); assert.deepEqual([await books('335'), await books('102') - before], [0, -700], 'another day: the first entry is taken back');
  await pay(r, null); assert.deepEqual([await books('335'), await books('102') - before], [-700, 0]); await assert.rejects(db.query(`update pr_runs set note='x' where id=$1`, [r]), /approved payroll cannot be changed/, 'nothing else changes on an approved payroll'); await balanced();
});

test('the tax calendar: working days, amounts from the books, closing the VAT and paying it', async () => {
  const month = addMonths(today.slice(0, 7), -1), last = addDays(`${today.slice(0, 7)}-01`, -1), rule = async (code) => (await one('select id from acc_tax_rules where org_id=$1 and code=$2', [org, code])).id, vat = await rule('vat');
  await db.query(`update acc_tax_rules set since = since - 60 where org_id=$1`, [org]); // on the last days of a month the due day has passed already
  const due = async (uid = admin) => await as(uid, 'select rule_id, code, period, due_on::text due_on, amount::float8 amount, guess, filed_on::text filed_on, paid_on::text paid_on, booked from acc_tax_due($1,$2)', [addDays(today, -200), addDays(today, 400)]);
  const all = await due(); assert.equal((await due(reader)).length, 0); assert.ok(all.length > 30); assert.ok(all.every((t) => ![0, 6].includes(new Date(`${t.due_on}T00:00:00Z`).getUTCDay())), 'never on a weekend');
  assert.equal(all.find((t) => t.code === 'vat' && t.period === '2027-01')?.due_on ?? '2027-03-01', '2027-03-01', '28 February 2027 is a Sunday');
  // Output VAT 900, input VAT 400 last month
  const acc = async (code) => (await one('select id from acc_accounts where org_id=$1 and code=$2', [org, code])).id, j = (await one(`insert into acc_journals(org_id, entry_date, description, kind) values ($1,$2,'VAT','manual') returning id`, [org, last])).id;
  for (const [i, [code, d, c]] of [['102', 5000, 0], ['600', 0, 4100], ['391', 0, 900], ['191', 400, 0], ['770', 100, 0], ['100', 0, 500]].entries()) await db.query('insert into acc_journal_lines(org_id, journal_id, line_no, account_id, debit, credit) values ($1,$2,$3,$4,$5,$6)', [org, j, i + 1, await acc(code), d, c]);
  await db.query(`update acc_journals set status='posted' where id=$1`, [j]);
  const mine = async () => (await due()).find((t) => t.rule_id === vat && t.period === month); assert.deepEqual([(await mine()).amount, (await mine()).guess], [500, true], 'read from the books until it is sent');
  const save = (p, uid = admin) => as(uid, 'select acc_tax_save($1,$2,$3)', [vat, month, JSON.stringify(p)]), owed = await books('360');
  await assert.rejects(save({ filed: today }, clerk), /not authorized/i); await assert.rejects(save({ filed: addDays(today, 1) }), /has not come yet/);
  await save({ filed: today }); assert.deepEqual([await books('391'), await books('191'), await books('360') - owed], [0, 0, -500], 'both VAT accounts are closed and the debt stands'); assert.deepEqual([(await mine()).amount, (await mine()).guess, (await mine()).booked], [500, false, true]);
  const before = await books('102'); await save({ amount: 500, filed: today, paid: today, account: bank }); assert.deepEqual([await books('360') - owed, await books('102') - before], [0, -500]); await save({ amount: 500, filed: today, paid: today, account: bank, note: 'Receipt 12' }); assert.equal(await books('102') - before, -500, 'a note does not post it twice');
  await save({ amount: 500, filed: today }); assert.deepEqual([await books('360') - owed, await books('102') - before], [-500, 0]); await save({}); assert.deepEqual([await books('391'), await books('191'), await books('360') - owed], [-900, 400, 0], 'taking it back opens the month again');
  const other = await rule('stamp'); await assert.rejects(as(admin, 'select acc_tax_save($1,$2,$3)', [other, month, JSON.stringify({ paid: today, account: bank })]), /Write the amount/);
  await as(admin, 'select acc_tax_save($1,$2,$3)', [other, month, JSON.stringify({ amount: 80, paid: today, account: bank, book: false })]); assert.equal(await books('102'), before, 'paid without the books, when it is there already'); await balanced();
});

test('money that is expected: read where it stands, moved or held without touching the record', async () => {
  const f = await invoice(glass, 1000, { due: addDays(today, 15), vat: 200 }), s = await sale(5000), items = async (uid = clerk) => new Map((await as(uid, 'select item, kind, currency, amount::float8 amount, plan_on::text plan_on, moved, held, sure from fin_cash_items($1)', [addDays(today, 90)])).map((x) => [x.item, x]));
  let all = await items(); assert.equal((await items(reader)).size, 0); assert.deepEqual([all.get(`invoice:${f}`).amount, all.get(`invoice:${f}`).plan_on, all.get(`invoice:${f}`).sure], [-1200, addDays(today, 15), 'known']); assert.equal(all.get(`sale:${s}`).amount, 5000);
  assert.equal(all.get(`sale:${s}`).plan_on >= today, true); assert.ok([...all.keys()].some((k) => k.startsWith('tax:'))); assert.ok([...all.keys()].some((k) => k.startsWith('payroll:')), 'the next salaries are expected to be like the last'); assert.ok([...all.values()].some((x) => x.kind === 'cheques_in'));
  const shift = (item, on, hold = false, uid = clerk) => as(uid, 'select fin_cash_move($1,$2,$3,$4)', [item, on, hold, null]);
  await assert.rejects(shift(`invoice:${f}`, today, false, reader), /not authorized/i); await assert.rejects(shift(`invoice:${f}`, addDays(today, -1)), /today or a later day/);
  await shift(`invoice:${f}`, addDays(today, 40)); all = await items(); assert.deepEqual([all.get(`invoice:${f}`).plan_on, all.get(`invoice:${f}`).moved], [addDays(today, 40), true]); assert.equal((await one('select due_date::text d from invoices where id=$1', [f])).d, addDays(today, 15), 'the invoice itself stays as it is');
  await shift(`invoice:${f}`, null, true); assert.equal((await items()).get(`invoice:${f}`).held, true); await shift(`invoice:${f}`, null); assert.equal((await items()).get(`invoice:${f}`).plan_on, addDays(today, 15));
  await as(clerk, `insert into fin_cash_lines(name, amount, first_on, every, until) values ('Loan',-100,$1,'month',$2)`, [addDays(today, 1), addDays(today, 70)]); const loan = [...(await items()).values()].filter((x) => x.item.startsWith('line:')); assert.equal(loan.length, 3); assert.ok(loan.every((x) => x.kind === 'other_out'));
  await as(clerk, 'insert into fin_cash_counts(cash_account_id, on_date, amount) values ($1,$2,90000)', [bank, addDays(today, -1)]); await as(clerk, `insert into fin_cash_floors(currency, amount) values ('TRY',50000)`);
  const base = (await as(clerk, 'select fin_cash_base() b'))[0].b, acc = base.accounts.find((a) => a.id === bank); assert.equal(acc.counted, 90000); assert.equal(acc.opening, 90000 + acc.since, 'the balance of the bank and what the books recorded after it'); assert.equal(base.floors.TRY, 50000); assert.equal((await as(reader, 'select fin_cash_base() b'))[0].b, null);
  assert.ok(base.accounts.every((a) => ['bank', 'cash'].includes(a.kind)), 'cheques in hand are not money');
});

test('changes that cost money and are in no progress payment', async () => {
  const k = (await one(`insert into fin_prime_contracts(org_id, project_id, number, title, client_name, currency, status) values ($1,$2,'PC-1','Main','Client','TRY','active') returning id`, [org, site])).id, event = async (scope) => (await one(`insert into fin_change_events(org_id, project_id, number, title, scope) values ($1,$2,$3,'Extra wall',$4) returning id`, [org, site, `CE-${++n}`, scope])).id;
  const e = await event('out'), quiet = await event('in'), po = (await one(`insert into po(org_id, project_id, vendor_id, title, currency, status, created_by, number) values ($1,$2,$3,'Walls','TRY','approved',$4,'PO-W') returning id`, [org, site, steel, admin])).id;
  for (const x of [e, quiet]) { const c = (await one(`insert into fin_commitment_cos(org_id, project_id, po_id, event_id, number, title) values ($1,$2,$3,$4,$5,'Extra') returning id`, [org, site, po, x, `CO-${++n}`])).id; await db.query(`insert into fin_commitment_co_lines(org_id, co_id, wps_code, description, amount) values ($1,$2,'W1','Wall',300)`, [org, c]); await db.query(`update fin_commitment_cos set status='approved', approved_at=now() where id=$1`, [c]); }
  const list = async () => (await as(admin, 'select kind, event_id, amount::float8 amount, done::float8 done, state from fin_unbilled()'));
  assert.deepEqual(await list(), [{ kind: 'agree', event_id: e, amount: 300, done: 0, state: 'none' }], 'inside the contract there is nothing to ask for');
  const co = (await one(`insert into fin_prime_cos(org_id, project_id, contract_id, event_id, number, title) values ($1,$2,$3,$4,'PCO-1','Extra wall') returning id`, [org, site, k, e])).id; await db.query(`insert into fin_prime_co_lines(org_id, co_id, wps_code, description, revenue_amount) values ($1,$2,'W1','Wall',450)`, [org, co]);
  await db.query(`update fin_prime_cos set status='submitted' where id=$1`, [co]); assert.equal((await list())[0].state, 'submitted'); await db.query(`update fin_prime_cos set status='approved', approved_at=now() where id=$1`, [co]);
  const now = await list(); assert.equal(now.length, 1); assert.deepEqual([now[0].kind, now[0].amount, now[0].done], ['billing', 450, 0]);
});

test('an incoming invoice is read once, compared with the order and either recorded or objected to', async () => {
  const add = async (p, uid = admin) => (await as(uid, 'select edoc_add($1) id', [JSON.stringify({ ettn: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, number: `ABC2026${String(n).padStart(9, '0')}`, vkn: '1234567890', name: 'Glass firm', issue: today, net: 100, vat: 20, payable: 120, ...p })]))[0].id;
  await assert.rejects(add({}, reader), /not authorized/i); await assert.rejects(add({ ettn: 'x' }), /not an e-invoice/); await db.query(`insert into edoc_settings(org_id, provider, env_prefix, sender_vkn) values ($1,'mock','EDOC_TEST','1111111111') on conflict (org_id) do update set sender_vkn='1111111111'`, [org]);
  await assert.rejects(add({ to: '2222222222' }), /another company/); const ettn = '00000000-0000-4000-8000-00000000abcd', id = await add({ ettn, to: '1111111111' }); assert.equal(await add({ ettn }), null, 'the same file twice is one invoice');
  const desk = async (x = id) => (await as(admin, 'select *, object_by::text obj from edoc_desk()')).find((r) => r.id === x), take_ = (x, p, uid = admin) => as(uid, 'select edoc_take($1,$2) id', [x, JSON.stringify(p)]);
  const row = await desk(); assert.equal(row.vendor_id, null, 'a sender nobody knows yet'); assert.equal(row.obj, addDays(today, 8)); assert.equal((await as(reader, 'select * from edoc_desk()')).length, 0);
  await assert.rejects(take_(id, {}), /Choose the supplier/); await assert.rejects(take_(id, { vendor: glass }, clerk), /not authorized/i); const inv = (await take_(id, { vendor: glass, project: site }))[0].id;
  const rec = await one('select status, net_amount::float8 net, vat_amount::float8 vat, vendor_id from invoices where id=$1', [inv]); assert.deepEqual(rec, { status: 'received', net: 100, vat: 20, vendor_id: glass }); assert.equal((await one('select tax_no from vendors where id=$1', [glass])).tax_no, '1234567890', 'the next one is recognised');
  await assert.rejects(take_(id, { vendor: glass }), /already recorded/); const again = await add({ number: (await desk()).number }); assert.equal((await desk(again)).twin, inv, 'the same number from the same firm'); await assert.rejects(take_(again, {  vendor: glass }), /already recorded for the firm/);
  await assert.rejects(as(admin, 'select edoc_object($1,$2)', [again, ' ']), /Write the reason/); await as(admin, 'select edoc_object($1,$2)', [again, 'Sent twice']); const o = await desk(again); assert.deepEqual([o.status, o.by_letter], ['rejected', true], 'a basic invoice is refused by letter'); await assert.rejects(take_(again, { vendor: glass }), /objected to/);
  const com = await add({ scenario: 'TICARI' }); await as(admin, 'select edoc_object($1,$2)', [com, 'Wrong price']); assert.equal((await desk(com)).by_letter, false); assert.equal((await one(`select payload->>'accept' a from edoc_outbox where inbox_id=$1`, [com])).a, 'false', 'a commercial one through the system');
  const late = await add({ scenario: 'TICARI', issue: addDays(today, -12), received: addDays(today, -9) }); assert.equal((await desk(late)).obj, addDays(today, -1), 'counted from the day it arrived'); await take_(late, { vendor: glass, project: site }); assert.equal((await one('select count(*)::int c from edoc_outbox where inbox_id=$1', [late])).c, 0);
  const po = (await one(`insert into po(org_id, project_id, vendor_id, title, currency, status, created_by, number) values ($1,$2,$3,'Windows','USD','approved',$4,'PO-G') returning id`, [org, site, glass, admin])).id, mixed = await add({}); await assert.rejects(take_(mixed, { po }), /different currencies/);
});

const item = (p) => ({ item: `x:${Math.random()}`, kind: 'suppliers', project_id: null, who: 'Firm', ref: null, currency: 'TRY', due_on: p.plan_on, usual_on: p.plan_on, moved: false, held: false, sure: 'known', note: null, href: null, ...p });
const base = { today: '2027-01-06', accounts: [{ id: 'a', name: 'Bank', kind: 'bank', currency: 'TRY', books: 100, counted: null, on: null, since: 0, opening: 100 }, { id: 'b', name: 'Dollar', kind: 'bank', currency: 'USD', books: 50, counted: null, on: null, since: 0, opening: 50 }], floors: { TRY: 40, USD: 10 }, usual: {} };

test('thirteen weeks: what is held stays out, usual purchases fill the weeks nobody knows yet', () => {
  assert.equal(W.mondayOf('2027-01-06'), '2027-01-04'); assert.equal(W.lastDay('2027-01-06'), '2027-04-04');
  const items = [item({ plan_on: '2027-01-08', amount: -30 }), item({ plan_on: '2027-01-11', amount: 20, kind: 'clients' }), item({ plan_on: '2027-01-12', amount: -500, held: true }), item({ plan_on: '2027-01-13', amount: -5, currency: 'USD' }), item({ plan_on: '2027-02-03', amount: -10 })];
  const w = W.weeksOf(items, base, 'TRY'); assert.equal(w.length, 13); assert.deepEqual([w[0].close, w[1].close, w[4].close], [70, 90, 80]); assert.equal(W.weeksOf(items, base, 'USD')[12].close, 45, 'currencies are never added together');
  const u = W.weeksOf(items, { ...base, usual: { TRY: 15 } }, 'TRY'); assert.equal(u[3].close, 90, 'the first four weeks are known'); assert.equal(u[4].by.usual, -5, 'only what is missing to an ordinary week'); assert.equal(u[5].by.usual, -15); assert.equal(W.weeksOf(items, { ...base, usual: { TRY: 15 } }, 'TRY', false)[12].close, 80, 'without estimates');
  assert.deepEqual(W.currenciesOf(base, [...items, item({ plan_on: '2027-01-08', amount: 1, currency: 'EUR' })]), ['TRY', 'USD', 'EUR']);
});

test('a short week: how much is missing and what helps, the nearest payment first', () => {
  const items = [item({ item: 'near', plan_on: '2027-01-19', amount: -30 }), item({ item: 'far', plan_on: '2027-01-08', amount: -25 }), item({ item: 'pay', plan_on: '2027-01-20', amount: -35, kind: 'payroll' }), item({ item: 'late', plan_on: '2027-02-09', due_on: '2027-01-10', amount: 60, kind: 'clients' }), item({ item: 'loan', plan_on: '2027-01-21', amount: -5, kind: 'other_out' }), item({ item: 'wish', plan_on: '2027-01-21', amount: -1, kind: 'other_out', sure: 'likely' })];
  const w = W.weeksOf(items, base, 'TRY'), g = W.shortage(w, 40); assert.deepEqual(g, { from: 2, until: 5, need: 36 }); assert.equal(W.shortage(w, 0), null);
  const r = W.rescue(items, base, 'TRY', w, g); assert.deepEqual(r.wait.map((x) => [x.x.item, x.enough]), [['near', false], ['wish', false], ['far', false]], 'a salary and a fixed instalment do not wait'); assert.deepEqual(r.late.map((x) => x.item), ['late']); assert.equal(r.to, '2027-02-12', 'Friday of the week that stands again'); assert.deepEqual(r.spare, [{ currency: 'USD', amount: 40 }]);
  const never = W.shortage(W.weeksOf([item({ plan_on: '2027-01-08', amount: -90 })], base, 'TRY'), 40); assert.equal(never.until, null); assert.deepEqual(W.rescue(items, base, 'TRY', w, never).wait, [], 'nothing to wait for when no week recovers');
  assert.equal(W.unitOf([12_000_000]).by, 1e6); assert.equal(W.unitOf([900]).by, 1);
});

test('what the day asks for on a cheque, a tax and an incoming invoice', () => {
  const c = (p) => Q.chequeState({ side: 'in', status: 'portfolio', due_on: '2027-01-10', show_by: '2027-01-20', ...p }, p.at).state;
  assert.deepEqual([c({ at: '2026-12-01' }), c({ at: '2027-01-05' }), c({ at: '2027-01-10' }), c({ at: '2027-01-21' }), c({ at: '2027-01-12', status: 'bank' }), c({ at: '2027-01-12', status: 'endorsed' }), c({ at: '2027-01-12', status: 'collected' })], ['later', 'week', 'show', 'lost', 'asked', 'passed_on', 'finished']);
  assert.deepEqual([c({ at: '2027-01-12', side: 'out', status: 'given' }), c({ at: '2027-01-08', side: 'out', status: 'given' }), c({ at: '2026-12-08', side: 'out', status: 'given' })], ['overdue', 'pay', 'later']);
  const t = (p) => T.taxState({ pays: true, amount: 100, guess: false, filed_on: null, paid_on: null, due_on: '2027-01-28', ...p }, '2027-01-20').state;
  assert.deepEqual([t({}), t({ filed_on: '2027-01-19' }), t({ due_on: '2027-01-26' }), t({ due_on: '2027-01-19' }), t({ paid_on: '2027-01-20' }), t({ amount: 0, filed_on: '2027-01-19' }), t({ amount: 0, guess: true, filed_on: '2027-01-19' }), t({ pays: false, filed_on: '2027-01-19' })], ['open', 'filed', 'soon', 'late', 'done', 'done', 'filed', 'done']);
  const i = (p) => I.inState({ invoice_id: null, status: 'received', object_by: '2027-01-22', ...p }, '2027-01-20').state; assert.deepEqual([i({}), i({ object_by: '2027-01-19' }), i({ status: 'accepted' }), i({ status: 'rejected' }), i({ invoice_id: 'x', status: 'accepted' })], ['waiting', 'late', 'late', 'objected', 'recorded']);
  assert.deepEqual([I.against(100, { received: 150, invoiced: 50 }).verdict, I.against(130, { received: 100, invoiced: 0 }), I.against(80, { received: 100, invoiced: 0 }).verdict, I.against(80, { received: 100, invoiced: 100 }).verdict], ['match', { room: 100, diff: 30, verdict: 'over' }, 'under', 'nothing']);
  const inc = { twin: null, vendor_id: 'v', net: 100, payable: 120, orders: [{ id: 'o', number: 'PO-1', title: null, project: null, named: true, received: 100, invoiced: 0 }] };
  assert.deepEqual([I.finding(inc).code, I.finding({ ...inc, twin: 'x' }).code, I.finding({ ...inc, vendor_id: null }).code, I.finding({ ...inc, orders: [] }).code, I.finding({ ...inc, net: null, payable: 240 }).code], ['match', 'twin', 'unknown', 'no_order', 'over']);
});

test('an e-invoice file: the few fields we need, a broken or hostile file is refused quickly', () => {
  const xml = (p = {}) => `<?xml version="1.0"?><Invoice xmlns:cbc="x"><ext:UBLExtensions><cbc:ID>signature</cbc:ID></ext:UBLExtensions><!-- <cbc:ID>no</cbc:ID> --><cbc:ProfileID>${p.profile ?? 'TICARIFATURA'}</cbc:ProfileID><cbc:ID>ABC2026000000001</cbc:ID><cbc:UUID>0F0E0D0C-0000-4000-8000-000000000001</cbc:UUID><cbc:IssueDate>2026-12-20</cbc:IssueDate><cbc:DocumentCurrencyCode>TRY</cbc:DocumentCurrencyCode>
    <cac:OrderReference><cbc:ID>PO-77</cbc:ID></cac:OrderReference><cac:AdditionalDocumentReference><cbc:ID>other</cbc:ID></cac:AdditionalDocumentReference>
    <cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="MERSISNO">1</cbc:ID></cac:PartyIdentification><cac:PartyIdentification><cbc:ID schemeID="VKN">1234567890</cbc:ID></cac:PartyIdentification><cac:PartyName><cbc:Name>Steel &amp; Co</cbc:Name></cac:PartyName></cac:Party></cac:AccountingSupplierParty>
    <cac:AccountingCustomerParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="VKN">9876543210</cbc:ID></cac:PartyIdentification></cac:Party></cac:AccountingCustomerParty>
    <cac:TaxTotal><cbc:TaxAmount currencyID="TRY">200.00</cbc:TaxAmount></cac:TaxTotal><cac:LegalMonetaryTotal><cbc:TaxExclusiveAmount currencyID="TRY">1000.00</cbc:TaxExclusiveAmount><cbc:PayableAmount currencyID="TRY">1100.00</cbc:PayableAmount></cac:LegalMonetaryTotal>
    <cac:InvoiceLine><cbc:ID>1</cbc:ID></cac:InvoiceLine></Invoice>`;
  assert.deepEqual(readUbl(xml()), { kind: 'efatura', scenario: 'TICARI', ettn: '0f0e0d0c-0000-4000-8000-000000000001', number: 'ABC2026000000001', issue: '2026-12-20', currency: 'TRY', vkn: '1234567890', name: 'Steel & Co', to: '9876543210', order_ref: 'PO-77', net: 1000, vat: 100, payable: 1100 }, 'withheld VAT is not paid to the supplier');
  assert.equal(readUbl(xml({ profile: 'TEMELFATURA' })).scenario, 'TEMEL'); assert.equal(readUbl('<html><body>hello</body></html>'), null); assert.equal(readUbl(''), null); assert.equal(readUbl(xml().replace('schemeID="VKN">1234567890', 'schemeID="VKN">12')), null, 'without a tax number');
  for (const part of ['<cac:InvoiceLine>', '<!--', '<Invoice ', '<cbc:Name>x']) { const at = Date.now(); readUbl(`<Invoice>${part.repeat(200_000)}`); assert.ok(Date.now() - at < 2000, `${part} repeated does not hold the server`); }
});
