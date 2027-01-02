// Papers of the suppliers and who decides in purchasing (0159): the warning follows the life of a paper, only the newest one counts,
// and agreements, deviations and qualification are decided by the person who runs purchasing.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { warnOn, newestDocs } = await import('../src/lib/vendor-docs.ts');
const db = await freshDb();
const rows = async (sql, p) => (await db.query(sql, p)).rows, one = async (sql, p) => (await rows(sql, p))[0];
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
const admin = await user('admin', 'admin'), buyer = await user('buyer'), head = await user('head');
const org = (await one('select id from organizations')).id;
await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = any($1)) and profile_id in (select id from access_profiles where code <> 'standard')`, [[buyer, head]]);
await db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id = m.org_id and a.code = 'purchasing_lead' where m.user_id = $1`, [head]);
const [{ id: site }] = await as(admin, `insert into projects(job_no,name) values ('A1','One') returning id`), [{ id: other }] = await as(admin, `insert into projects(job_no,name) values ('A2','Two') returning id`);
const [{ id: firm }] = await as(admin, `insert into vendors(name) values ('Concrete Co') returning id`);
const rights = async (code) => (await rows(`select x.permission p from profile_permissions x join access_profiles a on a.id = x.profile_id where a.org_id = $1 and a.code = $2 and x.permission like 'procurement.%' order by 1`, [org, code])).map((r) => r.p);

test('the warning comes with the last quarter of the life of a paper, seven days before at the latest and thirty at the earliest', async () => {
  const cases = [['2026-12-01', '2026-12-31', '2026-12-24'], ['2026-01-01', '2026-12-31', '2026-12-01'], ['2026-10-01', '2026-12-10', '2026-11-23'], ['2026-12-20', '2026-12-31', '2026-12-24'], [null, '2026-12-31', '2026-12-01']];
  for (const [signed, until, day] of cases) {
    assert.equal(warnOn({ signed_on: signed, valid_until: until }), day);
    assert.equal((await one('select vendor_doc_warn_on($1, $2)::text d', [signed, until])).d, day);
  }
  assert.equal(warnOn({ signed_on: '2026-01-01', valid_until: null }), null);
});

test('a new paper replaces the old one of the same kind and scope; an earlier one no longer warns', async () => {
  const add = (kind, from, to, project = null) => as(admin, `insert into vendor_documents(vendor_id,kind,scope,project_id,signed_on,valid_until) values ($1,$2,$3,$4,core_today()+$5::int,core_today()+$6::int)`, [firm, kind, project ? 'project' : 'company', project, from, to]);
  await add('sgk_clearance', -62, -32); await add('sgk_clearance', -32, -2); await add('sgk_clearance', -4, 26); await add('insurance', -340, 25); await add('insurance', -10, 355, site); await add('nda', -900, -10);
  const now = await as(buyer, `select kind, scope, valid_until - core_today() as days, warn_on <= core_today() as warns, vendor_name from v_vendor_docs_now order by kind, scope`);
  assert.deepEqual(now.map((r) => [r.kind, r.scope, Number(r.days), r.warns]), [['insurance', 'company', 25, true], ['insurance', 'project', 355, false], ['nda', 'company', -10, true], ['sgk_clearance', 'company', 26, false]]);
  assert.equal(now[0].vendor_name, 'Concrete Co');
  const all = (await rows('select kind, scope, project_id, rfq_id, signed_on::text, valid_until::text, created_at from vendor_documents')), split = newestDocs(all);
  assert.deepEqual(split.now.map((d) => `${d.kind} ${d.scope}`), ['nda company', 'insurance company', 'sgk_clearance company', 'insurance project']); // what ends first comes first
  assert.deepEqual(split.earlier.map((d) => d.kind), ['sgk_clearance', 'sgk_clearance']);
  assert.deepEqual(newestDocs([{ kind: 'nda', valid_until: '2026-01-01' }, { kind: 'nda', valid_until: null }]).now, [{ kind: 'nda', valid_until: null }], 'an open-ended paper counts longest');
});

test('members ask, the person who runs purchasing decides', async () => {
  const lead = ['procurement.auctions.give_up', 'procurement.auctions.start', 'procurement.ba.decide', 'procurement.ba.view_confidential', 'procurement.ba_requests.decide', 'procurement.deviations.approve', 'procurement.po_reserves.attach', 'procurement.prequal.decide', 'procurement.quote_policy.change'];
  assert.deepEqual(await rights('purchasing_lead'), lead);
  assert.deepEqual((await rights('standard')).filter((p) => ['procurement.ba.decide', 'procurement.ba_requests.decide', 'procurement.prequal.decide'].includes(p)), []);
  const [{ id: ba }] = await as(buyer, `insert into ba(project_id, vendor_id, title) values ($1, $2, 'Ready-mix concrete') returning id`, [site, firm]);
  await as(buyer, `update ba set status = 'waiting' where id = $1`, [ba]);
  await assert.rejects(as(buyer, `update ba set status = 'approved' where id = $1`, [ba]), /right|permission/i);
  await as(head, `update ba set status = 'approved' where id = $1`, [ba]);
  assert.equal((await one('select status from ba where id = $1', [ba])).status, 'approved');
  const [{ id: wish }] = await as(buyer, 'insert into ba_requests(ba_id, project_id) values ($1, $2) returning id', [ba, other]);
  assert.equal((await as(buyer, `update ba_requests set status = 'approved' where id = $1 returning id`, [wish])).length, 0);
  assert.equal((await as(head, `update ba_requests set status = 'approved' where id = $1 returning id`, [wish])).length, 1);
});

test('the profile is made once: what the administrator changes stays; a company opened later gets it too', async () => {
  await db.query(`delete from profile_permissions x using access_profiles a where a.id = x.profile_id and a.org_id = $1 and a.code = 'purchasing_lead' and x.permission = 'procurement.quote_policy.change'`, [org]);
  await db.query(`insert into profile_permissions(org_id, profile_id, permission) select $1, id, 'procurement.ba.decide' from access_profiles where org_id = $1 and code = 'standard'`, [org]);
  await db.query('select core_module_profiles($1)', [org]);
  assert.ok(!(await rights('purchasing_lead')).includes('procurement.quote_policy.change'));
  assert.ok((await rights('standard')).includes('procurement.ba.decide'));
  const o = (await one(`insert into organizations(name) values ('Second') returning id`)).id;
  await db.query('select core_module_profiles($1)', [o]);
  assert.equal((await one(`select count(*)::int n from profile_permissions x join access_profiles a on a.id = x.profile_id where a.org_id = $1 and a.code = 'purchasing_lead'`, [o])).n, 9);
});
