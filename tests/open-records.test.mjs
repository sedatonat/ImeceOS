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

test('settings, reviews, letters, milestones and meetings ask for a permission too (0178)', async () => {
  const [{ id: project }] = await q(`insert into projects(org_id, job_no, name) values ($1, '26080', 'Third') returning id`, [org]);
  await as(worker, 'select dc_ensure_home()');
  // The settings: the everyday profile keeps them, a reader gets nothing through.
  const [{ id: firm }] = await as(worker, `insert into dc_orgs(code, name, kind) values ('ZZF', 'Sample firm', 'vendor') returning id`);
  await as(worker, `insert into dc_project_orgs(project_id, org_id) values ($1, $2)`, [project, firm]);
  await assert.rejects(as(reader, `update dc_orgs set name = 'x' where id = $1`, [firm]), refused);
  await assert.rejects(as(reader, `insert into dc_lists(list_key, code, label) values ('discipline', 'ZZ', 'x')`), refused);
  await assert.rejects(as(reader, `delete from dc_project_orgs where org_id = $1`, [firm]), refused);
  // A review: refused to a reader, open to the same person once asked in it; taking lines out stays closed.
  const [{ id: home }] = await q(`select id from dc_orgs where is_home and org_id = $1`, [org]);
  const [{ id: review }] = await q(`insert into dc_reviews(org_id, project_id, number, title, initiator_org) values ($1, $2, 'RVW-ZZ', 'Sample', $3) returning id`, [org, project, home]);
  const step = `insert into dc_review_steps(review_id, seq, name) values ('${review}', 1, 'Check') returning id`;
  await assert.rejects(as(reader, step), refused);
  const [{ id: s1 }] = await as(worker, step);
  await as(worker, `insert into dc_review_tasks(review_id, step_id, user_id) values ($1, $2, $3)`, [review, s1, reader]);
  assert.equal((await as(reader, `update dc_review_steps set name = 'Checked' where id = $1 returning id`, [s1])).length, 1);
  await assert.rejects(as(reader, `delete from dc_review_steps where id = $1`, [s1]), refused);
  // A letter: marked as read by the person himself, sent on by nobody without the right.
  const [{ id: mail }] = await q(`insert into dc_mail(org_id, project_id, number, mail_type, subject, from_org, status) select $1, $2, 'ZZ-1', code, 'Sample', $3, 'sent' from dc_mail_types limit 1 returning id`, [org, project, home]);
  await as(worker, `insert into dc_mail_recipients(mail_id, kind, user_id, org_id) values ($1, 'to', $2, $4), ($1, 'cc', $3, $4)`, [mail, reader, worker, home]);
  assert.equal((await as(reader, `update dc_mail_recipients set read_at = now() where mail_id = $1 and user_id = $2 returning id`, [mail, reader])).length, 1);
  await assert.rejects(as(reader, `update dc_mail_recipients set read_at = null where mail_id = $1 and user_id = $2`, [mail, worker]), refused);
  await assert.rejects(as(reader, `insert into dc_mail_recipients(mail_id, kind, user_id, org_id) values ($1, 'to', $2, $3)`, [mail, nobody, home]), refused);
  // Milestones and meetings.
  const [{ id: po }] = await q(`insert into po(org_id, project_id, number, title, created_by) values ($1, $2, 'PO-ZZ', 'Sample', $3) returning id`, [org, project, worker]);
  await as(worker, `insert into milestones(doc_type, doc_id, title) values ('po', $1, 'Test at the works')`, [po]);
  await assert.rejects(as(reader, `insert into milestones(doc_type, doc_id, title) values ('po', $1, 'x')`, [po]), refused);
  assert.deepEqual((await as(reader, `select core_can_write($1) as t`, [['dc_orgs', 'dc_wf_templates', 'milestones', 'vdr_items', 'tm_meetings', 'tm_items:create', 'expediting_log:create']]))[0].t, []);
  assert.equal((await as(worker, `select core_can_write($1) as t`, [['dc_orgs', 'dc_wf_templates', 'milestones', 'vdr_items', 'tm_meetings', 'tm_items:create', 'expediting_log:create']]))[0].t.length, 7);
});
