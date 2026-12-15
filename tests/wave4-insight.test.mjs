// Wave 4 · insight (0098): Pareto, NCR ageing and chronic causes, LATEMR rule, KPI portfolio maths, MR stage list.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { pareto, periodRange } = await import('../src/lib/pareto.ts');
const { daysOpen, bucketOf, median, mean, chronicMap } = await import('../src/lib/ncr-ageing.ts');
const { mrIsLate } = await import('../src/lib/kpi-insight.ts');
const { kpiValue, combine } = await import('../src/lib/kpi-portfolio.ts');
const { MR_STAGES, OPEN_STAGES, stageLabel } = await import('../src/lib/mr-stage.ts');

test('pareto: sorted, cumulative share, threshold row included', () => {
  const p = pareto([{ key: 'a', label: 'A', value: 10 }, { key: 'b', label: 'B', value: 70 }, { key: 'c', label: 'C', value: 20 }]);
  assert.deepEqual(p.rows.map((r) => r.key), ['b', 'c', 'a']);
  assert.deepEqual(p.rows.map((r) => Math.round(r.cum)), [70, 90, 100]);
  assert.deepEqual(p.rows.map((r) => r.vital), [true, true, false]);   // 70 < 80 so C is needed to cross 80
  assert.equal(p.vitalCount, 2);
  assert.equal(p.total, 100);
});
test('pareto: top N folds the rest into one "other" row that is never vital', () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ key: 'k' + i, label: 'K' + i, value: 10 - i }));
  const p = pareto(items, { top: 3, otherLabel: 'Other' });
  assert.equal(p.rows.length, 4);
  assert.equal(p.rows[3].label, 'Other'); assert.equal(p.rows[3].value, 7 + 6 + 5); assert.equal(p.rows[3].other, true); assert.equal(p.rows[3].vital, false);
  assert.equal(Math.round(p.rows[3].cum), 100);
});
test('pareto: zero and negative values are dropped, empty input is safe, prev adds up', () => {
  assert.equal(pareto([]).rows.length, 0);
  assert.equal(pareto([{ key: 'a', label: 'A', value: 0 }, { key: 'b', label: 'B', value: -3 }]).total, 0);
  const p = pareto([{ key: 'a', label: 'A', value: 5, prev: 1 }, { key: 'b', label: 'B', value: 3, prev: 2 }, { key: 'c', label: 'C', value: 1, prev: 4 }], { top: 2 });
  assert.equal(p.rows[2].prev, 4);
});
test('pareto: custom threshold', () => {
  const p = pareto([{ key: 'a', label: 'A', value: 60 }, { key: 'b', label: 'B', value: 30 }, { key: 'c', label: 'C', value: 10 }], { threshold: 50 });
  assert.deepEqual(p.rows.map((r) => r.vital), [true, false, false]);
});
test('periodRange: quarter, last quarter, 12 months', () => {
  assert.deepEqual(periodRange('q', '2026-12-14'), ['2026-10-01', null]);
  assert.deepEqual(periodRange('q-1', '2026-12-14'), ['2026-07-01', '2026-10-01']);
  assert.deepEqual(periodRange('q-1', '2026-02-10'), ['2025-10-01', '2026-01-01']);
  assert.deepEqual(periodRange('y', '2026-12-14'), ['2025-12-14', null]);
  assert.deepEqual(periodRange('all', '2026-12-14'), [null, null]);
});

