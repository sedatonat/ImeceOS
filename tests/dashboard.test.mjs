// The dashboard assembles many query results; this runs it against an empty stub database.
import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readFileSync } from 'node:fs';

test('the dashboard builds from empty tables', async () => {
  const js = ts.transpileModule(readFileSync(new URL('../src/lib/dashboard.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const empty = { data: [], error: null, count: 0 };
  const query = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok) => ok(empty) : () => query) });
  const stubs = { './cost': { rateFn: async () => () => 1 }, './tx': { tx: (s) => s }, './fetch-all': { fetchAll: async () => empty } };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((n) => stubs[n], mod, mod.exports);
  const d = await mod.exports.dashboardData({ from: () => query }, 'p', 'J');
  assert.equal(d.poCount, 0);
  assert.deepEqual(d.wps, []);
});
