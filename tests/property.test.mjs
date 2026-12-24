// Property (0146): which unit is free, a payment plan that adds up, the oldest debt first, rents inside the legal limit, and one receipt for both this module and accounting.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const { monthsLater } = await import('../src/lib/property.ts');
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
const admin = await user('admin', 'admin'), adviser = await user('adviser'), reader = await user('reader');
const org = (await one('select id from organizations')).id, today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, D = (n) => addDays(today, n), month = `${today.slice(0, 7)}-01`;
const give = (uid, code) => db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id=m.org_id and a.code=$2 where m.user_id=$1 on conflict do nothing`, [uid, code]);
await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = any($1)) and profile_id in (select id from access_profiles where code in ('org_admin','property_staff'))`, [[adviser, reader]]);
await give(admin, 'property_staff'); await give(adviser, 'property_sales');

const building = async (name, o = {}) => (await as(admin, `insert into re_buildings(name, kind, occupancy_on, manager_id) values ($1,$2,$3,$4) returning id`, [name, o.kind ?? 'housing', o.done ?? null, admin]))[0].id;
const flats = await building('Hill flats'), office = await building('Harbour office', { kind: 'office', done: '2020-05-01' });
const add = (uid, b, block, from, to, layouts, first = 1, kind = 'flat', offer = 'sale') => as(uid, 'select re_add_units($1,$2,$3,$4,$5,$6,$7,$8) n', [b, block, from, to, JSON.stringify(layouts), first, kind, offer]).then((r) => r[0].n);
const unit = async (b, code, block = 'A') => (await one('select id from re_units where building_id=$1 and block=$2 and code=$3', [b, block, code])).id;
const board = async (u, uid = admin) => { const r = (await as(uid, 'select state, who, sale_id, done from re_board(null) where unit_id=$1', [u]))[0]; return r && [r.state, r.who]; };
const sell = (uid, u, p, plan) => as(uid, 'select re_sell($1,$2,$3) id', [u, JSON.stringify({ person: 'Buyer', promised_on: D(300), ...p }), JSON.stringify(plan)]).then((r) => r[0].id);
const rentOut = (u, p) => as(admin, 'select re_rent($1,$2) id', [u, JSON.stringify({ person: 'Tenant', ...p })]).then((r) => r[0].id);
const state = async (d) => { const r = (await as(admin, 'select received::float8 received, late::float8 late, late_since::text since, late_n, next_on::text next, next_amount::float8 next_amount, in_month::float8 in_month, month_n from re_state($1)', [d]))[0]; return r; };
const pay = (d, amount, o = {}) => as(o.who ?? admin, 'select re_receive($1,$2,$3,$4,$5,$6)', [d, o.on ?? today, amount, o.how ?? 'transfer', o.cash ?? null, null]);
const dues = async (d) => (await db.query('select kind, due_on::text as day, amount::float8 amount, period::text as period from re_dues where deal_id=$1 order by due_on, kind', [d])).rows;

test('a block is written floor by floor, prices change only where the unit is still free', async () => {
  const two = [{ layout: '2+1', gross: 100, price: 5000000 }, { layout: '3+1', gross: 140, price: 7000000 }];
  assert.equal(await add(admin, flats, 'A', 1, 3, two), 6); assert.equal(await add(admin, flats, 'A', 1, 3, two), 0, 'the same doors again');
  assert.deepEqual((await as(reader, `select code, floor, layout from re_units where building_id=$1 order by code`, [flats])).map((u) => `${u.floor}/${u.code}/${u.layout}`), ['1/1/2+1', '1/2/3+1', '2/3/2+1', '2/4/3+1', '3/5/2+1', '3/6/3+1']);
  await assert.rejects(add(reader, flats, 'B', 1, 1, two), /row-level security/); await assert.rejects(add(admin, flats, 'B', 3, 1, two), /Check the floors/); await assert.rejects(add(admin, flats, 'B', 1, 1, []), /at least one layout/);
  await db.query(`update re_units set side='landowner' where building_id=$1 and code='6'`, [flats]);
  const price = (...a) => as(admin, 'select re_reprice($1,$2,$3,$4,$5,$6) n', [flats, ...a]).then((r) => r[0].n);
  await as(adviser, `insert into re_holds(unit_id, person, until_on) values ($1,'Ada',$2)`, [await unit(flats, '1'), D(7)]);
  assert.equal(await price('price', 'pct', 10, null, '2+1'), 2, 'the held one keeps its price'); assert.equal(await price('price', 'm2', 60000, 'A', '3+1'), 2, 'not the one of the landowner');
  assert.deepEqual((await db.query('select code, list_price::float8 p from re_units where building_id=$1 order by code', [flats])).rows.map((r) => r.p), [5000000, 8400000, 5500000, 8400000, 5500000, 7000000]);
  await assert.rejects(price('price', 'pct', -100, null, null), /valid number/); await assert.rejects(as(adviser, `select re_reprice($1,'price','pct',5)`, [flats]), /not authorised/);
});

