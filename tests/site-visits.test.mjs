// Site visit counter: anyone may add a view, only installation administrators read the report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];

async function account(email, role, readOnly) {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [email]);
  await db.query(`insert into profiles(id,email,status,role,read_only) values ($1,$2,'active',$3,$4) on conflict (id) do update set status='active', role=$3, read_only=$4`, [id, email, role, readOnly]);
  return id;
}
async function as(dbRole, uid, sql) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);
  await db.exec(`begin; set local role ${dbRole};`);
  try { const r = await db.query(sql); await db.exec('commit'); return r.rows; }
  catch (e) { await db.exec('rollback'); throw e; }
}

const admin = await account('admin@example.com', 'admin', false);
await db.query('insert into installation_admins(user_id) values ($1) on conflict do nothing', [admin]);
const viewer = await account('viewer@example.com', 'admin', true);
const user = await account('user@example.com', 'user', false);
const V = '11111111-1111-4111-8111-111111111111', S = '22222222-2222-4222-8222-222222222222';
const record = (path, source = '') => as('anon', null, `select site_visit_record('${V}', '${S}', '${path}', '${source}', 'mobile', 'TR')`);

test('views are recorded and summarised', async () => {
  await record('/', 'google.com');
  await record('/app?x=1');
  await record('not-a-path');
  const [{ r }] = await as('authenticated', admin, 'select site_report(30) r');
  assert.equal(r.now.sessions, 1);
  assert.equal(r.now.visitors, 1);
  assert.equal(r.now.views, 2);
  assert.equal(r.now.guest_accounts, 1);
  assert.deepEqual(r.sources, [{ name: 'google.com', n: 1 }]);
  assert.deepEqual(r.flow, [{ first: '/', second: '/app', n: 1 }]);
  assert.equal(r.daily.length, 30);
  const [{ l }] = await as('authenticated', admin, 'select site_live() l');
  assert.equal(l.online, 1);
  assert.equal(l.events.length, 2);
});

test('nobody else reads the report or the table', async () => {
  for (const id of [viewer, user]) {
    await assert.rejects(as('authenticated', id, 'select site_report(30)'), /Only installation administrators/);
    await assert.rejects(as('authenticated', id, 'select site_live()'), /Only installation administrators/);
  }
  await assert.rejects(as('anon', null, 'select site_report(30)'), /permission denied/);
  await assert.rejects(as('authenticated', admin, 'select * from site_visits'), /permission denied/);
  await assert.rejects(as('authenticated', viewer, 'select site_totals(now(), now())'), /permission denied/);
});
