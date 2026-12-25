// Material (0167): goods that went back and their credit notes, one price request for several sites, our material at a subcontractor, fuel norms and tanks. What each function allows, who sees what, what is reminded of.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
async function user(name, role = 'user') {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [id, `${name}@example.com`, role]);
  return id;
}
async function as(uid, sql, params, role = 'authenticated') {
  await db.query(`select set_config('test.uid', $1, false)`, [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return (await db.query(sql, params)).rows; } finally { await db.exec('reset role'); await db.query(`select set_config('test.uid', '', false)`); }
}
const admin = await user('admin', 'admin'), buyer = await user('buyer'), books = await user('books'), chief = await user('chief'), keeper = await user('keeper'), blind = await user('blind'), nobody = await user('nobody');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one('select core_today()::text d')).d, D = (n) => addDays(today, n);
const profile = async (uid, code, keys) => {
  await db.query('delete from member_profiles where member_id in (select id from org_members where user_id=$1)', [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id;
  for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]);
};
const PRICE = 'procurement.po_line.unit_price.view';
await profile(buyer, 'buyer_x', ['procurement.vendor_claims.change', 'procurement.rfq.create', PRICE]); await profile(books, 'books_x', ['maliyet.invoices.create', PRICE]); await profile(chief, 'chief_x', ['maliyet.invoices.decide', PRICE]);
await profile(keeper, 'keeper_x', ['warehouse.handed.change', 'warehouse.liquid_tanks.change']); await profile(blind, 'blind_x', ['procurement.vendor_claims.change']); await profile(nobody, 'nobody_x', []);
const site = async (no, country = 'TR') => (await one(`insert into projects(job_no, name, org_id, country) values ($1,$1,$2,$3) returning id`, [no, org, country])).id, s1 = await site('S1'), s2 = await site('S2'), s3 = await site('S3', 'IQ');
const firm = async (name, type = 'supplier') => (await one('insert into vendors(name, org_id, vendor_type) values ($1,$2,$3) returning id', [name, org, type])).id, vendor = await firm('Door firm'), other = await firm('Valve firm'), mason = await firm('Mason', 'subcontractor');
const house = async (code, project) => (await one('insert into warehouses(code, name, project_id, org_id) values ($1,$1,$2,$3) returning id', [code, project, org])).id, w1 = await house('W1', s1);
let n = 0;
/** An approved order; every line has an item of the store, as after an approval. */
async function order(lines, { project = s1, by = vendor, on = D(-60), type = 'PO', cur = 'TRY' } = {}) {
  const id = (await one(`insert into po(org_id, project_id, vendor_id, title, status, created_by, originator, number, currency, delivery_date, opening_date, po_type) values ($1,$2,$3,'Order','approved',$4,$4,$5,$6,$7,$7,$8) returning id`, [org, project, by, admin, `PO-${++n}`, cur, on, type])).id, out = [];
  for (const [i, l] of lines.entries()) { const pl = (await one(`insert into po_lines(org_id, po_id, item_no, description, qty, unit, unit_price, stock_code, mr_line_id, vat_pct) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,20) returning id`, [org, id, i + 1, l.name ?? 'Fire door', l.qty, l.unit ?? 'EA', l.price ?? 100, l.code ?? null, l.need ?? null])).id; out.push({ pl, item: (await one('select id from inventory_items where po_line_id=$1', [pl]))?.id }); }
  return { id, lines: out };
}
async function slip(type, item, qty, { on = D(-40), project = s1, w = w1, status = 'approved', why = null, by = null, place = null } = {}) {
  const d = (await one(`insert into stock_docs(org_id, doc_type, number, warehouse_id, project_id, vendor_id, doc_date, status, notes, created_by) values ($1,$2,$3,$4,$5,$6,$7,'draft',$8,$9) returning id`, [org, type, `${type}-${++n}`, w, project, by, on, why, buyer])).id;
  await db.query('insert into stock_moves(org_id, doc_id, inventory_item_id, warehouse_id, location_id, qty) values ($1,$2,$3,$4,$5,$6)', [org, d, item, w, place, ['withdrawal', 'vendor_return'].includes(type) ? -Math.abs(qty) : qty]); if (status !== 'draft') await db.query('update stock_docs set status=$2 where id=$1', [d, status]); return d;
}
const bill = async (po, lines, { by = vendor, on = D(-30), status = 'approved', price = 100 } = {}) => { const net = lines.reduce((a, [, q]) => a + q * price, 0), id = (await one(`insert into invoices(org_id, vendor_id, project_id, invoice_no, invoice_date, currency, net_amount, vat_amount, status, po_id) values ($1,$2,$3,$4,$5,'TRY',$6,$7,'draft',$8) returning id`, [org, by, s1, `F${++n}`, on, net, net * 0.2, po])).id;
  for (const [l, q] of lines) await db.query('insert into invoice_lines(org_id, invoice_id, po_line_id, qty, unit_price) values ($1,$2,$3,$4,$5)', [org, id, l, q, price]); await db.query('update invoices set status=$2 where id=$1', [id, status]); return id; };
