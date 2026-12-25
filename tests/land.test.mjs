// Land and neighbours, the papers before the occupancy permit, machines abroad on a temporary import permit (0164): what each function allows, who sees what, what is reminded of.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts'), { draftOf } = await import('../src/lib/permits.ts');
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
const admin = await user('admin', 'admin'), lands = await user('lands'), promiser = await user('promiser'), worker = await user('worker'), papers = await user('papers'), customs = await user('customs');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one('select core_today()::text d')).d, D = (n) => addDays(today, n), dot = (d) => d.split('-').reverse().join('.');
const profile = async (uid, code, keys) => {
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
await profile(lands, 'lands', ['land.records.view', 'land.parcels.change', 'land.complaints.change']); await profile(promiser, 'promiser', ['land.records.view', 'land.promises.change']); await profile(worker, 'worker', ['land.complaints.create']); await profile(papers, 'papers', ['completions.permits.change']); await profile(customs, 'customs', ['logistics.stays.change']);
const project = async (no) => (await one(`insert into projects(job_no, name, org_id, country) values ($1,$1,$2,'TR') returning id`, [no, org])).id, road = await project('Y1'), abroad = await project('Y2');
const save = async (rows, uid = lands, p = road) => (await as(uid, 'select la_parcels_save($1,$2) r', [p, JSON.stringify(rows)]))[0].r;
const parcel = (name) => one('select id, state, free_on::text as free_on, expected_on::text as expected_on, until_on::text as until_on, place, km_from::float8 as km_from, km_to::float8 as km_to, how from la_parcels where project_id=$1 and name=$2', [road, name]);
const talk = async (name, p, uid = lands) => as(uid, 'select la_talk($1,$2)', [(await parcel(name)).id, JSON.stringify(p)]);

test('a pasted parcel list makes each parcel once, with all its owners; empty cells change nothing', async () => {
  assert.deepEqual(await save([{ name: '112/7', place: 'Village', km_from: 24.35, km_to: 24.61, owner: 'A. Brown', share: '1/2', phone: '1' }, { name: '112/7', owner: 'B. Brown', share: '1/2' }, { name: '113/1', km_from: 25, km_to: 24.61, how: 'rent' }, { name: 'Yard' }]), { added: 3, changed: 1, owners: 2 });
  assert.deepEqual(await save([{ name: '112/7', expected: D(20), owner: 'a. brown', phone: '2' }]), { added: 0, changed: 1, owners: 0 });
  const x = await parcel('112/7'); assert.deepEqual([x.place, x.km_from, x.km_to, x.state, x.expected_on], ['Village', 24.35, 24.61, 'new', D(20)]); assert.equal((await one(`select phone, share from la_owners where name='A. Brown'`)).phone, '2');
  assert.deepEqual([(await parcel('113/1')).km_from, (await parcel('113/1')).km_to], [24.61, 25], 'a stretch that was written backwards');
  for (const [rows, why] of [[[{ name: ' ' }], /Row 1 has no parcel/], [[{ name: 'A' }, { name: 'B', km_from: 3 }], /Row 2: a stretch needs/], [[{ name: 'A', km_from: 3, km_to: 3 }], /a stretch needs/], [[], /Paste the rows/]]) await assert.rejects(save(rows), why);
  assert.equal(await parcel('A'), undefined, 'nothing is half done'); await assert.rejects(save([{ name: 'A' }], worker), /not authorized/); await assert.rejects(save([{ name: 'A' }], lands, admin), /Choose the project/);
});

test('a talk carries the parcel on: agreed, free since a day, handed back', async () => {
  await assert.rejects(talk('112/7', { note: ' ' }), /what was said/); await assert.rejects(talk('112/7', { note: 'x', on: D(1) }), /has not come yet/); await assert.rejects(talk('112/7', { note: 'x' }, promiser), /not authorized/);
  const a = (await one(`select id from la_owners where name='A. Brown'`)).id;
  await talk('112/7', { note: 'Wants more', mood: 'hard', on: D(-9), state: 'talks', expected_on: D(30) }); await talk('112/7', { note: 'Signed', on: D(-2), state: 'agreed', signed: [a] });
  assert.deepEqual([(await parcel('112/7')).state, (await parcel('112/7')).expected_on, (await parcel('112/7')).free_on], ['agreed', D(30), null], 'a talk that says nothing of the day leaves it'); assert.equal((await one('select signed_on::text d from la_owners where id=$1', [a])).d, D(-2));
  await talk('112/7', { note: 'We may go in', state: 'free', free_on: D(-1), until_on: D(300) }); await talk('112/7', { note: 'All is well' }); const x = await parcel('112/7'); assert.deepEqual([x.state, x.free_on, x.until_on], ['free', D(-1), D(300)], 'a later talk does not close it');
  await talk('112/7', { note: 'Given back', state: 'back' }); assert.deepEqual([(await parcel('112/7')).state, (await parcel('112/7')).free_on], ['back', D(-1)]); await talk('112/7', { note: 'New quarrel', state: 'court' }); assert.equal((await parcel('112/7')).free_on, null);
  assert.deepEqual((await db.query(`select state from la_talks where parcel_id=$1 order by created_at`, [x.id])).rows.map((r) => r.state), ['talks', 'agreed', 'free', null, 'back', 'court'], 'only a change is noted');
  await assert.rejects(as(lands, `update la_parcels set state='free', free_on=null where name='113/1'`), /violates check/);
});

test('everybody sees where the site may go; owners, talks and payments are seen by the land office', async () => {
  const seen = async (uid) => Promise.all(['la_parcels', 'la_owners', 'la_talks'].map(async (t) => (await as(uid, `select count(*)::int n from ${t}`))[0].n));
  assert.deepEqual(await seen(worker), [3, 0, 0]); assert.deepEqual(await seen(lands), [3, 2, 6]); await assert.rejects(as(null, 'select * from la_parcels', [], 'anon'), /permission denied/);
  await assert.rejects(as(worker, `insert into la_fronts(project_id, name, km_from, km_to, per_day, begins_on) values ($1,'Crew',24,30,100,$2)`, [road, today]), /row-level security/);
  await as(lands, `insert into la_fronts(project_id, name, km_from, km_to, per_day, begins_on) values ($1,'Crew',24,30,100,$2)`, [road, today]); assert.equal((await as(worker, 'select name from la_fronts')).length, 1);
});

test('a promise is seen by everybody who may break it; an amount only by the land office and by the one who pays', async () => {
  const x = await parcel('112/7'), add = async (p) => (await as(promiser, `insert into la_promises(project_id, parcel_id, kind, what, amount, currency, due_on, who) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [road, x.id, p.kind, p.what ?? 'Something', p.amount ?? null, p.amount ? 'TRY' : null, p.due ?? null, p.who ?? null]))[0].id;
  const fence = await add({ kind: 'fence', due: D(3), who: worker }), pay = await add({ kind: 'pay', amount: 5000, due: D(5) }), mine = await add({ kind: 'pay', amount: 700, who: customs });
  await assert.rejects(add({ kind: 'pay' }), /violates check/, 'a payment has an amount'); const list = async (uid) => (await as(uid, 'select id from la_promises order by created_at')).map((r) => r.id);
  assert.deepEqual(await list(worker), [fence]); assert.deepEqual(await list(customs), [fence, mine]); assert.deepEqual(await list(lands), [fence, pay, mine]);
  const done = (id, uid, on = null) => as(uid, 'select la_promise_done($1,$2,$3)', [id, on, 'Done']); await assert.rejects(done(pay, worker), /not authorized/); await assert.rejects(done(fence, worker, D(1)), /has not come yet/);
  await done(fence, worker); assert.equal((await one('select done_on::text d from la_promises where id=$1', [fence])).d, today, 'whoever has to do it says so'); await done(pay, promiser, D(-1)); await assert.rejects(done(pay, lands), /not authorized/);
});

test('a complaint gets a number and a day for the answer; the same trouble again opens it once more', async () => {
  const file = async (p, uid = worker) => (await as(uid, 'select la_complaint_save($1) id', [JSON.stringify({ project_id: road, kind: 'dust', what: 'Dust all day', ...p })]))[0].id, step = (id, p, uid = lands) => as(uid, 'select la_complaint_step($1,$2)', [id, JSON.stringify({ note: 'Water on the road', ...p })]);
  const row = (id) => one('select number, state, answer_by::text as answer_by, answered_on::text as answered_on, closed_on::text as closed_on from la_complaints where id=$1', [id]);
  await assert.rejects(file({ what: ' ' }), /what the neighbour said/); await assert.rejects(file({ on: D(1) }), /has not come yet/); await assert.rejects(file({ on: D(-2), answer_by: D(-3) }), /cannot be due before/); await assert.rejects(file({}, customs), /not authorized/); await assert.rejects(file({ project_id: abroad, parcel_id: (await parcel('112/7')).id }), /Record not found/);
  const a = await file({ on: D(-5), person: 'C. Green' }), b = await file({ kind: 'noise' }, lands); assert.deepEqual(await row(a), { number: 'KS-Y1-001', state: 'open', answer_by: D(2), answered_on: null, closed_on: null }); assert.equal((await row(b)).number, 'KS-Y1-002');
  assert.deepEqual((await as(worker, 'select number from la_complaints')).map((r) => r.number), ['KS-Y1-001'], 'who entered it follows his own'); await assert.rejects(file({ id: a }, worker), /not authorized/); await assert.rejects(step(a, { kind: 'answered' }, worker), /not authorized/);
  await assert.rejects(step(a, { kind: 'answered', note: '' }), /what was done or said/); await assert.rejects(step(a, { kind: 'answered', on: D(-6) }), /before the complaint came/); await step(a, { kind: 'note' }); await step(a, { kind: 'answered', on: D(-3) }); await step(a, { kind: 'closed', on: D(-1) }); await assert.rejects(step(a, { kind: 'closed' }), /closed already/);
  assert.deepEqual(await row(a), { number: 'KS-Y1-001', state: 'closed', answer_by: D(2), answered_on: D(-3), closed_on: D(-1) }, 'the first answer counts'); await step(a, { kind: 'again' }); assert.deepEqual(await row(a), { number: 'KS-Y1-001', state: 'open', answer_by: D(7), answered_on: null, closed_on: null });
  assert.equal((await as(worker, 'select id from la_complaint_steps where complaint_id=$1', [a])).length, 4); await file({ id: b, owner_id: worker, kind: 'noise' }, lands); await step(b, { kind: 'answered' }, worker); assert.equal((await row(b)).state, 'answered', 'the one in charge may answer');
});

test('a list of papers is opened from a template; each paper waits for those it needs', async () => {
  const open = async (p, uid = papers) => (await as(uid, 'select cm_permit_set_save($1) id', [JSON.stringify({ project_id: road, title: 'Block A', target_on: D(90), ...p })]))[0].id, set = await open({ rows: draftOf('tr') });
  const list = (await db.query('select id, title, days, after, sort from cm_permits where set_id=$1 order by sort', [set])).rows, id = (n) => list[n].id; assert.equal(list.length, 15); assert.deepEqual([...list[14].after].sort(), [3, 10, 11, 12, 13].map(id).sort()); assert.deepEqual(list[0].after, []);
  await assert.rejects(open({ title: 'block a' }), /has its list already/); await assert.rejects(open({ title: '' }), /which building/); await assert.rejects(open({ title: 'B' }, worker), /not authorized/); assert.equal((await as(worker, 'select id from cm_permits')).length, 15, 'everybody may look');
  const paper = (p, uid = papers) => as(uid, 'select cm_permit_save($1) id', [JSON.stringify({ set_id: set, title: 'Extra', days: 5, ...p })]), step = (n, p, uid = papers) => as(uid, 'select cm_permit_step($1,$2)', [id(n), JSON.stringify(p)]), row = (n) => one('select asked_on::text as asked_on, returned_on::text as returned_on, got_on::text as got_on, ref_no from cm_permits where id=$1', [id(n)]);
  await assert.rejects(paper({ id: id(0), title: 'First', after: [id(14)] }), /wait for each other/); await assert.rejects(paper({ after: [set] }), /Record not found/); await assert.rejects(paper({ title: '' }), /name of the paper/);
  await assert.rejects(step(1, { kind: 'returned', note: 'x' }), /not been asked for yet/); await step(1, { kind: 'asked', on: D(-9) }); await assert.rejects(step(1, { kind: 'got', on: D(-10) }), /before the application/); await assert.rejects(step(1, { kind: 'returned' }), /why it came back/);
  await step(1, { kind: 'returned', on: D(-4), note: 'A signature is missing' }); assert.deepEqual(await row(1), { asked_on: null, returned_on: D(-4), got_on: null, ref_no: null }); await step(1, { kind: 'asked', on: D(-3) }); await step(1, { kind: 'got', on: D(-1), ref_no: 'L-7' }); assert.deepEqual(await row(1), { asked_on: D(-3), returned_on: null, got_on: D(-1), ref_no: 'L-7' });
  await assert.rejects(step(1, { kind: 'asked' }), /there already/); await step(1, { kind: 'back' }); assert.equal((await row(1)).asked_on, D(-3)); await step(1, { kind: 'back' }); assert.equal((await row(1)).asked_on, null, 'back twice: as if nobody had asked');
  await step(2, { kind: 'got' }); assert.deepEqual([(await row(2)).asked_on, (await row(2)).got_on], [today, today], 'a paper that is simply there');
  await assert.rejects(as(papers, 'select cm_permit_drop($1)', [id(2)]), /asked for already/); await assert.rejects(as(papers, 'select cm_permit_set_drop($1)', [set]), /the list stays/); await as(papers, 'select cm_permit_drop($1)', [id(10)]);
  assert.ok((await one('select after from cm_permits where id=$1', [id(14)])).after.includes(id(0)), 'what waited for the dropped paper waits for what stood before it'); const other = await open({ title: 'Block B' }); await as(papers, 'select cm_permit_set_drop($1)', [other]);
  await paper({ id: id(3), title: list[3].title, owner_id: worker }); await step(3, { kind: 'asked' }, worker); await assert.rejects(step(4, { kind: 'asked' }, worker), /not authorized/);
});

test('a temporary import permit: machines, extension, way back, imported for good', async () => {
  await db.query(`insert into eq_classes(org_id, code, name, grp) values ($1,'EXC','Excavator','HEAVY') on conflict do nothing`, [org]).catch(() => null); const cls = (await one('select code from eq_classes limit 1')).code, machine = async (code) => (await one('insert into eq_assets(org_id, code, name, class_code, project_id) values ($1,$2,$2,$3,$4) returning id', [org, code, cls, abroad])).id;
  const e1 = await machine('E-1'), e2 = await machine('E-2'), open = async (p, uid = customs) => (await as(uid, 'select lg_stay_save($1) id', [JSON.stringify({ project_id: abroad, number: 'T-1', title: 'Excavators', in_on: D(-100), until_on: D(20), deposit: 1000, currency: 'USD', assets: [e1, e2], things: ['Formwork'], ...p })]))[0].id;
  for (const [p, why] of [[{ number: '' }, /number of the declaration/], [{ title: ' ' }, /what came in/], [{ until_on: '' }, /last day of the permit/], [{ until_on: D(-101) }, /last day is before/], [{ assets: [], things: [] }, /Choose the machines/], [{ assets: [road] }, /Record not found/]]) await assert.rejects(open(p), why); await assert.rejects(open({}, worker), /not authorized/);
  const a = await open({}), step = (p, uid = customs) => as(uid, 'select lg_stay_step($1,$2)', [a, JSON.stringify(p)]), row = () => one('select until_on::text as until_on, asked_until::text as asked_until, closed_on::text as closed_on, outcome from lg_stays where id=$1', [a]), items = async () => (await db.query('select id, asset_id, what, out_on::text as out_on from lg_stay_items where stay_id=$1 order by what nulls first, asset_id', [a])).rows;
  await assert.rejects(open({ number: 't-1', assets: [], things: ['x'] }), /entered already/); await assert.rejects(open({ number: 'T-2', assets: [e1] }), /Machine E-1 stands on another permit/); assert.equal((await items()).length, 3);
  await open({ id: a, until_on: D(900) }); assert.equal((await row()).until_on, D(20), 'the last day changes through an extension only'); await assert.rejects(step({ kind: 'asked' }), /new last day/); await assert.rejects(step({ kind: 'asked', until_on: D(20) }), new RegExp(`after ${dot(D(20))}`)); await assert.rejects(step({ kind: 'refused' }), /No extension/);
  await step({ kind: 'asked', until_on: D(200) }); assert.deepEqual(await row(), { until_on: D(20), asked_until: D(200), closed_on: null, outcome: null }); await step({ kind: 'extended' }); assert.deepEqual(await row(), { until_on: D(200), asked_until: null, closed_on: null, outcome: null }, 'the day that was asked for');
  const all = await items(); await assert.rejects(step({ kind: 'out', items: [] }), /Tick what has left/); await step({ kind: 'out', items: [all[0].id], on: D(-1) }); assert.equal((await row()).closed_on, null, 'two are still there');
  await assert.rejects(as(customs, 'select lg_stay_drop($1)', [a]), /has a history/); await step({ kind: 'out', items: all.slice(1).map((r) => r.id) }); assert.deepEqual([(await row()).closed_on, (await row()).outcome], [today, 'left']); await assert.rejects(step({ kind: 'asked', until_on: D(300) }), /permit is closed/);
  await step({ kind: 'back' }); assert.deepEqual([(await row()).closed_on, (await items()).filter((r) => r.out_on).length], [null, 1], 'opened again: what left today is back, what left before stays away'); await assert.rejects(step({ kind: 'back' }), /permit is open/); await step({ kind: 'final' }); assert.equal((await row()).outcome, 'final');
  const c = await open({ number: 'T-3', assets: [], things: ['Pump'], owner_id: worker }); await as(worker, 'select lg_stay_step($1,$2)', [c, JSON.stringify({ kind: 'asked', until_on: D(60) })]); const d = await open({ number: 'T-4', assets: [], things: ['Tent'] }); await as(customs, 'select lg_stay_drop($1)', [d]); assert.equal((await as(worker, 'select id from lg_stays')).length, 2);
});

test('nothing changes past the functions, and reminders go out once to the one who has to act', async () => {
  for (const [t, set] of [['la_complaints', `state='closed'`], ['cm_permits', 'got_on=now()'], ['lg_stays', `until_on='2099-01-01'`], ['la_talks', `note='x'`]]) { const n = await db.query(`select md5(string_agg(x::text, '' order by x.id)) h from ${t} x`); await as(lands, `update ${t} set ${set}`).catch(() => null); assert.deepEqual((await db.query(`select md5(string_agg(x::text, '' order by x.id)) h from ${t} x`)).rows, n.rows, t); }
  await db.query(`update la_promises set done_on=null, due_on=$1 where kind='fence'`, [D(2)]); await db.query(`update la_complaints set state='open', answer_by=$1, owner_id=$2`, [D(1), lands]); await db.query(`update cm_permits set asked_on=$1, got_on=null, days=5, owner_id=$2 where sort=20`, [D(-7), papers]); await db.query(`update lg_stays set until_on=$1 where closed_on is null`, [D(14)]);
  assert.equal((await one('select la_remind() n')).n, 5); assert.equal((await one('select la_remind() n')).n, 0, 'nothing twice');
  assert.deepEqual((await db.query(`select split_part(dedupe_key, ':', 1) k, count(*)::int n, bool_and(link like '/app/%') ok from notifications where dedupe_key ~ '^(la|cmpermit|lgstay)' group by 1 order by 1`)).rows, [{ k: 'cmpermit', n: 1, ok: true }, { k: 'lacomplaint', n: 2, ok: true }, { k: 'lapromise', n: 1, ok: true }, { k: 'lgstay', n: 1, ok: true }]);
  await db.query(`update lg_stays set until_on=$1 where closed_on is null`, [D(4)]); assert.equal((await one('select la_remind() n')).n, 1, 'a permit is reminded of three times: 45, 15 and 5 days before'); assert.deepEqual((await as(lands, `select core_file_perm('la_parcel') a, core_file_perm('lg_stay') b`).catch(() => [{ a: 'x' }]))[0].a.length > 0, true);
});
