// Block 6 · project and site: critical path, loops, NCR disposition, permit needs an approved risk assessment, wall.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { cpm, findCycle, parseCsvSchedule, parseMsProjectXml, parseXer, parsePredecessors, sCurve, earnedValue, safetyRates, noticeState, plannedPct } = await import('../src/lib/schedule.ts');
import { freshDb } from './db.mjs';

// ───────────── Pure functions ─────────────
test('critical path of a known network (forward and backward pass)', () => {
  // A(3) → B(2), A → C(4); B, C → D(1). Critical: A-C-D, B has 2 days of float, finish = day 8.
  const acts = [
    { id: 'A', start: '2027-01-04', duration: 3 }, { id: 'B', duration: 2 }, { id: 'C', duration: 4 }, { id: 'D', duration: 1 },
  ];
  const links = [{ pred: 'A', succ: 'B' }, { pred: 'A', succ: 'C' }, { pred: 'B', succ: 'D' }, { pred: 'C', succ: 'D' }];
  const r = cpm(acts, links);
  assert.deepEqual(r.critical, ['A', 'C', 'D']);
  assert.equal(r.rows.get('B').float, 2);
  assert.equal(r.rows.get('C').start, '2027-01-07');
  assert.equal(r.rows.get('C').finish, '2027-01-10');
  assert.equal(r.rows.get('D').start, '2027-01-11');
  assert.equal(r.finish, '2027-01-11');
  assert.equal(r.rows.get('B').lateFinish, '2027-01-10');
});

test('SS / FF links and lag', () => {
  const acts = [{ id: 'A', start: '2027-02-01', duration: 10 }, { id: 'B', duration: 4 }, { id: 'C', duration: 2 }];
  // B starts 2 days after A starts; C finishes 1 day after A finishes.
  const r = cpm(acts, [{ pred: 'A', succ: 'B', type: 'SS', lag: 2 }, { pred: 'A', succ: 'C', type: 'FF', lag: 1 }]);
  assert.equal(r.rows.get('B').start, '2027-02-03');
  assert.equal(r.rows.get('C').finish, '2027-02-11');
  assert.equal(r.finish, '2027-02-11');
  assert.deepEqual(r.critical, ['A', 'C']);
});

test('a loop is refused by the calculation', () => {
  const acts = [{ id: 'A', code: 'A10', duration: 1 }, { id: 'B', code: 'A20', duration: 1 }, { id: 'C', code: 'A30', duration: 1 }];
  const links = [{ pred: 'A', succ: 'B' }, { pred: 'B', succ: 'C' }, { pred: 'C', succ: 'A' }];
  assert.ok(findCycle(['A', 'B', 'C'], links));
  assert.throws(() => cpm(acts, links), /Dependency cycle/);
});

