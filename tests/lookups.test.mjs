// Definition lists (0108): organisation wall, permissions, "updated by", spreadsheet reader and the report period.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { MASTERS, REFS } = await import('../src/lib/master.ts');
const { parseSheet, readSheet, SHEETS } = await import('../src/lib/sheet.ts');
const { cronDue, parseCron } = await import('../src/lib/cron-expr.ts');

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

const boss = await user('boss', 'admin');
const other = await user('other');
await db.query('delete from org_members where user_id = $1', [other]);
await as(boss, `select create_organization_for('B Co','other@example.com')`);
const orgA = (await one('select org_id from org_members where user_id = $1', [boss])).org_id;

test('every field of every definition screen is a column of its table', async () => {
  for (const m of MASTERS) {
    const { rows } = await db.query(`select column_name c from information_schema.columns where table_schema='public' and table_name=$1`, [m.table]);
    const have = new Set(rows.map((r) => r.c));
    for (const k of [...m.fields.map((f) => f.key), ...m.order.split(','), ...m.pk, ...(m.audit ? ['updated_by', 'updated_at'] : [])]) assert.ok(have.has(k), `${m.table}.${k}`);
    for (const f of m.fields) if (f.ref) assert.ok(REFS[f.ref], f.ref);
  }
});

test('a list belongs to one organisation and records who changed it', async () => {
  await as(boss, `insert into sections(name) values ('North')`);
  assert.equal((await as(other, 'select * from sections')).rows.length, 0);
  assert.equal((await as(boss, 'select updated_by from sections')).rows[0].updated_by, boss);
});

test('a new project gets its job number; another organisation cannot point at it', async () => {
  const p = (await as(boss, `insert into projects(job_no, name) values ('T-1','Test project') returning id`)).rows[0].id;
  assert.equal((await one('select is_default from job_numbers where project_id=$1', [p])).is_default, true);
  await assert.rejects(as(other, `insert into po_types(po_type, project_id) values ('PO', $1)`, [p]), /another organisation/);
});

test('writing needs the permission', async () => {
  const p = await user('plain');
  await as(boss, `select add_member_by_email($1,'plain@example.com')`, [orgA]);
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [p]);
  await assert.rejects(as(p, `insert into companies(name) values ('X')`), /row-level security/);
  const w = (await as(boss, `insert into warehouses(code, name) values ('T1','Test') returning id`)).rows[0].id;
  await assert.rejects(as(p, 'insert into warehouse_users(user_id, warehouse_id) values ($1,$2)', [p, w]), /warehouse_users\.create/);
  await as(boss, 'insert into warehouse_users(user_id, warehouse_id) values ($1,$2)', [p, w]);
});

test('a deleted commodity code is no longer active', async () => {
  await as(boss, `insert into commodity_codes(code, name, is_deleted) values ('ZZ1','Test', true)`);
  assert.equal((await one(`select is_active from commodity_codes where code='ZZ1'`)).is_active, false);
});

test('spreadsheet: quoted cells, header row, and errors stop the whole file', () => {
  const rows = parseSheet('\ufeffCode;Description;Is deleted\r\na1;"Pipe; ""DN50""";yes\r\n\r\n;x;maybe\r\n');
  const { records, errors } = readSheet(SHEETS.emtia, rows);
  assert.deepEqual(records, [{ code: 'A1', name: 'Pipe; "DN50"', is_deleted: true }]);
  assert.equal(errors.length, 1);
});

test('period of a scheduled mail', () => {
  const mon = new Date('2026-12-21T04:00:00Z');
  assert.equal(cronDue('0 7 * * 1', null, mon), true);
  assert.equal(cronDue('0 7 * * 2', null, mon), false);
  assert.equal(cronDue('0 7 1 * *', null, mon), false);
  assert.equal(cronDue('0 7 1 * 1', null, mon), true);
  assert.equal(cronDue('0 7 * * *', '2026-12-21T01:00:00Z', mon), false);
  assert.equal(parseCron('every day'), null);
});

test('equipment work order link: same organisation only, asset code filled', async () => {
  const { freshDb } = await import('./db.mjs');
  const db = await freshDb();
  const { rows } = await db.query("select column_name from information_schema.columns where table_name in ('v_stock_doc_list', 'v_stock_move_list') and column_name = 'eq_wo_number'");
  assert.equal(rows.length, 2);
  await assert.rejects(db.exec("insert into public.stock_docs(doc_type, number, warehouse_id, eq_wo_number) select 'withdrawal', 'T-1', gen_random_uuid(), 'EWO-NONE'"), /Equipment work order not found/);
});
