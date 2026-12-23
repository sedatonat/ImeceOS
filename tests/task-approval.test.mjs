// Task Management approval chain: who may move, approve, take back and edit a card (0119).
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
const [worker, chief, manager, other, boss1, boss2, member] = [await user('worker'), await user('chief'), await user('manager'), await user('other'), await user('boss1'), await user('boss2'), await user('member')];
const space = (await as(admin, `insert into tm_spaces(key, name) values ('TST', 'Test') returning id`)).rows[0].id;
for (const [u, r] of [[chief, 'pre_approver'], [manager, 'approver'], [member, 'member']]) await as(admin, 'insert into tm_space_members(space_id, user_id, role) values ($1,$2,$3)', [space, u, r]);
const card = async (sp = space, who = worker) => (await as(who, `insert into tm_items(space_id, type_code, title, status, assignee_id) values ($1,'TSK','t','TODO',$2) returning id`, [sp, who])).rows[0].id;
const move = async (u, id, tr, note = null) => (await as(u, 'select tm_move($1,$2,$3) v', [id, tr, note])).rows[0].v;
const status = async (id) => (await one('select status from tm_items where id=$1', [id])).status;
const refused = (p, re = /not allowed|no longer open/) => assert.rejects(p, re);

test('the full chain: worker, chief, manager, archive', async () => {
  const id = await card();
  assert.deepEqual((await move(worker, id, 'STD-SEND1')).notify, [chief]);
  await refused(move(worker, id, 'STD-FORWARD'));
  assert.deepEqual((await move(chief, id, 'STD-FORWARD')).notify, [manager]);
  await refused(move(chief, id, 'STD-APPROVE'));
  await move(manager, id, 'STD-APPROVE');
  const r = await one('select status, resolution, resolved_at from tm_items where id=$1', [id]);
  assert.equal(r.status, 'DONE'); assert.equal(r.resolution, 'done'); assert.ok(r.resolved_at);
  await refused(move(worker, id, 'STD-REOPEN', 'x'));
  await move(manager, id, 'STD-ARCHIVE');
  assert.equal(await status(id), 'ARCHIVED');
});

test('the sender takes the card back only until the chief sends it on', async () => {
  const id = await card();
  await move(worker, id, 'STD-SEND1');
  await refused(move(other, id, 'STD-PULL'));
  await move(worker, id, 'STD-PULL');
  assert.equal(await status(id), 'TODO');
  await move(worker, id, 'STD-SEND1');
  await move(chief, id, 'STD-FORWARD');
  await refused(move(worker, id, 'STD-PULL'));
  await refused(move(worker, id, 'STD-REJECT2', 'x'));
  await refused(move(worker, id, 'STD-CANCEL', 'x'));
  assert.equal(await status(id), 'APPROVAL_MANAGER');
});

test('a rejection needs a reason and the manager can return the card to the chief', async () => {
  const id = await card();
  await move(worker, id, 'STD-SEND1'); await move(chief, id, 'STD-FORWARD');
  await refused(move(manager, id, 'STD-REJECT2'), /reason/);
  assert.deepEqual((await move(manager, id, 'STD-BACK', 'price')).notify, [chief]);
  await move(chief, id, 'STD-REJECT1', 'missing');
  assert.equal(await status(id), 'TODO');
  assert.equal((await one(`select count(*)::int n from tm_approvals where item_id=$1 and decision='pending'`, [id])).n, 0);
});

test('in approval the content is locked for the sender', async () => {
  const id = await card();
  await as(worker, `update tm_items set title='before' where id=$1`, [id]);
  await move(worker, id, 'STD-SEND1');
  await refused(as(worker, `update tm_items set title='after' where id=$1`, [id]), /locked/);
  await refused(as(worker, `insert into tm_checklist(item_id, text) values ($1,'x')`, [id]), /row-level security/);
  await as(worker, `insert into tm_comments(item_id, body) values ($1,'note')`, [id]);
  await as(chief, `update tm_items set title='chief' where id=$1`, [id]);
});

test('no shortcut around the workflow', async () => {
  const id = await card();
  await refused(as(worker, `update tm_items set status='DONE' where id=$1`, [id]), /workflow buttons/);
  await refused(as(manager, `update tm_items set status='DONE' where id=$1`, [id]), /workflow buttons/);
  await refused(as(worker, `insert into tm_items(space_id, type_code, title, status) values ($1,'TSK','t','DONE')`, [space]), /beginning/);
  await refused(as(worker, `insert into tm_approvals(item_id, step, label, approver_id, decision) values ($1,1,'x',$2,'approved')`, [id, worker]), /row-level security/);
  await refused(as(worker, `insert into tm_space_members(space_id, user_id, role) values ($1,$2,'approver')`, [space, worker]), /row-level security/);
  assert.equal((await as(worker, `update tm_spaces set lead_id=$2 where id=$1`, [space, worker])).affectedRows, 0);
});

test('a person without a role acts only on their own cards', async () => {
  const id = await card();
  await refused(move(other, id, 'STD-START'));
  await refused(as(other, `update tm_items set title='x' where id=$1`, [id]), /not allowed/);
  await move(member, id, 'STD-START');
  const rows = (await as(other, 'select * from tm_moves($1)', [id])).rows;
  assert.ok(rows.length && rows.every((r) => r.blocked));
});

test('nobody approves what they sent', async () => {
  const id = await card(space, manager);
  await move(manager, id, 'STD-SEND1'); await move(chief, id, 'STD-FORWARD');
  await refused(move(manager, id, 'STD-APPROVE'));
  await move(admin, id, 'STD-APPROVE');
});

test('without chosen approvers the card follows the management line', async () => {
  const org = (await one('select org_id from tm_spaces where id=$1', [space])).org_id;
  const emp = async (u, no, m) => (await one(`insert into hr_employees(org_id, user_id, reg_no, first_name, last_name, start_date, manager_id) values ($1,$2,$3,'A','B','2024-01-01',$4) returning id`, [org, u, no, m])).id;
  const b2 = await emp(boss2, 'E1', null), b1 = await emp(boss1, 'E2', b2);
  await emp(worker, 'E3', b1);
  const sp = (await as(admin, `insert into tm_spaces(key, name) values ('LINE', 'Line') returning id`)).rows[0].id;
  const id = await card(sp);
  assert.deepEqual((await move(worker, id, 'STD-SEND1')).notify, [boss1]);
  assert.deepEqual((await move(boss1, id, 'STD-FORWARD')).notify, [boss2]);
  await refused(move(boss1, id, 'STD-APPROVE'));
  await move(boss2, id, 'STD-APPROVE');
  assert.equal(await status(id), 'DONE');
});

test('a deputy decides while the approver is away', async () => {
  await db.query(`insert into delegations(from_user, to_user, start_date, end_date) values ($1,$2,current_date - 1,current_date + 2)`, [chief, other]);
  const id = await card();
  assert.ok((await move(worker, id, 'STD-SEND1')).notify.includes(other));
  await move(other, id, 'STD-FORWARD');
  assert.equal(await status(id), 'APPROVAL_MANAGER');
});