const back = async (doc, uid = buyer) => (await as(uid, 'select * from po_return_list($1)', [doc]))[0];
const save = (doc, p, uid = buyer) => as(uid, 'select po_return_save($1,$2)', [doc, JSON.stringify(p)]), credit = (doc, p, uid = books) => as(uid, 'select po_return_credit($1,$2) id', [doc, JSON.stringify(p)]).then((r) => r[0].id), settle = (doc, how, invoice, on = today, uid = chief) => as(uid, 'select po_return_settle($1,$2,$3,$4)', [doc, how, invoice, on]);
const claim = (id) => one('select status, amount::float8 amount, due_date::text due, kind, notes from vendor_claims where id=$1', [id]);

test('goods that went back: the money on their invoice becomes a claim, the goods stay on the order', async () => {
  const o = await order([{ qty: 10 }]), l = o.lines[0]; await slip('receipt', l.item, 10); await bill(o.id, [[l.pl, 10]]);
  const draft = await slip('vendor_return', l.item, 2, { status: 'draft' }); await db.query(`update stock_docs set status='declined' where id=$1`, [draft]); await assert.rejects(save(draft, { credit_by: D(5) }), /not approved yet/);
  const doc = await slip('vendor_return', l.item, 4, { on: D(-10), why: 'Too narrow' }), r = await back(doc);
  assert.deepEqual([Number(r.qty), Number(r.owed), Number(r.missing), Number(r.missing_value), r.owes, r.why, r.po_open, r.vendor], [4, 480, 4, 400, true, 'Too narrow', true, 'Door firm']);
  const b = await back(doc, blind); assert.deepEqual([b.owed, b.worth, b.missing_value, b.payable, b.owes], [null, null, null, null, true], 'who sees no prices reads no amount');
  await assert.rejects(save(doc, { credit_by: D(5) }, nobody), /not authori[sz]ed/i);
  await assert.rejects(save(doc, { credit_by: D(-11) }), /before the return/); await assert.rejects(save(doc, { again: 'yes', again_by: D(-11) }), /before the return/);
  await save(doc, { credit_by: D(4), again: 'yes', again_by: D(20), asked: true, note: 'Called' });
  let x = await back(doc); assert.deepEqual([x.asked, x.again, x.note, x.claim_status], [1, 'yes', 'Called', 'open']);
  assert.deepEqual(await claim(x.claim_id), { status: 'open', amount: 480, due: D(4), kind: 'return', notes: `İade ${x.number}` });
  await save(doc, { credit_by: D(6) }); assert.equal((await claim(x.claim_id)).due, D(6), 'the claim follows the new day');
  await save(doc, { again: 'no' }); x = await back(doc); assert.deepEqual([x.again, x.again_by, x.note, x.asked], ['no', null, 'Called', 1], 'what was not sent stays');
  await slip('receipt', l.item, 4, { on: D(-2) }); x = await back(doc); assert.deepEqual([Number(x.missing), Number(x.owed), x.owes], [0, 0, false], 'new goods came on the same invoice: nothing is owed any more');
});

