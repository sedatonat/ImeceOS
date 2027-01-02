// Decisions on one page (0173): what waits for a person, the facts they decide on, the morning line, and what the page makes of the facts.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const D = await import('../src/lib/decisions.ts');

const TODAY = '2026-12-26';
const facts = (kind, head, o = {}) => ({ kind, id: '1', doc: '1', head, lines: [], budget: null, coded: true, quotes: [], steps: [], files: [], ...o });
const said = (f) => D.signalsOf(f, TODAY).map((s) => `${s.tone}: ${s.text}`);

test('an order: over the budget, dearer than last time and late come first', () => {
  const budget = [{ code: '06.01', name: 'Plumbing', currency: 'USD', budget: 1000, used: 700, waiting: 0, this: 400 }];
  const quotes = [{ vendor: 'A', total: 90, currency: 'USD', try: 3600, lead_days: 9, tech: null, out: false, chosen: false }, { vendor: 'B', total: 99, currency: 'USD', try: 3960, lead_days: 9, tech: null, out: false, chosen: true }];
  const s = said(facts('po', { net: 400, line_count: 2, price_lines: 1, price_pct: 18.24, est_pct: 1, no_code: 0, delivery_date: '2027-01-20', needed_on: '2027-01-10', vendor_orders: 3 }, { budget, quotes }));
  assert.deepEqual(s, [
    'danger: Goes over the budget of Plumbing by 100.00 USD.', 'danger: 18.24% dearer than the last purchase. (1 of 2 lines could be compared)',
    'warn: The chosen quote is 10.00% above the lowest of 2 quotes.', 'warn: Delivery is 10 days after the day it is needed (10.01.2027).', 'muted: 3 earlier orders with this supplier.']);
});
test('a budget that is enough alone, but not together with the other orders in approval', () => {
  const b = { code: '01', name: null, currency: 'TRY', budget: 1000, used: 500, waiting: 300, this: 300 };
  assert.deepEqual(D.leftOf(b), { left: 200, all: -100 });
  assert.match(said(facts('mr', { net: 300, line_count: 1, no_price: 0 }, { budget: [b] }))[0], /^warn: The budget of 01 is enough for this record, but not together/);
});
test('without a budget or a code the page says so instead of staying silent', () => {
  assert.ok(said(facts('mr', { net: 1, line_count: 1 }, { coded: false })).includes('warn: The lines have no budget code, so the budget cannot be checked.'));
  assert.ok(said(facts('mr', { net: 1, line_count: 1 }, { budget: [] })).includes('warn: No budget is entered for this kind of work.'));
  assert.deepEqual(said(facts('mr', { net: null, line_count: 1 })).filter((x) => /budget/.test(x)), []); // the reader may not see prices
});
test('material that already lies in the warehouse is told before it is bought', () => {
  assert.ok(said(facts('mr', { net: 1, line_count: 3, in_stock: 2, needed_on: '2026-12-01' }, { budget: [] })).includes('warn: 2 of 3 lines lie free in the warehouse: buying may not be needed.'));
});

