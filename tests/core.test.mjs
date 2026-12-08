// Organisation wall and permission rules, exercised as a signed-in user would (RLS on).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];

async function user(name) {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status) values ($1, $2, 'active') on conflict (id) do update set status = 'active'`, [id, `${name}@example.com`]);
  return id;
}
// Run statements as a signed-in user.
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const can = async (uid, org, key, unit = null, project = null) => (await as(uid, 'select has_perm($1,$2,$3,$4) v', [org, key, unit, project])).rows[0].v;
const blocked = (uid, sql, params) => assert.rejects(as(uid, sql, params), /row-level security|permission denied|not allowed|guest|admin|another organisation|inside itself/);

await db.exec('alter table org_members disable trigger org_members_standard');   // these tests start from no rules
const installer = await user('installer');   // joins the sample organisation only
await db.query('insert into installation_admins(user_id) values ($1)', [installer]);
const [adminA, adminB, buyer, delegate, guest] = [await user('admin_a'), await user('admin_b'), await user('buyer'), await user('delegate'), await user('guest')];
const orgA = (await as(installer, `select create_organization('Sample EPC', $1) v`, [adminA])).rows[0].v;
const orgB = (await as(installer, `select create_organization('Sample Small Co', $1) v`, [adminB])).rows[0].v;

const member = async (org, uid, kind = 'member') => (await as(org === orgA ? adminA : adminB, 'insert into org_members(org_id,user_id,kind) values ($1,$2,$3) returning id', [org, uid, kind])).rows[0].id;
const unit = async (name, parent = null) => (await as(adminA, 'insert into org_units(org_id,parent_id,name) values ($1,$2,$3) returning id', [orgA, parent, name])).rows[0].id;
const project = async (job, unitId) => (await one(`insert into projects(job_no,name,org_id,unit_id) values ($1,$1,$2,$3) returning id`, [job, orgA, unitId])).id;

const company = await unit('Company');
const energy = await unit('Energy', company);
const other = await unit('Other');
const metro = await project('METRO', energy);
const tower = await project('TOWER', other);

const buyerM = await member(orgA, buyer);
const delegateM = await member(orgA, delegate);
const guestM = await member(orgA, guest, 'guest');
await as(adminA, `insert into org_modules(org_id,module) values ($1,'procurement')`, [orgA]);
const buyerP = (await as(adminA, `insert into access_profiles(org_id,code,name) values ($1,'buyer','Buyer') returning id`, [orgA])).rows[0].id;
for (const k of ['procurement.mr.create', 'procurement.po_line.unit_price.view'])
  await as(adminA, 'insert into profile_permissions(org_id,profile_id,permission) values ($1,$2,$3)', [orgA, buyerP, k]);
const assign = (by, m, p, u = null, pr = null) => as(by, 'insert into member_profiles(org_id,member_id,profile_id,unit_id,project_id) values ($1,$2,$3,$4,$5)', [orgA, m, p, u, pr]);
const override = (by, m, key, effect, extra = {}) => as(by, 'insert into member_overrides(org_id,member_id,permission,effect,reason,expires_on) values ($1,$2,$3,$4,$5,$6)', [orgA, m, key, effect, 'test', extra.expires ?? null]);

test('one organisation cannot see or change another', async () => {
  for (const t of ['organizations', 'org_units', 'org_members', 'org_modules', 'access_profiles', 'profile_permissions', 'member_profiles', 'work_events']) {
    const col = t === 'organizations' ? 'id' : 'org_id';
    assert.equal((await as(adminB, `select * from ${t} where ${col} = $1`, [orgA])).rows.length, 0, t);
  }
  await blocked(adminB, `insert into org_units(org_id,name) values ($1,'x')`, [orgA]);
  await blocked(adminB, 'insert into org_members(org_id,user_id) values ($1,$2)', [orgA, adminB]);
  assert.equal((await as(adminB, `update organizations set name = 'hacked' where id = $1`, [orgA])).affectedRows, 0);
  assert.equal(await can(adminB, orgA, 'core.access.manage'), false);
});

test('installation admin opens organisations but sees no business data', async () => {
  assert.equal((await as(installer, 'select * from organizations where id in ($1,$2)', [orgA, orgB])).rows.length, 2);
  assert.equal((await as(installer, 'select * from org_members where org_id in ($1,$2)', [orgA, orgB])).rows.length, 0);
  await blocked(adminA, `select create_organization('x', $1)`, [adminA]);
});

test('no rule means no access; a scoped profile works only inside its scope', async () => {
  assert.equal(await can(buyer, orgA, 'procurement.mr.create'), false);
  await assign(adminA, buyerM, buyerP, company);
  assert.equal(await can(buyer, orgA, 'procurement.mr.create'), false, 'no scope asked');
  assert.equal(await can(buyer, orgA, 'procurement.mr.create', energy), true, 'child unit');
  assert.equal(await can(buyer, orgA, 'procurement.mr.create', null, metro), true, 'project under unit');
  assert.equal(await can(buyer, orgA, 'procurement.mr.create', null, tower), false);
});

test('removal beats grant beats profile; expired overrides are ignored; reason is explained', async () => {
  const key = 'procurement.po_line.unit_price.view';
  await override(adminA, buyerM, key, 'grant');
  assert.equal(await can(buyer, orgA, key), true);
  await override(adminA, buyerM, key, 'deny');
  assert.equal(await can(buyer, orgA, key, null, metro), false);
  const why = (await as(buyer, 'select * from explain_permission($1,$2)', [orgA, key])).rows[0];
  assert.deepEqual([why.allowed, why.reason, why.detail], [false, 'denied_to_person', 'test']);
  await override(adminA, buyerM, 'procurement.po.approve', 'grant', { expires: '2000-01-01' });
  assert.equal(await can(buyer, orgA, 'procurement.po.approve'), false);
  await blocked(buyer, 'select * from explain_permission($1,$2,$3)', [orgA, key, adminA]);
});

test('a switched-off module closes its permissions', async () => {
  await as(adminA, `update org_modules set enabled = false where org_id = $1`, [orgA]);
  assert.equal(await can(buyer, orgA, 'procurement.mr.create', energy), false);
  await as(adminA, `update org_modules set enabled = true where org_id = $1`, [orgA]);
});

test('ordinary users and delegates cannot raise their own access', async () => {
  await blocked(buyer, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,'core.access.manage','grant','me')`, [orgA, buyerM]);
  await override(adminA, delegateM, 'core.access.manage', 'grant');
  const adminProfile = (await one(`select id from access_profiles where org_id = $1 and code = 'org_admin'`, [orgA])).id;
  await blocked(delegate, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,'procurement.po.approve','grant','me')`, [orgA, delegateM]);
  await blocked(delegate, 'insert into member_profiles(org_id,member_id,profile_id) values ($1,$2,$3)', [orgA, buyerM, adminProfile]);
  await blocked(delegate, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,'core.users.manage','grant','x')`, [orgA, buyerM]);
  await assign(delegate, guestM, buyerP, null, metro);
});

