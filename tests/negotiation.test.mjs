// Change negotiation (0133): where the talks stand, offers, the hold, the agreement per line and what is left for later.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const N = await import('../src/lib/negotiation.ts');

test('standing: the request opens the talks, the gap and the turn follow the last offers', () => {
  const r = (round_no, side, amount, offered_on, valid_until = null) => ({ id: String(round_no), round_no, side, amount, offered_on, valid_until, schedule_days: null, note: null });
  const s0 = N.standing('cco', 100, '2026-12-01T10:00:00Z', [], '2026-12-11');
  assert.deepEqual([s0.us, s0.them, s0.gap, s0.turn, s0.waiting, s0.expired], [null, 100, null, 'us', 10, false]);
  const s = N.standing('pco', 100, '2026-12-01', [r(2, 'us', 90, '2026-12-05', '2026-12-09'), r(1, 'them', 60, '2026-12-03')], '2026-12-10');
  assert.deepEqual([s.us, s.them, s.gap, s.turn, s.waiting, s.expired], [90, 60, 30, 'them', 5, true]);
});
test('settleSum: agreed, later, unreadable amounts and nothing accepted', () => {
  const L = [{ id: 'a', asked: 100, now: 100 }, { id: 'b', asked: 50, now: 40 }, { id: 'c', asked: -10, now: -10 }];
  assert.deepEqual(N.settleSum(L, { a: { decision: 'accept', amount: 80 }, b: { decision: 'later', amount: null }, c: { decision: 'accept', amount: -10 } }), { asked: 140, agreed: 70, later: 40, bad: false, none: false });
  assert.equal(N.settleSum(L, { a: { decision: 'accept', amount: NaN }, b: { decision: 'reject', amount: null }, c: { decision: 'reject', amount: null } }).bad, true);
  assert.equal(N.settleSum(L, Object.fromEntries(L.map((l) => [l.id, { decision: 'reject', amount: null }]))).none, true);
});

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
const admin = await user('admin', 'admin'), ann = await user('ann'), bob = await user('bob');
const org = (await one('select id from organizations')).id;
const [{ id: prj }] = await as(admin, `insert into projects(job_no,name) values ('N1','One') returning id`), [{ id: ven }] = await as(admin, `insert into vendors(name) values ('Sub') returning id`);
await db.exec('set session_replication_role = replica');
const po = (await one(`insert into po(org_id,project_id,vendor_id,number,title,status,po_type,created_by) values ($1,$2,$3,'SC-1','Works','approved','SC',$4) returning id`, [org, prj, ven, admin])).id;
await db.exec('set session_replication_role = origin');
await db.query(`insert into profile_permissions(org_id,profile_id,permission) select org_id,id,'maliyet.change_negotiation.change' from access_profiles where code in ('standard','org_admin') on conflict do nothing`);
const [{ id: con }] = await as(admin, `insert into fin_prime_contracts(project_id,number,title) values ($1,'K1','Main') returning id`, [prj]);
const [{ id: cco }] = await as(ann, `insert into fin_commitment_cos(project_id,po_id,number,title,status) values ($1,$2,'CCO-X','Extra','pending') returning id`, [prj, po]);
const ls = (await as(ann, `insert into fin_commitment_co_lines(co_id,wps_code,description,amount) values ($1,'A','a',100),($1,'B','b',50),($1,'C','c',30) returning id`, [cco])).map((r) => r.id);
const settle = (who, side, id, lines) => as(who, 'select fin_co_settle($1,$2,$3) as r', [side, id, JSON.stringify(lines)]).then((r) => r[0].r);

test('offers: numbered by the database, not rewritten, removed only by the one who entered them', async () => {
  const add = (who, side, amount) => as(who, `insert into fin_co_rounds(commitment_co_id,round_no,side,amount) values ($1,99,$2,$3) returning id, round_no, org_id`, [cco, side, amount]);
  const [a] = await add(ann, 'us', 120), [b] = await add(bob, 'them', 160);
  assert.deepEqual([a.round_no, b.round_no, a.org_id], [1, 2, org]);
  await assert.rejects(as(ann, 'update fin_co_rounds set amount=1 where id=$1', [a.id]), /permission denied/);
  assert.equal((await as(ann, 'delete from fin_co_rounds where id=$1 returning id', [b.id])).length, 0);
  assert.equal((await as(bob, 'delete from fin_co_rounds where id=$1 returning id', [b.id])).length, 1);
});

