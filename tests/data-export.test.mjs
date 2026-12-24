// Full export (0137): who may take it, what is in it, paging without gaps, and files that open.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { TableFile, filePaths } = await import('../src/lib/data-export.ts');
const { Zip } = await import('../src/lib/zip.ts');
const { readXlsx } = await import('../src/lib/xlsx-read.ts');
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
for (let i = 0; i < 7; i++) await db.query(`insert into vendors(name, notes) values ($1, $2)`, [`Örnek ${i}`, i ? null : '=1+1; "a" & <b>']);
const page = (u, t, after = null, n = 3) => as(u, 'select export_page($1,$2,$3) r', [t, after && JSON.stringify(after), n]).then((r) => r[0].r);
let man;

test('only with the permission; every company table is in, login helpers are out, a trace is left', async () => {
  await assert.rejects(as(clerk, 'select export_start()'), /not authorized/);
  await assert.rejects(page(clerk, 'vendors'), /not authorized/);
  await assert.rejects(page(admin, 'installation_admins'), /not authorized/);
  man = (await as(admin, 'select export_start() r'))[0].r;
  const names = man.tables.map((t) => t.name);
  const all = (await db.query(`select table_name n from information_schema.columns c join pg_class k on k.relname=c.table_name and k.relkind='r' and k.relnamespace='public'::regnamespace where table_schema='public' and column_name='org_id'`)).rows.map((r) => r.n);
  assert.deepEqual(all.filter((n) => !names.includes(n)), []);
  assert.ok(!man.tables.some((t) => t.columns.some((c) => /token|secret/.test(c.name))));
  assert.equal((await as(admin, `select export_count('vendors')::int n`))[0].n, 7);
  await assert.rejects(as(clerk, `select export_count('vendors')`), /not authorized/);
  assert.equal((await one(`select count(*)::int n from audit_log where action='data_export'`)).n, 1);
});

test('every table can be read, and pages follow each other without a gap or a repeat', async () => {
  for (const t of man.tables) { const r = await page(admin, t.name, null, 5); assert.ok(r.rows.every((x) => x.length === t.columns.length), t.name); if (r.last) await page(admin, t.name, r.last, 5); }
  const seen = []; let last = null;
  for (;;) { const r = await page(admin, 'vendors', last); if (!r.rows.length) break; seen.push(...r.rows.map((x) => x[0])); last = r.last; }
  assert.deepEqual([seen.length, new Set(seen).size], [7, 7]);
  const got = new Set(); last = null;
  for (;;) { const r = await page(admin, 'profile_permissions', last, 50); if (!r.rows.length) break; r.rows.forEach((x) => got.add(x.join('|'))); last = r.last; }
  assert.equal(got.size, (await as(admin, `select export_count('profile_permissions')::int n`))[0].n);
});

test('a closed price column comes through its price function', async () => {
  assert.deepEqual(man.tables.filter((t) => ['po_lines', 'mr_lines', 'rfq', 'rfq_vendors', 'inventory_items', 'ba_items'].includes(t.name) && !t.columns.some((c) => ['unit_price', 'est_unit_price', 'budget', 'quote_total'].includes(c.name))), []);
  const po = (await one(`insert into po(project_id, created_by, number, title) values ($1, $2, 'PO-1', 'Örnek') returning id`, [(await one(`insert into projects(job_no, name) values ('T-1', 'Örnek') returning id`)).id, admin])).id;
  await db.query(`insert into po_lines(po_id, item_no, description, qty, unit, unit_price) values ($1, 1, 'Boru', 2, 'AD', 12.5)`, [po]);
  const t = man.tables.find((x) => x.name === 'po_lines'), r = await page(admin, 'po_lines');
  assert.equal(Number(r.rows[0][t.columns.findIndex((c) => c.name === 'unit_price')]), 12.5);
});

test('the Excel and CSV files hold the same values', async () => {
  const t = { name: 'demo', rows: 2, columns: [{ name: 'id', type: 'uuid' }, { name: 'amount', type: 'numeric' }, { name: 'note', type: 'text' }] };
  const rows = [['a', '12.50', '=1+1; "x" & <y>'], ['b', null, 'ğüş\nsatır']];
  const x = new TableFile(t, 'xlsx'), c = new TableFile(t, 'csv');
  x.add(rows); c.add(rows);
  assert.deepEqual(readXlsx(Buffer.from(await (await x.finish()).arrayBuffer())), [['id', 'amount', 'note'], ['a', 12.5, '=1+1; "x" & <y>'], ['b', '', 'ğüş\nsatır']]);
  assert.equal(await (await c.finish()).text(), 'id;amount;note\r\na;12.50;"\'=1+1; ""x"" & <y>"\r\nb;;"ğüş\nsatır"\r\n');
  const long = new TableFile(t, 'xlsx'); long.add([['a', '1', 'x'.repeat(40_000)]]); assert.equal(long.cut, 1);
  assert.deepEqual(filePaths({ ...t, columns: [{ name: 'storage_path', type: 'text' }] }, [['o/a.pdf'], [null], ['https://x/y'], ['../z']]), ['o/a.pdf']);
  const z = new Zip(); await z.add('a.txt', new Blob(['hi'])); assert.ok(z.finish().size > 90);
});
