// 0160: the rights of the reader are asked once per question, not once per row; the KPI portfolio reads each source once. What people see must not change.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';
import { freshDb } from './db.mjs';
const { kpiStore, KPI_SOURCES } = await import('../src/lib/kpi-store.ts');
const { portfolioKpis } = await import('../src/lib/kpi-portfolio.ts');

const id = (n) => `00000000-0000-4000-8000-0000000000${n}`;
const as = async (db, u, sql, p) => {
  await db.exec('begin'); await db.exec(`select set_config('test.uid', '${u}', true); set local role authenticated`);
  try { return (await db.query(sql, p)).rows; } finally { await db.exec('rollback'); }
};

test('0160 rules', async (t) => {
  const db = await freshDb(), q = async (sql, p) => (await db.query(sql, p)).rows;
  const org = (await q('select id from organizations order by created_at limit 1'))[0].id, second = id('f1'), admin = id('01'), member = id('02'), other = id('04');
  await db.exec('set session_replication_role = replica');
  await q("insert into organizations(id, name, status) values ($1, 'Second', 'active')", [second]);
  for (const [u, k] of [[admin, 'admin'], [member, 'member'], [other, 'other']]) {
    await q('insert into auth.users(id, email) values ($1,$2)', [u, `${k}@example.com`]);
    await q(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status = 'active', role = $3`, [u, `${k}@example.com`, k === 'admin' ? 'admin' : 'user']);
    await q('delete from org_members where user_id = $1', [u]);
    await q("insert into org_members(org_id, user_id, status, kind) values ($1,$2,'active','member')", [k === 'other' ? second : org, u]);
  }

  await t.test('no table asks the rights of the reader for every row (a new migration ends with core_tune_rules)', async () => {
    const before = await q(`select tablename || ': ' || policyname as rule, md5(qual) as mark from pg_policies where schemaname = 'public'`);
    assert.equal((await q('select core_tune_rules() as n'))[0].n, 0, 'run select public.core_tune_rules() at the end of the migration that adds the rule');
    assert.deepEqual(await q(`select tablename || ': ' || policyname as rule, md5(qual) as mark from pg_policies where schemaname = 'public'`), before);
  });

  await t.test('no rule asks itself: reading, adding, changing and removing can be planned on every table', async () => {
    // a "(select …)" in a rule makes the database look into the rules of the tables it names; a circle is refused only when somebody saves
    const bad = [];
    for (const { t: name, c } of await q(`select c.relname as t, (select a.attname from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity = '' order by a.attnum limit 1) as c
      from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`)) {
      for (const sql of [`select 1 from public."${name}"`, `insert into public."${name}"("${c}") select "${c}" from public."${name}" where false returning "${c}"`, `update public."${name}" set "${c}" = "${c}" where false returning "${c}"`, `delete from public."${name}" where false`]) {
        await as(db, admin, `explain ${sql}`).catch((e) => { if (!/permission denied/.test(e.message)) bad.push(`${name}: ${e.message}`); });
      }
    }
    assert.deepEqual(bad, []);
  });

  await t.test('the helper functions inside the rules keep their plan', async () => {
    const slow = await q(`select distinct p.proname from pg_proc p join pg_language l on l.oid = p.prolang join pg_policies x on x.schemaname = 'public' and (x.qual ~ ('\\m' || p.proname || '\\(') or x.with_check ~ ('\\m' || p.proname || '\\('))
      where p.pronamespace = 'public'::regnamespace and l.lanname = 'sql' and p.prosecdef`);
    assert.deepEqual(slow, [], 'write these in plpgsql: a protected function in plain SQL is planned again at every call');
  });

  await t.test('a table set up from now on gets the quick form, and its wall holds', async () => {
    await db.exec(`create table public.zz_try (id uuid primary key default gen_random_uuid(), org_id uuid not null references public.organizations(id), name text);
      grant all on public.zz_try to authenticated; select public.core_setup_table('zz_try', null, 'core.modules.manage')`);
    assert.equal((await q(`select core_tune_rules('zz_try') as n`))[0].n, 0);
    assert.match((await q(`select qual from pg_policies where tablename = 'zz_try' and policyname = 'read'`))[0].qual, /NULLIF\(is_active\(\), false\)/);
    await q(`insert into zz_try(org_id, name) values ($1,'ours'), ($2,'theirs')`, [org, second]);
    assert.deepEqual((await as(db, member, 'select name from zz_try')).map((r) => r.name), ['ours']);
    assert.deepEqual((await as(db, other, 'select name from zz_try')).map((r) => r.name), ['theirs']);
  });

  await t.test('days of leave earned: 14 up to five years, 20 up to fourteen, then 26; at least 20 from the age of fifty', async () => {
    const d = async (...p) => Number((await q('select hr_leave_earned($1,$2,$3,$4) as d', p))[0].d);
    assert.equal(await d('2020-01-15', '1990-05-01', '2020-12-31', null), 0);
    assert.equal(await d('2020-01-15', '1990-05-01', '2025-01-15', null), 5 * 14);
    assert.equal(await d('2005-01-15', '1980-05-01', '2021-01-20', null), 5 * 14 + 9 * 20 + 2 * 26);
    assert.equal(await d('2020-01-15', '1968-01-01', '2023-02-01', null), 3 * 20);
    assert.equal(await d('2020-01-15', null, '2022-02-01', 18), 2 * 18);
  });

  await t.test('what is still to be paid: part payments of an invoice are added once', async () => {
    const [i1, i2] = [id('a1'), id('a2')];
    await q(`insert into invoices(id, org_id, invoice_no, invoice_date, net_amount, vat_amount, currency, status) values ($1,$3,'I-1','2026-10-01',100,20,'TRY','approved'), ($2,$3,'I-2','2026-10-01',50,10,'TRY','approved')`, [i1, i2, org]);
    await q(`insert into fin_payments(org_id, invoice_id, amount, paid_on) values ($1,$2,30,'2026-10-05'), ($1,$2,45,'2026-10-09')`, [org, i1]);
    assert.deepEqual((await as(db, admin, `select ref, total::float, paid::float, open_amount::float from v_payables order by ref`)), [{ ref: 'I-1', total: 120, paid: 75, open_amount: 45 }, { ref: 'I-2', total: 60, paid: 0, open_amount: 60 }]);
    assert.equal((await as(db, other, 'select * from v_payables')).length, 0);
  });

  await t.test('the sources of the KPI portfolio carry the rights of the reader', async () => {
    for (const s of KPI_SOURCES) assert.ok(Array.isArray((await as(db, admin, 'select kpi_source($1) as j', [s]))[0].j), s);
    assert.deepEqual((await as(db, admin, `select kpi_source('invoices') as j`))[0].j.map((r) => Number(r.net_amount)).sort((a, b) => a - b), [50, 100]);
    assert.deepEqual((await as(db, other, `select kpi_source('invoices') as j`))[0].j, []);
    assert.deepEqual((await as(db, admin, `select kpi_source('passwords') as j`))[0].j, []);
  });
  await db.close();
});

test('the KPI portfolio reads a source once for all projects and picks the rows of each', async () => {
  const asked = [], data = { invoices: [{ id: 1, project_id: 'a', approved_at: null }, { id: 2, project_id: 'b', approved_at: '2026-10-01' }, { id: 3, project_id: 'b', approved_at: null }], v_match: [{ po_id: 'p', invoiced_qty: 0 }, { po_id: 'p', invoiced_qty: 2 }, { po_id: 'r', invoiced_qty: 5 }] };
  const s = { rpc: (_f, { p_source }) => { asked.push(p_source); return Promise.resolve({ data: data[p_source] ?? [], error: null }); }, from: (t) => `direct:${t}` };
  const once = kpiStore(s);
  assert.deepEqual((await once.from('invoices').select('id').eq('project_id', 'b')).data.map((r) => r.id), [2, 3]);
  assert.deepEqual((await once.from('invoices').select('id').eq('project_id', 'b').not('approved_at', 'is', null).limit(20000)).data.map((r) => r.id), [2]);
  assert.deepEqual((await once.from('v_match').select('po_id').in('po_id', ['p', 'x']).gt('invoiced_qty', 0)).data, [{ po_id: 'p', invoiced_qty: 2 }]);
  assert.deepEqual(asked, ['invoices', 'v_match']);
  assert.equal(once.from('exchange_rates'), 'direct:exchange_rates');
});

test('a source that cannot be read gives no KPI at all instead of a wrong one', async () => {
  const none = { select: () => none, order: () => Promise.resolve({ data: [] }) };
  const s = { rpc: (_f, { p_source }) => Promise.resolve(p_source === 'invoices' ? { data: null, error: { message: 'too slow' } } : { data: [], error: null }), from: () => none };
  assert.equal((await portfolioKpis(s, [{ id: 'a', job_no: '1' }], 'all')).size, 0);
});