test('one unit is held for one person, and the board names people only to those who may see them', async () => {
  const u = await unit(flats, '1'), hold = (x, who = 'Bora', by = adviser) => as(by, `insert into re_holds(unit_id, person, until_on) values ($1,$2,$3)`, [x, who, D(7)]);
  assert.deepEqual(await board(u), ['held', 'Ada']); assert.deepEqual(await board(u, reader), ['held', null]);
  assert.equal((await as(reader, 'select id from re_holds')).length, 0); await assert.rejects(hold(u), /held for somebody already/); await assert.rejects(hold(await unit(flats, '6')), /belongs to the landowner/); await assert.rejects(hold(await unit(flats, '3'), 'x', reader), /row-level security/);
});

test('a sale needs a plan that adds up, and a price under the limit needs somebody who may allow it', async () => {
  const u = await unit(flats, '1'), plan = [{ kind: 'down', due_on: D(-40), amount: 1000000 }, { kind: 'instalment', due_on: D(-10), amount: 1000000 }, { kind: 'instalment', due_on: D(20), amount: 1000000 }, { kind: 'delivery', due_on: D(300), amount: 1900000 }];
  await assert.rejects(sell(adviser, u, { amount: 4900000 }, plan.slice(1)), /The payments add up to 3,900,000, it should be 4,900,000/);
  await assert.rejects(sell(adviser, u, { amount: 4900000, promised_on: null }, plan), /The building is not finished/); await assert.rejects(sell(adviser, u, { amount: 4900000, signed_on: D(1) }, plan), /cannot be in the future/);
  await assert.rejects(sell(adviser, u, { amount: 4700000 }, [{ kind: 'other', due_on: today, amount: 4700000 }]), /The lowest price for this unit is 4,750,000/); await assert.rejects(sell(reader, u, { amount: 4900000 }, plan), /not authorised/);
  const d = await sell(adviser, u, { amount: 4900000, signed_on: D(-40) }, plan), row = await one('select number, prepaid, allowed_by, list_amount::float8 list, seller_id from re_deals where id=$1', [d]);
  assert.deepEqual(row, { number: 'SZ-0001', prepaid: true, allowed_by: null, list: 5000000, seller_id: adviser }); assert.deepEqual(await board(u), ['sold', 'Buyer']);
  assert.equal((await one('select result from re_holds where unit_id=$1', [u])).result, 'sold'); await assert.rejects(sell(admin, u, { amount: 4900000 }, plan), /sold already/);
  const low = await sell(admin, await unit(flats, '3'), { amount: 5000000 }, [{ kind: 'other', due_on: today, amount: 5000000 }]); assert.equal((await one('select allowed_by from re_deals where id=$1', [low])).allowed_by, admin, 'the one who allowed it is written down');
  assert.equal((await as(reader, 'select id from re_deals')).length, 0); assert.equal((await as(reader, 'select * from re_state(null)')).length, 0); assert.equal((await as(reader, 'select * from re_lines($1)', [d])).length, 0);
});

