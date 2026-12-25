// Report builder: cleaning of choices, periods, the way from a total to its records, and rb_summary / saved_reports (0130).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const R = await import('../src/lib/report-builder.ts');
const { applyGrid } = await import('../src/lib/grid.ts');

test('a choice from an address keeps what is valid only', () => {
  const c = R.cleanChoice({ src: 'rb_invoices', cols: 'invoice_no,password', by: 'nope', sum: 'net_amount,vendor_name', rules: [{ c: 'net_amount', o: 'gt', v: '1 000,5' }, { c: 'net_amount', o: 'cs', v: '1' }, { c: 'invoice_date', o: 'gt', v: '2026-02-31' }, { c: 'x', o: 'eq', v: '1' }, { c: 'vendor_name', o: 'nn' }], per: 'zz', prj: "1' or" });
  assert.deepEqual([c.cols, c.by, c.sum, c.per, c.prj], [['invoice_no'], 'status', ['net_amount'], 'all', '']);
  assert.deepEqual(c.rules, [{ c: 'net_amount', o: 'gt', v: '1000.5' }, { c: 'vendor_name', o: 'nn', v: '' }]);
  assert.equal(R.cleanChoice({ src: 'pg_user' }).src, 'rb_orders');
  assert.deepEqual(R.cleanChoice({ src: 'rb_invoices', sum: '' }).sum, []);
  const full = R.cleanChoice({ src: 'rb_ncr', view: 'list', by: 'severity', sum: 'open_days', agg: 'avg', op: 'or', per: 'custom', from: '2026-01-01', to: '2026-02-01', rules: [{ c: 'title', o: 'cs', v: 'a "b", c&d' }] });
  assert.deepEqual(R.readChoice(Object.fromEntries(new URLSearchParams(R.choiceQuery(full)))), full);
});

test('every record type starts with columns, grouping and numbers that exist', () => {
  for (const s of R.SOURCES) {
    const keys = s.columns.map((c) => c.key), nums = s.columns.filter((c) => c.type === 'num').map((c) => c.key);
    assert.equal(new Set(keys).size, keys.length, s.key);
    for (const k of [...s.cols, s.by, s.date]) assert.ok(keys.includes(k), `${s.key}.${k}`);
    for (const k of s.sum) assert.ok(nums.includes(k), `${s.key}.${k}`);
    assert.ok(!s.columns.some((c) => c.money) || s.currency, s.key);
    for (const c of s.columns) if (c.type === 'select') assert.ok(c.options.length, `${s.key}.${c.key}`);
  }
});

