// Two organisations: no table, file or privileged function may leak.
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
const rows = async (uid, sql, p) => (await as(uid, sql, p)).rows;
const blocked = (uid, sql, p) => assert.rejects(as(uid, sql, p), /row-level security|another organisation|not allowed|permission denied|not authorised/);

const adminA = await user('admin_a', 'admin');
const orgA = (await one('select org_id from org_members where user_id = $1', [adminA])).org_id;
const adminB = await user('admin_b');
await db.query('delete from org_members where user_id = $1', [adminB]);
const orgB = (await as(adminA, `select create_organization_for('Other Co', 'admin_b@example.com') v`)).rows[0].v;
await db.query(`update profiles set role='admin' where id=$1`, [adminB]);   // old-style admin of the second organisation
const pA = (await rows(adminA, `insert into projects(job_no,name) values ('A1','A') returning id`))[0].id;
const pB = (await rows(adminB, `insert into projects(job_no,name) values ('B1','B') returning id`))[0].id;

test('every public table is walled, shared, personal or system', async () => {
  const { rows: open } = await db.query(`select tablename from pg_tables t where schemaname='public'
    and tablename not in ('organizations','org_units','org_members','org_modules','modules','permissions','access_profiles','profile_permissions',
      'member_profiles','member_overrides','work_events','installation_admins','user_active_org','qc_counters','eq_counters',
      'notify_prefs','notify_settings','push_subscriptions','tm_stars','tm_views','site_visits','site_events','site_clicks','usage_events')
    and not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=t.tablename and p.policyname like 'org_wall%')`);
  assert.deepEqual(open, []);
});

test('no view skips row rules', async () => {
  const { rows: open } = await db.query(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='v'
    and not coalesce(reloptions::text, '') like '%security_invoker=true%'`);
  assert.deepEqual(open, []);
});

test('a newcomer organisation sees none of the first one in any table', async () => {
  const { rows: tables } = await db.query(`select table_name t, column_name c from information_schema.columns c
    where table_schema='public' and column_name in ('org_id','tenant_id')
    and exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.table_name and p.policyname='org_wall')`);
  assert.ok(tables.length > 200, String(tables.length));
  for (const { t, c } of tables) {
    if (c === 'org_id' && tables.some((x) => x.t === t && x.c === 'tenant_id')) continue;
    // A table that is closed to every signed-in reader (sealed quotes, bids: read only through checked functions) shows nothing either.
    const seen = await rows(adminB, `select count(*)::int n from public.${t} where ${c} = $1`, [orgA]).then((r) => r[0].n, (e) => { if (e.code === '42501' && /^permission denied for table /.test(e.message)) return 0; throw e; });
    assert.equal(seen, 0, t);
  }
});

test('departments of logistics, finance, documents, quality, tasks and equipment stay inside', async () => {
  const make = async (u, p, n) => ({
    voyage: (await rows(u, `insert into voyages(name,description) values ('V1','d') returning id`))[0].id,
    firm: (await rows(u, `insert into dc_orgs(code,name,kind) values ('SUB',$1,'subcontractor') returning id`, [n]))[0].id,
    space: (await rows(u, `insert into tm_spaces(key,name) values ($1,$1) returning id`, [`S${n}`]))[0].id,
  });
  const A = await make(adminA, pA, 'A');
  const B = await make(adminB, pB, 'B');          // the same voyage name and firm code are fine
  assert.equal((await rows(adminB, 'select * from voyages where id=$1', [A.voyage])).length, 0);
  assert.equal((await as(adminB, `update dc_orgs set name='x' where id=$1`, [A.firm])).affectedRows, 0);
  assert.equal((await rows(adminB, 'select * from tm_spaces where id=$1', [A.space])).length, 0);
  await blocked(adminB, 'insert into tm_spaces(key,name,project_id) values (\'X\',\'x\',$1)', [pA]);
  await blocked(adminB, 'insert into dc_project_orgs(project_id,org_id) values ($1,$2)', [pB, A.firm]);
  await blocked(adminB, "insert into consignments(voyage_id,number) values ($1,'C-B')", [A.voyage]);
  await as(adminB, "insert into consignments(voyage_id,number) values ($1,'C-B')", [B.voyage]);
});

test('each organisation gets its own home company', async () => {
  const a = (await rows(adminA, 'select dc_ensure_home() v'))[0].v;
  const b = (await rows(adminB, 'select dc_ensure_home() v'))[0].v;
  assert.notEqual(a, b);
});

test('built-in lists are shared, own additions are private', async () => {
  assert.ok((await rows(adminB, 'select * from units')).length > 0);
  await as(adminB, `insert into cost_codes(code,name) values ('B-ONLY','x')`);
  assert.equal((await rows(adminA, `select * from cost_codes where code='B-ONLY'`)).length, 0);
  assert.equal((await as(adminB, `update units set code=code`)).affectedRows, 0, 'second organisation cannot change built-in rows');
});

test('privileged functions refuse records of another organisation', async () => {
  await blocked(adminB, `select fin_next($1,'CE',3)`, [pA]);
  await blocked(adminB, `select qc_wet_needed($1,'INSP',false)`, [pA]);
  assert.equal((await rows(adminB, `select fin_next($1,'CE',3) v`, [pB]))[0].v, 'CE-001');
});

test('the old admin role cannot reach people of another organisation', async () => {
  assert.equal((await rows(adminB, 'select * from profiles where id=$1', [adminA])).length, 0);
  assert.equal((await as(adminB, `update profiles set status='suspended' where id=$1`, [adminA])).affectedRows, 0);
  assert.equal((await rows(adminB, 'select * from admin_emails')).length, 0);
});

test('a notice is dropped when the recipient is outside the organisation', async () => {
  await db.query(`insert into notifications(user_id,event,title,org_id) values ($1,'x','secret',$2)`, [adminB, orgA]);
  assert.equal((await one(`select count(*)::int n from notifications where title='secret'`)).n, 0);
});

test('files are visible and writable only in the own folder', async () => {
  await db.exec('grant usage on schema storage to authenticated; grant all on storage.objects to authenticated');
  const put = (u, name) => as(u, `insert into storage.objects(bucket_id,name) values ('attachments',$1)`, [name]);
  await put(adminA, `${orgA}/po/x.pdf`);
  assert.equal((await rows(adminB, 'select * from storage.objects')).length, 0);
  await blocked(adminB, `insert into storage.objects(bucket_id,name) values ('attachments',$1)`, [`${orgA}/po/y.pdf`]);
  await blocked(adminB, `insert into storage.objects(bucket_id,name) values ('attachments','po/y.pdf')`);
  assert.equal((await as(adminB, 'delete from storage.objects')).affectedRows, 0);
  await put(adminB, `${orgB}/po/y.pdf`);
  await blocked(adminB, `insert into attachments(doc_type,doc_id,file_name,storage_path) values ('projects',$1,'x',$2)`, [pB, `${orgA}/po/x.pdf`]);
});
