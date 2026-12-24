// Block 1 · Security (0052): review board findings stay closed.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const { safeCell, csvEsc } = await import('../src/lib/csv.ts');
const { ncrReplyTo, parseReplyTo, replyMatches, senderAuthOk } = await import('../src/lib/inbound.ts');
const { cronAuthorized, safeEqual } = await import('../src/app/api/cron/auth.ts');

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
const admin = await user('admin', 'admin');
const prep = await user('prep');
const clerk = await user('clerk');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const memberOf = async (uid) => (await one('select id from org_members where user_id=$1 and org_id=$2', [uid, org])).id;
const deny = async (uid, perm) => as(admin, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,$3,'deny','test')`, [org, await memberOf(uid), perm]);
const hr = await user('hr5');          // created before a second organisation exists (test 4)
const worker = await user('worker5');
const p = (await as(prep, `insert into projects(job_no,name) values ('S1','Sec') returning id`)).rows[0].id;
const v = (await as(prep, `insert into vendors(name) values ('V') returning id`)).rows[0].id;
const steps = async (po) => (await db.query('select step, role_name, decision from po_approvals where po_id=$1 order by step', [po])).rows;

test('1 · the preparer cannot approve alone: chain length comes from the approval matrix', async () => {
  const po = (await as(prep, `insert into po(project_id,vendor_id,title) values ($1,$2,'self') returning id`, [p, v])).rows[0].id;
  await as(prep, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,0,'originator',$2,'approved')`, [po, prep]);
  await as(prep, `insert into po_approvals(po_id, step, role_name, decision) values ($1,1,'procurement_manager','waiting'), ($1,2,'cost_control','waiting')`, [po]);
  await as(prep, `update po set status='waiting' where id=$1`, [po]);
  // deleting waiting steps of a record in approval needs the decide right
  await deny(prep, 'procurement.po_approvals.decide');
  await assert.rejects(as(prep, `delete from po_approvals where po_id=$1 and step>0`, [po]), /with approval permission/);
  // even with the steps gone, the lone originator step does not approve
  await db.query(`delete from po_approvals where po_id=$1 and step>0`, [po]);
  await assert.rejects(as(prep, `update po set status='approved' where id=$1`, [po]), /missing: procurement_manager, cost_control/);
  // a step born approved for a role nobody holds needs the decide right (admin stands in)
  await assert.rejects(as(prep, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,1,'procurement_manager',$2,'approved')`, [po, prep]), /not authorised/);
  await as(admin, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,1,'procurement_manager',$2,'approved'), ($1,2,'cost_control',$2,'approved')`, [po, admin]);
  await as(admin, `update po set status='approved' where id=$1`, [po]);
  assert.equal((await one('select status from po where id=$1', [po])).status, 'approved');
  // back from approved: to waiting resets the decisions, to draft removes the chain
  await as(admin, `update po set status='waiting' where id=$1`, [po]);
  assert.deepEqual((await steps(po)).map((s) => s.decision), ['approved', 'waiting', 'waiting']);
  await assert.rejects(as(admin, `update po set status='approved' where id=$1`, [po]), /missing/);
  await as(admin, `update po set status='draft' where id=$1`, [po]);
  assert.equal((await steps(po)).length, 0);
  // draft → approved with only the preparer's step is refused while the matrix asks for roles
  await as(prep, `insert into po_approvals(po_id, step, role_name, approver, decision) values ($1,0,'originator',$2,'approved')`, [po, prep]);
  await assert.rejects(as(prep, `update po set status='approved' where id=$1`, [po]), /before the approval steps are complete/);
  // in draft the preparer may clear the steps again
  await as(prep, `delete from po_approvals where po_id=$1`, [po]);
  // a record cannot be born approved
  await assert.rejects(as(prep, `insert into po(project_id,vendor_id,title,status) values ($1,$2,'born','approved')`, [p, v]), /cannot be created as/);
  await assert.rejects(as(prep, `insert into mr(originator,project_id,title,status) values ($2,$1,'born','approved')`, [p, prep]), /cannot be created as/);
});

test('1 · the amount threshold of the matrix is computed on the server', async () => {
  const po = (await as(admin, `insert into po(project_id,vendor_id,title,currency) values ($1,$2,'big','TRY') returning id`, [p, v])).rows[0].id;
  assert.deepEqual((await one(`select approval_required_roles('po', $1) r`, [po])).r, ['procurement_manager', 'cost_control']);
  await as(admin, `insert into po_lines(po_id, item_no, description, qty, unit_price, vat_pct) values ($1,1,'steel',1,100000,20)`, [po]);
  assert.deepEqual((await one(`select approval_required_roles('po', $1) r`, [po])).r, ['procurement_manager', 'cost_control', 'project_manager']);
});

