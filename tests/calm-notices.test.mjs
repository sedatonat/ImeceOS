// Calm notifications (0125): one line per topic, time per topic, a late task does not open a second notice.
import './load.mjs';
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
const u = await user('reader', 'admin'), other = await user('other');
const add = (event, key, o = {}) => db.query(`insert into notifications(user_id,event,title,dedupe_key,critical,email_wanted,push_wanted) values ($1,$2,'t',$3,$4,true,true) on conflict (dedupe_key) do nothing`, [o.user ?? u, event, key, !!o.critical]);
const T = '00000000-0000-4000-8000-000000000001', groups = async (who = u) => (await as(who, 'select * from notice_groups() order by topic')).rows;

test('0125: a task that stays late keeps one notice; a week after it was read the same line comes back', async () => {
  await add('task_overdue', `tm-over-${T}-2026-12-01`);
  await add('task_overdue', `tm-over-${T}-2026-12-02`);
  const row = () => one(`select count(*)::int n, max(times)::int times, bool_and(read_at is null) unread, bool_and(dismissed_at is null) listed from notifications where event='task_overdue'`);
  assert.deepEqual(await row(), { n: 1, times: 1, unread: true, listed: true }, 'the hourly job of the same day does not count twice');
  await db.query(`update notifications set created_at = now() - interval '1 day'`);
  await add('task_overdue', `tm-over-${T}-2026-12-03`);
  assert.deepEqual(await row(), { n: 1, times: 2, unread: true, listed: true });
  await db.query(`update notifications set last_at = now() - interval '1 day', read_at = now() - interval '2 days', dismissed_at = now()`);
  await add('task_overdue', `tm-over-${T}-2026-12-04`);
  assert.deepEqual(await row(), { n: 1, times: 3, unread: false, listed: false });
  await db.query(`update notifications set last_at = now() - interval '1 day', read_at = now() - interval '8 days'`);
  await add('task_overdue', `tm-over-${T}-2026-12-05`);
  assert.deepEqual(await row(), { n: 1, times: 4, unread: true, listed: true });
  await add('task_overdue', `tm-over-${T.replace(/1$/, '2')}-2026-12-05`);
  assert.equal((await row()).n, 2, 'another task has its own line');
});

test('0125: summary times are 08:00 the next morning and Monday 08:00, Istanbul', async () => {
  const at = async (way, now) => (await one(`select notice_hold($1,$2::timestamptz) at time zone 'Europe/Istanbul' t, to_char(notice_hold($1,$2::timestamptz) at time zone 'Europe/Istanbul','YYYY-MM-DD HH24:MI') s`, [way, now])).s;
  assert.equal(await at('daily', '2026-12-23 07:35+03'), '2026-12-23 08:00');
  assert.equal(await at('daily', '2026-12-23 09:00+03'), '2026-12-24 08:00');
  assert.equal(await at('weekly', '2026-12-23 09:00+03'), '2026-12-28 08:00');
  assert.equal(await at('weekly', '2026-12-28 07:00+03'), '2026-12-28 08:00');
  assert.equal(await at('now', '2026-12-28 07:00+03'), null);
});

test('0125: a chosen time holds the notice, off stores it as read, critical ones always come at once', async () => {
  await db.query('delete from notifications');
  await add('mention', 'm1'); await add('mention', 'm2'); await add('due', 'cert:1'); await add('mention', 'x', { user: other });
  assert.deepEqual((await groups()).map((g) => [g.topic, g.unread, g.waiting, g.timing]), [['documents', 0, 1, 'daily'], ['mention', 2, 0, 'now']]);
  assert.equal(Number((await as(u, 'select notice_count() n')).rows[0].n), 1, 'two mentions are one topic; the held one does not count');
  await as(u, `select notice_set_timing('documents','now')`);
  assert.equal(Number((await as(u, 'select notice_count() n')).rows[0].n), 2, 'choosing "now" releases what was waiting');
  await as(u, `select notice_set_timing('mention','off')`);
  await add('mention', 'm3'); await add('mention', 'm4', { critical: true });
  assert.deepEqual((await db.query(`select dedupe_key k, read_at is not null r, email_wanted e, push_wanted p from notifications where dedupe_key in ('m1','m3','m4') order by 1`)).rows,
    [{ k: 'm1', r: false, e: true, p: true }, { k: 'm3', r: true, e: false, p: false }, { k: 'm4', r: false, e: true, p: true }]);
  assert.deepEqual((await one(`select timing from notify_settings where user_id=$1`, [u])).timing, { documents: 'now', mention: 'off' });
  await assert.rejects(as(u, `select notice_set_timing('mention','sometimes')`), /unknown time/);
  assert.equal((await groups(other)).length, 1);
});

test('0125: the bell in the menu counts topics', async () => {
  const d = (await as(u, 'select shell_data() d')).rows[0].d;
  assert.equal(Number(d.counts.notif), 2);
});

test('one line per task in the list; unread when any of its notices is', async () => {
  const { foldLines } = await import('../src/lib/notice-topics.ts');
  const r = (id, subject, times, read_at) => ({ id, subject, times, read_at });
  assert.deepEqual(foldLines([r('1', 'a', 2, 'x'), r('2', null, 1, null), r('3', 'a', 1, null), r('4', null, 1, 'x')]), [r('1', 'a', 3, null), r('2', null, 1, null), r('4', null, 1, 'x')]);
});

test('every topic has its name and its explanation in both languages', async () => {
  const { readFileSync } = await import('node:fs');
  const { TR } = await import('../src/locales/tr/index.ts');
  const list = /const T: [^=]+= \{([\s\S]*?)\n\};/.exec(readFileSync(new URL('../src/lib/notice-topics.ts', import.meta.url), 'utf8'))[1];
  const texts = [...list.matchAll(/'((?:[^'\\]|\\.)+)'/g)].map((m) => m[1].replace(/\\'/g, "'"));
  assert.ok(texts.length > 60);
  assert.deepEqual(texts.filter((t) => !TR[t]), []);
});