const leave = (from, to, days, o = {}) => ({ kind: 'leave', id: 'l', doc: 'l', number: 'Ann A', title: `annual|${from}|${to}|${days}`, project: null, sender: null, amount: null, role: null, step: 1, steps: 1, hold: false, since: '2026-12-20T08:00:00Z', ...o });
test('leaves that need no look: not begun, enough days left, few others away', () => {
  const m = leave('2027-01-04', '2027-01-08', 5), note = { left: 5, peers: 9, away: 0 };
  assert.equal(D.leaveIsPlain(m, note, TODAY), true);
  assert.equal(D.leaveIsPlain(m, undefined, TODAY), false); // nothing is known about it
  assert.equal(D.leaveIsPlain(m, { ...note, left: 4 }, TODAY), false);
  assert.equal(D.leaveIsPlain(m, { ...note, away: 2 }, TODAY), false); // three of ten would be away
  assert.equal(D.leaveIsPlain(leave('2026-12-25', '2026-12-28', 2), note, TODAY), false);
  assert.equal(D.leaveText(leave('2026-12-25', '2026-12-28', 2), { ...note, left: 0 }, TODAY), 'has already begun · no leave left');
});
test('what was put on hold comes last, orders before leaves', async () => {
  const rows = [leave('2027-01-04', '2027-01-08', 5), { ...leave('', '', 0), kind: 'po', id: 'held', hold: true }, { ...leave('', '', 0), kind: 'po', id: 'new' }];
  assert.deepEqual((await D.decisionsOf({ rpc: async () => ({ data: rows, error: null }) })).map((m) => m.id), ['new', 'l', 'held']);
});

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role, first_name) values ($1,$2,'active',$3,$4) on conflict (id) do update set status='active', role=$3, first_name=$4`, [id, `${name}@example.com`, role, name]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), ann = await user('ann'), bob = await user('bob'), cem = await user('cem');
const org = (await one('select id from organizations')).id;
const [{ id: p }] = await as(admin, `insert into projects(job_no,name) values ('T1','One') returning id`);
const [{ id: v }] = await as(admin, `insert into vendors(name) values ('Pipe Works') returning id`);
const mine = async (u) => (await as(u, 'select approval_mine() r'))[0].r, count = async (u) => (await as(u, 'select approval_count() n'))[0].n;
const look = async (u, kind, id) => (await as(u, 'select approval_facts($1,$2) r', [kind, id]))[0].r;
// Only the reading side is tested here: the records are written past the triggers of the approval screens.
await db.exec('set session_replication_role = replica');
await db.query(`insert into exchange_rates(currency, rate_date, rate_try) values ('USD', core_today()-60, 20), ('USD', core_today(), 40) on conflict (rate_date, currency) do update set rate_try = excluded.rate_try`);
await db.query(`insert into fin_settings(org_id, project_id, currency) values ($1,$2,'USD') on conflict (project_id) do update set currency = 'USD'`, [org, p]);
await db.query(`insert into budget_lines(org_id, project_id, wps_code, description, original_amount, currency) values ($1,$2,'06.01','Plumbing',1000,'USD')`, [org, p]);
const bch = (await one(`insert into fin_budget_changes(org_id, project_id, number, title, status) values ($1,$2,'B1','More','approved') returning id`, [org, p])).id;
await db.query(`insert into fin_budget_change_lines(org_id, change_id, wps_code, amount) values ($1,$2,'06.01',100)`, [org, bch]); // dollars, the currency of the project
const order = async (number, status, price, days, currency = 'USD') => {
  const id = (await one(`insert into po(org_id, project_id, vendor_id, number, title, status, currency, created_by, originator, created_at) values ($1,$2,$3,$4,'Pipes',$5,$6,$7,$7, now() - make_interval(days => $8)) returning id`, [org, p, v, number, status, currency, ann, days])).id;
  await db.query(`insert into po_lines(org_id, po_id, item_no, description, qty, unit, unit_price, wps_code, stock_code) values ($1,$2,1,'Pipe DN40',10,'M',$3,'06.01.02','S1')`, [org, id, price]);
  return id;
};
const old = await order('PO-1', 'approved', 1000, 60, 'TRY'); // 50 dollars a metre on that day
const po = await order('PO-2', 'waiting', 60, 1);
await db.query(`insert into po_approvals(org_id, po_id, step, role_name, decision, decided_at, approver) values ($1,$2,0,'originator','approved',now(),$3),($1,$2,1,'cost_control','waiting',null,null)`, [org, po, ann]);
await db.query(`insert into user_roles(org_id, user_id, role_name) values ($1,$2,'cost_control')`, [org, bob]);
await db.exec('set session_replication_role = origin');

test('an order waits for those who hold the role of its step, not for its author', async () => {
  const [m] = await mine(bob);
  assert.deepEqual([m.kind, m.number, m.role, m.step, m.steps, m.amount, m.currency, m.sender, m.hold], ['po', 'PO-2', 'cost_control', 2, 2, 600, 'USD', 'ann', false]);
  assert.deepEqual([await count(bob), await count(cem), await count(ann)], [1, 0, 0]);
  await db.query(`insert into user_roles(org_id, user_id, role_name) values ($1,$2,'cost_control')`, [org, ann]);
  assert.equal(await count(ann), 0);
  assert.equal((await as(bob, 'select shell_data() r'))[0].r.counts.decide, 1);
});

test('the budget stands in the currency of the project, changes included; the last price is compared in dollars of its day', async () => {
  const f = await look(bob, 'po', po);
  assert.deepEqual(f.budget, [{ code: '06.01', name: 'Plumbing', currency: 'USD', budget: 1100, used: 250, waiting: 0, this: 600 }]); // 10,000 lira are 250 dollars today
  assert.deepEqual([f.head.net, f.head.price_pct, f.head.price_lines, f.head.vendor_orders], [600, 20, 1, 1]);
  assert.deepEqual([f.lines[0].last_price, f.lines[0].last_currency, f.lines[0].pct], [1000, 'TRY', 20]);
  assert.deepEqual(f.steps.map((s) => [s.role, s.decision, s.by]), [['originator', 'approved', 'ann'], ['cost_control', 'waiting', null]]);
  assert.equal(await look(bob, 'po', '00000000-0000-4000-8000-000000000001'), null);
  assert.equal(await look(bob, 'nonsense', po), null);
  assert.ok(old);
});

test('leaves only for those who decide on them; days left and others away', async () => {
  const emp = async (no, name, uid = null) => (await one(`insert into hr_employees(org_id,reg_no,first_name,last_name,title,project_id,start_date,user_id) values ($1,$2,$3,'X','Welder',$4,core_today()-800,$5) returning id`, [org, no, name, p, uid])).id;
  const a = await emp('1', 'Ali'), b = await emp('2', 'Veli'), own = await emp('3', 'Cem', cem);
  await db.exec('set session_replication_role = replica');
  const ask = async (e, status, from = 5) => (await one(`insert into hr_leaves(org_id,employee_id,kind,start_date,end_date,days,status) values ($1,$2,'annual',core_today()+$4::int,core_today()+$4::int+2,3,$3) returning id`, [org, e, status, from])).id;
  const l = await ask(a, 'pending'); await ask(b, 'approved'); await ask(own, 'pending');
  await db.exec('set session_replication_role = origin');
  assert.equal(await count(cem), 0);
  const prof = (await one(`select id from access_profiles where code='standard' limit 1`)).id;
  await db.query(`insert into profile_permissions(org_id,profile_id,permission) select $1,$2,k from unnest(array['hr.leaves.decide','hr.employees.view']) k on conflict do nothing`, [org, prof]);
  const list = (await mine(cem)).filter((m) => m.kind === 'leave');
  assert.deepEqual(list.map((m) => m.id), [l]); // not their own
  assert.match(D.mineTitle(list[0]), /^annual leave · \d\d\.\d\d\.\d{4} – .* · 3\.00 working days$/);
  const note = (await as(cem, 'select approval_leaves($1) r', [[l]]))[0].r[l];
  assert.deepEqual([note.peers, note.away], [2, 1]);
  assert.ok(note.left > 0);
  const f = await look(cem, 'leave', l);
  assert.deepEqual([f.head.number, f.head.job, f.head.days, f.head.peers, f.head.away, f.head.away_names], ['Ali X', 'Welder', 3, 2, 1, ['Veli X']]);
});

test('one line in the morning for each person who has something to decide, once a day', async () => {
  await db.query('select approval_morning()');
  const rows = async () => (await db.query(`select p.first_name as who, n.title, n.body, n.link from notifications n join profiles p on p.id = n.user_id where n.dedupe_key like 'approval:day:%' order by 1`)).rows;
  const first = await rows(), of = (w) => first.find((r) => r.who === w);
  assert.deepEqual([of('bob').title, of('bob').body, of('bob').link], ['Decisions waiting for you: 3', 'Orders: 1 · Leave: 2', '/app/approvals']);
  await db.query('select approval_morning()');
  assert.equal((await rows()).length, first.length);
  await assert.rejects(as(bob, 'select approval_morning()'), /permission denied/);
});

test('why an expense was refused stays with it; nothing else of it can be changed', async () => {
  const [{ id }] = await as(ann, `insert into exp_claims(spent_on, description, amount) values (core_today(),'taxi',250) returning id`);
  await as(admin, `update exp_claims set status='rejected', decision_note='The receipt cannot be read' where id=$1`, [id]);
  const r = (await as(ann, 'select approval_tracker(false) r'))[0].r.find((x) => x.kind === 'expense');
  assert.deepEqual([r.state, r.remark], ['declined', 'The receipt cannot be read']);
  const [{ id: two }] = await as(ann, `insert into exp_claims(spent_on, description, amount) values (core_today(),'bus',50) returning id`);
  await assert.rejects(as(admin, `update exp_claims set status='approved', amount=5000 where id=$1`, [two]), /cannot be changed/);
});
