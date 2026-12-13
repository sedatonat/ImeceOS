// Year-end closing (0061): classes 6 and 7 are emptied into 590 / 591, once per year, and the income statement still shows the year.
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
const val = async (uid, sql, p) => Object.values((await as(uid, sql, p)).rows[0] ?? {})[0];

const admin = await user('admin', 'admin');
const clerk = await user('clerk');
const year = new Date().getFullYear();
const acc = (code) => val(admin, 'select id from acc_accounts where code=$1', [code]);

async function post(date, lines) {
  const j = await val(admin, `insert into acc_journals(entry_date, description) values ($1,'Test') returning id`, [date]);
  for (const [code, d, c] of lines) await as(admin, `insert into acc_journal_lines(journal_id, account_id, debit, credit) values ($1,$2,$3,$4)`, [j, await acc(code), d, c]);
  await as(admin, `update acc_journals set status='posted' where id=$1`, [j]);
}

test('closing empties 6 and 7 into 590 and keeps the income statement', async () => {
  await post(`${year}-03-10`, [['100', 1000, 0], ['600', 0, 1000]]);   // sale 1000
  await post(`${year}-04-10`, [['740', 300, 0], ['100', 0, 300]]);    // cost 300
  await assert.rejects(as(clerk, 'select acc_close_year($1)', [year]), /not authorised/);
  const j = await val(admin, 'select acc_close_year($1)', [year]);
  assert.equal(await val(admin, 'select kind from acc_journals where id=$1', [j]), 'closing');
  // 6 / 7 net zero for the year, 590 carries the profit of 700
  const net = async (cls) => Number(await val(admin, `select coalesce(sum(debit-credit),0) from v_acc_lines where left(account_code,1)=$1 and extract(year from entry_date)=$2`, [cls, year]));
  assert.equal(await net('6'), 0);
  assert.equal(await net('7'), 0);
  assert.equal(Number(await val(admin, `select sum(credit-debit) from v_acc_lines where account_code='590'`)), 700);
  // Income statement still shows the year's activity
  const is = (await as(admin, 'select grp, amount from acc_income_statement($1,$2)', [`${year}-01-01`, `${year}-12-31`])).rows;
  assert.equal(is.reduce((a, r) => a + Number(r.amount), 0), 700);
  // Balance sheet: no "unclosed result" line, 59 group carries it
  const bs = (await as(admin, 'select grp, grp_name, amount from acc_balance_sheet($1)', [`${year}-12-31`])).rows;
  assert.ok(!bs.some((r) => /kapanış yapılmamış/.test(r.grp_name)));
  // Only once per year
  await assert.rejects(as(admin, 'select acc_close_year($1)', [year]), /already exists/);
});
