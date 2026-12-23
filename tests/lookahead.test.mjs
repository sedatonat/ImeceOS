// 6-week look-ahead: readiness, bar, promises, and the rules of 0122.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const L = await import('../src/lib/lookahead.ts');

const c = (o = {}) => Object.fromEntries(L.KINDS.map((k) => [k, { s: o[k] ?? 'clear' }]));

test('readiness: the worst state decides; not checked is not ready', () => {
  assert.equal(L.readiness({ c: c() }), 'clear');
  assert.equal(L.readiness({ c: c({ crew: 'unchecked' }) }), 'unchecked');
  assert.equal(L.readiness({ c: c({ crew: 'unchecked', permit: 'open', material: 'blocked' }) }), 'blocked');
  const s = L.summary([{ c: c() }, { c: c({ crew: 'open', permit: 'blocked' }) }, { c: c({ crew: 'open', drawing: 'unchecked' }) }]);
  assert.deepEqual(s, { ready: 1, open: 3, blocked: 1, unchecked: 1, top: { k: 'crew', n: 2 } });
});

test('weeks start on Monday; the bar is cut at the six weeks; a late activity ends today', () => {
  assert.equal(L.monday('2026-12-23'), '2026-12-21');
  assert.equal(L.monday('2026-12-21'), '2026-12-21');
  assert.equal(L.monday('2026-12-27'), '2026-12-21');
  assert.deepEqual(L.weeksFrom('2026-12-23').slice(-1), ['2027-01-25']);
  assert.deepEqual(L.bar({ start: '2026-01-01', finish: '2028-01-01' }, '2026-12-23'), { left: 0, width: 100, late: false });
  assert.deepEqual(L.bar({ start: '2026-01-01', finish: '2026-11-01' }, '2026-12-21'), { left: 0, width: 100 / 42, late: true });
  assert.equal(L.bar({ start: '2027-03-01', finish: '2027-04-01' }, '2026-12-23'), null);
});

test('promises: suggested target is above today; share counts finished promises only', () => {
  assert.equal(L.suggestTarget({ progress: 90, finish: '2026-12-25' }, '2026-12-21', '2026-12-23'), 100);
  assert.equal(L.suggestTarget({ progress: 20, finish: '2027-12-31' }, '2026-12-21', '2026-12-23'), 21);
  const p = (week, target, reached) => ({ week, target, reached });
  assert.equal(L.keptShare([p('a', 50, 50), p('a', 50, 49), p('a', 10, null), p('b', 1, 1)], 'a').toFixed(1), '33.3');
  assert.equal(L.keptShare([], 'a'), null);
});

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
const admin = await user('admin', 'admin'), planner = await user('planner');
const p = (await as(admin, `insert into projects(job_no,name) values ('LA','Look') returning id`)).rows[0].id;
const sch = (await as(admin, `insert into pl_schedules(project_id,name) values ($1,'Main') returning id`, [p])).rows[0].id;
const act = async (code, progress = 0) => (await as(admin, `insert into pl_activities(schedule_id,code,name,wps_code,start_date,finish_date,progress) values ($1,$2,$2,'03',current_date-5,current_date+20,$3) returning id`, [sch, code, progress])).rows[0].id;
const first = await act('A1', 50), second = await act('A2', 10);
await as(admin, `insert into pl_links(schedule_id,pred_id,succ_id) values ($1,$2,$3)`, [sch, first, second]);
const states = async (id) => Object.fromEntries((await as(planner, 'select kind, status from pl_constraint_state($1) where activity_id=$2', [sch, id])).rows.map((r) => [r.kind, r.status]));
const set = (uid, id, kind, status) => as(uid, `insert into pl_constraints(activity_id,kind,status) values ($1,$2,$3) on conflict (activity_id,kind) do update set status=excluded.status`, [id, kind, status]);
const pledge = (id, week = 0, target = 60) => as(planner, `insert into pl_commitments(activity_id,week_start,target_pct) values ($1, date_trunc('week',current_date)::date + $2::int, $3) returning id`, [id, week * 7, target]);

test('0122: material and previous work come from the records, a person can overrule them', async () => {
  assert.deepEqual(await states(first), { material: 'clear', drawing: 'unchecked', permit: 'unchecked', equipment: 'unchecked', crew: 'unchecked', previous: 'clear' });
  assert.equal((await states(second)).previous, 'open', 'its predecessor is not finished');
  const mr = (await as(admin, `insert into mr(project_id,title) values ($1,'Steel') returning id`, [p])).rows[0].id;
  await as(admin, `insert into mr_lines(mr_id,item_no,description,qty,unit,wps_code,ros_date) values ($1,1,'Bar',5,'EA','03',current_date+3)`, [mr]);
  await as(admin, `update mr set status='approved' where id=$1`, [mr]).catch(() => db.query(`update mr set status='approved' where id=$1`, [mr]));
  assert.equal((await states(first)).material, 'open');
  await db.query(`update mr_lines set ros_date=current_date-2 where mr_id=$1`, [mr]);
  assert.equal((await states(first)).material, 'blocked');
  await set(planner, first, 'material', 'clear');
  assert.equal((await states(first)).material, 'clear');
});

test('0122: only work with six clear constraints is promised; finished weeks are closed', async () => {
  await assert.rejects(pledge(first), /clear all constraints/);
  for (const k of ['drawing', 'permit', 'equipment', 'crew']) await set(planner, first, k, 'clear');
  await assert.rejects(pledge(first, 0, 50), /above the progress/);
  await assert.rejects(pledge(first, -1), /finished week/);
  await assert.rejects(pledge(first, 6), /six weeks/);
  await pledge(first);
  const { rows: [old] } = await db.query(`insert into pl_commitments(activity_id,week_start,target_pct,org_id) select $1, date_trunc('week',current_date)::date-7, 40, org_id from pl_activities where id=$1 returning id`, [first]);
  await assert.rejects(as(planner, 'delete from pl_commitments where id=$1', [old.id]), /finished week/);
  await assert.rejects(as(planner, 'update pl_commitments set target_pct=20 where id=$1', [old.id]), /finished week/);
  await as(planner, `update pl_commitments set miss_reason='weather' where id=$1`, [old.id]);
  const d = (await as(planner, 'select pl_lookahead($1) d', [sch])).rows[0].d;
  assert.deepEqual(d.activities.map((a) => a.code), ['A1', 'A2']);
  assert.equal(Object.keys(d.activities[0].c).length, 6);
  assert.deepEqual(d.commitments.map((x) => [x.target, x.reason]), [[40, 'weather'], [60, null]]);
});

test('0122: without the permission nothing is written; deleting an activity takes its promises along', async () => {
  await db.query(`delete from profile_permissions where permission like 'saha.pl_con%' or permission like 'saha.pl_com%'`);
  await assert.rejects(set(planner, second, 'crew', 'clear'), /row-level security/);
  await assert.rejects(as(planner, `insert into pl_commitments(activity_id,week_start,target_pct) values ($1, date_trunc('week',current_date)::date, 60)`, [second]), /PLAN|row-level security/);
  await as(admin, 'delete from pl_activities where id=$1', [first]);
  assert.equal((await one('select count(*)::int n from pl_commitments')).n, 0);
});