test('2 · a goods receipt cannot be set to approved directly', async () => {
  const wh = (await as(admin, `insert into warehouses(code,name) values ('W9','Sec') returning id`)).rows[0].id;
  const doc = (await as(clerk, `insert into stock_docs(doc_type, number, warehouse_id, project_id) values ('receipt','R-S1',$1,$2) returning id`, [wh, p])).rows[0].id;
  await assert.rejects(as(clerk, `update stock_docs set status='approved' where id=$1`, [doc]), /before the approval steps are complete/);
  await assert.rejects(as(clerk, `insert into stock_docs(doc_type, number, warehouse_id, project_id, status) values ('receipt','R-S2',$1,$2,'approved')`, [wh, p]), /cannot be created as/);
  // through the chain it works
  await as(clerk, `insert into stock_doc_approvals(doc_id, step, role_name, approver, decision) values ($1,0,'originator',$2,'approved')`, [doc, clerk]);
  await as(clerk, `update stock_docs set status='waiting' where id=$1`, [doc]);
  await assert.rejects(as(clerk, `update stock_docs set status='approved' where id=$1`, [doc]), /missing: warehouse_manager, buyer, qc_manager/);
  await as(admin, `insert into stock_doc_approvals(doc_id, step, role_name, approver, decision) values ($1,1,'warehouse_manager',$2,'approved'), ($1,2,'buyer',$2,'approved'), ($1,3,'qc_manager',$2,'approved')`, [doc, admin]);
  await as(clerk, `update stock_docs set status='approved' where id=$1`, [doc]);
  assert.equal((await one('select status from stock_docs where id=$1', [doc])).status, 'approved');
});

test('3 · lines of an order in approval or approved are locked until a revision', async () => {
  const po = (await as(admin, `insert into po(project_id,vendor_id,title) values ($1,$2,'locked') returning id`, [p, v])).rows[0].id;
  const line = (await as(admin, `insert into po_lines(po_id, item_no, description, qty, unit_price) values ($1,1,'a',1,10) returning id`, [po])).rows[0].id;
  for (const st of ['waiting', 'approved']) {
    await db.query(`update po set status=$2 where id=$1`, [po, st]);
    await assert.rejects(as(admin, `insert into po_lines(po_id, item_no, description, qty, unit_price) values ($1,2,'b',1,10)`, [po]), /open a revision/);
    await assert.rejects(as(admin, `update po_lines set unit_price=1 where id=$1`, [line]), /open a revision/);
    await assert.rejects(as(admin, `update po_lines set deleted=true where id=$1`, [line]), /open a revision/);
    await assert.rejects(as(admin, `delete from po_lines where id=$1`, [line]), /open a revision/);
  }
  // revision: back to draft with rev + 1, then lines change again
  await as(admin, `update po set status='draft', rev=rev+1 where id=$1`, [po]);
  await as(admin, `update po_lines set unit_price=12 where id=$1`, [line]);
  assert.equal(Number((await one('select unit_price from po_lines where id=$1', [line])).unit_price), 12);
});

test('4 · counters belong to the organisation and MR / PO numbers come from a locked counter', async () => {
  const a1 = (await as(admin, `select eq_next('ERH') n`)).rows[0].n;
  const a2 = (await as(admin, `select eq_next('ERH') n`)).rows[0].n;
  assert.equal(a1, 'ERH-000001');
  assert.equal(a2, 'ERH-000002');
  const other = await user('other');
  const org2 = (await as(admin, `select create_organization('Second', $1) id`, [other])).rows[0].id;
  await db.query(`insert into user_active_org(user_id, org_id) values ($1,$2) on conflict (user_id) do update set org_id=$2`, [other, org2]);
  assert.equal((await as(other, `select eq_next('ERH') n`)).rows[0].n, 'ERH-000001');
  assert.equal((await as(other, `select qc_next('WIR') n`)).rows[0].n, 'WIR-000001');
  assert.equal((await as(admin, `select qc_next('WIR') n`)).rows[0].n, 'WIR-000001');
  assert.equal((await as(admin, `select qc_next('WIR') n`)).rows[0].n, 'WIR-000002');
  // the same number may live in two organisations, not twice in one
  const u = await one(`select pg_get_constraintdef(oid) d from pg_constraint where conname='eq_requests_org_number_key'`);
  assert.equal(u.d, 'UNIQUE (org_id, number)');
  // nobody writes the counter or calls the raw counter directly
  await assert.rejects(as(admin, `select next_doc_no($1, 'x')`, [org]), /permission denied/);
  await assert.rejects(as(admin, `update doc_counters set last = 0`), /permission denied/);
  assert.equal((await as(admin, `select * from doc_counters`)).rows.length, 0);
  // MR: numbers in a row; an older number written by hand is respected
  const mr = async (t) => (await as(admin, `insert into mr(originator,project_id,title) values ($2,$1,$3) returning seq`, [p, admin, t])).rows[0].seq;
  const s1 = await mr('m1'), s2 = await mr('m2');
  assert.equal(s2, s1 + 1);
  const { division, mr_type, commodity } = await one(`select division, mr_type, commodity from mr where title='m1'`);
  await db.query(`insert into mr(originator,project_id,title,seq,division,mr_type,commodity) values ($2,$1,'legacy',$3,$4,$5,$6)`, [p, admin, s2 + 10, division, mr_type, commodity]);
  assert.equal(await mr('m3'), s2 + 11);
  // PO
  const po = async (t) => (await as(admin, `insert into po(project_id,vendor_id,title) values ($1,$2,$3) returning seq, number`, [p, v, t])).rows[0];
  const o1 = await po('n1'), o2 = await po('n2');
  assert.equal(o2.seq, o1.seq + 1);
  assert.notEqual(o1.number, o2.number);
});

