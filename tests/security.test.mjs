// Review board findings stay closed.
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
const buyer = await user('buyer');
const outsider = await user('outsider');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const p = (await as(buyer, `insert into projects(job_no,name) values ('A1','A') returning id`)).rows[0].id;
const v = (await as(buyer, `insert into vendors(name) values ('V') returning id`)).rows[0].id;
const po = (await as(buyer, `insert into po(project_id,vendor_id,title) values ($1,$2,'t') returning id`, [p, v])).rows[0].id;
const firm = (await one(`insert into dc_orgs(org_id, code, name, kind) values ($1,'SUP','Supplier','vendor') returning id`, [org])).id;
await db.query(`insert into dc_org_members(org_id, user_id, tenant_id) values ($1,$2,$3)`, [firm, outsider, org]);

test('an outside firm sees no orders or vendors and cannot join a team', async () => {
  assert.equal((await as(outsider, 'select * from po')).rows.length, 0);
  assert.equal((await as(outsider, 'select * from vendors')).rows.length, 0);
  assert.equal((await as(buyer, 'select * from po')).rows.length, 1);
  const profiles = (await db.query(`select p.code from member_profiles mp join access_profiles p on p.id=mp.profile_id
    join org_members m on m.id=mp.member_id where m.user_id=$1`, [outsider])).rows.map((r) => r.code);
  assert.deepEqual(profiles, ['external']);
  await db.query(`insert into teams(code, name, department, org_id) values ('QC','Quality','QC',$1)`, [org]);
  await assert.rejects(as(outsider, `insert into team_members(team_code, user_id) values ('QC',$1)`, [outsider]), /row-level security/);
  await assert.rejects(as(buyer, `insert into team_members(team_code, user_id) values ('QC',$1)`, [buyer]), /row-level security/);
});

test('an admin of one organisation cannot close a shared account', async () => {
  const other = await user('other');
  const org2 = (await as(admin, `select create_organization('Second', $1) id`, [other])).rows[0].id;
  await db.query(`update profiles set role='admin' where id=$1`, [other]);
  await db.query(`insert into user_active_org(user_id, org_id) values ($1,$2) on conflict (user_id) do update set org_id=$2`, [other, org2]);
  await as(other, `select add_member_by_email($1, 'admin@example.com')`, [org2]);
  assert.equal((await as(other, `update profiles set status='suspended' where id=$1`, [admin])).affectedRows, 0);
});

test('lines and approval steps need the permission of their record', async () => {
  const member = (await one('select id from org_members where user_id=$1 and org_id=$2', [buyer, org])).id;
  await as(buyer, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,0,'originator',$2,'approved')`, [po, buyer]);
  for (const k of ['procurement.po.create', 'procurement.po.change', 'procurement.po.delete', 'procurement.po_approvals.decide'])
    await as(admin, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,$3,'deny','test')`, [org, member, k]);
  await assert.rejects(as(buyer, `insert into po_lines(po_id, description, qty, unit_price) values ($1,'x',1,1)`, [po]), /not authorised/);
  await assert.rejects(as(buyer, `insert into po_approvals(po_id, step, role_name, decision) values ($1,1,'finance','approved')`, [po]), /not authorised/);
  await assert.rejects(as(buyer, `delete from po_approvals where po_id=$1`, [po]), /not authorised/);
});

test('an order or request cannot be set to approved without its approval steps', async () => {
  const msg = /before the approval steps are complete/;
  const buyer = admin;   // an organisation admin holds every right, so only the status guard can refuse
  const po = (await as(buyer, `insert into po(project_id,vendor_id,title) values ($1,$2,'t2') returning id`, [p, v])).rows[0].id;
  // order: no steps at all
  await assert.rejects(as(buyer, `update po set status='approved' where id=$1`, [po]), msg);
  // order: preparer's step done, a second step still waiting
  await as(buyer, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,0,'originator',$2,'approved')`, [po, buyer]);
  await as(buyer, `insert into po_approvals(po_id, step, role_name, decision) values ($1,1,'procurement_manager','waiting'),($1,2,'cost_control','waiting')`, [po]);
  await assert.rejects(as(buyer, `update po set status='approved' where id=$1`, [po]), msg);
  await as(buyer, `update po set status='waiting' where id=$1`, [po]);
  await assert.rejects(as(buyer, `update po set status='approved' where id=$1`, [po]), msg);
  // every step the approval matrix asks for is approved, then the order follows
  await as(buyer, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step>0`, [po, buyer]);
  await as(buyer, `update po set status='approved' where id=$1`, [po]);
  assert.equal((await one('select status from po where id=$1', [po])).status, 'approved');
  // a request with only the preparer's own step cannot approve itself (0052)
  const mr = (await as(buyer, `insert into mr(originator,project_id,title) values ($2,$1,'x') returning id`, [p, buyer])).rows[0].id;
  await assert.rejects(as(buyer, `update mr set status='approved' where id=$1`, [mr]));
  await as(buyer, `insert into mr_approvals(mr_id, step, role_name, approver, decision) values ($1,0,'originator',$2,'approved')`, [mr, buyer]);
  await assert.rejects(as(buyer, `update mr set status='approved' where id=$1`, [mr]));
  // the system itself (no user) is not blocked
  const mr2 = (await one(`insert into mr(originator,project_id,title) values ($2,$1,'y') returning id`, [p, buyer])).id;
  await db.query(`update mr set status='approved' where id=$1`, [mr2]);
});

