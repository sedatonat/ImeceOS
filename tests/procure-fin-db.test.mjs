// 0073–0075: migrations apply; match tolerance seeded at the old rule and admin-only; bonds need the right.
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
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin');
const clerk = await user('clerk');

test('company tolerance row: admin writes, clerk only reads', async () => {
  await as(admin, `insert into match_tolerance(scope, price_pct, qty_pct) values ('company', 1, 0) on conflict do nothing`);
  assert.equal(Number((await as(clerk, `select price_pct from match_tolerance where scope='company'`)).rows[0].price_pct), 1);
  const r = await as(clerk, `update match_tolerance set price_pct=50 returning id`);
  assert.equal(r.rows.length, 0);
  await assert.rejects(as(clerk, `insert into match_tolerance(scope, category, price_pct) values ('category','service',5)`), /row-level security/);
  await as(admin, `insert into match_tolerance(scope, category, price_pct) values ('category','service',5)`);
});

test('bonds: clerk cannot record, admin can; proc_schedule float columns exist', async () => {
  await assert.rejects(as(clerk, `insert into fin_bonds(bond_type, amount) values ('performance', 100)`), /row-level security/);
  await as(admin, `insert into fin_bonds(bond_type, amount, expiry_date) values ('performance', 100, core_today() + 10)`);
  assert.equal((await as(admin, `select count(*)::int n from fin_bonds`)).rows[0].n, 1);
  await one(`select ros_date, approval_weeks, inspection_weeks, expected_delivery, expeditor from proc_schedule limit 1`);
});