test('a payment closes the oldest debt first and can be taken back with a reason', async () => {
  const d = (await one(`select id from re_deals where number='SZ-0001'`)).id;
  assert.deepEqual(await state(d), { received: 0, late: 2000000, since: D(-40), late_n: 2, next: D(20), next_amount: 1000000, in_month: 1000000, month_n: 1 });
  await assert.rejects(pay(d, 100, { who: adviser }), /not authorised/); await assert.rejects(pay(d, 0), /Enter an amount/); await assert.rejects(pay(d, 5, { on: D(1) }), /cannot be in the future/); await assert.rejects(pay(d, 5, { how: 'offset' }), /how it was paid/);
  await pay(d, 1500000); assert.deepEqual([(await state(d)).late, (await state(d)).since, (await state(d)).late_n], [500000, D(-10), 1]);
  assert.deepEqual((await as(admin, 'select open::float8 o from re_lines($1)', [d])).map((l) => l.o), [0, 500000, 1000000, 1900000]);
  await pay(d, 1000000); assert.deepEqual([(await state(d)).late, (await state(d)).next_amount, (await state(d)).in_month], [0, 500000, 500000], 'what is too much goes to the next one');
  const r = (await one(`select id from re_receipts where deal_id=$1 and amount=1000000`, [d])).id;
  await assert.rejects(as(admin, 'select re_receipt_cancel($1,$2)', [r, ' ']), /Write the reason/); await as(admin, 'select re_receipt_cancel($1,$2)', [r, 'Wrong buyer']); assert.equal((await state(d)).late, 500000);
  await assert.rejects(as(admin, 'select re_replan($1,$2)', [d, JSON.stringify([{ kind: 'other', due_on: today, amount: 1 }])]), /add up to 1, it should be 4,900,000/);
  await as(admin, 'select re_replan($1,$2)', [d, JSON.stringify([{ kind: 'down', due_on: D(-40), amount: 1500000 }, { kind: 'delivery', due_on: D(300), amount: 3400000 }])]); assert.equal((await state(d)).late, 0);
});

test('a title deed before the last payment needs a reason; after it the sale stays', async () => {
  const d = (await one(`select id from re_deals where number='SZ-0001'`)).id, mark = (p) => as(admin, 'select re_mark($1,$2)', [d, JSON.stringify(p)]), close = (x, on, refund) => as(admin, 'select re_close($1,$2,$3,$4)', [x, on, 'Changed his mind', refund]);
  await assert.rejects(mark({ deed_on: today }), /Still open: 3,400,000/); await assert.rejects(mark({ handed_on: D(2) }), /cannot be in the future/); await mark({ handed_on: today }); await mark({ deed_on: today, why: 'For the mortgage' });
  assert.equal((await as(admin, 'select done from re_board(null) where sale_id=$1', [d]))[0].done, 'deed'); await assert.rejects(close(d, today, 0), /can no longer be cancelled/);
  const low = (await one(`select id, unit_id from re_deals where number='SZ-0002'`)); await pay(low.id, 200000); await assert.rejects(close(low.id, today, 200001), /More is given back than was paid \(200,000\)/); await close(low.id, today, 200000);
  assert.deepEqual([(await one('select status, refund_by::text by from re_deals where id=$1', [low.id])).by, (await dues(low.id)).length, await board(low.unit_id)], [D(14), 0, ['for_sale', null]], 'in the first days the money goes back quickly');
  assert.equal((await as(admin, 'select re_expected() is not null x')).length > 0, true);
});

