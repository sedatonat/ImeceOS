// Design and prints on site (0142): the drawing list against its plan, the works that wait for it, interfaces between two people, paper copies and their labels.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const lib = await import('../src/lib/design.ts');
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
const admin = await user('admin', 'admin'), giver = await user('giver'), taker = await user('taker'), site = await user('site');
const org = (await one('select id from organizations')).id;
const today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, D = (n) => addDays(today, n);
// "giver", "taker" and "site" are ordinary people: they read, and may not touch the list, the interfaces or the prints.
await db.query(`delete from profile_permissions where (permission like 'design.%' or permission = 'dokuman.prints.change' or permission = 'saha.pl_constraints.change') and profile_id in (select id from access_profiles where code='standard')`);
await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = any($1)) and profile_id in (select id from access_profiles where code='org_admin')`, [[giver, taker, site]]);
const p1 = (await one(`insert into projects(job_no, name) values ('50001','Power plant') returning id`)).id, p2 = (await one(`insert into projects(job_no, name) values ('50002','Hospital') returning id`)).id;
const doc = async (number) => (await as(admin, `select *, first_on::text f, approval_on::text a, site_on::text s, next_on::text nx from v_en_documents where number=$1`, [number]))[0];
const revise = async (id, rev, o = {}) => { const r = (await one(`insert into dc_revisions(document_id, rev, version, state, purpose, doc_status, review_code, title) values ($1,$2,$3,'current',$4,$5,$6,'x') returning id`, [id, rev, Number(rev) + 2, o.purpose ?? 'IFA', o.status ?? null, o.code ?? null])).id; await db.query('update dc_documents set current_rev_id=$2 where id=$1', [id, r]); return r; };

test('a pasted list opens planned drawings; a number that is known only gets its days', async () => {
  const add = (uid, rows, p = p1) => as(uid, 'select en_add_planned($1,$2) r', [p, JSON.stringify(rows)]);
  await assert.rejects(add(site, [{ title: 'x' }]), /not authorised/);
  await assert.rejects(add(admin, [{ discipline: 'ARC' }]), /needs a title/);
  await assert.rejects(add(admin, []), /Between 1 and 2000/);
  assert.deepEqual((await add(admin, [{ title: 'Boiler foundation plan', discipline: 'STR', site_on: D(60) }, { title: 'Boiler foundation calculation', discipline: 'STR', doc_type: 'CAL', approval_on: D(40) }, { title: 'Pipe rack', discipline: 'PIP', number: 'k-77' }]))[0].r, { added: 3, dated: 0 });
  assert.deepEqual((await add(admin, [{ number: 'K-77', site_on: D(90), approval_on: D(80) }]))[0].r, { added: 0, dated: 1 });
  const a = await doc('50001-STR-DWG-0001'), c = await doc('50001-STR-CAL-0001'), k = await doc('K-77');
  assert.deepEqual([a.f, a.a, a.s, a.place, a.nx, a.last_stage], [D(25), D(46), D(60), 'start', D(25), 'site'], 'the earlier days are counted back');
  assert.deepEqual([c.f, c.a, c.s, c.last_stage], [D(19), D(40), null, 'approval'], 'a calculation ends with its approval');
  assert.deepEqual([k.title, k.f, k.a, k.s], ['Pipe rack', D(59), D(80), D(90)]);
  await add(admin, [{ title: 'Boiler foundation details', discipline: 'STR' }]);
  assert.ok(await doc('50001-STR-DWG-0002'), 'the numbers go on');
  await assert.rejects(as(admin, `update en_plans set approval_on = site_on + 1 where document_id=$1`, [a.id]), /must follow each other/);
  assert.equal((await as(site, `update en_plans set note='x' where document_id=$1 returning 1`, [a.id])).length, 0);
});

test('where a drawing stands follows its revisions: issued, sent back, approved, released', async () => {
  const id = (await doc('50001-STR-DWG-0001')).id, st = async () => { const d = await doc('50001-STR-DWG-0001'); return [d.stage, d.place, d.cur_rev, d.nx]; };
  await revise(id, '01'); assert.deepEqual(await st(), [1, 'review', '01', D(46)]);
  await db.query(`update dc_revisions set review_code='C' where document_id=$1 and rev='01'`, [id]); assert.deepEqual(await st(), [1, 'revise', '01', D(46)]);
  await revise(id, '02', { code: 'A' }); assert.deepEqual(await st(), [2, 'next', '02', D(60)]);
  await revise(id, '03', { purpose: 'IFC' }); assert.deepEqual(await st(), [3, 'done', '03', null]);
  await revise(id, '04'); assert.deepEqual((await st()).slice(0, 3), [3, 'review', '04'], 'the site keeps the released one while the next is reviewed');
  assert.equal((await doc('50001-STR-DWG-0001')).site_rev, '03');
});

test('the look-ahead asks the list whether the drawings of a work are ready', async () => {
  const sc = (await one(`insert into pl_schedules(project_id, name) values ($1,'Programme') returning id`, [p1])).id;
  const act = async (code, start) => (await one(`insert into pl_activities(schedule_id, code, name, start_date, finish_date) values ($1,$2,$2,$3,$4) returning id`, [sc, code, D(start), D(start + 20)])).id;
  const near = await act('A1', 5), far = await act('A2', 40), ready = (await doc('50001-STR-DWG-0001')).id, second = (await doc('50001-STR-DWG-0002')).id;
  const state = async (a) => { const r = (await as(admin, `select status, auto, n from pl_constraint_state($1) where activity_id=$2 and kind='drawing'`, [sc, a]))[0]; return [r.status, r.auto, r.n]; };
  assert.deepEqual(await state(near), ['unchecked', false, null], 'nobody has said which drawings');
  await assert.rejects(as(site, 'insert into en_needs(activity_id, document_id) values ($1,$2)', [near, ready]), /row-level security/);
  await as(admin, 'insert into en_needs(activity_id, document_id) values ($1,$2), ($1,$3), ($4,$3)', [near, ready, second, far]);
  assert.deepEqual([await state(near), await state(far)], [['blocked', true, 1], ['open', true, 1]]);
  assert.equal((await as(admin, 'select en_dates_from_work($1) n', [p1]))[0].n, 1, 'only the drawing without a day gets one');
  const d = await doc('50001-STR-DWG-0002');
  assert.deepEqual([d.s, d.works, (await doc('50001-STR-DWG-0001')).s], [D(-9), 2, D(60)]);
  await revise(second, '01', { purpose: 'IFC' });
  assert.deepEqual([await state(near), await state(far)], [['clear', true, 0], ['clear', true, 0]]);
});

test('an interface goes back and forth between the two people named on it; the other side hears each step', async () => {
  await assert.rejects(as(site, `insert into en_interfaces(project_id, title, giver, taker, needed_on) values ($1,'x','MEC','STR',$2)`, [p1, D(7)]), /row-level security/);
  const id = (await as(admin, `insert into en_interfaces(project_id, title, giver, taker, giver_id, taker_id, needed_on) values ($1,'Pump weights','MEC','STR',$2,$3,$4) returning id`, [p1, giver, taker, D(7)]))[0].id;
  const move = (uid, step, note = null, on = null) => as(uid, 'select en_interface_move($1,$2,$3,$4)', [id, step, note, on]), st = async () => { const r = await one(`select number, status, needed_on::text d, given_on::text g, accepted_on::text a from en_interfaces where id=$1`, [id]); return [r.status, r.d, r.g, r.a]; };
  const heard = async (u) => (await db.query('select title from notifications where user_id=$1 and link=$2 order by created_at, title', [u, `/app/design/interfaces?id=${id}`])).rows.map((x) => x.title);
  await assert.rejects(move(site, 'given', 'table'), /not authorised/); await assert.rejects(move(taker, 'given', 'table'), /not authorised/, 'the one who waits cannot say it was given');
  await assert.rejects(move(giver, 'given'), /Say what was given/); await assert.rejects(move(taker, 'accepted'), /Nothing has been given/); await assert.rejects(move(giver, 'date', null, D(9)), /why the day changes/);
  await move(giver, 'date', 'The pump is chosen next week', D(9)); await move(giver, 'given', 'Table sent'); await assert.rejects(move(giver, 'given', 'again'), /already been given/);
  assert.deepEqual(await st(), ['given', D(9), today, null]);
  await assert.rejects(move(taker, 'returned'), /what is missing/); await move(taker, 'returned', 'No anchor positions'); assert.deepEqual(await st(), ['open', D(9), null, null]);
  await move(giver, 'given', 'Complete'); await move(taker, 'accepted'); assert.deepEqual(await st(), ['accepted', D(9), today, today]);
  assert.deepEqual((await as(site, 'select event from en_interface_log where interface_id=$1 order by created_at', [id])).map((x) => x.event), ['opened', 'date', 'given', 'returned', 'given', 'accepted']);
  assert.deepEqual(await heard(giver), ['They need information from you: IF-0001 Pump weights', 'Sent back, something is missing: IF-0001 Pump weights', 'Accepted: IF-0001 Pump weights']);
  assert.deepEqual([...new Set(await heard(taker))].sort(), ['Information you waited for: IF-0001 Pump weights', 'New day for: IF-0001 Pump weights']);
});

test('a print knows whether it is still valid; the new revision tells whoever holds the old copy', async () => {
  const id = (await doc('50001-STR-DWG-0001')).id, rev = async (r) => (await one('select id from dc_revisions where document_id=$1 and rev=$2', [id, r])).id, other = (await doc('50001-STR-DWG-0002')).id;
  const out = (uid, d, r) => as(uid, `insert into dc_prints(document_id, project_id, revision_id, copies, place, holder, holder_id) values ($1,$2,$3,2,'Board','Formwork crew',$4) returning id, token, project_id`, [d, p2, r, taker]);
  await assert.rejects(out(site, id, await rev('03')), /row-level security/); await assert.rejects(out(admin, other, await rev('03')), /belongs to another document/);
  const [p] = await out(admin, id, await rev('03')), state = async (x = p) => (await as(site, 'select state, valid_rev, scans from v_dc_prints where id=$1', [x.id]))[0];
  assert.equal(p.project_id, p1, 'the project is the one of the drawing'); assert.equal(p.token.length, 16);
  assert.equal((await state()).state, 'changing', 'revision 04 is with the reviewer');
  assert.equal((await as(site, 'select dc_print_scan($1) id', [p.token]))[0].id, p.id); assert.equal((await as(site, `select dc_print_scan('nope') id`))[0].id, null);
  await db.query('delete from notifications');
  await db.query(`update dc_revisions set purpose='IFC' where document_id=$1 and rev='04'`, [id]);
  assert.deepEqual(await state(), { state: 'old', valid_rev: '04', scans: 1 });
  assert.deepEqual((await db.query('select user_id, title from notifications order by title')).rows.map((x) => [x.user_id === admin ? 'gave it' : x.user_id === taker ? 'holds it' : '?', x.title]).sort(), [['gave it', 'Old print on site: 50001-STR-DWG-0001'], ['holds it', 'Old print on site: 50001-STR-DWG-0001']]);
  const [fresh] = await out(admin, id, await rev('04')); assert.equal((await state(fresh)).state, 'ok');
  await as(admin, 'update dc_prints set returned_on=$2 where id=$1', [p.id, today]); assert.equal((await state()).state, 'returned');
  await db.query(`update dc_documents set status='void' where id=$1`, [id]); assert.equal((await state(fresh)).state, 'void', 'a withdrawn drawing must be collected too'); await db.query(`update dc_documents set status='active' where id=$1`, [id]).catch(() => {});
});

test('reminders: the giver a week before and on the day, once; the drawing list only on Mondays', async () => {
  await db.query('delete from notifications');
  const mk = (title, day) => as(admin, `insert into en_interfaces(project_id, title, giver, taker, giver_id, needed_on) values ($1,$2,'ELE','ARC',$3,$4)`, [p1, title, admin, D(day)]);
  await mk('week', 7); await mk('five', 5); await mk('now', 0); await mk('late', -14); await mk('late odd', -10);
  await as(admin, 'update en_plans set owner_id=$2 where document_id=$1', [(await doc('K-77')).id, giver]); await as(admin, 'update en_plans set first_on=$2 where document_id=$1', [(await doc('K-77')).id, D(-3)]);
  await db.query('select en_remind()'); await db.query('select en_remind()');
  const got = (await db.query('select user_id, title from notifications')).rows.filter((x) => !x.title.startsWith('They need')), monday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  assert.deepEqual(got.filter((x) => x.user_id === admin).map((x) => x.title.replace(/IF-\d+ /, '')).sort(), ['Interface in 7 days: week', 'Interface is due today: now', 'Interface is late: late']);
  assert.equal(got.filter((x) => x.user_id === giver).length, monday ? 1 : 0);
});

test('another organisation sees none of it and gets its own department profile', async () => {
  const o = (await one(`insert into organizations(name) values ('Second') returning id`)).id;
  assert.equal((await one(`select count(*)::int n from access_profiles where org_id=$1 and code='design_staff'`, [o])).n, 1);
  const boss = await user('boss');
  await db.query('delete from org_members where user_id=$1', [boss]);
  const m = (await one(`insert into org_members(org_id, user_id, status) values ($1,$2,'active') returning id`, [o, boss])).id;
  await db.query(`insert into member_profiles(org_id, member_id, profile_id) select $1, $2, id from access_profiles where org_id=$1 and code in ('org_admin', 'design_staff')`, [o, m]);
  await db.query(`insert into org_modules(org_id, module) values ($1,'design') on conflict do nothing`, [o]);
  for (const x of ['v_en_documents', 'v_en_questions', 'v_dc_prints', 'en_plans', 'en_needs', 'en_questions', 'en_interfaces', 'en_interface_log', 'dc_prints']) assert.equal((await as(boss, `select 1 from ${x}`)).length, 0, x);
  await assert.rejects(as(boss, 'select en_add_planned($1,$2)', [p1, JSON.stringify([{ title: 'x' }])]), /Choose the project/);
});

test('a list copied from Excel: titles in either language, one day, names instead of codes', () => {
  const lists = { disciplines: [{ code: 'ARC', label: 'Mimari' }, { code: 'STR', label: 'Çelik / yapı' }, { code: 'CIV', label: 'İnşaat' }], types: [{ code: 'DWG', label: 'Çizim' }, { code: 'CAL', label: 'Hesap' }] };
  const a = lib.parseList('AD\tDİSİPLİN\tTÜR\tSAHA\nZemin kat planı\tMİMARİ\tÇizim\t20.05.2027\nKolon hesabı\tyapı\tCAL\t\n\t\t\t21.05.2027\nVinç yolu\tGemi\t\t1.6.27');
  assert.deepEqual([a.skipped, a.error, a.rows.length], [1, undefined, 3]);
  const c = lib.toCodes(a.rows, lists, { discipline: 'CIV', doc_type: 'DWG' });
  assert.deepEqual(c.rows.map((r) => [r.title, r.discipline, r.doc_type, r.site_on]), [['Zemin kat planı', 'ARC', 'DWG', '2027-05-20'], ['Kolon hesabı', 'STR', 'CAL', undefined], ['Vinç yolu', 'CIV', 'DWG', '2027-06-01']]);
  assert.equal(c.unknown, 1, 'a name that is not in the lists is counted');
  assert.deepEqual(lib.parseList('A-101\tGround floor plan\t2027-01-10\t2027-02-01\t2027-02-15').rows, [{ number: 'A-101', title: 'Ground floor plan', first_on: '2027-01-10', approval_on: '2027-02-01', site_on: '2027-02-15' }]);
  assert.deepEqual([lib.readDay('31.02.2027'), lib.readDay('24/12/26'), lib.readDay('soon')], [null, '2026-12-24', null]);
  assert.ok(lib.parseList('').error && lib.parseList('\t\n').error);
});

test('progress weighs each drawing and each step; the forecast needs movement', () => {
  const d = (o) => ({ planned: true, last_stage: 'site', weight: 1, first_on: '2026-01-10', approval_on: '2026-02-10', site_on: '2026-03-10', first_done: null, approval_done: null, site_done: null, place: 'start', ...o });
  const docs = [d({ first_done: '2026-01-12', approval_done: '2026-02-20', site_done: '2026-03-01' }), d({ weight: 3, first_done: '2026-02-01' }), d({ planned: false })];
  assert.deepEqual([lib.progress(docs, '2026-01-31', 'plan'), lib.progress(docs, '2026-01-31', 'done'), lib.progress(docs, '2026-03-31', 'done')], [60, 15, 70]);
  assert.equal(lib.progress([], '2026-01-01', 'plan'), 0);
  const c = lib.curve(docs, '2026-02-15'); assert.ok(c.some((p) => p.day === '2026-02-15' && p.done !== null) && c.at(-1).done === null && c.at(-1).plan === 100);
  assert.equal(lib.forecast(docs, '2026-12-01'), null, 'nothing moved in the last 90 days'); assert.ok(lib.forecast(docs, '2026-03-15') > '2026-03-15');
  assert.deepEqual([lib.isLate({ place: 'review', next_on: '2026-01-01' }, '2026-01-02'), lib.isLate({ place: 'done', next_on: '2026-01-01' }, '2026-01-02'), lib.isSoon({ place: 'start', next_on: '2026-01-30' }, '2026-01-02'), lib.noDate({ place: 'start', next_on: null })], [true, false, true, true]);
});

test('every sentence of the module is in both languages', () => {
  assert.deepEqual([...Object.values(lib.PLACE_NAME), ...Object.values(lib.LAST_NAME), ...lib.STEP_NAME, ...Object.values(lib.ISTATUS_NAME), ...Object.values(lib.EVENT_NAME), ...Object.values(lib.PSTATE_NAME)].filter((k) => !(k in TR)), []);
});
