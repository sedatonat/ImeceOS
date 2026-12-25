// Bank statements, late clients, final accounts of subcontractors, bids against real cost (0166): what each function allows, who sees what, what is reminded of.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params, role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), books = await user('books'), reader = await user('reader'), site = await user('site'), blind = await user('blind'), chief = await user('chief'), nobody = await user('nobody');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one('select core_today()::text d')).d, D = (n) => addDays(today, n), dot = (d) => d.split('-').reverse().join('.');
const profile = async (uid, code, keys) => {
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
const PRICE = 'procurement.po_line.unit_price.view';
await profile(books, 'books', ['acc.books.view', 'acc.statements.change', 'acc.chases.change', 'acc.journal.post', 'acc.receipt.post']); await profile(reader, 'reader', ['acc.books.view']);
await profile(site, 'site', ['maliyet.hakedis.create', PRICE]); await profile(blind, 'blind', ['maliyet.hakedis.create']); await profile(chief, 'chief', ['maliyet.finals.agree', PRICE]); await profile(nobody, 'nobody', []);
const call = (name, uid, p) => as(uid, `select ${name}($1) r`, [JSON.stringify(p)]).then((r) => r[0].r);
const project = (await one(`insert into projects(job_no, name, org_id, country) values ('G1','G1',$1,'TR') returning id`, [org])).id;
await db.query(`insert into exchange_rates(currency, rate_date, rate_try) values ('USD',$1,40) on conflict (rate_date, currency) do update set rate_try = excluded.rate_try`, [D(-90)]);
const till = async (name, currency) => (await as(admin, `insert into acc_cash_accounts(kind, name, currency) values ('bank',$1,$2) returning id`, [name, currency]))[0].id, lira = await till('Lira account', 'TRY'), dollars = await till('Dollar account', 'USD');
const gl = async (cash) => (await one('select account_id from acc_cash_accounts where id=$1', [cash])).account_id, acc = async (code) => (await one('select id from acc_accounts where org_id=$1 and code=$2', [org, code])).id;
const party = async (name, kind = 'customer') => (await as(admin, 'insert into acc_parties(kind, name) values ($1,$2) returning id', [kind, name]))[0].id, client = await party('Dicle Yapı A.Ş.'), other = await party('Fırat İnşaat');
/** An entry of our books on a bank account; returns the line that stands on the bank. */
const entry = async (on, amount, { cash = lira, text = 'By hand', against = '770', pay = null, rate = 1 } = {}) => {
  const j = (await one(`insert into acc_journals(org_id, entry_date, description, kind, status) values ($1,$2,$3,'manual','draft') returning id`, [org, on, text])).id, v = Math.round(amount * rate * 100) / 100, cur = cash === lira ? 'TRY' : 'USD';
  for (const [a, x, p] of [[await gl(cash), v, null], [await acc(against), -v, pay]]) await db.query('insert into acc_journal_lines(org_id, journal_id, account_id, party_id, debit, credit, currency, fx_rate, amount_fc) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [org, j, a, p, Math.max(x, 0), Math.max(-x, 0), cur, rate, cur === 'TRY' ? null : Math.abs(amount)]);
  await db.query(`update acc_journals set status='posted' where id=$1`, [j]);
  return { j, id: (await one('select id from acc_journal_lines where journal_id=$1 and account_id=$2', [j, await gl(cash)])).id, no: (await one('select number from acc_journals where id=$1', [j])).number };
};
const sale = async (pay, net, due, currency = 'TRY') => { const id = (await as(admin, `insert into acc_sales_invoices(party_id, project_id, description, net_amount, vat_pct, invoice_date, due_date, currency) values ($1,$2,'Work',$3,0,$4,$5,$6) returning id`, [pay, project, net, addDays(due, -20), due, currency]))[0].id; await as(admin, `update acc_sales_invoices set status='issued' where id=$1`, [id]); return id; };
const vendor = (await one(`insert into vendors(name, org_id, vendor_type) values ('Mason','${org}','subcontractor') returning id`)).id, V2 = (await one(`insert into vendors(name, org_id, vendor_type) values ('Painter','${org}','subcontractor') returning id`)).id;
const load = (p, uid = books) => call('acc_statement_add', uid, p), L = (on, text, amount, ref) => ({ on, text, amount, ref });
const line = async (text) => (await one('select l.*, (select count(*)::int from acc_statement_links k where k.line_id = l.id) as links, (select max(k.how) from acc_statement_links k where k.line_id = l.id) as how from acc_statement_lines l where l.text = $1', [text]));
const status = async (cash = lira, uid = reader) => (await as(uid, `select closing::float8 closing, books::float8 books, bank_n, bank_in::float8 bank_in, bank_out::float8 bank_out, book_n, book_in::float8 book_in, book_out::float8 book_out, breaks, first_on::text a, to_on::text b from acc_statement_accounts() where id=$1`, [cash]))[0];

test('a statement comes in whole or not at all', async () => {
  const good = { account: lira, from: D(-30), to: D(-21), opening: 0, closing: 100, file: 'a.csv', hash: 'h1', lines: [L(D(-30), 'one', 60), L(D(-25), 'two', 40)] };
  for (const [p, why] of [[{ account: dollars, lines: [] }, /between 1 and 5,000/], [{ account: null }, /Choose the bank account/], [{ from: D(-20), to: D(-21) }, /first and the last day/], [{ to: D(1) }, /ends after today/], [{ closing: null }, /balance at the start and at the end/],
    [{ closing: 112.5 }, /12\.50 is missing/], [{ from: D(-29) }, /outside the days/]]) await assert.rejects(load({ ...good, ...p }), why);
  await assert.rejects(load(good, reader), /not authorized/); await assert.rejects(load(good, nobody), /not authorized/);
  const r = await load(good); assert.deepEqual([r.lines, r.matched], [2, 0]);
  await assert.rejects(load({ ...good, from: D(-20), to: D(-15), lines: [L(D(-18), 'x', 100)] }), new RegExp(`already loaded on ${dot(today)}`)); await assert.rejects(load({ ...good, hash: 'h2' }), new RegExp(`The days ${dot(D(-30))} to ${dot(D(-21))} are already loaded`));
  assert.equal((await as(nobody, 'select count(*)::int n from acc_statement_lines'))[0].n, 0, 'only who sees the books'); await as(books, 'update acc_statement_lines set amount = 1').catch(() => null); assert.equal((await one('select sum(amount)::float8 s from acc_statement_lines')).s, 100, 'only through the functions');
  await assert.rejects(as(books, 'select acc_statement_undo($1, $2)', [r.id, ' ']), /Write why/); assert.equal((await as(books, 'select acc_statement_undo($1, $2) n', [r.id, 'wrong file']))[0].n, 2);
  assert.equal((await status()).b, null, 'nothing is loaded any more'); await assert.rejects(as(books, 'select acc_statement_undo($1, $2)', [r.id, 'again']), /not found/);
  assert.equal((await load(good)).lines, 2, 'the same file may come again after it was taken back'); await as(books, 'select acc_statement_undo((select id from acc_statements where undone_on is null), $1)', ['the test goes on']);
});

let e = {};
test('the same amount within a few days is matched by itself, two equal ones only when the bank names one of them', async () => {
  e.rent = await entry(D(-28), -5000, { text: 'Rent' }); e.a = await entry(D(-27), -700, { text: 'A' }); e.b = await entry(D(-26), -700, { text: 'B' }); e.dicle = await entry(D(-26), 900, { text: 'From Dicle', against: '120', pay: client }); e.firat = await entry(D(-25), 900, { text: 'From Firat', against: '120', pay: other });
  e.far = await entry(D(-24), -333, { text: 'Far' }); e.p1 = await entry(D(-24), -100); e.p2 = await entry(D(-24), -200); e.p3 = await entry(D(-24), -300); e.late = await entry(D(-22), -45, { text: 'Not at the bank yet' });
  const r = await load({ account: lira, from: D(-30), to: D(-10), opening: 1000, closing: 1000 - 5000 - 700 + 900 - 333 - 600 - 12.5 + 250, file: 'b.csv', hash: 'b1', lines: [L(D(-28), 'KIRA', -5000), L(D(-26), 'EFT 1', -700), L(D(-25), 'DİCLE YAPI GELEN HAVALE', 900), L(D(-12), 'LATE ONE', -333), L(D(-23), 'THREE BILLS', -600), L(D(-22), 'MASRAF KOMISYON', -12.5), L(D(-21), 'GELEN', 250)] });
  assert.equal(r.matched, 2, 'the rent, and Dicle by its name'); assert.equal((await line('KIRA')).how, 'auto'); assert.equal((await one('select line_id from acc_statement_links where journal_line_id=$1', [e.dicle.id])).line_id, (await line('DİCLE YAPI GELEN HAVALE')).id);
  assert.equal((await line('EFT 1')).links, 0, 'between two equal ones it does not guess'); assert.equal((await line('LATE ONE')).links, 0, 'twelve days apart is not the same');
  const s = await status(); assert.deepEqual([s.closing, s.bank_n, s.bank_in, s.bank_out, s.breaks], [-4495.5, 5, 250, -1645.5, 0]); assert.equal(s.book_n, 8); assert.equal(s.book_in, 900); assert.equal(s.book_out, -700 - 700 - 333 - 600 - 45);
  // what the open lines of both sides do not explain is what stood at the bank before the first statement
  assert.equal(Math.round((s.closing - s.books - (s.bank_in + s.bank_out) + (s.book_in + s.book_out)) * 100) / 100, 1000);
  assert.equal((await as(nobody, 'select count(*)::int n from acc_statement_accounts()'))[0].n, 0); assert.equal((await as(nobody, 'select count(*)::int n from acc_statement_open($1)', [lira]))[0].n, 0);
  assert.equal((await as(books, 'select acc_statement_again($1) n', [lira]))[0].n, 0, 'nothing new, nothing guessed');
});
test('a person matches one line with several entries, but only when they make the amount', async () => {
  const link = (l, ids, uid = books) => as(uid, 'select acc_statement_link($1,$2)', [l, ids]), three = (await line('THREE BILLS')).id, one1 = (await line('EFT 1')).id;
  await assert.rejects(link(three, []), /at least one entry/); await assert.rejects(link(three, [e.p1.id, e.p2.id]), /make -300\.00, the bank says -600\.00/); await assert.rejects(link(three, [e.rent.id]), /already matched with another/); await assert.rejects(link(three, [e.p1.id], reader), /not authorized/);
  const usd = await entry(D(-24), -600, { cash: dollars, rate: 40 }); await assert.rejects(link(three, [usd.id]), /does not belong to this bank account/);
  await link(three, [e.p1.id, e.p2.id, e.p3.id]); assert.deepEqual([(await line('THREE BILLS')).links, (await line('THREE BILLS')).how], [3, 'hand']); await assert.rejects(link(three, [e.a.id]), /already matched/);
  await link(one1, [e.a.id]); await link((await line('LATE ONE')).id, [e.far.id]); assert.equal((await status()).bank_n, 2);
  await as(books, 'select acc_statement_unlink($1)', [one1]); assert.equal((await line('EFT 1')).links, 0); assert.equal((await one('select status from acc_journals where id=$1', [e.a.j])).status, 'posted', 'an entry that was there before stays'); await link(one1, [e.a.id]);
  // an entry and its reversal cancel each other: nobody waits for them at the bank
  const open = (await status()).book_n, wrong = await entry(D(-23), -77, { text: 'Wrong' }); assert.equal((await status()).book_n, open + 1);
  await db.query('select acc__reverse($1, $2, $3)', [wrong.j, D(-22), 'typed twice']); assert.equal((await status()).book_n, open);
  await as(books, 'select acc_statement_note($1,$2)', [(await line('GELEN')).id, 'Asked the branch']); assert.deepEqual([(await line('GELEN')).note, (await line('GELEN')).noted_by], ['Asked the branch', books]); await as(books, `select acc_statement_note($1,' ')`, [(await line('GELEN')).id]); assert.equal((await line('GELEN')).noted_on, null);
});
test('what only the bank knows is booked from its line, and what it was called is remembered', async () => {
  const fee = (await line('MASRAF KOMISYON')).id, book = (l, p, uid = books) => as(uid, 'select acc_statement_book($1,$2) v', [l, JSON.stringify(p)]).then((r) => r[0].v);
  await assert.rejects(book(fee, {}), /account of the other side/); await assert.rejects(book(fee, { account: await gl(lira) }), /cannot be the same bank account/); await assert.rejects(book(fee, { account: '320' }), /needs a party/); await assert.rejects(book(fee, { account: '653', on: D(-23) }), /between the day at the bank and today/);
  await assert.rejects(book(fee, { account: '653', words: 'rent' }), /do not stand in the text/); assert.equal((await line('MASRAF KOMISYON')).links, 0, 'a refusal leaves nothing behind');
  const v = await book(fee, { account: '653', text: 'Bank charge', words: 'masraf' }), rows = (await db.query('select a.code, l.debit::float8 d, l.credit::float8 c from acc_journal_lines l join acc_accounts a on a.id=l.account_id where journal_id=$1 order by a.code desc', [v])).rows;
  assert.deepEqual(rows.map((r) => [r.code.slice(0, 3), r.d, r.c]), [['653', 12.5, 0], ['102', 0, 12.5]]); assert.equal((await line('MASRAF KOMISYON')).how, 'booked'); assert.equal((await one('select entry_date::text d from acc_journals where id=$1', [v])).d, D(-22), 'on the day of the bank');
  assert.deepEqual((await as(reader, 'select words, side, says from acc_statement_rules'))[0], { words: 'masraf', side: 'out', says: 'Bank charge' });
  await as(books, 'select acc_statement_unlink($1)', [fee]); assert.ok((await one('select reversed_by from acc_journals where id=$1', [v])).reversed_by, 'the voucher written from the line is reversed'); const s = await status(); assert.equal(s.bank_n, 2); assert.equal((await as(reader, 'select count(*)::int n from acc_statement_open($1) where journal_id=$2', [lira, v]))[0].n, 0);
  await book(fee, { account: '780', text: 'Charge again', words: 'MASRAF' }); assert.equal((await as(reader, 'select count(*)::int n from acc_statement_rules'))[0].n, 1, 'the same words change the rule'); await assert.rejects(book(fee, { account: '653' }), /already matched/);
  // a dollar account: the voucher in lira at the rate of the day, the account in dollars
  await load({ account: dollars, from: D(-30), to: D(-10), opening: 0, closing: -610, file: 'c.csv', hash: 'c1', lines: [L(D(-24), 'USD OUT', -600), L(D(-20), 'USD FEE', -10)] }); assert.equal((await line('USD OUT')).how, 'auto', 'matched in the currency of the account');
  const f = await book((await line('USD FEE')).id, { account: '653' }); assert.deepEqual((await db.query('select l.credit::float8 c, l.amount_fc::float8 fc, l.currency from acc_journal_lines l where journal_id=$1 and account_id=$2', [f, await gl(dollars)])).rows, [{ c: 400, fc: 10, currency: 'USD' }]);
  const u = await status(dollars); assert.deepEqual([u.closing, u.books, u.bank_n, u.book_n], [-610, -610, 0, 0], 'both sides say the same');
});
test('money of a client that is at the bank closes the invoice, and comes back open when the match is taken back', async () => {
  const s1 = await sale(client, 250, D(-15)), receive = (l, p, uid = books) => as(uid, 'select acc_statement_receive($1,$2) v', [l, JSON.stringify(p)]).then((r) => r[0].v), came = (await line('GELEN')).id;
  await assert.rejects(receive(came, {}), /Choose the client/); await assert.rejects(receive((await line('MASRAF KOMISYON')).id, { party: client }), /Only money that came in/);
  const r = await receive(came, { invoice: s1, note: 'found at the bank' }); assert.equal((await one('select status from acc_sales_invoices where id=$1', [s1])).status, 'paid'); assert.deepEqual((await db.query('select kind, received_on::text d, amount::float8 a, note from acc_receipts where id=$1', [r])).rows[0], { kind: 'invoice', d: D(-21), a: 250, note: 'found at the bank' });
  assert.equal((await line('GELEN')).how, 'booked'); assert.equal((await status()).bank_n, 0); await as(books, 'select acc_statement_unlink($1)', [came]);
  assert.deepEqual([(await one('select status from acc_receipts where id=$1', [r])).status, (await one('select status from acc_sales_invoices where id=$1', [s1])).status, (await status()).bank_n], ['cancelled', 'issued', 1]);
  const free = await receive(came, { party: other }); assert.equal((await one('select kind from acc_receipts where id=$1', [free])).kind, 'on_account', 'without an invoice it stands on the account of the client');
  // the next statement does not begin where the last one ended
  await load({ account: lira, from: D(-9), to: D(-8), opening: -4400, closing: -4390, file: 'd.csv', hash: 'd1', lines: [L(D(-9), 'D1', 10)] }); assert.equal((await status()).breaks, 1); await as(books, `select acc_statement_undo((select id from acc_statements where file_hash='d1'), 'test')`);
});
test('the end of the month asks for the statements and for the lines nobody booked', async () => {
  const p = (await one('select id from acc_periods where org_id=$1 and $2::date between starts_on and ends_on', [org, today]).catch(() => null))?.id ?? (await one('select id from acc_periods where org_id=$1 order by 1 limit 1', [org])).id, r = (await as(books, 'select acc_month_end($1) r', [p]))[0].r, all = JSON.stringify(r);
  assert.ok(all.includes('statements') && all.includes('bank_lines'), all.slice(0, 300));
});

const chase = (p, uid = books) => call('acc_chase_add', uid, p);
const plan = async (invoice) => (await one(`select plan_on::text d, note from fin_cash_dates where item='sale:' || $1`, [invoice]));
test('a promise of a client moves the expected day of its invoices', async () => {
  const late1 = await sale(other, 400, D(-40)), late2 = await sale(other, 600, D(-10)), next = await sale(other, 50, D(20)), usd = await sale(client, 80, D(-5), 'USD');
  const rows = await as(reader, `select name, currency, open::float8 open, late::float8 late, late_n, oldest_due::text d, next_due::text n from acc_late_clients() order by name, currency`);
  assert.deepEqual(rows, [{ name: 'Dicle Yapı A.Ş.', currency: 'TRY', open: 250, late: 250, late_n: 1, d: D(-15), n: null }, { name: 'Dicle Yapı A.Ş.', currency: 'USD', open: 80, late: 80, late_n: 1, d: D(-5), n: null }, { name: 'Fırat İnşaat', currency: 'TRY', open: 1050, late: 1000, late_n: 2, d: D(-40), n: D(20) }]);
  assert.equal((await as(nobody, 'select count(*)::int n from acc_late_clients()'))[0].n, 0);
  await assert.rejects(chase({ party: other, kind: 'call' }), /check constraint/, 'a call says something'); await assert.rejects(chase({ party: other, kind: 'call', says: 'x', on: D(1) }), /after today/); await assert.rejects(chase({ party: other, kind: 'call', promise_on: D(-3), on: D(-2) }), /before the conversation/); await assert.rejects(chase({ party: other, kind: 'call', says: 'x' }, reader), /not authorized/);
  const c = await chase({ party: other, kind: 'call', person: 'Ayşe', says: 'Pays on Friday', promise_on: D(5) }); assert.deepEqual(await one('select promise_amount::float8 a, currency from acc_chases where id=$1', [c]), { a: 1000, currency: 'TRY' }, 'nothing said about the amount: everything that is late');
  assert.deepEqual([await plan(late1), await plan(late2), await plan(next)], [{ d: D(5), note: 'Söz: Ayşe' }, { d: D(5), note: 'Söz: Ayşe' }, undefined]);
  await chase({ party: other, kind: 'call', person: 'Ayşe', says: 'Only a part', promise_on: D(8), promise_amount: 300 }); assert.deepEqual([(await plan(late1)).d, (await plan(late2)).d], [D(8), D(5)], 'the oldest first, as far as the amount goes');
  await assert.rejects(chase({ party: client, kind: 'call', promise_on: D(3), promise_amount: 10 }), /Choose the currency/); await chase({ party: client, kind: 'call', promise_on: D(3), currency: 'USD' }); assert.equal((await plan(usd)).d, D(3));
  await assert.rejects(chase({ party: other, invoice: usd, kind: 'mail' }), /no longer open/);
  const state = async (id) => (await as(reader, 'select state, came::float8 came, latest from acc_promises() where id=$1', [id]))[0]; assert.deepEqual(await state(c), { state: 'waiting', came: 0, latest: false });
  await assert.rejects(as(admin, 'select acc_chase_drop($1)', [crypto.randomUUID()]), /Only the person/); await as(books, 'select acc_chase_drop($1)', [c]); assert.equal(await plan(late2), undefined, 'the day goes with the promise'); assert.equal((await plan(late1)).d, D(8));
  // kept, late and broken
  const said = async (days, on, amount = 100, back = 20) => (await one(`insert into acc_chases(org_id, party_id, invoice_id, kind, on_day, says, promise_on, promise_amount, currency, created_by) values ($1,$2,$3,'call',$4,'x',$5,$6,'TRY',$7) returning id`, [org, other, on, D(-back), D(days), amount, books])).id;
  const pay = (invoice, amount, on) => as(admin, 'insert into acc_receipts(party_id, sales_invoice_id, cash_account_id, amount, received_on) values ($1,$2,$3,$4,$5)', [other, invoice, lira, amount, on]);
  const k = await said(-12, late1), b = await said(-2, late2), x = await said(-15, next, 50, 25); await pay(late1, 100, D(-10)); await pay(next, 50, D(-3));
  assert.deepEqual([(await state(k)).state, (await state(b)).state, (await state(x)).state], ['kept', 'broken', 'late'], 'three days are allowed for the bank');
});
test('an objection stops the reminders until it is closed, and the steps are ours to set', async () => {
  const d = await chase({ party: client, kind: 'dispute', says: 'Quantity is wrong' }); await assert.rejects(chase({ party: client, kind: 'dispute', says: 'again' }), /already open/); await assert.rejects(chase({ party: client, kind: 'legal', says: 'x', promise_on: D(4) }), /check constraint/);
  await assert.rejects(as(books, `select acc_chase_close($1, ' ')`, [d]), /Write how it ended/); await as(books, 'select acc_chase_close($1, $2)', [d, 'They accepted']); await assert.rejects(as(books, 'select acc_chase_close($1, $2)', [d, 'x']), /not found/); await chase({ party: client, kind: 'dispute', says: 'a new one' });
  const steps = (p, uid = books) => as(uid, 'select acc_chase_steps_save($1)', [JSON.stringify(p)]); await assert.rejects(steps([]), /between one and eight/); await assert.rejects(steps([{ days: 5, kind: 'mail' }, { days: 5, kind: 'call' }]), /same day/); await assert.rejects(steps([{ days: 5, kind: 'mail' }], reader), /not authorized/);
  await steps([{ days: 3, kind: 'mail' }, { days: 12, kind: 'call' }]); await steps([{ days: 7, kind: 'letter' }]); assert.deepEqual(await as(reader, 'select days, kind from acc_chase_steps'), [{ days: 7, kind: 'letter' }]);
});

const subcontract = async (v, status = 'approved', type = 'SC') => (await one(`insert into po(org_id, project_id, vendor_id, title, po_type, status, currency, retention_pct, created_by) values ($1,$2,$3,'Works',$4,$5,'TRY',10,$6) returning id`, [org, project, v, type, status, admin])).id;
const poline = (po, d, unit, qty, price) => one('insert into po_lines(org_id, po_id, item_no, description, unit, qty, unit_price) values ($1,$2,(select count(*) + 1 from po_lines where po_id=$2),$3,$4,$5,$6) returning id', [org, po, d, unit, qty, price]).then((r) => r.id);
const bill = async (po, no, l, qty, p = {}) => { const h = (await one(`insert into hakedis(org_id, po_id, period_no, period_end, retention_pct, vat_pct, status, created_by) values ($1,$2,$3,$4,10,20,'draft',$5) returning id`, [org, po, no, p.on ?? D(-60 + no), site])).id; await db.query('insert into hakedis_lines(hakedis_id, po_line_id, cum_qty) values ($1,$2,$3)', [h, l, qty]); if (p.status) await db.query('update hakedis set status=$2 where id=$1', [h, p.status]); return h; };
const claim = async (v, amount, p = {}) => (await one(`insert into vendor_claims(org_id, vendor_id, po_id, kind, amount, currency, status, notes) values ($1,$2,$3,'damage',$4,$5,$6,$7) returning id`, [org, v, p.po ?? null, amount, p.currency ?? 'TRY', p.status ?? 'open', p.notes ?? 'Broken glass'])).id;
const rpc = (name, uid, ...a) => as(uid, `select ${name}(${a.map((_, i) => `$${i + 1}`).join(',')}) r`, a).then((r) => r[0].r), payable = async (h) => (await one('select payable::float8 p from v_hakedis_payable where id=$1', [h])).p;
let sc, wall, f;
test('a final account is opened once per subcontract, and only by who may see prices', async () => {
  sc = await subcontract(vendor); wall = await poline(sc, 'Brick wall', 'm2', 100, 50); const waiting = await subcontract(vendor, 'waiting'), order = await subcontract(vendor, 'approved', 'PO');
  const save = (p, uid = site) => call('fin_final_save', uid, p); for (const po of [waiting, order]) await assert.rejects(save({ po }), /approved subcontract/); await assert.rejects(save({ po: sc }, blind), /not authorized/); await assert.rejects(save({ po: sc }, chief), /not authorized/);
  f = await save({ po: sc }); await assert.rejects(save({ po: sc }), /already open/);
  await assert.rejects(save({ id: f, keep_pct: 5 }), /until when/); await assert.rejects(save({ id: f, taken_on: D(-10), defects_until: D(-11) }), /cannot end before/); await save({ id: f, theirs: 5600, taken_on: D(-10), defects_until: D(10), keep_pct: 4, note: 'x' });
  assert.deepEqual(await one('select theirs::float8 t, keep_pct::float8 k, owner_id o from fin_finals where id=$1', [f]), { t: 5600, k: 4, o: site });
  for (const t of ['fin_finals', 'fin_final_points', 'fin_final_marks']) assert.equal((await as(blind, `select count(*)::int n from ${t}`))[0].n, 0, `${t} are prices`); assert.equal((await as(site, 'select count(*)::int n from fin_finals'))[0].n, 1); assert.equal((await as(blind, 'select count(*)::int n from fin_final_list()'))[0].n, 0);
});
test('nothing is agreed while a point is open or a bill is under way', async () => {
  await bill(sc, 1, wall, 60, { status: 'paid' }); const second = await bill(sc, 2, wall, 100);
  const row = (await as(site, 'select value::float8 value, work::float8 as work, kept::float8 kept, bills, waiting, last_no, vat_pct::float8 vat, due::float8 due, paid::float8 paid, claims from fin_final_list($1)', [sc]))[0]; assert.deepEqual({ ...row, claims: row.claims.length }, { value: 5000, work: 5000, kept: 500, bills: 2, waiting: 1, last_no: 2, vat: 20, due: 5500, paid: 3300, claims: 0 });
  const point = (p, uid = site) => call('fin_final_point', uid, { final: f, ...p }), a = await point({ what: 'Extra wall', theirs: 600, ours: 0 }), wrong = await point({ what: 'Typed twice', theirs: 1 }); await point({ id: wrong, drop: true }); await assert.rejects(point({ what: ' ', theirs: 1 }), /check constraint/); await assert.rejects(point({ what: 'x' }, blind), /not authorized/);
  const agree = (p, uid = chief) => call('fin_final_agree', uid, { id: f, agreed: 5400, signed_by: 'Mr Mason', ...p }); await assert.rejects(agree({}, site), /not authorized/); await assert.rejects(agree({}), /nobody has decided/); await point({ id: a, settled: 400, why: 'Half of it was in the price' });
  assert.deepEqual(await one('select settled::float8 s, settled_on::text d, theirs::float8 t from fin_final_points where id=$1', [a]), { s: 400, d: today, t: 600 }); await assert.rejects(agree({}), /still under way/); await db.query(`update hakedis set status='paid' where id=$1`, [second]);
  await assert.rejects(agree({ signed_by: '' }), /who signed/); await assert.rejects(agree({ agreed: null }), /agreed amount/); await assert.rejects(agree({ on: D(1) }), /after today/); await assert.rejects(rpc('fin_final_bill', site, f), /Agree on the amount/); await agree({}); await assert.rejects(agree({}), /already agreed/);
  await assert.rejects(point({ id: a, settled: 1 }), /open it again/); await assert.rejects(call('fin_final_save', site, { id: f, theirs: 1, keep_pct: 4, defects_until: D(10) }), /open it again/); await assert.rejects(rpc('fin_final_reopen', site, f), /not authorized/); await rpc('fin_final_reopen', chief, f); await agree({ on: D(-1) });
  await rpc('fin_final_mark', site, f, 'keys', true, 'All keys are back'); await rpc('fin_final_mark', site, f, 'keys', true, 'All twelve'); assert.deepEqual(await as(site, 'select key, note from fin_final_marks'), [{ key: 'keys', note: 'All twelve' }]); await rpc('fin_final_mark', site, f, 'keys', false, null); assert.equal((await one('select count(*)::int n from fin_final_marks')).n, 0);
});
test('the closing bill brings the account to the agreed amount and keeps only the agreed part', async () => {
  const ours = await claim(vendor, 120), foreign = await claim(vendor, 10, { currency: 'USD' }), done = await claim(vendor, 5, { status: 'offset' }), his = await claim(V2, 7);
  for (const c of [foreign, done, his]) await assert.rejects(rpc('fin_final_bill', site, f, [c]), /closed or in another currency/); await assert.rejects(rpc('fin_final_close', chief, f), /not paid yet/);
  let b = await rpc('fin_final_bill', site, f, [ours]); const h = await one('select period_no n, status, retention_pct::float8 r, price_escalation::float8 e, other_deductions::float8 o, deduction_note d, notes from hakedis where id=$1', [b]);
  assert.deepEqual(h, { n: 3, status: 'draft', r: 4, e: 400, o: 120, d: 'Broken glass', notes: `Kesin hesap · ${dot(D(-1))}` });
  // 5,000 of work at 4 per cent instead of 10 gives 300 back, 400 more with 20 per cent VAT, 120 taken off
  assert.equal(await payable(b), 660); await assert.rejects(rpc('fin_final_reopen', chief, f), /delete its draft first/); await assert.rejects(rpc('fin_final_bill', site, f, []), /not approved yet/);
  await db.query('delete from hakedis where id=$1', [b]); assert.deepEqual(await one('select bill_id, claims from fin_finals where id=$1', [f]), { bill_id: null, claims: [] }, 'without its draft the claim is free again'); b = await rpc('fin_final_bill', site, f, [ours]); await db.query(`update hakedis set status='paid' where id=$1`, [b]);
  await assert.rejects(rpc('fin_final_close', chief, f), /still held back/); await assert.rejects(rpc('fin_final_bill', site, f, []), new RegExp(`runs until ${dot(D(10))}`)); assert.equal((await one('select acc_money_remind() n')).n >= 1, true); assert.ok((await db.query(`select title from notifications where user_id=$1`, [site])).rows.some((r) => r.title.includes(dot(D(10)))));
  await db.query('update fin_finals set defects_until=$2 where id=$1', [f, D(-1)]); const fix = await claim(vendor, 50, { notes: 'Repair by another firm' }), last = await rpc('fin_final_bill', site, f, [fix]); assert.equal(await payable(last), 150, 'the last 200 less the repair'); await assert.rejects(rpc('fin_final_bill', site, f, []), /already given back/);
  await db.query('delete from hakedis where id=$1', [last]); assert.deepEqual(await one('select release_claims r, claims c from fin_finals where id=$1', [f]), { r: [], c: [ours] }, 'the first bill keeps its claims'); const end = await rpc('fin_final_bill', site, f, [fix]); await db.query(`update hakedis set status='paid' where id=$1`, [end]);
  await assert.rejects(rpc('fin_final_close', site, f), /not authorized/); await rpc('fin_final_close', chief, f); assert.deepEqual((await db.query('select status from vendor_claims where id = any($1) order by amount', [[ours, fix]])).rows.map((r) => r.status), ['offset', 'offset']); assert.equal((await one('select status from vendor_claims where id=$1', [foreign])).status, 'open');
  await assert.rejects(rpc('fin_final_mark', site, f, 'keys', true, null), /is closed/); const s = (await as(site, 'select due::float8 due, paid::float8 paid from fin_final_list($1)', [sc]))[0]; assert.deepEqual(s, { due: 6480 - 170, paid: 6480 - 170 }, 'the agreed 5,400 with VAT, less what he owed us');
});
test('the papers of a final account need the right to prices', async () => {
  const file = (uid) => as(uid, `insert into attachments(doc_type, doc_id, file_name, storage_path, uploaded_by) values ('fin_final', $1, 'signed.pdf', $2, $3) returning id`, [f, `fin_final/${f}/signed.pdf`, uid]); await assert.rejects(file(blind), /row-level|not authorized/); assert.equal((await file(site)).length, 1);
  assert.deepEqual([(await as(site, `select count(*)::int n from attachments where doc_type='fin_final'`))[0].n, (await as(blind, `select count(*)::int n from attachments where doc_type='fin_final'`))[0].n], [1, 0]);
});
test('what the job has bought is found by its words and its unit', async () => {
  const po = await subcontract(V2, 'approved', 'PO'); await poline(po, 'Ready-mixed concrete C30/37', 'M3', 100, 10); await poline(po, 'Concrete C30/37 with pump', 'm3', 300, 14); await poline(po, 'Concrete C30/37 sample', 'pcs', 5, 1); const open = await subcontract(V2, 'draft', 'PO'); await poline(open, 'Concrete C30/37', 'm3', 1000, 99);
  const found = await as(site, 'select n, qty::float8 q, unit_price::float8 p, currency c, i from td_bought($1,$2,$3) order by i', [project, ['concrete c30', 'steel', 'x'], ['m3', 'ton', 'm3']]); assert.deepEqual(found, [{ n: 2, q: 400, p: 13, c: 'TRY', i: 1 }]);
  assert.deepEqual((await as(blind, 'select unit_price from td_bought($1,$2,$3)', [project, ['concrete'], ['m3']])).filter((r) => r.unit_price !== null), [], 'nobody reads a price through it who may not see it');
});
test('the morning tells who has to ask again and which promise was broken, once', async () => {
  await db.query('delete from notifications'); await chase({ party: other, kind: 'mail', next_on: today }); const n = (await one('select acc_money_remind() n')).n, titles = (await db.query('select title, link from notifications where user_id=$1 order by title', [books])).rows; assert.ok(n >= 2);
  assert.ok(titles.some((t) => t.title.startsWith('A client is to be asked again today: Fırat') && t.link.endsWith(other))); assert.ok(titles.some((t) => t.title.startsWith('A promised payment did not come: Fırat'))); assert.equal((await one('select acc_money_remind() n')).n, 0);
  await assert.rejects(as(books, 'select acc_money_remind()'), /permission denied/); await assert.rejects(as(books, 'select * from acc__bank_lines($1,$2,$3,$4)', [org, lira, D(-30), today]), /permission denied/);
});
