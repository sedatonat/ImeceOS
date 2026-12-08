import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

test('each organisation keeps its own settings; others still see the default', async () => {
  const db = await freshDb();
  const user = async (email) => (await db.query(`insert into auth.users(email) values ($1) returning id`, [email])).rows[0].id;
  const a = await user('a@example.test'), b = await user('b@example.test');
  await db.exec(`update profiles set status = 'active', role = 'admin'`);
  await db.query(`insert into installation_admins(user_id) values ($1) on conflict do nothing`, [a]);
  await db.query(`select set_config('test.uid', $1, false)`, [a]);
  await db.query(`select create_organization_for('A', 'a@example.test')`);
  await db.query(`select create_organization_for('B', 'b@example.test')`);
  for (const [uid, name] of [[a, 'A'], [b, 'B']]) {
    await db.query(`insert into user_active_org(user_id, org_id) select $1, id from organizations where name = $2
      on conflict (user_id) do update set org_id = excluded.org_id`, [uid, name]);
  }
  const as = async (uid, sql) => {
    await db.query(`select set_config('test.uid', $1, false)`, [uid]);
    await db.exec('set role authenticated');
    try { return (await db.query(sql)).rows; } finally { await db.exec('reset role'); }
  };
  const read = `select (value #>> '{}') v from qc_settings where key = 'cal_warn_days'`;
  const [def] = await as(b, read);
  const save = (n) => `insert into qc_settings(key, value) values ('cal_warn_days', '${n}') on conflict (org_id, key) do update set value = excluded.value`;
  await as(b, save(7));
  await as(b, save(9));
  assert.deepEqual(await as(b, read), [{ v: '9' }]);
  assert.deepEqual(await as(a, read), [def]);
  const cur = `select reporting_currency c from fin_company_settings`;
  await as(b, `insert into fin_company_settings(id, reporting_currency) values (true, 'USD') on conflict (org_id, id) do update set reporting_currency = excluded.reporting_currency`);
  assert.deepEqual(await as(b, cur), [{ c: 'USD' }]);
  assert.deepEqual(await as(a, cur), [{ c: 'EUR' }]);
});
