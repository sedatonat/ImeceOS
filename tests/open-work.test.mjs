// 0161: work tracking counts only work that is really open, says how long it has waited, and finds the last event of a record through the index.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import './load.mjs';
import { freshDb } from './db.mjs';
const { OPEN_WORK, workStatus } = await import('../src/lib/open-work.ts');
const { database } = await import('../src/locales/tr/database.ts');

const id = (n) => `00000000-0000-4000-8000-0000000000${n}`;
const text = readFileSync('supabase/migrations/0161_open_work.sql', 'utf8');

test('0161 open work', async (t) => {
  const db = await freshDb(), q = async (sql, p) => (await db.query(sql, p)).rows;
  const org = (await q('select id from organizations order by created_at limit 1'))[0].id, admin = id('01'), project = id('a1');
  await q('insert into auth.users(id, email) values ($1,$2)', [admin, 'admin@example.com']);
  await q(`insert into profiles(id, email, status, role) values ($1,$2,'active','admin') on conflict (id) do update set status = 'active', role = 'admin'`, [admin, 'admin@example.com']);
  await q("insert into org_members(org_id, user_id, status, kind) values ($1,$2,'active','member') on conflict (org_id, user_id) do nothing", [org, admin]);
  await q("insert into projects(id, org_id, job_no, name) values ($1,$2,'A1','A')", [project, org]);
  const seen = async () => {
    await db.exec('begin');
    await db.exec(`select set_config('test.uid', '${admin}', true); set local role authenticated`);
    try { return (await db.query('select * from work_overview()')).rows; } finally { await db.exec('rollback'); }
  };
  const event = (number, status) => q(`insert into hse_events(org_id, project_id, number, event_type, description, status, created_at) values ($1,$2,$3,'near_miss','x',$4, now() - interval '40 days') returning id`, [org, project, number, status]);
  const [open] = await event('H1', 'open');
  await event('H2', 'closed');

  await t.test('finished work is not counted', async () => {
    assert.deepEqual((await seen()).filter((r) => r.record_type === 'hse_events').map((r) => [r.status, Number(r.n)]), [['open', 1]]);
    for (const done of ['awarded', 'declined']) assert.match(text, new RegExp(`[|]${done}`));
  });

  await t.test('the finished steps of tasks are the list of the company, archived cards among them', async () => {
    await db.exec('set session_replication_role = replica');
    await q("insert into tm_statuses(org_id, code, name, name_en, category, sort) values ($1,'HANDED_OVER','Devredildi','Handed over','DONE',99)", [org]);
    await q("insert into tm_spaces(id, org_id, key, name) values ($1,$2,'T','T')", [id('b1'), org]);
    for (const [i, status] of ['TODO', 'TODO', 'DONE', 'ARCHIVED', 'HANDED_OVER'].entries()) await q("insert into tm_items(org_id, space_id, seq, key, type_code, title, status) values ($1,$2,$3,$4,'TASK','x',$5)", [org, id('b1'), i + 1, `T-${i + 1}`, status]);
    await db.exec('set session_replication_role = origin');
    assert.deepEqual((await seen()).filter((r) => r.record_type === 'tm_items').map((r) => [r.status, Number(r.n)]), [['TODO', 2]]);
  });

  await t.test('a record that never changed waits since it was opened, a changed one since its last change', async () => {
    const days = async () => (await seen()).find((r) => r.record_type === 'hse_events').oldest_days;
    assert.equal(await days(), 40);
    await q("update hse_events set status = 'investigation' where id = $1", [open.id]);
    assert.equal(await days(), 0);
  });

  await t.test('no view or function compares a text key with the id of another table as text: row rules keep the index out of it', async () => {
    const all = await q(`select 'view ' || c.relname as name, pg_get_viewdef(c.oid) as body from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
      union all select 'function ' || p.proname, p.prosrc from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and not p.prosecdef`);
    const cast = /_id\s*=\s*\(?[a-z_]+\.id\)?::text|[a-z_]+\.id\)?::text\s*=\s*[a-z_.]+_id\b/;
    assert.deepEqual(all.filter((x) => cast.test(x.body)).map((x) => x.name), []);
  });

  await t.test('every kind of record has its list, its Turkish name and named statuses', () => {
    const kinds = [...text.matchAll(/\('([a-z_]+)','([a-z]+)','([^']+)',/g)].map((m) => ({ type: m[1], label: m[3] }));
    assert.equal(kinds.length, Object.keys(OPEN_WORK).length);
    for (const { type, label } of kinds) {
      assert.ok(OPEN_WORK[type], `${type} has no page`);
      const page = OPEN_WORK[type].href.replace(/^\/app\/site\/(isg|yuruyus)$/, '/app/site/[reg]');
      assert.ok(existsSync(`src/app${page}/page.tsx`), `${page} does not exist`);
      assert.ok(database[label] || ['NCR', 'ITP', 'Punch'].includes(label), `${label} has no Turkish`); // these three are said in English on Turkish sites too
    }
    const named = { ncr: 'action', hse_events: 'investigation', walkdowns: 'in_progress', qc_punch: 'NOT_ACCEPTED', qc_findings: 'VERIFY', qc_certificates: 'SUBMITTED', eq_work_orders: 'WAIT_PARTS', eq_requests: 'PARTIAL', eq_rental_bills: 'objected', invoices: 'exception', dc_reviews: 'active',
      shipments: 'on_way', cycle_counts: 'counted', stock_docs: 'draft', edoc_inbox: 'received', st_tickets: 'signed', cm_defects: 'given', hr_openings: 'asked', bd_decisions: 'decided', ct_instructions: 'sent', vendor_claims: 'agreed', fin_change_events: 'open' };
    for (const [type, status] of Object.entries(named)) assert.notEqual(workStatus(type, status), status, `${type}: ${status} has no name`);
  });
});
