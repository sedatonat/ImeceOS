// Personnel files and IT: closed by default, opened by named permissions.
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
const hr = await user('hr');
const worker = await user('worker');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const give = async (uid, code) => as(admin, `insert into member_profiles(org_id,member_id,profile_id)
  select $1, m.id, p.id from org_members m, access_profiles p where m.org_id=$1 and m.user_id=$2 and p.org_id=$1 and p.code=$3`, [org, uid, code]);
await give(hr, 'hr_staff');

const emp = (await as(hr, `insert into hr_employees(reg_no,first_name,last_name,start_date,user_id) values ('1','Ali','Veli','2026-01-05',$1) returning id`, [worker])).rows[0].id;
const hrEmp = (await as(hr, `insert into hr_employees(reg_no,first_name,last_name,start_date,user_id) values ('2','Can','Su','2026-01-05',$1) returning id`, [hr])).rows[0].id;

test('personnel files are closed to ordinary members; the admin sees them but cannot write', async () => {
  const other = await user('other');
  assert.equal((await as(other, 'select * from hr_employees')).rows.length, 0);
  assert.equal((await as(admin, 'select * from hr_employees')).rows.length, 2);
  await assert.rejects(as(admin, `insert into hr_employees(reg_no,first_name,last_name,start_date) values ('8','a','b','2026-01-01')`), /row-level security/);
  assert.equal((await as(worker, 'select * from hr_employees')).rows.length, 1, 'own file');
  await assert.rejects(as(other, `insert into hr_employees(reg_no,first_name,last_name,start_date) values ('9','a','b','2026-01-01')`), /row-level security/);
});

test('people ask for their own leave and cannot decide it themselves', async () => {
  const leave = (await as(worker, `insert into hr_leaves(employee_id,start_date,end_date,days) values ($1,'2026-12-14','2026-12-15',2) returning id`, [emp])).rows[0].id;
  assert.equal((await as(worker, `update hr_leaves set status='approved' where id=$1`, [leave])).affectedRows, 0);
  await assert.rejects(as(worker, `insert into hr_leaves(employee_id,start_date,end_date,days,status) values ($1,'2026-12-20','2026-12-20',1,'approved')`, [emp]), /row-level security/);
  assert.equal((await as(hr, `update hr_leaves set status='approved' where id=$1`, [leave])).affectedRows, 1);
  const own = (await as(hr, `insert into hr_leaves(employee_id,start_date,end_date,days) values ($1,'2026-12-21','2026-12-21',1) returning id`, [hrEmp])).rows[0].id;
  assert.equal((await as(hr, `update hr_leaves set status='approved' where id=$1`, [own])).affectedRows, 0);
});

test('anyone opens a help request and sees only their own; assets are for IT', async () => {
  await as(worker, `insert into it_tickets(title) values ('printer')`);
  assert.equal((await as(worker, 'select * from it_tickets')).rows.length, 1);
  assert.equal((await as(hr, 'select * from it_tickets')).rows.length, 0);
  await assert.rejects(as(worker, `insert into it_assets(tag) values ('L-1')`), /row-level security/);
  const tech = await user('tech');
  await give(tech, 'it_staff');
  await as(tech, `insert into it_assets(tag) values ('L-1')`);
  assert.equal((await as(tech, 'select * from it_tickets')).rows.length, 1);
});
