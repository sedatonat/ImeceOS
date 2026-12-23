// People centre and people on a work permit (0124): warning on expired training, who is told, who may see it.
import './load.mjs';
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
const admin = await user('admin', 'admin'), hse = await user('hse'), boss = await user('boss');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const emp = async (no, first, o = {}) => (await one(`insert into hr_employees(org_id,reg_no,first_name,last_name,start_date,end_date,user_id,manager_id) values ($1,$2,$3,'Test',$4,$5,$6,$7) returning id`,
  [org, no, first, o.start ?? '2020-01-01', o.end ?? null, o.user ?? null, o.manager ?? null])).id;
const cert = (e, name, days) => db.query(`insert into hr_certificates(org_id,employee_id,name,expires_on) values ($1,$2,$3,current_date+$4::int)`, [org, e, name, days]);
const chief = await emp('1', 'Şef', { user: boss });
const late = await emp('2', 'İlker', { manager: chief }), good = await emp('3', 'Işık'), none = await emp('4', 'Yok'), alone = await emp('5', 'Tek'), gone = await emp('6', 'Eski', { end: '2024-01-01' });
await cert(late, 'İSG temel eğitimi', -10); await cert(alone, 'İSG temel eğitimi', -1);
await cert(good, 'İSG temel eğitimi', -400); await cert(good, 'İSG temel eğitimi', 20); await cert(gone, 'İSG temel eğitimi', -900); await cert(none, 'Kaynakçı sertifikası', -5);
const project = (await one(`insert into projects(job_no,name,org_id) values ('PC','People',$1) returning id`, [org])).id;
const permit = (await one(`insert into work_permits(project_id,number,permit_type,status,org_id) values ($1,'PTW-T-1','hot','draft',$2) returning id`, [project, org])).id;
const add = (uid, e) => as(uid, 'insert into hse_permit_crew(permit_id,employee_id) values ($1,$2) returning training, told', [permit, e]);

test('0124: expired training is saved with a warning and the manager is told once; without a manager Human Resources is', async () => {
  assert.deepEqual((await add(admin, late)).rows, [{ training: 'expired', told: 'manager' }]);
  const n = (await db.query(`select user_id, title, link from notifications where dedupe_key like 'permit-training:%'`)).rows;
  assert.deepEqual(n, [{ user_id: boss, title: 'Safety training expired: İlker Test', link: `/app/site/permits?id=${permit}` }]);
  await as(admin, 'delete from hse_permit_crew where employee_id=$1', [late]);
  await add(admin, late);
  assert.equal((await one(`select count(*)::int n from notifications where user_id=$1`, [boss])).n, 1, 'adding again does not notify again');
  const std = `select org_id, profile_id, 'hr.employees.change' from profile_permissions where permission='hse.hse_permit_crew.change'`;
  await db.query(`insert into profile_permissions(org_id,profile_id,permission) ${std} on conflict do nothing`);
  assert.deepEqual((await add(admin, alone)).rows, [{ training: 'expired', told: 'hr' }]);
  await db.query(`delete from profile_permissions where permission='hr.employees.change'`);
});

test('0124: the newest document counts; no training on record is shown, nobody is told', async () => {
  assert.deepEqual((await add(admin, good)).rows, [{ training: 'valid', told: 'nobody' }]);
  assert.deepEqual((await add(admin, none)).rows, [{ training: 'missing', told: 'nobody' }]);
  await assert.rejects(add(admin, gone), /has left the company/);
  assert.deepEqual((await as(admin, 'select name, training from hse_permit_people($1)', [permit])).rows.map((r) => r.training).sort(), ['expired', 'expired', 'missing', 'valid']);
});

test('0124: search ignores Turkish letters and people who left', async () => {
  const find = async (q) => (await as(admin, 'select name from hse_find_people($1)', [q])).rows.map((r) => r.name);
  assert.deepEqual(await find('ilk'), ['İlker Test']);
  assert.deepEqual(await find('isik'), ['Işık Test']);
  assert.deepEqual(await find('ŞEF'), ['Şef Test']);
  assert.deepEqual([await find('eski'), await find('i')], [[], []]);
});

test('0124: without the permission nobody is seen, found or added', async () => {
  await db.query(`create table _kept as select * from profile_permissions where permission in ('hse.hse_permit_crew.change','hr.employees.view')`);
  await db.query(`delete from profile_permissions where permission in ('hse.hse_permit_crew.change','hr.employees.view')`);
  await assert.rejects(add(hse, good), /row-level security|duplicate/);
  assert.equal((await as(hse, 'select * from hse_permit_crew')).rows.length, 0);
  assert.equal((await as(hse, 'select * from hse_permit_people($1)', [permit])).rows.length, 0);
  assert.equal((await as(hse, `select * from hse_find_people('test')`)).rows.length, 0);
  assert.equal((await as(hse, 'select hr_people_overview() d')).rows[0].d.active, 0);
  await assert.rejects(as(hse, 'select * from hse_training($1)', [late]), /permission denied/);
  await db.query('insert into profile_permissions select * from _kept');
});

test('0124: people centre counts today\'s employees and the newest document only', async () => {
  const d = (await as(admin, 'select hr_people_overview() d')).rows[0].d;
  assert.equal(d.active, 5);
  assert.deepEqual(d.documents, [{ name: 'İSG temel eğitimi', expired: 2, soon: 1 }, { name: 'Kaynakçı sertifikası', expired: 1, soon: 0 }]);
  assert.equal(d.months.length, new Date().getMonth() + 1);
});

test('0124: a closed permit keeps its people', async () => {
  await db.query(`update work_permits set status='closed' where id=$1`, [permit]);
  await assert.rejects(as(admin, 'delete from hse_permit_crew where employee_id=$1', [late]), /closed permit/);
  await db.query('delete from work_permits where id=$1', [permit]);
  assert.equal((await one('select count(*)::int n from hse_permit_crew')).n, 0);
});
