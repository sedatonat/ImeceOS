// Commissioning, handover, warranty time and the weld log (0143): what stands before a signature, steps that fail and are tried again, papers, defects, and the tests a welder's joints owe.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const lib = await import('../src/lib/completions.ts');
const welds = await import('../src/lib/welds.ts');
const { addDays } = await import('../src/lib/claims.ts');
const { TR } = await import('../src/locales/tr/index.ts');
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
const admin = await user('admin', 'admin'), staff = await user('staff'), reader = await user('reader'), planner = await user('planner');
const org = (await one('select id from organizations')).id;
const today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, D = (n) => addDays(today, n);
// "reader" may look; "staff" is in the department and enters results, papers and defects, but does not move the plan.
await db.query(`delete from profile_permissions where (permission like 'completions.%' or permission = 'qaqc.welds.change') and profile_id in (select id from access_profiles where code='standard')`);
await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = any($1)) and profile_id in (select id from access_profiles where code='org_admin')`, [[staff, reader, planner]]);
await db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id=m.org_id and a.code='completions_staff' where m.user_id=$1 on conflict do nothing`, [staff]);
await db.query(`delete from profile_permissions where permission='completions.plan.change' and profile_id in (select id from access_profiles where code='completions_staff')`);
const project = async (no) => (await one('insert into projects(job_no, name) values ($1,$1) returning id', [no])).id;
const p1 = await project('60001'), p2 = await project('60002');
const place = async (code, parent = null) => (await one('insert into site_locations(project_id, code, name, parent_id) values ($1,$2,$2,$3) returning id', [p1, code, parent])).id;
const hall = await place('H'), room = await place('H-1', hall);
const system = async (p, code, kind, o = {}) => (await one('insert into qc_systems(project_id, code, name, kind, discipline, parent_id, location_ids) values ($1,$2,$2,$3,$4,$5,$6) returning id', [p, code, kind, o.disc ?? null, o.parent ?? null, o.places ?? []])).id;
const water = await system(p1, 'S-1', 'UTILITY', { disc: 'PIP', places: [hall] }), pumps = await system(p1, 'S-1.1', 'UTILITY', { disc: 'PIP', parent: water }), house = await system(p1, 'S-2', 'BUILDING'), other = await system(p2, 'S-1', 'UTILITY', { disc: 'ELE' });
const stands = async (sys, kind) => Object.fromEntries((await as(admin, 'select cm_status($1) r', [p1]))[0].r.filter((b) => b.s === sys && b.k === kind).map((b) => [b.w, b.n]));
const heard = async (u, like) => (await db.query('select title from notifications where user_id=$1 and title like $2 order by created_at, title', [u, like])).rows.map((x) => x.title);

test('everything that stands before a certificate is counted from its own records, with sub-systems and the rooms inside', async () => {
  assert.deepEqual([await stands(water, 'MC'), await stands(water, 'RFC')], [{}, { cert: 1 }], 'nothing on record: only the order of the certificates');
  await db.query(`insert into qc_punch(number, project_id, title, category, location_id, status) values ('P1',$1,'x','A',$2,'OPEN'), ('P2',$1,'x','B',$2,'OPEN'), ('P3',$1,'x','A',$2,'CLOSED')`, [p1, room]);
  const first = (await one(`insert into qc_inspections(number, project_id, system_id, title, status, result) values ('I1',$1,$2,'x','CLOSED','C') returning id`, [p1, pumps])).id;
  await as(admin, `insert into cm_steps(system_id, project_id, stage, title, planned_on, first_on) values ($1,$2,'MC','Pressure test',$3,$3), ($1,$2,'RFC','Rotation check',$3,$3)`, [water, p1, D(4)]);
  assert.deepEqual([await stands(water, 'MC'), await stands(water, 'RFC')], [{ punch: 1, inspection: 1, step: 1 }, { punch: 2, inspection: 1, step: 2, cert: 1 }], 'a later certificate also waits for the earlier steps');
  assert.deepEqual(await stands(pumps, 'MC'), { inspection: 1 }, 'the part below does not wait for the whole');
  await db.query(`insert into qc_inspections(number, project_id, system_id, title, status, result, parent_id) values ('I1-2',$1,$2,'x','CLOSED','A',$3)`, [p1, pumps, first]);
  assert.equal((await stands(water, 'MC')).inspection, undefined, 'repeated with a good result');
  assert.deepEqual(Object.keys(await stands(house, 'MC')), [], 'a building has no mechanical completion'); assert.deepEqual([await stands(house, 'PAC'), await stands(house, 'FAC')], [{}, { cert: 1 }], 'and no start-up to wait for');
  assert.equal((await stands(water, 'PAC')).cert, 1, 'a running system is accepted after its start-up');
  const words = (await as(admin, `select qc_system_blockers($1,'MC') r`, [water]))[0].r;
  assert.deepEqual(words, ['1 open punch items (A)', '1 commissioning steps are not finished']);
});

