// The one-request frame data (0104) equals the separate queries it replaces, for an admin and a plain member.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
const user = async (email, role) => {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [email]);
  await db.query(`insert into profiles(id,email,status,role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, email, role]);
  return id;
};
const as = async (uid, fn) => {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('begin; set local role authenticated;');
  try { return await fn(); } finally { await db.exec('rollback'); }
};
const admin = await user('frame-admin@example.com', 'admin');
const member = await user('frame-user@example.com', 'user');
const outsider = await user('frame-out@example.com', 'user');
const org = (await one('select id from organizations order by created_at limit 1')).id;
for (const u of [admin, member]) await db.query("insert into org_members(org_id, user_id, status, kind) values ($1,$2,'active','member') on conflict (org_id, user_id) do update set status='active', kind='member'", [org, u]);
await db.query("delete from org_members where user_id = $1", [outsider]);
await db.query("insert into notifications(user_id, title) values ($1,'a'), ($2,'b'), ($2,'c')", [admin, member]).catch(() => {});

const q = (s) => db.query(s).then((r) => r.rows);
for (const [name, uid] of [['admin', admin], ['member', member], ['user without a company', outsider]]) {
  test(`shell_data equals the separate queries: ${name}`, () => as(uid, async () => {
    const { d } = (await q('select shell_data() d'))[0];
    const n = async (from) => Number((await q(`select count(*) n from ${from}`))[0].n);
    const sort = (a) => a.map((x) => JSON.stringify(x, Object.keys(x).sort())).sort();
    const json = (from) => q(`select to_jsonb(t) j from ${from} t`).then((r) => r.map((x) => x.j));
    assert.equal(d.uid, uid);
    assert.equal(d.org_id, (await q('select current_org() o'))[0].o);
    assert.equal(d.sees_price, (await q('select can_see_price() p'))[0].p);
    assert.deepEqual(sort(d.modules), sort(await json('(select module, enabled from org_modules where org_id = current_org())')));
    assert.deepEqual(sort(d.module_perms), sort(await json('role_module_perms')));
    assert.deepEqual(sort(d.field_perms), sort(await json('role_field_perms')));
    assert.deepEqual(sort(d.user_roles), sort(await json('(select role_name, project_id from user_roles where user_id = auth.uid())')));
    assert.deepEqual([...d.my_orgs].sort(), (await q("select org_id from org_members where user_id = auth.uid() and status = 'active' and kind = 'member'")).map((r) => r.org_id).sort());
    assert.equal(d.org_admin, !!(await q('select is_org_admin(current_org()) a'))[0].a);
    assert.deepEqual(d.counts, {
      mrOpen: await n("mr where status in ('draft','waiting','approved')"), mrWaiting: await n("mr where status = 'waiting'"),
      poOpen: await n("po where status in ('draft','waiting','approved')"), rfqOpen: await n("rfq_r where status = 'open'"),
      pending: await n("profiles where status = 'pending'"), notif: await n('notifications where read_at is null'),
      dccOpen: await n('dc_mail_recipients where user_id = auth.uid() and read_at is null'), dccTasks: await n("dc_review_tasks where user_id = auth.uid() and status = 'pending'"), msg: Number((await q('select msg_unread() n'))[0].n),
      decide: Number((await q('select approval_count() n'))[0].n),
    });
  }));
}
test('signed-out visitors cannot call it', async () => {
  await db.exec('begin; set local role anon;');
  try { await assert.rejects(db.query('select shell_data()'), /permission denied/); } finally { await db.exec('rollback'); }
});

test('a busy database is asked once more before the separate reads; a missing function is not', async () => {
  const { shellData } = await import('../src/lib/shell-data.ts');
  const client = (...answers) => { const c = { calls: 0, rpc: async () => answers[c.calls++] }; return c; };
  const busy = client({ error: { code: '57014' } }, { data: { uid: 'u' } });
  assert.deepEqual(await shellData(busy), { uid: 'u' });
  await shellData(busy);
  assert.equal(busy.calls, 2);
  const missing = client({ error: { code: 'PGRST202' } });
  assert.equal(await shellData(missing), null);
  assert.equal(missing.calls, 1);
});
