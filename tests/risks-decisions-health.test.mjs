// 0151: project risks, boards and their decisions, the health of the master data, closing a project.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, first_name, status, role) values ($1,$2,$4,'active',$3) on conflict (id) do update set status='active', role=$3, first_name=$4`, [id, `${name}@example.com`, role, name]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), planner = await user('planner'), clerk = await user('clerk'), chair = await user('chair'), member = await user('member'), secretary = await user('secretary');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, day = (n) => addDays(today, n);
const profile = async (uid, code, keys) => {
  await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id=$1)`, [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3)', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
await profile(planner, 'planner_x', ['rapor.risks.view', 'rapor.risks.change', 'anaveri.health.view', 'anaveri.health.change', 'anaveri.projects.change', 'procurement.po_line.unit_price.view']);
await profile(clerk, 'clerk_x', ['rapor.risks.create', 'rapor.decisions.create']);
for (const [u, c] of [[chair, 'chair_x'], [member, 'member_x'], [secretary, 'secretary_x']]) await profile(u, c, []);
const site = async (no, more = {}) => (await one(`insert into projects(job_no, name, org_id, country, is_active) values ($1,$1,$2,'TR',$3) returning id`, [no, org, more.active ?? true])).id;
const s1 = await site('S1'), s2 = await site('S2');
for (const [c, r] of [['EUR', 40], ['USD', 32]]) await db.query('insert into exchange_rates(currency, rate_date, rate_try) values ($1,$2,$3) on conflict (rate_date, currency) do update set rate_try = excluded.rate_try', [c, today, r]);
const save = async (p, uid = planner) => (await as(uid, 'select rk_save($1) id', [JSON.stringify(p)]))[0].id;
const risk = (id) => one('select *, review_on::text, reviewed_on::text, ended_on::text, action_done::text from rk_risks where id=$1', [id]);
const told = async (uid) => (await db.query('select event, title from notifications where user_id=$1 order by created_at, event', [uid])).rows.map((x) => `${x.event}: ${x.title}`);

// ───────────── Risks ─────────────
test('anybody with the right may report a risk; it gets a number, an owner and a day for the next look', async () => {
  const id = await save({ title: '  Ground water in the second basement  ', project: s1, kind: 'ground', chance: 4, amount: '1200000', currency: 'TRY', days: '20', owner: planner }, clerk), r = await risk(id);
  assert.equal(r.number, 'R-0001'); assert.equal(r.title, 'Ground water in the second basement'); assert.equal(r.owner_id, planner); assert.equal(r.review_on, day(14)); assert.equal(r.created_by, clerk);
  assert.deepEqual(await told(planner), ['risk: You look after risk R-0001']);
  const own = await save({ title: 'Strike at the port' }, clerk); assert.equal((await risk(own)).number, 'R-0002'); assert.equal((await risk(own)).owner_id, clerk); assert.equal((await risk(own)).review_on, day(30));
  await assert.rejects(save({ title: 'No right' }, chair), /not authorised to report/); await assert.rejects(save({ title: ' ' }), /Write what may go wrong/);
});

test('without the right to see them all a person sees the own risks and the ones to look after', async () => {
  assert.equal((await as(clerk, 'select id from rk_risks')).length, 2); assert.equal((await as(planner, 'select id from rk_risks')).length, 2); assert.equal((await as(chair, 'select id from rk_risks')).length, 0);
  assert.equal((await as(clerk, 'select id from rk_notes')).length, 2); assert.equal((await as(chair, 'select id from rk_notes')).length, 0);
  assert.equal((await as(clerk, `update rk_risks set chance = 1 returning id`)).length, 0);
});

test('each look leaves a line, moves the next look and may close the measure', async () => {
  const id = await save({ title: 'Crane breaks down', project: s1, chance: 3, amount: 500000, days: 5, action: 'Agree on a second crane', action_due: day(10), owner: planner });
  await as(planner, 'select rk_review($1,$2)', [id, JSON.stringify({ chance: 2, amount: 400000, days: 5, note: 'Second crane agreed', action_done: true })]);
  let r = await risk(id); assert.equal(r.chance, 2); assert.equal(Number(r.amount), 400000); assert.equal(r.reviewed_on, today); assert.equal(r.review_on, day(30)); assert.equal(r.action_done, today);
  const n = (await db.query('select chance, amount::float amount, note from rk_notes where risk_id=$1 order by created_at', [id])).rows; assert.deepEqual(n, [{ chance: 3, amount: 500000, note: null }, { chance: 2, amount: 400000, note: 'Second crane agreed' }]);
  await assert.rejects(as(planner, 'select rk_review($1,$2)', [id, JSON.stringify({ next: today })]), /must be after today/);
  await assert.rejects(as(clerk, 'select rk_review($1,$2)', [id, '{}']), /not authorised/);
  await save({ id, title: 'Crane breaks down', project: s1, chance: 2, amount: 400000, currency: 'TRY', days: 5, action: 'Agree on a second crane', owner: planner }); r = await risk(id); assert.equal(r.action_done, today); // nothing changed: no new line
  assert.equal((await db.query('select 1 from rk_notes where risk_id=$1', [id])).rows.length, 2);
});

test('a risk ends with one line on how, and can be opened again', async () => {
  const id = await save({ title: 'Heavy rain in the week of the pour', project: s1, amount: 100000, currency: 'TRY' });
  await assert.rejects(as(planner, 'select rk_end($1,$2,$3)', [id, 'happened', '{}']), /how it ended/);
  await as(planner, 'select rk_end($1,$2,$3)', [id, 'happened', JSON.stringify({ amount: 60000, days: 2, note: 'Two days lost' })]);
  let r = await risk(id); assert.equal(r.status, 'happened'); assert.equal(Number(r.real_amount), 60000); assert.equal(r.real_days, 2); assert.equal(r.ended_on, today);
  await assert.rejects(save({ id, title: 'x' }), /has ended/); await as(planner, 'select rk_end($1,$2)', [id, 'open']); r = await risk(id); assert.equal(r.status, 'open'); assert.equal(r.ended_on, null); assert.equal(r.real_amount, null);
});

test('the records speak up: a late finish with its penalty, until somebody writes it down or puts it aside', async () => {
  const c = (await one(`insert into fin_prime_contracts(org_id, project_id, number, title, client_name, currency, start_date, end_date, status) values ($1,$2,'C-1','Main','Client','TRY',$3,$4,'active') returning id`, [org, s1, day(-200), day(100)])).id;
  await db.query(`insert into fin_prime_sov(org_id, contract_id, code, description, amount) values ($1,$2,'1','All',10000000)`, [org, c]);
  await db.query(`insert into ct_terms(contract_id, org_id, project_id, form, notice_days, confirm_days, delay_rate_pct, delay_cap_pct) values ($1,$2,$3,'fidic1999',28,7,0.05,2) on conflict (contract_id) do update set delay_rate_pct = 0.05, delay_cap_pct = 2`, [c, org, s1]);
  const sch = (await one(`insert into pl_schedules(org_id, project_id, name) values ($1,$2,'Main') returning id`, [org, s1])).id;
  await db.query(`insert into pl_activities(org_id, schedule_id, code, name, start_date, finish_date, progress) values ($1,$2,'A1','Work',$3,$4,40)`, [org, sch, day(-100), day(130)]);
  const signals = async (uid = planner) => (await as(uid, 'select rk_signals() v'))[0].v;
  let s = (await signals()).find((x) => x.key === `late:${s1}`); assert.equal(s.days, 30); assert.equal(s.amount, 150000); assert.equal(s.cur, 'TRY'); // 30 days × 0.05 % of 10 million
  assert.deepEqual(await signals(clerk), []);
  const id = await save({ title: 'The work ends after the contract', project: s1, kind: 'time', chance: 4, amount: 150000, days: 30, source: s.key, link: s.href });
  assert.equal((await signals()).some((x) => x.key === s.key), false); await as(planner, 'select rk_end($1,$2,$3)', [id, 'closed', JSON.stringify({ note: 'Extension agreed' })]);
  assert.equal((await signals()).some((x) => x.key === s.key), true); await as(planner, 'select rk_pass($1,$2,$3)', [s.key, day(20), 'Extension is being written']);
  assert.equal((await signals()).some((x) => x.key === s.key), false); await assert.rejects(as(clerk, 'select rk_pass($1,$2)', [s.key, day(20)]), /not authorised/);
  await db.query('update rk_passed set until = $1', [day(-1)]); assert.equal((await signals()).some((x) => x.key === s.key), true);
});

test('the money set aside is the budget of the code named in the settings', async () => {
  await db.query(`insert into fin_settings(org_id, project_id, currency, contingency_wps) values ($1,$2,'TRY','99')`, [org, s1]);
  await db.query(`insert into budget_lines(org_id, project_id, wps_code, budget_item, original_amount, approved_changes, currency) values ($1,$2,'99','B99',500000,-100000,'TRY')`, [org, s1]);
  const r = (await as(admin, 'select project_id, currency, amount::float amount, booked from rk_reserves()')).find((x) => x.project_id === s1); assert.deepEqual(r, { project_id: s1, currency: 'TRY', amount: 400000, booked: false });
  assert.equal((await as(chair, 'select * from rk_reserves()')).length, 0);
});

// ───────────── Boards ─────────────
const boardOf = (p = {}) => ({ name: 'Board of directors', kind: 'board', short: 'YK', every: 90, members: [{ person: chair, duty: 'chair' }, { person: member, duty: 'member' }, { person: secretary, duty: 'secretary' }], ...p });
const setUp = async (p, uid = admin) => (await as(uid, 'select bd_board_save($1) id', [JSON.stringify(boardOf(p))]))[0].id;
const ask = async (board, p = {}, uid = clerk) => (await as(uid, 'select bd_ask($1) id', [JSON.stringify({ board, title: 'Buy a second tower crane', reason: 'The first one is full', project: s1, amount: 9000000, currency: 'TRY', needed_on: day(20), ...p })]))[0].id;
const topic = (id) => one('select *, decided_on::text, due_on::text, done_on::text, needed_on::text, registry_on::text from bd_decisions where id=$1', [id]);
let yk;

test('a board has members, a short code and its own people see what it decides', async () => {
  yk = await setUp({}); assert.equal((await db.query('select 1 from bd_members where board_id=$1', [yk])).rows.length, 3);
  await assert.rejects(setUp({ name: 'Another' }), /uses this short code/); await assert.rejects(setUp({ short: 'X Y' }), /short code of letters/); await assert.rejects(setUp({ short: 'ZZ', members: [] }), /Choose the members/); await assert.rejects(setUp({ short: 'ZZ' }, clerk), /not authorised/);
  const id = await ask(yk); assert.equal((await topic(id)).status, 'waiting'); assert.deepEqual(await told(chair), ['board: A topic waits for Board of directors']);
  for (const [u, n] of [[clerk, 1], [member, 1], [planner, 0], [admin, 1]]) assert.equal((await as(u, 'select id from bd_decisions')).length, n);
  await assert.rejects(ask(yk, {}, planner), /not authorised/); await assert.rejects(ask(yk, { title: '' }), /what the board should decide/);
});

test('a meeting is recorded, the topic gets its number, its owner is told and those present have to sign', async () => {
  const id = await ask(yk, { title: 'Open a branch in Erbil' });
  await assert.rejects(as(member, 'select bd_meeting_save($1)', [JSON.stringify({ board: yk, on: today, held: true, present: [chair] })]), /not authorised/);
  await assert.rejects(as(secretary, 'select bd_meeting_save($1)', [JSON.stringify({ board: yk, on: today, held: true })]), /Mark who was there/); await assert.rejects(as(secretary, 'select bd_meeting_save($1)', [JSON.stringify({ board: yk, on: day(3), held: true, present: [chair] })]), /coming day/);
  const plan = (await as(secretary, 'select bd_meeting_save($1) id', [JSON.stringify({ board: yk, on: today, place: 'Head office' })]))[0].id; assert.ok((await told(member)).some((x) => x.startsWith('board: Board of directors meets on')));
  const text = { body: 'The branch is opened.', owner: planner, due: day(30), registry: true, against: [member], meeting: plan };
  await assert.rejects(as(secretary, 'select bd_decide($1,$2,$3)', [id, 'decided', JSON.stringify(text)]), /as held first/);
  await as(secretary, 'select bd_meeting_save($1)', [JSON.stringify({ id: plan, on: today, held: true, present: [chair, member, secretary], minutes: 'All were there.' })]);
  await assert.rejects(as(secretary, 'select bd_decide($1,$2,$3)', [id, 'decided', JSON.stringify({ ...text, body: ' ' })]), /text of the decision/); await assert.rejects(as(clerk, 'select bd_decide($1,$2,$3)', [id, 'decided', JSON.stringify(text)]), /not authorised/);
  await as(secretary, 'select bd_decide($1,$2,$3)', [id, 'decided', JSON.stringify(text)]);
  const d = await topic(id), year = today.slice(0, 4); assert.equal(d.number, `YK-${year}/01`); assert.equal(d.way, 'meeting'); assert.equal(d.registry, 'needed'); assert.equal(d.due_on, day(30));
  const s = (await db.query('select person_id, vote, signed_on from bd_signs where decision_id=$1', [id])).rows; assert.equal(s.length, 2); assert.equal(s.find((x) => x.person_id === member).vote, 'against'); // the secretary does not vote
  assert.ok((await told(planner)).includes('board: A decision of Board of directors is yours to carry out')); assert.ok((await told(clerk)).includes('board: Board of directors has decided'));
  assert.equal((await as(planner, 'select id from bd_decisions')).length, 1); // the owner sees the own decision only
  await as(member, 'select bd_sign($1,$2,$3)', [id, member, today]); await assert.rejects(as(member, 'select bd_sign($1,$2,$3)', [id, chair, today]), /not authorised/); await as(secretary, 'select bd_sign($1,$2,$3)', [id, chair, today]);
  assert.equal((await db.query('select 1 from bd_signs where decision_id=$1 and signed_on is null', [id])).rows.length, 0); await assert.rejects(as(secretary, 'select bd_sign($1,$2,$3)', [id, planner, today]), /did not take part/);
  await as(planner, 'select bd_step($1,$2)', [id, 'registered']); assert.equal((await topic(id)).registry, 'done');
  await assert.rejects(as(planner, 'select bd_step($1,$2)', [id, 'done']), /what was done/); await as(planner, 'select bd_step($1,$2,$3)', [id, 'done', JSON.stringify({ note: 'Registered in Erbil' })]); assert.equal((await topic(id)).status, 'done');
  await as(secretary, 'select bd_step($1,$2,$3)', [id, 'reopen', JSON.stringify({ due: day(40) })]); assert.equal((await topic(id)).status, 'decided'); assert.equal((await topic(id)).due_on, day(40));
});

test('without a meeting the paper goes round, a topic may be turned down, put off or taken back', async () => {
  const a = await ask(yk, { title: 'Guarantee letter for the bank' }), b = await ask(yk, { title: 'Sponsor a football team' }), c = await ask(yk, { title: 'Change the auditor' }), year = today.slice(0, 4);
  await as(chair, 'select bd_decide($1,$2,$3)', [a, 'decided', JSON.stringify({ body: 'The letter is given.', on: today })]); assert.equal((await topic(a)).number, `YK-${year}/02`); assert.equal((await topic(a)).way, 'circulation'); assert.equal((await db.query('select 1 from bd_signs where decision_id=$1', [a])).rows.length, 2);
  await as(chair, 'select bd_decide($1,$2,$3)', [b, 'rejected', JSON.stringify({ body: 'Not this year.' })]); assert.equal((await topic(b)).owner_id, null); assert.ok((await told(clerk)).includes('board: Board of directors has turned it down'));
  await as(chair, 'select bd_decide($1,$2)', [c, 'later']); await as(chair, 'select bd_decide($1,$2)', [c, 'later']); assert.equal((await topic(c)).moved, 2); assert.equal((await topic(c)).status, 'waiting');
  await as(clerk, 'select bd_step($1,$2)', [c, 'withdraw']); assert.equal((await topic(c)).status, 'withdrawn'); await assert.rejects(as(chair, 'select bd_decide($1,$2,$3)', [c, 'decided', JSON.stringify({ body: 'x' })]), /already decided/);
  await assert.rejects(as(admin, `insert into bd_decisions(board_id, title, asked_on) values ($1,'x',core_today())`, [yk]), /row-level security/);
});

// ───────────── Data health ─────────────
const health = async (uid = planner) => { const v = (await as(uid, 'select dh_state() v'))[0].v; return { ...v, of: (k) => v.checks.find((c) => c.key === k) ?? { n: 0, skipped: 0, rows: [], out: [] } }; };

test('a role nobody holds, a double tax number and a project without a plan are found and named', async () => {
  assert.equal((await one(`select count(*)::int n from approval_matrix where org_id is null and role_name = 'cost_control'`)).n > 0, true);   // the standard steps belong to no organisation
  let h = await health(); assert.ok(h.of('role_empty').rows.some((r) => r.ref === 'cost_control'));
  await db.query(`insert into user_roles(org_id, user_id, role_name, project_id) values ($1,$2,'cost_control',$3)`, [org, planner, s1]); h = await health();
  assert.equal(h.of('role_empty').rows.some((r) => r.ref === 'cost_control'), false); assert.equal(h.of('role_part').rows.find((r) => r.ref === 'cost_control').a.projects.includes('S2'), true);
  await db.query(`update user_roles set project_id = null where role_name = 'cost_control'`); assert.equal((await health()).of('role_part').rows.some((r) => r.ref === 'cost_control'), false);
  for (const n of ['Steel One', 'Steel One Ltd']) await db.query(`insert into vendors(org_id, name, vendor_type, tax_no, country) values ($1,$2,'supplier','1234567890',$3)`, [org, n, n === 'Steel One' ? 'TR' : 'DE']).catch(async () => { await db.query(`insert into vendors(org_id, name, vendor_type, tax_no) values ($1,$2,'supplier',$3)`, [org, n, '1234567890 ']); });
  h = await health(); assert.equal(h.of('vendor_twin').rows[0].a.n, 2);
  for (const c of ['SHR.1', 'SHR.2']) await db.query(`insert into stock_codes(org_id, code, description, status) values (null,$1,'Shared bolt M20','approved')`, [c]);
  assert.equal((await health()).of('code_twin').rows.find((r) => r.ref === 'SHR.1').a.codes, 'SHR.1, SHR.2');
  const g = h.of('project_gap').rows.find((r) => r.ref === s2); assert.deepEqual(g.a.missing, ['contract', 'budget', 'plan', 'store', 'places']); assert.deepEqual((await as(clerk, 'select dh_state() v'))[0].v.checks, []);
});

test('the only holder of a role on leave without a deputy is seen a week ahead', async () => {
  const e = (await one(`insert into hr_employees(org_id, user_id, reg_no, first_name, last_name, start_date) values ($1,$2,'E1','Plan','Ner',$3) returning id`, [org, planner, day(-500)])).id;
  await db.query(`insert into hr_leaves(org_id, employee_id, kind, start_date, end_date, days, status) values ($1,$2,'annual',$3,$4,5,'approved')`, [org, e, day(3), day(9)]);
  const r = (await health()).of('role_away').rows.find((x) => x.ref === 'cost_control'); assert.equal(r.a.who, 'Plan Ner'); assert.equal(r.a.until, day(9));
  await db.query(`insert into delegations(org_id, from_user, to_user, role_name, start_date, end_date) values ($1,$2,$3,'cost_control',$4,$5)`, [org, planner, clerk, day(3), day(9)]); assert.equal((await health()).of('role_away').rows.length, 0);
});

test('a finding that is right as it is leaves the list with a reason, and the daily count follows', async () => {
  await db.query(`select dh_daily()`); const before = (await one(`select n from dh_counts where key='project_gap' and org_id=$1`, [org])).n;
  await assert.rejects(as(planner, 'select dh_skip($1,$2,$3)', ['project_gap', s2, ' ']), /right as it is/); await assert.rejects(as(clerk, 'select dh_skip($1,$2,$3)', ['project_gap', s2, 'x']), /not authorised/);
  await as(planner, 'select dh_skip($1,$2,$3)', ['project_gap', s2, 'Not started yet']); let h = await health(); assert.equal(h.of('project_gap').rows.some((r) => r.ref === s2), false); assert.equal(h.of('project_gap').out[0].note, 'Not started yet');
  await db.query(`select dh_daily()`); assert.equal((await one(`select n from dh_counts where key='project_gap' and org_id=$1`, [org]))?.n ?? 0, before - 1); assert.equal((await health()).before.project_gap ?? 0, before - 1);
  await as(planner, 'select dh_skip($1,$2,null)', ['project_gap', s2]); h = await health(); assert.equal(h.of('project_gap').rows.some((r) => r.ref === s2), true);
});

// ───────────── Closing ─────────────
const state = async (p, uid = admin) => (await as(uid, 'select pc_state($1) v', [p]))[0].v[0];

test('closing lists what is open, lays out the steps and asks for a reason when something is left', async () => {
  const s3 = await site('S3'); await db.query(`insert into ncr(org_id, project_id, number, title, status) values ($1,$2,'NCR-1','Crack','open')`, [org, s3]).catch(async () => db.query(`insert into ncr(org_id, project_id, number, description, status) values ($1,$2,'NCR-1','Crack','open')`, [org, s3]));
  await db.query(`insert into fin_bonds(org_id, bond_type, direction, project_id, amount, currency, issue_date, expiry_date, status) values ($1,'performance','given',$2,250000,'TRY',$3,$4,'active')`, [org, s3, day(-300), day(60)]);
  let s = await state(s3); assert.deepEqual(s.rows.map((r) => r.key), ['bond_out', 'ncr', 'lesson']); assert.deepEqual(s.rows[0].sums, { TRY: 250000 }); assert.equal(s.since, null);
  await as(planner, 'select pc_start($1,$2,$3)', [s3, today, JSON.stringify([{ key: 'sgk', title: 'Clearance of the site from the social security', sort: 10, owner: clerk, due: day(20) }, { key: 'archive', title: 'Archive', sort: 20 }])]);
  s = await state(s3); assert.equal(s.since, today); assert.equal(s.steps_open, 2); assert.deepEqual((await told(clerk)).slice(-1), ['project_closing: S3 is being closed. Your steps: 1']);
  await assert.rejects(as(clerk, 'select pc_start($1,$2)', [s3, today]), /not authorised/); await assert.rejects(as(planner, 'select pc_close($1)', [s3]), /still open/);
  const step = async (key) => (await one('select id from pc_steps where project_id=$1 and key=$2', [s3, key])).id;
  await assert.rejects(as(clerk, 'select pc_step($1,$2)', [await step('archive'), 'done']), /not authorised/); await as(clerk, 'select pc_step($1,$2,$3,$4)', [await step('sgk'), 'done', today, 'The letter came']); assert.equal((await state(s3)).steps_open, 1);
  await assert.rejects(as(planner, 'select pc_step($1,$2)', [await step('archive'), 'skipped']), /why this step/); await as(planner, 'select pc_step($1,$2,null,$3)', [await step('archive'), 'skipped', 'Kept by the client']); assert.equal((await state(s3)).steps_open, 0);
  await as(planner, 'select pc_close($1,$2)', [s3, 'The bond is returned at the end of the warranty']);
  s = await state(s3); assert.equal(s.active, false); assert.equal(s.closed_on, today); assert.equal(s.closed_by, planner); assert.match(s.note, /warranty/); assert.equal((await db.query('select is_active from projects where id=$1', [s3])).rows[0].is_active, false);
  await as(planner, 'select pc_reopen($1)', [s3]); s = await state(s3); assert.equal(s.active, true); assert.equal(s.closed_on, null); assert.equal(s.since, null);
});

test('an empty person column opens no door', async () => {
  // `x = null` is neither true nor false, so a refusal written as "if not (… or person = me)" lets everybody through while nobody is named.
  const id = await save({ title: 'Nobody looks after it', project: s1 }); await db.query('update rk_risks set owner_id = null, created_by = $2 where id = $1', [id, planner]);
  await assert.rejects(as(clerk, 'select rk_review($1,$2)', [id, '{}']), /not authorised/); await assert.rejects(as(clerk, 'select rk_end($1,$2,$3)', [id, 'closed', JSON.stringify({ note: 'x' })]), /not authorised/); await assert.rejects(save({ id, title: 'Mine now' }, clerk), /not authorised/);
  const punch = (await one(`insert into qc_punch(org_id, project_id, number, title, created_by) values ($1,$2,'PCH-9','Scratched door',$3) returning id`, [org, s1, planner])).id;
  await profile(member, 'site_x', ['qaqc.qc_punch.change']); await assert.rejects(as(member, `update qc_punch set status = 'CLOSED' where id = $1`, [punch]), /PUNCH: only/);
  await db.query(`update qc_punch set status = 'CLOSED' where id = $1`, [punch]); assert.equal((await one('select status from qc_punch where id=$1', [punch])).status, 'CLOSED'); // the daily jobs have no user
});

test('every morning each due look, decision and step sends one message', async () => {
  const id = await save({ title: 'Late permit', project: s1, owner: clerk }); await db.query('update rk_risks set review_on = $2 where id = $1', [id, today]);
  const n = async () => (await told(clerk)).filter((x) => x.startsWith('risk: Look at')).length, b = await n(); await db.query('select rk_remind()'); assert.equal(await n(), b + 1); await db.query('select rk_remind()'); assert.equal(await n(), b + 1);
});