test('an organisation keeps at least one admin', async () => {
  await blocked(adminA, `delete from member_profiles where org_id = $1 and profile_id in (select id from access_profiles where code = 'org_admin')`, [orgA]);
});

test('a guest only reaches the project they were given', async () => {
  assert.equal(await can(guest, orgA, 'procurement.mr.create', null, metro), true);
  assert.equal(await can(guest, orgA, 'procurement.mr.create', null, tower), false);
  await blocked(adminA, 'insert into member_profiles(org_id,member_id,profile_id) values ($1,$2,$3)', [orgA, guestM, buyerP]);
});

test('unit tree cannot loop, history is append-only, suspended account loses access', async () => {
  await blocked(adminA, 'update org_units set parent_id = $1 where id = $2', [energy, company]);
  assert.ok((await as(adminA, 'select * from work_events where org_id = $1', [orgA])).rows.length > 0);
  await blocked(adminA, 'delete from work_events where org_id = $1', [orgA]);
  await db.query(`update profiles set status = 'suspended' where id = $1`, [buyer]);
  assert.equal(await can(buyer, orgA, 'procurement.mr.create', energy), false);
});

test('a user manager cannot take over another member row', async () => {
  await override(adminA, delegateM, 'core.users.manage', 'grant');
  await blocked(delegate, 'update org_members set user_id = $1 where id = $2', [delegate, buyerM]);
});

test('an admin cannot be locked out by a personal removal', async () => {
  const m = (await one('select id from org_members where org_id = $1 and user_id = $2', [orgA, adminA])).id;
  await override(adminA, m, 'core.access.manage', 'deny');
  assert.equal(await can(adminA, orgA, 'core.access.manage'), true);
});

test('a member with organisation-wide access cannot silently become a guest', async () => {
  await blocked(adminA, `update org_members set kind = 'guest' where id = $1`, [buyerM]);
});

test('a project cannot be pulled into another organisation or unit without the right', async () => {
  await db.query(`select set_config('test.uid', $1, false)`, [adminB]);
  await assert.rejects(db.query('update projects set org_id = $1, unit_id = null where id = $2', [orgB, metro]), /not allowed|another organisation/);
  await db.query(`select set_config('test.uid', '', false)`);
});