test('a return that was never invoiced owes no money; two returns of one line do not ask for the same money twice', async () => {
  const o = await order([{ qty: 10 }]), l = o.lines[0]; await slip('receipt', l.item, 10); await bill(o.id, [[l.pl, 7]]);
  const a = await slip('vendor_return', l.item, 2, { on: D(-20) }); assert.deepEqual([Number((await back(a)).owed), (await back(a)).owes], [0, false], '8 are here, 7 were billed');
  await assert.rejects(credit(a, { no: 'C1', on: today, net: 200, vat: 40 }), /Nothing of this return stands on an invoice/);
  const b = await slip('vendor_return', l.item, 3, { on: D(-10) }); assert.deepEqual([Number((await back(a)).owed), Number((await back(b)).owed)], [0, 240], '5 are here, 7 were billed: the two stand with the newest return');
});

test('the credit note: checked, approved like an invoice, taken off the next bill', async () => {
  const o = await order([{ qty: 10 }]), l = o.lines[0]; await slip('receipt', l.item, 10); await bill(o.id, [[l.pl, 10]]);
  const doc = await slip('vendor_return', l.item, 5, { on: D(-10) }); await save(doc, { credit_by: D(4) });
  await assert.rejects(credit(doc, { no: 'A1', on: today, net: 500, vat: 100 }, buyer), /not authori[sz]ed/i); await assert.rejects(credit(doc, { no: ' ', on: today, net: 500, vat: 100 }), /number of the credit note/);
  await assert.rejects(credit(doc, { no: 'A1', on: D(-11), net: 500, vat: 100 }), /between the return and today/); await assert.rejects(credit(doc, { no: 'A1', on: D(1), net: 500, vat: 100 }), /between the return and today/);
  await assert.rejects(credit(doc, { no: 'A1', on: today, net: 0, vat: 0 }), /greater than zero/); await assert.rejects(credit(doc, { no: 'A1', on: today, net: 600, vat: 120 }), /higher than the goods that went back/);
  const c = await credit(doc, { no: 'A1', on: D(-3), net: 500, vat: 100 }); let r = await back(doc);
  assert.deepEqual([r.credit_no, Number(r.credit), Number(r.credit_left), r.credit_status, r.claim_status, r.owes, Number(r.value)], ['A1', 600, 600, 'matched', 'agreed', false, 600]);
  assert.deepEqual(await one('select net_amount::float8 net, vat_amount::float8 vat, (select sum(qty)::float8 from invoice_lines where invoice_id=i.id) qty from invoices i where id=$1', [c]), { net: -500, vat: -100, qty: -5 });
  await assert.rejects(credit(doc, { no: 'A2', on: today, net: 1, vat: 0 }), /already here/); await assert.rejects(settle(doc, 'refund', null), /not approved yet/);
  await as(books, 'select po_return_uncredit($1)', [doc]); r = await back(doc); assert.deepEqual([r.credit_id, r.claim_status, r.owes], [null, 'open', true], 'a wrong one can be taken back');
  const again = await credit(doc, { no: 'A1', on: D(-3), net: 500, vat: 100 }); await db.query(`update invoices set status='approved' where id=$1`, [again]); await assert.rejects(as(books, 'select po_return_uncredit($1)', [doc]), /approved and stays/);
  const p2 = await order([{ qty: 4 }]), small = await bill(p2.id, [[p2.lines[0].pl, 4]]), p3 = await order([{ qty: 9 }]), big = await bill(p3.id, [[p3.lines[0].pl, 9]]), p4 = await order([{ qty: 1 }], { by: other }), theirs = await bill(p4.id, [[p4.lines[0].pl, 1]], { by: other });
  await assert.rejects(settle(doc, 'payment', small, today, books), /not authori[sz]ed/i); await assert.rejects(settle(doc, 'later', small), /how the money came back/); await assert.rejects(settle(doc, 'payment', theirs), /open invoice of the same supplier/); await assert.rejects(settle(doc, 'payment', small, D(-4)), /between the credit note and today/);
  await settle(doc, 'payment', small); r = await back(doc); assert.deepEqual([Number(r.credit_left), r.closed_on, r.credit_status], [120, null, 'approved'], 'the first bill was smaller');
  await settle(doc, 'payment', big); r = await back(doc); assert.deepEqual([Number(r.credit_left), r.closed_how, r.claim_status, r.credit_status], [0, 'payment', 'offset', 'paid']);
  assert.deepEqual((await db.query(`select status, (select sum(amount)::float8 from fin_payments where invoice_id=i.id and credit_id=$2) taken from invoices i where id=any($1) order by net_amount`, [[small, big], again])).rows, [{ status: 'paid', taken: 480 }, { status: 'approved', taken: 120 }]);
  await assert.rejects(settle(doc, 'refund', null), /settled/); await assert.rejects(save(doc, { note: 'x' }), /settled/);
  const bank = await db.query(`select 1 from acc_journal_lines l join acc_journals j on j.id=l.journal_id join acc_cash_accounts c on c.account_id=l.account_id where j.source_id in (select id from fin_payments where credit_id=$1)`, [again]); assert.equal(bank.rows.length, 0, 'no money left the bank');
});

