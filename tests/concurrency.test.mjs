// 0101: two users at the same moment. PGlite has one backend, so the "first user" is a PREPAREd
// transaction: saved but not yet committed, its locks held, its rows invisible to the second user —
// exactly what a parallel session sees. core_lock() is swapped for its try- form here, because a
// real wait would hang the single backend; "WOULD_BLOCK" means "the second user waits".
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freshDb } from './db.mjs';

const dataDir = mkdtempSync(join(tmpdir(), 'conc-'));
const db = await freshDb({ dataDir, prepared: 10 });
after(async () => { await db.close(); rmSync(dataDir, { recursive: true, force: true }); });
await db.exec(`create or replace function public.core_lock(p_key text) returns void language plpgsql set search_path = public as $$
begin if not pg_try_advisory_xact_lock(hashtextextended(p_key, 0)) then raise exception 'WOULD_BLOCK %', p_key; end if; end $$;`);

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
const id = async (uid, sql, params) => (await as(uid, sql, params)).rows[0].id;
let n = 0;
/** First user: runs the statements and stays uncommitted. Returns the commit function. */
async function pending(uid, ...statements) {
  const name = `a${++n}`;
  await db.exec('begin');
  await db.query(`select set_config('test.uid', $1, true)`, [uid]);
  await db.exec('set local role authenticated');
  for (const [sql, params] of statements) await db.query(sql, params);
  await db.exec(`prepare transaction '${name}'`);
  return () => db.exec(`commit prepared '${name}'`);
}

const admin = await user('admin', 'admin');
const second = await user('second', 'admin');
const p = await id(admin, `insert into projects(job_no,name) values ('CC','Concurrency') returning id`);
const v = await id(admin, `insert into vendors(name) values ('Vendor') returning id`);
const wh = await id(admin, `insert into warehouses(code,name,project_id) values ('W1','Main',$1) returning id`, [p]);
const wh2 = await id(admin, `insert into warehouses(code,name,project_id) values ('W2','Second',$1) returning id`, [p]);
const doc = (type, number, extra = '') => id(admin, `insert into stock_docs(doc_type,number,warehouse_id,project_id${extra ? ',status' : ''}) values ($1,$2,$3,$4${extra ? `,'${extra}'` : ''}) returning id`, [type, number, wh, p]);
const line = (d, item, qty, w = wh) => [`insert into stock_moves(doc_id,inventory_item_id,warehouse_id,qty) values ($1,$2,$3,$4)`, [d, item, w, qty]];
const move = (uid, ...a) => as(uid, ...line(...a));

test('document numbers: the second user gets the next number instead of the same one', async () => {
  const ins = [`insert into stock_docs(doc_type,number,warehouse_id,project_id) values ('withdrawal','WD-00001',$1,$2)`, [wh, p]];
  const commit = await pending(admin, ins);
  await assert.rejects(as(second, ...ins), /WOULD_BLOCK no:stock_docs/);
  await commit();
  assert.equal((await as(second, ins[0] + ' returning number', ins[1])).rows[0].number, 'WD-00002');
  const ncr = () => as(admin, `insert into ncr(number,project_id,title,status) values ('NCR-2026-0001',$1,'x','open') returning number`, [p]);
  assert.equal((await ncr()).rows[0].number, 'NCR-2026-0001');
  assert.equal((await ncr()).rows[0].number, 'NCR-2026-0002');
});