test('a change on hold cannot be approved until the hold is lifted', async () => {
  await as(ann, `update fin_commitment_cos set hold_condition='Drawing is approved', hold_until=current_date+5 where id=$1`, [cco]);
  assert.ok((await one('select hold_since from fin_commitment_cos where id=$1', [cco])).hold_since);
  await assert.rejects(as(admin, `update fin_commitment_cos set status='approved' where id=$1`, [cco]), /on hold/);
  await as(ann, 'update fin_commitment_cos set hold_condition=null where id=$1', [cco]);
  assert.deepEqual(await one('select hold_until, hold_since from fin_commitment_cos where id=$1', [cco]), { hold_until: null, hold_since: null });
});

test('agreement: every line needs a decision; the asked amount stays, later lines move to a new draft', async () => {
  const [a, b, c] = ls;
  await assert.rejects(settle(ann, 'cco', cco, [{ id: a, decision: 'accept', amount: 80 }]), /Every line/);
  await assert.rejects(settle(ann, 'cco', cco, [{ id: a, decision: 'accept', amount: null }, { id: b, decision: 'reject' }, { id: c, decision: 'reject' }]), /Every line/);
  await assert.rejects(settle(ann, 'cco', cco, [{ id: a, decision: 'accept', amount: 1 }, { id: b, decision: 'reject' }, { id: prj, decision: 'reject' }]), /Every line/);
  await assert.rejects(settle(ann, 'cco', cco, [a, b, c].map((id) => ({ id, decision: 'reject' }))), /at least one/);
  const made = await settle(ann, 'cco', cco, [{ id: a, decision: 'accept', amount: 80 }, { id: b, decision: 'reject' }, { id: c, decision: 'later' }]);
  const now = (await db.query('select description d, amount::float a, asked_amount::float k, decision from fin_commitment_co_lines where co_id=$1 order by 1', [cco])).rows;
  assert.deepEqual(now, [{ d: 'a', a: 80, k: 100, decision: 'accept' }, { d: 'b', a: 0, k: 50, decision: 'reject' }]);
  const kid = await one('select c.status, c.split_from, c.po_id, l.amount::float a, l.asked_amount k from fin_commitment_cos c join fin_commitment_co_lines l on l.co_id=c.id where c.id=$1', [made.id]);
  assert.deepEqual(kid, { status: 'draft', split_from: cco, po_id: po, a: 30, k: null });
  // Agreed again after a rejected line is taken back: what was first asked is still there.
  await settle(ann, 'cco', cco, [{ id: a, decision: 'accept', amount: 75 }, { id: b, decision: 'accept', amount: 20 }]);
  assert.deepEqual((await db.query('select amount::float a, asked_amount::float k from fin_commitment_co_lines where co_id=$1 order by description', [cco])).rows, [{ a: 75, k: 100 }, { a: 20, k: 50 }]);
});

test('client change: a rejected line brings neither revenue nor cost, and its cost comes back when accepted; closed changes are not touched', async () => {
  const [{ id }] = await as(ann, `insert into fin_prime_cos(project_id,contract_id,number,title,status) values ($1,$2,'PCO-X','More','submitted') returning id`, [prj, con]);
  const [{ id: l1 }, { id: l2 }] = await as(ann, `insert into fin_prime_co_lines(co_id,wps_code,description,revenue_amount,cost_amount) values ($1,'A','a',200,150),($1,'B','b',90,70) returning id`, [id]);
  const get = async () => (await db.query('select revenue_amount::float r, cost_amount::float c from fin_prime_co_lines where co_id=$1 order by description', [id])).rows;
  await settle(ann, 'pco', id, [{ id: l1, decision: 'accept', amount: 180 }, { id: l2, decision: 'reject' }]);
  assert.deepEqual(await get(), [{ r: 180, c: 150 }, { r: 0, c: 0 }]);
  await settle(ann, 'pco', id, [{ id: l1, decision: 'accept', amount: 180 }, { id: l2, decision: 'accept', amount: 85 }]);
  assert.deepEqual(await get(), [{ r: 180, c: 150 }, { r: 85, c: 70 }]);
  await as(admin, `update fin_prime_cos set status='approved' where id=$1`, [id]);
  await assert.rejects(settle(ann, 'pco', id, [{ id: l1, decision: 'accept', amount: 1 }, { id: l2, decision: 'reject' }]), /open change/);
  await assert.rejects(as(ann, `insert into fin_co_rounds(prime_co_id,side,amount) values ($1,'us',5)`, [id]), /open change/);
});

test('without the permission: no offer and no agreement', async () => {
  await db.query(`delete from profile_permissions where permission='maliyet.change_negotiation.change' and profile_id in (select id from access_profiles where code='standard')`);
  await assert.rejects(as(ann, `insert into fin_co_rounds(commitment_co_id,side,amount) values ($1,'us',5)`, [cco]), /row-level security/);
  await assert.rejects(settle(ann, 'cco', cco, [{ id: ls[0], decision: 'accept', amount: 5 }, { id: ls[1], decision: 'reject' }]), /not authorized/);
});