test('a refund closes the return at once', async () => {
  const o = await order([{ qty: 3 }]), l = o.lines[0]; await slip('receipt', l.item, 3); await bill(o.id, [[l.pl, 3]]); const doc = await slip('vendor_return', l.item, 3, { on: D(-10) }); await save(doc, { credit_by: D(1) });
  const c = await credit(doc, { no: 'R1', on: D(-1), net: 300, vat: 60 }); await db.query(`update invoices set status='approved' where id=$1`, [c]); await settle(doc, 'refund', null);
  const r = await back(doc); assert.deepEqual([r.closed_how, r.claim_status], ['refund', 'refunded']); assert.equal((await db.query('select 1 from fin_payments where credit_id=$1', [c])).rows.length, 0);
});

const need = async (project, code, qty, { status = 'approved', on = D(20), price = 50 } = {}) => {
  const m = (await one(`insert into mr(org_id, project_id, title, status, originator, ros_date) values ($1,$2,'Need',$3,$4,$5) returning id`, [org, project, status, admin, on])).id;
  return (await one(`insert into mr_lines(org_id, mr_id, item_no, description, qty, unit, stock_code, est_unit_price, currency) values ($1,$2,1,'Fire hose cabinet',$3,'EA',$4,$5,'TRY') returning id`, [org, m, qty, code, price])).id;
};
const ask = (lines, title = 'Together', due = D(7), uid = buyer) => as(uid, 'select rfq_from_lines($1,$2,$3) id', [lines, title, due]).then((r) => r[0].id);

test('the same material of several sites stands in one price request, each line once', async () => {
  const a = await need(s1, 'ST-1', 10), b = await need(s2, 'ST-1', 30), late = await need(s2, 'ST-1', 5, { status: 'draft' });
  const open = await as(buyer, `select line_id, qty::float8 qty, rfq_id from rfq_together() where code='ST-1' order by qty`); assert.deepEqual(open.map((x) => [x.line_id, x.qty, x.rfq_id]), [[a, 10, null], [b, 30, null]], 'a draft is not asked for');
  await assert.rejects(ask([a, b], 'T', D(7), nobody), /not authori[sz]ed/i); await assert.rejects(ask([]), /at least one line/); await assert.rejects(ask([a], ' '), /Enter a title/); await assert.rejects(ask([a], 'T', D(-1)), /lies in the past/); await assert.rejects(ask([a, late]), /ordered or cancelled by now/);
  await as(buyer, `insert into rfq_skips(stock_code, why, until) values ('ST-1','Later',$1)`, [D(30)]);
  const id = await ask([a, b]), q = await one('select project_id, title, instructions, status, due_date::text due from rfq where id=$1', [id]);
  assert.deepEqual([q.project_id, q.title, q.status, q.due], [s2, 'Together', 'open', D(7)], 'it stands with the site that needs most'); assert.match(q.instructions, /S1 · S1: Fire hose cabinet, 10 EA/); assert.match(q.instructions, /S2 · S2: Fire hose cabinet, 30 EA/);
  assert.equal((await db.query('select 1 from rfq_lines where rfq_id=$1', [id])).rows.length, 2); assert.equal((await db.query(`select 1 from rfq_skips where stock_code='ST-1'`)).rows.length, 0, 'asking ends the pause');
  await assert.rejects(ask([a]), /already stands in a price request/);
  await db.query(`update rfq set status='cancelled' where id=$1`, [id]); await order([{ qty: 10, code: 'ST-1', need: a }]); assert.deepEqual((await as(buyer, `select line_id from rfq_together() where code='ST-1'`)).map((x) => x.line_id), [b], 'what was ordered is gone from the list'); await assert.rejects(ask([a, b]), /ordered or cancelled by now/);
});

