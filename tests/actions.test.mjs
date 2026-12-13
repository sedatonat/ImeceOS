// Named actions are enforced by the database; the standard profile keeps normal work open.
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
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const buyerM = (await one('select id from org_members where user_id=$1', [buyer])).id;
const p = (await as(buyer, `insert into projects(job_no,name) values ('A1','A') returning id`)).rows[0].id;
const v = (await as(buyer, `insert into vendors(name) values ('V') returning id`)).rows[0].id;
const newPo = () => as(buyer, `insert into po(project_id,vendor_id,title) values ($1,$2,'t') returning id`, [p, v]);
const deny = (perm) => as(admin, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,$3,'deny','test')`, [org, buyerM, perm]);

test('a removed action is refused by the database, others keep working', async () => {
  const po = (await newPo()).rows[0].id;
  await deny('procurement.po.create');
  await assert.rejects(newPo(), /not authorised: Sipariş \(PO\): oluştur/);
  await as(buyer, `update po set title='x' where id=$1`, [po]);
  await deny('procurement.po.change');
  await assert.rejects(as(buyer, "update po set title='y' where id=$1", [po]), /not authorised/);
});

test('switching a module off stops writes in it', async () => {
  await as(admin, `update org_modules set enabled=false where org_id=$1 and module='hse'`, [org]);
  await assert.rejects(as(buyer, `insert into hse_events(project_id,number,event_type,description) values ($1,'H1','near_miss','x')`, [p]), /not authorised/);
});

test('open work is counted by record and status, only for who may see it', async () => {
  await assert.rejects(as(buyer, 'select * from work_overview()'), /not allowed/);
  const rows = (await as(admin, 'select * from work_overview()')).rows;
  const po = rows.find((r) => r.record_type === 'po');
  assert.ok(po && Number(po.n) >= 1);
  assert.ok((await one(`select count(*)::int n from work_events where record_type='po' and event='status'`)).n >= 1);
});

test('"what can this person do" answers in one call', async () => {
  const rows = (await as(admin, 'select * from explain_all($1,$2)', [org, buyer])).rows;
  assert.equal(rows.find((r) => r.key === 'procurement.po.create').reason, 'denied_to_person');
  assert.equal(rows.find((r) => r.key === 'procurement.rfq.change').allowed, true);
  assert.equal(rows.find((r) => r.key === 'core.users.manage').allowed, false);
});
