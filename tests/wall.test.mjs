// Two organisations: projects, procurement, warehouse and the user list must not leak.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
const rows = async (uid, sql, p) => (await as(uid, sql, p)).rows;
const blocked = (uid, sql, p) => assert.rejects(as(uid, sql, p), /row-level security|another organisation|not allowed|permission denied|not authorised/);

// First admin gets an organisation automatically; an approved user joins it.
const adminA = await user('admin_a', 'admin');
const buyerA = await user('buyer_a');
const orgA = (await one('select org_id from org_members where user_id = $1', [adminA])).org_id;
const adminB = await user('admin_b');
await db.query(`delete from org_members where user_id = $1`, [adminB]);
const orgB = (await as(adminA, `select create_organization_for('Other Co', 'admin_b@example.com') v`)).rows[0].v;

const make = async (uid, tag) => {
  const p = (await rows(uid, `insert into projects(job_no,name) values ('100',$1) returning id`, [tag]))[0].id;
  const v = (await rows(uid, `insert into vendors(name,tax_no) values ($1,'111') returning id`, [tag]))[0].id;
  const w = (await rows(uid, `insert into warehouses(code,name,project_id) values ('MAIN',$1,$2) returning id`, [tag, p]))[0].id;
  const po = (await rows(uid, `insert into po(project_id,vendor_id,title) values ($1,$2,'t') returning id`, [p, v]))[0].id;
  return { p, v, w, po };
};
const A = await make(adminA, 'A');
const B = await make(adminB, 'B');   // same job, tax and warehouse codes are allowed in another organisation

test('approved users of a single organisation join it and see its records', async () => {
  assert.equal((await rows(buyerA, 'select * from po')).length, 1);
});

test('lists contain only the own organisation', async () => {
  for (const t of ['projects', 'vendors', 'warehouses', 'po', 'v_po']) {
    // organisation A also holds the sample records shipped by an early migration
    const ids = (await rows(adminA, `select * from ${t}`)).map((r) => r.id);
    const other = (await rows(adminB, `select * from ${t}`)).map((r) => r.id);
    assert.equal(other.length, 1, t);
    assert.ok(ids.length >= 1 && !ids.includes(other[0]), t);
  }
});

test('the other organisation cannot be read, changed, deleted or written into', async () => {
  assert.equal((await rows(adminB, 'select * from po where id = $1', [A.po])).length, 0);
  assert.equal((await as(adminB, `update vendors set name='x' where id = $1`, [A.v])).affectedRows, 0);
  assert.equal((await as(adminB, 'delete from po where id = $1', [A.po])).affectedRows, 0);
  await blocked(adminB, `insert into warehouses(code,name,org_id) values ('X','x',$1)`, [orgA]);
  await blocked(adminB, "insert into po(project_id,vendor_id,title) values ($1,$2,'t')", [A.p, A.v]);
  await blocked(adminB, "insert into po(project_id,vendor_id,title) values ($1,$2,'t')", [B.p, A.v]);
  await blocked(adminB, 'update po set vendor_id = $1 where id = $2', [A.v, B.po]);
  await blocked(adminB, 'update po set org_id = $1 where id = $2', [orgA, B.po]);
  await blocked(adminB, 'select set_active_org($1)', [orgA]);
});

test('the user list stops at the organisation', async () => {
  const seen = (await rows(buyerA, 'select id from profiles')).map((r) => r.id).sort();
  assert.deepEqual(seen, [adminA, buyerA].sort());
});

test('a person in two organisations sees one at a time', async () => {
  await as(adminB, `insert into org_members(org_id,user_id) values ($1,$2)`, [orgB, buyerA]);
  assert.deepEqual((await rows(buyerA, 'select name from vendors')).map((r) => r.name), ['A']);
  await as(buyerA, 'select set_active_org($1)', [orgB]);
  assert.deepEqual((await rows(buyerA, 'select name from vendors')).map((r) => r.name), ['B']);
});

test('a guest gets nothing from the old tables', async () => {
  const g = await user('guest');
  await db.query('delete from org_members where user_id = $1', [g]);
  await as(adminA, `insert into org_members(org_id,user_id,kind) values ($1,$2,'guest')`, [orgA, g]);
  assert.equal((await rows(g, 'select * from po')).length, 0);
});

test('every table in the procurement and warehouse family has the wall', async () => {
  const { rows: open } = await db.query(`select tablename from pg_tables t where schemaname='public'
    and tablename ~ '^(mr|rfq|po|vendor|warehouse|stock|inventory|cycle|uosd|proc_)' and tablename not in ('stock_codes','proc_schedule_stages')
    and not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=t.tablename and p.policyname='org_wall')`);
  assert.deepEqual(open, []);
});

test('demo data still loads into a single-organisation install', async () => {
  const d = await freshDb();
  const { rows: [u] } = await d.query(`insert into auth.users(email) values ('demo@example.com') returning id`);
  await d.query(`insert into profiles(id,email,status,role) values ($1,'demo@example.com','active','admin') on conflict (id) do update set status='active', role='admin'`, [u.id]);
  await d.query(`select set_config('test.uid', $1, false)`, [u.id]);   // some seed steps check who is running them
  for (const f of ['seed_demo', 'seed_dcc', 'seed_equipment', 'seed_finance', 'seed_lojistik', 'seed_lojistik_gecmis', 'seed_qaqc', 'seed_tasks', 'seed_yetki']) {
    await d.query(`select set_config('test.uid', $1, false)`, [u.id]);
    await d.exec(readFileSync(new URL(`../supabase/${f}.sql`, import.meta.url), 'utf8'));
  }
  await d.query(`select set_config('test.uid', $1, false)`, [u.id]);
  await d.exec('set role authenticated');
  for (const t of ['po', 'dc_documents', 'lg_trip', 'tm_items', 'eq_assets', 'ncr', 'qc_inspections']) {
    assert.ok((await d.query(`select * from ${t}`)).rows.length > 0, t);
  }
  assert.equal((await d.query('select is_org_admin(current_org()) v')).rows[0].v, true, 'admin keeps the admin profile');
});