test('a certificate is not signed over an open step; when all is done it is', async () => {
  const sign = () => as(admin, `insert into qc_certificates(number, project_id, system_id, kind, status) values ('C-1',$1,$2,'MC','SIGNED') returning id`, [p1, water]);
  await assert.rejects(sign(), /cannot be signed — 1 open punch items \(A\) · 1 commissioning steps are not finished/);
  await db.query(`update qc_punch set status='CLOSED' where number='P1'`);
  const id = (await one(`select id from cm_steps where title='Pressure test'`)).id;
  await as(staff, `select cm_step_result($1,'pass')`, [id]);
  await sign();
  assert.equal((await stands(water, 'RFC')).cert, undefined, 'the next certificate no longer waits for this one');
});

test('a step that failed gets a new day, keeps its first one and tells the people in charge', async () => {
  const id = (await as(admin, `insert into cm_steps(system_id, project_id, stage, title, planned_on, first_on, owner_id) values ($1,$2,'RFSU','Pumps run 72 hours',$3,$4,$5) returning id`, [water, p2, D(-1), D(-1), planner]))[0].id;
  const row = async () => { const r = await one('select project_id, result, tries, planned_on::text p, first_on::text f, done_on::text d, note from cm_steps where id=$1', [id]); return r; };
  assert.equal((await row()).project_id, p1, 'the project is the one of the system');
  const say = (uid, ...a) => as(uid, 'select cm_step_result($1,$2,$3,$4,$5)', [id, ...a, ...Array(4 - a.length).fill(null)]);
  await assert.rejects(say(reader, 'pass'), /not authorised/); await assert.rejects(say(staff, 'fail'), /Say why it failed/); await assert.rejects(say(staff, 'fail', null, 'Leak'), /day of the next try/);
  await assert.rejects(say(staff, 'fail', null, 'Leak', D(-1)), /day of the next try/); await assert.rejects(say(staff, 'pass', D(1)), /cannot be in the future/);
  await say(staff, 'fail', null, 'Leak at the flange', D(3)); await say(staff, 'fail', D(0), 'Leak again', D(6));
  const r = await row(); assert.deepEqual([r.result, r.tries, r.p, r.f, r.d], ['fail', 2, D(6), D(-1), null]); assert.match(r.note, /: Leak again\n.*: Leak at the flange$/s);
  assert.equal((await heard(planner, 'Commissioning step failed%')).length, 2, 'each failure is told once');
  assert.equal((await as(staff, `update cm_steps set planned_on=$2 where id=$1 returning 1`, [id, D(30)])).length, 0, 'the plan itself is moved by others');
  await say(staff, 'pass', D(-1)); assert.equal((await row()).d, D(-1)); await say(staff, 'open'); assert.deepEqual([(await row()).result, (await row()).d], [null, null], 'a result entered by mistake is taken back');
});

