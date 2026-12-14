// Wave 2 · warehouse, logistics, quality: QC hold, price trend, delay cause OTD. Pure functions.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const q = await import('../src/lib/qchold.ts');
const p = await import('../src/lib/pricetrend.ts');
const d = await import('../src/lib/delaycause.ts');

test('QC hold: pending blocks all, rejected blocks until disposed, released blocks nothing', () => {
  assert.equal(q.blockedQty({ status: 'pending', qty: 10 }), 10);
  assert.equal(q.blockedQty({ status: 'rejected', qty: 10, rejected_qty: 4, disposed: false }), 4);
  assert.equal(q.blockedQty({ status: 'rejected', qty: 10, rejected_qty: 4, disposed: true }), 0);
  assert.equal(q.blockedQty({ status: 'released', qty: 10 }), 0);
});

test('QC hold: free = balance − held, held capped at balance', () => {
  assert.deepEqual(q.splitBalance(10, 4), { held: 4, free: 6 });
  assert.deepEqual(q.splitBalance(3, 4), { held: 3, free: 0 });
  assert.deepEqual(q.splitBalance(5, 0), { held: 0, free: 5 });
});

test('QC hold: decision split', () => {
  assert.deepEqual(q.decide(10, 'released'), { released: 10, rejected: 0 });
  assert.deepEqual(q.decide(10, 'rejected', 3), { released: 7, rejected: 3 });
  assert.deepEqual(q.decide(10, 'rejected'), { released: 0, rejected: 10 });
  assert.deepEqual(q.decide(10, 'rejected', 12), { released: 0, rejected: 10 });
});

test('QC hold: age in days and tone', () => {
  assert.equal(q.ageDays('2026-12-01', '2026-12-14'), 13);
  assert.equal(q.ageDays('2026-12-01', '2026-12-14', '2026-12-03T10:00:00Z'), 2);
  assert.equal(q.ageDays('2026-12-14', '2026-12-14'), 0);
  assert.equal(q.ageTone(1), 'ok'); assert.equal(q.ageTone(5), 'warn'); assert.equal(q.ageTone(8), 'danger');
});

test('price trend: last, average, min and last 3 vs previous 3', () => {
  const rows = [['2026-01-01', 100], ['2026-02-01', 100], ['2026-03-01', 100], ['2026-04-01', 110], ['2026-05-01', 110], ['2026-06-01', 110]]
    .map(([date, unit_price]) => ({ date, unit_price }));
  const t = p.priceTrend(rows);
  assert.equal(t.n, 6); assert.equal(t.last, 110); assert.equal(t.min, 100); assert.equal(t.avg, 105);
  assert.equal(Math.round(t.changePct * 10) / 10, 10);
});

test('price trend: too few purchases give no change; zero prices ignored', () => {
  const t = p.priceTrend([{ date: '2026-01-01', unit_price: 50 }, { date: '2026-02-01', unit_price: 0 }, { date: '2026-03-01', unit_price: 60 }]);
  assert.equal(t.n, 2); assert.equal(t.last, 60); assert.equal(t.changePct, null);
  assert.equal(p.priceTrend([]), null);
  const four = p.priceTrend([10, 10, 10, 20].map((v, i) => ({ date: `2026-0${i + 1}-01`, unit_price: v })));
  assert.equal(Math.round(four.changePct), 33); // recent (20,10,10) vs previous (10)
});

test('price trends group by material, unit and currency', () => {
  const g = p.priceTrends([
    { date: '2026-01-01', unit_price: 5, stock_code: 'A1', description: 'Bolt', unit: 'EA', currency: 'EUR' },
    { date: '2026-02-01', unit_price: 6, stock_code: 'A1', description: 'Bolt M12', unit: 'EA', currency: 'EUR' },
    { date: '2026-02-01', unit_price: 200, stock_code: 'A1', description: 'Bolt', unit: 'EA', currency: 'TRY' },
    { date: '2026-03-01', unit_price: 9, description: ' Pipe ', unit: 'M', currency: 'EUR' },
  ]);
  assert.equal(g.length, 3);
  assert.equal(g[0].trend.n, 2); assert.equal(g[0].trend.last, 6);
});

test('delay cause: OTD excluding non-vendor causes', () => {
  assert.equal(d.excused('vendor'), false); assert.equal(d.excused(null), false); assert.equal(d.excused('customs'), true);
  assert.equal(d.otdExcluding(6, 10, 2), 75);
  assert.equal(d.otdExcluding(0, 2, 2), null);
  const r = d.otdFromLines([
    { delivered: true, committed_date: '2026-01-01', on_time: true },
    { delivered: true, committed_date: '2026-01-01', on_time: false, cause: 'vendor' },
    { delivered: true, committed_date: '2026-01-01', on_time: false, cause: 'design_change' },
    { delivered: true, committed_date: '2026-01-01', on_time: false },
    { delivered: true, committed_date: null, on_time: false },
  ]);
  assert.deepEqual(r, { dated: 4, onTime: 1, excused: 1, pct: 33.3 });
});