test('what sites paid apart from each other, only within one country and 45 days', async () => {
  await order([{ qty: 10, code: 'ST-2', price: 100 }], { project: s1, on: D(-50) }); await order([{ qty: 20, code: 'ST-2', price: 120 }], { project: s2, on: D(-30) }); await order([{ qty: 5, code: 'ST-2', price: 130 }], { project: s2, on: D(-120) }); await order([{ qty: 5, code: 'ST-2', price: 60 }], { project: s3, on: D(-30) });
  const r = (await as(buyer, `select * from rfq_apart(180) where code='ST-2'`)); assert.equal(r.length, 1); assert.deepEqual([r[0].orders, r[0].projects, Number(r[0].low), Number(r[0].lost), r[0].low_project], [3, 2, 100, 400, s1], 'the order of four months ago had no neighbour');
  const paid = await as(buyer, `select project_id, price::float8 price from rfq_last_paid(array['ST-2']) order by price`); assert.deepEqual(paid.map((x) => [x.project_id, x.price]), [[s3, 60], [s1, 100], [s2, 120]], 'the last price of every site');
});

const steel = await order([{ qty: 1000, name: 'Rebar', unit: 'TON', price: 20 }]), bar = steel.lines[0].item; await slip('receipt', bar, 1000, { on: D(-100) });
const sub = await order([{ qty: 1, name: 'Concrete works', price: 1000 }], { by: mason, type: 'SC' }), hand = (p, id = null, uid = keeper) => as(uid, 'select wh_handed_save($1,$2) id', [id, JSON.stringify(p)]).then((r) => r[0].id);
const account = { po: sub.id, name: 'Rebar', items: [bar], unit: 'TON', work: 'Fixed rebar', work_unit: 'TON', per_unit: 1, waste_pct: 3 }, book = async (id, uid = keeper) => (await as(uid, 'select * from wh_handed_list() where id=$1', [id]))[0];
const count = (id, p, uid = keeper) => as(uid, 'select wh_handed_count($1,$2) id', [id, JSON.stringify(p)]).then((r) => r[0].id), decide = (id, how, why = null, uid = keeper) => as(uid, 'select wh_handed_decide($1,$2,$3)', [id, how, why]);