test('periods follow the calendar', () => {
  const p = (per, today = '2026-03-31') => Object.values(R.periodRange({ per, from: '', to: '' }, today));
  assert.deepEqual(p('this_month'), ['2026-03-01', '2026-03-31']);
  assert.deepEqual(p('last_month'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(p('last_month', '2026-01-05'), ['2025-12-01', '2025-12-31']);
  assert.deepEqual(p('last_90'), ['2026-01-01', '2026-03-31']);
  assert.deepEqual(p('last_year'), ['2025-01-01', '2025-12-31']);
  assert.deepEqual(p('custom'), [null, null]);
});

test('a group of days is written like every other date of the site', () => {
  const name = (grain) => R.groupLabel(R.cleanChoice({ src: 'rb_invoices', by: 'invoice_date', grain }), 'invoice_date', '2026-12-09');
  assert.deepEqual([name('day'), name('month'), name('year')], ['09.12.2026', 'Dec 2026', '2026']);
  assert.match(name('quarter'), /4.*2026/);
});

test('the records behind a total: one more rule, the whole period, and never when it would change the meaning', () => {
  const back = (q) => R.readChoice(Object.fromEntries(new URLSearchParams(q)));
  const c = R.cleanChoice({ src: 'rb_invoices', by: 'invoice_date', grain: 'quarter', sum: 'net_amount', split: 'status' });
  const b = back(R.behind(c, { g: '2026-10-01', s: null, cur: 'EUR' }));
  assert.equal(b.view, 'list');
  assert.deepEqual(b.rules, [{ c: 'invoice_date', o: 'gt', v: '2026-09-30' }, { c: 'invoice_date', o: 'lt', v: '2027-01-01' }, { c: 'status', o: 'nu', v: '' }, { c: 'currency', o: 'eq', v: 'EUR' }]);
  assert.equal(R.behind({ ...c, op: 'or', rules: [{ c: 'status', o: 'eq', v: 'paid' }, { c: 'status', o: 'eq', v: 'approved' }] }, { g: null, s: null, cur: null }), null);
});

test('rules are quoted for the data service', () => {
  assert.equal(R.ruleFilter({ c: 'title', o: 'cs', v: 'a,"b"%' }), 'title.ilike."%a,\\"b\\"\\\\%%"');
  assert.equal(R.ruleFilter({ c: 'status', o: 'ne', v: 'paid' }), 'status.neq."paid",status.is.null');
  const calls = [], q = new Proxy({}, { get: (_, k) => (...a) => { calls.push([k, ...a]); return q; } });
  applyGrid(q, R.listDef(R.cleanChoice({ src: 'rb_hse', per: 'last_year', rules: [{ c: 'lost_days', o: 'gt', v: '0' }] }), '2026-12-24'), {});
  assert.deepEqual(calls, [['or', 'lost_days.gt."0"'], ['gte', 'event_date', '2025-01-01'], ['lte', 'event_date', '2025-12-31'], ['order', 'event_date', { ascending: false, nullsFirst: false }]]);
});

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
const admin = await user('admin', 'admin'), ann = await user('ann'), bob = await user('bob');
const [{ id: p1 }] = await as(admin, `insert into projects(job_no,name) values ('R1','One') returning id`);
const [{ id: p2 }] = await as(admin, `insert into projects(job_no,name) values ('R2','Two') returning id`);
const [{ id: v }] = await as(admin, `insert into vendors(name) values ('100% Steel') returning id`);
for (const [p, no, day, cur, net] of [[p1, 'A1', '2026-01-10', 'EUR', 100], [p1, 'A2', '2026-01-20', 'TRY', 5000], [p2, 'A3', '2026-02-05', 'EUR', 50], [p2, 'A4', '2026-02-06', 'EUR', null]])
  await as(admin, `insert into invoices(project_id,vendor_id,invoice_no,invoice_date,currency,net_amount,status) values ($1,$2,$3,$4,$5,$6,'received')`, [p, v, no, day, cur, net ?? 0]);
const sum = async (who, args) => (await as(who, `select rb_summary(${args}) r`))[0].r;

test('every column of the builder exists in its view with the right kind', async () => {
  for (const s of R.SOURCES) {
    const have = Object.fromEntries((await db.query(`select column_name c, data_type t from information_schema.columns where table_schema='public' and table_name=$1`, [s.key])).rows.map((r) => [r.c, r.t]));
    assert.ok(have.id && have.project_id, s.key);
    for (const c of s.columns) {
      assert.ok(have[c.key], `${s.key}.${c.key}`);
      if (c.type === 'date') assert.equal(have[c.key], 'date', `${s.key}.${c.key}`);
      if (c.type === 'num') assert.ok(['numeric', 'integer', 'bigint'].includes(have[c.key]), `${s.key}.${c.key} ${have[c.key]}`);
      if (c.type === 'bool') assert.equal(have[c.key], 'boolean', `${s.key}.${c.key}`);
    }
  }
});

test('totals: currencies stay apart, period and project narrow, text is searched as written', async () => {
  const base = `'rb_invoices','invoice_date','month',null,'{net_amount}','sum','currency'`;
  const r = await sum(admin, base);
  assert.deepEqual(r.rows.map((x) => [x.g, x.cur, x.n, x.v.net_amount]).sort(), [['2026-01-01', 'EUR', 1, 100], ['2026-01-01', 'TRY', 1, 5000], ['2026-02-01', 'EUR', 2, 50]]);
  assert.deepEqual(r.totals.map((x) => [x.cur, x.n, x.v.net_amount]), [['EUR', 3, 150], ['TRY', 1, 5000]]);
  assert.equal((await sum(admin, `${base},'[{"c":"vendor_name","o":"cs","v":"0% s"}]'`)).totals.length, 2);
  assert.equal((await sum(admin, `${base},'[{"c":"vendor_name","o":"cs","v":"0_ s"}]'`)).totals.length, 0);
  assert.deepEqual((await sum(admin, `${base},'[{"c":"net_amount","o":"gt","v":"60"},{"c":"invoice_no","o":"eq","v":"A3"}]','or'`)).totals.map((x) => x.n), [2, 1]);
  assert.deepEqual((await sum(admin, `${base},'[]','and','invoice_date','2026-02-01','2026-02-05','${p2}'`)).totals.map((x) => x.n), [1]);
});

test('only report views and their own columns are accepted', async () => {
  for (const a of [`'profiles','email'`, `'rb_invoices','x'`, `'rb_invoices','status','month',null,'{status}'`, `'rb_invoices','status','month',null,'{}','sum',null,'[{"c":"status","o":"xx","v":""}]'`, `'rb_invoices','status','hour; drop'`, `'rb_invoices','status','month',null,'{}','sum',null,'[]','and','status'`])
    await assert.rejects(sum(admin, a), /cannot be built/);
  assert.equal((await sum(admin, `'rb_invoices','status','month',null,'{}','sum',null,'[{"c":"invoice_no","o":"eq","v":"x'' or true --"}]'`)).rows.length, 0);
});

test('a saved report is private until shared; only its owner changes or deletes it', async () => {
  const [{ id }] = await as(ann, `insert into saved_reports(name,source) values ('Mine','rb_ncr') returning id`);
  assert.equal((await as(bob, `select id from saved_reports`)).length, 0);
  // A new company starts without the right to share; the administrator gives it.
  await assert.rejects(as(ann, `update saved_reports set shared=true where id=$1`, [id]), /row-level security/);
  await db.query(`insert into profile_permissions(org_id, profile_id, permission) select org_id, id, 'rapor.saved_reports.share' from access_profiles where code='standard'`);
  await as(ann, `update saved_reports set shared=true where id=$1`, [id]);
  assert.equal((await as(bob, `select id from saved_reports`)).length, 1);
  assert.equal((await as(bob, `update saved_reports set name='x' where id=$1 returning id`, [id])).length, 0);
  assert.equal((await as(bob, `delete from saved_reports where id=$1 returning id`, [id])).length, 0);
  await assert.rejects(as(bob, `insert into saved_reports(name,source,created_by) values ('Fake','rb_ncr',$1)`, [ann]), /row-level security/);
  await assert.rejects(as(ann, `update saved_reports set created_by=$1 where id=$2`, [bob, id]), /row-level security/);
  assert.equal((await as(ann, `delete from saved_reports where id=$1 returning id`, [id])).length, 1);
});
