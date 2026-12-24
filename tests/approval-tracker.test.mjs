// Approval tracking (0131): what the sender sees, who has it, reminders, and the walls between people.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const A = await import('../src/lib/approval-tracker.ts');

const row = (o = {}) => ({ kind: 'mr', id: '1', number: 'MR-1', title: 'T', sender: 'S', mine: true, state: 'waiting', role: 'cost_control', step: 2, steps: 4, since: '2026-12-20T10:00:00Z', people: ['A', 'B'], count: 2, by: null, at: null, remark: null, link: '/', reminded: null, ...o });
test('waiting days, holders and roles without a holder', () => {
  const now = Date.parse('2026-12-24T09:00:00Z');
  assert.equal(A.waitDays('2026-12-20T10:00:00Z', now), 3);
  assert.equal(A.waitDays('2026-12-25T10:00:00Z', now), 0);
  assert.deepEqual([3, 4, 7, 8].map(A.waitTone), ['muted', 'warn', 'warn', 'danger']);
  assert.equal(A.holder(row({ count: 5 })), 'A, B and 3 more');
  assert.equal(A.holder(row({ count: 0, people: [] })), 'Nobody has this role');
  const none = row({ count: 0, people: [] });
  assert.deepEqual(A.emptyRoles([none, none, row(), { ...none, role: 'budget_owner' }, { ...none, state: 'approved' }]), [{ role: 'cost_control', n: 2 }, { role: 'budget_owner', n: 1 }]);
});

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role, first_name) values ($1,$2,'active',$3,$4) on conflict (id) do update set status='active', role=$3, first_name=$4`, [id, `${name}@example.com`, role, name]);
  return id;
}
async function as(uid, sql, params) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), ann = await user('ann'), bob = await user('bob'), cem = await user('cem'), dee = await user('dee');
const org = (await one('select id from organizations')).id;
const [{ id: p }] = await as(admin, `insert into projects(job_no,name) values ('T1','One') returning id`);
const mine = async (u, all = false) => (await as(u, 'select approval_tracker($1) r', [all]))[0].r;
// Written past the triggers of the approval screens: only the reading side is tested here.
await db.exec(`set session_replication_role = replica`);
const mr = (await one(`insert into mr(org_id,project_id,title,status,originator,division,mr_type,commodity,seq,created_at) values ($1,$2,'Cable','waiting',$3,'10','M','10',7, now()-interval '9 days') returning id`, [org, p, ann])).id;
await db.query(`insert into mr_approvals(org_id,mr_id,step,role_name,decision,decided_at,approver) values ($1,$2,0,'originator','approved',now()-interval '6 days',$3),($1,$2,1,'cost_control','waiting',null,null),($1,$2,2,'budget_owner','waiting',null,null)`, [org, mr, ann]);
await db.exec(`set session_replication_role = origin`);

test('the sender sees the step it stands at; a role without a holder is told as such', async () => {
  const [r] = await mine(ann);
  assert.ok(r.number);
  assert.deepEqual([r.kind, r.role, r.step, r.steps, r.count, r.state], ['mr', 'cost_control', 2, 3, 0, 'waiting']);
  assert.equal(A.waitDays(r.since, Date.now()), 6);
  assert.deepEqual(await mine(bob), []);
  await assert.rejects(as(ann, `select approval_remind('mr',$1)`, [mr]), /Nobody can decide/);
});

test('holders and their deputies are named; the reminder reaches each of them once a day', async () => {
  await db.query(`insert into user_roles(org_id,user_id,role_name) values ($1,$2,'cost_control')`, [org, bob]);
  await db.query(`insert into delegations(org_id,from_user,to_user,start_date,end_date) values ($1,$2,$3,core_today(),core_today()+1),($1,$2,$4,core_today()-9,core_today()-1)`, [org, bob, cem, dee]);
  assert.deepEqual((await mine(ann))[0].people, ['bob', 'cem']);
  assert.equal((await as(ann, `select approval_remind('mr',$1) n`, [mr]))[0].n, 2);
  assert.equal((await as(ann, `select approval_remind('mr',$1) n`, [mr]))[0].n, 0);
  assert.equal((await one(`select count(*)::int n from notifications where dedupe_key like 'approval-remind:%'`)).n, 2);
  assert.ok((await mine(ann))[0].reminded);
  await assert.rejects(as(bob, `select approval_remind('mr',$1)`, [mr]), /no longer waiting/);
});

test('the whole company only with the permission; leave only for those who decide on leave', async () => {
  await assert.rejects(mine(bob, true), /not authorized/);
  const emp = (await one(`insert into hr_employees(org_id,reg_no,first_name,last_name,start_date,user_id) values ($1,'1','Ann','A','2024-01-01',$2) returning id`, [org, ann])).id;
  await db.query(`insert into hr_leaves(org_id,employee_id,kind,start_date,end_date,days,status) values ($1,$2,'sick',core_today()+5,core_today()+6,2,'pending')`, [org, emp]);
  assert.deepEqual((await mine(ann)).map((r) => r.kind).sort(), ['leave', 'mr']);
  await db.query(`insert into profile_permissions(org_id,profile_id,permission) select org_id,id,'rapor.approvals.view' from access_profiles where code='standard' on conflict do nothing`);
  assert.deepEqual((await mine(dee, true)).map((r) => r.kind), ['mr']);
  assert.ok((await mine(admin, true)).some((r) => r.kind === 'mr'));
});

test('a decided record stays 30 days with who decided and why', async () => {
  await db.exec(`set session_replication_role = replica`);
  await db.query(`update mr_approvals set decision='declined', decided_at=now(), approver=$2, remarks='Too much' where mr_id=$1 and step=1`, [mr, bob]);
  await db.query(`update mr set status='declined' where id=$1`, [mr]);
  await db.exec(`set session_replication_role = origin`);
  const r = (await mine(ann)).find((x) => x.kind === 'mr');
  assert.deepEqual([r.state, r.by, r.remark], ['declined', 'bob', 'Too much']);
  assert.ok(!(await mine(dee, true)).some((x) => x.kind === 'mr'));
});