test('stock: two issues cannot take the same pieces', async () => {
  const item = await id(admin, `insert into inventory_items(description,qty,unit,project_id) values ('Valve',10,'EA',$1) returning id`, [p]);
  const gr = await doc('receipt', 'GR-90001');
  await move(admin, gr, item, 10);
  await db.query(`update stock_docs set status='approved' where id=$1`, [gr]);
  const a = await doc('withdrawal', 'WD-90001'), b = await doc('withdrawal', 'WD-90002');
  const commit = await pending(admin, line(a, item, -7));
  await assert.rejects(move(second, b, item, -7), /WOULD_BLOCK stock:/);
  await commit();
  await assert.rejects(move(second, b, item, -7), /Not enough stock: available 3/);
  await move(second, b, item, -3);
  const t = await doc('transfer', 'TR-90001', 'approved');
  await assert.rejects(move(admin, t, item, -1), /Not enough stock/);

  const r1 = await doc('return', 'RT-90001'), out = (await one('select id from stock_moves where doc_id=$1', [a])).id;
  const back = (q) => [`insert into stock_moves(doc_id,inventory_item_id,warehouse_id,qty,ref_move_id) values ($1,$2,$3,$4,$5)`, [r1, item, wh, q, out]];
  await as(admin, ...back(7));
  await assert.rejects(as(second, ...back(1)), /At most 0/);
  assert.ok(wh2);
});

test('over-receipt and over-ordering checks are taken one at a time', async () => {
  const mr = await id(admin, `insert into mr(project_id,title) values ($1,'Pipes') returning id`, [p]);
  const ml = await id(admin, `insert into mr_lines(mr_id,item_no,description,qty,unit) values ($1,1,'Pipe',100,'EA') returning id`, [mr]);
  const po = () => id(admin, `insert into po(project_id,vendor_id,title) values ($1,$2,'Pipes') returning id`, [p, v]);
  const a = await po(), b = await po();
  const pl = (o) => [`insert into po_lines(po_id,mr_line_id,item_no,description,qty,unit_price) values ($1,$2,1,'Pipe',100,1)`, [o, ml]];
  await as(admin, `insert into po_overage_policy(enabled) values (false)`);
  const commit = await pending(admin, pl(a));
  await assert.rejects(as(second, ...pl(b)), /WOULD_BLOCK mrl:/);
  await commit();
  await assert.rejects(as(second, ...pl(b)), /SCOPE/);
});

test('an approval step is decided once; a double send cannot build a second chain', async () => {
  const po = await id(admin, `insert into po(project_id,vendor_id,title) values ($1,$2,'Appr') returning id`, [p, v]);
  const chain = [`insert into po_approvals(po_id,step,role_name,decision,approver) values ($1,0,'originator','approved',$2), ($1,1,'procurement_manager','waiting',null), ($1,2,'cost_control','waiting',null)`, [po, admin]];
  await as(admin, ...chain);
  await assert.rejects(as(admin, ...chain), /po_approvals_step/);
  const step = async (s) => (await one('select id from po_approvals where po_id=$1 and step=$2', [po, s])).id;
  const s1 = await step(1), s2 = await step(2);
  const decide = (uid, sid, d) => as(uid, `update po_approvals set decision=$2, approver=$3, decided_at=clock_timestamp() where id=$1`, [sid, d, uid]);
  await assert.rejects(decide(admin, s2, 'approved'), /earlier approval step/);
  await decide(admin, s1, 'approved');
  await assert.rejects(decide(second, s1, 'declined'), /already been decided/);
  await decide(second, s2, 'approved');
  await assert.rejects(as(admin, `update po_approvals set decision='waiting', approver=null where id=$1`, [s1]), /cannot be withdrawn/);
});

test('payment on the same balance: the row lock of 0045 is still there', async () => {
  for (const [fn, lock] of [['fin_payment_guard', /for update/i], ['acc_receipt_guard', /for update/i], ['fin_guard_lines', /for share/i]])
    assert.match((await one('select prosrc from pg_proc where proname=$1', [fn])).prosrc, lock);
});

test('equipment request: no more assignments than asked for', async () => {
  const src = (await one(`select prosrc from pg_proc where proname='eq_request_qty_guard'`)).prosrc;
  assert.match(src, /core_lock/);
});

