// A read-only account sees data but its request transaction cannot write.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
const { id } = await one("insert into auth.users(email) values ('viewer@example.com') returning id");
await db.query(`insert into profiles(id,email,status,role) values ($1,'viewer@example.com','active','admin') on conflict (id) do update set status='active', role='admin'`, [id]);
await db.query('update profiles set read_only = true where id = $1', [id]);

/** One API request as PostgREST runs it: pre-request guard, then the statement, in one transaction. */
async function request(uid, sql) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('begin; set local role authenticated; select public.read_only_guard();');
  try { const r = await db.query(sql); await db.exec('commit'); return r; }
  catch (e) { await db.exec('rollback'); throw e; }
}

test('a read-only account reads but cannot write', async () => {
  assert.equal((await request(id, 'select * from profiles')).rows.length > 0, true);
  await assert.rejects(request(id, "insert into it_tickets(title) values ('x')"), /read-only/);
  await assert.rejects(request(id, `update profiles set read_only = false where id = '${id}'`), /read-only/);
  await assert.rejects(db.query("update auth.users set email = 'other@example.com' where id = $1", [id]), /cannot be changed|does not change|cannot be edited/i);
});

test('other accounts are not affected', async () => {
  const other = (await one("insert into auth.users(email) values ('w@example.com') returning id")).id;
  await db.query(`insert into profiles(id,email,status) values ($1,'w@example.com','active') on conflict (id) do update set status='active'`, [other]);
  await request(other, "insert into it_tickets(title) values ('printer')");
});

test('a GitHub sign-up becomes an active read-only visitor', async () => {
  const g = (await one(`insert into auth.users(email, raw_app_meta_data) values ('gh@example.com', '{"provider":"github"}') returning id`)).id;
  const p = await one('select status, read_only from profiles where id = $1', [g]);
  assert.equal(p.status, 'active');
  assert.equal(p.read_only, true);
  const e = (await one(`insert into auth.users(email) values ('mail@example.com') returning id`)).id;
  assert.equal((await one('select read_only from profiles where id = $1', [e])).read_only, false);
});

test('an anonymous browser becomes a read-only visitor without an e-mail', async () => {
  const a = (await one(`insert into auth.users(email, raw_app_meta_data) values (null, '{"provider":"anonymous"}') returning id`)).id;
  const p = await one('select status, read_only, email from profiles where id = $1', [a]);
  assert.equal(p.status, 'active');
  assert.equal(p.read_only, true);
  assert.match(p.email, /@imeceos\.invalid$/);
});