test('5 · leave: the approver changes only status and note; the employee cancels own pending leave', async () => {
  const give = async (uid, code) => as(admin, `insert into member_profiles(org_id,member_id,profile_id)
    select $1, m.id, p.id from org_members m, access_profiles p where m.org_id=$1 and m.user_id=$2 and p.org_id=$1 and p.code=$3`, [org, uid, code]);
  await give(hr, 'hr_staff');
  const emp = (await as(hr, `insert into hr_employees(reg_no,first_name,last_name,start_date,user_id) values ('51','Ali','Veli','2026-01-05',$1) returning id`, [worker])).rows[0].id;
  const ask = async (d) => (await as(worker, `insert into hr_leaves(employee_id,start_date,end_date,days) values ($1,$2,$2,1) returning id`, [emp, d])).rows[0].id;
  const l1 = await ask('2026-12-14');
  for (const set of [`days=5`, `start_date='2026-12-01'`, `end_date='2026-12-30'`, `employee_id=employee_id, note='changed'`, `kind='unpaid'`])
    await assert.rejects(as(hr, `update hr_leaves set ${set} where id=$1`, [l1]), /cannot be changed|does not change|cannot be edited/i, set);
  await assert.rejects(as(hr, `update hr_leaves set status='approved', decided_by=$2 where id=$1`, [l1, admin]), /recorded as themselves/);
  await as(hr, `update hr_leaves set status='approved', decision_note='ok' where id=$1`, [l1]);
  const r = await one('select status, decided_by, decision_note, days from hr_leaves where id=$1', [l1]);
  assert.deepEqual([r.status, r.decided_by, r.decision_note, Number(r.days)], ['approved', hr, 'ok', 1]);
  // own cancel: only while pending, only one's own
  const l2 = await ask('2026-12-21');
  assert.equal((await as(worker, `update hr_leaves set status='cancelled' where id=$1`, [l2])).affectedRows, 0);
  await assert.rejects(as(hr, `select hr_cancel_leave($1)`, [l2]), /not found/);
  await as(worker, `select hr_cancel_leave($1)`, [l2]);
  assert.equal((await one('select status from hr_leaves where id=$1', [l2])).status, 'cancelled');
  await assert.rejects(as(worker, `select hr_cancel_leave($1)`, [l1]), /Only leave awaiting approval/);
});

test('10 · a push subscription cannot be taken over with only its address', async () => {
  const a = await user('pusha'), b = await user('pushb');
  await as(a, `insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1,'https://push.example/1','KEY-A','AUTH-A')`, [a]);
  const upsert = (uid, k, s) => db.query(`insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1,'https://push.example/1',$2,$3)
    on conflict (endpoint) do update set user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth`, [uid, k, s]);
  await assert.rejects(upsert(b, 'KEY-X', 'AUTH-X'), /belongs to another account/);   // even with the service role
  assert.equal((await one(`select user_id from push_subscriptions where endpoint='https://push.example/1'`)).user_id, a);
  await upsert(b, 'KEY-A', 'AUTH-A');                                           // same browser, new account
  assert.equal((await one(`select user_id from push_subscriptions where endpoint='https://push.example/1'`)).user_id, b);
});

test('11 · audit entries cannot be forged, changed or deleted', async () => {
  // 0059: app users cannot insert at all; the only way in is audit_write(), which stamps who, when and where.
  await assert.rejects(as(prep, `insert into audit_log(actor, actor_email, action, target, at) values ($1,'boss@example.com','fake','x','2000-01-01')`, [admin]), /permission denied/);
  await assert.rejects(as(admin, `update audit_log set action='x'`), /permission denied/);
  await assert.rejects(as(admin, `delete from audit_log`), /permission denied/);
  await as(prep, `select audit_write('via_rpc', 'T-1', '{"a":1}')`);
  const w = await one(`select actor, actor_email, org_id, at from audit_log where action='via_rpc'`);
  assert.deepEqual([w.actor, w.actor_email, w.org_id], [prep, 'prep@example.com', org]);
  assert.ok(new Date(w.at).getFullYear() > 2000);
});