test('rents run by the month, the raise stays inside the legal limit unless somebody writes why', async () => {
  assert.equal(await add(admin, office, '', 1, 1, [{ gross: 200, rent: 100000 }, { gross: 100, rent: 60000 }, { gross: 90, rent: 50000 }], 101, 'office', 'rent'), 3);
  const u = await unit(office, '101', ''), start = monthsLater(month, -12), l = await rentOut(u, { start_on: start, end_on: addDays(monthsLater(month, 24), -1), amount: 100000, vat_pct: 20, pay_day: 5, deposit: 200000, track_from: monthsLater(month, -2) });
  const list = await dues(l); assert.deepEqual([list[0].kind, list[0].day, list[0].amount], ['deposit', start, 200000]);
  assert.deepEqual(list.filter((x) => x.kind === 'rent').slice(0, 2).map((x) => [x.day, x.amount]), [[addDays(monthsLater(month, -2), 4), 120000], [addDays(monthsLater(month, -1), 4), 120000]], 'followed from the month we chose, tax included');
  assert.equal((await state(l)).received, 200000, 'the deposit of an old lease was paid at its beginning'); await assert.rejects(rentOut(u, { start_on: today, end_on: D(400), amount: 1 }), /rented already/); await assert.rejects(rentOut(await unit(office, '102', ''), { start_on: today, end_on: today, amount: 1 }), /end after it starts/);
  const from = monthsLater(month, 1), limit = Number((await one(`select pct from re_rates where country='TR' and month <= $1 order by month desc limit 1`, [from])).pct), raise = (n, why = null, on = from) => as(admin, 'select re_raise($1,$2,$3,null,$4)', [l, on, n, why]);
  await assert.rejects(raise(100000 * (1 + limit / 100) + 500), /The law allows [\d.]+ percent in that month/); await assert.rejects(raise(110000, null, start), /has to start after the last one/); await assert.rejects(as(reader, 'select re_raise($1,$2,1)', [l, from]), /not authorised/);
  await raise(110000); assert.deepEqual((await dues(l)).filter((x) => x.kind === 'rent' && x.day >= month).slice(0, 2).map((x) => x.amount), [120000, 132000]);
  assert.deepEqual(await one('select old_amount::float8 a, amount::float8 b, (cap is not null) c from re_rent_steps where deal_id=$1', [l]), { a: 100000, b: 110000, c: true });
  const mark = (p) => as(admin, 'select re_mark($1,$2)', [l, JSON.stringify(p)]), last = async () => (await dues(l)).filter((x) => x.kind === 'rent').at(-1).period, before = await last();
  await mark({ notice_on: today, leave_on: addDays(monthsLater(month, 4), -1) }); assert.equal(await last(), monthsLater(month, 3), 'no rent after the tenant has left'); assert.equal((await board(u))[0], 'leaving');
  await mark({ notice_on: null, leave_on: null }); assert.equal(await last(), before, 'the tenant stays, the rents come back'); assert.equal((await board(u))[0], 'rented');
});

test('from the chosen day on a payment is written in accounting once, whichever side it is entered on', async () => {
  const bank = (await as(admin, `insert into acc_cash_accounts(kind,name,is_default) values ('bank','Main bank',true) returning id`))[0].id, l = (await one(`select id from re_deals where kind='lease'`)).id;
  await assert.rejects(as(admin, 'select re_bill($1) n', [month]), /not written in accounting yet/); await as(admin, `update re_settings set books_from=$1`, [month]);
  await assert.rejects(pay(l, 10), /Choose the bank account/); await as(admin, `update re_settings set cash_account_id=$1`, [bank]);
  assert.equal((await as(admin, 'select re_bill($1) n', [month]))[0].n, 1); assert.equal((await as(admin, 'select re_bill($1) n', [month]))[0].n, 0, 'once a month');
  const inv = await one(`select i.id, i.status, i.net_amount::float8 net, i.vat_amount::float8 vat, p.name from acc_sales_invoices i join acc_parties p on p.id=i.party_id`); assert.deepEqual([inv.status, inv.net, inv.vat, inv.name], ['draft', 100000, 20000, 'Tenant']);
  await assert.rejects(as(admin, 'select re_raise($1,$2,120000)', [l, monthsLater(month, 1)]), /has to start after the last one/);
  await as(admin, `update acc_sales_invoices set status='issued' where id=$1`, [inv.id]); const owed = (await state(l)).late;
  await as(admin, `insert into acc_receipts(party_id, sales_invoice_id, cash_account_id, amount) select party_id, id, $2, 50000 from acc_sales_invoices where id=$1`, [inv.id, bank]); const after = await state(l);
  assert.equal(after.received, 250000, 'typed in accounting, seen here');
  await pay(l, 100000); const books = (await db.query(`select kind, amount::float8 amount, received_on::text on_ from acc_receipts order by created_at, kind desc`)).rows; assert.deepEqual(books.map((b) => [b.kind, b.amount]), [['invoice', 50000], ['invoice', 70000], ['advance', 30000]], 'the invoice first, the rest is an advance');
  assert.equal((await state(l)).received, 350000); assert.ok((await state(l)).late <= owed);
  assert.equal((await one('select status from acc_sales_invoices where id=$1', [inv.id])).status, 'paid'); const r = (await one(`select r.id, r.receipt_id from re_receipts r join acc_receipts a on a.id=r.receipt_id where a.kind='advance'`));
  await as(admin, 'select re_receipt_cancel($1,$2)', [r.id, 'Entered twice']); assert.equal((await one('select status from acc_receipts where id=$1', [r.receipt_id])).status, 'cancelled', 'taken back in both places'); assert.equal((await state(l)).received, 320000);
});

