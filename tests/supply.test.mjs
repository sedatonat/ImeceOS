// Block 2 · Supply accuracy (0053): quote totals, final stock, three-way match, cycle count, minimum stock, closing orders.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';
const { minStockPlan } = await import('../src/lib/minstock.ts');

const db = await freshDb({ upTo: '0053' }); // this block's migration and everything before it
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const id1 = async (uid, sql, params) => (await as(uid, sql, params)).rows[0].id;

const admin = await user('admin', 'admin');
const clerk = await user('clerk');
const keeper = await user('keeper');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const p = await id1(clerk, `insert into projects(job_no,name) values ('S1','Supply') returning id`);
const v = await id1(clerk, `insert into vendors(name) values ('Vendor A') returning id`);
const v2 = await id1(clerk, `insert into vendors(name) values ('Vendor B') returning id`);
const wh = await id1(admin, `insert into warehouses(code,name,project_id) values ('W1','Main',$1) returning id`, [p]);

// An approved order with one material line (stock code SC1, 10 pcs). Set up without a user, like an import.
async function approvedPo(title, lines) {
  const po = (await one(`insert into po(org_id,project_id,vendor_id,title,status,created_by) values ($1,$2,$3,$4,'approved',$5) returning id`, [org, p, v, title, clerk])).id;
  const out = [];
  for (const [i, l] of lines.entries()) {
    const pl = (await one(`insert into po_lines(org_id,po_id,item_no,description,qty,unit,unit_price,stock_code,material_type) values ($1,$2,$3,$4,$5,'EA',10,$6,$7) returning id`,
      [org, po, i + 1, l.desc ?? 'Electrode', l.qty, l.code ?? null, l.type ?? 'permanent'])).id;
    out.push({ pl, item: (await one('select id from inventory_items where po_line_id=$1', [pl])).id });
  }
  return { po, lines: out };
}
let docNo = 0;
async function doc(uid, type, moves, status) {
  const d = await id1(uid, `insert into stock_docs(doc_type, number, warehouse_id, project_id, vendor_id) values ($1,$2,$3,$4,$5) returning id`, [type, `${type}-${++docNo}`, wh, p, v]);
  for (const [item, qty] of moves) await as(uid, `insert into stock_moves(doc_id, inventory_item_id, warehouse_id, qty) values ($1,$2,$3,$4)`, [d, item, wh, qty]);
  if (status) await db.query(`update stock_docs set status=$2 where id=$1`, [d, status]);
  return d;
}
const bal = async (item) => Number((await one('select coalesce(sum(qty),0) q from stock_balance where inventory_item_id=$1', [item])).q);
const summ = (item) => one('select * from inventory_summary where id=$1', [item]);

test('1 · quote total is quantity × unit price, latest round, and kept when quantities change', async () => {
  const rfq = await id1(clerk, `insert into rfq(title, project_id) values ('Pipes', $1) returning id`, [p]);
  const l1 = await id1(clerk, `insert into rfq_lines(rfq_id,item_no,description,qty) values ($1,1,'Pipe',10) returning id`, [rfq]);
  const l2 = await id1(clerk, `insert into rfq_lines(rfq_id,item_no,description,qty) values ($1,2,'Elbow',2) returning id`, [rfq]);
  await as(clerk, `insert into rfq_vendors(rfq_id,vendor_id) values ($1,$2),($1,$3)`, [rfq, v, v2]);
  // A: 10 × 5 + 2 × 100 = 250 (the old code wrote 5 + 100 = 105); B: 10 × 20 + 2 × 1 = 202
  await as(clerk, `insert into rfq_quotes(rfq_id,rfq_line_id,vendor_id,unit_price) values ($1,$2,$4,5),($1,$3,$4,100),($1,$2,$5,20),($1,$3,$5,1)`, [rfq, l1, l2, v, v2]);
  const total = async (vendor) => Number((await one('select quote_total from rfq_vendors where rfq_id=$1 and vendor_id=$2', [rfq, vendor])).quote_total);
  assert.equal(await total(v), 250);
  assert.equal(await total(v2), 202);
  // round 2 for one line only: the other line keeps its round-1 price
  await as(clerk, `insert into rfq_quotes(rfq_id,rfq_line_id,vendor_id,unit_price,round) values ($1,$2,$3,4,2)`, [rfq, l1, v]);
  assert.equal(await total(v), 240);
  await as(clerk, `update rfq_lines set qty=20 where id=$1`, [l1]);
  assert.equal(await total(v), 280);
  // ranking on the approval summary uses this total: B (20×20+2=402) is now dearer than A (280)
  assert.ok(await total(v) < await total(v2));
  // the data fix in the migration corrects totals written the old way
  await db.query(`alter table rfq_vendors disable trigger user`);
  await db.query(`update rfq_vendors set quote_total = 105 where rfq_id=$1 and vendor_id=$2`, [rfq, v]);
  await db.query(`alter table rfq_vendors enable trigger user`);
  const sql = readFileSync(new URL('../supabase/migrations/0053_supply_accuracy.sql', import.meta.url), 'utf8');
  await db.exec(sql.match(/-- data fix[^\n]*\n(update public\.rfq_vendors[\s\S]*?;)/)[1]);
  assert.equal(await total(v), 280);
  // nobody calls the total function directly (prices stay behind the price wall)
  await assert.rejects(as(clerk, `select public.rfq_vendor_total($1,$2)`, [rfq, v]), /permission denied/);
});

