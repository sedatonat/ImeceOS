// Procurement pages: board cards, load balance, bid score, category matrix, price tracking, and the read functions of 0116.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const P = await import('../src/lib/procurement.ts');

const line = (o) => ({ id: 'l', mr_id: 'm1', mr: 'MR-1', job: '1', description: 'd', stage: 'rfq', station: 'rfq', open: true, late: false, risk: false, due: 30, slack: 5, left: 25, usd: 10, buyer: null, buyer_id: null, ...o });

test('board: one card per requisition and stage, most urgent line first, unknown prices stay unknown', () => {
  const cards = P.requests([
    line({ id: 'a', slack: 9 }), line({ id: 'b', slack: -3, risk: true, usd: 5 }), line({ id: 'c', station: 'ordered' }),
    line({ id: 'd', mr_id: 'm2', late: true, due: -2, usd: null }), line({ id: 'e', station: 'shipped' }),
  ]);
  assert.deepEqual(cards.map((c) => c.id), ['rfq|m2', 'rfq|m1', 'ordered|m1'], 'overdue first; shipped lines are not on the board');
  assert.deepEqual(cards[1].lines.map((l) => l.id), ['b', 'a']);
  assert.equal(cards[1].usd, 15);
  assert.equal(cards[0].usd, null);
});

test('balance: moves half of the difference, only lines that are not ordered yet', () => {
  const A = { id: 'A', name: 'Ann' }, B = { id: 'B', name: 'Bob' };
  const risky = (n, o) => Array.from({ length: n }, (_, i) => line({ id: `${o.buyer_id}${i}${o.station ?? ''}`, risk: true, slack: -i, ...o }));
  const plan = P.balance([...risky(4, { buyer_id: 'A' }), ...risky(3, { buyer_id: 'A', station: 'ordered' }), ...risky(1, { buyer_id: 'B' })], [A, B]);
  assert.deepEqual([plan.from.id, plan.to.id, plan.a, plan.b, plan.move.length], ['A', 'B', 7, 1, 3]);
  assert.ok(plan.move.every((l) => l.station === 'rfq' && l.buyer_id === 'A'));
  assert.equal(P.balance(risky(2, { buyer_id: 'A' }), [A]), null, 'one buyer cannot be balanced');
  assert.equal(P.balance([...risky(2, { buyer_id: 'A' }), ...risky(1, { buyer_id: 'B' })], [A, B]), null, 'a difference of one is fine');
});

test('bids: the last round counts; incomplete, rejected and non-compliant bids are never suggested', () => {
  const lines = [{ id: '1', description: '', qty: 10, unit: '', est: null, need: null }, { id: '2', description: '', qty: 1, unit: '', est: null, need: null }];
  const v = (id, o = {}) => ({ id, name: id, tech: 'accepted', terms: null, otif: 80, ...o });
  const q = (line, vendor, price, o = {}) => ({ line, vendor, price, lead: 10, compliant: true, round: 1, ...o });
  const quotes = [
    q('1', 'full', 10), q('2', 'full', 100), q('1', 'full', 8, { round: 2, lead: 20 }),
    q('1', 'part', 1), q('1', 'bad', 1), q('2', 'bad', 1), q('1', 'other', 9), q('2', 'other', 200), q('1', 'nc', 1), q('2', 'nc', 1, { compliant: false }),
  ];
  const bids = P.scoreBids(lines, [v('full'), v('part'), v('bad', { tech: 'rejected' }), v('other', { otif: null }), v('nc')], quotes, { price: 100, lead: 0, record: 0 });
  const by = Object.fromEntries(bids.map((b) => [b.id, b]));
  assert.equal(by.full.total, 180);
  assert.equal(by.full.lead, 20);
  assert.deepEqual([by.part.full, by.part.score], [false, 0]);
  assert.deepEqual(bids.filter((b) => b.usable).map((b) => b.id), ['full', 'other']);
  assert.equal(P.bestBid(bids).id, 'full');
  const record = P.scoreBids(lines, [v('full'), v('other', { otif: null })], quotes, { price: 0, lead: 0, record: 1 });
  assert.equal(record[1].score, 80, 'no record: the average of the others');
});