test('a firm that works for us pays with its progress payment', async () => {
  const firm = (await one(`insert into vendors(name, vendor_type) values ('Rebar crew','subcontractor') returning id`)).id, d = await sell(admin, await unit(flats, '5'), { person: 'Rebar crew', vendor_id: firm, amount: 5500000 }, [{ kind: 'down', due_on: today, amount: 500000 }, { kind: 'delivery', due_on: D(300), amount: 5000000 }]);
  const due = (await one(`select id from re_dues where deal_id=$1 and kind='down'`, [d])).id, off = (x) => as(admin, 'select re_offset($1) id', [x]).then((r) => r[0].id);
  await assert.rejects(off((await one(`select q.id from re_dues q join re_deals x on x.id=q.deal_id where x.number='SZ-0001' limit 1`)).id), /Only for a firm that works for us/);
  const c = await off(due); await assert.rejects(off(due), /on its way already/); assert.deepEqual(await one('select kind, amount::float8 amount, status from vendor_claims where id=$1', [c]), { kind: 'property', amount: 500000, status: 'open' }); assert.equal((await state(d)).received, 0);
  await db.query(`update vendor_claims set status='offset' where id=$1`, [c]); assert.equal((await state(d)).received, 500000); const r = (await one('select id from re_receipts where claim_id=$1', [c])).id;
  await assert.rejects(as(admin, 'select re_receipt_cancel($1,$2)', [r, 'mistake']), /closed with the claim/);
});

test('reminders go out once, a lease that nobody ended goes on, and another company sees nothing', async () => {
  await as(adviser, `insert into re_holds(unit_id, person, until_on) values ($1,'Cem',$2)`, [await unit(flats, '4'), D(-1)]);
  const short = await rentOut(await unit(office, '103', ''), { person: 'Old tenant', start_on: monthsLater(month, -11), end_on: D(20), amount: 50000, track_from: monthsLater(month, -1) });
  const n = (await one('select re_remind() n')).n; assert.ok(n >= 2, String(n)); assert.equal((await one('select re_remind() n')).n, 0, 'only once');
  assert.deepEqual((await db.query(`select title from notifications where user_id=$1 and title like 'The hold%'`, [adviser])).rows.length, 1); assert.equal((await db.query(`select title from notifications where user_id=$1 and title like 'The lease ends soon: Old tenant%'`, [admin])).rows.length, 1);
  await db.query(`delete from re_dues where deal_id=$1 and period > $2`, [short, month]); await db.query('select re_roll()'); assert.ok((await dues(short)).at(-1).period > month, 'the next rents are written before they are due');
  const other = (await one(`insert into organizations(name, status) values ('Other','active') returning id`)).id, boss = (await one(`insert into auth.users(email) values ('boss@example.com') returning id`)).id;
  await db.query(`insert into profiles(id, email, status, role) values ($1,'boss@example.com','active','user') on conflict (id) do update set status='active'`, [boss]); await db.query(`delete from org_members where user_id=$1`, [boss]);
  await db.query(`insert into org_members(org_id, user_id, status) values ($1,$2,'active')`, [other, boss]); await db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id=m.org_id and a.code in ('org_admin','property_staff') where m.user_id=$1 on conflict do nothing`, [boss]);
  for (const t of ['re_buildings', 're_units', 're_deals', 're_dues', 're_receipts']) assert.equal((await as(boss, `select * from ${t}`)).length, 0, t); assert.equal((await as(boss, 'select * from re_board(null)')).length, 0);
  await assert.rejects(as(boss, 'select re_sell($1,$2,$3)', [await unit(flats, '4'), '{}', '[]']), /Record not found|not authorised/); assert.ok((await as(boss, 'select * from re_rates')).length > 20, 'the legal rates come with every company'); assert.equal(org !== other, true);
});