test('imports: CSV, MS Project XML, P6 XER', () => {
  const csv = parseCsvSchedule('kod;ad;başlangıç;bitiş;ağırlık;öncüller\nA10;Kazı;05.01.2027;09.01.2027;2;\nA20;Beton;;;3;"A10FS+1, A05SS"\n');
  assert.equal(csv.activities.length, 2);
  assert.equal(csv.activities[0].start, '2027-01-05');
  assert.deepEqual(csv.links[0], { pred: 'A10', succ: 'A20', type: 'FS', lag: 1 });
  assert.deepEqual(parsePredecessors('A10SS-2; B'), [{ code: 'A10', type: 'SS', lag: -2 }, { code: 'B', type: 'FS', lag: 0 }]);

  const xml = `<Project><Tasks>
    <Task><UID>0</UID><Name>Project</Name><Summary>1</Summary></Task>
    <Task><UID>1</UID><ID>1</ID><Name>Kazı</Name><WBS>1.1</WBS><Start>2027-01-05T08:00:00</Start><Finish>2027-01-09T17:00:00</Finish><PercentComplete>40</PercentComplete></Task>
    <Task><UID>2</UID><ID>2</ID><Name>Temel</Name><WBS>1.2</WBS><Start>2027-01-10T08:00:00</Start><Finish>2027-01-15T17:00:00</Finish>
      <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>3</Type><LinkLag>9600</LinkLag></PredecessorLink></Task>
  </Tasks></Project>`;
  const m = parseMsProjectXml(xml);
  assert.deepEqual(m.activities.map((a) => a.code), ['1.1', '1.2']);
  assert.equal(m.activities[0].progress, 40);
  assert.deepEqual(m.links, [{ pred: '1.1', succ: '1.2', type: 'SS', lag: 2 }]);

  const xer = ['ERMHDR\t19.12', '%T\tTASK', '%F\ttask_id\ttask_code\ttask_name\ttarget_start_date\ttarget_end_date\ttask_type\tphys_complete_pct',
    '%R\t11\tA100\tMobilizasyon\t2027-01-04 08:00\t2027-01-06 17:00\tTT_Task\t100', '%R\t12\tM900\tBitiş\t2027-01-20 17:00\t2027-01-20 17:00\tTT_FinMile\t0',
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt', '%R\t1\t12\t11\tPR_FS\t16'].join('\n');
  const x = parseXer(xer);
  assert.equal(x.activities[1].duration, 0);
  assert.deepEqual(x.links, [{ pred: 'A100', succ: 'M900', type: 'FS', lag: 2 }]);
});

test('S-curve, earned value, safety rates, notice period', () => {
  assert.equal(plannedPct('2027-01-01', '2027-01-10', '2027-01-05'), 50);
  const acts = [{ id: 'a', weight: 1, start: '2027-01-01', finish: '2027-01-10' }, { id: 'b', weight: 3, start: '2027-01-11', finish: '2027-01-20' }];
  const pts = sCurve(acts, [{ activity_id: 'a', as_of: '2027-01-08', pct: 60 }], { today: '2027-01-09' });
  assert.equal(pts[0].planned, 0);
  assert.equal(pts.at(-1).planned, 100);
  assert.equal(pts.find((p) => p.date === '2027-01-07').actual, 0);
  assert.equal(pts.find((p) => p.date === '2027-01-14').actual, null);
  const ev = earnedValue(1000, 50, 40, 500);
  assert.equal(ev.ev, 400); assert.equal(ev.spi, 0.8); assert.equal(ev.cpi, 0.8);
  assert.deepEqual(safetyRates(500000, 1, 2), { ltifr: 2, trir: 0.8 });
  assert.equal(noticeState('2027-01-01', 28, null, '2027-01-25').state, 'soon');
  assert.equal(noticeState('2027-01-01', 28, null, '2027-02-01').state, 'late');
  assert.equal(noticeState('2027-01-01', 28, '2027-02-05', '2027-02-10').state, 'given_late');
});

// ───────────── Database rules ─────────────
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
const rows = async (uid, sql, p) => (await as(uid, sql, p)).rows;
const admin = await user('admin_ps', 'admin');
const eng = await user('eng_ps');
const hse = await user('hse_ps');
const p = (await rows(eng, `insert into projects(job_no,name) values ('PS1','Saha') returning id`))[0].id;

test('the database refuses a loop of links and keeps the baseline', async () => {
  const s = (await rows(eng, `insert into pl_schedules(project_id,name) values ($1,'Ana program') returning id`, [p]))[0].id;
  const act = async (code, start, dur) => (await rows(eng, `insert into pl_activities(schedule_id,code,name,start_date,duration) values ($1,$2,$2,$3,$4) returning id, finish_date`, [s, code, start, dur]))[0];
  const a = await act('A10', '2027-01-04', 3), b = await act('A20', '2027-01-07', 2), c = await act('A30', '2027-01-09', 1);
  assert.equal(a.finish_date.toISOString().slice(0, 10), '2027-01-06');
  const link = (x, y) => as(eng, `insert into pl_links(pred_id,succ_id) values ($1,$2)`, [x.id, y.id]);
  await link(a, b); await link(b, c);
  await assert.rejects(link(c, a), /Dependency loop/);
  await assert.rejects(as(eng, `update pl_activities set bl_finish = '2027-02-01' where id=$1`, [a.id]), /baseline changes only/);
  assert.equal((await rows(eng, `select pl_set_baseline($1) n`, [s]))[0].n, 1);
  assert.equal((await one(`select bl_finish from pl_activities where id=$1`, [a.id])).bl_finish.toISOString().slice(0, 10), '2027-01-06');
  // weekly cumulative progress rolls up and never goes backwards
  await as(eng, `insert into pl_progress(activity_id,as_of,pct) values ($1,'2027-01-05',30)`, [a.id]);
  await as(eng, `insert into pl_progress(activity_id,as_of,pct) values ($1,'2027-01-12',80)`, [a.id]);
  await assert.rejects(as(eng, `insert into pl_progress(activity_id,as_of,pct) values ($1,'2027-01-19',50)`, [a.id]), /cannot be less than|returns to itself|cannot/);
  assert.equal(Number((await one(`select progress from pl_activities where id=$1`, [a.id])).progress), 80);
});

test('an NCR does not close without a disposition', async () => {
  const n = (await rows(eng, `insert into ncr(project_id,number,title,status) values ($1,'NCR-PS-1','Derz','approval') returning id`, [p]))[0].id;
  await assert.rejects(as(eng, `update ncr set status='closed' where id=$1`, [n]), /without a decision/);
  await assert.rejects(as(eng, `update ncr set disposition='use_as_is', status='closed' where id=$1`, [n]), /justification/);
  await assert.rejects(as(eng, `update ncr set effectiveness_result='effective' where id=$1`, [n]), /after the NCR is closed/);
  await as(eng, `update ncr set disposition='rework', containment='Bölge kapatıldı' where id=$1`, [n]);
  await as(eng, `update ncr set status='closed' where id=$1`, [n]);
  const r = await one(`select disposition_by, effectiveness_due from ncr where id=$1`, [n]);
  assert.equal(r.disposition_by, eng);
  assert.ok(r.effectiveness_due);
  await assert.rejects(as(eng, `update ncr set disposition='scrap' where id=$1`, [n]), /cannot be changed|does not change|cannot be edited/i);
  await as(eng, `update ncr set effectiveness_result='effective' where id=$1`, [n]);
  assert.equal((await one(`select effectiveness_by from ncr where id=$1`, [n])).effectiveness_by, eng);
});

test('a work permit opens only with an approved risk assessment; closing records who and when', async () => {
  const ra = (await rows(hse, `insert into hse_risk_assessments(project_id,title) values ($1,'Kaynak işi JSA') returning id`, [p]))[0].id;
  const permit = async (type, from, to, status = 'draft', raId = null) => (await rows(eng,
    `insert into work_permits(project_id,number,permit_type,location,valid_from,valid_to,status,risk_assessment_id) values ($1,$2,$3,'Blok A kat 2',$4,$5,$6,$7) returning id`,
    [p, `PTW-${Math.random().toString(36).slice(2, 8)}`, type, from, to, status, raId]))[0].id;
  await assert.rejects(permit('hot', '2027-01-05T08:00Z', '2027-01-05T17:00Z', 'open'), /approved risk assessment/);
  const w = await permit('hot', '2027-01-05T08:00Z', '2027-01-05T17:00Z', 'draft', ra);
  await assert.rejects(as(eng, `update work_permits set status='open' where id=$1`, [w]), /approved risk assessment/);
  // the preparer cannot approve; an empty or uncontrolled assessment cannot be approved
  await assert.rejects(as(hse, `update hse_risk_assessments set status='approved' where id=$1`, [ra]), /person who prepared the risk assessment/);
  await assert.rejects(as(eng, `update hse_risk_assessments set status='approved' where id=$1`, [ra]), /At least one/);
  await as(hse, `insert into hse_risk_items(assessment_id,hazard,likelihood,severity,controls) values ($1,'Yangın',4,5,'Yangın gözcüsü, battaniye')`, [ra]);
  await assert.rejects(as(eng, `update hse_risk_assessments set status='approved' where id=$1`, [ra]), /15/);
  await as(hse, `update hse_risk_items set residual_likelihood=1, residual_severity=5 where assessment_id=$1`, [ra]);
  await as(eng, `update hse_risk_assessments set status='approved' where id=$1`, [ra]);
  await assert.rejects(as(hse, `insert into hse_risk_items(assessment_id,hazard,likelihood,severity,controls) values ($1,'x',1,1,'y')`, [ra]), /cannot be changed|does not change|cannot be edited/i);
  await as(eng, `update work_permits set status='open' where id=$1`, [w]);
  // overlap warning with a confined-space permit at the same place and time
  const w2 = await permit('confined', '2027-01-05T12:00Z', '2027-01-05T20:00Z', 'draft', ra);
  assert.equal((await rows(eng, `select * from v_ptw_conflicts where id=$1`, [w])).length, 1);
  await assert.rejects(as(eng, `update work_permits set status='closed' where id=$1`, [w2]), /Only an open or suspended/);
  await as(eng, `update work_permits set status='closed' where id=$1`, [w]);
  const c = await one(`select closed_by, closed_at from work_permits where id=$1`, [w]);
  assert.equal(c.closed_by, eng); assert.ok(c.closed_at);
  await assert.rejects(as(eng, `update work_permits set location='x' where id=$1`, [w]), /cannot be changed|does not change|cannot be edited/i);
});

test('change event notice: claim needs a notice; due date follows the notice period', async () => {
  const e = (await rows(eng, `insert into fin_change_events(project_id,number,title,aware_date) values ($1,'CE-PS-1','Zemin farkı','2027-03-01') returning id, notice_due, notice_days`, [p]))[0];
  assert.equal(e.notice_days, 28);
  assert.equal(e.notice_due.toISOString().slice(0, 10), '2027-03-29');
  await assert.rejects(as(eng, `update fin_change_events set claim_status='submitted' where id=$1`, [e.id]), /claim_needs_notice/);
  await as(eng, `update fin_change_events set notice_date='2027-03-20', claim_status='submitted', eot_days=14 where id=$1`, [e.id]);
});

test('LTIFR and TRIR come from incidents and timesheet man-hours', async () => {
  await as(eng, `insert into timesheets(project_id,work_date,crew,headcount,hours) values ($1,'2027-01-05','Kaba',125,8)`, [p]);   // 1 000 man-hours
  await as(eng, `insert into hse_events(project_id,number,event_type,description,event_date) values ($1,'HSE-PS-1','lti','Düşme','2027-01-05'), ($1,'HSE-PS-2','medical','Kesik','2027-01-05')`, [p]);
  const r = (await rows(eng, `select * from hse_rates($1)`, [p]))[0];
  assert.equal(Number(r.man_hours), 1000);
  assert.equal(Number(r.ltifr), 1000);
  assert.equal(Number(r.trir), 400);
});

test('another organisation sees nothing and cannot link into it', async () => {
  const other = await user('other_ps');
  await db.query('delete from org_members where user_id = $1', [other]);
  const orgB = (await as(admin, `select create_organization_for('Other PS', 'other_ps@example.com') v`)).rows[0].v;
  assert.ok(orgB);
  for (const t of ['pl_schedules', 'pl_activities', 'pl_links', 'pl_progress', 'hse_risk_assessments', 'hse_risk_items']) {
    assert.equal((await rows(other, `select * from ${t}`)).length, 0, t);
  }
  const sA = (await one(`select id from pl_schedules limit 1`)).id;
  await assert.rejects(as(other, `insert into pl_activities(schedule_id,code,name) values ($1,'X','x')`, [sA]), /row-level security|another organisation|not authorised/);
  await assert.rejects(as(other, `insert into pl_schedules(project_id,name) values ($1,'x')`, [p]), /row-level security|another organisation/);
  assert.equal(Number((await rows(other, `select * from hse_rates($1)`, [p]))[0].lti), 0);
});
