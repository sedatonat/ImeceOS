// 0099: over-quantity approval tiers, chronic policy and receipt segregation without an override.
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
const lead = await user('lead');
const org = (await as(admin, 'select current_org() o')).rows[0].o;
for (const u of [clerk, lead]) assert.ok(await one('select 1 from org_members where org_id=$1 and user_id=$2', [org, u]), 'member');
await db.query(`insert into teams(code, name, org_id) values ('BUY','Buyers',$1)`, [org]);
await db.query(`insert into team_members(team_code, user_id, role, org_id) values ('BUY',$1,'member',$3), ('BUY',$2,'lead',$3)`, [clerk, lead, org]);
const p = (await as(admin, `insert into projects(job_no,name) values ('OV','Overage') returning id`)).rows[0].id;
const v = (await as(admin, `insert into vendors(name) values ('Vendor A') returning id`)).rows[0].id;
const mr = (await as(admin, `insert into mr(project_id,title) values ($1,'Pipes') returning id`, [p])).rows[0].id;
let item = 0;
async function order(qty, mrQty = 100) {
  const ml = (await as(admin, `insert into mr_lines(mr_id,item_no,description,qty,unit) values ($1,$2,'Pipe',$3,'EA') returning id`, [mr, ++item, mrQty])).rows[0].id;
  const po = (await as(clerk, `insert into po(project_id,vendor_id,title,originator) values ($1,$2,'Pipes',$3) returning id`, [p, v, clerk])).rows[0].id;
  const line = (await as(clerk, `insert into po_lines(po_id,mr_line_id,item_no,description,qty,unit_price) values ($1,$2,1,'Pipe',$3,10) returning id`, [po, ml, qty])).rows[0].id;
  return { po, line };
}
const issue = (po) => as(clerk, `update po set status='waiting' where id=$1`, [po]);
const info = async (uid, po) => (await as(uid, 'select po_overage_info($1) i', [po])).rows[0].i;
const ask = (uid, po) => as(uid, `select po_overage_request($1,'Full coil only')`, [po]);

test('up to 5%: the preparer confirms; a higher quantity voids it', async () => {
  const { po, line } = await order(104);
  await assert.rejects(issue(po), /OVERAGE/);
  await assert.rejects(as(clerk, `select po_overage_request($1,'')`, [po]), /reason/);
  await ask(clerk, po);
  assert.equal((await info(clerk, po)).covered, true);
  await as(clerk, 'update po_lines set qty=105 where id=$1', [line]);
  await assert.rejects(issue(po), /OVERAGE/);
  await as(clerk, 'update po_lines set qty=104 where id=$1', [line]);
  await issue(po);
});

test('5-10%: only the team lead of the preparer', async () => {
  const { po } = await order(108);
  await ask(clerk, po);
  const step = (await info(clerk, po)).steps[0];
  assert.equal(step.kind, 'manager');
  assert.equal(step.mine, false);
  await assert.rejects(as(clerk, 'select po_overage_decide($1,true)', [step.id]), /cannot decide/);
  await assert.rejects(issue(po), /OVERAGE/);
  await assert.rejects(as(clerk, `update po_overage_requests set status='approved'`), /permission denied/);
  assert.equal((await as(lead, 'select * from po_overage_pending()')).rows.length, 1);
  await as(lead, 'select po_overage_decide($1,true)', [step.id]);
  await issue(po);
});

test('above 10%: every approver of the chain, in order; switch off and tiers are admin settings', async () => {
  const { po } = await order(130);
  await ask(clerk, po);
  const steps = (await info(admin, po)).steps;
  assert.ok(steps.length >= 2 && steps.every((s) => s.kind === 'role'));
  await assert.rejects(as(admin, 'select po_overage_decide($1,true)', [steps[1].id]), /not waiting/);
  for (const s of steps) await as(admin, 'select po_overage_decide($1,true)', [s.id]);
  await issue(po);
  await assert.rejects(as(clerk, `insert into po_overage_policy(enabled) values (false)`), /row-level security/);
  await as(admin, `insert into po_overage_policy(enabled) values (false)`);
  await assert.rejects(order(101), /SCOPE/);
  await assert.rejects(as(admin, `update po_overage_policy set tiers='[{"upto":10,"approver":"manager"},{"upto":5,"approver":"chain"}]'`), /must rise/);
  await as(admin, `update po_overage_policy set enabled=true, tiers='[{"upto":5,"approver":"preparer"},{"upto":null,"approver":"none"}]'`);
  const big = await order(120);
  await assert.rejects(ask(clerk, big.po), /not allowed/);
  await db.query(`insert into proc_deviations(org_id,po_id,deviation_type,justification,status) values ($1,$2,'over_mr_qty','Approved before','approved')`, [org, big.po]);
  await db.query("update proc_deviations set status='approved' where po_id=$1", [big.po]);
  await issue(big.po);
});

test('chronic policy is admin only; receipt guard has no override', async () => {
  await assert.rejects(as(clerk, 'insert into ncr_chronic_policy(min_count) values (5)'), /row-level security/);
  await as(admin, 'insert into ncr_chronic_policy(min_count) values (5)');
  assert.equal((await one(`select retired from permissions where key='warehouse.receipt.own_po'`)).retired, true);
  const src = (await one(`select prosrc from pg_proc where proname='wh_receipt_sod_guard'`)).prosrc;
  assert.ok(!src.includes('own_po'));
});

test('0121: the award is saved in one step; a refused award leaves the old one in place', async () => {
  const other = (await as(admin, `insert into vendors(name) values ('Vendor B') returning id`)).rows[0].id;
  const rfq = (await as(admin, `insert into rfq(title, project_id) values ('Valves', $1) returning id`, [p])).rows[0].id;
  const line = (await as(admin, `insert into rfq_lines(rfq_id,item_no,description,qty,unit) values ($1,1,'Valve',10,'EA') returning id`, [rfq])).rows[0].id;
  const save = (vendor, l = line) => as(clerk, 'select rfq_save_awards($1,$2) n', [rfq, JSON.stringify(vendor ? [{ rfq_line_id: l, vendor_id: vendor, qty: 10 }] : [])]);
  const state = () => one('select r.status, (select a.vendor_id from rfq_awards a where a.rfq_line_id=$2) vendor from rfq r where r.id=$1', [rfq, line]);
  await save(v);
  assert.deepEqual(await state(), { status: 'awarded', vendor: v });
  await as(admin, `insert into rfq_bid_eval(rfq_id, currency, technical_weight, commercial_weight, coi_required) values ($1,'USD',40,60,true)`, [rfq]);
  await assert.rejects(save(other), /COI: declare/);
  assert.deepEqual(await state(), { status: 'awarded', vendor: v }, 'the old award is still there');
  await as(clerk, `insert into rfq_coi(rfq_id, user_id, has_conflict) values ($1,$2,false)`, [rfq, clerk]);
  await assert.rejects(save(other, rfq), /does not belong/);
  await save(other);
  assert.deepEqual(await state(), { status: 'awarded', vendor: other });
  await save(null);
  assert.deepEqual(await state(), { status: 'open', vendor: null });
});
