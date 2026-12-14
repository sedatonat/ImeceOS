// Wave 2 track C: earned value, KPI data sufficiency, Monte Carlo schedule risk (pure functions).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const e = await import('../src/lib/evm.ts');
const k = await import('../src/lib/kpi-sufficiency.ts');
const r = await import('../src/lib/sched-risk.ts');
const near = (a, b, d = 1e-9) => assert.ok(Math.abs(a - b) < d, `${a} ≈ ${b}`);

test('planned fraction: linear over planned months, null without dates', () => {
  near(e.plannedFraction('2026-01', '2026-10', '2026-05'), 0.5);
  assert.equal(e.plannedFraction('2026-01', '2026-10', '2025-12'), 0);
  assert.equal(e.plannedFraction('2026-01', '2026-10', '2027-01'), 1);
  assert.equal(e.plannedFraction(null, '2026-10', '2026-05'), null);
  assert.ok(e.plannedFraction('2026-01', '2026-10', '2026-05', 'front') > 0.5);
  assert.ok(e.plannedFraction('2026-01', '2026-10', '2026-05', 'back') < 0.5);
});

test('earned value metrics', () => {
  const x = e.evm({ bac: 1000, ac: 500, pct: 40, start: '2026-01', end: '2026-10', asOf: '2026-05' });
  assert.equal(x.pv, 500); assert.equal(x.ev, 400);
  near(x.cpi, 0.8); near(x.spi, 0.8); assert.equal(x.cv, -100); assert.equal(x.sv, -100);
  near(x.eac, 1250); near(x.etc, 750); near(x.tcpi, 1.2);
  assert.deepEqual(e.evmFlags(x), { cpi: true, spi: true });
  assert.deepEqual(e.evmFlags(x, 0.75, 0.75), { cpi: false, spi: false });
});

test('earned value: missing progress or actuals give null indices', () => {
  const a = e.evm({ bac: 1000, ac: 0, pct: 10, start: null, end: null, asOf: '2026-05' });
  assert.equal(a.cpi, null); assert.equal(a.spi, null); assert.equal(a.pv, null); assert.equal(a.ev, 100);
  const b = e.evm({ bac: 1000, ac: 300, pct: null, start: '2026-01', end: '2026-02', asOf: '2026-05' });
  assert.equal(b.ev, null); assert.equal(b.cpi, null); assert.equal(b.tcpi, null);
  assert.equal(e.evm({ bac: 100, ac: 10, pct: 150, start: null, end: null, asOf: '2026-01' }).ev, 100);
});

test('earned value total recomputes indices', () => {
  const t = e.evmTotal([
    e.evm({ bac: 1000, ac: 500, pct: 40, start: '2026-01', end: '2026-10', asOf: '2026-05' }),
    e.evm({ bac: 1000, ac: 300, pct: 50, start: '2026-01', end: '2026-10', asOf: '2026-05' }),
  ]);
  assert.equal(t.bac, 2000); assert.equal(t.ev, 900); assert.equal(t.ac, 800); near(t.cpi, 900 / 800);
});

test('KPI sufficiency gates the target status', () => {
  assert.deepEqual(k.sufficiency(4), { n: 4, min: 5, ok: false });
  assert.equal(k.sufficiency(3, 3).ok, true);
  assert.equal(k.sufficiency(0, 0).ok, true);
  assert.equal(k.gatedRag('r', 2, 5), 'insufficient');
  assert.equal(k.gatedRag('r', 9, 5), 'r');
  assert.equal(k.gatedRag(null, 9), null);
  assert.equal(k.sampleSize({ den_count: 7 }), 7); assert.equal(k.sampleSize(null), 0);
});

test('triangular and three-point defaults', () => {
  assert.equal(r.triangular(0, 1, 2, 3), 1); assert.equal(r.triangular(1, 1, 2, 3), 3); near(r.triangular(0.5, 1, 2, 3), 2);
  assert.deepEqual(r.threePoint(10), { a: 8, m: 10, b: 12 });
  assert.deepEqual(r.threePoint(10, 9, 20), { a: 9, m: 10, b: 20 });
  assert.deepEqual(r.threePoint(10, 12, 8), { a: 10, m: 10, b: 10 });
  assert.equal(r.threePoint(null), null);
});

test('seeded simulation is repeatable and ordered', () => {
  const x = { ros: '2027-03-01', today: '2026-12-14', leadWeeks: 10, orderDate: '2026-12-01' };
  const a = r.simulateDelivery(x, 1000, 42), b = r.simulateDelivery(x, 1000, 42);
  assert.deepEqual(a, b);
  assert.ok(a.p50 <= a.p80);
  assert.ok(a.p50 >= '2027-01-27' && a.p50 <= '2027-02-16', a.p50); // order + 10 wk ≈ 2027-02-09
  assert.ok(a.pMeet > 0.9);
  const late = r.simulateDelivery({ ...x, ros: '2027-01-20' }, 1000, 42);
  assert.equal(late.pMeet, 0);
  assert.equal(r.simulateDelivery({ ...x, delivered: true }), null);
  assert.equal(r.simulateDelivery({ ...x, leadWeeks: null }), null);
  assert.equal(r.simulateDelivery({ ...x, ros: null }).pMeet, null);
  assert.equal(r.seedOf('abc'), r.seedOf('abc'));
});

test('forecast basis moves around the forecast; never before today', () => {
  const s = r.simulateDelivery({ ros: '2027-01-10', today: '2026-12-14', leadWeeks: 10, expectedDelivery: '2027-01-01' }, 2000, 7);
  assert.ok(s.p50 >= '2026-12-25' && s.p50 <= '2027-01-08', s.p50);
  const p = r.simulateDelivery({ ros: '2027-01-10', today: '2026-12-14', leadWeeks: 10, expectedDelivery: '2026-12-01' }, 500, 7);
  assert.ok(p.p50 >= '2026-12-14');
});