test('material at a subcontractor: the slips name him, the count shows what is missing', async () => {
  await assert.rejects(hand(account, null, nobody), /not authori[sz]ed/i); await assert.rejects(hand({ ...account, po: steel.id }), /Choose a subcontract/); await assert.rejects(hand({ ...account, items: [] }), /items of the store/);
  const h = await hand(account); await assert.rejects(hand(account), /already has an account with this name/);
  const out = await slip('withdrawal', bar, 100, { on: D(-30) }), loose = await as(keeper, 'select doc_id, po_id from wh_handed_loose()'); assert.deepEqual(loose, [{ doc_id: out, po_id: sub.id }], 'a slip without a name waits for one'); assert.equal(Number((await book(h)).given), 0);
  await assert.rejects(as(keeper, 'select wh_handed_name($1,$2)', [[out], steel.id]), /Choose a subcontract/); await as(keeper, 'select wh_handed_name($1,$2)', [[out], sub.id]); await assert.rejects(as(keeper, 'select wh_handed_name($1,$2)', [[out], sub.id]), /Nothing was changed/);
  assert.deepEqual([Number((await book(h)).given), (await as(keeper, 'select 1 from wh_handed_loose()')).length], [100, 0]);
  await assert.rejects(count(h, { on: D(1), work: 1 }), /not come yet/); await assert.rejects(count(h, { on: D(-20) }), /Enter the finished work/);
  const c = await count(h, { on: D(-20), work: 80, left: 5, scrap: 1, with: 'Site chief' }), b = await book(h); assert.deepEqual([Number(b.need_qty), Number(b.gap_qty), Number(b.since), b.paid_price], [82.4, 11.6, 0, null], 'a keeper reads no price');
  await assert.rejects(count(h, { on: D(-20), work: 90 }), /already a count/); await assert.rejects(count(h, { on: D(-10), work: 90, scrap: 1 }), /First decide on the count/); await assert.rejects(as(keeper, 'select wh_handed_close($1)', [h]), /not decided yet/);
  await assert.rejects(decide(c, 'accepted', ''), /Write why/); await assert.rejects(decide(c, 'charged'), /not authorised: claims/); await assert.rejects(decide(c, 'maybe'), /Choose what happens/);
  await profile(keeper, 'keeper_y', ['warehouse.handed.change', 'warehouse.liquid_tanks.change', 'procurement.vendor_claims.change']); await decide(c, 'charged');
  const k = (await book(h)).claim_id; assert.deepEqual([(await claim(k)).amount, (await claim(k)).kind], [232, 'material'], '11.6 t at the 20 we paid'); await assert.rejects(decide(c, 'accepted', 'After all'), /already decided/);
  await assert.rejects(count(h, { on: D(-9), work: 70, scrap: 1 }), /cannot be lower than at the last count \(80\)/); await assert.rejects(count(h, { on: D(-9), work: 81, scrap: 0 }), /scrap is counted from the first day/);
  const o2 = await slip('withdrawal', bar, 50, { on: D(-15) }); await as(keeper, 'select wh_handed_name($1,$2)', [[o2], sub.id]); assert.equal(Number((await book(h)).since), 50);
  const c2 = await count(h, { on: D(-9), work: 120, left: 8, scrap: 2 }); assert.equal(Number((await book(h)).gap_qty), 16.4); await decide(c2, 'charged'); assert.equal((await claim((await book(h)).claim_id)).amount, 96, 'only the 4.8 t since the last count');
  await assert.rejects(as(keeper, 'select wh_handed_undo($1)', [c]), /Only the last count/); await as(keeper, 'select wh_handed_undo($1)', [c2]); const z = await book(h); assert.deepEqual([z.count_id, z.counts], [c, 1]); assert.equal((await db.query(`select 1 from vendor_claims where kind='material'`)).rows.length, 1, 'its claim went with it');
  const c3 = await count(h, { on: D(-5), work: 140, left: 2, scrap: 2 }); assert.equal(Number((await book(h)).gap_qty), 1.8); await assert.rejects(decide(c3, 'charged'), /Nothing new is missing/); await decide(c3, 'accepted', 'Within the tolerance');
  await as(keeper, 'select wh_handed_close($1)', [h]); await assert.rejects(count(h, { on: today, work: 150, scrap: 2 }), /closed/); await as(keeper, 'select wh_handed_close($1,true)', [h]); assert.equal((await book(h)).closed_on, null);
});

test('what comes back from him lowers what he got', async () => {
  const s = await order([{ qty: 1, name: 'Roof', price: 1 }], { by: mason, type: 'SC' }), h = await hand({ ...account, po: s.id }), a = await slip('withdrawal', bar, 20, { on: D(-12) }), b = await slip('return', bar, 6, { on: D(-8) }); await as(keeper, 'select wh_handed_name($1,$2)', [[a, b], s.id]);
  const r = await book(h); assert.deepEqual([Number(r.given), Number(r.back), r.last_slip && (await one('select $1::date::text d', [r.last_slip])).d], [20, 6, D(-8)]); assert.deepEqual((await as(keeper, 'select back, qty::float8 qty from wh_handed_slips($1)', [h])), [{ back: true, qty: 6 }, { back: false, qty: 20 }]);
});

test('concrete limits belong to the company, and only who runs the norms of the site sets them', async () => {
  await assert.rejects(as(buyer, `insert into st_pour_limits(element, pct) values ('kolon', 2)`), /row-level security|not authori[sz]ed/i); await as(admin, `insert into st_pour_limits(element, pct) values ('kolon', 2)`); assert.equal((await as(nobody, 'select 1 from st_pour_limits')).length, 1);
  await assert.rejects(as(admin, `insert into st_pour_limits(element, pct) values ('perde', 80)`), /check/);
});

