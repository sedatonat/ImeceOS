// Company messenger (0114): open department channels, private direct chats, honest author and time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
const user = async (email, role = 'user') => {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [email]);
  await db.query(`insert into profiles(id,email,status,role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, email, role]);
  return id;
};
const as = async (uid, fn) => {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('begin; set local role authenticated;');
  try { const r = await fn(); await db.exec('commit'); return r; } catch (e) { await db.exec('rollback'); throw e; }
};
const q = (sql, p) => db.query(sql, p).then((r) => r.rows);
const a = await user('chat-a@example.com', 'admin'), b = await user('chat-b@example.com'), c = await user('chat-c@example.com');
const org = (await one('select id from organizations order by created_at limit 1')).id;
for (const u of [a, b, c]) await db.query("insert into org_members(org_id, user_id, status, kind) values ($1,$2,'active','member') on conflict (org_id, user_id) do update set status='active', kind='member'", [org, u]);
const root = (await one('insert into org_units(org_id, name) values ($1, $2) returning id', [org, 'Holding'])).id;
await db.query('insert into org_units(org_id, name, parent_id) values ($1, $2, $3)', [org, 'Satın Alma', root]);

test('company and unit channels are created once and everyone can read and write them', async () => {
  await as(a, () => q('select msg_ensure_channels()'));
  await as(b, () => q('select msg_ensure_channels()'));
  const inbox = await as(b, () => q('select * from msg_inbox()'));
  assert.deepEqual(inbox.map((r) => r.code).filter(Boolean).length, 2); // general + Satın Alma (the root unit is "General")
  const gen = inbox.find((r) => r.code === 'general').id;
  await as(a, () => q("insert into msg_messages(channel_id, author_user_id, body) values ($1, $2, 'Günaydın')", [gen, a]));
  const t = await as(c, () => q('select * from msg_thread($1)', [gen]));
  assert.equal(t[0].body, 'Günaydın');
  assert.equal(t[0].mine, false);
  assert.equal(Number((await as(c, () => q('select msg_unread() n')))[0].n), 1);
});

test('a user cannot write as someone else, as an employee, or at another time', async () => {
  const gen = (await one("select id from msg_channels where code = 'general'")).id;
  await assert.rejects(as(a, () => q("insert into msg_messages(channel_id, author_user_id, body) values ($1, $2, 'x')", [gen, b])), /row-level security/);
  const r = await as(a, () => q("insert into msg_messages(channel_id, author_user_id, body, created_at) values ($1, $2, 'geçmiş', '2020-01-01') returning created_at, source", [gen, a]));
  assert.ok(new Date(r[0].created_at).getFullYear() > 2020);
  assert.equal(r[0].source, 'user');
});

test('a direct chat is seen only by its two people', async () => {
  const ch = await as(a, async () => {
    const [x] = await q("insert into msg_channels(kind, name, created_by) values ('direct', 'A · B', $1) returning id", [a]);
    await q('insert into msg_members(channel_id, user_id) values ($1, $2), ($1, $3)', [x.id, a, b]);
    await q("insert into msg_messages(channel_id, author_user_id, body) values ($1, $2, 'özel')", [x.id, a]);
    return x.id;
  });
  assert.equal((await as(b, () => q('select * from msg_thread($1)', [ch]))).length, 1);
  assert.equal((await as(c, () => q('select * from msg_thread($1)', [ch]))).length, 0);
  assert.equal((await as(c, () => q('select id from msg_channels where id = $1', [ch]))).length, 0);
  assert.equal((await as(c, () => q('select id from msg_messages where channel_id = $1', [ch]))).length, 0);
  assert.ok(!(await as(c, () => q('select id from msg_inbox()'))).some((r) => r.id === ch));
});

test('demo messages written for later in the day stay hidden until their time', async () => {
  const gen = (await one("select id from msg_channels where code = 'general'")).id;
  await db.query("select set_config('test.uid', '', false)"); // the job runs without a signed-in user
  await db.query("insert into msg_messages(org_id, channel_id, body, source, created_at) values ($1, $2, 'öğleden sonra', 'demo', now() + interval '3 hours')", [org, gen]);
  const t = await as(c, () => q('select body from msg_thread($1)', [gen]));
  assert.ok(!t.some((m) => m.body === 'öğleden sonra'));
  assert.equal((await as(c, () => q("select id from msg_messages where body = 'öğleden sonra'"))).length, 0);
});

test('card conversations list the cards a person takes part in, with unread comments', async () => {
  const mk = async (n, role = 'user') => { const { id } = (await q('insert into auth.users(email) values ($1) returning id', [`${n}@example.com`]))[0]; await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${n}@example.com`, role]); return id; };
  const adm = await mk('cardadm', 'admin'), w1 = await mk('cardw'), out = await mk('cardo');
  const [s] = await as(adm, () => q(`insert into tm_spaces(key, name) values ('CHT', 'Chat') returning id`));
  await as(adm, () => q(`insert into tm_space_members(space_id, user_id, role) values ($1,$2,'member')`, [s.id, w1]));
  const [i] = await as(adm, () => q(`insert into tm_items(space_id, type_code, title, status, assignee_id, due_date) values ($1,'TSK','Pump','TODO',$2,current_date) returning id, key`, [s.id, w1]));
  const chats = (u) => as(u, () => q('select key, unread::int n, last_body from tm_card_chats()'));
  assert.equal((await chats(w1)).length, 0);
  await as(adm, () => q('insert into tm_comments(item_id, body) values ($1, $2)', [i.id, 'Hello']));
  assert.deepEqual(await chats(w1), [{ key: i.key, n: 1, last_body: 'Hello' }]);
  assert.equal((await chats(adm))[0].n, 0);
  assert.equal((await chats(out)).length, 0);
  await as(w1, () => q(`insert into tm_comment_reads(item_id, read_at) values ($1, now() + interval '1 second')`, [i.id]));
  assert.equal((await chats(w1))[0].n, 0);
  await as(adm, () => q('insert into tm_comments(item_id, body, created_at) values ($1, $2, now() + interval \'2 seconds\')', [i.id, 'Again']));
  assert.equal(Number((await as(w1, () => q('select msg_unread() - (select count(*) from msg_messages m where m.author_user_id is distinct from auth.uid()) n')))[0].n) >= 0, true);
  await as(adm, () => q('update tm_items set confidential = true where id = $1', [i.id]));
  await assert.rejects(as(out, () => q('insert into tm_comment_reads(item_id) values ($1)', [i.id])), /row-level security/);
});