test('7 · CSV cells that start a formula stay text', () => {
  assert.equal(safeCell('=HYPERLINK("http://x","y")'), `'=HYPERLINK("http://x","y")`);
  for (const s of ['+cmd', '-2+3', '@SUM(A1)', '\tx']) assert.equal(safeCell(s)[0], "'", s);
  for (const s of ['-12,5', '+90', '1.234,56', 'Rebar']) assert.equal(safeCell(s), s);
  assert.equal(csvEsc('=1+1'), `'=1+1`);
  assert.equal(csvEsc(-3.5), '-3,5');
});

test('6 · the e-mail reply address is bound to the NCR and its recipient; only INBOUND_SECRET signs', () => {
  const ncr = '11111111-2222-3333-4444-555555555555', u1 = 'aaaaaaaa-0000-0000-0000-000000000001', u2 = 'aaaaaaaa-0000-0000-0000-000000000002';
  process.env.INBOUND_EMAIL_DOMAIN = 'in.example.com';
  delete process.env.INBOUND_SECRET;
  process.env.CRON_SECRET = 'cron';
  assert.equal(ncrReplyTo(ncr, u1), undefined, 'no fallback to CRON_SECRET');
  process.env.INBOUND_SECRET = 's3cret';
  assert.equal(ncrReplyTo(ncr), undefined, 'recipient required');
  const addr = ncrReplyTo(ncr, u1);
  const [c] = parseReplyTo([`NCR <${addr}>`]);
  assert.equal(c.ncrId, ncr);
  assert.equal(replyMatches(c, u1), true);
  assert.equal(replyMatches(c, u2), false, 'a forged From of another user does not match');
  assert.equal(parseReplyTo([addr.replace('in.example.com', 'evil.com')]).length, 0);
  assert.equal(senderAuthOk({}), null);
  assert.equal(senderAuthOk({ headers: { 'Authentication-Results': 'mx; spf=fail; dkim=fail' } }), false);
  assert.equal(senderAuthOk({ headers: [{ name: 'authentication-results', value: 'mx; spf=pass; dkim=pass; dmarc=pass' }] }), true);
  assert.equal(senderAuthOk({ spf: 'pass', dmarc: 'fail' }), false);
});

test('8 · the cron key is accepted only in the Authorization header', () => {
  process.env.CRON_SECRET = 'cron-key';
  assert.equal(cronAuthorized(new Request('https://x/api/cron/ncr?key=cron-key')), false);
  assert.equal(cronAuthorized(new Request('https://x/api/cron/ncr', { headers: { authorization: 'Bearer cron-key' } })), true);
  assert.equal(cronAuthorized(new Request('https://x/api/cron/ncr', { headers: { authorization: 'Bearer cron-ke' } })), false);
  assert.equal(safeEqual('a', 'ab'), false);
});

test('no refusal in the database depends on a comparison with an empty person column', async () => {
  // "if not (has_right or owner = auth.uid()) then raise" does not raise when owner is empty: write `is not distinct from`, or put coalesce(…, false) around it.
  const { rows } = await db.query(`select p.proname as name, p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang where n.nspname = 'public' and l.lanname = 'plpgsql'`), bad = [];
  const inside = (text, from) => { let depth = 1, i = from; while (i < text.length && depth) { depth += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0; i++; } return text.slice(from, i - 1); };
  for (const f of rows) {
    const src = f.src.replace(/--[^\n]*/g, '').replace(/auth\.uid\(\)/g, 'ME').replace(/coalesce\(ME in \([^()]*\), false\)/g, 'FINE'), names = ['ME', ...[...src.matchAll(/(\w+)\s+uuid\s*:=\s*ME\b/g)].map((m) => m[1])].join('|');
    for (const m of src.matchAll(/\b(?:els)?if\b((?:(?!\bthen\b)[\s\S])*?)\bthen\b\s*raise exception/gi)) {
      const c = m[1].slice(m[1].lastIndexOf(';') + 1);
      for (const x of c.matchAll(/\bnot\s*\(/gi)) if (new RegExp(`\\b(?:${names})\\s*(?:=|in\\b)|=\\s*(?:${names})\\b`).test(inside(c, x.index + x[0].length))) bad.push(`${f.name}: ${c.trim().replace(/\s+/g, ' ').slice(0, 160)}`);
    }
  }
  assert.deepEqual(bad, []);
});