test('fuel: litres against the norm of the machine or its class, the tank against its book', async () => {
  const cls = (await one(`select code from eq_classes order by code limit 1`)).code, machine = async (code, lh = null) => (await one(`insert into eq_assets(org_id, code, name, class_code, fuel_lh, tank_lt) values ($1,$2,$2,$3,$4,200) returning id`, [org, code, cls, lh])).id, m1 = await machine('M1'), m2 = await machine('M2', 9);
  const use = (m, on, lt, h) => db.query('insert into eq_usage(org_id, asset_id, project_id, work_date, work_hours, fuel_lt) values ($1,$2,$3,$4,$5,$6)', [org, m, s1, D(on), h, lt]); await use(m1, -3, 100, 8); await use(m1, -2, 220, 0); await use(m2, -3, 80, 8); await as(admin, 'insert into eq_fuel_norms(class_code, lh) values ($1, 12)', [cls]);
  const f = await as(admin, 'select code, litres::float8 l, work_hours::float8 h, norm::float8 norm, own_norm, idle_days, idle_litres::float8 idle, over_tank from eq_fuel($1,$2) order by code', [D(-10), today]); assert.deepEqual(f, [{ code: 'M1', l: 320, h: 8, norm: 12, own_norm: false, idle_days: 1, idle: 220, over_tank: 1 }, { code: 'M2', l: 80, h: 8, norm: 9, own_norm: true, idle_days: 0, idle: 0, over_tank: 0 }]);
  const place = (await one(`insert into locations(org_id, warehouse_id, code) values ($1,$2,'TANK') returning id`, [org, w1])).id, tank = (await one(`insert into liquid_tanks(org_id, warehouse_id, location_id, name, capacity) values ($1,$2,$3,'Diesel',5000) returning id`, [org, w1, place])).id, oil = await order([{ qty: 4000, name: 'Diesel', unit: 'LT', price: 1 }]);
  await slip('receipt', oil.lines[0].item, 4000, { on: D(-9), place }); await slip('withdrawal', oil.lines[0].item, 1000, { on: D(-4), place });
  const dip = (on, l, uid = keeper) => as(uid, 'select eq_fuel_dip($1,$2,$3)', [tank, on, l]); await assert.rejects(dip(today, 2000, nobody), /not authori[sz]ed/i); await assert.rejects(dip(D(1), 2000), /not come yet/); await assert.rejects(dip(today, 6000), /holds only 5000/);
  await dip(D(-6), 3990); await dip(today, 2600); await dip(today, 2650); const t = (await as(keeper, 'select * from eq_fuel_tanks(30) where id=$1', [tank]))[0];
  assert.deepEqual([t.level, t.dip, t.dip_book, t.prev_dip, t.came, t.went].map(Number), [3000, 2650, 3000, 3990, 4000, 1000], 'the second reading of a day replaces the first');
});

test('reminders: a credit note that did not come, goods that did not come again', async () => {
  const o = await order([{ qty: 6 }]), l = o.lines[0]; await slip('receipt', l.item, 6, { on: D(-60) }); await bill(o.id, [[l.pl, 6]], { on: D(-50) }); const doc = await slip('vendor_return', l.item, 2, { on: D(-30) }); await save(doc, { credit_by: D(-2), again: 'yes', again_by: D(-1) });
  const said = async () => (await db.query(`select title from notifications where link=$1 and user_id=$2 order by title`, [`/app/procurement/returns?id=${doc}`, buyer])).rows.map((r) => r.title.split(':')[0]);
  await db.query('select po_material_remind()'); assert.deepEqual(await said(), ['Goods that were to come again are late', 'The credit note for returned goods did not come']); await db.query('select po_material_remind()'); assert.equal((await said()).length, 2, 'once each');
  await assert.rejects(as(admin, 'select po_material_remind()'), /permission denied/); await assert.rejects(as(admin, 'select * from po__return_lines($1)', [org]), /permission denied/); await assert.rejects(as(null, 'select * from po_return_list()', [], 'anon'), /permission denied/);
});
