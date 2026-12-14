// 0081–0082: bid evaluation tables follow their rights; PO change log is trigger-only and keeps the original snapshot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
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
const admin = await user('admin', 'admin');
const clerk = await user('clerk');
const p = (await as(admin, `insert into projects(job_no,name) values ('W2','Wave 2') returning id`)).rows[0].id;
const v = (await as(admin, `insert into vendors(name) values ('Vendor A') returning id`)).rows[0].id;

test('bid evaluation: company policy is admin-only; RFQ inputs need the right', async () => {
  await as(admin, `insert into bid_eval_policy(technical_weight, commercial_weight, financing_rate_pct) values (30, 70, 24)`);
  await assert.rejects(as(clerk, `insert into bid_eval_policy(technical_weight) values (50)`), /row-level security|duplicate key/);
  assert.equal((await as(clerk, `update bid_eval_policy set technical_weight=90 returning id`)).rows.length, 0);
  const rfq = (await as(admin, `insert into rfq(title, project_id) values ('Pumps', $1) returning id`, [p])).rows[0].id;
  await as(admin, `insert into rfq_bid_eval(rfq_id, currency, technical_weight, commercial_weight) values ($1, 'USD', 40, 60)`, [rfq]);
  await as(admin, `insert into rfq_bid_eval_vendors(rfq_id, vendor_id, tech_score, freight, advance_pct, advance_months) values ($1,$2,80,100,30,4)`, [rfq, v]);
  assert.equal(Number((await as(admin, `select tech_score from rfq_bid_eval_vendors where rfq_id=$1`, [rfq])).rows[0].tech_score), 80);
  await assert.rejects(as(admin, `insert into rfq_bid_eval_vendors(rfq_id, vendor_id, tech_score) values ($1,$2,120)`, [rfq, v]), /check|duplicate/);
});

test('PO change log: trigger fills it after approval; nobody writes it directly; original snapshot kept', async () => {
  const po = (await as(admin, `insert into po(project_id,vendor_id,title,delivery_date) values ($1,$2,'Valves','2027-03-01') returning id`, [p, v])).rows[0].id;
  const line = (await as(admin, `insert into po_lines(po_id, item_no, description, qty, unit_price) values ($1,1,'Valve',2,10) returning id`, [po])).rows[0].id;
  await as(admin, `update po set title='Valves DN50' where id=$1`, [po]);           // draft, never approved: no log
  assert.equal((await one('select count(*)::int n from po_change_log where po_id=$1', [po])).n, 0);
  await db.query(`update po set status='approved' where id=$1`, [po]);
  // revision through the status path (no app snapshot): the trigger stores the old state
  await as(admin, `update po set status='draft', rev=rev+1, revision_reason='Vendor slipped' where id=$1`, [po]);
  const snap = await one('select snapshot from po_revisions where po_id=$1 and rev=0', [po]);
  assert.equal(snap.snapshot.po.delivery_date, '2027-03-01');
  await as(admin, `update po set delivery_date='2027-05-01' where id=$1`, [po]);
  await as(admin, `update po_lines set unit_price=12 where id=$1`, [line]);
  const log = (await as(admin, `select field, old_value, new_value, reason, line_id from po_change_log where po_id=$1 order by changed_at, field`, [po])).rows;
  const f = (k) => log.find((r) => r.field === k);
  assert.equal(f('delivery_date').old_value, '2027-03-01');
  assert.equal(f('delivery_date').new_value, '2027-05-01');
  assert.equal(f('delivery_date').reason, 'Vendor slipped');
  assert.equal(f('rev').new_value, '1');
  assert.equal(f('unit_price').line_id, line);
  await assert.rejects(as(admin, `insert into po_change_log(org_id, po_id, rev, field) select org_id, id, 1, 'x' from po where id=$1`, [po]), /permission denied|row-level security/);
  // OTIF view still reads the original date
  const c = await one(`select committed_date::text d from v_vendor_perf_lines where po_id=$1`, [po]);
  assert.ok(!c || c.d === '2027-03-01');
});