test('2 · a draft or waiting receipt is not stock; issues count at once; over-receipt is blocked across drafts', async () => {
  const { lines: [a] } = await approvedPo('Stock', [{ qty: 10, code: 'SC1' }]);
  const r = await doc(clerk, 'receipt', [[a.item, 6]]);
  assert.equal(await bal(a.item), 0);
  assert.equal(Number((await summ(a.item)).received), 0);
  await db.query(`update stock_docs set status='waiting' where id=$1`, [r]);
  assert.equal(await bal(a.item), 0);
  await db.query(`update stock_docs set status='approved' where id=$1`, [r]);
  assert.equal(await bal(a.item), 6);
  assert.equal(Number((await summ(a.item)).received), 6);
  await doc(clerk, 'withdrawal', [[a.item, -2]]);                 // no approval step for issues
  assert.equal(await bal(a.item), 4);
  assert.equal(Number((await summ(a.item)).in_stock), 4);
  // 6 received + 3 in a draft + 2 more would pass 10 if drafts were ignored
  await doc(clerk, 'receipt', [[a.item, 3]]);
  await assert.rejects(doc(clerk, 'receipt', [[a.item, 2]]), /Sipariş miktarını aşıyor/);
  const vs = await one(`select qty from v_stock where inventory_item_id=$1`, [a.item]);
  assert.equal(Number(vs.qty), 4);
});

test('3 · three-way match: only approved receipts, vendor returns deducted; the opener cannot approve the invoice', async () => {
  const { po, lines: [a] } = await approvedPo('Match', [{ qty: 10 }]);
  const recv = async () => Number((await one('select received_qty from v_match where po_line_id=$1', [a.pl])).received_qty);
  await doc(clerk, 'receipt', [[a.item, 5]]);
  assert.equal(await recv(), 0);
  await doc(clerk, 'receipt', [[a.item, 4]], 'approved');
  assert.equal(await recv(), 4);
  await doc(clerk, 'vendor_return', [[a.item, -1]]);
  assert.equal(await recv(), 3);
  // invoice opened by the administrator: before 0053 an org admin could approve their own invoice
  const inv = await id1(admin, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date) values ($1,$2,$3,'M-1',current_date) returning id`, [po, v, p]);
  await assert.rejects(as(admin, `update invoices set status='approved' where id=$1`, [inv]), /faturayı açan/);
  const inv2 = await id1(clerk, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date) values ($1,$2,$3,'M-2',current_date) returning id`, [po, v, p]);
  await as(admin, `update invoices set status='approved' where id=$1`, [inv2]);
});

test('4 · cycle count: another person approves; closing writes an approved adjustment', async () => {
  const { lines: [a] } = await approvedPo('Count', [{ qty: 10, code: 'SC4' }]);
  await doc(clerk, 'receipt', [[a.item, 8]], 'approved');
  assert.equal(await bal(a.item), 8);
  const c = await id1(keeper, `insert into cycle_counts(warehouse_id, number, counted_by) values ($1,'CNT-T1','team') returning id`, [wh]);
  const it = await id1(keeper, `insert into cycle_count_items(count_id, inventory_item_id, system_qty) values ($1,$2,8) returning id`, [c, a.item]);
  await as(keeper, `update cycle_count_items set counted_qty=6 where id=$1`, [it]);
  // cannot skip the approval step, cannot approve one's own count
  await assert.rejects(as(admin, `update cycle_counts set status='closed' where id=$1`, [c]), /onaya gönderilir/);
  await as(keeper, `update cycle_counts set status='counted' where id=$1`, [c]);
  await assert.rejects(as(keeper, `update cycle_count_items set counted_qty=8 where id=$1`, [it]), /cannot be changed|değiştirilemez/i);
  await assert.rejects(as(keeper, `update cycle_counts set status='closed' where id=$1`, [c]), /Görevler ayrılığı/);
  assert.equal(await bal(a.item), 8);
  await as(admin, `update cycle_counts set status='closed' where id=$1`, [c]);
  const cc = await one('select * from cycle_counts where id=$1', [c]);
  assert.equal(cc.approved_by, admin);
  const adj = await one('select doc_type, status from stock_docs where id=$1', [cc.adjust_doc_id]);
  assert.deepEqual(adj, { doc_type: 'adjust', status: 'approved' });
  assert.equal(await bal(a.item), 6);
  assert.equal(Number((await summ(a.item)).in_stock), 6);
  // closed counts and adjustment documents are not edited by hand
  await assert.rejects(as(admin, `update cycle_counts set status='open' where id=$1`, [c]), /cannot be changed|değiştirilemez/i);
  await assert.rejects(as(admin, `insert into stock_docs(doc_type, number, warehouse_id, status) values ('adjust','ADJ-X',$1,'approved')`, [wh]), /Sayım düzeltmesi/);
  await assert.rejects(as(admin, `update stock_moves set qty=5 where doc_id=$1`, [cc.adjust_doc_id]), /Sayım düzeltmesi/);
  // sent back: count reopens without an adjustment
  const c2 = await id1(keeper, `insert into cycle_counts(warehouse_id, number) values ($1,'CNT-T2') returning id`, [wh]);
  await as(keeper, `update cycle_counts set status='counted' where id=$1`, [c2]);
  await as(admin, `update cycle_counts set status='open' where id=$1`, [c2]);
  assert.equal((await one('select status, adjust_doc_id from cycle_counts where id=$1', [c2])).adjust_doc_id, null);
});

