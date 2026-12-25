// People (0168): the plan of tomorrow, papers and trainings, rotation and permits, severance in the books, man-days counted four ways, read and understood. What each function allows, who sees what, who is reminded.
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
const plain = (v) => (v instanceof Date && v.toISOString().endsWith('T00:00:00.000Z') ? v.toISOString().slice(0, 10) : v);
/** A database function, called as this person; days come back as text. */
async function call(uid, fn, ...args) {
  const rows = await as(uid, `select * from ${fn}(${args.map((_, i) => `$${i + 1}`).join()})`, args.map((a) => (a && typeof a === 'object' && !Array.isArray(a) ? JSON.stringify(a) : a)));
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, plain(v)])));
}
const admin = await user('admin', 'admin'), hr = await user('hr'), looks = await user('looks'), chief = await user('chief'), papers = await user('papers'), pay = await user('pay'), books = await user('books'), nobody = await user('nobody'), outside = await user('outside');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one('select core_today()::text d')).d, D = (n) => addDays(today, n);
const profile = async (uid, code, keys) => {
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
await profile(hr, 'hr_x', ['hr.employees.view', 'hr.papers.change', 'hr.trainings.change', 'hr.trips.change']); await profile(looks, 'looks_x', ['hr.employees.view']); await profile(chief, 'chief_x', ['saha.day_plan.change', 'saha.man_days.change']); await profile(papers, 'papers_x', ['dokuman.reads.change']);
await profile(pay, 'pay_x', ['payroll.runs.view', 'payroll.pay.view']); await profile(books, 'books_x', ['acc.journal.post', 'acc.books.view']); await profile(nobody, 'nobody_x', []); await profile(outside, 'outside_x', ['dokuman.reads.change']);
const site = async (no) => (await one(`insert into projects(job_no, name, org_id, country) values ($1,$1,$2,'TR') returning id`, [no, org])).id, s1 = await site('S1'), s2 = await site('S2'), s3 = await site('S3');
const mason = (await one(`insert into vendors(name, org_id, vendor_type) values ('Mason',$1,'subcontractor') returning id`, [org])).id, other = (await one(`insert into vendors(name, org_id, vendor_type) values ('Pipes',$1,'subcontractor') returning id`, [org])).id;
let n = 0;
const man = async (o = {}) => (await one(`insert into hr_employees(org_id, reg_no, first_name, last_name, title, start_date, end_date, project_id, leave_before) values ($1,$2,$3,'X',$4,$5,$6,$7,$8) returning id`, [org, `R${++n}`, o.name ?? `M${n}`, o.title ?? 'Carpenter', o.start ?? D(-400), o.end ?? null, o.site ?? null, o.before ?? 0])).id;
const cert = (who, name, until, from = D(-300)) => db.query('insert into hr_certificates(org_id, employee_id, name, issued_on, expires_on) values ($1,$2,$3,$4,$5)', [org, who, name, from, until]);
const sheet = (project, day, crew, people, firm = null) => db.query('insert into timesheets(org_id, project_id, work_date, crew, headcount, hours, vendor_id) values ($1,$2,$3,$4,$5,$5*8,$6)', [org, project, day, crew, people, firm]);
const said = async (text) => (await db.query('select user_id, title, link from notifications where title like $1 order by title, user_id', [text])).rows;
const NO = /not authori[sz]ed/i;
await db.query('delete from hr_holidays');

test('tomorrow: the next working day, and what the site knows about it', async () => {
  const saturday = addDays(today, 60 + ((6 - new Date(`${D(60)}T12:00:00Z`).getUTCDay() + 7) % 7)); // a Saturday two months on
  const next = async (d) => (await as(chief, 'select st_next_day($1)::text d', [d]))[0].d;
  assert.deepEqual([await next(addDays(saturday, -1)), await next(saturday)], [saturday, addDays(saturday, 2)], 'Saturdays count, Sundays do not');
  await db.query('insert into hr_holidays(org_id, day, name, half_day) values ($1,$2,$3,false), ($1,$4,$5,true)', [org, addDays(saturday, 2), 'Feast', saturday, 'Eve']); assert.deepEqual([await next(saturday), await next(addDays(saturday, -1))], [addDays(saturday, 3), saturday], 'half a holiday is a working day');
  await sheet(s1, D(-1), 'Formwork', 12, mason); await sheet(s1, D(-1), 'Rebar', 5); await sheet(s1, D(-4), 'Welders', 6); await sheet(s1, D(-20), 'Old crew', 9);
  const cls = (await one('select code from eq_classes order by code limit 1')).code, machine = async (code, p) => (await one('insert into eq_assets(org_id, code, name, class_code, project_id) values ($1,$2,$2,$3,$4) returning id', [org, code, cls, p])).id, crane = await machine('TCR', s1), away = await machine('EXC', s2);
  await db.query(`insert into eq_work_orders(org_id, asset_id, kind, title, status) values ($1,$2,'BREAKDOWN','Hook block','OPEN')`, [org, crane]);
  const plan = async (p) => (await one(`insert into pl_schedules(org_id, project_id, name) values ($1,$2,'P') returning id`, [org, p])).id, work = async (s, code) => (await one('insert into pl_activities(org_id, schedule_id, code, name, start_date, finish_date) values ($1,$2,$3,$3,$4,$5) returning id', [org, s, code, D(-5), D(5)])).id;
  const a = await work(await plan(s1), 'Walls'), b = await work(await plan(s2), 'Pipes'); await db.query(`insert into pl_constraints(org_id, activity_id, kind, status) values ($1,$2,'drawing','open') on conflict (activity_id, kind) do update set status='open'`, [org, a]);
  const f = (await call(chief, 'st_day_facts', s1, D(1)))[0].st_day_facts;
  assert.deepEqual([f.last, f.crews.map((c) => [c.crew, c.people, c.firm]), f.machines.map((m) => [m.code, m.fault_text]), f.works.map((w) => [w.code, w.waits])], [D(-1), [['Rebar', 5, null], ['Welders', 0, null], ['Formwork', 12, 'Mason']], [['TCR', 'Hook block']], [['Walls', ['drawing']]]]);
  await assert.rejects(call(chief, 'st_day_facts', '00000000-0000-0000-0000-000000000000', D(1)), NO, 'only sites of the own company');

  const save = (rows, day = D(1), who = chief) => call(who, 'st_day_plan_save', s1, day, ' Helmets ', JSON.stringify(rows)), row = (o = {}) => ({ crew: 'Formwork', people: 12, work: 'Walls', place: 'A', activity: null, from: '08:00', to: '17:00', permit: '', assets: [], ...o });
  await assert.rejects(save([row()], D(1), nobody), NO); await assert.rejects(save([row()], D(-1)), /over/); await assert.rejects(save([row()], D(31)), /30 days ahead/); await assert.rejects(call(chief, 'st_day_plan_send', s1, D(1)), /Write the plan first/);
  await db.query('insert into st_crews(org_id, project_id, crew, vendor_id) values ($1,$2,$3,$4) on conflict do nothing', [org, s1, 'Formwork', mason]);
  await save([row({ activity: a, assets: [crane, away] }), row({ crew: ' ' }), row({ crew: 'Rebar', activity: b, from: '', to: '' })]);
  const lines = (await db.query('select l.crew, l.vendor_id, l.activity_id, l.asset_ids, l.from_time::text f, p.note from st_day_plan_lines l join st_day_plans p on p.id=l.plan_id order by l.sort')).rows;
  assert.deepEqual(lines, [{ crew: 'Formwork', vendor_id: mason, activity_id: a, asset_ids: [crane], f: '08:00:00', note: 'Helmets' }, { crew: 'Rebar', vendor_id: null, activity_id: null, asset_ids: [], f: null, note: 'Helmets' }], 'a machine or a work of another site does not come along');
  const sent = async () => (await one('select sent_at is not null as s, sent_by from st_day_plans where project_id=$1 and day=$2', [s1, D(1)]));
  await call(chief, 'st_day_plan_send', s1, D(1)); assert.deepEqual(await sent(), { s: true, sent_by: chief }); await save([row({ people: 10 })]); assert.equal((await sent()).s, false, 'a change has to be told again');
  const s = (await call(looks, 'st_day_sites', D(1))).find((x) => x.project_id === s1); assert.deepEqual([s.crews, s.people, s.known_crews, s.known_people, s.sent_at], [1, 10, 3, 17, null]); assert.equal((await as(nobody, 'select * from st_day_plans')).length, 1, 'everybody of the company reads the plan');
});
test('tomorrow: whoever wrote the last plan hears once that the next one is open', async () => {
  const day = (await as(chief, 'select st_next_day($1)::text d', [today]))[0].d, tell = async () => (await one('select st_plan_remind() n')).n;
  await db.query('update st_day_plans set day=$2 where project_id=$1', [s1, today]); assert.deepEqual([await tell(), await tell()], [1, 0]); assert.deepEqual((await said('The plan for the next day%')).map((r) => r.user_id), [chief]);
  await db.query(`delete from notifications where title like 'The plan for%'`); await call(chief, 'st_day_plan_save', s1, day, null, JSON.stringify([{ crew: 'Rebar', people: 5 }])); await call(chief, 'st_day_plan_send', s1, day); assert.equal(await tell(), 0, 'a plan that was shared needs no word');
});

const rule = async (name, o = {}) => (await as(hr, 'insert into hr_papers(name, kind, months, lead_days, scope, titles) values ($1,$2,$3,$4,$5,$6) returning id', [name, o.kind ?? 'training', o.months ?? null, o.lead ?? 60, o.scope ?? 'titles', o.titles ?? []]))[0].id;
let hse, permit;
test('papers: who has a valid one, who needs none, and the newest one counts', async () => {
  await assert.rejects(as(looks, `insert into hr_papers(name, scope) values ('HSE','all')`), /row-level security|not authori/i);
  const [none, old, soon, good, twice, ever, free, gone] = await Promise.all([0, 1, 2, 3, 4, 5, 6].map(() => man({ site: s2 })).concat(man({ site: s2, end: D(-1) })));
  for (const [w, u] of [[old, D(-1)], [soon, D(30)], [good, D(90)], [twice, D(-10)], [twice, D(200)], [ever, null], [gone, D(-1)]]) await cert(w, ' hse training', u); await cert(good, 'Crane licence', D(465), D(-265));
  assert.deepEqual((await call(looks, 'hr_paper_names')).map((r) => [r.name, r.people, r.titles, r.months]).sort(), [['Crane licence', 1, ['Carpenter'], 24], ['hse training', 6, ['Carpenter'], r12()]].sort(), 'names without a rule');
  hse = await rule('HSE training', { scope: 'all', months: 12 }); await rule('Welding', { titles: ['Welder'] });
  await call(hr, 'hr_exempt_save', free, hse, 'Works in the office', null);
  const people = async (gaps = false, who = looks) => Object.fromEntries((await call(who, 'hr_paper_people', s2, hse, gaps)).map((r) => [r.employee_id, r.cells.find((c) => c.paper === hse).state]));
  assert.deepEqual(await people(), { [none]: 'missing', [old]: 'expired', [soon]: 'soon', [good]: 'ok', [twice]: 'ok', [ever]: 'ok', [free]: 'exempt' }); assert.deepEqual(Object.keys(await people(true)).sort(), [none, old, soon].sort()); await assert.rejects(people(false, nobody), NO);
  const g = (await call(looks, 'hr_paper_gaps')).filter((x) => x.project_id === s2); assert.deepEqual(g.map((x) => [x.need, x.ok, x.soon, x.expired, x.missing, x.exempt, x.booked]), [[7, 3, 1, 1, 1, 1, 0]], 'no welder on the site: no row for welding');
  await assert.rejects(call(hr, 'hr_exempt_save', free, hse, 'x y z', D(-1)), /over/); await call(hr, 'hr_exempt_save', free, hse, null, null); assert.equal((await people())[free], 'missing');
  permit = await rule('Work permit', { kind: 'office', scope: 'holders', months: 12 }); await cert(good, 'Work permit', D(20)); assert.deepEqual((await call(looks, 'hr_paper_gaps')).filter((x) => x.paper_id === permit).map((x) => [x.need, x.soon]), [[1, 1]], 'only whoever has one needs it');
});
const r12 = () => 10; // 300 days before today until the days above: the middle one lasts ten months

test('a training: the list, the day, and the paper on the card in one step', async () => {
  const [a, b, c] = await Promise.all([man({ site: s3 }), man({ site: s3 }), man({ site: s3 })]), save = (p, who = hr) => call(who, 'hr_training_save', { paper: hse, project: s3, day: D(3), ...p }).then((r) => r[0].hr_training_save);
  await assert.rejects(save({ people: [a] }, looks), NO); await assert.rejects(save({ people: [a], day: null }), /day of the training is missing/); await assert.rejects(save({ people: [a], day: D(-31) }), /at most 30 days/); await assert.rejects(save({ people: [a], paper: permit }), /Choose the training/, 'an office gives this one');
  await assert.rejects(save({ people: [] }), /Choose who takes part/); await assert.rejects(save({ people: [a, b], seats: 1 }), /There are 2 people for 1 seats/);
  const t = await save({ people: [a, b], seats: 5, trainer: 'Ada', place: 'Hall' }), cell = async (w) => (await call(looks, 'hr_paper_people', s3, hse, false)).find((r) => r.employee_id === w).cells.find((x) => x.paper === hse);
  assert.deepEqual([(await cell(a)).booked, (await cell(c)).booked, (await call(looks, 'hr_paper_gaps')).find((x) => x.project_id === s3 && x.paper_id === hse).booked], [D(3), null, 2]);
  await assert.rejects(save({ id: t, seats: 1 }), /2 people for 1 seats/); await save({ id: t, day: D(0), trainer: 'Ada', place: 'Hall' }); assert.deepEqual((await one('select day::text, seats from hr_trainings where id=$1', [t])), { day: today, seats: null });
  const held = (came, day = today, until = null, who = hr) => call(who, 'hr_training_held', t, day, came, until);
  await assert.rejects(held([a], D(1)), /not taken place/); await assert.rejects(held([]), /Tick who came/); await assert.rejects(held([a], today, today), /run out before/); await assert.rejects(held([a], today, null, looks), NO);
  assert.equal((await held([a, c]))[0].hr_training_held, 1, 'who was not on the list gets no paper');
  const p = await one('select name, issued_on::text i, expires_on::text e, note from hr_certificates where employee_id=$1', [a]); assert.deepEqual([p.name, p.i, p.note, p.e], ['HSE training', today, 'Ada · Hall', (await one(`select ($1::date + interval '12 months')::date::text d`, [today])).d]);
  assert.deepEqual([(await cell(a)).state, (await cell(b)).state, (await cell(b)).booked], ['ok', 'missing', null]); assert.deepEqual((await db.query('select came from hr_training_people where training_id=$1 order by came', [t])).rows.map((r) => r.came), [false, true]);
  await assert.rejects(held([b]), /closed/); await assert.rejects(call(hr, 'hr_training_drop', t), /closed/); await assert.rejects(save({ id: t }), /closed/);
  const x = await save({ people: [b], day: D(1) }), y = await save({ people: [c], day: D(-2) }), tell = async () => (await one('select hr_people_remind() n')).n; assert.deepEqual([await tell(), await tell()], [2, 0]); assert.deepEqual((await said('%HSE training')).map((r) => [r.title, r.user_id]), [['Enter who came to the training: HSE training', hr], ['Training tomorrow: HSE training', hr]]);
  for (const id of [x, y]) await call(hr, 'hr_training_drop', id); assert.equal((await cell(b)).booked, null);
});

test('rotation: who is due, whose ticket is missing, and does the permit last for the way back', async () => {
  await assert.rejects(as(looks, 'insert into hr_rotations(project_id, weeks_on, days_home) values ($1,10,14)', [s3]), /row-level security|not authori/i);
  await as(hr, `insert into hr_rotations(project_id, weeks_on, days_home, who, ticket_days, permit_days) values ($1,10,14,'all',21,60)`, [s1]);
  const [over, due, fresh, back] = await Promise.all([-80, -60, -7, -400].map((d) => man({ site: s1, start: D(d) }))); await cert(over, 'Work permit', D(50));
  await db.query(`insert into hr_leaves(org_id, employee_id, kind, start_date, end_date, days, status) values ($1,$2,'annual',$3,$4,10,'approved')`, [org, back, D(-45), D(-31)]);
  const who = async (e, tab = 'all') => (await call(looks, 'hr_rotation_people', s1, tab, e))[0], state = async (e) => (await who(e)).state, trip = (p, u = hr) => call(u, 'hr_trip_save', p).then((r) => r[0].hr_trip_save);
  assert.deepEqual([await state(over), await state(due), await state(fresh), await state(back), (await who(back)).since], ['over', 'due', 'on_site', 'due', D(-30)], 'a long leave starts the turn anew');
  assert.deepEqual([(await who(over)).due_on, (await who(over)).permit_bad, (await who(due)).permit_bad], [D(-10), true, false]);
  await assert.rejects(trip({ employee: over, out: D(5), back: D(19) }, looks), NO); await assert.rejects(trip({ employee: over, out: D(5) }), /Both days/); await assert.rejects(trip({ employee: over, out: D(5), back: D(5) }), /before the way out/); await assert.rejects(trip({ employee: over, out: D(5), back: D(186) }), /180 days/);
  const t = await trip({ employee: over, out: D(5), back: D(19), ticket_out: 'TK 1', cover: due }); await assert.rejects(trip({ employee: over, out: D(30), back: D(40) }), /open journey/);
  const w = await who(over); assert.deepEqual([w.state, w.no_ticket, w.permit_bad, w.cover, w.trip_id], ['planned', true, true, `${(await one('select first_name f from hr_employees where id=$1', [due])).f} X`, t]);
  await trip({ id: t, out: D(5), back: D(19), ticket_out: 'TK 1', ticket_back: 'TK 2', cover: due }); assert.equal((await who(over)).no_ticket, false);
  const one1 = (await call(looks, 'hr_rotation_sites')).find((r) => r.project_id === s1); assert.deepEqual([one1.people, one1.over, one1.due, one1.planned, one1.no_ticket, one1.permit_bad, one1.weeks.slice(0, 4), one1.weeks.length], [4, 0, 2, 1, 0, 1, [1, 1, 1, 0], 12], 'at home in the weeks of the journey');
  const renew = (p, u = hr) => call(u, 'hr_renewal_save', { employee: over, paper: permit, ...p }); await assert.rejects(renew({ asked: D(1) }), /in the future/); await assert.rejects(renew({ asked: today }, looks), NO); await renew({ asked: D(-9), expected: D(-2), office: 'Labour office' });
  assert.deepEqual([(await who(over)).asked_on, (await who(over)).office], [D(-9), 'Labour office']); assert.ok(!(await call(looks, 'hr_rotation_people', s1, 'todo', null)).some((r) => r.employee_id === over), 'a renewal that runs is nothing to arrange');
  await assert.rejects(renew({ until: today }), /run out already/); await renew({ until: D(400), ref: 'N-7' }); assert.deepEqual([(await who(over)).permit_until, (await who(over)).permit_bad, (await who(over)).asked_on], [D(400), false, null]);
  await db.query('update hr_trips set out_on=$2, back_on=$3 where id=$1', [t, D(-20), D(-2)]); assert.equal(await state(over), 'late_back'); await assert.rejects(call(hr, 'hr_trip_back', t, D(1)), /future/); await assert.rejects(call(hr, 'hr_trip_back', t, D(-20)), /before the way out/);
  await db.query('delete from notifications'); assert.equal((await one('select hr_people_remind() n')).n, 1); assert.match((await said('Not back%'))[0].title, /^Not back from leave: /);
  await call(hr, 'hr_trip_back', t, D(-1)); assert.deepEqual([await state(over), (await who(over)).since], ['on_site', D(-1)]); await assert.rejects(call(hr, 'hr_trip_drop', t), /closed/); const u = await trip({ employee: due, out: D(3), back: D(9) }); assert.equal((await one('select hr_people_remind() n')).n, 1, 'no ticket a week before'); await call(hr, 'hr_trip_drop', u); assert.equal(await state(due), 'due');
});

test('severance: earned by law, sums for the accountant, single pay only for the payroll', async () => {
  const top = Number((await one('select severance_ceiling c from pr_params where org_id is null and valid_from <= $1 order by valid_from desc limit 1', [today])).c), wage = (w, v) => db.query('insert into hr_employee_pay(org_id, employee_id, valid_from, wage) values ($1,$2,$3,$4)', [org, w, D(-90), v]);
  const s4 = await site('S4'), [two, high, young, first, blank] = [await man({ site: s4, start: D(-730), before: 28 }), await man({ site: s4, start: D(-1825), before: 500 }), await man({ site: s4, start: D(-100) }), await man({ site: s4, start: D(-320) }), await man({ site: s4, start: D(-50) })];
  await wage(two, 50000); await wage(high, 200000); await wage(young, 36500); await wage(first, 36500);
  const p = Object.fromEntries((await call(pay, 'pr_burden_people', s4, today)).map((r) => [r.employee_id, r])); assert.equal(p[blank], undefined, 'without a salary card nothing can be counted');
  assert.deepEqual([two, high, young, first].map((w) => [Number(p[w].severance), Number(p[w].coming), p[w].notice_weeks, p[w].capped]), [[100000, 0, 6, false], [Math.round(top * 500) / 100, 0, 8, true], [0, 10000, 2, false], [0, 32000, 4, false]]); assert.deepEqual([Number(p[two].notice), Number(p[two].leave_days), Number(p[high].leave_days)], [70000, 0, 0]);
  const sums = async (u = books) => (await call(u, 'pr_burden_sites', today)).find((r) => r.project_id === s4), a = await sums(); assert.deepEqual([a.people, Number(a.severance), a.soon, a.capped, a.no_pay, Number(a.booked)], [4, 100000 + Math.round(top * 500) / 100, 1, 1, 1, 0]);
  await assert.rejects(call(books, 'pr_burden_people', s4, today), NO, 'the accountant sees no single pay'); await assert.rejects(sums(nobody), NO); await assert.rejects(call(pay, 'pr_burden_book', today), NO); await assert.rejects(call(books, 'pr_burden_book', D(1)), /future/);
  await db.query('select acc__seed_chart($1)', [org]); await as(admin, 'select acc_open_year($1)', [+today.slice(0, 4)]);
  const v = (await call(books, 'pr_burden_book', today))[0].pr_burden_book; await assert.rejects(call(books, 'pr_burden_book', today), /draft voucher/); assert.equal(Number((await sums()).booked), 0, 'a draft does not count');
  const l = (await db.query(`select a.code, l.debit::float8 d, l.credit::float8 c from acc_journal_lines l join acc_accounts a on a.id=l.account_id where l.journal_id=$1 and l.project_id=$2 order by a.code`, [v, s4])).rows, worth = Number(a.severance); assert.deepEqual(l, [{ code: '472', d: 0, c: worth }, { code: '720', d: worth, c: 0 }]);
  await as(books, `update acc_journals set status='posted' where id=$1`, [v]); assert.equal(Number((await sums()).booked), worth); await assert.rejects(call(books, 'pr_burden_book', today), /already hold/);
});

test('man-days: gate book, list of the firm, and a month both sides agree on', async () => {
  const m0 = `${today.slice(0, 7)}-01`, m1 = `${addDays(m0, -1).slice(0, 7)}-01`, month = m1.slice(0, 7), d1 = addDays(m1, 1), d2 = addDays(m1, 2), s5 = await site('S5'); await sheet(s5, d1, 'Walls', 20, mason); await sheet(s5, d2, 'Walls', 22, mason); await sheet(s5, d2, 'Own', 7);
  const gate = (day, rows, u = chief) => call(u, 'st_gate_save', s5, day, JSON.stringify(rows)), row = async (firm = mason) => (await call(looks, 'st_man_months', m1, s5)).find((r) => r.vendor_id === firm);
  await assert.rejects(gate(d1, [], nobody), NO); await assert.rejects(gate(D(1), []), /day to come/); await gate(d1, [{ vendor: mason, people: 19 }, { vendor: null, people: 8 }]); await gate(d2, [{ vendor: other, people: 3 }]);
  const r = await row(); assert.deepEqual([r.month, r.sheet, r.days, r.gate, r.gate_days, r.sheet_gate, r.claim], [month, 42, 2, 19, 1, 20, null], 'the gate is compared on the days it was written'); assert.equal(await row(other), undefined, 'a firm without a timesheet has no month');
  const days = await call(looks, 'st_man_days', s5, m1, addDays(m0, -1)); assert.deepEqual(days.filter((x) => x.vendor_id === mason).map((x) => [x.sheet, x.gate, x.lunch]).sort(), [[20, 19, null], [22, null, null]]); await gate(d1, [{ vendor: null, people: null }]); assert.equal((await one('select count(*)::int c from st_gate_days where project_id=$1 and vendor_id is null', [s5])).c, 0, 'an empty box takes the figure back');
  const claim = (p, u = chief) => call(u, 'st_claim_save', { project: s5, vendor: mason, month, ...p }); await assert.rejects(claim({ man_days: 45 }, nobody), NO); await claim({ man_days: 45, ref: 'L-1' });
  await assert.rejects(claim({ man_days: 45, agreed: 46, why: 'x' }), /more than the firm asks/); await assert.rejects(claim({ man_days: 45, agreed: 44 }), /another figure than our timesheets/); await claim({ man_days: 45, agreed: 42 }); await claim({ man_days: 45, agreed: 44.5, why: 'Two Saturdays' });
  const c = await one('select man_days::float8 m, agreed::float8 a, agreed_by, why from st_man_claims where project_id=$1', [s5]); assert.deepEqual(c, { m: 45, a: 44.5, agreed_by: chief, why: 'Two Saturdays' }); await claim({ man_days: 40, agreed: 40 }); assert.equal(Number((await row()).agreed), 40, 'a firm that asks for less needs no word');
  await claim({ man_days: null }); assert.equal((await row()).claim, null); assert.equal((await as(nobody, 'select * from st_gate_days')).length > 0, true);
});

test('read and understood: a new revision asks again, and nobody confirms unseen', async () => {
  const home = (await one('select id from dc_orgs where is_home and org_id=$1', [org])).id, doc = async (no) => (await one('insert into dc_documents(org_id, project_id, owner_org_id, number, title) values ($1,$2,$3,$4,$4) returning id', [org, s1, home, no])).id;
  const rev = async (d, no, purpose = 'IFC', on = D(-3)) => (await one(`insert into dc_revisions(org_id, document_id, rev, purpose, revision_date, created_at) values ($1,$2,$3,$4,$5,now()) returning id`, [org, d, no, purpose, on])).id, d = await doc('MS-1'), v0 = await rev(d, 'A', 'IFR');
  const ask = (p, u = papers) => call(u, 'dc_read_save', { document: d, days: 5, ...p }).then((r) => r[0].dc_read_save), list = async () => (await call(looks, 'dc_read_list', null)).find((x) => x.document_id === d), mine = (u) => call(u, 'dc_read_mine'), who = () => call(papers, 'dc_read_people', d);
  await assert.rejects(ask({ users: [looks] }, nobody), NO); assert.equal(await ask({ users: [looks, chief], crews: ['Walls', ' '] }), 0, 'nothing is valid yet'); assert.deepEqual([(await list()).need, (await mine(looks)).length], [0, 0]);
  await db.query(`update dc_revisions set purpose='IFC' where id=$1`, [v0]); assert.deepEqual([(await list()).need, (await list()).due_on, (await said('Read and confirm%')).map((r) => r.user_id).sort()], [3, D(5), [looks, chief].sort()], 'the approval asks by itself');
  const m = (await mine(looks))[0]; assert.equal(m.opened, false); await assert.rejects(call(looks, 'dc_read_ok', m.id), /Open the document first/); await assert.rejects(call(nobody, 'dc_read_ok', m.id), /Record not found/);
  await db.query(`insert into dc_doc_events(document_id, event, actor, tenant_id) values ($1,'viewed',$2,$3)`, [d, looks, org]); await call(looks, 'dc_read_ok', m.id); assert.equal((await mine(looks)).length, 0);
  const crew = (await who()).find((r) => r.crew), sign = (people, on = today, u = papers) => call(u, 'dc_read_crew', crew.id, people, on, 'List 4'); await assert.rejects(sign(12, today, looks), NO); await assert.rejects(sign(12, D(1)), /future/); await assert.rejects(sign(12, D(-4)), /before this revision/); await sign(12);
  assert.deepEqual([(await list()).done, (await list()).need, (await who()).filter((r) => r.done_at).map((r) => [r.how, r.people]).sort()], [2, 3, [['paper', 12], ['screen', null]].sort()]); await sign(null); assert.equal((await list()).done, 1); await sign(12);
  await db.query('delete from notifications'); assert.equal((await call(papers, 'dc_read_remind', d))[0].dc_read_remind, 1); await assert.rejects(call(papers, 'dc_read_remind', d), /reminded today already/);
  await db.query('update dc_reads set due_on=$1 where done_at is null', [D(-3)]); assert.equal((await list()).late, 1); assert.equal((await one('select hr_people_remind() n')).n, 1, 'late, and told once'); assert.equal((await one('select hr_people_remind() n')).n, 0);
  await rev(d, 'B', 'IFR'); assert.equal((await list()).rev, 'A', 'a revision in review does not count yet'); await rev(d, 'C', 'IFC', today); const x = await list(); assert.deepEqual([x.rev, x.need, x.done, (await mine(looks)).length], ['C', 3, 0, 1]); assert.equal((await one('select count(*)::int c from dc_reads where document_id=$1 and done_at is not null', [d])).c, 2, 'old confirmations stay on record');
  assert.equal(await ask({ users: [looks] }), 0); assert.deepEqual([(await list()).need, (await mine(chief)).length], [1, 0], 'taken off the list: not asked any more');
  const firm = (await one(`insert into dc_orgs(org_id, code, name, kind) values ($1,'SUP','Supplier','vendor') returning id`, [org])).id; await db.query('insert into dc_org_members(org_id, user_id, tenant_id) values ($1,$2,$3)', [firm, outside, org]);
  await assert.rejects(ask({ users: [outside] }), /other firms/); assert.equal((await call(outside, 'dc_read_list', null)).length, 0, 'another firm does not see who read what'); await ask({ users: [], crews: [] }); assert.equal(await list(), undefined); assert.equal((await mine(looks)).length, 0);
});
