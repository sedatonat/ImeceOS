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
// cable bought in dollars by its code, grease in euros without one; dates count from today
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
await q('delete from exchange_rates');
for (const [currency, rate_try] of [['USD', 40], ['EUR', 50]]) for (const [n, k] of [[-30, 0.5], [0, 1], [30, 9]]) await put('exchange_rates', { currency, rate_date: day(n), rate_try: rate_try * k });
const bought = async (n, code, description, cur, ordered, received, price) => {
  await put('po', { id: id(500 + n), title: description, project_id: id(1), job_no: 'S1', vendor_id: id(2), status: 'approved', created_by: id(9), currency: cur, created_at: day(ordered) });
  await put('po_lines', { id: id(600 + n), po_id: id(500 + n), item_no: 1, description, qty: 100, unit: 'M', unit_price: price, stock_code: code, material_type: 'consumable' });
  await put('inventory_items', { id: id(700 + n), po_id: id(500 + n), po_line_id: id(600 + n), inv_no: 90 + n, description, qty: 100, unit: 'M', currency: cur, stock_code: code });
  if (received) await moved(n, received, 'receipt', 100);
};
let doc = 9000;
const moved = async (n, on, type, qty) => { const d = id(++doc); await put('stock_docs', { id: d, doc_type: type, number: `X-${doc}`, warehouse_id: id(3), project_id: id(1), status: 'approved', doc_date: day(on) }); await put('stock_moves', { doc_id: d, inventory_item_id: id(700 + n), warehouse_id: id(3), qty }); };
await bought(1, 'CAB', 'Cable 3x2.5', 'USD', -50, -40, 2); await bought(2, 'CAB', 'Cable 3x2.5', 'USD', -35, -20, 3); await bought(3, null, 'Grease NLGI 2', 'EUR', -9, null, 7);
for (const [on, qty] of [[-3, 5], [-10, 2], [-80, 4], [-200, 7], [2, 1]]) await moved(1, on, 'withdrawal', -qty);
await put('warehouses', { id: id(4), code: 'W2', name: 'Second', project_id: id(1) });
for (const [n, wh, stock_code, description] of [[1, 3, 'CAB', 'Cable'], [2, 3, null, 'grease'], [3, 4, 'CAB', 'Cable'], [4, 3, 'NONE', 'Nothing bought']]) await put('min_stock', { id: id(800 + n), warehouse_id: id(wh), stock_code, description, unit: 'M', min_qty: 1 });
// cards of the project: no due date, due tomorrow, late; late but done, late but put away
await put('tm_spaces', { id: id(6), key: 'S1', name: 'Site', project_id: id(1) });
for (const [seq, due_date, more] of [[1, null], [2, day(2)], [3, day(-2)], [4, day(-2), { resolved_at: day(-1) }], [5, day(-2), { archived_at: day(-1) }]]) await put('tm_items', { space_id: id(6), seq, key: `S1-${seq}`, type_code: 'task', title: `Card ${seq}`, status: 'OPEN', due_date, ...more });
await db.exec('set session_replication_role = origin');
const nums = async (sql, p) => (await q(sql, p)).map((r) => Object.values(r).map(Number));

test('open quantities: asked but not ordered, ordered but not received, invoiced but not received', async () => {
  assert.deepEqual(await nums('select item_no, ordered_qty, open_qty from v_mr_lines order by item_no'), [[1, 10, 0], [2, 2, 4], [3, 3, 0], [4, 0, 7]]);
  assert.deepEqual(await nums('select item_no, received_qty, open_qty from v_po_lines where po_id = $1 order by item_no', [id(20)]), [[1, 4, 6], [2, 0, 2], [3, 3, 0]]);
  assert.deepEqual(await nums('select item_no, received_qty, invoiced_qty, invoiced_ahead from v_match where po_id = $1 order by item_no', [id(20)]), [[1, 3, 5, 2], [2, 0, 0, 0], [3, 3, 3, 0]], 'what went back to the vendor does not count as received');
  assert.ok((await q('select po_created_at from v_po_lines')).every((r) => r.po_created_at));
});

