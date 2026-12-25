// Joint ventures, insurance damages and the terms of a policy (0165): what each function allows, who sees what, what is reminded of.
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
const admin = await user('admin', 'admin'), money = await user('money'), chief = await user('chief'), worker = await user('worker'), insurer = await user('insurer'), garage = await user('garage');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one('select core_today()::text d')).d, D = (n) => addDays(today, n), dot = (d) => d.split('-').reverse().join('.');
const profile = async (uid, code, keys) => {
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
await profile(money, 'money', ['ventures.records.view', 'ventures.accounts.change', 'maliyet.cash.view']); await profile(chief, 'chief', ['ventures.records.view', 'ventures.decisions.change']); await profile(worker, 'worker', ['contracts.damages.create']);
await profile(insurer, 'insurer', ['contracts.damages.create', 'contracts.damages.change', 'contracts.papers.manage']); await profile(garage, 'garage', ['contracts.damages.create']);
const project = async (no) => (await one(`insert into projects(job_no, name, org_id, country) values ($1,$1,$2,'TR') returning id`, [no, org])).id, bridge = await project('Y1'), tower = await project('Y2');
const call = (name, uid, p) => as(uid, `select ${name}($1) r`, [JSON.stringify(p)]).then((r) => r[0].r);
const ps = (x = {}) => [{ name: 'We', share: 60, ours: true, lead: true, ...x }, { name: 'Partner B', share: 40 }], venture = (p = {}, uid = money) => call('jv_save', uid, { project_id: bridge, name: 'Bridge JV', currency: 'USD', signed_on: D(-200), call_days: 15, late_pct: 12, both_over: 250000, quiet_days: 14, partners: ps(), ...p });
let v, we, they;

test('a venture has two partners at least, one of them we, one who leads, and shares of a hundred', async () => {
  for (const [p, why] of [[{ partners: [ps()[0]] }, /at least two partners/], [{ partners: ps({ share: 59 }) }, /make 99 percent together/], [{ partners: ps({ ours: false }) }, /we are/], [{ partners: ps({ lead: false }) }, /leads/], [{ partners: [ps()[0], { name: 'we', share: 40 }] }, /same name/], [{ name: ' ' }, /name of the venture/], [{ project_id: null }, /Choose the project/]]) await assert.rejects(venture(p), why);
  await assert.rejects(venture({}, chief), /not authorized/); v = await venture(); await assert.rejects(venture(), /its venture already/);
  const rows = await as(chief, 'select id, name, share::float8 as share, ours, sort from jv_partners order by sort'); assert.deepEqual(rows.map((r) => [r.name, r.share, r.ours, r.sort]), [['We', 60, true, 1], ['Partner B', 40, false, 2]]); [we, they] = rows.map((r) => r.id);
  for (const t of ['jv_ventures', 'jv_partners']) assert.equal((await as(worker, `select count(*)::int n from ${t}`))[0].n, 0, 'nobody else sees the partners'); await as(money, 'update jv_partners set share = 90').catch(() => null); assert.equal((await one('select sum(share)::float8 s from jv_partners')).s, 100, 'only through the functions');
  await venture({ id: v, name: 'Bridge JV', partners: [{ id: they, name: 'We', share: 40, lead: true }, { id: we, name: 'Partner B', share: 60, ours: true }] }); await venture({ id: v, partners: [{ id: we, ...ps()[0] }, { id: they, ...ps()[1] }] }); assert.deepEqual((await as(money, 'select name from jv_partners order by sort')).map((r) => r.name), ['We', 'Partner B'], 'names and marks may change places');
});

test('a call for money is split by the shares to the cent, and stays as it was once somebody has paid', async () => {
  const ask = (p, uid) => call('jv_call_save', uid ?? money, { venture_id: v, amount: 100000.01, why: 'Steel', ...p }), pay = (p) => call('jv_move_save', money, { venture_id: v, partner_id: they, kind: 'cash', ...p });
  await assert.rejects(ask({}, chief), /not authorized/); await assert.rejects(ask({ why: '' }), /what the money is for/); await assert.rejects(ask({ amount: 0 }), /how much is needed/); await assert.rejects(ask({ asked_on: D(-3), due_on: D(-4) }), /before it was asked/);
  const c = await ask({ asked_on: D(-20) }), row = await one('select number, due_on::text d from jv_calls where id=$1', [c]); assert.deepEqual(row, { number: 'NC-Y1-001', d: D(-5) }, 'the days of the agreement');
  const parts = async () => (await db.query('select amount::float8 a from jv_call_parts where call_id=$1 order by amount desc', [c])).rows.map((r) => r.a); assert.deepEqual(await parts(), [60000.01, 40000]);
  await assert.rejects(pay({ call_id: c, amount: 40000.01 }), /Only 40,?000.00 USD of this call is open|Only .* of this call is open/); await assert.rejects(pay({ call_id: c, amount: 10, on: D(1) }), /has not come yet/); const whole = await pay({ call_id: c }); assert.equal((await one('select amount::float8 a from jv_moves where id=$1', [whole])).a, 40000, 'no amount: everything that is open'); await assert.rejects(pay({ call_id: c }), /Enter the amount/); await as(money, 'select jv_move_drop($1)', [whole]); const m = await pay({ call_id: c, amount: 15000, on: D(-4) });
  await assert.rejects(ask({ id: c, amount: 5 }), /amount stays/); await assert.rejects(as(money, 'select jv_call_drop($1)', [c]), /call stays/); await venture({ id: v, partners: [{ id: we, ...ps()[0], share: 70 }, { id: they, ...ps()[1], share: 30 }] }); assert.deepEqual(await parts(), [60000.01, 40000], 'other shares do not change an old call');
  await venture({ id: v, partners: [{ id: we, ...ps()[0] }, { id: they, ...ps()[1] }] }); await assert.rejects(venture({ id: v, partners: [{ id: we, ...ps()[0], share: 60 }, { name: 'New one', share: 40 }] }), /Partner B has entries/); await assert.rejects(venture({ id: v, currency: 'EUR', partners: [{ id: we, ...ps()[0] }, { id: they, ...ps()[1] }] }), /kept in USD/);
  // The open rest stands in the weekly cash of the company: money of the partner comes in, our own part is no money that leaves the company twice
  const cash = (await as(money, `select kind, amount::float8 a from fin_cash_items($1::date) where kind like 'partners%'`, [D(60)])); assert.ok(cash.length >= 1 && cash.some((x) => Math.abs(x.a) === 25000), JSON.stringify(cash));
  await as(money, 'select jv_move_drop($1)', [m]); await as(money, 'select jv_call_drop($1)', [c]); assert.equal((await one('select count(*)::int n from jv_calls')).n, 0);
});

test('a machine counts from the day the others accept it, at the amount they accept', async () => {
  const give = (p) => call('jv_move_save', money, { venture_id: v, partner_id: they, kind: 'machine', on: D(-10), amount: 1000, what: 'Crane', ...p }), row = (id) => one('select amount::float8 a, agreed_on::text d from jv_moves where id=$1', [id]);
  await assert.rejects(give({ what: '' }), /what the partner gave/); await assert.rejects(give({ kind: null }), /Choose what it was/); const m = await give(), agree = (on, amount = null, id = m, uid = money) => as(uid, 'select jv_move_agree($1,$2,$3)', [id, on, amount]);
  await assert.rejects(agree(D(-11)), /before the entry/); await assert.rejects(agree(D(-1), null, m, chief), /not authorized/); await agree(D(-1), 900); assert.deepEqual(await row(m), { a: 900, d: D(-1) }); await assert.rejects(give({ id: m, amount: 5 }), /accepted this entry/); await assert.rejects(as(money, 'select jv_move_drop($1)', [m]), /accepted this entry/);
  await agree(null); assert.equal((await row(m)).d, null); const cash = await give({ kind: 'cash', what: null }); await assert.rejects(agree(D(0), null, cash), /needs no acceptance/); await as(money, 'select jv_move_drop($1)', [m]); await as(money, 'select jv_move_drop($1)', [cash]);
});

test('a question is settled by the last yes; silence is a yes only when the agreement says so and its days are over', async () => {
  const ask = (p = {}, uid = chief) => call('jv_matter_save', uid, { venture_id: v, title: 'Second rig', asked_on: D(-10), ...p }), vote = (id, who, say, x = {}, uid = chief) => as(uid, 'select jv_vote($1,$2,$3,$4,$5,$6) r', [id, who, say, x.on ?? null, x.person ?? null, x.note ?? null]).then((r) => r[0].r), row = (id) => one('select number, state, settled_on::text d, result from jv_matters where id=$1', [id]);
  await assert.rejects(ask({}, money), /not authorized/); await assert.rejects(ask({ title: '' }), /has to be decided/); await assert.rejects(ask({ needed_on: D(-11) }), /cannot be needed before/);
  const a = await ask({ amount: 600000, needed_on: D(5) }); assert.equal((await row(a)).number, 'OK-Y1-001'); await assert.rejects(vote(a, they, 'no'), /why the partner says no/); await assert.rejects(vote(a, they, 'yes', { on: D(-11) }), /before the question/); await assert.rejects(vote(a, they, 'yes', {}, money), /not authorized/);
  assert.equal(await vote(a, we, 'yes', { on: D(-9) }), 'open'); await assert.rejects(as(chief, 'select jv_silence($1)', [a]), new RegExp(`until ${dot(D(4))}`)); await assert.rejects(ask({ id: a, title: 'Other', venture_id: v }), /answered already/); await assert.rejects(as(chief, 'select jv_matter_drop($1)', [a]), /answered already/);
  assert.equal(await vote(a, they, 'yes', { on: D(-2), person: 'N.' }), 'agreed'); assert.deepEqual([(await row(a)).state, (await row(a)).d], ['agreed', D(-2)]); await assert.rejects(vote(a, they, 'no', { note: 'x' }), /is settled/);
  const b = await ask({ asked_on: D(-30), title: 'Loan' }); assert.equal((await as(chief, 'select jv_silence($1) r', [b]))[0].r, 2); assert.deepEqual([(await row(b)).state, (await row(b)).d], ['agreed', D(-16)], 'on the day on which silence became a yes'); assert.ok((await db.query('select silent from jv_votes where matter_id=$1', [b])).rows.every((r) => r.silent));
  const c = await ask({ title: 'New subcontractor' }); assert.equal(await vote(c, they, 'no', { note: 'Too dear' }), 'open'); await assert.rejects(as(chief, `select jv_matter_end($1,'refused')`, [c]), /how it was settled/); await as(chief, `select jv_matter_end($1,'refused',$2,'Asked again later')`, [c, D(-1)]); assert.deepEqual(await row(c), { number: 'OK-Y1-003', state: 'refused', d: D(-1), result: 'Asked again later' });
  const e = await ask({ title: 'Typed by mistake' }); await as(chief, 'select jv_matter_drop($1)', [e]); assert.equal(await row(e), undefined);
  await assert.rejects(as(money, 'select jv_drop($1)', [v]), /has a history/); await assert.rejects(as(money, 'select jv_close($1,$2)', [v, D(1)]), /has not come yet/);
});

test('whoever sees a damage reports it: the policy of its day, the last day to tell the insurer and the person in charge follow', async () => {
  const paper = async (title, p, x = {}) => (await one(`insert into ct_papers(org_id, kind, title, project_id, issued_on, expires_on, currency, owner_id, created_by) values ($1,'insurance',$2,$3,$4,$5,'TRY',$6,$7) returning id`, [org, title, p, x.from ?? D(-100), x.to ?? D(100), x.owner ?? insurer, admin])).id;
  const site = await paper('Site', bridge), machines = await paper('Machines', null, { owner: garage }), terms = (id, p, uid = insurer) => call('ct_policy_save', uid, { paper_id: id, covers: ['works', 'fire'], tell_days: 5, lapse_months: 24, ...p });
  await assert.rejects(terms(site, {}, worker), /not authorized/); await assert.rejects(terms(site, { covers: [] }), /what the policy pays for/); await terms(site, { excess: 250 }); await terms(machines, { covers: ['machine'], tell_days: 3, excess_pct: 10 });
  const report = (p, uid = worker) => call('ct_damage_report', uid, { project_id: bridge, kind: 'works', on: D(-1), what: 'Bent formwork', guess: 1000, papers: ['Photos', 'Report'], ...p }), row = (id) => one('select number, paper_id, tell_by::text t, lapses_on::text l, owner_id, state, told_on::text told, claimed::float8 as claimed, offered::float8 as offered, paid::float8 as paid, closed_on::text c from ct_damages where id=$1', [id]);
  await assert.rejects(report({ what: '' }), /what happened/); await assert.rejects(report({ on: D(1) }), /has not come yet/); await assert.rejects(report({ project_id: null }), /Choose the project/); await assert.rejects(report({}, chief), /not authorized/);
  const a = await report({}), x = await row(a); assert.deepEqual([x.number, x.paper_id, x.t, x.owner_id, x.state], ['HS-Y1-001', site, D(4), insurer, 'new']); assert.equal((await one(`select count(*)::int n from notifications where user_id=$1 and title like 'A damage was reported: HS-Y1-001%'`, [insurer])).n, 1);
  assert.equal((await row(await report({ project_id: tower }))).paper_id, null, 'no policy pays for works there'); const m = await report({ project_id: tower, kind: 'machine' }), step = (id, p, uid = insurer) => as(uid, 'select ct_damage_step($1,$2)', [id, JSON.stringify(p)]);
  // Whoever is in charge carries his file on without the general permission; nobody else does
  assert.deepEqual([(await row(m)).owner_id, (await row(m)).t], [garage, D(2)]); await step(m, { kind: 'told', on: D(-1), file_no: 'F-1' }, garage); await assert.rejects(step(a, { kind: 'told' }, garage), /not authorized/); await assert.rejects(step(a, { kind: 'told' }, worker), /not authorized/);
  await assert.rejects(step(a, { kind: 'claimed', amount: 5 }), /when the insurer was told/); await assert.rejects(step(a, { kind: 'told', on: D(-2) }), /before the damage/); await step(a, { kind: 'told', on: D(0) }); await assert.rejects(step(a, { kind: 'told' }), /was told on/);
  await assert.rejects(step(a, { kind: 'expert' }), /name of the expert/); await assert.rejects(step(a, { kind: 'claimed' }), /Enter the amount/); await assert.rejects(step(a, { kind: 'refused' }), /why the insurer refuses/); await step(a, { kind: 'claimed', amount: 1200 }); await step(a, { kind: 'offered', amount: 700 }); await step(a, { kind: 'refused', note: 'Late' }); await step(a, { kind: 'open', note: 'We object' });
  assert.equal((await row(a)).state, 'offered', 'it goes on where it stood'); await step(a, { kind: 'advance', amount: 300 }); await step(a, { kind: 'paid', amount: 500 }); const y = await row(a); assert.deepEqual([y.state, y.paid, y.c], ['paid', 800, today]); await assert.rejects(step(a, { kind: 'offered', amount: 1 }), /file is closed/);
  // A wrong entry is taken back, one after the other: the file stands where it stood before each of them
  const undo = (uid = insurer) => as(uid, 'select ct_damage_undo($1) r', [a]).then((r) => r[0].r), stand = async () => { const r = await row(a); return [r.state, r.claimed, r.offered, r.paid, r.c]; }; await assert.rejects(undo(worker), /not authorized/);
  assert.equal(await undo(), 'paid'); assert.deepEqual(await stand(), ['offered', 1200, 700, 300, null]); assert.deepEqual([await undo(), await undo()], ['advance', 'open']); assert.deepEqual(await stand(), ['refused', 1200, 700, 0, null]); await undo(); assert.deepEqual([await undo(), ...(await stand())], ['offered', 'claimed', 1200, null, 0, null]);
  await step(a, { kind: 'offered', amount: 700 }); await step(a, { kind: 'paid', amount: 800 });
  const paperRow = (await as(worker, 'select id from ct_damage_papers where damage_id=$1 order by sort', [a]))[0].id; await assert.rejects(as(insurer, 'select ct_damage_paper($1,$2)', [paperRow, D(0)]), /file is closed/); await assert.rejects(as(insurer, 'select ct_damage_drop($1)', [a]), /has a history/);
  // Another day moves the last day to tell the insurer, unless somebody set it by hand
  const b = await report({ what: 'Fire', kind: 'fire', on: D(-3) }), save = (p) => call('ct_damage_save', insurer, { id: b, kind: 'fire', what: 'Fire', paper_id: site, owner_id: insurer, ...p }); await save({ on: D(-2), tell_by: D(2) }); assert.equal((await row(b)).t, D(3)); await save({ on: D(-2), tell_by: D(1) }); assert.equal((await row(b)).t, D(1)); await as(insurer, 'select ct_damage_drop($1)', [b]);
  // A renewed policy keeps its promises
  await as(insurer, `select ct_paper_renew($1,'N-2',$2,$3,null)`, [site, D(101), D(466)]); assert.deepEqual(await one(`select y.covers, y.excess::float8 as e from ct_policies y join ct_papers p on p.id = y.paper_id where p.ref_no='N-2'`), { covers: ['works', 'fire'], e: 250 });
});

test('accidents and damaged goods are offered as files once: a file or a reason ends it', async () => {
  const event = async (type, on) => (await one(`insert into hse_events(org_id, project_id, number, event_type, event_date, description) values ($1,$2,$3,$4,$5,'A machine hit the fence') returning id`, [org, bridge, `E${on}${type}`, type, on])).id;
  const a = await event('property', D(-3)), b = await event('lti', D(-4)); await event('property', D(-90)); await event('near_miss', D(-1)); const hints = async (uid = insurer) => (await as(uid, 'select source, kind from ct_damage_hints()')).map((r) => [r.source, r.kind]);
  assert.deepEqual(await hints(), [[`hse:${a}`, 'works'], [`hse:${b}`, 'person']]); assert.deepEqual(await hints(worker), [], 'only for whoever follows the damages');
  await call('ct_damage_report', worker, { project_id: bridge, kind: 'works', on: D(-3), what: 'Fence', source: `hse:${a}` }); await assert.rejects(call('ct_damage_report', worker, { project_id: bridge, kind: 'works', on: D(-3), what: 'Fence', source: `hse:${a}` }), /a file for this already/);
  await assert.rejects(as(insurer, 'select ct_damage_skip($1,$2)', [`hse:${b}`, ' ']), /nothing for the insurer/); await as(insurer, 'select ct_damage_skip($1,$2)', [`hse:${b}`, 'Paid by social security']); assert.deepEqual(await hints(), []);
});

test('whoever is in charge is reminded once of each day that counts', async () => {
  const c = await call('jv_call_save', money, { venture_id: v, amount: 1000, why: 'Wages', asked_on: D(-20), due_on: D(-2) }); await call('jv_matter_save', chief, { venture_id: v, title: 'Camp', asked_on: D(-12), needed_on: D(2) }); await db.query('update jv_ventures set owner_id=$1 where id=$2', [money, v]);
  await db.query(`delete from notifications where dedupe_key like 'ctdamage:%'`); await one('select jv_remind() n'); const mine = async (uid) => (await db.query(`select title from notifications where user_id=$1 and (dedupe_key like 'jv%' or dedupe_key like 'ctdamage:%') order by title`, [uid])).rows.map((r) => r.title);
  assert.deepEqual(await mine(money), ['A decision of the partners is still missing: OK-Y1-005 · ' + dot(D(2)), `A partner has not paid its part: NC-Y1-002 · ${dot(D(-2))}`, `Our part of a cash call falls due: NC-Y1-002 · ${dot(D(-2))}`, `Our silence soon counts as a yes: OK-Y1-005 · ${dot(D(2))}`].sort());
  assert.ok((await mine(insurer)).every((t) => /^The insurer has not been told yet: HS-Y1-/.test(t))); const n = (await one('select count(*)::int n from notifications')).n; await one('select jv_remind() n'); assert.equal((await one('select count(*)::int n from notifications')).n, n, 'not twice');
  await db.query('update jv_moves set on_day = on_day where call_id=$1', [c]); for (const f of ['jv_remind()', `ct__damage_may(gen_random_uuid())`]) await assert.rejects(as(money, `select ${f}`), /permission denied/);
});