test('an approval step can only be decided by a holder of its role', async () => {
  const msg = /neither the role nor a delegation/;
  const boss = admin;
  const clerk = await user('clerk');
  const deputy = await user('deputy');
  const mgr = await user('mgr');
  for (const n of ['clerk', 'deputy', 'mgr']) await as(boss, `select add_member_by_email($1, $2)`, [org, `${n}@example.com`]);
  const po = (await as(boss, `insert into po(project_id,vendor_id,title) values ($1,$2,'t3') returning id`, [p, v])).rows[0].id;
  await as(boss, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,0,'originator',$2,'approved')`, [po, boss]);
  await as(boss, `insert into po_approvals(po_id, step, role_name, decision) values ($1,1,'finance','waiting')`, [po]);
  await db.query(`insert into user_roles(org_id, user_id, role_name) values ($2,$1,'finance')`, [mgr, org]);
  // the role has a holder: even an admin cannot decide for it; a plain user cannot either
  await assert.rejects(as(boss, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step=1`, [po, boss]), msg);
  await assert.rejects(as(clerk, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step=1`, [po, clerk]), msg);
  // nobody writes the decision in another person's name
  await assert.rejects(as(mgr, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step=1`, [po, boss]), /by the approver themselves/);
  await assert.rejects(as(boss, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,2,'finance',$2,'approved')`, [po, mgr]), /by the approver themselves/);
  // a delegate with a running delegation from the holder may decide; an expired one may not
  await db.query(`insert into delegations(org_id, from_user, to_user, role_name, start_date, end_date) values ($3,$1,$2,'finance', current_date - 10, current_date - 1)`, [mgr, deputy, org]);
  await assert.rejects(as(deputy, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step=1`, [po, deputy]), msg);
  await db.query(`insert into delegations(org_id, from_user, to_user, role_name, start_date, end_date) values ($3,$1,$2,'finance', current_date - 1, current_date + 5)`, [mgr, deputy, org]);
  await as(deputy, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step=1`, [po, deputy]);
  // the holder decides for himself (undo first, system)
  await db.query(`update po_approvals set decision='waiting', approver=null where po_id=$1 and step=1`, [po]);
  await as(mgr, `update po_approvals set decision='declined', approver=$2 where po_id=$1 and step=1`, [po, mgr]);
  // a role nobody holds: an admin may stand in, a plain user may not
  await as(boss, `insert into po_approvals(po_id, step, role_name, decision) values ($1,2,'nobody_role','waiting')`, [po]);
  await assert.rejects(as(clerk, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step=2`, [po, clerk]), msg);
  await as(boss, `update po_approvals set decision='approved', approver=$2 where po_id=$1 and step=2`, [po, boss]);
});

test('prices are hidden from a person without the right, everything else stays', async () => {
  const viewer = await user('noprice');
  await as(admin, `select add_member_by_email($1, 'noprice@example.com')`, [org]);
  const po = (await as(admin, `insert into po(project_id,vendor_id,title) values ($1,$2,'priced') returning id`, [p, v])).rows[0].id;
  await as(admin, `insert into po_lines(po_id, item_no, description, qty, unit_price) values ($1,1,'iron',100,30000)`, [po]);
  await as(admin, `insert into po_payment_plan(po_id, description, amount) values ($1,'advance',500)`, [po]);
  const line = async (u) => (await as(u, `select description, qty, unit_price from po_lines_r where po_id=$1`, [po])).rows[0];
  const total = async (u) => (await as(u, `select net_total, plan_total from v_po where id=$1`, [po])).rows[0];
  assert.equal(Number((await line(viewer)).unit_price), 30000);   // default: still visible
  const member = (await one('select id from org_members where user_id=$1 and org_id=$2', [viewer, org])).id;
  await as(admin, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,'procurement.po_line.unit_price.view','deny','test')`, [org, member]);
  const l = await line(viewer);
  assert.equal(l.description, 'iron');
  assert.equal(l.unit_price, null);
  assert.deepEqual(await total(viewer), { net_total: null, plan_total: null });
  assert.equal((await as(viewer, `select amount from v_po_lines where po_id=$1`, [po])).rows[0].amount, null);
  assert.equal((await as(viewer, `select * from po_payment_plan where po_id=$1`, [po])).rows.length, 0);
  // the raw table does not give it away either
  await assert.rejects(as(viewer, `select unit_price from po_lines where po_id=$1`, [po]), /permission denied/);
  await assert.rejects(as(viewer, `select * from po_lines where po_id=$1`, [po]), /permission denied/);
  assert.equal((await as(viewer, `select price_po_lines(id) as x from po_lines where po_id=$1`, [po])).rows[0].x, null);
  assert.equal((await as(viewer, `select qty from po_lines where po_id=$1`, [po])).rows.length, 1);
  assert.equal(Number((await total(admin)).net_total), 3000000);
});
