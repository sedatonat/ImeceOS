// 0183: one read gives the numbers of all status tabs; with another filter each tab is counted on its own, as before.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';
import { freshDb } from './db.mjs';
const { gridCounts, runGrid } = await import('../src/lib/grid.ts');

const def = { key: 'x', title: 'X', source: 'mr', columns: [{ key: 'title', label: 'Title' }, { key: 'status', label: 'Status', type: 'select', options: [['draft', 'Draft'], ['approved', 'Approved']] }] };
/** Answers like the database and writes down what was asked. */
const fake = (rows, fail) => {
  const asked = [];
  const from = () => { const q = { count: 7, data: [], error: null, then: (ok) => ok({ count: 7, data: [], error: null }) }; for (const k of ['ilike', 'eq', 'or', 'gte', 'order', 'range']) q[k] = () => q;
    return { select: (_c, o) => { asked.push(o?.count ? 'count' : 'rows'); return q; } }; };
  return { asked, from, rpc: async (n) => { asked.push(n); return fail ? { data: null, error: { message: 'no' } } : { data: rows, error: null }; } };
};

test('tabs of a list without filters: one read, the status without a tab is in the total', async () => {
  const s = fake([{ status: 'draft', n: 2 }, { status: 'approved', n: 5 }, { status: null, n: 1 }]);
  assert.deepEqual(await gridCounts(s, def, { f_status: 'draft', s: 'title' }, 'status', ['draft', 'approved', 'closed']), { all: 8, by: { draft: 2, approved: 5, closed: 0 } });
  assert.deepEqual(s.asked, ['grid_status_counts']);
});
test('with a filter, or when that read fails, every tab is counted on its own', async () => {
  const a = fake([]); await gridCounts(a, def, { f_title: 'pump' }, 'status', ['draft', 'approved']); assert.deepEqual(a.asked, ['count', 'count', 'count']);
  const b = fake([], true); assert.equal((await gridCounts(b, def, {}, 'status', ['draft'])).all, 7);
  const c = fake([]); await runGrid(c, def, {}, false, false); assert.deepEqual(c.asked, ['rows']);
});
test('the database counts only what the reader may see, and only in lists that exist', async () => {
  const db = await freshDb(), q = async (sql, p) => (await db.query(sql, p)).rows;
  assert.deepEqual(await q("select * from grid_status_counts('v_po_line_list', 'po_status')"), []);
  await assert.rejects(q("select * from grid_status_counts('mr', 'nothing')"), /no list/);
  await assert.rejects(q("select * from grid_status_counts('auth.users', 'email')"), /no list/);
  assert.equal((await q("select prosecdef from pg_proc where proname = 'grid_status_counts'"))[0].prosecdef, false);
});
test('the suggestions of the minimum stock page: the same rows as the view', async () => {
  const db = await freshDb(), q = async (sql) => (await db.query(sql)).rows;
  assert.deepEqual(await q('select * from min_stock_usage()'), await q('select * from v_min_stock_usage'));
});
