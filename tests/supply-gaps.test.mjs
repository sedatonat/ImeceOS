// Supply gaps (0150): what an order really cost, orders nobody closes, the clock of containers, material another site has, and who carries how much work.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const C = await import('../src/lib/real-cost.ts');
const K = await import('../src/lib/closing.ts');
const B = await import('../src/lib/containers.ts');
const S = await import('../src/lib/surplus.ts');
const W = await import('../src/lib/workload.ts');
const { sums } = await import('../src/lib/money-sums.ts');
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
const admin = await user('admin', 'admin'), clerk = await user('clerk'), keeper = await user('keeper'), reader = await user('reader');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, day = (n) => addDays(today, n);
const profile = async (uid, code, keys) => { await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id=$1)`, [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id; for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]); };
await profile(reader, 'reader', []); await profile(clerk, 'buyer_x', ['procurement.mr.create', 'procurement.po.change', 'logistics.logistics_costs.create']); await profile(keeper, 'keeper_x', ['warehouse.project_transfers.create']);
const site = async (no, country = 'TR') => (await one(`insert into projects(job_no, name, org_id, country) values ($1,$1,$2,$3) returning id`, [no, org, country])).id;
const s1 = await site('S1'), s2 = await site('S2'), s3 = await site('S3', 'IQ');
const vendor = (await one(`insert into vendors(name, org_id, vendor_type) values ('Steel firm',$1,'supplier') returning id`, [org])).id;
const house = async (code, project) => (await one(`insert into warehouses(code, name, project_id, org_id) values ($1,$1,$2,$3) returning id`, [code, project, org])).id;
const w1 = await house('W1', s1), w2 = await house('W2', s2), w3 = await house('W3', s3);
await db.query('delete from exchange_rates'); // a new installation brings rates for the day it is set up; that day is yesterday here between midnight and three in the morning
for (const [c, r] of [['EUR', 40], ['USD', 32]]) await db.query('insert into exchange_rates(currency, rate_date, rate_try) values ($1,$2,$3) on conflict (rate_date, currency) do update set rate_try = excluded.rate_try', [c, day(-60), r]);
let n = 0;
/** An approved order with its lines; every line has a stock item like after an approval. */
async function order(lines, p = {}) {
  const id = (await one(`insert into po(org_id, project_id, vendor_id, title, status, created_by, originator, number, currency, delivery_date, incoterm_code) values ($1,$2,$3,'Order','approved',$4,$4,$5,$6,$7,$8) returning id`, [org, p.project ?? s1, vendor, admin, `PO-${++n}`, p.cur ?? 'EUR', p.due ?? day(-60), p.term ?? null])).id;
  const out = [];
  for (const [i, l] of lines.entries()) { const pl = (await one(`insert into po_lines(org_id, po_id, item_no, description, qty, unit, unit_price, mr_line_id) values ($1,$2,$3,$4,$5,'EA',$6,$7) returning id`, [org, id, i + 1, l.name ?? 'Pipe', l.qty, l.price ?? 10, l.need ?? null])).id; out.push({ pl, item: (await one('select id from inventory_items where po_line_id=$1', [pl])).id }); }
  return { id, lines: out };
}
async function stock(type, item, qty, { house: h = w1, project = s1, on = day(-40), status = 'approved' } = {}) {
  const d = (await one(`insert into stock_docs(org_id, doc_type, number, warehouse_id, project_id, vendor_id, doc_date, status) values ($1,$2,$3,$4,$5,$6,$7,'draft') returning id`, [org, type, `${type}-${++n}`, h, project, vendor, on])).id;
  await db.query('insert into stock_moves(org_id, doc_id, inventory_item_id, warehouse_id, qty) values ($1,$2,$3,$4,$5)', [org, d, item, h, type === 'withdrawal' ? -Math.abs(qty) : qty]); await db.query('update stock_docs set status=$2 where id=$1', [d, status]); return d;
}
const bill = async (po, lines, status = 'approved') => { const id = (await one(`insert into invoices(org_id, vendor_id, project_id, invoice_no, invoice_date, currency, net_amount, vat_amount, status, po_id) values ($1,$2,$3,$4,$5,'EUR',100,0,'draft',$6) returning id`, [org, vendor, s1, `F${++n}`, day(-20), po])).id;
  for (const [l, qty] of lines) await db.query('insert into invoice_lines(org_id, invoice_id, po_line_id, qty, unit_price) values ($1,$2,$3,$4,10)', [org, id, l, qty]); await db.query('update invoices set status=$2 where id=$1', [id, status]); return id; };
const voyage = async (from, to) => (await one(`insert into voyages(description, project_id, org_id, origin_country, dest_country) values ('V',$1,$2,$3,$4) returning id`, [s1, org, from, to])).id;
const load = async (po, v, kg, status = 'at_site', ata = day(-20)) => { const c = (await one(`insert into consignments(org_id, voyage_id, number, ata) values ($1,$2,$3,$4) returning id`, [org, v, `BL-${++n}`, ata])).id; return (await one(`insert into shipments(org_id, po_id, project_id, voyage_id, consignment_id, gross_weight, status, description) values ($1,$2,$3,$4,$5,$6,$7,'Load') returning id`, [org, po, s1, v, c, kg, status])).id; };
const cost = (p, uid = admin) => as(uid, 'select lg_cost_save($1) id', [JSON.stringify({ kind: 'freight', company: 'Carrier', number: `N${++n}`, on: day(-10), amount: 1000, currency: 'EUR', ...p })]);
const real = async (id, uid = admin) => (await as(uid, 'select lg_real_costs() v'))[0].v.find((o) => o.id === id);

test('one freight invoice is shared out over the orders it carried and turned into their currency', async () => {
  const a = await order([{ qty: 100 }], { term: 'FCA' }), b = await order([{ qty: 300, price: 8 }], { cur: 'USD', term: 'FCA' }), v = await voyage('TR', 'IQ');
  await load(a.id, v, 3000); await load(b.id, v, 1000);
  const id = (await cost({ voyage: v, amount: 1000 }))[0].id;
  assert.deepEqual((await db.query('select amount::float8 a from cost_allocations where cost_id=$1 order by 1', [id])).rows.map((r) => r.a), [250, 750], 'by weight');
  const x = await real(a.id), y = await real(b.id);
  assert.deepEqual([x.from, x.to, x.n, x.here, x.term, C.extra(x), C.addOn(x)], ['TR', 'IQ', 1, 1, 'FCA', 750, 0.75]); assert.equal(C.extra(y), 312.5, '250 EUR at 40 / 32 in USD');
  assert.deepEqual(C.missing(x, today), ['customs'], 'freight is in, the customs broker is not'); await cost({ kind: 'customs', orders: [a.id], amount: 50 }); assert.deepEqual(C.missing(await real(a.id), today), []);
  await assert.rejects(cost({ voyage: v, number: 'X-1' }).then(() => cost({ voyage: v, number: ' x-1 ', company: 'carrier' })), /already recorded/);
  for (const [p, re] of [[{ amount: 0, voyage: v }, /Enter an amount/], [{ number: '', voyage: v }, /firm and the invoice number/], [{}, /what was carried/], [{ kind: 'gift', voyage: v }, /what the invoice is for/], [{ on: null, voyage: v }, /date of the invoice/]]) await assert.rejects(cost(p), re);
  await assert.rejects(cost({ voyage: v }, reader), /not authorised/); assert.deepEqual((await as(reader, 'select lg_real_costs() v'))[0].v, [], 'without the right to see prices nothing is shown');
  const c = await order([{ qty: 5 }]); await cost({ kind: 'inland', orders: [c.id], amount: 40, basis: 'equal' }); assert.deepEqual([(await real(c.id)).n, C.extra(await real(c.id))], [0, 40], 'an order without a shipment can carry a cost too');
  await cost({ kind: 'waiting', orders: [c.id], amount: 99, charge_back: true }); assert.equal(C.extra(await real(c.id)), 40, 'what somebody else pays is not a cost of the order');
});

test('sharing by value looks at the same money, and a missing rate leaves only one amount open', async () => {
  const a = await order([{ qty: 100, price: 32 }], { term: 'FCA' }), b = await order([{ qty: 100, price: 40 }], { cur: 'USD', term: 'FCA' }), c = await order([{ qty: 1, price: 100 }], { cur: 'GBP' });
  const id = (await cost({ kind: 'insurance', orders: [a.id, b.id], basis: 'value', amount: 100 }))[0].id; assert.deepEqual((await db.query('select amount::float8 a from cost_allocations where cost_id=$1', [id])).rows.map((r) => r.a), [50, 50], '3,200 EUR and 4,000 USD are worth the same');
  await assert.rejects(cost({ kind: 'insurance', orders: [a.id, c.id], basis: 'value' }), /exchange rate is missing/); await cost({ orders: [c.id], amount: 30 }); await cost({ kind: 'port', orders: [c.id], amount: 7, currency: 'GBP' });
  assert.deepEqual((await real(c.id)).costs.map((x) => [x.kind, x.amount, x.own]), [['freight', 30, null], ['port', 7, 7]]);
  assert.deepEqual((await db.query(`select lg_cost_kind(x) k from unnest(array['Navlun bedeli','Gümrükleme ve elleçleme','İç nakliye','Demurrage 4 days','customs','anything']) x`)).rows.map((r) => r.k), ['freight', 'customs', 'inland', 'waiting', 'customs', 'other']);
});

test('the usual add-on of a route comes from finished orders, and the odd one stands out', () => {
  const o = (id, own, p = {}) => ({ id, number: id, title: '', project_id: 'p', vendor_id: null, vendor: null, cur: 'EUR', term: 'FCA', worth: 1000, carried: 1000, n: 1, here: 1, last_on: '2026-01-01', from: 'TR', to: 'TR', agreed: null, costs: own ? [{ id: 'c', kind: 'freight', no: '', firm: '', on: '2026-01-02', amount: own, cur: 'EUR', own }] : [], ...p });
  const list = [o('a', 50), o('b', 60), o('c', 70), o('d', 160), o('e', 0)], l = C.lanes(list, '2026-02-01');
  assert.equal(l.length, 1); assert.deepEqual([l[0].n, l[0].total, l[0].ours], [4, 0.065, true]); assert.ok(C.unusual(l, list[3])); assert.ok(!C.unusual(l, list[2])); assert.deepEqual(C.missing(list[4], '2026-02-01'), ['freight']); assert.deepEqual(C.missing(list[4], '2026-01-04'), [], 'the paper gets a week');
  assert.equal(C.weCarry(o('f', 0, { term: 'DAP' })), false); assert.equal(C.weCarry(o('f', 0, { term: 'DAP', agreed: 90 })), true, 'our own transport order carried it');
  assert.equal(C.overAgreed(o('g', 110, { agreed: 100 })).toFixed(2), '0.10'); assert.equal(C.overAgreed(o('g', 110)), null);
  assert.equal(sums([{ amount: 1000, cur: 'EUR' }, { amount: 500, cur: 'EUR' }, { amount: 2000, cur: 'TRY' }, { amount: null, cur: 'USD' }]).split(' + ').length, 2, 'currencies stay apart');
});

test('orders are closed when nothing is open, and a rest that will not come is lowered first', async () => {
  const full = await order([{ qty: 10 }]), rest = await order([{ qty: 10 }, { qty: 4 }]), paper = await order([{ qty: 10 }]), far = await order([{ qty: 10 }], { due: day(20) });
  await stock('receipt', full.lines[0].item, 10); await bill(full.id, [[full.lines[0].pl, 10]]); await stock('receipt', rest.lines[0].item, 10); await bill(rest.id, [[rest.lines[0].pl, 10]]); await stock('receipt', paper.lines[0].item, 10);
  const list = async () => new Map((await as(admin, 'select po_close_list() v'))[0].v.map((o) => [o.id, o])), g = async (o) => K.closeGroup((await list()).get(o.id), today);
  assert.deepEqual([await g(full), await g(rest), await g(paper), await g(far)], ['ready', 'silent', 'invoice', 'running']);
  assert.deepEqual([(await list()).get(rest.id).share, (await list()).get(paper.id).unbilled, (await list()).get(rest.id).open_worth], [0.7143, 1, 40]);
  const out = (await as(admin, 'select po_close_many($1) v', [[full.id, rest.id, far.id]]))[0].v; assert.equal(out.closed, 1); assert.equal(out.kept.length, 2); assert.match(out.kept[0].why.join(' '), /use the page Orders to close/);
  const short = (id, reason = 'vendor', uid = admin) => as(uid, 'select po_close_short($1,$2,$3)', [id, reason, 'gone']);
  await assert.rejects(short(rest.id, 'mood'), /Choose why/); await assert.rejects(short(rest.id, 'vendor', reader), /not authorised|not found/i); await assert.rejects(short(full.id), /Only an approved order/);
  const open = await stock('receipt', rest.lines[1].item, 1, { status: 'waiting' }); await assert.rejects(short(rest.id), /goods receipt of this order is awaiting/); await db.query(`delete from stock_moves where doc_id=$1`, [open]); await db.query('delete from stock_docs where id=$1', [open]);
  const f = await bill(rest.id, [], 'draft'); await assert.rejects(short(rest.id), /not approved yet/); await db.query('delete from invoices where id=$1', [f]);
  await short(rest.id);
  assert.deepEqual(await one('select status, closed_reason, rev, revision_reason from po where id=$1', [rest.id]), { status: 'closed', closed_reason: 'vendor', rev: 1, revision_reason: 'Closed with what came: the supplier will not deliver the rest · gone' });
  assert.deepEqual((await db.query('select qty::float8 q, deleted from po_lines where po_id=$1 order by item_no', [rest.id])).rows, [{ q: 10, deleted: false }, { q: 0, deleted: true }]);
  await assert.rejects(as(admin, 'update po_lines set qty=1 where po_id=$1', [far.id]), /lock|approved|revis/i, 'the lines of an approved order stay locked otherwise');
  const need = (await one(`insert into mr(org_id, project_id, title, status, originator) values ($1,$2,'Need','approved',$3) returning id`, [org, s1, clerk])).id, line = (await one(`insert into mr_lines(org_id, mr_id, item_no, description, qty, unit) values ($1,$2,1,'Valve',4,'EA') returning id`, [org, need])).id;
  const dropped = await order([{ qty: 4, need: line }]); await short(dropped.id, 'not_needed'); assert.equal((await one('select deleted from mr_lines where id=$1', [line])).deleted, true, 'what is not needed is not bought again');
});

test('a service has no goods receipt: what was invoiced counts as done', async () => {
  const o = await order([{ qty: 100, price: 5 }]); await db.query(`update po_lines set material_type='service' where po_id=$1`, [o.id]);
  const get = async () => (await as(admin, 'select po_close_list() v'))[0].v.find((x) => x.id === o.id); assert.deepEqual([(await get()).open_lines, (await get()).share, K.closeGroup(await get(), today)], [1, 0, 'silent'], 'an order that was not billed yet is not offered as ready');
  await bill(o.id, [[o.lines[0].pl, 60]]); const x = await get(); assert.deepEqual([x.share, x.open_worth, x.unbilled, x.last_on, K.closeGroup(x, today)], [0.6, 200, 0, day(-20), 'running']);
  await as(admin, 'select po_close_short($1,$2)', [o.id, 'not_needed']); assert.deepEqual(await one('select qty::float8 q, deleted from po_lines where po_id=$1', [o.id]), { q: 60, deleted: false });
});

test('groups of open orders: small rest, silent and still running', () => {
  const o = { id: 'x', open_lines: 1, unbilled: 0, waits: false, open_bills: 0, moving: 0, share: 0.95, due: '2026-01-01', last_on: '2026-01-10', note: null, note_on: null, next_on: null };
  assert.equal(K.closeGroup(o, '2026-02-01'), 'rest'); assert.equal(K.closeGroup({ ...o, share: 0.4 }, '2026-02-20'), 'silent'); assert.equal(K.closeGroup({ ...o, share: 0.4, moving: 1 }, '2026-02-20'), 'running'); assert.equal(K.closeGroup({ ...o, open_lines: 0, open_bills: 1 }, '2026-02-01'), 'invoice'); assert.equal(K.closeGroup({ ...o, open_lines: 0 }, '2026-02-01'), 'ready');
  assert.equal(K.followed({ ...o, note_on: '2026-01-25' }, '2026-02-01'), true); assert.equal(K.followed({ ...o, note_on: '2026-01-05' }, '2026-02-01'), false); assert.equal(K.followed({ ...o, next_on: '2026-02-05' }, '2026-02-01'), true);
});

test('the clock of a container runs from the port to the empty box, at the rates of its line', async () => {
  const v = await voyage('CN', 'TR'), box = async (no, p = {}) => (await one(`insert into containers(org_id, voyage_id, container_no, container_type, ata_port, line) values ($1,$2,$3,'40HC',$4,$5) returning id`, [org, v, no, p.at ?? null, p.line ?? null])).id;
  const a = await box('MSCU0000001', { at: day(-20), line: 'Blue Line' }), b = await box('MSCU0000002');
  const step = (id, s, p = {}, uid = admin) => as(uid, 'select lg_container_step($1,$2,$3)', [id, s, JSON.stringify(p)]), clock = async (id) => (await as(admin, 'select lg_container_clock() v'))[0].v.find((c) => c.id === id);
  for (const [line, free, rate] of [[null, 7, 50], ['Blue Line', 10, 60]]) await as(admin, `insert into lg_container_terms(line, country, free_days, steps, since) values ($1,'TR',$2,$3,$4)`, [line, free, JSON.stringify([{ days: 5, rate }, { rate: rate * 2 }]), day(-100)]);
  let c = await clock(a); assert.deepEqual([c.free, c.size, B.stageOf(c), B.usedDays(c, today), B.overDays(c, today), B.dueSoFar(c, today), B.perDay(c, today)], [10, '40', 'truck', 21, 11, 5 * 60 + 6 * 120, 120], 'the terms of its own line win');
  assert.equal(B.stageOf(await clock(b)), 'sea'); await assert.rejects(step(b, 'out'), /First record the day it reached the port/); await step(b, 'port', { on: day(-3) }); assert.deepEqual([(await clock(b)).free, B.daysLeft(await clock(b), today)], [7, 3]);
  await assert.rejects(step(a, 'out', { on: day(1) }), /future/); await assert.rejects(step(a, 'out', { on: day(-21) }), /before the step before it/); await assert.rejects(step(a, 'out', {}, reader), /not authorised/);
  await step(a, 'out', { on: day(-9) }); await step(a, 'site', { on: day(-7) }); assert.equal(B.stageOf(await clock(a)), 'full'); await step(a, 'empty', { on: day(-5) }); await step(a, 'undo'); assert.equal(B.stageOf(await clock(a)), 'full'); await step(a, 'empty', { on: day(-5) });
  await step(a, 'back', { on: day(-4), place: 'Depot' }); c = await clock(a); assert.deepEqual([B.stageOf(c), B.usedDays(c, today), B.overDays(c, today), c.place], ['back', 17, 7, 'Depot']); await assert.rejects(step(a, 'back'), /handed back already/);
  const po = await order([{ qty: 10 }]), s = await load(po.id, v, 100); await db.query('insert into packs(org_id, shipment_id, container_id, pack_no) values ($1,$2,$3,1)', [org, s, a]);
  await step(a, 'bill', { company: 'Blue Line', number: 'D-1', on: day(-1), amount: 700, currency: 'USD', days: 9 }); c = await clock(a); assert.equal(B.billedTooMuch(c, today), true); assert.deepEqual((await real(po.id)).costs.map((x) => [x.kind, x.own]), [['waiting', 560]], 'the bill lands on the order in the box');
  await assert.rejects(step(a, 'undo'), /cannot be changed any more/); await assert.rejects(step(a, 'bill', { number: 'D-2', on: today, amount: 1 }), /recorded already/);
  assert.equal(B.charge(3, [{ days: 5, rate: 60 }, { rate: 80 }]), 180); assert.equal(B.charge(7, [{ days: 5, rate: 60 }, { rate: 80 }]), 460); assert.equal(B.charge(-2, [{ rate: 80 }]), 0);
});

test('a need that lies at another site is asked for, sent and arrives as a transfer', async () => {
  const a = await order([{ name: 'Cement bag', qty: 100, price: 5 }], { project: s2 }), far = await order([{ name: 'cement bag ', qty: 500 }], { project: s3 }); await stock('receipt', a.lines[0].item, 100, { house: w2, project: s2 }); await stock('withdrawal', a.lines[0].item, 30, { house: w2, project: s2, on: day(-10) }); await stock('receipt', far.lines[0].item, 500, { house: w3, project: s3 });
  const mr = (await one(`insert into mr(org_id, project_id, title, status, originator) values ($1,$2,'Need','approved',$3) returning id`, [org, s1, clerk])).id, line = (await one(`insert into mr_lines(org_id, mr_id, item_no, description, qty, unit) values ($1,$2,1,'Cement bag',50,'EA') returning id`, [org, mr])).id;
  const need = async () => (await as(admin, 'select wh_elsewhere() v'))[0].v.find((x) => x.id === line); let x = await need();
  assert.deepEqual(x.at.map((s) => [s.project_id, s.here, s.spare]), [[s2, 70, 40], [s3, 500, 500]], 'the site in the same country first; what it uses in 90 days stays there'); assert.deepEqual([S.covers(x), S.canGive(x, x.at[0]), S.saved(x)], [false, 40, { amount: 200, cur: 'EUR' }]);
  const ask = (p, uid = clerk) => as(uid, 'select wh_ask($1) id', [JSON.stringify({ line, from: s2, warehouse: w2, qty: 40, needed_on: day(5), ...p })]); await assert.rejects(ask({}, reader), /not authorised/); await assert.rejects(ask({ qty: 0 }), /Enter a quantity/);
  const id = (await ask({}))[0].id; await assert.rejects(ask({}), /asked already/); assert.equal((await need()).qty, 10, 'what was asked for is not looked for again');
  const answer = (yes, p = {}, uid = keeper) => as(uid, 'select wh_ask_answer($1,$2,$3,$4,$5)', [id, yes, p.qty ?? 35, p.on ?? today, p.note ?? null]);
  await assert.rejects(answer(true, {}, clerk), /not authorised/); await assert.rejects(answer(true, { qty: 60 }), /more than what was asked/); await assert.rejects(answer(false), /Write why/); await assert.rejects(as(keeper, 'select wh_ask_send($1,$2)', [id, today]), /First say yes/);
  await answer(true, { qty: 30 }); await answer(true); assert.equal((await one('select given_qty::float8 q from wh_asks where id=$1', [id])).q, 35, 'the answer can be corrected until it leaves'); assert.equal((await one('select count(*)::int c from notifications where user_id=$1 and title like $2', [clerk, 'The site will send it%'])).c, 1);
  await as(admin, 'select wh_ask_send($1,$2)', [id, today]); const sent = await one('select a.status, a.given_qty::float8 q, t.id t, t.status ts from wh_asks a join project_transfers t on t.id=a.transfer_id where a.id=$1', [id]); assert.deepEqual([sent.status, sent.q, sent.ts], ['sent', 35, 'pending']);
  assert.equal((await one('select sum(qty)::float8 q from project_transfer_items where transfer_id=$1', [sent.t])).q, 35); await assert.rejects(as(clerk, 'select wh_ask_cancel($1)', [id]), /on its way or finished/i); await assert.rejects(answer(true), /answered already/);
  const again = (await ask({ from: s3, warehouse: w3, qty: 10 }))[0].id; await as(clerk, 'select wh_ask_cancel($1)', [again]); assert.equal((await one('select status from wh_asks where id=$1', [again])).status, 'cancelled'); await assert.rejects(as(clerk, `insert into wh_asks(description, unit, qty, from_project_id, from_warehouse_id, to_project_id) values ('x','EA',1,$1,$2,$3)`, [s2, w2, s1]), /permission|policy/i, 'only through the steps');
});

test('cards and routines without an owner are handed out, and old copies of a routine are cleared', async () => {
  const space = (await as(admin, `insert into tm_spaces(key, name) values ('WHX', 'Store') returning id`))[0].id, secret = (await as(admin, `insert into tm_spaces(key, name, access) values ('BOSS', 'Closed', 'private') returning id`).catch(() => [null]))[0]?.id;
  const rule = (await as(admin, `insert into tm_recurrences(space_id, title, freq, weekdays, at_time) values ($1,'Daily report','daily','1234567','08:00') returning id`, [space]))[0].id;
  for (const at of ['2030-01-07 09:05+03', '2030-01-08 09:05+03', '2030-01-09 09:05+03']) await db.query('select tm_run_recurring($1::timestamptz)', [at]);
  const loose = (await one(`insert into tm_items(space_id, type_code, title, status, estimate_min, due_date) values ($1,'TSK','Count the store','TODO',600,$2) returning id`, [space, day(4)])).id, view = async (uid = admin) => (await as(uid, 'select tm_workload() v'))[0].v;
  let v = await view(); assert.deepEqual(v.rules.filter((r) => r.id === rule).map((r) => [r.open, r.free, r.mine, r.who]), [[3, 3, true, null]]); assert.ok(v.loose.some((c) => c.id === loose)); assert.ok(!v.loose.some((c) => c.title === 'Daily report'), 'copies stand under their routine');
  const give = (cards, rules, to, uid = admin) => as(uid, 'select tm_hand_out($1,$2,$3) v', [cards, rules, to]); await assert.rejects(give([loose], [], '00000000-0000-4000-8000-000000000001'), /Choose a person/);
  assert.deepEqual((await as(admin, 'select tm_clear_piles($1) v', [[rule]]))[0].v, { closed: 2, kept: 0 }); assert.equal((await one('select count(*)::int c from tm_items where recurrence_id=$1 and resolved_at is null', [rule])).c, 1);
  await db.query(`select tm_run_recurring('2030-01-10 09:05+03'::timestamptz)`); assert.deepEqual((await db.query(`select start_date::text d from tm_items where recurrence_id=$1 and resolved_at is null`, [rule])).rows, [{ d: '2030-01-10' }], 'from now on a new copy replaces the one before it');
  assert.deepEqual((await give([loose], [rule], clerk))[0].v, { cards: 2, rules: 1, kept: 0 }); v = await view(); assert.equal(v.cards.filter((c) => c.who === clerk).length, 2); assert.equal(v.rules.some((r) => r.id === rule), false); assert.equal((await one(`select count(*)::int c from notifications where user_id=$1 and title='Cards were given to you: 3'`, [clerk])).c, 1);
  await db.query(`select tm_run_recurring('2030-01-11 09:05+03'::timestamptz)`); assert.equal((await one(`select assignee_id a from tm_items where recurrence_id=$1 and resolved_at is null`, [rule])).a, clerk, 'the next copy opens on the same person');
  if (secret) await db.query(`insert into tm_items(space_id, type_code, title, status) values ($1,'TSK','Secret','TODO')`, [secret]);
  for (const uid of [admin, clerk, reader]) { const a = (await as(uid, 'select id from tm_items order by id')).map((r) => r.id), b = (await db.query(`select set_config('test.uid',$1,false)`, [uid]), await db.query('select i.id from tm_items i where tm_can_see(i) order by i.id')).rows.map((r) => r.id); assert.deepEqual(a, b, 'the fast row rule sees what the old one saw'); }
  await db.query(`select set_config('test.uid','',false)`);
});

test('hours of cards are spread over the days somebody is at work', () => {
  const mon = '2026-03-02', off = new Set(['2026-03-04']), card = (id, p) => ({ id, key: id, title: id, space: 'S', project_id: null, type: 'TSK', prio: 'normal', status: 'TODO', who: 'u', start: null, due: '2026-03-06', mins: 960, moved: mon, ...p });
  const [p] = W.people([card('a'), card('late', { due: '2026-02-20', mins: 120 }), card('next', { start: '2026-03-09', due: '2026-03-13', mins: 2700 }), card('blank', { mins: null }), card('none', { due: null })], [{ user_id: 'u', from_on: '2026-03-09', to_on: '2026-03-10' }], off, mon);
  assert.deepEqual(p.weeks.map((w) => [w.from, Math.round(w.hours), w.room, w.away]), [['2026-03-02', 18, 32, 0], ['2026-03-09', 45, 24, 2], ['2026-03-16', 0, 40, 0], ['2026-03-23', 0, 40, 0]]); assert.deepEqual([p.late.length, p.undated, p.unknown], [1, 1, 1]);
  assert.deepEqual(p.weeks.slice(0, 3).map((w) => W.level(w)), ['free', 'over', 'free']); assert.equal(W.people([], [], off, mon, ['idle'])[0].cards.length, 0); assert.equal(W.spareHours(W.people([], [], off, mon, ['idle'])[0]), 152);
  assert.equal(W.forgotten(card('x', { due: '2026-01-01', moved: '2026-01-05' }), mon), true); assert.equal(W.forgotten(card('x', { due: '2026-01-01', moved: '2026-02-25' }), mon), false);
});
