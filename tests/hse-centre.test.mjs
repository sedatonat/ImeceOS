// HSE centre: expired permits, days since the last lost time incident, months, root causes, risk map.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const H = await import('../src/lib/hse-centre.ts');
const ev = (event_type, event_date, root_cause = null) => ({ project_id: 'p1', event_type, event_date, root_cause });

test('expired permits: end time passed, oldest first; no end time is not expired', () => {
  const p = (id, valid_to) => ({ id, valid_to });
  assert.deepEqual(H.expiredPermits([p('a', '2026-12-20T17:00:00+03:00'), p('b', '2026-12-23T18:00:00+03:00'), p('c', null), p('d', '2026-11-23T08:00:00+00:00')], '2026-12-23T12:00:00.000Z').map((x) => x.id), ['d', 'a']);
});

test('days since the last lost time incident: latest one counts, projects without one go last', () => {
  const r = H.daysSinceLti([{ id: 'p0' }, { id: 'p1' }, { id: 'p2' }], [{ project_id: 'p1', event_date: '2026-06-01' }, { project_id: 'p1', event_date: '2026-06-23' }, { project_id: 'p2', event_date: '2026-12-13' }], '2026-12-23');
  assert.deepEqual(r.map((x) => [x.id, x.days]), [['p2', 10], ['p1', 183], ['p0', null]]);
});

test('months: up to this month; observations and damage are neither near miss nor injury', () => {
  const m = H.byMonth([ev('near_miss', '2026-01-05'), ev('first_aid', '2026-01-06'), ev('lti', '2026-03-01'), ev('observation', '2026-03-02'), ev('property', '2026-03-02'), ev('near_miss', '2025-01-05')], '2026-03-10');
  assert.deepEqual(m, [{ month: 1, near: 1, injury: 1 }, { month: 2, near: 0, injury: 0 }, { month: 3, near: 0, injury: 1 }]);
});

test('root causes: most frequent first, empty ones apart; risk map and levels', () => {
  assert.deepEqual(H.rootCauses([ev('lti', 'd', 'A'), ev('lti', 'd', 'B '), ev('lti', 'd', 'B'), ev('lti', 'd', ' '), ev('lti', 'd')]), { rows: [{ cause: 'B', n: 2 }, { cause: 'A', n: 1 }], missing: 2 });
  assert.deepEqual([...H.riskMap([{ likelihood: 4, severity: 5 }, { likelihood: 4, severity: 5 }, { likelihood: null, severity: 3 }])], [['4,5', 2]]);
  assert.deepEqual([20, 12, 5, 4].map(H.riskLevel), ['danger', 'warn', 'gold', 'ok']);
});
