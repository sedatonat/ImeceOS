// Funnel, source card, click map and internal usage statistics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function account(email, role, readOnly) {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [email]);
  await db.query(`insert into profiles(id,email,first_name,status,role,read_only) values ($1,$2,'Test','active',$3,$4) on conflict (id) do update set status='active', role=$3, read_only=$4`, [id, email, role, readOnly]);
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
const user = await account('user@example.com', 'user', false);
const viewer = await account('viewer@example.com', 'user', true);
const V = '11111111-1111-4111-8111-111111111111', S = '22222222-2222-4222-8222-222222222222';

test('funnel, source card and click map', async () => {
  await as('anon', null, `select site_visit_record('${V}', '${S}', '/', 'google.com', 'desktop', 'TR')`);
  for (const k of ['scroll_50', 'signup_open', 'signup_open', 'signup_start', 'signup_done', 'bogus'])
    await as('anon', null, `select site_event_record('${V}', '${S}', '/', '${k}')`);
  await as('anon', null, `select site_click_record('${S}', '/', 500, 100, 'desktop', '  Sign   up  ')`);
  const [{ f }] = await as('authenticated', admin, 'select site_funnel(30) f');
  assert.deepEqual([f.home, f.scroll, f.signup_open, f.signup_start, f.signup_done], [1, 1, 1, 1, 1]);   // a step counts once per session
  const [{ s }] = await as('authenticated', admin, 'select site_sources(30) s');
  assert.equal(s[0].name, 'google.com'); assert.equal(s[0].signups, 1);
  const [{ m }] = await as('authenticated', admin, `select site_click_map('/', 30) m`);
  assert.equal(m.total, 1); assert.equal(m.targets[0].name, 'Sign up');
});

test('usage is recorded for staff, not for read-only accounts, and reported to administrators', async () => {
  await as('authenticated', user, `select usage_record('/app/orders', 'procurement', 'view', 0)`);
  await as('authenticated', user, `select usage_record('/app/orders', 'procurement', 'beat', 30)`);
  await as('authenticated', viewer, `select usage_record('/app/orders', 'procurement', 'view', 0)`);
  const [{ r }] = await as('authenticated', admin, 'select usage_report(30) r');
  assert.equal(r.now.users, 1); assert.equal(r.now.views, 1); assert.equal(r.now.seconds, 30);
  assert.equal(r.modules[0].name, 'procurement');
  const [{ p }] = await as('authenticated', admin, 'select usage_people(30) p');
  assert.ok(p.some((x) => x.name === 'user' && x.active_days === 1));
  const log = await one(`select count(*)::int n from audit_log where action = 'usage_people_view'`);
  assert.equal(log.n, 1);
});

test('nobody else reads the statistics or the tables', async () => {
  for (const q of ['usage_report(30)', 'usage_people(30)', 'site_funnel(30)', 'site_sources(30)', `site_click_map('/', 30)`])
    await assert.rejects(as('authenticated', user, `select ${q}`), /Only installation administrators/);
  await assert.rejects(as('anon', null, 'select usage_report(30)'), /permission denied/);
  for (const t of ['usage_events', 'site_events', 'site_clicks']) await assert.rejects(as('authenticated', admin, `select * from ${t}`), /permission denied/);
});
