// Task Management card fields and recurring cards (0121).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const all = async (sql, p) => (await db.query(sql, p)).rows;
const one = async (sql, p) => (await all(sql, p))[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), worker = await user('worker'), other = await user('other');
const space = (await as(admin, `insert into tm_spaces(key, name) values ('REC', 'Rec') returning id`))[0].id;
const rule = async (o = {}) => {
  const row = { space_id: space, title: 'Routine', assignee_id: worker, freq: 'daily', weekdays: '1234567', at_time: '08:00', ...o };
  const k = Object.keys(row);
  return (await as(admin, `insert into tm_recurrences(${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')}) returning id`, Object.values(row)))[0].id;
};
const run = async (at) => (await one('select tm_run_recurring($1::timestamptz) v', [at])).v;
const cards = (r) => all('select * from tm_items where recurrence_id=$1 order by start_date', [r]);

test('a rule opens one card a day in Recurring, with fields, checklist and subtasks', async () => {
  const r = await rule({ category: 'Report', time_class: 'B', complexity: 'C', impact: 'A', routine_code: 'R-7', priority: 'lowest', checklist: ['a', 'b'], subtasks: ['s1', 's2'], related_ids: [other], due_days: 2 });
  assert.equal((await run('2030-01-07 07:30+03')).spawned, 0);
  assert.equal((await run('2030-01-07 09:05+03')).spawned, 1);
  assert.equal((await run('2030-01-07 10:05+03')).spawned, 0);
  const [c] = await cards(r);
  assert.deepEqual([c.status, c.category, c.time_class, c.complexity, c.impact, c.routine_code, c.priority], ['RECURRING', 'Report', 'B', 'C', 'A', 'R-7', 'lowest']);
  assert.equal((await one('select (due_date - start_date) n from tm_items where id=$1', [c.id])).n, 2);
  assert.equal((await all('select 1 from tm_checklist where item_id=$1', [c.id])).length, 2);
  assert.deepEqual((await all('select title, type_code from tm_items where parent_id=$1 order by seq', [c.id])).map((x) => `${x.type_code} ${x.title}`), ['SUB s1', 'SUB s2']);
  await db.query('update tm_recurrences set active=false where id=$1', [r]);
});

test('waiting copies return to Recurring, finished ones go to the archive with their subtasks', async () => {
  const r = await rule({ subtasks: ['s'] });
  await run('2030-02-04 09:05+03');
  const [c] = await cards(r);
  await db.query(`update tm_recurrences set active=false where id=$1`, [r]);
  await as(worker, `select tm_move($1,'STD-UNRECUR')`, [c.id]);
  await run('2030-02-04 12:05+03');
  assert.equal((await cards(r))[0].status, 'TODO');
  assert.equal((await run('2030-02-04 18:05+03')).recurring, 1);
  assert.equal((await cards(r))[0].status, 'RECURRING');
  await db.query(`update tm_items set status='DONE', resolution='done', resolved_at=now() where id=$1`, [c.id]);
  assert.equal((await run('2030-02-04 22:05+03')).archived, 0);
  assert.equal((await run('2030-02-04 23:05+03')).archived, 1);
  assert.equal((await cards(r))[0].status, 'ARCHIVED');
  assert.ok((await one('select archived_at from tm_items where parent_id=$1', [c.id])).archived_at);
  await as(admin, `select tm_move($1,'STD-RESTORE')`, [c.id]);
  assert.equal((await one('select archived_at from tm_items where parent_id=$1', [c.id])).archived_at, null);
});

test('yearly and nightly rules; a yearly rule needs its day', async () => {
  const on = async (id, d) => (await one('select tm_recurs_on(r, $2::date) v from tm_recurrences r where id=$1', [id, d])).v;
  const y = await rule({ freq: 'yearly', start_on: '2028-02-29' });
  assert.equal(await on(y, '2029-02-28'), true);
  assert.equal(await on(y, '2029-03-01'), false);
  assert.equal(await on(y, '2027-02-28'), false);
  assert.equal(await on(await rule({ freq: 'nightly', weekdays: '1' }), '2030-01-07'), true);
  await assert.rejects(rule({ freq: 'yearly' }));
  await db.query('update tm_recurrences set active=false');
});

test('finishing a card of an "on completion" rule opens the next one', async () => {
  const r = await rule({ mode: 'on_complete' });
  const id = (await one(`insert into tm_items(space_id, type_code, title, status, recurrence_id) values ($1,'TSK','x','IN_PROGRESS',$2) returning id`, [space, r])).id;
  await db.query(`update tm_items set status='DONE', resolution='done', resolved_at=now() where id=$1`, [id]);
  assert.equal((await cards(r)).filter((c) => c.status === 'RECURRING').length, 1);
});

test('only the people who run the space set up or start rules', async () => {
  const r = await rule();
  await assert.rejects(as(worker, `insert into tm_recurrences(space_id, title) values ($1,'x')`, [space]), /row-level security/);
  await assert.rejects(as(worker, 'select tm_spawn($1)', [r]), /not allowed/);
  await assert.rejects(as(worker, 'select tm_run_recurring()'), /permission denied/);
  assert.match((await as(admin, 'select tm_spawn($1) k', [r]))[0].k, /^REC-/);
  assert.equal((await as(admin, 'select tm_spawn($1) k', [r]))[0].k, null);
});

test('a related person sees a confidential card but cannot change it', async () => {
  const id = (await as(worker, `insert into tm_items(space_id, type_code, title, status, confidential) values ($1,'TSK','secret','TODO',true) returning id`, [space]))[0].id;
  assert.equal((await as(other, 'select 1 from tm_items where id=$1', [id])).length, 0);
  await as(worker, 'update tm_items set related_ids=$2 where id=$1', [id, [other]]);
  assert.equal((await as(other, 'select 1 from tm_items where id=$1', [id])).length, 1);
  await assert.rejects(as(other, `update tm_items set category='x' where id=$1`, [id]), /not allowed/);
});
