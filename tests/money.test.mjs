// Money approval is enforced by the database.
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
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const p = (await as(clerk, `insert into projects(job_no,name) values ('A1','A') returning id`)).rows[0].id;
const v = (await as(clerk, `insert into vendors(name) values ('V') returning id`)).rows[0].id;
const po = (await as(clerk, `insert into po(project_id,vendor_id,title) values ($1,$2,'t') returning id`, [p, v])).rows[0].id;
const inv = (await as(clerk, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date) values ($1,$2,$3,'F1',core_today()) returning id`, [po, v, p])).rows[0].id;
await as(clerk, `insert into invoice_lines(invoice_id,qty,unit_price) values ($1,1,10)`, [inv]);

test('a standard member cannot approve; an approver can; the approved record is locked', async () => {
  await assert.rejects(as(clerk, `update invoices set status='approved' where id=$1`, [inv]), /not authorised/);
  await as(admin, `update invoices set status='approved' where id=$1`, [inv]);
  await assert.rejects(as(clerk, `update invoice_lines set unit_price=99 where invoice_id=$1`, [inv]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(admin, `update invoices set net_amount=1 where id=$1`, [inv]), /cannot be changed|does not change|cannot be edited/i);
  await as(admin, `update invoices set status='paid', paid_date=core_today() where id=$1`, [inv]);
});

test('the preparer cannot approve their own progress payment', async () => {
  const h = (await as(admin, `insert into hakedis(po_id,period_no,period_end) values ($1,1,core_today()) returning id`, [po])).rows[0].id;
  // As soon as somebody else could (0174: while nobody else in the company holds the right, the preparer may).
  const second = await user('second');
  await db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id = m.org_id and a.code = 'finance_approver' where m.user_id = $1`, [second]);
  await assert.rejects(as(admin, `update hakedis set status='approved' where id=$1`, [h]), /person who prepared/);
});

test('a new organisation also gets the finance approval profile', async () => {
  const o2 = (await as(admin, `select create_organization('Second', $1) id`, [clerk])).rows[0].id;
  const n = (await one(`select count(*)::int n from profile_permissions pp join access_profiles a on a.id=pp.profile_id
    where a.org_id=$1 and a.code in ('finance_approver','org_admin') and pp.permission like 'maliyet.%.decide'`, [o2])).n;
  assert.equal(n, 6);
  assert.ok(org);
});
