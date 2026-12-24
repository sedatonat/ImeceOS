// Documents before payment (0132): states, who the rules apply to, the snapshot on the payment, and that nothing is blocked.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';
const P = await import('../src/lib/payment-docs.ts');

test('gaps are missing and expired documents; the worst state decides', () => {
  const d = (state) => ({ kind: 'insurance', until: '2026-12-01', state });
  assert.equal(P.gaps([d('ok'), d('soon'), d('expired'), d('missing')]).length, 2);
  assert.deepEqual([[d('ok')], [d('soon'), d('ok')], [d('soon'), d('expired')], [d('expired'), d('missing')], []].map(P.worst), ['ok', 'soon', 'expired', 'missing', 'ok']);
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
const admin = await user('admin', 'admin'), ann = await user('ann');
const org = (await one('select id from organizations')).id;
const [{ id: p1 }] = await as(admin, `insert into projects(job_no,name) values ('D1','One') returning id`), [{ id: p2 }] = await as(admin, `insert into projects(job_no,name) values ('D2','Two') returning id`);
const [{ id: sub }] = await as(admin, `insert into vendors(name) values ('Sub') returning id`), [{ id: shop }] = await as(admin, `insert into vendors(name) values ('Shop') returning id`);
await db.exec('set session_replication_role = replica');
await db.query(`insert into po(org_id,project_id,vendor_id,number,title,status,po_type,created_by) values ($1,$2,$3,'SC-1','Works','approved','SC',$5),($1,$2,$4,'PO-1','Goods','approved','PO',$5)`, [org, p1, sub, shop, admin]);
await db.query(`insert into payment_doc_rules(org_id,kind) select $1, unnest(array['insurance','sgk_clearance','tax_clearance']) on conflict do nothing`, [org]);
await db.exec('set session_replication_role = origin');
const doc = (kind, days, project = null) => as(admin, `insert into vendor_documents(vendor_id,kind,scope,project_id,valid_until) values ($1,$2,$3,$4,core_today()+$5::int)`, [sub, kind, project ? 'project' : 'company', project, days]);
const state = async (who, v, p) => Object.fromEntries((await as(who, 'select docs from payment_doc_checks($1)', [JSON.stringify([{ v, p }])]))[0]?.docs.map((d) => [d.kind, d.state]) ?? []);

test('states: missing, expired, soon, on file; a project document counts in its own project only', async () => {
  assert.deepEqual(await state(ann, sub, p1), { insurance: 'missing', sgk_clearance: 'missing', tax_clearance: 'missing' });
  await doc('insurance', -1); await doc('sgk_clearance', 30); await doc('tax_clearance', 200, p1);
  assert.deepEqual(await state(ann, sub, p1), { insurance: 'expired', sgk_clearance: 'soon', tax_clearance: 'ok' });
  assert.equal((await state(ann, sub, p2)).tax_clearance, 'missing');
  await doc('insurance', 31);
  assert.equal((await state(ann, sub, p1)).insurance, 'ok');
});

test('a subcontractor rule leaves other vendors alone until it is asked from everyone; only with the permission', async () => {
  assert.deepEqual(await state(ann, shop, p1), {});
  assert.deepEqual((await as(ann, 'select vendor_id from payment_doc_checks()')).map((r) => r.vendor_id), [sub]);
  assert.equal((await as(ann, `update payment_doc_rules set applies_to='all' returning id`)).length, 0);
  await as(admin, `update payment_doc_rules set applies_to='all' where kind='tax_clearance'`);
  assert.deepEqual(await state(ann, shop, p1), { tax_clearance: 'missing' });
});

test('the payment goes through and keeps what was missing, whatever the client sends', async () => {
  await db.exec('set session_replication_role = replica');
  const inv = async (v, no) => (await one(`insert into invoices(org_id,project_id,vendor_id,invoice_no,invoice_date,currency,net_amount,vat_amount,status) values ($1,$2,$3,$4,core_today(),'TRY',100,0,'approved') returning id`, [org, p1, v, no])).id;
  const a = await inv(shop, 'X1'), b = await inv(sub, 'X2');
  await db.exec('set session_replication_role = origin');
  await db.query(`insert into profile_permissions(org_id,profile_id,permission) select p.org_id,p.id,k.key from access_profiles p cross join permissions k where p.code in ('standard','org_admin') and k.module='maliyet' on conflict do nothing`);
  await as(admin, `insert into fin_payments(invoice_id,amount,doc_gaps) values ($1,40,'[]')`, [a]);
  await as(admin, `insert into fin_payments(invoice_id,amount) values ($1,40)`, [b]);
  const rows = (await db.query('select invoice_id, doc_gaps from fin_payments')).rows;
  assert.deepEqual(rows.find((r) => r.invoice_id === a).doc_gaps.map((g) => [g.kind, g.state]), [['tax_clearance', 'missing']]);
  assert.equal(rows.find((r) => r.invoice_id === b).doc_gaps, null);
});

test('marking an invoice as paid without a payment record keeps the gaps on the invoice, once and not from the client', async () => {
  await db.exec('set session_replication_role = replica');
  const { id } = await one(`insert into invoices(org_id,project_id,vendor_id,invoice_no,invoice_date,currency,net_amount,vat_amount,status,created_by) values ($1,$2,$3,'X3',core_today(),'TRY',100,20,'approved',$4) returning id`, [org, p1, shop, ann]);
  await db.exec('set session_replication_role = origin');
  await as(admin, `update invoices set status='paid', paid_date=core_today(), doc_gaps='[]' where id=$1`, [id]);
  await as(admin, `update invoices set doc_gaps=null where id=$1`, [id]).catch(() => {});
  const gap = (await one('select doc_gaps from invoices where id=$1', [id])).doc_gaps;
  assert.deepEqual(gap.map((g) => g.kind), ['tax_clearance']);
  assert.deepEqual((await as(admin, 'select ref, amount::float from v_paid_with_gaps order by ref')).map((r) => [r.ref, r.amount]), [['X1', 40], ['X3', 120]]);
  // Paid through a payment record: the gap is on the payment only.
  const x1 = (await one(`select id from invoices where invoice_no='X1'`)).id;
  await as(admin, 'insert into fin_payments(invoice_id,amount) values ($1,60)', [x1]);
  const done = await one('select status, doc_gaps from invoices where id=$1', [x1]);
  assert.equal(done.status, 'paid'); assert.equal(done.doc_gaps, null);
});
