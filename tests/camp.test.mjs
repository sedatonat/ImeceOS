// Camp, meals, shuttles, headcount plan, recruitment, joiners and leavers (0144): whose bed is it, what a firm owes with proof, who is missing where, and what is still open for somebody who starts or leaves.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const lib = await import('../src/lib/camp.ts');
const plan = await import('../src/lib/people-plan.ts');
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
const admin = await user('admin', 'admin'), clerk = await user('clerk'), reader = await user('reader');
const org = (await one('select id from organizations')).id;
const today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, D = (n) => addDays(today, n);
// "clerk" runs the camp; "reader" is an ordinary member.
await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = any($1)) and profile_id in (select id from access_profiles where code='org_admin')`, [[clerk, reader]]);
await db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id=m.org_id and a.code='camp_staff' where m.user_id=$1 on conflict do nothing`, [clerk]);
await db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id=m.org_id and a.code='hr_staff' where m.user_id=$1 on conflict do nothing`, [admin]);
const project = async (no) => (await one('insert into projects(job_no, name, country) values ($1,$1,$2) returning id', [no, 'TR'])).id, vendor = async (name) => (await one('insert into vendors(name) values ($1) returning id', [name])).id;
const p1 = await project('60001'), p2 = await project('60002'), rebar = await vendor('Rebar crew'), pipes = await vendor('Pipe crew');
const person = async (no, o = {}) => (await one('insert into hr_employees(org_id, reg_no, first_name, last_name, title, start_date, end_date) values ($1,$2,$3,$4,$5,$6,$7) returning id', [org, no, o.first ?? 'Ali', o.last ?? no, o.title ?? 'Carpenter', o.start ?? '2025-01-01', o.end ?? null])).id;
const camp = (await as(clerk, `insert into cp_camps(project_id, name, currency) values ($1,'North camp','USD') returning id`, [p1]))[0].id;
const heard = async (u, like) => (await db.query('select title from notifications where user_id=$1 and title like $2 order by created_at, title', [u, like])).rows.map((x) => x.title);
const place = (names, v, o = {}) => as(o.who ?? clerk, 'select * from cp_place($1,$2,$3,$4,$5,$6,$7)', [camp, JSON.stringify(names.map((name) => ({ name }))), v, o.from ?? today, o.arrived ?? true, o.kind ?? 'worker', o.block ?? null]);

test('rooms are added floor by floor, a second time nothing happens; the number of beds holds', async () => {
  const add = (...a) => as(clerk, 'select cp_add_rooms($1,$2,$3,$4,$5,$6,$7) n', [camp, ...a]);
  assert.equal((await add(' a', 1, 2, 3, 4, 'worker'))[0].n, 6); assert.equal((await add('A', 1, 2, 3, 4, 'worker'))[0].n, 0, 'the same rooms again');
  assert.equal((await add('B', 1, 1, 2, 2, 'staff'))[0].n, 2); assert.equal((await add('C', 1, 1, 2, 2, 'worker'))[0].n, 2);
  await assert.rejects(add('D', 1, 20, 60, 4, 'worker'), /Between 1 and 1000 rooms/); await assert.rejects(add('D', 1, 1, 100, 4, 'worker'), /At most 99 rooms on a floor/);
  await assert.rejects(as(reader, 'select cp_add_rooms($1,$2,1,1,1,1) n', [camp, 'E']), /row-level security/);
  assert.deepEqual((await as(reader, 'select code from cp_rooms where camp_id=$1 and block=$2 order by code', [camp, 'A'])).map((r) => r.code), ['A-101', 'A-102', 'A-103', 'A-201', 'A-202', 'A-203'], 'rooms are open to everybody, names are not');
});

test('a crew stays together, one bed holds one person, and one person holds one bed', async () => {
  const got = await place(['R1', 'R2', 'R3', 'R4', 'R5'], rebar);
  assert.deepEqual(got.map((g) => `${g.room}/${g.bed}`), ['A-101/1', 'A-101/2', 'A-101/3', 'A-101/4', 'A-102/1']);
  assert.deepEqual((await place(['P1', 'P2'], pipes)).map((g) => g.room), ['A-103', 'A-103'], 'another firm gets its own room, not the free bed next to the first crew');
  assert.deepEqual((await place(['R6'], rebar)).map((g) => `${g.room}/${g.bed}`), ['A-102/2'], 'the next one of the crew joins his mates');
  const room = (await one(`select id from cp_rooms where code='A-101'`)).id, ali = await person('E-1');
  const bed = (r, b, o = {}) => as(clerk, 'insert into cp_stays(room_id, bed, employee_id, vendor_id, person, from_on, arrived_on) values ($1,$2,$3,$4,$5,$6,$6) returning id, camp_id, person', [r, b, o.emp ?? null, o.firm ?? null, o.name ?? 'x', today]);
  await assert.rejects(bed(room, 1, { firm: rebar }), /This bed is taken/); await assert.rejects(bed(room, 5, { firm: rebar }), /This room has only 4 beds/); await assert.rejects(bed((await one(`select id from cp_rooms where code='A-201'`)).id, 1), /Choose the firm of the person/);
  const free = (await one(`select id from cp_rooms where code='A-201'`)).id, mine = (await bed(free, 1, { emp: ali, name: 'whatever' }))[0];
  assert.deepEqual([mine.camp_id, mine.person], [camp, 'Ali E-1'], 'the name comes from the personnel card'); await assert.rejects(bed(free, 2, { emp: ali }), /This person already has a bed/);
  await db.query(`update cp_rooms set closed='Leak' where code='A-202'`); await assert.rejects(bed((await one(`select id from cp_rooms where code='A-202'`)).id, 1, { firm: rebar }), /This room is closed/);
  await assert.rejects(bed((await one(`select id from cp_rooms where code='A-203'`)).id, 1, { emp: await person('E-2', { end: D(-1) }) }), /has left the company/);
  await assert.rejects(as(clerk, `update cp_rooms set beds=3 where code='A-101'`), /Somebody still sleeps in a bed you take away/);
  await assert.rejects(place(Array.from({ length: 60 }, (_, i) => `N${i}`), rebar), /Only \d+ free beds of this kind/); await assert.rejects(place(['x'], rebar, { who: reader }), /not authorised/); await assert.rejects(place(['x'], rebar, { from: D(2) }), /cannot be in the future/);
  assert.deepEqual(await as(reader, 'select id from cp_stays'), [], 'who sleeps where is not open to everybody'); assert.deepEqual(await as(reader, 'select * from cp_people()'), []);
  const fill = (await as(reader, 'select * from cp_fill()'))[0]; assert.deepEqual([fill.beds, fill.closed, fill.own, fill.firms, fill.booked, fill.check_n], [28, 4, 1, 8, 0, 0], 'the counts are open');
});

test('beds nobody sleeps in are found and freed in one go, with the right day', async () => {
  const left = await person('E-3', { last: 'Gone' }), away = await person('E-4', { last: 'Away' }), room = (await one(`select id from cp_rooms where code='A-203'`)).id;
  const stay = async (emp, b, o = {}) => (await one('insert into cp_stays(org_id, camp_id, room_id, bed, employee_id, vendor_id, person, from_on, until_on, arrived_on) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id', [org, camp, room, b, emp, emp ? null : rebar, 'Guest', o.from ?? D(-20), o.until ?? null, o.booked ? null : o.from ?? D(-20)])).id;
  const s1 = await stay(left, 1), s2 = await stay(away, 2), s3 = await stay(null, 3, { booked: true, from: D(-5) }), s4 = await stay(null, 4, { until: D(-2) });
  await db.query('update hr_employees set end_date=$2 where id=$1', [left, D(-3)]); await db.query(`insert into hr_leaves(org_id, employee_id, kind, start_date, end_date, days, status) values ($1,$2,'annual',$3,$4,5,'approved')`, [org, away, D(-1), D(3)]);
  const all = await as(clerk, 'select person, state, since::text from cp_people($1) where room_id=$2 order by bed', [camp, room]);
  assert.deepEqual(all.map((x) => [x.state, x.since]), [['gone', D(-3)], ['away', D(-1)], ['booked', D(-5)], ['over', D(-2)]]);
  assert.deepEqual((await as(clerk, 'select id from cp_people($1, true) order by bed', [camp])).map((x) => x.id), [s1, s3, s4], 'somebody on leave keeps the bed');
  const spare = (await as(clerk, 'select id, person, state, from_on::text, arrived_on::text from cp_people($1) where room_id=$2', [camp, room])).map((x) => lib.toCheck(x, today)); assert.equal(spare.filter(Boolean).length, 3, 'the page counts the same');
  assert.equal((await as(clerk, 'select cp_clear($1) n', [[s1, s2, s3, s4]]))[0].n, 3, 'the one on leave is not touched');
  assert.deepEqual((await db.query('select id, left_on::text from cp_stays where id = any($1) order by bed', [[s1, s2, s3, s4]])).rows.map((x) => x.left_on), [D(-3), null, D(-2)], 'the booking nobody used is gone');
  await assert.rejects(as(reader, 'select cp_clear($1) n', [[s2]]), /not authorised/);
  assert.deepEqual((await as(clerk, 'select * from cp_expected($1,$2)', [camp, today])).map((r) => [r.vendor_id, r.people]).sort((a, b) => a[1] - b[1]), [[null, 1], [pipes, 2], [rebar, 6]], 'at the table: those who sleep here, without the one on leave');
});

const month = lib.addMonths(lib.monthOf(today), -1), days = Number(lib.lastDay(month).slice(8));
test('a finished month is charged once, with nights, empty beds and meals; it can be taken back until it is settled', async () => {
  const c2 = (await as(clerk, `insert into cp_camps(project_id, name, currency) values ($1,'South camp','USD') returning id`, [p2]))[0].id; await as(clerk, `select cp_add_rooms($1,'A',1,1,2,4,'worker')`, [c2]);
  const r = (await one('select id from cp_rooms where camp_id=$1 order by code limit 1', [c2])).id, stay = (b, v, from, to) => db.query('insert into cp_stays(org_id, camp_id, room_id, bed, vendor_id, person, from_on, arrived_on, left_on) values ($1,$2,$3,$4,$5,$6,$7,$7,$8)', [org, c2, r, b, v, 'x', from, to]);
  await stay(1, rebar, addDays(month, -10), null); await stay(2, rebar, addDays(month, 4), addDays(month, 9)); await stay(3, pipes, month, addDays(month, 2));
  await as(clerk, `insert into cp_prices(camp_id, item, cost, charge) values ($1,'bed',8,10), ($1,'lunch',3,4)`, [c2]); await as(clerk, 'insert into cp_firms(camp_id, vendor_id, beds, pays_empty) values ($1,$2,3,true)', [c2, rebar]); await as(clerk, 'insert into cp_firms(camp_id, vendor_id, pays_beds) values ($1,$2,false)', [c2, pipes]);
  const meals = (day, what, rows) => as(clerk, 'select cp_save_meals($1,$2,$3,$4) n', [c2, day, what, JSON.stringify(rows)]);
  await meals(addDays(month, 5), 'ordered', [{ meal: 'lunch', vendor: rebar, n: 5 }, { meal: 'lunch', vendor: null, n: 9 }]); await meals(addDays(month, 5), 'eaten', [{ meal: 'lunch', vendor: rebar, n: 3 }, { meal: 'lunch', vendor: pipes, n: 2 }, { meal: 'lunch', vendor: null, n: 7 }]);
  await assert.rejects(meals(D(1), 'eaten', [{ meal: 'lunch', vendor: null, n: 1 }]), /cannot be in the future/); await assert.rejects(as(reader, 'select cp_save_meals($1,$2,$3,$4) n', [c2, today, 'ordered', '[]']), /not authorised/);
  const rows = await as(clerk, 'select * from cp_month($1,$2)', [c2, month]), a = rows.find((x) => x.vendor_id === rebar), b = rows.find((x) => x.vendor_id === pipes), nights = days + 5, empty = 3 * days - nights;
  assert.deepEqual([a.people, a.nights, a.empty_nights, a.lunch, Number(a.amount)], [2, nights, empty, 3, 3 * days * 10 + 12]); assert.deepEqual([b.nights, b.lunch, Number(b.amount)], [2, 2, 8], 'by agreement only the meals');
  assert.equal(lib.nights({ arrived_on: addDays(month, -10), left_on: null }, month, today) + lib.nights({ arrived_on: addDays(month, 4), left_on: addDays(month, 9) }, month, today), nights, 'the page counts the same nights');
  assert.deepEqual(await as(reader, 'select * from cp_month($1,$2)', [c2, month]), [], 'amounts are not open to everybody'); assert.deepEqual(await as(reader, 'select * from cp_prices'), []);
  const charge = (v, m = month, who = clerk) => as(who, 'select cp_charge($1,$2,$3) id', [c2, v, m]);
  await assert.rejects(charge(rebar, today), /The month is not over yet/); await assert.rejects(charge(rebar, month, reader), /not authorised/); await assert.rejects(charge(pipes, lib.addMonths(month, -6)), /There is nothing to charge/);
  const id = (await charge(rebar))[0].id, claim = await one('select vendor_id, kind, amount, currency, status, owner from vendor_claims where id=$1', [id]);
  assert.deepEqual([claim.vendor_id, claim.kind, Number(claim.amount), claim.currency, claim.status, claim.owner], [rebar, 'camp', 3 * days * 10 + 12, 'USD', 'open', clerk]); await assert.rejects(charge(rebar), /charged already/);
  await as(clerk, 'select cp_charge_undo($1,$2,$3)', [c2, rebar, month]); assert.equal(await one('select id from vendor_claims where id=$1', [id]), undefined); const again = (await charge(rebar))[0].id;
  await db.query(`update vendor_claims set status='offset' where id=$1`, [again]); await assert.rejects(as(clerk, 'select cp_charge_undo($1,$2,$3)', [c2, rebar, month]), /already settled with the firm/);
  const mm = await as(clerk, 'select camp_id, month::text, meal, ordered, eaten from cp_meal_months($1) where camp_id=$2', [month, c2]); assert.deepEqual(mm.map((x) => [x.meal, x.ordered, x.eaten]), [['lunch', 14, 12]]);
  const prices = [{ camp_id: c2, item: 'lunch', cost: 3, charge: 4 }], bill = { camp_id: c2, month, lunch: 14, breakfast: null, dinner: null, night: null };
  assert.deepEqual(lib.billLines(mm, bill, prices, 'eaten').map((l) => [l.counted, l.billed, l.diff, l.amount]), [[12, 14, 2, 6]]); assert.equal(lib.billLines(mm, bill, prices, 'ordered')[0].amount, 0, 'paid for what is ordered: the same invoice is right');
});

test('what to order tomorrow, what is left over, and buses that could be one', () => {
  const rows = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-20'].map((day, i) => ({ day, meal: 'lunch', vendor_id: null, ordered: 60, eaten: [50, 51, 52, 20][i] }));
  assert.equal(lib.suggest(rows, '2026-12-17', 'lunch', null, 80), 51); assert.equal(lib.suggest(rows, '2026-12-27', 'lunch', null, 80), 20, 'Sundays are counted apart'); assert.equal(lib.suggest([], '2026-12-17', 'lunch', null, 80), 80, 'no count yet: those who sleep there'); assert.equal(lib.suggest([], '2026-12-17', 'night', null, 80), null);
  assert.deepEqual(lib.leftOver(lib.mealDays(rows)), { ordered: 240, eaten: 173, left: 67, pct: 28 });
  const bus = (id, seats, leaves_at, to_place = 'Site') => ({ id, project_id: 'p', name: id, from_place: 'x', to_place, leaves_at, back_at: null, seats, plate: null, vendor_id: null, is_active: true }), rides = (id, n) => Array.from({ length: 6 }, (_, i) => ({ route_id: id, day: `2026-12-0${i + 1}`, riders: n + (i % 2) }));
  const stats = lib.routeStats([bus('a', 46, '06:50'), bus('b', 27, '07:00'), bus('c', 27, '08:00'), bus('d', 27, '06:55', 'Office')], [...rides('a', 20), ...rides('b', 12), ...rides('c', 3), ...rides('d', 3)], [{ route_id: 'b', day_price: 110, currency: 'USD' }]);
  assert.deepEqual(lib.joinable(stats).map((j) => [j.keep.id, j.drop.id, j.riders, j.saves]), [['a', 'b', 34, 110]], 'another hour or another place is not joined'); assert.equal(Math.round(stats[1].perHead * 10) / 10, 8.8);
});

test('headcount: people are moved before others are hired, and nobody is free who is needed again next month', () => {
  const m = ['2027-01-01', '2027-02-01', '2027-03-01'], P = (project_id, ...n) => n.map((planned, i) => ({ project_id, trade: 'rebar', month: m[i], planned })), list = [...P('a', 20, 18, 15), ...P('b', 42, 45, 50), ...P('c', 5, 40, 40), ...P('d', 22, 22, 22)], board = { months: [], cards: {}, last: [['a', 30], ['b', 30], ['c', 25], ['d', 30]].map(([p, n]) => ({ p, t: 'rebar', n, d: today })) };
  const gaps = plan.gaps(list, board, m[0]); assert.deepEqual(gaps.map((g) => [g.project, g.gap]), [['a', -10], ['b', 12], ['c', 0], ['d', -8]], 'site c needs its people again in February');
  assert.deepEqual(plan.swaps(gaps, (p) => (p === 'd' ? 'IQ' : 'TR')).map((s) => [s.from, s.to, s.n, s.abroad]), [['a', 'b', 10, false]], 'the same country first; two left over are not worth a move abroad');
});

test('a request for people: decided with a reason, the one who asked is told, a yes becomes a personnel card', async () => {
  const ask = (title, n) => as(reader, `insert into hr_openings(title, project_id, people, needed_on) values ($1,$2,$3,$4) returning id, number, status`, [title, p1, n, D(20)]);
  const [a] = await ask('Carpenter', 2), [b] = await ask('Buyer', 1); assert.deepEqual([a.status, /^OP-\d+$/.test(a.number)], ['asked', true]);
  assert.deepEqual(await as(reader, `update hr_openings set status='open' where id=$1 returning id`, [a.id]), [], 'the one who asks does not decide');
  await assert.rejects(as(admin, `update hr_openings set status='cancelled' where id=$1`, [b.id]), /Say why it is turned down/); await as(admin, `update hr_openings set status='cancelled', answer='No budget' where id=$1`, [b.id]); await as(admin, `update hr_openings set status='open', owner_id=$2 where id=$1`, [a.id, admin]);
  assert.equal((await heard(reader, 'Your request for people was turned down%')).length, 1); assert.equal((await heard(reader, 'We are looking for people%')).length, 1);
  const cand = async (name) => (await as(admin, `insert into hr_candidates(opening_id, name, phone) values ($1,$2,'0555') returning id`, [a.id, name]))[0].id, c1 = await cand('Veli Can Demir'), c2 = await cand('Ayşe Kaya'), c3 = await cand('Late One');
  assert.deepEqual(await as(reader, 'select id from hr_candidates'), [], 'candidates are for Human Resources only'); await assert.rejects(as(admin, `update hr_candidates set stage='refused' where id=$1`, [c3]), /Say who said no/); await as(admin, `update hr_candidates set stage='refused', refused_by='us' where id=$1`, [c3]);
  await person('AH-0099', { last: 'Highest' }); await assert.rejects(as(admin, 'select hr_hire($1,null) id', [c1]), /Enter the first day of work/);
  const id = (await as(admin, 'select hr_hire($1,$2) id', [c1, D(5)]))[0].id, card = await one('select reg_no, first_name, last_name, title, phone, start_date::text from hr_employees where id=$1', [id]);
  assert.deepEqual(card, { reg_no: 'AH-0100', first_name: 'Veli Can', last_name: 'Demir', title: 'Carpenter', phone: '0555', start_date: D(5) }); await assert.rejects(as(admin, 'select hr_hire($1,$2) id', [c1, D(5)]), /has a personnel card already/);
  assert.equal((await one('select status from hr_openings where id=$1', [a.id])).status, 'open', 'one is still missing'); await as(admin, `update hr_candidates set stage='hired' where id=$1`, [c2]); assert.equal((await one('select status from hr_openings where id=$1', [a.id])).status, 'filled');
  assert.equal((await heard(reader, 'The people you asked for were found%')).length, 1);
  await db.query(`alter table hr_candidates disable trigger ab_moved`); await db.query('update hr_candidates set stage_on=$2 where id=any($1)', [[c1, c3], D(-200)]); await db.query(`alter table hr_candidates enable trigger ab_moved`);
  assert.equal((await one('select hr_forget_candidates() n')).n, 1); assert.deepEqual((await db.query('select name, phone, forgotten from hr_candidates where id=any($1) order by forgotten', [[c1, c3]])).rows, [{ name: 'Veli Can Demir', phone: '0555', forgotten: false }, { name: '—', phone: null, forgotten: true }], 'who was hired is on a personnel card');
});

test('joiners and leavers: records tick themselves, the rest is ticked, and nobody is late with something nobody asked for', async () => {
  const rules = new Map((await as(admin, 'select id, kind, dept, who, code, title, days, auto, sort from hr_move_rules')).map((r) => [r.id, r])), code = (items) => Object.fromEntries(items.map((i) => [rules.get(i.r)?.code ?? i.r, i.ok]));
  await db.query(`insert into hr_trade_titles(org_id, title, trade) values ($1,'Carpenter','formwork') on conflict do nothing`, [org]);
  const list = async (kind, from, to, who = admin) => as(who, 'select employee_id, reg_no, name, office, day::text as day, items from hr_moves($1,$2,$3)', [kind, from, to]), veli = (await list('join', today, D(10))).find((m) => m.reg_no === 'AH-0100');
  assert.deepEqual(Object.keys(code(veli.items)).sort(), ['bed_in', 'card_in', 'contract', 'gear', 'health', 'safety', 'sgk_in_site'], 'a site trade, hired for a project with a camp: no account and no computer');
  const boss = await person('E-9', { last: 'Office', title: 'Buyer', start: D(1) }), office = (await list('join', today, D(10))).find((m) => m.employee_id === boss); assert.deepEqual(Object.keys(code(office.items)).sort(), ['account_in', 'card_in', 'contract', 'device_in', 'health', 'safety', 'sgk_in']);
  const rule = (c) => [...rules.values()].find((r) => r.code === c).id, tick = (who, emp, c) => as(who, 'insert into hr_move_done(employee_id, rule_id) values ($1,$2) returning done_by', [emp, rule(c)]);
  await assert.rejects(tick(reader, boss, 'contract'), /row-level security/); assert.equal((await tick(clerk, boss, 'contract'))[0].done_by, clerk); await tick(admin, boss, 'device_in');
  assert.deepEqual([code((await list('join', today, D(10))).find((m) => m.employee_id === boss).items)].map((c) => [c.contract, c.device_in, c.account_in]), [[true, true, false]], '"not needed" settles an item of a joiner that the records do not show');
  const early = await person('E-10', { last: 'Early', start: D(-4) }); assert.deepEqual((await list('join', D(-10), today)).find((m) => m.employee_id === early).items, [], 'started before the list existed: nothing is late');
  await db.query('update hr_move_rules set since=$1', [D(-60)]); const items = plan.itemsOf((await list('join', D(-10), today)).find((m) => m.employee_id === early), rules, today); assert.deepEqual([...new Set(items.map((i) => i.state))], ['late']); assert.ok(items.some((i) => plan.LAW.includes(i.rule.code)));
  const leaver = await person('E-11', { last: 'Leaver', start: D(-400) }); await db.query(`insert into it_assets(org_id, tag, kind, employee_id, status) values ($1,'NB-1','laptop',$2,'in_use')`, [org, leaver]); await place(['x'], rebar, {}); const bed = (await one(`select r.id, b from cp_rooms r, generate_series(1, r.beds) b where r.camp_id=$1 and r.closed is null and not exists (select 1 from cp_stays s where s.room_id=r.id and s.bed=b and s.left_on is null) limit 1`, [camp]));
  const sid = (await as(clerk, `insert into cp_stays(room_id, bed, employee_id, person, from_on, arrived_on) values ($1,$2,$3,'x',$4,$4) returning id`, [bed.id, bed.b, leaver, D(-30)]))[0].id; await db.query('update hr_employees set end_date=$2 where id=$1', [leaver, D(-2)]);
  const out = async () => code((await list('leave', D(-10), today)).find((m) => m.employee_id === leaver).items); assert.deepEqual([(await out()).device_out, (await out()).bed_out, (await out()).tools_out], [false, false, true]);
  await tick(admin, leaver, 'device_out'); assert.equal((await out()).device_out, false, 'a tick does not bring a computer back'); await as(clerk, 'select cp_clear($1)', [[sid]]); assert.equal((await out()).bed_out, true);
  assert.deepEqual(await list('leave', D(-10), today, reader), [], 'the list is not open to everybody'); await assert.rejects(as(clerk, `insert into hr_move_rules(kind, dept, title) values ('join','it','x')`), /row-level security/);
  const own = (await as(admin, `insert into hr_move_rules(kind, dept, title, days) values ('join','it','Photo for the card',2) returning id`))[0].id; assert.ok(!(await list('join', D(-10), today)).find((m) => m.employee_id === early).items.some((i) => i.r === own), 'a new item counts from today'); assert.ok((await list('join', today, D(10))).find((m) => m.employee_id === boss).items.some((i) => i.r === own));
});

test('reminders: the camp manager hears of beds to check once, until the list changes', async () => {
  await db.query('update cp_camps set manager_id=$2 where id=$1', [camp, clerk]); const old = await person('E-12', { last: 'Second' }), spot = await one(`select r.id, b from cp_rooms r, generate_series(1, r.beds) b where r.camp_id=$1 and r.closed is null and not exists (select 1 from cp_stays s where s.room_id=r.id and s.bed=b and s.left_on is null) limit 1`, [camp]);
  await db.query(`insert into cp_stays(org_id, camp_id, room_id, bed, employee_id, person, from_on, arrived_on) values ($1,$2,$3,$4,$5,'x',$6,$6)`, [org, camp, spot.id, spot.b, old, D(-9)]); await db.query('update hr_employees set end_date=$2 where id=$1', [old, D(-1)]);
  await db.query('select cp_remind()'); await db.query('select cp_remind()'); assert.deepEqual(await heard(clerk, 'Beds to check%'), ['Beds to check in North camp: 1']);
});

test('another organisation sees none of it, and every word is there in Turkish', async () => {
  const o2 = (await one(`insert into organizations(name) values ('Other') returning id`)).id, u2 = (await one(`insert into auth.users(email) values ('x@example.com') returning id`)).id;
  await db.query(`insert into profiles(id, email, status, role) values ($1,'x@example.com','active','user') on conflict (id) do update set status='active'`, [u2]); await db.query('delete from org_members where user_id=$1', [u2]); const m2 = (await one(`insert into org_members(org_id, user_id, status) values ($1,$2,'active') returning id`, [o2, u2])).id;
  await db.query(`insert into org_modules(org_id, module, enabled) values ($1,'camp',true), ($1,'hr',true) on conflict do nothing`, [o2]); await db.query('select core_module_profiles($1)', [o2]); await db.query(`insert into member_profiles(org_id, member_id, profile_id) select $1, $2, id from access_profiles where org_id=$1 on conflict do nothing`, [o2, m2]);
  for (const t of ['cp_camps', 'cp_rooms', 'cp_stays', 'cp_meals', 'cp_charges', 'cp_routes', 'hr_openings', 'hr_candidates', 'hr_move_done', 'hr_headcount']) assert.deepEqual(await as(u2, `select * from ${t}`), [], t);
  assert.deepEqual([await as(u2, 'select * from cp_people()'), await as(u2, 'select * from cp_fill()'), await as(u2, `select * from hr_moves('join', $1, $2)`, [D(-30), D(30)])], [[], [], []]); await assert.rejects(as(u2, 'select cp_charge($1,$2,$3)', [camp, rebar, month]), /Record not found/); await assert.rejects(as(u2, 'select * from cp_place($1,$2,$3,$4,true)', [camp, '[{"name":"x"}]', rebar, today]), /Record not found/);
  for (const map of [lib.MEAL_NAME, lib.ROOM_KIND, plan.OSTATUS_NAME, plan.STAGE_NAME, plan.SOURCE_NAME, plan.DEPT_NAME, plan.MOVE_NAME]) for (const k of Object.keys(map)) assert.ok(map[k], k);
  const src = readFileSync(new URL('../src/locales/tr/camp.ts', import.meta.url), 'utf8') + readFileSync(new URL('../src/locales/tr/people-plan.ts', import.meta.url), 'utf8'); assert.ok(src.length > 1000); assert.equal(TR['Camp and meals'], 'Kamp ve yemek');
});