test('transfer: one refused line leaves no document and no movement', async () => {
  const item = await id(admin, `insert into inventory_items(description,qty,unit,project_id) values ('Pipe',20,'EA',$1) returning id`, [p]);
  const gr = await doc('receipt', 'GR-90002');
  await move(admin, gr, item, 5);
  await db.query(`update stock_docs set status='approved' where id=$1`, [gr]);
  const count = async () => (await one(`select (select count(*) from stock_docs) d, (select count(*) from stock_moves) m`));
  const before = await count();
  const call = (lines) => as(admin, `select * from complete_transfer($1,$2)`, [JSON.stringify({ from: wh, to: wh2, by: 'x' }), JSON.stringify(lines)]);
  await assert.rejects(call([{ item, qty: 3 }, { item, qty: 30 }]), /Not enough stock/);
  assert.deepEqual(await count(), before);
  await call([{ item, qty: 3 }]);
  assert.equal((await count()).m, Number(before.m) + 2);
});

test('auction: a second bid waits for the first one, the Dutch price is taken once', async () => {
  const r = await id(admin, `insert into rfq(project_id, title, tbe_required, bid_close_at, time_zone) values ($1, 'A', false, now() + interval '1 day', 'UTC') returning id`, [p]);
  const l = await id(admin, `insert into rfq_lines(rfq_id, item_no, description, qty, unit) values ($1, 1, 'x', 1, 'EA') returning id`, [r]), firms = [];
  for (const k of ['f1', 'f2']) {
    const firm = await id(admin, `insert into vendors(name) values ($1) returning id`, [k]);
    await as(admin, 'select rfq_invite($1, $2)', [r, [firm]]); await as(admin, 'select sp_account_save($1, $2)', [firm, `${k}@firm.example`]);
    await as(admin, `insert into rfq_quotes(rfq_id, rfq_line_id, vendor_id, unit_price, currency) values ($1, $2, $3, 1000, 'TRY')`, [r, l, firm]);
    const u = (await one(`insert into auth.users(email, email_confirmed_at, raw_user_meta_data) values ($1, now(), '{"portal":"supplier"}') returning id`, [`${k}@firm.example`])).id;
    await as(u, 'select sp_claim()'); firms.push(u);
  }
  const plan = async (more) => {
    const a = (await as(admin, 'select rfq_auction_save($1, $2) id', [r, JSON.stringify({ starts_at: new Date(Date.now() + 2e3).toISOString(), ...more })])).rows[0].id;
    await as(admin, 'select rfq_auction_ask($1)', [a]); await as(admin, `select rfq_auction_act($1, 'start_now')`, [a]);
    for (const u of firms) await as(u, 'select sp_auction_accept($1, true)', [a]);
    return { a, item: (await one('select id from rfq_auction_items where auction_id = $1', [a])).id };
  };
  const english = await plan({}), bid = (item, v, saw = null) => ['select sp_bid($1, $2, null, true, $3) v', [item, v, saw]];
  let commit = await pending(firms[0], bid(english.item, 900));
  await assert.rejects(as(firms[1], ...bid(english.item, 900)), /WOULD_BLOCK rfq-auction-run/);
  await commit();
  assert.equal((await as(firms[1], ...bid(english.item, 900))).rows[0].v.state, 'ok');
  assert.equal((await one('select vendor_id v from rfq_standing($1) where place = 1', [english.a])).v, (await one('select vendor_id v from sp_accounts where user_id = $1', [firms[0]])).v);
  await as(admin, `select rfq_auction_act($1, 'cancel', '{"note":"deneme"}')`, [english.a]);

  const dutch = await plan({ kind: 'dutch', interval_s: 60, items: [{ start: 800, step: 10, limit: 900 }] });
  commit = await pending(firms[1], bid(dutch.item, null, 800));
  await assert.rejects(as(firms[0], ...bid(dutch.item, null, 800)), /WOULD_BLOCK rfq-auction-run/);
  await commit();
  assert.deepEqual((await as(firms[0], ...bid(dutch.item, null, 800))).rows[0].v, { state: 'no', why: 'ended' });
});
