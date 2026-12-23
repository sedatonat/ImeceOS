// My to-dos (0126): personal lists, repeat, reminder, trash, turning a to-do into a card.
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
const admin = await user('admin', 'admin'), a = await user('ann'), b = await user('bob');
const add = async (o = {}, who = a) => { const r = { title: 'Call the vendor', ...o }, k = Object.keys(r); return (await as(who, `insert into tm_todos(${k}) values (${k.map((_, i) => `$${i + 1}`)}) returning *`, Object.values(r)))[0]; };
const get = (id) => one(`select *, due_date::text as due, my_day::text as day from tm_todos where id=$1`, [id]);

test('only the owner sees to-dos and lists, administrators included', async () => {
  const [l] = await as(a, `insert into tm_todo_lists(name) values ('Site') returning id`);
  const t = await add({ list_id: l.id });
  for (const u of [admin, b]) {
    assert.equal((await as(u, 'select 1 from tm_todos')).length, 0);
    assert.equal((await as(u, 'select 1 from tm_todo_lists')).length, 0);
    assert.equal((await as(u, 'update tm_todos set title=$2 where id=$1 returning id', [t.id, 'x'])).length, 0);
  }
  await assert.rejects(add({ list_id: l.id }, b), /row-level security/);
  await assert.rejects(as(b, `insert into tm_todos(title, owner_id) values ('x', $1)`, [a]), /row-level security/);
});

test('deleting a list or a group keeps what is in it', async () => {
  const [g] = await as(a, `insert into tm_todo_lists(name, kind) values ('Work', 'group') returning id`);
  const [l] = await as(a, `insert into tm_todo_lists(name, group_id) values ('Orders', $1) returning id`, [g.id]);
  await assert.rejects(as(a, `insert into tm_todos(title, list_id) values ('x', $1)`, [g.id]), /row-level security/);
  const t = await add({ list_id: l.id });
  await as(a, 'delete from tm_todo_lists where id=$1', [g.id]);
  assert.equal((await one('select group_id from tm_todo_lists where id=$1', [l.id])).group_id, null);
  await as(a, 'delete from tm_todo_lists where id=$1', [l.id]);
  assert.equal((await get(t.id)).list_id, null);
});

test('finishing closes a to-do and takes it out of My Day; reopening clears the finish time', async () => {
  const t = await add({ my_day: '2030-01-01' });
  await as(a, `update tm_todos set status='done' where id=$1`, [t.id]);
  let r = await get(t.id); assert.ok(r.done_at); assert.equal(r.day, null);
  await as(a, `update tm_todos set status='todo' where id=$1`, [t.id]);
  r = await get(t.id); assert.equal(r.done_at, null);
});

test('a repeating to-do moves its date, reminder and steps on', async () => {
  const t = await add({ due_date: '2040-01-06', repeat: 'weekdays', remind_at: '2040-01-06 09:00+03', steps: JSON.stringify([{ t: 's', d: true }]) }); // Friday
  await as(a, `update tm_todos set status='done' where id=$1`, [t.id]);
  const r = await get(t.id);
  assert.deepEqual([r.status, r.due, r.done_at, r.steps[0].d], ['todo', '2040-01-09', null, false]);
  assert.equal(new Date(r.remind_at).toISOString(), '2040-01-09T06:00:00.000Z');
  const late = await add({ due_date: '2020-01-01', repeat: 'monthly' });
  await as(a, `update tm_todos set status='done' where id=$1`, [late.id]);
  assert.ok((await one(`select due_date >= current_date - 1 ok from tm_todos where id=$1`, [late.id])).ok);
  assert.ok((await get((await add({ repeat: 'daily' })).id)).due);
});

test('reminders notify once; the trash empties after 30 days', async () => {
  const t = await add({ title: 'Ring', remind_at: '2020-01-01' });
  const old = await add({ title: 'Old', deleted_at: '2020-01-01' }), fresh = await add({ title: 'Fresh', deleted_at: new Date().toISOString() });
  await db.query('select tm_run_todos()'); await db.query('select tm_run_todos()');
  assert.equal((await all(`select 1 from notifications where user_id=$1 and title='Reminder: Ring'`, [a])).length, 1);
  assert.equal(await get(old.id), undefined); assert.ok(await get(fresh.id));
  await as(a, `update tm_todos set remind_at='2020-01-02' where id=$1`, [t.id]); await db.query('select tm_run_todos()');
  assert.equal((await all(`select 1 from notifications where title='Reminder: Ring'`)).length, 2);
});

test('a to-do becomes a card with its note, date and steps', async () => {
  const [s] = await as(admin, `insert into tm_spaces(key, name) values ('TOD', 'Todo') returning id`);
  await as(admin, `insert into tm_space_members(space_id, user_id, role) values ($1,$2,'member')`, [s.id, a]);
  const [l] = await as(a, `insert into tm_todo_lists(name) values ('Cards') returning id`);
  const t = await add({ title: 'Order pumps', note: 'n', due_date: '2030-02-01', important: true, list_id: l.id, steps: JSON.stringify([{ t: 'one', d: true }, { t: 'two', d: false }]) });
  const [{ k }] = await as(a, 'select tm_todo_to_card($1,$2) k', [t.id, s.id]);
  const c = await one('select *, due_date::text as due from tm_items where key=$1', [k]);
  assert.deepEqual([c.title, c.description, c.due, c.assignee_id, c.priority], ['Order pumps', 'n', '2030-02-01', a, 'high']);
  assert.deepEqual((await all('select text, done from tm_checklist where item_id=$1 order by sort', [c.id])).map((x) => [x.text, x.done]), [['one', true], ['two', false]]);
  assert.equal((await one('select list_id from tm_item_marks where item_id=$1 and user_id=$2', [c.id, a])).list_id, l.id);
  assert.ok((await get(t.id)).deleted_at);
  await assert.rejects(as(b, 'select tm_todo_to_card($1,$2)', [t.id, s.id]), /Not found/);
  assert.equal((await as(admin, 'select 1 from tm_item_marks')).length, 0);
});
