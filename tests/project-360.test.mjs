// Project 360: progress against the plan, order value per currency, order of the comparison.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const P = await import('../src/lib/project-360.ts');
const act = (o) => ({ id: 'a', weight: 1, start_date: '2026-01-01', finish_date: '2026-12-01', bl_start: null, bl_finish: null, progress: 50, ...o });

test('progress: points behind the plan, schedule finish, late activities; no schedule is unknown', () => {
  const r = P.progressOf([act({}), act({ id: 'b', progress: 100, finish_date: '2026-06-01' }), act({ id: 'c', start_date: '2027-01-01', finish_date: '2027-05-01', progress: 0 })], '2026-12-23');
  assert.deepEqual([r.actual, r.planned, r.diff, r.finish, r.late].map((x) => (typeof x === 'number' ? Math.round(x * 10) / 10 : x)), [50, 66.7, -16.7, '2027-05-01', 1]);
  assert.equal(P.progressOf([], '2026-12-23'), null);
});

test('order value: per currency, without drafts, cancelled orders and blanket agreements; hidden prices give nothing', () => {
  const o = (status, currency, net_total, is_blanket = false) => ({ status, currency, net_total, is_blanket });
  assert.deepEqual(P.orderValue([o('approved', 'TRY', '100'), o('closed', 'TRY', 50), o('closed', 'USD', 900), o('draft', 'USD', 5), o('cancelled', 'USD', 5), o('waiting', 'USD', 5), o('approved', 'EUR', 7, true)]), [{ currency: 'USD', total: 900 }, { currency: 'TRY', total: 150 }]);
  assert.deepEqual(P.orderValue([o('approved', 'TRY', null)]), []);
});

test('comparison: most behind first, no schedule last', () => {
  const r = (id, diff) => ({ id, progress: diff === null ? null : { diff } });
  assert.deepEqual(P.byDelay([r('a', null), r('b', 2), r('c', -20), r('d', null), r('e', -3)]).map((x) => x.id), ['c', 'e', 'b', 'a', 'd']);
});
