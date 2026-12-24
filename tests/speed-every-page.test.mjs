// 0145 and 0153 made the sums that run on every page cheaper; what people see must not change.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';
import { freshDb } from './db.mjs';

const id = (n) => `00000000-0000-4000-8000-0000000000${n}`;
const people = { admin: id('01'), member: id('02'), viewer: id('03'), other: id('04'), nobody: id('05') };

async function setup(db) {
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  const org = (await q('select id from organizations order by created_at limit 1'))[0].id, second = id('f1');
  await db.exec('set session_replication_role = replica'); // rows only, without the workflow triggers
  await q("insert into organizations(id, name, status) values ($1, 'Second', 'active')", [second]);
  for (const [k, u] of Object.entries(people)) {
    await q('insert into auth.users(id, email) values ($1,$2)', [u, `${k}@example.com`]);
    await q(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status = 'active', role = $3`, [u, `${k}@example.com`, k === 'admin' ? 'admin' : 'user']);
    await q('delete from org_members where user_id = $1', [u]);
    if (k !== 'nobody') await q("insert into org_members(org_id, user_id, status, kind) values ($1,$2,'active','member')", [k === 'other' ? second : org, u]);
  }
  // six cards of the member, spoken on in turn; one is put away, two are confidential: the viewer owns one and only wrote on the other
  await q("insert into tm_spaces(id, org_id, key, name) values ($1,$2,'SPD','Speed')", [id('a0'), org]);
  await q("insert into tm_space_members(space_id, user_id, role, org_id) values ($1,$2,'member',$3)", [id('a0'), people.member, org]);
  for (let n = 1; n <= 6; n++) {
    await q(`insert into tm_items(id, org_id, space_id, seq, key, type_code, title, status, assignee_id, confidential, archived_at) values ($1,$2,$3,$4,$5,'TSK',$6,'TODO',$7,$8,$9)`,
      [id(`b${n}`), org, id('a0'), n, `SPD-${n}`, `Card ${n}`, n === 5 ? people.viewer : people.member, n === 3 || n === 5, n === 6 ? '2026-01-01' : null]);
    for (const [who, min] of [[people.admin, n * 10], [people.member, n * 10 + (n % 2 ? 5 : -5)]]) {
      await q(`insert into tm_comments(org_id, item_id, author_id, body, created_at) values ($1,$2,$3,$4, date_trunc('hour', now()) - make_interval(mins => $5))`, [org, id(`b${n}`), who, `${n}/${min}`, min]);
    }
  }
  await q("insert into tm_comments(org_id, item_id, author_id, body, created_at) values ($1,$2,$3,'Seen', now() - interval '3 hours')", [org, id('b3'), people.viewer]);
  await q("insert into tm_comment_reads(org_id, item_id, user_id, read_at) values ($1,$2,$3, now())", [org, id('b2'), people.member]);
  // channels: everybody's, a direct chat of two, one that its maker alone is in, and the other company's; the member read the first an hour ago
  for (const [n, o, kind, by, members] of [[1, org, 'group', null, []], [2, org, 'direct', people.admin, [people.admin, people.member]], [3, org, 'direct', people.viewer, []], [4, second, 'group', null, []]]) {
    await q('insert into msg_channels(id, org_id, kind, name, created_by) values ($1,$2,$3,$4,$5)', [id(`e${n}`), o, kind, `Channel ${n}`, by]);
    for (const u of members) await q('insert into msg_members(org_id, channel_id, user_id) values ($1,$2,$3)', [o, id(`e${n}`), u]);
    for (const [who, at] of [[people.admin, '-3 hours'], [people.admin, '-20 minutes'], [people.member, '-10 minutes'], [null, '-5 minutes'], [null, '4 hours'], [people.admin, '-5 days']]) await q("insert into msg_messages(org_id, channel_id, author_user_id, body, created_at) values ($1,$2,$3,'Hello', now() + $4::interval)", [o, id(`e${n}`), who, at]);
  }
  await q("insert into msg_reads(org_id, channel_id, user_id, read_at) values ($1,$2,$3, now() - interval '1 hour')", [org, id('e1'), people.member]);
  for (const [n, day, own] of [[1, -3, people.member], [2, 20, null], [3, 40, null], [4, -9, null]]) {
    await q("insert into hr_employees(id, org_id, reg_no, first_name, last_name, start_date, user_id) values ($1,$2,$3,'P',$3,'2025-01-01',$4)", [id(`c${n}`), org, `R${n}`, own]);
    await q("insert into hr_certificates(id, org_id, employee_id, name, issued_on, expires_on) values ($1,$2,$3,'Crane','2025-01-01', current_date + $4::int)", [id(`d${n}`), org, id(`c${n}`), day]);
  }
  await db.exec('set session_replication_role = origin');
}

async function seen(db) {
  const out = {};
  for (const [k, u] of Object.entries(people)) {
    await db.query("select set_config('test.uid', $1, false)", [u]);
    await db.exec('begin; set local role authenticated;');
    const q = async (sql) => (await db.query(sql)).rows;
    out[k] = {
      names: (await q('select id from profiles order by id')).map((r) => r.id),
      chats: await q('select key, last_body, unread::int n from tm_card_chats(30)'),
      two: (await q('select key from tm_card_chats(2)')).map((r) => r.key),
      unread: Number((await q('select msg_unread() n'))[0].n),
    };
    await db.exec('rollback');
  }
  out.made = (await db.query('select hr_certificate_notices() n')).rows[0].n;
  out.again = (await db.query('select hr_certificate_notices() n')).rows[0].n;
  out.notices = (await db.query("select user_id, title, body, link, dedupe_key from notifications where dedupe_key like 'cert:%' order by dedupe_key")).rows;
  return out;
}

test('names, card chats, unread messages and certificate notices are the same as before 0145', async () => {
  const [before, after] = await Promise.all([freshDb({ upTo: '0144' }), freshDb()]);
  await Promise.all([setup(before), setup(after)]);
  const [a, b] = await Promise.all([seen(before), seen(after)]);
  assert.deepEqual(b, a);
  assert.deepEqual(b.member.names, [people.admin, people.member, people.viewer]);
  assert.deepEqual(b.other.names, [people.other]);
  assert.deepEqual(b.nobody.names, [people.nobody]);
  assert.deepEqual(b.member.chats.map((c) => c.key).sort(), ['SPD-1', 'SPD-2', 'SPD-3', 'SPD-4', 'SPD-5'], 'the archived card stays out');
  assert.deepEqual(b.viewer.chats.map((c) => c.key), ['SPD-5'], 'writing on a card is not enough when it became confidential');
  const cards = (k) => b[k].chats.reduce((n, c) => n + c.n, 0);
  assert.equal(b.member.unread - cards('member'), 5, 'two in the channel read an hour ago, three in the direct chat; not their own, not the one for later');
  assert.equal(b.viewer.unread - cards('viewer'), 8, 'four in the open channel, four in the chat they opened themselves');
  assert.equal(b.nobody.unread, 0);
  assert.equal(b.member.two.length, 2);
  assert.deepEqual(b.member.two, b.member.chats.slice(0, 2).map((c) => c.key), 'a short list holds the newest');
  assert.equal(b.other.chats.length, 0);
  assert.ok(b.made >= 2 && b.again === 0);
  assert.ok(b.notices.some((n) => n.user_id === people.member), 'the owner of the certificate is told too');
});
