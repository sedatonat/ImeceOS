// 0153: the database says itself which lines are open and how many there are, so no screen reads a whole table for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const db = await freshDb(), id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const q = async (sql, p) => (await db.query(sql, p)).rows, org = (await q('select id from organizations order by created_at limit 1'))[0].id;
await db.exec('set session_replication_role = replica'); // rows only, without the workflow triggers
const put = async (table, row) => { const k = Object.keys(row); await q(`insert into ${table}(org_id, ${k.join(', ')}) values ($1, ${k.map((_, i) => `$${i + 2}`).join(', ')})`, [org, ...Object.values(row)]); };
await put('projects', { id: id(1), job_no: 'S1', name: 'Supply' }); await put('vendors', { id: id(2), name: 'Vendor A' }); await put('warehouses', { id: id(3), code: 'W1', name: 'Main', project_id: id(1) });
await q("insert into auth.users(id, email) values ($1,'clerk@example.com')", [id(9)]);
await put('mr', { id: id(10), title: 'Pipes', project_id: id(1), job_no: 'S1', status: 'approved', originator: id(9) });
await put('po', { id: id(20), title: 'Pipes', project_id: id(1), job_no: 'S1', vendor_id: id(2), status: 'approved', created_by: id(9) });
await put('invoices', { id: id(40), po_id: id(20), vendor_id: id(2), project_id: id(1), invoice_no: 'I-1', invoice_date: '2026-12-01' });
// asked 10, ordered 10, 4 came and 1 went back, 5 invoiced · asked 6, ordered 2, nothing came · used up · asked only
for (const [n, asked, ordered, moves, invoiced] of [[1, 10, 10, [4, -1], 5], [2, 6, 2, [], 0], [3, 3, 3, [3, 0, -3], 3], [4, 7, 0, [], 0]]) {
  await put('mr_lines', { id: id(100 + n), mr_id: id(10), item_no: n, description: `Pipe ${n}`, qty: asked, unit: 'EA' });
  if (!ordered) continue;
  await put('po_lines', { id: id(200 + n), po_id: id(20), mr_line_id: id(100 + n), item_no: n, description: `Pipe ${n}`, qty: ordered, unit: 'EA', unit_price: 1 });
  await put('inventory_items', { id: id(300 + n), po_line_id: id(200 + n), inv_no: n, description: `Pipe ${n}`, qty: ordered, unit: 'EA' });
  for (const [i, qty] of moves.entries()) if (qty) {
    await put('stock_docs', { id: id(1000 * n + i), doc_type: ['receipt', 'vendor_return', 'withdrawal'][i], number: `D-${n}-${i}`, warehouse_id: id(3), project_id: id(1), status: 'approved' });
    await put('stock_moves', { doc_id: id(1000 * n + i), inventory_item_id: id(300 + n), warehouse_id: id(3), qty });
  }
  if (invoiced) await put('invoice_lines', { invoice_id: id(40), po_line_id: id(200 + n), qty: invoiced, unit_price: 1 });
}
await db.exec('set session_replication_role = origin');
const nums = async (sql) => (await q(sql)).map((r) => Object.values(r).map(Number));

test('open quantities: asked but not ordered, ordered but not received, invoiced but not received', async () => {
  assert.deepEqual(await nums('select item_no, ordered_qty, open_qty from v_mr_lines order by item_no'), [[1, 10, 0], [2, 2, 4], [3, 3, 0], [4, 0, 7]]);
  assert.deepEqual(await nums('select item_no, received_qty, open_qty from v_po_lines order by item_no'), [[1, 4, 6], [2, 0, 2], [3, 3, 0]]);
  assert.deepEqual(await nums('select item_no, received_qty, invoiced_qty, invoiced_ahead from v_match order by item_no'), [[1, 3, 5, 2], [2, 0, 0, 0], [3, 3, 3, 0]], 'what went back to the vendor does not count as received');
  assert.ok((await q('select po_created_at from v_po_lines')).every((r) => r.po_created_at));
});

test('totals of the inventory and lines per warehouse match the lists behind them', async () => {
  assert.deepEqual(await nums('select items, in_stock, used_up, not_arrived from v_inventory_totals'), [[3, 1, 1, 1]]);
  assert.deepEqual(await nums('select lines from v_wh_lines'), [[1]]);
  assert.deepEqual(await nums('select count(*) from stock_balance where qty > 0'), [[1]]);
});

test('no page counts through a table with a locked price column: that request is refused and the page stays empty', () => {
  const files = ['src/lib/reports.ts', 'src/lib/alerts.ts', 'src/lib/supply-control.ts', 'src/components/DocExtras.tsx', 'src/app/app/warehouse/page.tsx'];
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /\b(po_lines|mr_lines|rfq|rfq_vendors|inventory_items|ba_items)\(count\)/, f);
});