test('the days of the certificates are counted back from the end of the contract; a day that is there stays', async () => {
  const k = (await one(`insert into fin_prime_contracts(project_id, number, title, client_name, start_date, end_date) values ($1,'PC-9','x','Client',$2,$3) returning id`, [p1, D(-200), D(100)])).id;
  await as(admin, `insert into ct_terms(contract_id, form, notice_days, defects_months) values ($1,'public',20,24)`, [k]);
  await db.query(`insert into fin_change_events(project_id, number, title, origin, aware_date, eot_granted_days) values ($1,'CE-9','x','SITE',$2,10)`, [p1, today]);
  await as(admin, `insert into cm_targets(system_id, kind, project_id, planned_on, owner_id) values ($1,'RFC',$2,$3,$4)`, [water, p1, D(7), planner]);
  const from = (uid, p) => as(uid, 'select cm_days_from_contract($1) n', [p]);
  await assert.rejects(from(staff, p1), /not authorised/); await assert.rejects(from(admin, p2), /no end date/);
  assert.equal((await from(admin, p1))[0].n, 5 + 5 + 3 - 1); assert.equal((await from(admin, p1))[0].n, 0, 'the second time nothing is added');
  const day = async (s, kind) => (await one('select planned_on::text d from cm_targets where system_id=$1 and kind=$2', [s, kind]))?.d;
  assert.deepEqual([await day(water, 'MC'), await day(water, 'RFC'), await day(water, 'PAC'), await day(house, 'PHO'), await day(house, 'MC')], [D(20), D(7), D(110), D(65), undefined], '10 more days were granted');
  assert.equal(await day(house, 'FAC'), lib.addMonths(D(110), 24));
});

test('a paper is here when its file is; one for the whole project stands before every system', async () => {
  const add = (sys, title) => as(staff, `insert into cm_papers(project_id, system_id, stage, title) values ($1,$2,'PAC',$3) returning id`, [p1, sys, title]);
  await assert.rejects(as(reader, `insert into cm_papers(project_id, stage, title) values ($1,'PAC','x')`, [p1]), /row-level security/);
  const [permit] = await add(null, 'Occupancy permit'), [book] = await add(water, 'Manual');
  assert.deepEqual([(await stands(water, 'PAC')).paper, (await stands(house, 'PAC')).paper, (await stands(water, 'MC')).paper, (await stands(house, 'FAC')).paper], [2, 1, undefined, 1]);
  await assert.rejects(as(staff, 'update cm_papers set accepted_on=$2 where id=$1', [book.id, today]), /check constraint/, 'what is not here cannot be accepted');
  await as(staff, `insert into attachments(doc_type, doc_id, file_name, storage_path) values ('cm_paper',$1,'m.pdf','x/m.pdf')`, [book.id]);
  assert.equal((await one('select received_on::text d from cm_papers where id=$1', [book.id])).d, today);
  await as(staff, 'update cm_papers set accepted_on=$2 where id=$1', [book.id, today]); assert.equal((await stands(water, 'PAC')).paper, 1);
  await assert.rejects(as(reader, `insert into attachments(doc_type, doc_id, file_name, storage_path) values ('cm_paper',$1,'n.pdf','x/n.pdf')`, [permit.id]), /row-level security/);
});

test('a warranty defect goes to a firm, comes back repaired, and stands before the final acceptance until it is closed', async () => {
  const id = (await as(staff, `insert into cm_defects(project_id, system_id, title, owner_id, due_on) values ($1,$2,'Water under the pump',$3,$4) returning id, number`, [p2, water, planner, D(3)]))[0];
  assert.equal(id.number, 'WD-0001'); assert.deepEqual(await heard(planner, 'Warranty defect%'), ['Warranty defect for you: WD-0001 Water under the pump']);
  const set = (sql) => as(staff, `update cm_defects set ${sql} where id=$1 returning project_id, given_on::text g, fixed_on::text f, closed_on::text c`, [id.id]);
  assert.deepEqual([(await stands(water, 'FAC')).defect, (await stands(water, 'PAC')).defect, (await stands(house, 'FAC')).defect], [1, undefined, undefined]);
  await assert.rejects(set(`status='given', owner_id=null`), /who repairs it/); await assert.rejects(set(`status='refused'`), /why it is not ours/);
  assert.deepEqual((await set(`status='given'`))[0], { project_id: p1, g: today, f: null, c: null });
  assert.deepEqual((await set(`status='fixed'`))[0], { project_id: p1, g: today, f: today, c: null }); assert.equal((await stands(water, 'FAC')).defect, 1, 'the client has not seen it yet');
  assert.deepEqual((await set(`status='closed'`))[0].c, today); assert.equal((await stands(water, 'FAC')).defect, undefined);
  assert.equal((await as(reader, `update cm_defects set title='x' where id=$1 returning 1`, [id.id])).length, 0);
});

