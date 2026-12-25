// Fabrication and erection (0163): the way of a piece from the parts list to the crane, loads, corrections, changed drawings, and the register of scaffolds with its public tag.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params, role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), planner = await user('planner'), inspector = await user('inspector'), driver = await user('driver'), reader = await user('reader');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one('select core_today()::text d')).d, D = (n) => addDays(today, n);
const profile = async (uid, code, keys) => {
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
await profile(planner, 'planner', ['fabrication.records.view', 'fabrication.plan.change', 'fabrication.steps.change', 'design.plan.change']); await profile(inspector, 'inspector', ['fabrication.records.view', 'fabrication.checks.change', 'hse.scaffolds.change']);
await profile(driver, 'driver', ['fabrication.records.view', 'fabrication.loads.change']); await profile(reader, 'reader', []);
const project = async (no) => (await one(`insert into projects(job_no, name, org_id, country) values ($1,$1,$2,'TR') returning id`, [no, org])).id, site = await project('S1'), other = await project('S2');
const home = (await one('select id from dc_orgs where is_home and org_id=$1', [org])).id;
const drawing = async (number) => (await one(`insert into dc_documents(org_id, project_id, owner_org_id, number, title, discipline, doc_type, status) values ($1,$2,$3,$4,'Steel','STR','DWG','active') returning id`, [org, site, home, number])).id;
let clock = 0;
const issue = async (doc, rev, released = true) => (await one(`insert into dc_revisions(org_id, document_id, rev, state, placeholder, purpose, doc_status, review_code, review_status, revision_date, created_at) values ($1,$2,$3,'current',false,$4,$5,$6,$7,$8, now() - interval '1 hour' + $9 * interval '1 minute') returning id`,
  [org, doc, rev, released ? 'IFC' : 'IFA', released ? 'FC' : 'FA', released ? 'A' : null, released ? 'reviewed' : 'in_review', today, ++clock])).id;
const sheet = await drawing('S1-STR-1'), first = await issue(sheet, '00');
const lot = async (p = {}, uid = planner) => (await as(uid, `insert into fb_lots(project_id, number, title, kind, has_coat, due_on) values ($1,'x',$2,$3,$4,$5) returning id`, [p.project ?? site, p.title ?? 'Hall', p.kind ?? 'steel', p.coat ?? true, D(20)]))[0].id;
const enter = async (l, rows, uid = planner) => (await as(uid, 'select fb_pieces_save($1,$2) r', [l, JSON.stringify(rows)]))[0].r;
const ids = async (...marks) => (await db.query('select id from fb_pieces where project_id=$1 and mark = any($2) order by array_position($2, mark)', [site, marks])).rows.map((r) => r.id);
const step = (list, p = {}, uid = planner) => as(uid, 'select fb_step($1,$2)', [list, JSON.stringify(p)]);
const at = async (mark) => (await one('select stage from fb_pieces where project_id=$1 and mark=$2', [site, mark])).stage;
const load = async (list, uid = driver, p = {}) => { const id = (await as(uid, 'select fb_load_save($1) id', [JSON.stringify({ project_id: site, plate: '34 T 1', ...p })]))[0].id; if (list?.length) await as(uid, 'select fb_load_put($1,$2)', [id, list]); return id; };
/** Brings pieces to the yard. */
const finish = async (list) => { await step(list, { to: 'cut' }); await step(list, { to: 'made' }); await step(list, { to: 'checked' }, inspector); await step(list, { to: 'coated' }); };
const hall = await lot();

test('a parts list makes one piece each, brings known marks up to date and opens the zones it names', async () => {
  assert.deepEqual(await enter(hall, [{ mark: 'K-1', name: 'Column', weight: 2490, seq: 1, zone: 'Axis 1-4', drawing: 's1-str-1' }, { mark: 'K-2', qty: 2, weight: 800, seq: 2, zone: 'axis 1-4' }, { mark: 'K-3', seq: 3, zone: 'Axis 1-4' }]), { added: 4, changed: 0, zones: 1 });
  assert.deepEqual(await enter(hall, [{ mark: 'K-1', size: 'HEA 600' }]), { added: 0, changed: 1, zones: 0 });
  assert.deepEqual(await one(`select mark, size, name, weight_kg::int as kg, stage, made_rev_id from fb_pieces where mark='K-1'`), { mark: 'K-1', size: 'HEA 600', name: 'Column', kg: 2490, stage: 'todo', made_rev_id: null }, 'what is empty in the row stays');
  assert.equal((await one('select number from fb_lots where id=$1', [hall])).number, 'IM-S1-001');
  await assert.rejects(enter(hall, [{ mark: 'K-9', drawing: 'S9' }]), /drawing S9 is not in the register/); await assert.rejects(enter(hall, [{ mark: '' }]), /mark of the piece is missing/); await assert.rejects(enter(hall, [{ mark: 'K-9' }], driver), /not authorized/);
  const second = await lot({ title: 'Roof' }); await assert.rejects(enter(second, [{ mark: 'K-1' }]), /mark K-1 stands in another job/); await as(planner, 'delete from fb_lots where id=$1', [second]);
  assert.equal((await as(reader, 'select id from fb_pieces')).length, 0); await as(planner, `update fb_pieces set stage='set'`).catch(() => null);
  assert.equal(await at('K-1'), 'todo', 'no step without its function');
});

test('steps follow each other; the inspection cannot be skipped and belongs to the inspector', async () => {
  const [k1, k2] = await ids('K-1', 'K-2/1');
  await assert.rejects(step([k1], { to: 'coated' }), /has not been inspected/); await assert.rejects(step([k1], { on: D(1) }), /has not come yet/); await assert.rejects(step([k1], {}, reader), /not authorized/); await assert.rejects(step([]), /at least one piece/);
  await step([k1, k2]); assert.equal(await at('K-1'), 'cut'); assert.equal((await one('select made_rev_id from fb_pieces where id=$1', [k1])).made_rev_id, first, 'the revision that was valid when the work began');
  await step([k1], { to: 'made' }); await assert.rejects(step([k1, k2], { to: 'made' }), /K-1 has passed this step/); assert.equal(await at('K-2/1'), 'cut', 'nothing is half done');
  await assert.rejects(step([k1]), /not authorized/, 'the planner does not inspect'); await as(inspector, 'select fb_fix($1,$2)', [[k1], 'Hole 4 mm off']); await assert.rejects(step([k1], {}, inspector), /waits for a correction/);
  await assert.rejects(as(planner, 'select fb_fixed($1,null)', [[k1]]), /not authorized/); await as(inspector, 'select fb_fixed($1,$2)', [[k1], 'Drilled again']); await step([k1], {}, inspector); await assert.rejects(step([k1], { to: 'sent' }), /on a truck/); await step([k1]);
  assert.equal(await at('K-1'), 'coated'); await assert.rejects(step([k1], { to: 'set' }), /not on site yet/); await as(planner, 'select fb_back($1)', [[k1]]); assert.equal(await at('K-1'), 'checked'); await assert.rejects(as(planner, 'select fb_back($1)', [[k1]]), /not authorized/, 'the inspection is taken back by the inspector');
  await step([k1]); await step([k2], { to: 'made' }); await step([k2], {}, inspector); await step([k2]);
  await assert.rejects(as(planner, 'select fb_piece_drop($1)', [[k1]]), /stays in the list/); await assert.rejects(as(planner, 'delete from fb_lots where id=$1', [hall]), /Close it instead/); await assert.rejects(as(planner, `update fb_lots set has_coat=false where id=$1`, [hall]), /cannot be changed/);
});

test('a load leaves with what is finished; missing pieces go back to the shop, damaged ones may not be erected', async () => {
  const [k1, k2, k3, k4] = await ids('K-1', 'K-2/1', 'K-2/2', 'K-3'); await finish([k3, k4]);
  const b = await load([k1, k2, k3, k4]); await assert.rejects(load([k1]), /is on load SV-S1-001 already/); await assert.rejects(as(driver, 'select fb_load_arrive($1,$2)', [b, '{}']), /has not left yet/);
  await as(driver, 'select fb_load_send($1,$2)', [b, D(-3)]); assert.equal(await at('K-3'), 'sent'); await assert.rejects(as(driver, 'select fb_load_put($1,$2,false)', [b, [k1]]), /has left already/); await assert.rejects(step([k1], { to: 'site' }), /has passed|not finished|arrival/);
  await assert.rejects(as(driver, 'select fb_load_arrive($1,$2)', [b, JSON.stringify({ on: D(-4) })]), /before the day it left/);
  await as(driver, 'select fb_load_arrive($1,$2)', [b, JSON.stringify({ on: D(-1), missing: [k4], damaged: [{ id: k3, what: 'End plate bent' }] })]);
  assert.deepEqual((await db.query('select mark, stage, fix from fb_pieces where lot_id=$1 order by seq, mark', [hall])).rows.map((r) => [r.mark, r.stage, r.fix]), [['K-1', 'site', null], ['K-2/1', 'site', null], ['K-2/2', 'site', 'End plate bent'], ['K-3', 'coated', 'Not on load SV-S1-001']]);
  const z = (await as(planner, 'select total, here_n, row_n, fix_n, ready_n, gap_mark from fb_zone_state()'))[0]; assert.deepEqual(z, { total: 4, here_n: 2, row_n: 2, fix_n: 2, ready_n: 1, gap_mark: 'K-2/2' });
  assert.equal((await as(driver, 'select fb_load_back($1) w', [b]))[0].w, 'arrival'); assert.equal(await at('K-3'), 'sent'); assert.equal((await one('select fix from fb_pieces where id=$1', [k3])).fix, null);
  await as(driver, 'select fb_load_arrive($1,$2)', [b, JSON.stringify({ damaged: [{ id: k3, what: 'End plate bent' }] })]);
  await step([k1, k2], { to: 'set' }); await assert.rejects(step([k3], { to: 'set' }), /waits for a correction/); await assert.rejects(as(driver, 'select fb_load_back($1)', [b]), /erected already/);
  const board = await as(planner, 'select stage, n, fixes from fb_board($1) order by stage', [site]); assert.deepEqual(board, [{ stage: 'set', n: 2, fixes: 0 }, { stage: 'site', n: 2, fixes: 1 }]);
  assert.deepEqual((await as(planner, 'select n from fb_pace()'))[0], { n: 4 }); assert.equal((await as(reader, 'select * from fb_board()')).length, 0);
});

test('a precast piece is cast, not cut, and one without paint goes on the truck after its inspection; our own shop on site needs no truck', async () => {
  const l = await lot({ title: 'Girders', kind: 'precast', coat: false }); await enter(l, [{ mark: 'G-1' }, { mark: 'G-2' }]); const [g1, g2] = await ids('G-1', 'G-2');
  await step([g1, g2]); assert.equal(await at('G-1'), 'made'); await assert.rejects(step([g1], { to: 'cut' }), /does not apply to piece G-1/); await step([g1, g2], {}, inspector); await assert.rejects(step([g1], { to: 'coated' }), /does not apply/);
  await step([g2], { to: 'site' }); assert.equal(await at('G-2'), 'site'); const b = await load([g1]); await assert.rejects(step([g1], { to: 'site' }), /enter the arrival of the load/); assert.equal((await as(driver, 'select fb_load_back($1) w', [b]))[0].w, 'load'); assert.equal(await at('G-1'), 'checked');
});

test('a new released revision shows every piece begun by the old one; somebody says what it means', async () => {
  const l = await lot({ title: 'Bridge' }); await enter(l, [{ mark: 'B-1', drawing: 'S1-STR-1' }, { mark: 'B-2', drawing: 'S1-STR-1' }, { mark: 'B-3', drawing: 'S1-STR-1' }]); const [b1, b2, b3] = await ids('B-1', 'B-2', 'B-3');
  await step([b1, b2]); await issue(sheet, '01', false); const olds = async () => (await as(planner, 'select mark from v_fb_pieces where old order by mark')).map((r) => r.mark); assert.deepEqual(await olds(), [], 'the reviewer still has it');
  const third = await issue(sheet, '02'); assert.deepEqual(await olds(), ['B-1', 'B-2', 'K-1'].sort());
  const seen = (await as(planner, 'select number, rev, before, released, pieces, waiting, effect from en_impact($1)', [D(-5)]))[0]; assert.deepEqual(seen, { number: 'S1-STR-1', rev: '02', before: '01', released: true, pieces: 3, waiting: 1, effect: null });
  assert.deepEqual((await as(planner, 'select kind, title, by_rev from en_impact_of($1) order by title', [sheet])).map((r) => [r.kind, r.title, r.by_rev]), [['piece', 'B-1', '00'], ['piece', 'B-2', '00'], ['piece', 'K-1', '00']]);
  await assert.rejects(as(planner, 'select fb_rev_fits($1,$2)', [[b1], ' ']), /why the change does not touch/); assert.equal((await as(planner, 'select fb_rev_fits($1,$2) n', [[b1], 'Other axis']))[0].n, 1); await assert.rejects(as(planner, 'select fb_rev_fits($1,$2)', [[b1], 'Other axis']), /follow the valid revision already/);
  assert.equal((await one(`select note from fb_moves where piece_id=$1 and step='rev'`, [b1])).note, '02 · Other axis');
  await as(planner, 'select fb_fix($1,$2)', [[b2], 'Rev. 02: new holes']); await as(inspector, 'select fb_fixed($1,null,true)', [[b2]]); assert.equal((await one('select made_rev_id from fb_pieces where id=$1', [b2])).made_rev_id, third); assert.deepEqual(await olds(), ['K-1']);
  await step([b3]); assert.equal((await one('select made_rev_id from fb_pieces where id=$1', [b3])).made_rev_id, third, 'work that begins now follows the new one');
  await as(planner, `insert into en_rev_checks(revision_id, document_id, effect, note) values ($1,$2,'told','Shop was told')`, [third, sheet]); assert.equal((await as(planner, 'select effect from en_impact($1)', [D(-5)]))[0].effect, 'told');
  await assert.rejects(as(driver, `insert into en_rev_checks(revision_id, document_id, effect) values ($1,$2,'none')`, [first, sheet]), /row-level security/);
  const draft = await drawing('S1-STR-2'); await issue(draft, '00', false); await enter(l, [{ mark: 'B-4', drawing: 'S1-STR-2' }]); await assert.rejects(step(await ids('B-4')), /not released for work yet/);
});

test('a scaffold opens with its handover, stays open for a week, closes when a point is not in order', async () => {
  const save = async (p, uid = inspector) => (await as(uid, 'select hse_scaffold_save($1) id', [JSON.stringify({ project_id: site, kind: 'scaffold', title: 'North face', every_days: 7, ...p })]))[0].id;
  const check = (id, p, uid = inspector) => as(uid, 'select hse_scaffold_check($1,$2)', [id, JSON.stringify({ kind: 'weekly', ok: true, person: 'A. Checker', ...p })]), row = (id) => one('select status, next_on::text as next_on, strike_on::text as strike_on from hse_scaffolds where id=$1', [id]);
  await assert.rejects(save({ title: '' }), /where it stands/); await assert.rejects(save({}, planner), /not authorized/);
  const a = await save({ drawn: true }), token = (await one('select token from hse_scaffolds where id=$1', [a])).token, tag = async () => (await as(null, 'select hse_tag($1) t', [token], 'anon'))[0].t;
  assert.equal((await tag()).state, 'building'); await assert.rejects(check(a, {}), /not been handed over/); await assert.rejects(check(a, { kind: 'release' }), /calculation of an engineer/); await save({ id: a, drawn: true, drawn_by: 'Engineer', drawn_on: D(-20) }); await assert.rejects(check(a, { kind: 'release' }), /how much it carries/);
  await save({ id: a, drawn: true, drawn_by: 'Engineer', drawn_on: D(-20), max_kg: 200, contact: '0532 000 00 11' }); await assert.rejects(check(a, { kind: 'release', failed: ['ties'] }), /cannot be released/); await assert.rejects(check(a, { kind: 'release', ok: false }), /what is not in order/); await assert.rejects(check(a, { kind: 'release', person: ' ' }), /who looked at it/);
  await check(a, { kind: 'release', on: D(-8) }); assert.deepEqual(await row(a), { status: 'in_use', next_on: D(-1), strike_on: null }); const t = await tag(); assert.equal(t.state, 'late', 'nobody looked again in time'); assert.equal(t.max_kg, 200); assert.deepEqual(Object.keys(t).filter((k) => /project|person|org|vendor|note/.test(k)), [], 'the tag names nobody');
  await assert.rejects(check(a, { on: D(-9) }), /later check/); await check(a, { ok: false, failed: ['ties'] }); assert.equal((await row(a)).status, 'closed'); assert.equal((await tag()).state, 'closed'); await check(a, { kind: 'changed' }); assert.deepEqual(await row(a), { status: 'in_use', next_on: D(7), strike_on: null });
  const s = await save({ kind: 'shoring', title: 'Bridge deck', max_kg: 900 }); await check(s, { kind: 'release', on: D(-30) }); await assert.rejects(as(inspector, 'select hse_scaffold_gone($1)', [s]), /released it for taking down/);
  assert.equal((await as(inspector, 'select hse_scaffold_storm($1) n', [site]))[0].n, 1, 'the one that was checked today already stays open'); assert.equal((await row(s)).next_on, D(-1));
  await check(s, { kind: 'weather' }); await check(s, { kind: 'strike' }); await as(inspector, 'select hse_scaffold_gone($1)', [s]); assert.equal((await row(s)).status, 'gone'); await assert.rejects(check(s, {}), /taken down already/); await assert.rejects(as(inspector, 'select hse_scaffold_drop($1)', [s]), /stays in the register/);
  assert.equal((await as(null, 'select hse_tag($1) t', ['x'], 'anon'))[0].t, null); await assert.rejects(as(null, 'select * from hse_scaffolds', [], 'anon'), /permission denied/);
});

test('reminders go out once: the crane that will find pieces missing, the scaffold whose check is near', async () => {
  await db.query(`update fb_zones set crane_on=$1, created_by=$2 where project_id=$3`, [D(3), planner, site]); await db.query(`update hse_scaffolds set next_on=$1 where status='in_use'`, [D(1)]);
  const n = (await one('select fb_remind() n')).n; assert.ok(n >= 2, String(n)); assert.equal((await one('select fb_remind() n')).n, 0, 'nothing twice');
  assert.deepEqual((await db.query(`select distinct left(dedupe_key, 7) k from notifications where dedupe_key like 'fbcrane%' or dedupe_key like 'hsescaf%' order by 1`)).rows.map((r) => r.k), ['fbcrane', 'hsescaf']);
  const far = await lot({ project: other, title: 'Other site' }); await enter(far, [{ mark: 'K-1' }]); assert.equal((await as(planner, 'select count(*)::int n from fb_board($1)', [other]))[0].n, 1, 'a mark is unique within its project only');
});
