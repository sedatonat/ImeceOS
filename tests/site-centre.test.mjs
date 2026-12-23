// Site centre: which projects count as sites, headcount of the day, late work and weather warnings.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const S = await import('../src/lib/site-centre.ts');
const sheet = (project_id, work_date, headcount, trade = 'rebar') => ({ project_id, work_date, headcount, trade });
const report = (project_id, o = {}) => ({ id: 'r', project_id, report_date: '2026-12-23', weather: 'Açık', temp_min: 2, temp_max: 9, work_stopped_hours: 0, status: 'submitted', ...o });
const act = (o) => ({ id: 'a', project_id: 'p1', weight: 1, start_date: '2026-01-01', finish_date: '2026-12-01', bl_start: null, bl_finish: null, progress: 50, ...o });

test('sites: only projects that worked; people of the shown day; a draft report is not in', () => {
  const sheets = [sheet('p1', '2026-12-23', 10), sheet('p1', '2026-12-23', '5'), sheet('p1', '2026-12-22', 99), sheet('p2', '2026-12-22', 7)];
  const rows = S.siteRows({
    projects: ['p1', 'p2', 'p3'].map((id) => ({ id, job_no: id, name: id })), sheets, reports: [report('p1'), report('p2', { status: 'draft' })],
    acts: [act({}), act({ id: 'b', progress: 100 }), act({ id: 'c', finish_date: '2027-12-01', progress: 0 })],
    ncr: [{ project_id: 'p1' }], walks: [{ project_id: 'p1', due_date: '2026-12-22' }, { project_id: 'p1', due_date: null }],
    permits: [{ project_id: 'p2', valid_to: '2026-12-23T08:00:00+00:00' }, { project_id: 'p2', valid_to: '2026-12-24T08:00:00+00:00' }],
  }, '2026-12-23', '2026-12-23', '2026-12-23T12:00:00.000Z');
  assert.deepEqual(rows.map((r) => [r.id, r.people, !!r.report, r.late, r.ncr, r.walk, r.walkLate, r.permits, r.permitsExpired]), [['p1', 15, true, 1, 1, 2, 1, 0, 0], ['p2', 0, false, 0, 0, 0, 0, 2, 1]]);
  assert.equal(rows[0].actual, 50);
  assert.equal(rows[1].actual, null, 'no schedule: unknown, not zero');
  assert.deepEqual(S.trades([...sheets, sheet('p1', '2026-12-23', 200, null)], 'p1'), [{ trade: '', n: 200 }, { trade: 'rebar', n: 114 }]);
});

test('the shown day is today, or the last day with timesheets', () => {
  assert.equal(S.shownDay([{ work_date: '2026-12-21' }, { work_date: '2026-12-22' }], '2026-12-23'), '2026-12-22');
  assert.equal(S.shownDay([], '2026-12-23'), '2026-12-23');
});

test('weather warning: snow, storm, hard frost, extreme heat', () => {
  const w = (weather, temp_min = 0, temp_max = 10) => S.badWeather({ weather, temp_min, temp_max });
  for (const x of ['Kar yağışlı', 'Snowfall', 'Sandstorm', 'Kum fırtınası']) assert.equal(w(x), true, x);
  assert.deepEqual([w('Açık'), w('Yağmurlu'), w('Açık', -10), w('Açık', 30, 47), w(null, null, null), S.badWeather(null)], [false, false, true, true, false, false]);
});

test('the site centre belongs to the Site operations module in the menu', async () => {
  const { appOfPath } = await import('../src/lib/apps.ts');
  assert.equal(appOfPath('/app/mod/site')?.key, 'saha');
  assert.equal(appOfPath('/app/mod/hse')?.key, 'hse');
});
