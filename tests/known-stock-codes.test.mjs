// 0182: a stock code typed by hand has to be in the stock codes of the company.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
const { id: boss } = await one(`insert into auth.users(email) values ('boss@example.com') returning id`);
await db.query(`insert into profiles(id, email, status, role) values ($1, 'boss@example.com', 'active', 'admin') on conflict (id) do update set status = 'active', role = 'admin'`, [boss]);
const org = (await one('select org_id from org_members where user_id = $1', [boss])).org_id;
async function asBoss(sql, p = []) {
  await db.query(`select set_config('test.uid', $1, false)`, [boss]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, p)).rows[0]; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const project = (await asBoss(`insert into projects(job_no, name) values ('10001', 'P1') returning id`)).id;
const reserve = (code) => asBoss(`insert into po_reserves(project_id, description, qty, stock_code) values ($1, 'x', 1, $2) returning id`, [project, code]);
await db.query(`insert into stock_codes(code, description, org_id) values ('6K6P6M8', 'Cable', $1)`, [org]);

test('a listed code and an empty one are taken, an unknown one is refused with the way out', async () => {
  const { id } = await reserve('6K6P6M8');
  await reserve(null);
  await assert.rejects(reserve('MY-1'), /MY-1 is not in the stock codes\. Add it in Master data/);
  await assert.rejects(asBoss(`update po_reserves set stock_code = 'MY-1' where id = $1`, [id]), /not in the stock codes/);
});

test('a code from before the rule can still be copied from a line, and its record can still be changed', async () => {
  const mr = (await one(`insert into mr(org_id, project_id, title, originator) values ($1, $2, 'Old', $3) returning id`, [org, project, boss])).id;
  await db.query(`insert into mr_lines(org_id, mr_id, item_no, description, qty, unit, stock_code) values ($1, $2, 1, 'Old', 1, 'EA', 'OLD-1')`, [org, mr]);
  const { id } = await reserve('OLD-1');
  assert.equal((await asBoss(`update po_reserves set description = 'y' where id = $1 returning description`, [id])).description, 'y');
});