test('totals of the inventory and lines per warehouse match the lists behind them', async () => {
  assert.deepEqual(await nums('select items, in_stock, used_up, not_arrived from v_inventory_totals'), [[6, 3, 1, 2]]);
  assert.deepEqual(await nums('select lines from v_wh_lines'), [[3]]);
  assert.deepEqual(await nums('select count(*) from stock_balance where qty > 0'), [[3]]);
});

test('minimum stock: daily use, its spread over 13 weeks, waiting time and price, by stock code or by words', async () => {
  // 0183: the page asks for one place at a time; the numbers stay those of the view
  const place = 'select u.* from v_min_stock_usage u join min_stock r on r.id = u.id where r.warehouse_id = $1 order by u.id';
  assert.deepEqual(await q('select * from min_stock_usage() order by id'), await q('select * from v_min_stock_usage order by id'));
  for (const { warehouse_id: w } of await q('select distinct warehouse_id from min_stock')) assert.deepEqual(await q('select * from min_stock_usage($1) order by id', [w]), await q(place, [w]));
  const [cable, grease, elsewhere, none] = await q('select * from v_min_stock_usage order by id'), near = (a, b) => assert.ok(Math.abs(Number(a) - b) < 1e-6, `${a} is not ${b}`);
  const spread = (weeks) => { const all = [...weeks, ...Array(13 - weeks.length).fill(0)], mean = all.reduce((a, b) => a + b, 0) / 13; return Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / 12) / Math.sqrt(7); };
  near(cable.d_avg, 12 / 91); near(cable.d_sd, spread([5, 2, 4])); // the issue dated in two days counts as use, but in no week
  assert.deepEqual([cable.lt_avg, cable.lt_n, cable.unit_cost].map(Number), [12.5, 2, 120], 'ordered 10 and 15 days before; the latest price, 3 dollars at 40'); near(cable.lt_sd, Math.sqrt(12.5));
  assert.deepEqual([grease.d_avg, grease.d_sd, grease.lt_n, grease.unit_cost].map(Number), [0, 0, 0, 350], 'never received: the price of the order, 7 euros at 50'); assert.equal(grease.lt_avg, null);
  assert.deepEqual([elsewhere.d_avg, elsewhere.lt_n, elsewhere.unit_cost].map(Number), [0, 2, 120], 'use belongs to its warehouse, waiting time and price to the material');
  assert.deepEqual([Number(none.d_avg), none.unit_cost, none.abc_class], [0, null, 'C']);
});

test('stock and use are valued in one currency, at the latest rate that is not in the future', async () => {
  assert.deepEqual(await nums("select sum(value) from v_wh_consumption where stock_code = 'CAB'"), [[19 * 2 * 40]]);
  assert.deepEqual(await nums(`select unit_price, unit_try from v_wh_item_lines where id in ('${id(702)}', '${id(703)}') order by id`), [[3, 120], [7, 350]]);
  const [h] = await q("select on_hand, stock_value from v_wh_stock_health where item_key = 'CAB'");
  assert.deepEqual([h.on_hand, h.stock_value].map(Number), [181, 81 * 80 + 100 * 120]);
});

test('the organisation chart counts the cards of a project: open ones, and those past their due date', async () => {
  assert.deepEqual(await q("select label, n::int as n from org_module_counts() where module = 'gorev' order by pos"), [{ label: 'Açık görev', n: 3 }, { label: 'Geciken görev', n: 1 }]);
});

test('no page counts through a table with a locked price column: that request is refused and the page stays empty', () => {
  const files = ['src/lib/reports.ts', 'src/lib/alerts.ts', 'src/lib/supply-control.ts', 'src/components/DocExtras.tsx', 'src/app/app/warehouse/page.tsx'];
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /\b(po_lines|mr_lines|rfq|rfq_vendors|inventory_items|ba_items)\(count\)/, f);
});
