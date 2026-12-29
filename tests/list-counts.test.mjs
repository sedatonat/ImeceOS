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
test('0184: orders whose work package is in no budget line are found as before', async () => {
  const db = await freshDb(), q = async (sql, p) => (await db.query(sql, p)).rows, id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const org = (await q('select id from organizations order by created_at limit 1'))[0].id;
  await db.exec('set session_replication_role = replica');
  const put = (t, row) => q(`insert into ${t}(${Object.keys(row).join(', ')}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join(', ')})`, Object.values(row));
  for (const p of [1, 2]) await put('projects', { org_id: org, id: id(p), job_no: `H${p}`, name: `Site ${p}` });
  await put('budget_lines', { org_id: org, id: id(5), project_id: id(1), wps_code: '10.2', description: 'Pipes', original_amount: 1 });
  // the package itself, one below it, one that only begins alike, none at all; a site without a budget
  for (const [n, project, wps] of [[1, 1, '10.2'], [2, 1, '10.2.4'], [3, 1, '10.20'], [4, 1, null], [5, 2, '77']]) {
    await put('po', { org_id: org, id: id(20 + n), title: `Order ${n}`, project_id: id(project), status: 'approved', number: `P${n}`, created_by: id(9) });
    await put('po_lines', { org_id: org, id: id(40 + n), po_id: id(20 + n), item_no: 1, description: 'Pipe', qty: 1, unit: 'EA', wps_code: wps });
  }
  assert.deepEqual((await q("select label, a->>'n' as n from dh_find($1) where key = 'order_code' order by 1", [org])), [{ label: 'P3', n: '1' }, { label: 'P4', n: '1' }]);
});
