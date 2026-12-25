// Management (0169): what changed since a day, corrections judged, meters read and charged, the lowest price, subscriptions. What each function allows, who sees what, who is reminded.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts'), { addMonths } = await import('../src/lib/camp.ts');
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
const NUM = /^-?\d+(\.\d+)?$/, plain = (v) => (v instanceof Date && v.toISOString().endsWith('T00:00:00.000Z') ? v.toISOString().slice(0, 10) : typeof v === 'string' && NUM.test(v) ? Number(v) : v);
/** A database function, called as this person; days and figures come back as they are written. */
async function call(uid, fn, ...args) {
  const rows = await as(uid, `select * from ${fn}(${args.map((_, i) => `$${i + 1}`).join()})`, args.map((a) => (a && typeof a === 'object' && !Array.isArray(a) ? JSON.stringify(a) : a)));
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, plain(v)])));
}
const get = async (...a) => Object.values((await call(...a))[0])[0];
const admin = await user('admin', 'admin'), chief = await user('chief'), camp = await user('camp'), clerk = await user('clerk'), sales = await user('sales'), it = await user('it'), quality = await user('quality'), nobody = await user('nobody'), outside = await user('outside');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one('select core_today()::text d')).d, D = (n) => addDays(today, n);
const profile = async (uid, code, keys) => {
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
await profile(chief, 'chief_x', ['rapor.words.change']); await profile(camp, 'camp_x', ['camp.setup.change', 'camp.meters.change', 'camp.charges.view', 'camp.charges.change']); await profile(clerk, 'clerk_x', ['camp.meters.change']);
await profile(sales, 'sales_x', ['property.floor.view', 'property.setup.change']); await profile(it, 'it_x', ['it.subs.view', 'it.subs.change']); await profile(quality, 'quality_x', ['qaqc.ncr.change']); await profile(nobody, 'nobody_x', []); await profile(outside, 'outside_x', ['rapor.words.change', 'camp.charges.view']);
const site = async (no) => (await one(`insert into projects(job_no, name, org_id, country) values ($1,$1,$2,'TR') returning id`, [no, org])).id, s1 = await site('S1'), s2 = await site('S2');
const firm = async (name) => (await one(`insert into vendors(name, org_id, vendor_type) values ($1,$2,'subcontractor') returning id`, [name, org])).id, mason = await firm('Mason'), pipes = await firm('Pipes');
const guest = (await one(`insert into dc_orgs(org_id, code, name, kind) values ($1,'SUP','Supplier','vendor') returning id`, [org])).id; await db.query('insert into dc_org_members(org_id, user_id, tenant_id) values ($1,$2,$3)', [guest, outside, org]);
const NO = /not authori[sz]ed/i;

const plan = (await one(`insert into pl_schedules(org_id, project_id, name) values ($1,$2,'P') returning id`, [org, s1])).id;
const work = (code, end, name = code) => db.query('insert into pl_activities(org_id, schedule_id, code, name, start_date, finish_date) values ($1,$2,$3,$4,$5,$6)', [org, plan, code, name, D(-40), end]);
const ends = async (day = D(-1), who = chief) => { const f = (await call(who, 'pl_finish_on', day)).find((x) => x.project_id === s1); return f ? [f.was, f.is_now, f.moved] : null; };
const moved = async (day = D(-1)) => (await call(chief, 'pl_moved_list', s1, day)).map((m) => [m.code, m.was, m.is_now]);
test('what changed: the end of a programme on a day and now, and the work that moved it', async () => {
  await work('A', D(30)); await work('B', D(50)); await db.query(`update pl_activities set created_at = now() - interval '20 days' where schedule_id=$1`, [plan]);
  assert.deepEqual([await ends(), await ends(D(-30))], [[D(50), D(50), 0], [null, D(50), 0]], 'before the programme was there nothing can be compared');
  await as(admin, 'update pl_activities set finish_date=$2 where schedule_id=$1 and code=$3', [plan, D(60), 'B']); await as(admin, 'update pl_activities set finish_date=$2 where schedule_id=$1 and code=$3', [plan, D(64), 'B']);
  assert.deepEqual([await ends(), await moved(), await ends(today)], [[D(50), D(64), 1], [['B', D(50), D(64)]], [D(64), D(64), 0]], 'two steps on one day are one move, and the evening of today knows it already');
  assert.equal((await one('select moved_by from pl_moves limit 1')).moved_by, admin); await db.query(`update pl_activities set name='Walls' where schedule_id=$1 and code='A'`, [plan]); assert.equal((await moved()).length, 1, 'a new name is no move');
  await work('C', D(90)); assert.deepEqual(await ends(), [D(50), D(90), 1], 'work added since then moves the end, but had no day before'); await db.query(`delete from pl_activities where schedule_id=$1 and code='C'`, [plan]);
  await db.query(`delete from pl_activities where schedule_id=$1 and code='B'`, [plan]); assert.deepEqual([await ends(), await moved()], [[D(50), D(30), 0], [['B', D(50), null]]], 'work taken out of the programme');
  assert.equal(await ends(D(-1), outside), null); assert.deepEqual(await call(outside, 'pl_moved_list', s1, D(-1)), []);
});
test('what changed: a programme that is loaded again as a whole does not count as moved', async () => {
  await db.query('delete from pl_moves'); await work('B', D(50)); await db.query(`update pl_activities set created_at = now() - interval '20 days' where schedule_id=$1`, [plan]); await db.query('delete from pl_moves');
  await db.query('delete from pl_activities where schedule_id=$1', [plan]); await work('A', D(30)); await work('B', D(57)); await work('N', D(20));
  assert.deepEqual([await moved(), await ends()], [[['B', D(50), D(57)]], [D(50), D(57), 1]]); assert.deepEqual((await db.query(`select code from pl_activities where schedule_id=$1 and created_at < now() - interval '19 days' order by code`, [plan])).rows.map((r) => r.code), ['A', 'B'], 'the same work keeps the day on which it came');
  await db.query('update pl_moves set moved_at = now() - interval \'2 hours\', new_finish = null'); await db.query(`delete from pl_activities where schedule_id=$1 and code='B'`, [plan]); await db.query(`update pl_moves set moved_at = now() - interval '2 hours'`); await work('B', D(57));
  assert.equal((await one(`select count(*)::int n from pl_moves where code='B' and new_finish is null`)).n, 2, 'after an hour it is new work'); await db.query('delete from pl_schedules where id=$1', [plan]); assert.equal((await one('select count(*)::int n from pl_moves')).n, 0);
});
test('what changed: one sentence of the project; the same day corrects it', async () => {
  const say = (who, text) => get(who, 'rp_word_save', s1, text), words = async () => (await as(nobody, 'select body from rp_words where project_id=$1 order by written_at desc', [s1])).map((w) => w.body);
  await assert.rejects(say(nobody, 'Late panels'), NO); await assert.rejects(say(outside, 'Late panels'), NO); await assert.rejects(say(chief, ' x '), /at least one sentence/); await assert.rejects(say(chief, 'x'.repeat(601)), /600/); await assert.rejects(get(chief, 'rp_word_save', org, 'Late panels'), /not found/);
  const a = await say(chief, ' Late panels '), b = await say(chief, 'Late panels, two weeks'); assert.deepEqual([a === b, await words()], [true, ['Late panels, two weeks']]); await say(admin, 'The client agreed'); assert.equal((await words()).length, 2, 'another person writes his own');
  await db.query(`update rp_words set written_at = written_at - interval '2 days'`); await say(admin, 'Back on time'); assert.deepEqual((await words())[0], 'Back on time'); assert.equal((await words()).length, 3); await assert.rejects(as(chief, 'insert into rp_words(project_id, body) values ($1,$2)', [s1, 'around the page']), /row-level security/);
});

let no = 0;
const ncr = async (o = {}) => { const r = await one(`insert into ncr(org_id, number, title, status, project_id, vendor_id, root_cause_code, closed_date, effectiveness_due, corrective_action, verified_by) values ($1,$2,'Cold joint',$3,$4,$5,$6,$7,$8,'x',$9) returning id, number`, [org, `Q-${++no}`, o.status ?? 'closed', o.site ?? s1, o.firm ?? null, o.cause ?? 'WRK-01', o.closed ?? null, o.check ?? null, quality]); await db.query(`update ncr set created_at=($2::date + 1)::timestamp - interval '6 hours' where id=$1`, [r.id, o.on ?? D(-60)]); return r.id; };
test('correction: the same fault afterwards, by the rule of the company', async () => {
  const a = await ncr({ firm: mason, on: D(-60), closed: D(-50), check: D(-10) }), before = await ncr({ firm: mason, status: 'open', on: D(-55) }), same = await ncr({ firm: mason, status: 'open', on: D(-40) }); await ncr({ firm: pipes, status: 'open', on: D(-39) }); await ncr({ firm: mason, cause: 'DES-01', status: 'open', on: D(-38) }); await ncr({ firm: mason, status: 'void', on: D(-37) });
  const own = await ncr({ on: D(-60), closed: D(-45) }), away = await ncr({ on: D(-30), status: 'open', site: s2 }), row = async (id, who = nobody) => (await call(who, 'qc_effects', D(-100))).find((r) => r.id === id);
  let r = await row(a); assert.deepEqual([r.again, r.again_on, r.again_list.map((x) => x.id), r.until_on, r.raised_on], [1, D(-40), [same], D(40), D(-60)], 'another firm, another cause, an earlier or a withdrawn report do not count'); assert.equal((await row(own)).again, 0, 'without a firm only the same site counts'); assert.equal(await row(before), undefined);
  await db.query(`insert into ncr_chronic_policy(org_id, min_count, window_days, same_by) values ($1,3,30,'cause')`, [org]); r = await row(a); assert.deepEqual([r.again, r.until_on], [3, D(-20)], 'when the company counts by cause alone'); await db.query('delete from ncr_chronic_policy'); assert.equal(await row(a, outside), undefined); assert.ok(away);
  const judge = (who, ids, res, note = null, kind = null) => get(who, 'qc_effect_save', ids, res, note, kind);
  await assert.rejects(judge(nobody, [a], 'effective'), NO); await assert.rejects(judge(quality, [], 'effective'), /at least one/); await assert.rejects(judge(quality, [a, own], 'effective'), /came again after Q-1/); assert.equal((await row(own)).result, null, 'all or nothing'); await assert.rejects(judge(quality, [own], 'not_effective'), /what will be done/); await assert.rejects(judge(quality, [before], 'effective'), /Only a closed report/);
  assert.equal(await judge(quality, [own], 'effective'), 1); assert.equal(await judge(quality, [a], 'effective', ' Other crew ', 'training'), 1); r = await row(a); assert.deepEqual([r.result, r.note, r.fix_kind, r.checked_on, r.checked_by], ['effective', 'Other crew', 'training', today, quality]);
  await judge(quality, [a], null, null, 'method'); r = await row(a); assert.deepEqual([r.result, r.note, r.fix_kind], ['effective', 'Other crew', 'method'], 'only the kind of correction');
});

const M = (n) => addMonths(`${today.slice(0, 7)}-01`, n); // the first of a month
let grid, a1, b1;
test('meters: hung up behind the meter of the supplier, and never changed under its readings', async () => {
  const save = (who, o) => get(who, 'cp_meter_save', { project_id: s1, kind: 'power', place: 'Grid', start_on: M(-5), start_value: 0, ...o });
  await assert.rejects(save(clerk, { code: 'E-1' }), NO); grid = await save(camp, { code: 'E-1', factor: 10, supplier: 'Board' }); await assert.rejects(save(camp, { code: 'e-1 ' }), /already has a meter/); await assert.rejects(save(camp, { code: 'E-2', project_id: org }), /Choose the project/); await assert.rejects(save(camp, { code: 'E-2', place: ' ' }), /number of the meter/);
  a1 = await save(camp, { code: 'E-2', place: 'Shop', main_id: grid, vendor_id: mason }); b1 = await save(camp, { code: 'E-3', place: 'Office', main_id: grid });
  await assert.rejects(save(camp, { code: 'W-1', kind: 'water', main_id: grid }), /same site and measures the same/); await assert.rejects(save(camp, { code: 'E-9', main_id: a1 }), /not behind another one/); await assert.rejects(save(camp, { code: 'X', project_id: s2, main_id: grid }), /same site/);
  const spare = await save(camp, { code: 'E-8' }); await call(camp, 'cp_meter_drop', spare); assert.equal((await as(nobody, 'select id from cp_meters')).length, 3, 'everybody of the company sees the meters'); await assert.rejects(call(camp, 'cp_meter_drop', grid), /taken off instead/);
});
const read = (who, day, rows) => get(who, 'cp_meter_read', day, JSON.stringify(rows.map(([meter, value, o]) => ({ meter, value: String(value), ...o })))), month = async (n, id, who = camp) => (await call(who, 'cp_meter_month', M(n))).find((x) => x.meter_id === id);
test('meters: a round, and the numbers that are refused', async () => {
  await assert.rejects(read(nobody, M(-4), [[grid, 100]]), NO); await assert.rejects(read(clerk, D(1), [[grid, 100]]), /future/); await assert.rejects(read(clerk, M(-4), [[grid, '']]), /at least one number/); await assert.rejects(read(clerk, M(-5), [[grid, 100]]), /did not count on this day/);
  assert.equal(await read(clerk, M(-4), [[grid, 100], [a1, 400], [b1, 300]]), 3); await read(clerk, M(-3), [[grid, 200], [a1, 800], [b1, 600]]);
  await assert.rejects(read(clerk, M(-2), [[a1, 700]]), /Meter E-2 showed 800 on .* cannot run backwards/); await assert.rejects(read(clerk, addDays(M(-4), 5), [[a1, 900]]), /showed only 800/); await assert.rejects(read(clerk, M(-2), [[a1, 9000]]), /The number is right/);
  await read(clerk, M(-2), [[grid, 300], [a1, 1300, { new_from: 10 }], [b1, 850, { guess: true, note: 'Locked' }]]); await read(clerk, M(-1), [[grid, 400], [a1, 460], [b1, 1100]]);
  const u = await month(-2, a1); assert.deepEqual([u.used, u.until_on, u.guess, u.last_on, u.last_value, Math.round(u.usual)], [450, M(-1), false, M(-1), 460, Math.round((400 + 400 + 500) / 3)], 'a changed meter goes on where the old one stopped');
  assert.deepEqual([(await month(-2, grid)).used, (await month(-3, b1)).guess, await month(-1, a1).then((x) => x.used)], [1000, true, null], 'the factor on the plate; nothing is made up after the last number');
  await db.query('update cp_meters set start_on=$2 where id=$1', [a1, M(-5)]); await assert.rejects(get(camp, 'cp_meter_save', { id: a1, kind: 'power', code: 'E-2', place: 'Shop', start_on: M(-5), factor: 2 }), /has readings/); await assert.rejects(get(camp, 'cp_meter_save', { id: a1, kind: 'power', code: 'E-2', place: 'Shop', start_on: M(-4) }), /after the first reading/); await assert.rejects(get(camp, 'cp_meter_save', { id: a1, kind: 'power', code: 'E-2', place: 'Shop', start_on: M(-5), ended_on: M(-2) }), /readings after this day/);
  const mid = addDays(M(-1), 10); await read(clerk, mid, [[b1, 1200]]); const x = await month(-1, b1); assert.deepEqual([x.used, x.until_on], [100, mid]); await call(clerk, 'cp_meter_unread', (await one('select id from cp_readings where meter_id=$1 and on_day=$2', [b1, mid])).id); assert.equal((await month(-1, b1)).used, null);
});
test('meters: the bill of the supplier gives the price, and is held against our own count', async () => {
  const bill = (who, o) => get(who, 'cp_meter_bill_save', { meter_id: grid, from_on: M(-3), to_on: addDays(M(-2), -1), qty: 1000, amount: 5000, number: 'F-1', ...o });
  await assert.rejects(bill(clerk), NO); await assert.rejects(bill(camp, { meter_id: a1 }), /main meter/); await assert.rejects(bill(camp, { to_on: M(-4) }), /first and the last day/); await assert.rejects(bill(camp, { qty: 0 }), /units and the amount/); const f = await bill(camp); await assert.rejects(bill(camp, { number: 'F-2' }), /in another bill already/);
  let g = await month(-3, grid); assert.deepEqual([g.unit_price, g.price_from, g.amount, g.billed, g.counted], [5, 'bill', 5000, 1000, 1000]); assert.deepEqual([(await month(-3, a1)).amount, (await month(-3, a1)).billed], [2500, null], '500 units behind it at the price of the bill'); g = await month(-2, a1); assert.deepEqual([g.unit_price, g.price_from], [5, 'last'], 'the last bill until the new one comes');
  await bill(camp, { from_on: M(-2), to_on: addDays(M(-1), -1), qty: 1200, amount: 7200, number: 'F-2' }); g = await month(-2, grid); assert.deepEqual([g.billed, g.counted, g.unit_price], [1200, 1000, 6]);
  const blind = await month(-2, grid, clerk); assert.deepEqual([blind.used, blind.unit_price, blind.amount, blind.billed], [1000, null, null, null], 'who may only read meters sees no money'); assert.equal((await as(clerk, 'select id from cp_meter_bills')).length, 0); assert.deepEqual(await call(clerk, 'cp_meter_firms', M(-2)), []); assert.ok(f); await assert.rejects(call(clerk, 'cp_meter_bill_drop', f), NO);
});
test('meters: what a firm used is taken off its next payment, once', async () => {
  const charge = (who, n, v = mason) => get(who, 'cp_meter_charge', s1, v, M(n)), firms = async (n) => (await call(camp, 'cp_meter_firms', M(n))).map((x) => [x.vendor_id, x.amount, x.ready, x.charged, x.claim_status]);
  assert.deepEqual([await firms(-2), (await firms(-1))[0].slice(1, 3)], [[[mason, 2700, true, null, null]], [0, false]]); await assert.rejects(charge(clerk, -2), NO); await assert.rejects(charge(camp, 0), /not over yet/); await assert.rejects(charge(camp, -1), /Read the meters of this firm/); await assert.rejects(charge(camp, -2, pipes), /nothing to charge/);
  assert.equal(await charge(camp, -2), 1); await assert.rejects(charge(camp, -2), /nothing to charge/); const c = await one(`select kind, amount::float8 a, currency, status, notes, vendor_id from vendor_claims where kind='utility'`); assert.deepEqual(c, { kind: 'utility', a: 2700, currency: 'TRY', status: 'open', notes: `S1 · ${M(-2).slice(5, 7)}.${M(-2).slice(0, 4)}`, vendor_id: mason });
  const id = (await one('select id from cp_meter_charges')).id; await call(camp, 'cp_meter_bill_save', { id: (await one(`select id from cp_meter_bills where number='F-2'`)).id, meter_id: grid, from_on: M(-2), to_on: addDays(M(-1), -1), qty: 1000, amount: 7000, number: 'F-2' }); assert.deepEqual((await firms(-2))[0], [mason, 3150, true, 2700, 'open'], 'a corrected bill shows beside what was charged');
  await db.query(`update vendor_claims set status='agreed' where kind='utility'`); await assert.rejects(call(camp, 'cp_meter_charge_undo', id), /already settled/); await db.query(`update vendor_claims set status='open' where kind='utility'`); await call(camp, 'cp_meter_charge_undo', id); assert.equal((await one(`select count(*)::int n from vendor_claims where kind='utility'`)).n, 0);
  await get(camp, 'cp_meter_save', { id: a1, kind: 'power', code: 'E-2', place: 'Shop', main_id: grid, vendor_id: mason, start_on: M(-5), price: 4 }); const x = await month(-2, a1); assert.deepEqual([x.unit_price, x.price_from, x.amount], [4, 'agreed', 1800]); await charge(camp, -2); assert.equal((await firms(-2))[0][3], 1800);
});

test('lowest price: only sums, only for who may see cost and profit', async () => {
  const b = (await one(`insert into re_buildings(org_id, name, project_id) values ($1,'Garden',$2) returning id`, [org, s1])).id, old = (await one(`insert into re_buildings(org_id, name) values ($1,'Old') returning id`, [org])).id, u = async (code, price, o = {}) => (await one('insert into re_units(org_id, building_id, code, list_price, net_m2, side, offer) values ($1,$2,$3,$4,100,$5,$6) returning id', [org, o.b ?? b, code, price, o.side ?? 'ours', o.offer ?? 'sale'])).id;
  const sold = await u('1', 5000); await u('2', 6000); const held = await u('3', 7000); await u('4', null); await u('5', 9000, { side: 'landowner' }); await u('6', 9000, { offer: 'rent' }); await u('7', 100, { b: old });
  await db.query(`insert into re_deals(org_id, unit_id, kind, number, person, amount, list_amount, signed_on) values ($1,$2,'sale','SZ-1','X',4800,5000,$3)`, [org, sold, D(-20)]); await db.query(`insert into re_holds(org_id, unit_id, person, until_on) values ($1,$2,'Y',$3)`, [org, held, D(5)]);
  for (const [n, eac] of [[-2, 90000], [-1, 100000], [-3, null]]) await db.query('insert into fin_forecast_snapshots(org_id, project_id, period, eac) values ($1,$2,$3,$4)', [org, s1, M(n).slice(0, 7), eac]);
  const facts = async (who) => (await call(who, 're_floor_facts')).find((x) => x.building_id === b), x = await facts(sales); assert.deepEqual([x.sold, x.sold_amount, x.left_n, x.held, x.left_list, x.no_price, x.new_n, x.forecasts], [1, 4800, 3, 1, 13000, 1, 1, [{ month: M(-1).slice(0, 7), eac: 100000 }, { month: M(-2).slice(0, 7), eac: 90000 }]]);
  assert.equal(await facts(nobody), undefined); const save = (who, id, p) => call(who, 're_floor_save', id, p); await assert.rejects(save(nobody, b, { share_pct: 10 }), NO); await assert.rejects(save(sales, b, {}), /share of the project/); await assert.rejects(save(sales, old, { share_pct: 10 }), /has no project/); await save(sales, old, { cost: 60, margin_pct: 20 });
  await save(sales, b, { share_pct: 10, cost: 77, margin_pct: 15, note: ' half of it ' }); const f = await one('select share_pct::float8 s, cost, margin_pct::float8 m, note, updated_by from re_floors where building_id=$1', [b]); assert.deepEqual(f, { s: 10, cost: null, m: 15, note: 'half of it', updated_by: sales }, 'a share of the project follows the forecast, a typed cost does not stand beside it');
  assert.equal((await as(sales, 'select building_id from re_floors')).length, 2); assert.equal((await as(nobody, 'select building_id from re_floors')).length, 0); await profile(sales, 'sales_y', ['property.floor.view']); await assert.rejects(save(sales, b, { share_pct: 10 }), NO, 'seeing it is not changing it');
});

const man = async (first, last, o = {}) => (await one('insert into hr_employees(org_id, reg_no, first_name, last_name, title, start_date, end_date, email) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [org, `R${++no}`, first, last, 'Engineer', D(-900), o.end ?? null, o.mail ?? null])).id;
let cad, ada, ben, twin1, twin2, left;
const saveSub = (who, o) => get(who, 'it_sub_save', { name: 'Drawing', per: 'seat', seats: 4, price: 100, every: 'month', currency: 'EUR', renews_on: D(40), months: 12, notice_days: 30, self_renews: true, ...o }), counts = async (id = cad) => { const c = (await call(it, 'it_sub_counts')).find((x) => x.sub_id === id); return c ? [c.people, c.gone, c.idle] : null; };
test('subscriptions: no more seats than were bought, and those of leavers come back', async () => {
  await assert.rejects(saveSub(nobody, {}), NO); await assert.rejects(saveSub(it, { seats: null }), /how many seats/); await assert.rejects(saveSub(it, { renews_on: D(-1) }), /in the past/); await assert.rejects(saveSub(it, { price: '' }), /price/); cad = await saveSub(it, {}); await assert.rejects(saveSub(it, { name: ' drawing' }), /already/); assert.equal((await one('select owner_id from it_subs where id=$1', [cad])).owner_id, it, 'who writes it down gets the reminder');
  [ada, ben, twin1, twin2, left] = [await man('Ada', 'Lang', { mail: 'Ada@x.com' }), await man('Ben', 'Oz'), await man('Can', 'Ak'), await man('Can', 'Ak'), await man('Eva', 'Kurt', { end: D(5) })]; const give = (...p) => get(it, 'it_sub_give', cad, p), take = (s, who = it) => get(who, 'it_sub_take', cad, s);
  await assert.rejects(give(), /without a seat/); assert.equal(await give(ada, twin1, left), 3); await assert.rejects(give(ada), /without a seat/); await assert.rejects(give(ben, twin2), /Only 1 of 4 seats are free/); assert.equal(await give(ben), 1); await assert.rejects(saveSub(it, { id: cad, seats: 3 }), /4 people hold a seat/);
  await db.query('update hr_employees set end_date=$2 where id=$1', [left, D(-3)]); assert.deepEqual(await counts(), [4, 1, 0]); await assert.rejects(take(null, nobody), NO); assert.equal(await take(null), 1, 'without a choice: the seats of people who have left'); await assert.rejects(take(null), /No seat/); await assert.rejects(give(left), /without a seat/); assert.deepEqual(await counts(), [3, 0, 0]);
  const whole = await saveSub(it, { name: 'Backup', per: 'whole', seats: null }); await assert.rejects(get(it, 'it_sub_give', whole, [ada]), /not paid by the seat/); assert.deepEqual([(await as(nobody, 'select id from it_subs')).length, (await call(nobody, 'it_sub_counts')).length, (await call(nobody, 'it_sub_seats', cad)).length], [0, 0, 0]);
});
test('subscriptions: the list of sign-ins shows who does not use it', async () => {
  const list = (rows, day = today) => get(it, 'it_sub_used', cad, day, JSON.stringify(rows.map(([who, on]) => ({ who, on })))); await assert.rejects(list([['ada@x.com', D(-1)]], D(1)), /future/); await assert.rejects(list([['zoe@x.com', D(-1)]]), /Nobody in this list/);
  await db.query('update it_sub_people set since=$1', [D(-200)]); const r = await list([['ADA@x.com', D(-2)], ['Can Ak', D(-3)], ['ben oz', D(-90)], ['Zoe', D(-1)]]); assert.deepEqual(r, { found: 3, others: ['Zoe'] }, 'a name counts when only one holder has it'); assert.deepEqual(await counts(), [3, 0, 1], 'Ben has not used it for three months');
  await list([['Ada@x.com', null]], D(-1)); assert.deepEqual((await one('select last_used::text l from it_sub_people where employee_id=$1', [ada])).l, D(-2), 'an older list takes nothing back'); assert.equal((await one('select used_on::text d from it_subs where id=$1', [cad])).d, today);
  await get(it, 'it_sub_give', cad, [twin2]); await assert.rejects(list([['Can Ak', D(-1)]]), /Nobody in this list/); const seats = await call(it, 'it_sub_seats', cad); assert.deepEqual(seats.map((s) => [s.name, s.idle]), [['Ben Oz', true], ['Ada Lang', false], ['Can Ak', false], ['Can Ak', false]]);
});
test('subscriptions: decided or not, the renewal writes down what happened', async () => {
  const decide = (what, seats = null, why = null, who = it, id = cad) => get(who, 'it_sub_decide', id, what, seats, why), sub = (id = cad) => one('select seats, renews_on::text r, next_step n, ended_on::text e from it_subs where id=$1', [id]), turns = async (id = cad) => (await db.query('select what, seats, yearly::float8 y, why, by_user from it_sub_turns where sub_id=$1 order by created_at, id', [id])).rows, turn = async (id = cad) => { await db.query('update it_subs set renews_on=$2 where id=$1', [id, today]); return (await one('select it_sub_turn() n')).n; };
  await assert.rejects(decide('keep', null, null, nobody), NO); await assert.rejects(decide('maybe'), /Unknown/); await assert.rejects(decide('fewer', 4), /below today/); await decide('fewer', 3, ' Nobody needs them '); await decide(null); assert.equal((await sub()).n, null, 'a decision can be taken back'); await decide('fewer', 3, ' Nobody needs them ');
  const later = async (n) => (await one(`select ($1::date + make_interval(months => $2))::date::text d`, [today, n])).d; assert.equal(await turn(), 1); assert.deepEqual([await sub(), await turns()], [{ seats: 3, r: await later(12), n: null, e: null }, [{ what: 'fewer', seats: 3, y: 3600, why: 'Nobody needs them', by_user: it }]]); assert.equal((await one('select it_sub_turn() n')).n, 0);
  await turn(); assert.deepEqual((await turns()).at(-1), { what: 'self', seats: 3, y: 3600, why: null, by_user: null }); await decide('end', null, 'Closed'); await turn(); assert.deepEqual([(await sub()).e, (await turns()).at(-1).what], [today, 'end']); assert.equal((await as(it, 'select * from it_sub_counts()')).filter((c) => c.sub_id === cad).length, 0); await assert.rejects(decide('keep'), /not found/);
  const drone = await saveSub(it, { name: 'Drone', per: 'whole', seats: null, self_renews: false, every: 'year', months: 1 }); await turn(drone); assert.deepEqual([(await sub(drone)).e, (await turns(drone))[0].what], [today, 'ran_out']); const slow = await saveSub(it, { name: 'Slow', per: 'whole', seats: null, months: 1 }); await db.query('update it_subs set renews_on=$2 where id=$1', [slow, D(-100)]); await one('select it_sub_turn() n'); assert.ok((await sub(slow)).r > today, 'after a long break it catches up in one step');
});

test('reminders: once, and to the right person', async () => {
  await db.query('delete from notifications'); const tell = async () => (await one('select rp_gap_remind() n')).n, said = async () => (await db.query('select title, user_id, link from notifications order by title')).rows;
  await db.query('update ncr set effectiveness_result=null'); await db.query('update ncr set effectiveness_due=$1 where number=$2', [today, 'Q-1']); await db.query('update ncr set effectiveness_due=$1 where number<>$2', [D(-30), 'Q-1']);
  const s = await saveSub(it, { name: 'Models', renews_on: D(50) }), early = Number(today.slice(8)) <= 10, n = await tell(), list = await said();
  assert.deepEqual(list.filter((x) => !x.title.startsWith('Read the meters')).map((x) => [x.title, x.user_id]), [['Decide on the renewal: Backup', it], ['Decide on the renewal: Models', it], ['Did the correction hold? Q-1', quality]].filter(([t]) => t !== 'Decide on the renewal: Slow')); assert.equal(n, early ? 4 : 3); assert.equal(await tell(), 0, 'nobody hears it twice');
  if (early) assert.deepEqual(list.filter((x) => x.title.startsWith('Read the meters')).map((x) => [x.title, x.user_id]), [['Read the meters: S1', clerk]], 'who read them last');
  await get(it, 'it_sub_decide', s, 'keep', null, null); await db.query('delete from notifications'); assert.equal((await tell()), early ? 3 : 2, 'a decision that is taken needs no word');
});