test('categories: four quarters, split by rank', () => {
  const v = (id, category, usd, otif, lead) => ({ id, name: id, category, usd, otif, lead, spread: 0, n: 10, ppm: 0, open: 0 });
  const cats = ['s', 'b', 'l', 'r', 'empty'].map((code) => ({ code, name: code }));
  const rows = P.kraljic([v('1', 's', 100, 10, 90), v('2', 'b', 1, 20, 90), v('3', 'l', 90, 95, 5), v('4', 'r', 2, 99, 5)], cats);
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.code, r.zone])), { s: 'strategic', b: 'bottleneck', l: 'leverage', r: 'routine' });
  assert.deepEqual(P.toMeet([v('1', 's', 100, 10, 1), v('2', 's', 1, 10, 1), v('3', 's', 90, 95, 1)]).map((x) => x.id), ['1']);
  assert.deepEqual(P.toMeet([{ ...v('1', 's', 100, 10, 1), scored: false }]), [], 'no verdict on a vendor that is not scored');
});

test('prices: the last month against the average before it, costliest rise first', () => {
  const m = (key, months, usd = 1000) => ({ key, description: key, unit: 'EA', usd, months });
  const rows = P.priceRows([m('down', { '2026-01': 10, '2026-02': 5 }), m('up', { '2026-03': 12, '2026-01': 10, '2026-02': 10 }), m('one', { '2026-01': 1 })]);
  assert.deepEqual(rows.map((r) => r.key), ['up', 'down']);
  assert.equal(Math.round(rows[0].change), 20);
  assert.equal(Math.round(rows[0].effect), 200);
  const ms = P.lastMonths('2026-02-10');
  assert.deepEqual([ms.length, ms[0], ms[11]], [12, '2025-03', '2026-02']);
});

const db = await freshDb();
const as = async (role, uid, f) => {
  await db.query("select set_config('test.uid', $1, false)", [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return await f(); } finally { await db.exec('reset role'); await db.query("select set_config('test.uid', '', false)"); }
};

test('0116: functions answer signed-in users only; lines carry the buyer id', async () => {
  const uid = (await db.query("insert into auth.users(email) values ('proc@example.com') returning id")).rows[0].id;
  await as('authenticated', uid, async () => {
    const { rows: [r] } = await db.query('select public.procurement_vendors() v, public.procurement_prices() p');
    assert.deepEqual(r.v.vendors, []);
    assert.ok(Array.isArray(r.v.categories));
    assert.deepEqual(r.p, { materials: [], savings: [] });
  });
  await as('anon', null, async () => {
    for (const f of ['procurement_vendors', 'procurement_prices', 'supply_lines']) await assert.rejects(db.query(`select public.${f}()`), /permission denied/);
  });
  const { rows: [{ src }] } = await db.query("select prosrc src from pg_proc where proname = 'supply_lines'");
  assert.match(src, /'buyer_id', st\.buyer,/);
});

test('0188: a vendor that is not scored has no figures behind a score', async () => {
  const org = (await db.query('select id from organizations limit 1')).rows[0]?.id ?? (await db.query("insert into organizations(name) values ('T') returning id")).rows[0].id;
  const add = async (name) => (await db.query('insert into vendors(org_id, name) values ($1, $2) returning id', [org, name])).rows[0].id;
  const a = await add('Scored'), b = await add('Not scored');
  await db.query('update vendors set scored = false where id = $1', [b]);
  const { rows } = await db.query('select vendor_id from v_vendor_perf where vendor_id = any($1)', [[a, b]]);
  assert.deepEqual(rows.map((r) => r.vendor_id), [a]);
  const src = (f) => db.query('select pg_get_functiondef($1::regprocedure) d', [f]).then((r) => r.rows[0].d);
  assert.match(await src('public.supply_scorecard()'), /and ve\.scored/);
  assert.match(await src('public.procurement_vendors()'), /'scored', v\.scored/);
});
