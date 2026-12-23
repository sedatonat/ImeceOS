// Month end (0134): the list of what is missing, fixed asset cards, depreciation that catches up and can be undone, and the walls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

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
const admin = await user('admin', 'admin'), clerk = await user('clerk');
const org = (await one('select id from organizations')).id;
await db.query(`insert into profile_permissions(org_id,profile_id,permission) select p.org_id,p.id,k.key from access_profiles p cross join permissions k where p.is_system and p.code='org_admin' and k.module='acc' on conflict do nothing`);
const year = new Date().getFullYear();
await as(admin, 'select acc_open_year($1)', [year]);
const per = async (m) => (await one(`select id from acc_periods where start_date=make_date($1,$2,1)`, [year, m])).id;
const acc = async (c) => (await one('select id from acc_accounts where code=$1 and org_id=$2', [c, org])).id;
const card = (who, o) => as(who, `insert into acc_fixed_assets(name,account_id,acquired_on,start_on,cost,life_months,opening_amount,disposed_on) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id, number`,
  [o.name, o.acc, o.from, o.from, o.cost, o.life, o.open ?? 0, o.out ?? null]).then((r) => r[0]);
const run = (m) => per(m).then((p) => as(admin, 'select acc_depreciation_run($1) id', [p])).then((r) => r[0].id);
const booked = async (id) => (await db.query(`select l.amount::float a from acc_depreciation_lines l join acc_depreciation_runs r on r.id=l.run_id and r.undone_at is null where l.asset_id=$1 order by r.created_at`, [id])).rows.map((r) => r.a);
const D = (m, d = 1) => `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
let a, b, c;

test('a card gets a number and needs a 25/26 account; without the permission nothing is seen or written', async () => {
  a = await card(admin, { name: 'Crane', acc: await acc('253'), from: D(1), cost: 1000, life: 3 });
  assert.match(a.number, new RegExp(`^DV-?${year}`));
  await assert.rejects(card(admin, { name: 'X', acc: await acc('740'), from: D(1), cost: 10, life: 3 }), /group 25 or 26/);
  await assert.rejects(card(admin, { name: 'X', acc: await acc('257'), from: D(1), cost: 10, life: 3 }), /group 25 or 26/);
  await assert.rejects(card(clerk, { name: 'X', acc: await acc('253'), from: D(1), cost: 10, life: 3 }), /row-level security/);
  assert.equal((await as(clerk, 'select * from acc_fixed_assets')).length, 0);
  await assert.rejects(as(clerk, 'select acc_depreciation_run($1)', [await per(1)]), /not authorized/);
});

test('depreciation: one run a month, the last month takes the rounding, never more than the cost', async () => {
  assert.equal((await as(admin, 'select acc_month_end($1) r', [await per(1)]))[0].r.depreciation, 1);
  for (const m of [1, 2, 3]) await run(m);
  assert.deepEqual(await booked(a.id), [333.33, 333.34, 333.33]);
  await assert.rejects(run(3), /already booked for this month/);
  await assert.rejects(run(2), /already booked for this month|later month/);
  await assert.rejects(run(4), /nothing to depreciate/);
  assert.equal((await as(admin, 'select acc_month_end($1) r', [await per(1)]))[0].r.depreciation, 0);
  const j = (await db.query(`select a.code, sum(l.debit)::float d, sum(l.credit)::float c from acc_journal_lines l join acc_accounts a on a.id=l.account_id join acc_journals j on j.id=l.journal_id where j.source_table='acc_depreciation_runs' group by 1 order by 1`)).rows;
  assert.deepEqual(j, [{ code: '257', d: 0, c: 1000 }, { code: '770', d: 1000, c: 0 }]);
});

test('skipped months are caught up, the opening amount counts as booked, a disposed asset stops', async () => {
  b = await card(admin, { name: 'Van', acc: await acc('254'), from: D(1), cost: 1200, life: 12, open: 300 });
  c = await card(admin, { name: 'Press', acc: await acc('253'), from: D(1), cost: 1200, life: 12, out: D(2, 10) });
  await run(5);
  assert.deepEqual([await booked(b.id), await booked(c.id)], [[200], [200]]);   // 5 months less 3 opened with; 2 months until the sale
  await run(6);
  assert.deepEqual([await booked(b.id), await booked(c.id)], [[200, 100], [200]]);
  const v = await one('select accumulated::float a, book_value::float v from v_acc_fixed_assets where id=$1', [b.id]);
  assert.deepEqual(v, { a: 600, v: 600 });
});

test('undo: only the last month, with a reversing entry, then it can be booked again; a closed month is not touched', async () => {
  const runs = (await db.query(`select r.id from acc_depreciation_runs r join acc_periods p on p.id=r.period_id where r.undone_at is null order by p.start_date desc`)).rows.map((r) => r.id);
  await assert.rejects(as(admin, 'select acc_depreciation_undo($1)', [runs[1]]), /later months first/);
  await as(admin, 'select acc_depreciation_undo($1)', [runs[0]]);
  assert.deepEqual(await booked(b.id), [200]);
  assert.equal((await one(`select sum(l.credit-l.debit)::float s from acc_journal_lines l join acc_accounts a on a.id=l.account_id where a.code='257'`)).s, 1400);
  await run(6);
  await as(admin, `update acc_periods set status='closed' where id=$1`, [await per(6)]);
  const last = (await one(`select r.id from acc_depreciation_runs r where period_id=$1 and undone_at is null`, [await per(6)])).id;
  await assert.rejects(as(admin, 'select acc_depreciation_undo($1)', [last]), /period is closed/);
  await assert.rejects(as(admin, 'delete from acc_fixed_assets where id=$1', [b.id]), /foreign key/);
  await assert.rejects(as(admin, `insert into acc_depreciation_lines(run_id,asset_id,amount) values ($1,$2,5)`, [last, a.id]), /permission denied/);
});

test('cards from equipment: only own machines with a cost, once, and nothing old is booked', async () => {
  await db.exec('set session_replication_role = replica');
  await db.query(`insert into eq_assets(org_id,code,name,class_code,ownership,purchase_date,purchase_cost,currency) values ($1,'E1','Loader','X','OWN',$2,2400,'TRY'),($1,'E2','Hired','X','RENT',$2,2400,'TRY')`, [org, `${year - 1}-07-01`]);
  await db.exec('set session_replication_role = origin');
  const make = async () => (await as(admin, 'select acc_assets_from_equipment($1,24) n', [D(7)]))[0].n;
  assert.equal(await make(), 1); assert.equal(await make(), 0);
  const e = await one(`select id, opening_amount::float o from acc_fixed_assets where eq_asset_id is not null`);
  assert.equal(e.o, 1200);
  await run(7);
  assert.deepEqual(await booked(e.id), [100]);
});

test('the list counts what is open in that month only, and own steps are ticked per month', async () => {
  await db.exec('set session_replication_role = replica');
  const v = (await one(`insert into vendors(org_id,name) values ($1,'V') returning id`, [org])).id;
  await db.query(`insert into invoices(org_id,vendor_id,invoice_no,invoice_date,currency,net_amount,vat_amount,status) values ($1,$2,'A',$3,'TRY',10,0,'received'),($1,$2,'B',$3,'TRY',10,0,'approved'),($1,$2,'C',$4,'TRY',10,0,'received')`, [org, v, D(8, 5), D(9, 5)]);
  await db.exec('set session_replication_role = origin');
  const r = (await as(admin, 'select acc_month_end($1) r', [await per(8)]))[0].r;
  assert.deepEqual([r.invoices, r.no_entry, r.earlier_open, r.drafts], [1, 1, 6, 0]);
  await assert.rejects(as(clerk, 'select acc_month_end($1)', [await per(8)]), /not authorized/);
  const [{ id }] = await as(admin, `insert into acc_close_steps(title) values ('Count the cash') returning id`);
  await as(admin, 'insert into acc_close_marks(step_id,period_id) values ($1,$2)', [id, await per(8)]);
  await assert.rejects(as(clerk, 'insert into acc_close_marks(step_id,period_id) values ($1,$2)', [id, await per(9)]), /row-level security/);
  assert.equal((await as(admin, 'select * from acc_close_marks')).length, 1);
});
