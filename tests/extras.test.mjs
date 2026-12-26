// Reminders, tenders and expense claims.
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
const worker = await user('worker');
const mate = await user('mate');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
for (const n of ['worker', 'mate']) await as(admin, `select add_member_by_email($1, $2)`, [org, `${n}@example.com`]).catch(() => {});

test('a reminder is seen only by its owner and cannot be written for someone else', async () => {
  await as(worker, `insert into core_reminders(record_type, record_id, title, due_date) values ('po', gen_random_uuid(), 'call', core_today())`);
  assert.equal((await as(worker, 'select * from core_reminders')).rows.length, 1);
  assert.equal((await as(mate, 'select * from core_reminders')).rows.length, 0);
  await assert.rejects(as(worker, `insert into core_reminders(record_type, record_id, title, due_date, assignee) values ('po', gen_random_uuid(), 'x', core_today(), $1)`, [mate]), /row-level security/);
});

test('a tender needs a reason when lost and is hidden without the price right', async () => {
  const id = (await as(worker, `insert into crm_tenders(title, client, amount) values ('School','City',100) returning id`)).rows[0].id;
  await assert.rejects(as(worker, `update crm_tenders set stage='lost' where id=$1`, [id]), /check constraint/);
  await as(worker, `update crm_tenders set stage='lost', lost_reason='price' where id=$1`, [id]);
  const member = (await one('select id from org_members where user_id=$1 and org_id=$2', [mate, org])).id;
  assert.equal((await as(mate, 'select * from crm_tenders')).rows.length, 1);
  await as(admin, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,'procurement.po_line.unit_price.view','deny','t')`, [org, member]);
  assert.equal((await as(mate, 'select * from crm_tenders')).rows.length, 0);
});

test('an expense is decided by someone else with the right, and never edited', async () => {
  const id = (await as(worker, `insert into exp_claims(spent_on, description, amount) values (core_today(),'taxi',250) returning id`)).rows[0].id;
  assert.equal((await as(mate, 'select * from exp_claims')).rows.length, 0);
  assert.equal((await as(worker, `update exp_claims set status='approved' where id=$1`, [id])).affectedRows, 0);
  await assert.rejects(as(admin, `update exp_claims set amount=9999 where id=$1`, [id]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(admin, `update exp_claims set status='paid' where id=$1`, [id]), /cannot be set|cannot be performed/);
  await as(admin, `update exp_claims set status='approved' where id=$1`, [id]);
  await as(admin, `update exp_claims set status='paid' where id=$1`, [id]);
  const r = await one('select status, decided_by, paid_at from exp_claims where id=$1', [id]);
  assert.equal(r.status, 'paid'); assert.equal(r.decided_by, admin); assert.ok(r.paid_at);
  // Your own claim: only while nobody else in the company could decide it (0174).
  const own = async () => {
    const { id: mine } = (await as(admin, `insert into exp_claims(spent_on, description, amount) values (core_today(),'own',1) returning id`)).rows[0];
    return (await as(admin, `update exp_claims set status='approved' where id=$1`, [mine])).affectedRows;
  };
  assert.equal(await own(), 1);
  await db.query(`insert into profile_permissions(org_id, profile_id, permission) select org_id, id, 'maliyet.expenses.decide' from access_profiles where org_id = $1 and code = 'standard' on conflict do nothing`, [org]);
  assert.equal(await own(), 0);
});

test('a certificate is seen by its owner and HR, and written only by HR', async () => {
  await db.query(`insert into member_profiles(org_id, member_id, profile_id) select $1, m.id, a.id from org_members m, access_profiles a
    where m.org_id=$1 and m.user_id=$2 and a.org_id=$1 and a.code='hr_staff' on conflict do nothing`, [org, admin]);
  const emp = (await as(admin, `insert into hr_employees(reg_no, first_name, last_name, start_date, user_id) values ('1','W','K',core_today(),$1) returning id`, [worker])).rows[0].id;
  await as(admin, `insert into hr_certificates(employee_id, name, expires_on) values ($1,'Height work',core_today() + 10)`, [emp]);
  assert.equal((await as(worker, 'select * from hr_certificates')).rows.length, 1);
  assert.equal((await as(mate, 'select * from hr_certificates')).rows.length, 0);
  await assert.rejects(as(worker, `insert into hr_certificates(employee_id, name) values ($1,'x')`, [emp]), /row-level security/);
});
