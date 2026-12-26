// 0175: a record that every active person could change asks for a permission of the work it belongs to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const q = async (sql, p) => (await db.query(sql, p)).rows;
const org = (await q('select id from organizations order by created_at limit 1'))[0].id;
async function user(name, profile, role = 'user') {
  const [{ id }] = await q('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await q(`insert into profiles(id, email, status, role, first_name) values ($1,$2,'active',$4,$3) on conflict (id) do update set status = 'active', role = $4`, [id, `${name}@example.com`, name, role]);
  await q(`insert into org_members(org_id, user_id, status, kind) select $1,$2,'active','member' where not exists (select 1 from org_members where org_id = $1 and user_id = $2)`, [org, id]);
  if (role === 'admin') return id;
  await q('delete from member_profiles where member_id = (select id from org_members where org_id = $1 and user_id = $2)', [org, id]);
  if (profile) await q(`insert into member_profiles(org_id, member_id, profile_id) select $1, m.id, a.id from org_members m, access_profiles a where m.org_id = $1 and m.user_id = $2 and a.org_id = $1 and a.code = $3`, [org, id, profile]);
  return id;
}
async function as(uid, sql, params) {
  await q(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return await q(sql, params); } finally { await db.exec('reset role'); await q(`select set_config('test.uid', '', false)`); }
}
await user('boss', null, 'admin');
const worker = await user('worker', 'standard'), reader = await user('reader', 'management'), nobody = await user('nobody');
const refused = /You are not authorised/;

test('no table can be written by every active person, except those named here', async () => {
  // Written by anybody on purpose, or narrowed by rules of their own: requests to the makers of the program, notices to a colleague, task spaces, rows of a bulk update.
  const open = ['bulk_update_rows', 'feedback', 'notifications', 'tm_spaces'];
  const rows = await q(`select c.relname as t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
    and exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polpermissive and p.polcmd <> 'r' and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), pg_get_expr(p.polqual, p.polrelid)) in ('( SELECT is_active() AS is_active)', 'is_active()', 'true'))
    and not exists (select 1 from pg_policy p where p.polrelid = c.oid and not p.polpermissive and p.polname not in ('org_wall','ext_wall') and p.polcmd <> 'r' and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), pg_get_expr(p.polqual, p.polrelid)) !~ 'read_only|current_org\\(\\) AS')
    and not exists (select 1 from pg_trigger g join pg_proc f on f.oid = g.tgfoid where g.tgrelid = c.oid and not g.tgisinternal and f.prosrc ~ '(has_perm|core_may|is_org_admin|can_|is_admin)') order by 1`);
  assert.deepEqual(rows.map((r) => r.t), open, 'a new table needs core_setup_table, or a line in core_check_any (0175)');
});

test('the everyday profile keeps its work, a reader and a person without a profile can only read', async () => {
  const [{ id: project }] = await q(`insert into projects(org_id, job_no, name) values ($1, '26077', 'Sample') returning id`, [org]);
  const [{ id: event }] = await as(worker, `insert into fin_change_events(project_id, number, title) values ($1, 'CE-1', 'Sample change') returning id`, [project]);
  await as(worker, `insert into fin_change_event_lines(event_id, wps_code, description, rom_cost) values ($1, 'A.1', 'Sample line', 10)`, [event]);
  await as(worker, `insert into units(org_id, code, name) values ($1, 'ZZU', 'Sample unit')`, [org]);
  for (const u of [reader, nobody]) {
    for (const sql of [`update fin_change_events set title = 'x' where id = '${event}'`, `update fin_change_event_lines set rom_cost = 1 where event_id = '${event}'`, `delete from units where code = 'ZZU'`]) {
      // Refused outright, or not one row is touched because the reader does not even see it.
      const r = await as(u, `${sql} returning 1`).then((rows) => (rows.length ? 'written' : 'untouched'), (e) => (refused.test(e.message) ? 'refused' : e.message));
      assert.notEqual(r, 'written', sql);
      assert.ok(['refused', 'untouched'].includes(r), r);
    }
  }
  assert.equal((await as(reader, `select title from fin_change_events where id = $1`, [event]))[0].title, 'Sample change');
});

test('a right given in one project works on the lines of that project only', async () => {
  const [a, b] = await q(`insert into projects(org_id, job_no, name) values ($1, '26078', 'One'), ($1, '26079', 'Two') returning id`, [org]);
  const chief = await user('chief');
  await q(`insert into member_profiles(org_id, member_id, profile_id, project_id) select $1, m.id, p.id, $3 from org_members m, access_profiles p where m.org_id = $1 and m.user_id = $2 and p.org_id = $1 and p.code = 'standard'`, [org, chief, a.id]);
  const events = await q(`insert into fin_change_events(org_id, project_id, number, title) values ($1, $2, 'CE-2', 'A'), ($1, $3, 'CE-3', 'B') returning id`, [org, a.id, b.id]);
  await as(chief, `insert into fin_change_event_lines(event_id, wps_code, description, rom_cost) values ($1, 'A.1', 'x', 1)`, [events[0].id]);
  await assert.rejects(as(chief, `insert into fin_change_event_lines(event_id, wps_code, description, rom_cost) values ($1, 'A.1', 'x', 1)`, [events[1].id]), refused);
});

test('the log of lines is written by the program, a comment is changed by its writer', async () => {
  await assert.rejects(as(worker, `insert into line_history(doc_type, op) values ('mr', 'insert')`), refused);
  const [{ id: idea }] = await as(worker, `insert into feedback(module, kind, title) values ('core', 'idea', 'Sample') returning id`);
  await as(worker, `insert into feedback_comments(feedback_id, body) values ($1, 'mine')`, [idea]);
  await assert.rejects(as(reader, `update feedback_comments set body = 'x' where feedback_id = $1`, [idea]), refused);
  await as(reader, `insert into feedback_comments(feedback_id, body) values ($1, 'my own')`, [idea]);
});

test('a screen can ask beforehand what the person may write (0176)', async () => {
  const tables = ['fin_change_events', 'units', 'line_history', 'feedback_comments', 'vendors'];
  const ask = async (u) => (await as(u, 'select core_can_write($1) as t', [tables]))[0].t.sort();
  // A comment of one's own is open to everybody. The log is written by the program only. Vendors have the older guard, read since 0177.
  assert.deepEqual(await ask(worker), ['feedback_comments', 'fin_change_events', 'units', 'vendors']);
  assert.deepEqual(await ask(reader), ['feedback_comments']);
  const [{ id: project }] = await q(`select project_id as id from member_profiles where project_id is not null limit 1`);
  const chief = (await q(`select m.user_id as id from member_profiles p join org_members m on m.id = p.member_id where p.project_id = $1 limit 1`, [project]))[0].id;
  assert.ok((await ask(chief)).includes('fin_change_events'), 'a right in one project is enough to show the button');
});

test('the older guards answer the same question (0177)', async () => {
  const items = ['fin_direct_costs', 'mr:create', 'procurement.ba.create', 'shipments:create', '@org_admin', '@equipment', '@quality', 'vendors'];
  const ask = async (u) => (await as(u, 'select core_can_write($1) as t', [items]))[0].t.sort();
  assert.deepEqual(await ask(reader), []);
  const own = await ask(worker);
  for (const x of ['fin_direct_costs', 'mr:create', 'shipments:create', 'vendors']) assert.ok(own.includes(x), x);
  for (const x of ['@org_admin', '@equipment', '@quality']) assert.ok(!own.includes(x), x);
});
