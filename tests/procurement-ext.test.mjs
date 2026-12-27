// 0109: job numbers, sealed bids, follow-up fields, blanket agreements, reserves, organisation wall.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { zonedToUtc, utcToZoned } = await import('../src/lib/tz.ts');
const { readDay } = await import('../src/lib/forward-date.ts');
const { xlsx } = await import('../src/lib/xlsx.ts');

const db = await freshDb();
const raw = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await raw('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params = []) {
  await db.query(`select set_config('test.uid', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const boss = await user('boss', 'admin');
const other = await user('other');
await db.query('delete from org_members where user_id = $1', [other]);
await as(boss, `select create_organization_for('B Co','other@example.com')`);
const orgA = (await raw('select org_id from org_members where user_id = $1', [boss])).org_id;
const one = async (sql, p) => (await as(boss, sql, p))[0];
const project = await one(`insert into projects(job_no, name) values ('10001', 'P1') returning id`);
const p2 = await one(`insert into projects(job_no, name) values ('10002', 'P2') returning id`);
const vendor = await one(`insert into vendors(name) values ('Vendor') returning id`);

test('helpers: time zone, date, xlsx', () => {
  assert.equal(zonedToUtc('2030-01-15T12:00', 'Europe/Istanbul'), '2030-01-15T09:00:00.000Z');
  assert.equal(utcToZoned('2030-01-15T09:00:00Z', 'Europe/Istanbul'), '2030-01-15T12:00');
  assert.equal(readDay('31.02.2030'), null);
  assert.equal(readDay('1/3/2030'), '2030-03-01');
  assert.equal(xlsx([['a', 1]]).subarray(0, 2).toString(), 'PK');
});

test('the job number of a document is used in its number, and must belong to the project', async () => {
  const jn = await one(`insert into job_numbers(project_id, job_no) values ($1, '77777') returning id`, [project.id]);
  const mr = await one(`insert into mr(project_id, title, job_number_id) values ($1, 'R', $2) returning number`, [project.id, jn.id]);
  assert.match(mr.number, /^77777-/);
  await assert.rejects(as(boss, `insert into mr(project_id, title, job_number_id) values ($1, 'R', $2)`, [p2.id, jn.id]), /another project/);
});

test('sealed quotes cannot be read, unsealed or awarded before the closing', async () => {
  const rfq = await one(`insert into rfq(project_id, title, sealed_bid, bid_close_at, time_zone, tbe_required) values ($1, 'S', true, now() + interval '5 days', 'UTC', false) returning id`, [project.id]);
  const line = await one(`insert into rfq_lines(rfq_id, item_no, description, qty, unit) values ($1, 1, 'x', 1, 'EA') returning id`, [rfq.id]);
  await as(boss, `insert into rfq_vendors(rfq_id, vendor_id) values ($1, $2)`, [rfq.id, vendor.id]);
  await as(boss, `insert into rfq_quotes(rfq_id, rfq_line_id, vendor_id, unit_price, currency) values ($1, $2, $3, 10, 'TRY')`, [rfq.id, line.id, vendor.id]);
  assert.equal((await as(boss, `select * from rfq_quotes where rfq_id = $1`, [rfq.id])).length, 0);
  assert.equal((await one(`select rfq_has_quote($1, $2) h`, [rfq.id, vendor.id])).h, true);
  await assert.rejects(as(boss, `update rfq set sealed_bid = false where id = $1`, [rfq.id]), /sealed/i);
  await db.query(`set session_replication_role = replica`); // time passes
  await db.query(`update rfq set bid_close_at = now() - interval '1 minute' where id = $1`, [rfq.id]);
  await db.query(`set session_replication_role = origin`);
  assert.equal((await as(boss, `select * from rfq_quotes where rfq_id = $1`, [rfq.id])).length, 1);
});

test('on an approved order only the follow-up fields of a line change', async () => {
  const po = await one(`insert into po(project_id, vendor_id, title) values ($1, $2, 'O') returning id`, [project.id, vendor.id]);
  const line = await one(`insert into po_lines(po_id, item_no, description, qty, unit) values ($1, 1, 'x', 1, 'EA') returning id`, [po.id]);
  await db.query(`set session_replication_role = replica`);
  await db.query(`update po set status = 'approved' where id = $1`, [po.id]);
  await db.query(`set session_replication_role = origin`);
  await as(boss, `update po_lines set confirmed_eta = '2030-01-01', stock_status = 'ok' where id = $1`, [line.id]);
  await assert.rejects(as(boss, `update po_lines set brand = 'b' where id = $1`, [line.id]), /open a revision/);
  assert.equal((await one(`select stock_status from v_po_line_list where id = $1`, [line.id])).stock_status, 'ok');
});

test('blanket agreement: number, draft lock, approval registers a project, other organisations see nothing', async () => {
  const ba = await one(`insert into ba(project_id, vendor_id, title) values ($1, $2, 'BA') returning id, number`, [project.id, vendor.id]);
  assert.match(ba.number, /^10001-BA-/);
  await as(boss, `insert into ba_items(ba_id, item_no, description, qty, unit_price) values ($1, 1, 'x', 2, 5)`, [ba.id]);
  await as(boss, `update ba set status = 'approved' where id = $1`, [ba.id]);
  await assert.rejects(as(boss, `update ba set title = 'changed' where id = $1`, [ba.id]), /draft/);
  await assert.rejects(as(boss, `insert into ba_items(ba_id, item_no, description) values ($1, 2, 'y')`, [ba.id]), /draft/);
  const req = await one(`insert into ba_requests(ba_id, project_id) values ($1, $2) returning id`, [ba.id, p2.id]);
  await assert.rejects(as(boss, `update ba_requests set status = 'declined' where id = $1`, [req.id]), /reason/);
  await as(boss, `update ba_requests set status = 'approved' where id = $1`, [req.id]);
  assert.equal((await one(`select $2 = any(project_ids) ok from v_ba where id = $1`, [ba.id, p2.id])).ok, true);
  assert.equal(Number((await one(`select unit_price from v_ba_lines where ba_id = $1`, [ba.id])).unit_price), 5);
  for (const t of ['ba', 'ba_items_r', 'v_ba', 'v_ba_lines', 'ba_requests']) assert.equal((await as(other, `select * from ${t}`)).length, 0, t);
  await assert.rejects(as(other, `insert into ba_projects(ba_id, project_id) values ($1, $2)`, [ba.id, p2.id]));
});

test('reserves and forward rates stay inside their organisation and need the right', async () => {
  const r = await one(`insert into po_reserves(project_id, description, qty) values ($1, 'x', 1) returning reserve_no`, [project.id]);
  assert.equal(r.reserve_no, 1);
  await db.query(`insert into stock_codes(code, description, org_id) values ('A', 'A', $1)`, [orgA]);
  await as(boss, `insert into forward_rates(stock_code, from_currency, to_currency, rate) values ('A', 'USD', 'TRY', 40)`);
  for (const t of ['po_reserves', 'forward_rates', 'v_forward_rates', 'v_mr_list', 'v_po_list', 'v_rfq_list']) assert.equal((await as(other, `select * from ${t}`)).length, 0, t);
  const plain = await user('plain');
  await db.query('delete from org_members where user_id = $1', [plain]);
  await db.query(`insert into org_members(org_id, user_id, kind) values ($1, $2, 'member')`, [orgA, plain]);
  await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = $1)`, [plain]);
  await assert.rejects(as(plain, `insert into forward_rates(from_currency, to_currency) values ('USD', 'TRY')`), /row-level security/);
});