const [w1, w2] = (await as(admin, `insert into qc_welders(stamp, name) values ('K01','Welder one'), ('K02','Welder two') returning id`)).map((x) => x.id);
const [c10, c100] = (await as(admin, `insert into qc_weld_classes(project_id, code, method, pct, extra) values ($1,'P1','RT',10,2), ($1,'P9','UT',100,0) returning id`, [p1])).map((x) => x.id);
const joint = async (line, no, o = {}) => (await as(admin, 'insert into qc_welds(project_id, system_id, class_id, line, number, welder_id, welded_on, visual) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [p1, o.sys ?? water, o.cls ?? c10, line, no, o.who === undefined ? w1 : o.who, o.on === undefined ? D(-5) : o.on, o.visual === undefined ? 'pass' : o.visual]))[0].id;
const state = async (id) => (await as(reader, 'select state from v_qc_welds where id=$1', [id]))[0].state;
const lot = async (cls = c10, who = w1) => { const r = (await as(reader, 'select welded, required, tested, failed, owed from v_qc_weld_lots where class_id=$1 and welder_id=$2', [cls, who]))[0]; return [r.welded, r.required, r.tested, r.failed, r.owed]; };
const shot = (id, result, method = 'RT') => as(admin, 'insert into qc_weld_tests(weld_id, method, result) values ($1,$2,$3)', [id, method, result]);

test('a joint moves from welded to accepted; a bad one is repaired and tested again', async () => {
  const plan = await joint('L1', '1', { who: null, on: null, visual: null }), look = await joint('L1', '2', { visual: null }), bad = await joint('l1', '3'), all = await joint('L9', '1', { cls: c100 });
  assert.deepEqual([await state(plan), await state(look), await state(bad), await state(all)], ['planned', 'visual', 'ok', 'test'], 'in a class of 100% every joint waits for its test');
  await assert.rejects(shot(plan, 'pass'), /not welded yet/); await assert.rejects(joint('L1', '4', { who: null }), /who welded it/); await assert.rejects(joint('L1', '3'), /duplicate key/); await assert.rejects(joint('L1', '5', { sys: other }), /another project/);
  await shot(all, 'pass', 'PT'); assert.equal(await state(all), 'test', 'another method does not count'); await shot(all, 'pass', 'UT'); assert.equal(await state(all), 'ok');
  await shot(bad, 'fail'); assert.equal(await state(bad), 'repair');
  const repair = (uid, id, who = null) => as(uid, 'select qc_weld_repair($1, null, $2)', [id, who]);
  await assert.rejects(repair(admin, look), /does not wait for a repair/); await assert.rejects(repair(reader, bad), /not authorised/);
  await repair(admin, bad, w2); const r = await one('select repairs n, welder_id = $2 as first, repair_welder_id = $3 as second from qc_welds where id=$1', [bad, w1, w2]);
  assert.deepEqual([await state(bad), r], ['visual', { n: 1, first: true, second: true }], 'the bad joint stays with the one who welded it');
  await as(admin, `update qc_welds set visual='pass' where id=$1`, [bad]); assert.equal(await state(bad), 'test', 'looking good is not enough after a bad test');
  await shot(bad, 'pass'); assert.equal(await state(bad), 'ok');
  assert.deepEqual((await as(admin, 'select round from qc_weld_tests where weld_id=$1 order by round', [bad])).map((x) => x.round), [0, 1], 'the bad picture stays as history');
  assert.deepEqual(await stands(water, 'MC'), { weld: 2, weldtest: 1 }, 'a planned and an unseen joint; two of two must be tested after a failure, one is');
});

test('one bad joint brings extra tests for the same welder, and only for him', async () => {
  for (let i = 1; i <= 20; i++) await joint('L2', String(i));
  assert.deepEqual(await lot(), [22, 5, 1, 1, 4], '10% of 22 joints rounded up, and two for the failure');
  const ids = (await as(admin, `select id from qc_welds where line='L2' order by number::int`)).map((x) => x.id);
  await shot(ids[0], 'pass'); await shot(ids[1], 'fail'); assert.deepEqual(await lot(), [22, 7, 3, 2, 4], 'two more for the second failure');
  assert.equal(welds.penalty({ welded: 21, pct: 10, required: 5 }), 2); assert.equal(welds.failRate({ tested: 2, failed: 1 }), 50); assert.equal(welds.failRate({ tested: 0, failed: 0 }), null);
  await as(admin, 'update qc_welds set welder_id=$2, welded_on=welded_on where id=$1', [ids[5], w2]); assert.deepEqual([(await lot())[0], (await lot(c10, w2))[0]], [21, 1]);
  assert.equal((await as(reader, `select qc_weld_totals($1,$2) r`, [p1, water]))[0].r.repair, 1);
});

test('joints pasted from Excel: known ones take only what was filled in, unknown names come back', async () => {
  const add = (uid, rows) => as(uid, 'select qc_add_welds($1,$2) r', [p1, JSON.stringify(rows)]);
  await assert.rejects(add(reader, [{ line: 'x', number: '1' }]), /not authorised/);
  const r = (await add(admin, [{ line: 'l3', number: '1', class: 'p1', welder: 'k02', welded_on: D(-2) }, { line: 'L3', number: '2', welder: 'K77', welded_on: D(-2), system: 'NO' }, { line: 'L2', number: '1', size_inch: 6 }, { line: '', number: '9' }]))[0].r;
  assert.deepEqual([r.added, r.changed, r.unknown.sort()], [2, 1, ['K77', 'NO']]);
  const row = async (l, n) => one('select class_id, welder_id, welded_on::text d, size_inch::float s from qc_welds where line=$1 and number=$2', [l, n]);
  assert.deepEqual([await row('L3', '1'), (await row('L3', '2')).d, (await row('L2', '1')).d, (await row('L2', '1')).s], [{ class_id: c10, welder_id: w2, d: D(-2), s: null }, null, D(-5), 6], 'without a known welder a joint is not called welded');
});

test('reminders: a certificate on its days, once; the week in one line on Monday; one that can be signed', async () => {
  await db.query('delete from notifications');
  const s = await system(p2, 'S-9', 'UTILITY'), due = (kind, n) => as(admin, 'insert into cm_targets(system_id, kind, project_id, planned_on, owner_id) values ($1,$2,$3,$4,$5)', [s, kind, p2, D(n), planner]);
  await due('MC', 0); await due('RFC', -7); await due('RFSU', 5); await due('PAC', 1);
  await db.query('select cm_remind()'); await db.query('select cm_remind()');
  const got = (await heard(planner, '%')).filter((t) => t.includes('60002')).sort(), monday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  assert.deepEqual(got, ['Certificate can be signed now: 60002 S-9 · MC', 'Certificate in 1 days: 60002 S-9 · PAC', 'Certificate is due today: 60002 S-9 · MC', 'Certificate is late: 60002 S-9 · RFC']);
  assert.equal((await heard(planner, 'Your handover work%')).length, monday ? 1 : 0);
});

test('another organisation sees none of it, and gets its own department profile', async () => {
  const o = (await one(`insert into organizations(name) values ('Second') returning id`)).id, boss = await user('boss');
  assert.equal((await one(`select count(*)::int n from access_profiles where org_id=$1 and code='completions_staff'`, [o])).n, 1);
  await db.query('delete from org_members where user_id=$1', [boss]);
  const m = (await one(`insert into org_members(org_id, user_id, status) values ($1,$2,'active') returning id`, [o, boss])).id;
  await db.query(`insert into member_profiles(org_id, member_id, profile_id) select $1, $2, id from access_profiles where org_id=$1 and code in ('org_admin', 'completions_staff')`, [o, m]);
  await db.query(`insert into org_modules(org_id, module) values ($1,'completions'), ($1,'qaqc') on conflict do nothing`, [o]);
  for (const x of ['cm_targets', 'cm_steps', 'cm_papers', 'cm_defects', 'qc_welders', 'qc_weld_classes', 'qc_welds', 'qc_weld_tests', 'v_qc_welds', 'v_qc_weld_lots']) assert.equal((await as(boss, `select 1 from ${x}`)).length, 0, x);
  assert.deepEqual((await as(boss, 'select cm_status($1) r', [p1]))[0].r, []);
  await assert.rejects(as(boss, `select cm_step_result((select id from cm_steps limit 1),'pass')`), /Record not found/); await assert.rejects(as(boss, 'select cm_days_from_contract($1)', [p1]), /no end date/);
  await assert.rejects(as(boss, `select qc_system_blockers($1,'MC')`, [water])); await assert.rejects(as(admin, 'select * from cm_blocks($1)', [[water]]), /permission denied/);
});

test('the board: signed, with the employer, can be signed, blocked, or simply too early', () => {
  const sys = (id, kind, o = {}) => ({ id, project_id: 'p', parent_id: null, code: id, name: id, kind, discipline: null, ...o }), a = sys('a', 'UTILITY'), h = sys('h', 'BUILDING');
  const all = lib.cells([a, h], [{ id: '1', system_id: 'a', kind: 'MC', number: 'x', status: 'SIGNED', signed_on: '2026-01-10' }, { id: '2', system_id: 'h', kind: 'PHO', number: 'y', status: 'REJECTED', signed_on: null }, { id: '3', system_id: 'h', kind: 'PHO', number: 'z', status: 'SUBMITTED', signed_on: null }, { id: '4', system_id: 'a', kind: 'RFC', number: 'v', status: 'VOID', signed_on: null }],
    [{ system_id: 'a', kind: 'RFC', project_id: 'p', planned_on: '2026-02-01', owner_id: 'u', note: null }, { system_id: 'h', kind: 'PAC', project_id: 'p', planned_on: '2026-12-01', owner_id: null, note: null }],
    [{ s: 'a', k: 'MC', w: 'punch', n: 9, c: 'A' }, { s: 'a', k: 'RFSU', w: 'step', n: 2, c: null }, { s: 'a', k: 'RFSU', w: 'cert', n: 1, c: 'RFC' }, { s: 'a', k: 'PAC', w: 'cert', n: 1, c: 'x' }], '2026-01-20');
  assert.deepEqual(all.map((c) => `${c.sys.id}:${c.kind}:${c.state}:${c.n}`), ['a:MC:signed:0', 'a:RFC:ready:0', 'a:RFSU:blocked:2', 'a:PAC:waiting:0', 'a:FAC:early:0', 'h:PHO:sent:0', 'h:PAC:early:0', 'h:FAC:early:0']);
  assert.deepEqual(lib.nextOf(all).map((c) => c.kind), ['RFC', 'PHO']); assert.equal(lib.isLate(all[1], '2026-02-02'), true); assert.equal(lib.isLate(all[0], '2030-01-01'), false);
  for (const w of ['punch', 'inspection', 'wet', 'ncr', 'weld', 'weldtest', 'step', 'paper', 'defect', 'cert']) { const b = { s: 'a', k: 'MC', w, n: 3, c: w === 'cert' ? 'PAC' : 'A' }; assert.ok(lib.blockText(b)); assert.match(lib.blockHref(b, a), /^\/app\//); }
  for (const k of ['UTILITY', 'PROCESS', 'BUILDING', 'INFRA']) for (const s of lib.usualSteps({ kind: k, discipline: 'ZZZ' })) assert.ok(lib.kindsOf(k).includes(s.stage), `${k} ${s.title}`);
});

test('the warranty time runs from the last provisional acceptance, for the months of the contract', () => {
  const sys = (id, parent_id = null) => ({ id, project_id: 'p', parent_id, code: id, name: id, kind: 'UTILITY', discipline: null }), pac = (s, on) => ({ sys: s, kind: 'PAC', state: on ? 'signed' : 'blocked', cert: on ? { signed_on: on } : null });
  assert.equal(lib.warranty('p', [pac(sys('a'), null)], 24, '2026-06-01'), null);
  const w = lib.warranty('p', [pac(sys('a'), '2026-01-31'), pac(sys('b'), '2026-03-31'), pac(sys('b1', 'b'), '2026-05-01')], 6, '2026-06-30');
  assert.deepEqual([w.from, w.until, w.signed, w.systems, w.left], ['2026-03-31', '2026-09-30', 2, 2, 92]); assert.equal(Math.round(w.share), 50);
  assert.deepEqual([lib.addMonths('2026-01-31', 1), lib.addMonths('2027-08-31', 6), lib.addMonths('2026-05-15', 24)], ['2026-02-28', '2028-02-29', '2028-05-15']);
  assert.deepEqual([lib.monday('2026-12-24'), lib.monday('2026-12-21'), lib.monday('2026-12-27')], ['2026-12-21', '2026-12-21', '2026-12-21']);
  assert.deepEqual([{ result: 'pass', planned_on: '2026-01-01' }, { result: null, planned_on: '2026-01-01' }, { result: 'fail', planned_on: '2027-01-01' }, { result: null, planned_on: '2027-01-01' }].map((s) => lib.stepState(s, '2026-06-01')), ['done', 'late', 'again', 'plan']);
});

test('a joint list copied from Excel: titles in either language, inches, days', () => {
  const a = welds.parseWelds('İZOMETRİ\tKAYNAK NO\tÇAP\tSINIF\tKAYNAKÇI\tTARİH\tTİP\nL-101\t1\t6"\tP1\tK01\t20.12.2026\tBW\nL-101\t2\t2,5\tP1\t\t\tsoket\n\t3\t\t\t\t\t');
  assert.deepEqual([a.rows, a.skipped, a.error], [[{ line: 'L-101', number: '1', size_inch: 6, class: 'P1', welder: 'K01', welded_on: '2026-12-20', kind: 'butt' }, { line: 'L-101', number: '2', size_inch: 2.5, class: 'P1', kind: 'socket' }], 1, undefined]);
  assert.deepEqual(welds.parseWelds('L-1;7;4;P9;K02;2026-12-01').rows, [{ line: 'L-1', number: '7', size_inch: 4, class: 'P9', welder: 'K02', welded_on: '2026-12-01' }]);
  assert.match(welds.parseWelds('Line\tSize\nL\t2').error, /column for the line/); assert.ok(welds.parseWelds('').error && welds.parseWelds('L-1').error);
  const lots = [{ class_id: 'a', class_code: 'A', method: 'RT', pct: '10', welded: 10, required: 1, tested: 1, failed: 0, owed: 0 }, { class_id: 'b', class_code: 'B', method: 'RT', pct: 20, welded: 5, required: 3, tested: 1, failed: 1, owed: 2 }, { class_id: 'a', class_code: 'A', method: 'RT', pct: 10, welded: 4, required: 1, tested: 0, failed: 0, owed: 1 }];
  assert.deepEqual(welds.byClass(lots).map((x) => [x.code, x.welded, x.required, x.owed]), [['B', 5, 3, 2], ['A', 14, 2, 1]]);
});

test('every group of the alert center is really handed over, and every sentence has its Turkish', () => {
  const src = readFileSync(new URL('../src/lib/alerts.ts', import.meta.url), 'utf8'), more = /const more = Promise\.all\(\[([\s\S]*?)\n {2}\]\);/.exec(src)[1].split('\n').filter((l) => l.trim().startsWith('want(')).length;
  const names = /const \[([^\]]+)\] = await more;/.exec(src)[1].split(',').map((x) => x.trim());
  assert.equal(names.length, more); for (const n of names) assert.ok(src.includes(`A.push(...${n});`), n);
  for (const map of [lib.KIND_NAME, lib.STATE_NAME, lib.WITNESS, lib.SSTATE_NAME, lib.PKIND_NAME, lib.PSTATE_NAME, lib.DSTATUS_NAME, welds.WSTATE_NAME, welds.METHOD_NAME, welds.WKIND_NAME]) for (const v of Object.values(map)) assert.ok(TR[v], v);
  for (const k of ['UTILITY', 'BUILDING', 'INFRA']) for (const d of ['ELE', 'PIP', 'MEC', 'FPR', 'HVAC', 'INS']) for (const s of lib.usualSteps({ kind: k, discipline: d })) assert.ok(TR[s.title], s.title);
  for (const p of lib.USUAL_PAPERS) assert.ok(TR[p.title], p.title);
});
