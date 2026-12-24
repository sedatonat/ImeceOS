// Notices about employee documents (0154): who hears what, once, only about the newest document of people who are still here. And the hour of the once-a-day NCR job.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const { dbMessage } = await import('../src/lib/db-message.ts');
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
// "keeper" looks after the employee cards, "viewer" (an administrator) may only read them, "worker" has a card of their own.
const keeper = await user('keeper'), viewer = await user('viewer', 'admin'), worker = await user('worker'), org = (await one('select id from organizations')).id;
await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = any($1)) and profile_id in (select id from access_profiles where code='org_admin')`, [[keeper, worker]]);
await db.query(`insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, a.id from org_members m join access_profiles a on a.org_id=m.org_id and a.code='hr_staff' where m.user_id=$1 on conflict do nothing`, [keeper]);
const day = async (n) => (await one(`select to_char(core_today() + $1::int, 'DD.MM.YYYY') d`, [n])).d;
const emp = async (last, days, o = {}) => {
  const { id } = await one(`insert into hr_employees(org_id,reg_no,first_name,last_name,start_date,end_date,user_id) values ($1,$2,'Ada',$2,'2020-01-01',core_today() + $3::int,$4) returning id`, [org, last, o.left ?? null, o.user ?? null]);
  for (const n of days) await db.query(`insert into hr_certificates(org_id,employee_id,name,issued_on,expires_on) values ($1,$2,'Crane',core_today() + $3::int - 365,core_today() + $3::int)`, [org, id, n]);
  return id;
};
const run = async () => (await one('select hr_certificate_notices() n')).n;
const heard = async (u) => (await db.query(`select title, body, link, topic from notifications where user_id=$1 and dedupe_key like 'cert:%' order by created_at desc, title`, [u])).rows;

const mine = await emp('Worker', [30], { user: worker }), late = await emp('Late', [-1]);
await emp('Renewed', [-1, 300]); await emp('Gone', [-1], { left: -5 }); await emp('Known', [10]); await emp('Older', [-3]);
await db.query(`insert into hr_certificates(org_id,employee_id,name,expires_on) values ($1,$2,'Crane',core_today() - 1),($1,$2,'Crane',null)`, [org, await emp('Open ended', [])]);

test('the employee hears about their own document, the keeper of the cards gets one line, a reader nothing', async () => {
  assert.equal(await run(), 2);
  assert.deepEqual(await heard(worker), [{ title: 'Certificate expiring: Crane', body: `Ada Worker · ${await day(30)}`, link: `/app/hr?id=${mine}`, topic: 'documents' }]);
  assert.deepEqual(await heard(keeper), [{ title: 'Employee documents: 1 expired, 1 expiring within 30 days', body: `Ada Late · Crane · ${await day(-1)} | Ada Worker · Crane · ${await day(30)}`, link: '/app/hr/centre', topic: 'documents' }]);
  assert.deepEqual(await heard(viewer), []);
  assert.equal((await as(viewer, `select has_perm(current_org(), 'hr.employees.view') v`))[0].v, true, 'though they may see the cards');
  assert.equal(await run(), 0, 'the same morning again');
});

test('after days without a run nothing is skipped, and nothing is told twice', async () => {
  await db.query(`update notifications set created_at = created_at - interval '3 days', dedupe_key = replace(dedupe_key, core_today()::text, (core_today() - 3)::text) where dedupe_key like 'cert:day:%'`);
  assert.equal(await run(), 1, 'the employee has heard it already');
  const [line] = await heard(keeper);
  assert.equal(line.title, 'Employee documents: 2 expired, 1 expiring within 30 days');
  assert.match(line.body, /^Ada Older .* \| Ada Late .* \| Ada Worker/);
});

test('who may change the cards renews them; a renewed document leaves the list and is not reported', async () => {
  const list = async (u) => (await as(u, 'select e.last_name from hr_document_watch() w join hr_employees e on e.id = w.employee_id order by 1')).map((r) => r.last_name);
  assert.deepEqual(await list(keeper), ['Known', 'Late', 'Older', 'Worker']);
  assert.equal((await as(keeper, `select hr_document_months('Crane') m`))[0].m, 12, 'the proposed end date follows what is usual');
  assert.equal((await as(keeper, `select hr_document_months('Never seen') m`))[0].m, null);
  const renew = (u, e) => as(u, `insert into hr_certificates(employee_id,name,issued_on,expires_on) values ($1,'Crane',core_today(),core_today() + 365) returning id`, [e]);
  await assert.rejects(renew(viewer, late), /row-level security/);
  await renew(keeper, late); await renew(keeper, mine);
  assert.deepEqual(await list(keeper), ['Known', 'Older']);
  await db.query(`delete from notifications where dedupe_key like 'cert:%'`);
  assert.equal(await run(), 0, 'nothing new is left');
});

test('the lines read in Turkish as well', () => {
  const had = globalThis.document;
  try {
    globalThis.document = { documentElement: { lang: 'tr' } };
    assert.equal(dbMessage('Employee documents: 2 expired, 1 expiring within 30 days'), 'Çalışan belgeleri: 2 belgenin süresi doldu, 1 belgeninki 30 gün içinde doluyor');
    assert.equal(dbMessage('Employee documents: 3 expired'), 'Çalışan belgeleri: 3 belgenin süresi doldu');
    assert.equal(dbMessage('Employee documents: 4 expiring within 30 days'), 'Çalışan belgeleri: 4 belgenin süresi 30 gün içinde doluyor');
  } finally { globalThis.document = had; }
});

test('the once-a-day NCR job runs in the hour in which late reminders and the summary go out', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const [, hour] = JSON.parse(read('vercel.json')).crons.find((c) => c.path === '/api/cron/ncr').schedule.split(' '), at = Number(hour) + 3; // Istanbul; the free plan starts a job anywhere within its hour
  const code = read('src/app/api/cron/ncr/route.ts');
  assert.ok(at >= Number(code.match(/T\.hour >= (\d+)/)[1]), 'late reminders');
  assert.equal(at, Number(code.match(/T\.hour === (\d+)/)[1]), 'daily summary');
});
