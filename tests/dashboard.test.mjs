// The dashboard assembles many query results; this runs it against a stub database.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import './load.mjs';

const { pmDue } = await import('../src/lib/equipment.ts');
const day = await import('../src/lib/day.ts');
const { addMonths } = await import('../src/lib/finance.ts');
const js = ts.transpileModule(readFileSync(new URL('../src/lib/dashboard.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

/** The dashboard of a project whose tables hold only these rows. */
async function build(rows = {}, count = 0) {
  const answer = (t) => ({ data: rows[t] ?? [], error: null, count });
  const from = (t) => { const q = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok) => ok(answer(t)) : () => q) }); return q; };
  const stubs = { './cost': { rateFn: async () => () => 1 }, './tx': { tx: (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v?.[k] ?? '') }, './fetch-all': { fetchAll: async (q) => q() }, './equipment': { pmDue }, './day': day, './finance': { addMonths } };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((n) => stubs[n], mod, mod.exports);
  return mod.exports.dashboardData({ from }, 'p', 'J');
}

test('the dashboard builds from empty tables', async () => {
  const d = await build();
  assert.equal(d.poCount, 0);
  assert.deepEqual(d.wps, []);
  assert.deepEqual(d.eqStat, { working: 0, idle: 0, down: 0, service: [] });
});

test('machines: what ran on the last day, what stood still and what is out of order; hand tools are left out', async () => {
  const machine = (id, status, extra) => ({ id, code: id, status, class_code: 'EXC', hour_meter: 100, eq_classes: { grp: 'HEAVY' }, ...extra });
  const d = await build({
    eq_assets: [machine('A', 'ASSIGNED'), machine('B', 'ASSIGNED'), machine('C', 'BREAKDOWN'), machine('D', 'ASSIGNED', { hour_meter: 900 }), machine('T', 'ASSIGNED', { class_code: 'DRILL', eq_classes: { grp: 'TOOL' } })],
    eq_usage: [{ asset_id: 'A', work_date: '2026-12-02', work_hours: 6 }, { asset_id: 'B', work_date: '2026-12-02', work_hours: 0 }, { asset_id: 'B', work_date: '2026-12-01', work_hours: 8 }, { asset_id: 'T', work_date: '2026-12-02', work_hours: 3 }],
    eq_pm_plans: [{ id: 'P', name: '500 h', asset_id: null, class_code: 'EXC', every_hours: 500, every_days: null }],
    eq_work_orders: [{ asset_id: 'D', pm_plan_id: 'P', meter_at: 300, done_at: '2026-10-01' }],
  }, 4);
  assert.deepEqual(d.eqStat, { working: 1, idle: 2, down: 1, service: ['D'] });
  assert.equal(d.q.irPending, 4);
  assert.deepEqual(d.att.map((a) => a.t), ['Service due: D']);
});