test('ncr days open: closed uses the close date, open uses today, never negative', () => {
  assert.equal(daysOpen('2026-12-01T10:00:00Z', '2026-12-10', '2026-12-14'), 9);
  assert.equal(daysOpen('2026-12-01T10:00:00Z', null, '2026-12-14'), 13);
  assert.equal(daysOpen('2026-12-10', '2026-12-01', '2026-12-14'), 0);
  assert.equal(daysOpen(null, null, '2026-12-14'), null);
});
test('ncr age buckets', () => {
  assert.deepEqual([0, 7, 8, 30, 31, 400].map(bucketOf), ['0-7', '0-7', '8-30', '8-30', '31+', '31+']);
});
test('median and mean', () => {
  assert.equal(median([3, 1, 2]), 2); assert.equal(median([1, 2, 3, 4]), 2.5); assert.equal(median([]), null);
  assert.equal(mean([1, 2, 2]), 1.7); assert.equal(mean([]), null);
});
test('chronic: third NCR of one cause and scope within 90 days', () => {
  const rows = [
    { id: '1', created_at: '2026-01-01', cause: 'MAT-01', scope: 'V1' },
    { id: '2', created_at: '2026-02-01', cause: 'MAT-01', scope: 'V1' },
    { id: '3', created_at: '2026-03-01', cause: 'MAT-01', scope: 'V1' },     // 3rd within 59 days
    { id: '4', created_at: '2026-09-01', cause: 'MAT-01', scope: 'V1' },     // far later: window holds only itself
    { id: '5', created_at: '2026-01-05', cause: 'MAT-01', scope: 'V2' },     // other scope
    { id: '6', created_at: '2026-01-06', cause: null, scope: 'V1' },         // no cause: never chronic
  ];
  const m = chronicMap(rows);
  assert.deepEqual([...m.keys()], ['3']); assert.equal(m.get('3'), 3);
});
test('chronic: 90-day window slides', () => {
  const rows = [{ id: 'a', created_at: '2026-01-01', cause: 'X', scope: 'S' }, { id: 'b', created_at: '2026-03-15', cause: 'X', scope: 'S' }, { id: 'c', created_at: '2026-04-20', cause: 'X', scope: 'S' }, { id: 'd', created_at: '2026-05-01', cause: 'X', scope: 'S' }];
  const m = chronicMap(rows);        // a is 109 days before c, so c has only b,c; d has b,c,d
  assert.equal(m.has('c'), false); assert.equal(m.get('d'), 3);
});

test('LATEMR rule: approval to ROS shorter than lead + approval + inspection', () => {
  const r = mrIsLate('2026-01-01', '2026-02-01', 4, 1, 1);     // 31 days available, 42 needed
  assert.deepEqual(r, { late: true, have: 31, need: 42 });
  assert.equal(mrIsLate('2026-01-01', '2026-03-01', 4, 1, 1).late, false);
  assert.equal(mrIsLate('2026-01-01', '2026-01-01', 0, 0, 0).late, false);
  assert.equal(mrIsLate('2026-01-01', null, 4, 1, 1), null);
  assert.equal(mrIsLate('2026-01-01', '2026-02-01', null, 1, 1), null);
});

test('portfolio: percentage KPIs add records, day KPIs weight by records', () => {
  const a = { den_count: 10, num_count: 9, den_amount: 100, num_amount: 90 }, b = { den_count: 30, num_count: 15, den_amount: 100, num_amount: 50 };
  assert.equal(combine('COMP', 'count', [a, b]).value, 60);              // 24 / 40
  assert.equal(combine('COMP', 'amount', [a, b]).value, 70);             // 140 / 200
  assert.equal(combine('COMP', 'both', [a, b]).value, 65);
  assert.equal(combine('COMP', 'count', [a, b]).n, 40);
  const d1 = { den_count: 1, num_count: 0, den_amount: 0, num_amount: 10 }, d2 = { den_count: 3, num_count: 0, den_amount: 0, num_amount: 20 };
  assert.equal(combine('MRPO', 'count', [d1, d2]).value, 17.5);          // (10*1 + 20*3) / 4
  assert.deepEqual(combine('COMP', 'count', [null, { den_count: 0, num_count: 0, den_amount: 0, num_amount: 0 }]), { value: null, n: 0 });
  assert.equal(kpiValue('MRPO', 'count', d1), 10);
  assert.equal(kpiValue('COMP', 'count', a), 90);
  assert.equal(kpiValue('COMP', 'count', null), null);
  assert.equal(kpiValue('NCRCLOSE', 'count', { den_count: 0, num_count: 0, den_amount: 0, num_amount: 0 }), null);
});

test('MR stages: unique keys, open list is a subset, labels fall back to the key', () => {
  const keys = MR_STAGES.map((s) => s.k);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(OPEN_STAGES.every((k) => keys.includes(k)));
  assert.ok(!OPEN_STAGES.includes('issued') && !OPEN_STAGES.includes('cancelled') && !OPEN_STAGES.includes('mr_draft'));
  assert.equal(stageLabel('nope'), 'nope');
});

test('chronic rule: cause only and vendor only group differently', () => {
  const rows = [
    { id: '1', created_at: '2026-01-01', cause: 'X', scope: 'V1', vendor: 'V1' },
    { id: '2', created_at: '2026-01-02', cause: 'X', scope: 'V2', vendor: 'V2' },
    { id: '3', created_at: '2026-01-03', cause: 'Y', scope: 'V1', vendor: 'V1' },
  ];
  assert.equal(chronicMap(rows, 90, 2).size, 0);
  assert.deepEqual([...chronicMap(rows, 90, 2, 'cause').keys()], ['2']);
  assert.deepEqual([...chronicMap(rows, 90, 2, 'vendor').keys()], ['3']);
});
