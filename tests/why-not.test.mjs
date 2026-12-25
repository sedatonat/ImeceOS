// "Why can't I do this?" (0136): the reason, who can do it, asking and answering.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { whyLink, modulesOf } = await import('../src/lib/why.ts');
const { APPS } = await import('../src/lib/apps.ts');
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
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), clerk = await user('clerk'), mate = await user('mate');
const KEY = 'acc.assets.manage';
const why = (u, k = KEY) => as(u, 'select why_one($1) r', [k]).then((r) => r[0].r);
const member = async (u) => (await one('select id, org_id from org_members where user_id=$1', [u]));
await db.query(`insert into org_modules(org_id, module, enabled) select org_id, 'acc', true from org_members limit 1 on conflict (org_id, module) do update set enabled = true`);

test('the reason, who can do it and who gives permissions', async () => {
  const r = await why(clerk);
  assert.deepEqual([r.allowed, r.reason, r.asked], [false, 'no_rule', null]);
  assert.ok(r.people.includes('admin@example.com'));
  assert.deepEqual(r.givers, ['admin@example.com']);
  assert.equal(await why(clerk, 'no.such.key'), null);
  const l = await as(clerk, `select * from why_list(array['acc'])`);
  assert.ok(l.length >= 10 && l.every((x) => x.module === 'acc') && l.some((x) => !x.allowed));
});

test('ask once, only an administrator answers, giving opens it for that person only', async () => {
  assert.equal((await as(clerk, 'select permission_ask($1,$2) n', [KEY, 'Year end']))[0].n, 1);
  await assert.rejects(as(clerk, 'select permission_ask($1)', [KEY]), /already asked/);
  await assert.rejects(as(admin, 'select permission_ask($1)', [KEY]), /already open/);
  const open = (await as(admin, 'select permission_requests_open() r'))[0].r;
  assert.deepEqual([open.length, open[0].who, open[0].note], [1, 'clerk@example.com', 'Year end']);
  assert.deepEqual((await as(mate, 'select permission_requests_open() r'))[0].r, []);
  assert.equal((await as(mate, 'select * from permission_requests')).length, 0);
  await assert.rejects(as(clerk, 'select permission_answer($1, true)', [open[0].id]), /not authorized/);
  await assert.rejects(as(clerk, `update permission_requests set status='given'`), /permission denied/);
  await as(admin, 'select permission_answer($1, true, null, $2)', [open[0].id, 'ok']);
  assert.deepEqual([(await why(clerk)).allowed, (await why(clerk)).asked.status, (await why(mate)).allowed], [true, 'given', false]);
  await assert.rejects(as(admin, 'select permission_answer($1, false)', [open[0].id]), /already answered/);
  assert.equal((await one(`select count(*)::int n from notifications where user_id=$1 and event='permission'`, [clerk])).n, 1);
});

test('a separate denial is not hidden behind a "given"; refusing leaves it closed and it can be asked again', async () => {
  const m = await member(mate);
  await db.query(`insert into member_overrides(org_id, member_id, permission, effect, reason) values ($1,$2,$3,'deny','audit')`, [m.org_id, m.id, KEY]);
  assert.deepEqual([(await why(mate)).reason, (await why(mate)).detail], ['denied_to_person', 'audit']);
  await as(mate, 'select permission_ask($1)', [KEY]);
  const id = (await as(admin, 'select permission_requests_open() r'))[0].r[0].id;
  await assert.rejects(as(admin, 'select permission_answer($1, true)', [id]), /stays closed/);
  await as(admin, 'select permission_answer($1, false, null, $2)', [id, 'no']);
  assert.deepEqual([(await why(mate)).asked.status, (await why(mate)).asked.answer], ['refused', 'no']);
  await as(mate, 'select permission_ask($1)', [KEY]);
});

test('the link on a refused action: the permission in the message, otherwise the page', () => {
  assert.equal(whyLink('Yetkiniz yok: Sipariş: değiştir (procurement.po.change)', '/app/orders/1'), '/app/why?p=procurement.po.change');
  assert.equal(whyLink('You are not authorized for this action.', '/app/orders/1'), '/app/why?from=%2Fapp%2Forders%2F1');
  assert.equal(whyLink('The amount must be greater than zero.', '/app/orders/1'), null);
  const known = new Set(['acc', 'anaveri', 'camp', 'completions', 'contracts', 'core', 'design', 'dokuman', 'edoc', 'equipment', 'fabrication', 'financing', 'gorev', 'hr', 'hse', 'it', 'land', 'logistics', 'maliyet', 'payroll', 'procurement', 'property', 'qaqc', 'rapor', 'saha', 'tender', 'ventures', 'warehouse']);
  for (const a of APPS) { const m = modulesOf(a.key); assert.ok(m.length, a.key); for (const x of m) assert.ok(known.has(x), `${a.key} ${x}`); }
});