test('5 · minimum stock: on the way and open requests reduce the suggestion; stock code wins over description', async () => {
  const { lines: [a] } = await approvedPo('Min', [{ qty: 10, code: 'EL-325', desc: 'Welding electrode 3.25' }]);
  await doc(clerk, 'receipt', [[a.item, 4]], 'approved');           // 4 in stock, 6 on the way
  await doc(clerk, 'receipt', [[a.item, 1]]);                        // draft: still on the way
  const mr = (await one(`insert into mr(org_id, project_id, title, status, originator) values ($1,$2,'Need','waiting',$3) returning id`, [org, p, clerk])).id;
  await db.query(`insert into mr_lines(org_id, mr_id, item_no, description, qty, unit, stock_code) values ($1,$2,1,'Electrode (other name)',5,'EA','EL-325')`, [org, mr]);
  const rule = (await one(`insert into min_stock(org_id, warehouse_id, stock_code, description, min_qty, lead_days, daily_usage, reorder_qty) values ($1,$2,'EL-325','Something else',10,10,1,0) returning id`, [org, wh])).id;
  const byDesc = (await one(`insert into min_stock(org_id, warehouse_id, description, min_qty, lead_days, daily_usage) values ($1,$2,'electrode 3.25',10,10,1) returning id`, [org, wh])).id;
  const n = await one('select on_hand, on_order, open_req from v_min_stock where id=$1', [rule]);
  assert.deepEqual([Number(n.on_hand), Number(n.on_order), Number(n.open_req)], [4, 6, 5]);
  const d = await one('select on_hand, on_order, open_req from v_min_stock where id=$1', [byDesc]);
  assert.deepEqual([Number(d.on_hand), Number(d.on_order)], [4, 6]);         // request line has another description
  // rop = 10 + 10 × 1 = 20; position 4 + 6 + 5 = 15 → reorder 5 (without the pipeline it would ask for 16)
  const plan = minStockPlan({ min_qty: 10, lead_days: 10, daily_usage: 1, reorder_qty: 0, policy: 'fixed' }, n);
  assert.equal(plan.state, 'reorder');
  assert.equal(plan.q, 5);
  assert.equal(minStockPlan({ min_qty: 10, lead_days: 10, daily_usage: 1, policy: 'fixed' }, { on_hand: 4 }).q, 16);
  assert.equal(minStockPlan({ min_qty: 10, lead_days: 10, daily_usage: 1, policy: 'fixed' }, { on_hand: 4, on_order: 20 }).state, 'ok');
});

test('6 · an order with open deliveries or invoices cannot be closed', async () => {
  const { po, lines: [a] } = await approvedPo('Close', [{ qty: 5 }]);
  const close = () => as(admin, `update po set status='closed' where id=$1`, [po]);
  await assert.rejects(close(), /teslim alınmamış/);
  const r = await doc(clerk, 'receipt', [[a.item, 5]]);
  await assert.rejects(close(), /onay bekleyen mal kabulü/);
  await db.query(`update stock_docs set status='approved' where id=$1`, [r]);
  await assert.rejects(close(), /faturalanmamış/);
  const inv = await id1(clerk, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date) values ($1,$2,$3,'C-1',current_date) returning id`, [po, v, p]);
  await as(clerk, `insert into invoice_lines(invoice_id,po_line_id,qty,unit_price) values ($1,$2,5,10)`, [inv, a.pl]);
  await assert.rejects(close(), /onaylanmamış fatura/);
  assert.deepEqual((await as(admin, 'select public.po_close_blockers($1) b', [po])).rows[0].b, ['1 onaylanmamış fatura var']);
  await as(admin, `update invoices set status='approved' where id=$1`, [inv]);
  await close();
  assert.equal((await one('select status from po where id=$1', [po])).status, 'closed');
  // a service order has no goods receipts and closes
  const s = await approvedPo('Service', [{ qty: 1, type: 'service' }]);
  await as(admin, `update po set status='closed' where id=$1`, [s.po]);
});
