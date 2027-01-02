// Supply Chain module: line estimates, scenarios, scorecard limits, menu, and the two read functions of 0115.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const S = await import('../src/lib/supply-chain.ts');
const { APPS, isLead, withLeads } = await import('../src/lib/apps.ts');

const raw = (o) => ({ id: 'x', mr_id: 'm', mr: 'MR-1', job: '1', description: 'd', stage: 'ordered', ros: '2026-12-31', qty: 1, unit: 'EA', buyer: null, rfq: null, po_id: null, po: null, vendor_id: null, vendor: null, shipment: null, usd: 10, lead: null, po_age: null, ...o });
const one = (o, avg = { lead: 40, to_po: 20 }) => S.supplyLines({ ...avg, lines: [raw(o)] }, '2026-12-21')[0];

test('days left follow the stage and the averages of the organisation', () => {
  assert.equal(one({ stage: 'mr_approval' }).left, 60);
  assert.equal(one({ stage: 'rfq' }).left, 50);
  assert.equal(one({ stage: 'po_approval', lead: 10 }).left, 13, "the vendor's own lead time wins");
  assert.equal(one({ stage: 'ordered', lead: 30, po_age: 10 }).left, 20);
  assert.equal(one({ stage: 'ordered', lead: 30, po_age: 200 }).left, 6, 'an old order still needs a few days');
  assert.equal(one({ stage: 'shipped' }).left, 7);
  assert.equal(one({ stage: 'received' }).left, 0);
});

test('a line is late, at risk or fine, never two at once', () => {
  const late = one({ ros: '2026-12-20' }), risk = one({ stage: 'rfq' }), fine = one({ stage: 'shipped' });
  const none = one({ ros: null }), done = one({ stage: 'received', ros: '2026-01-01' });
  assert.deepEqual([late.late, late.risk], [true, false]);
  assert.deepEqual([risk.late, risk.risk, risk.slack], [false, true, -40]);
  assert.deepEqual([fine.late, fine.risk], [false, false]);
  assert.deepEqual([none.late, none.risk, none.slack], [false, false, null]);
  assert.deepEqual([done.late, done.risk, done.open], [false, false, false]);
  assert.deepEqual([none, fine, risk, late].sort(S.byUrgency), [late, risk, fine, none]);
  assert.equal(one({ stage: 'awarded' }).station, 'po_approval');
});

test('scenario: no change keeps today, each lever moves only the stages it can', () => {
  const N = S.NO_CHANGE, rfq = one({ stage: 'rfq' }), qc = one({ stage: 'qc_hold' }), ord = one({ lead: 30, po_age: 10 });
  for (const l of [rfq, qc, ord]) assert.equal(S.scenarioSlack(l, N, 40), l.slack);
  assert.equal(S.scenarioSlack(rfq, { ...N, vendor: 50 }, 40), rfq.slack - 20);
  assert.equal(S.scenarioSlack(ord, { ...N, vendor: 50 }, 40), ord.slack - 10);
  assert.equal(S.scenarioSlack(qc, { ...N, transit: 14 }, 40), qc.slack, 'material at the quality check is already here');
  assert.equal(S.scenarioSlack(rfq, { ...N, approval: 10 }, 40), rfq.slack + 10);
  assert.equal(S.scenarioSlack(ord, { ...N, approval: 10 }, 40), ord.slack, 'an order is already approved');
  assert.equal(S.scenarioSlack(one({ ros: null }), { ...N, transit: 14 }, 40), null);
});

test('scorecard: target and alarm line in both directions', () => {
  assert.deepEqual([96, 92, 80, null].map((v) => S.health(v, 95, 90, 'higher')), ['good', 'near', 'alarm', 'none']);
  assert.deepEqual([5, 12, 30].map((v) => S.health(v, 10, 25, 'lower')), ['good', 'near', 'alarm']);
  assert.deepEqual(S.limitsOf({ target: 85, amber_band: 10, direction: 'higher' }, 'higher', { target: 1, alarm: 0 }), { target: 85, alarm: 75 });
  assert.deepEqual(S.limitsOf({ target: 10, amber_band: 15, direction: 'lower' }, 'lower', { target: 1, alarm: 0 }), { target: 10, alarm: 25 });
});

test('short amounts and days', () => {
  assert.equal(S.shortUsd(38_460_000), '$38.46 M');
  assert.equal(S.shortUsd(-124_400), '-$124.40 K');
  assert.equal(S.shortUsd(null), '—');
  assert.equal(S.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(S.daysBetween('2026-12-30', '2027-01-02'), 3);
});

test('Supply Chain leads its group and is on when any module under it is on', () => {
  assert.deepEqual(APPS.filter(isLead).map((a) => a.key), ['supply']);
  assert.equal(APPS.find((a) => a.group === 'supply').key, 'supply', 'the group heading opens the first module');
  assert.deepEqual(withLeads(['wms', 'hse']), ['supply', 'wms', 'hse']);
  assert.deepEqual(withLeads(['hse']), ['hse']);
});

const db = await freshDb();
const as = async (role, uid, f) => {
  await db.query("select set_config('test.uid', $1, false)", [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return await f(); } finally {
    await db.exec('reset role');
    await db.query("select set_config('test.uid', '', false)");
  }
};

test('0115: signed-in users can read both functions, visitors cannot', async () => {
  const uid = (await db.query("insert into auth.users(email) values ('sc@example.com') returning id")).rows[0].id;
  await as('authenticated', uid, async () => {
    const { rows: [r] } = await db.query('select public.supply_lines() l, public.supply_scorecard() s');
    assert.deepEqual(r.l.lines, []);
    assert.deepEqual(r.s.gate, { n: 0, over: 0 });
    assert.deepEqual(Object.keys(r.s).sort(), ['a_stock', 'a_worst', 'counts', 'gate', 'gate_worst', 'idle', 'idle_worst', 'late_vendors', 'months', 'savings', 'slow_vendors']);
  });
  await as('anon', null, async () => {
    await assert.rejects(db.query('select public.supply_lines()'), /permission denied/);
    await assert.rejects(db.query('select public.supply_scorecard()'), /permission denied/);
  });
});

test('0115: the stock planning views open for signed-in users (they read a closed price column before)', async () => {
  const uid = (await db.query("select id from auth.users where email = 'sc@example.com'")).rows[0].id;
  await as('authenticated', uid, async () => {
    for (const v of ['v_wh_item_lines', 'v_wh_consumption', 'v_wh_abc', 'v_wh_stock_health', 'v_wh_count_due', 'v_min_stock_usage']) await db.query(`select * from public.${v} limit 1`);
    await assert.rejects(db.query('select unit_price from public.inventory_items limit 1'), /permission denied/, 'the raw price stays closed');
  });
});
