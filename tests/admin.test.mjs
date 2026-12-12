// The functions behind the organisation screen.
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

const boss = await user('boss', 'admin');
const other = await user('other');
await db.query('delete from org_members where user_id = $1', [other]);
const orgA = (await one('select org_id from org_members where user_id = $1', [boss])).org_id;

test('only the installation admin opens an organisation; it starts with every module on', async () => {
  await assert.rejects(as(other, `select create_organization_for('X','other@example.com')`), /not allowed/);
  const orgB = (await as(boss, `select create_organization_for('B Co','OTHER@example.com') v`)).rows[0].v;
  assert.equal((await as(other, 'select current_org() v')).rows[0].v, orgB);
  assert.equal((await one('select count(*)::int n from org_modules where org_id=$1 and enabled', [orgB])).n, (await one("select count(*)::int n from modules where code <> 'core'")).n);
  assert.equal((await as(other, 'select * from organizations')).rows.length, 1);
});

test('people are added by e-mail only by who may manage users', async () => {
  const p = await user('newbie');          // two organisations now: joins none by itself
  await assert.rejects(as(other, 'select add_member_by_email($1,$2)', [orgA, 'newbie@example.com']), /not allowed/);
  await assert.rejects(as(boss, `select add_member_by_email($1,'nobody@example.com')`, [orgA]), /no approved account/);
  await as(boss, `select add_member_by_email($1,'newbie@example.com')`, [orgA]);
  assert.equal((await as(p, 'select current_org() v')).rows[0].v, orgA);
});
