// The chain from shipment to goods receipt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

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
const clerk = await user('clerk');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const p = (await as(clerk, `insert into projects(job_no,name) values ('A1','A') returning id`)).rows[0].id;
const ship = (await as(clerk, `insert into shipments(project_id, seq, scn, description) values ($1,1,'SCN-1','x') returning id`, [p])).rows[0].id;
const wh = (await as(admin, `insert into warehouses(code,name) values ('W1','Main') returning id`)).rows[0].id;

test('an approved goods receipt puts the shipment on site', async () => {
  const doc = (await as(clerk, `insert into stock_docs(doc_type, number, warehouse_id, project_id, shipment_id) values ('receipt','R1',$1,$2,$3) returning id`, [wh, p, ship])).rows[0].id;
  await db.query(`update stock_docs set status='approved' where id=$1`, [doc]); // approval steps are tested in security2
  assert.equal((await one('select status from shipments where id=$1', [ship])).status, 'at_site');
});

test('customs and freight rights can be taken from one person', async () => {
  const v = (await as(clerk, `insert into voyages(name,description) values ('V1','d') returning id`)).rows[0].id;
  const member = (await one('select id from org_members where user_id=$1', [clerk])).id;
  await as(admin, `insert into member_overrides(org_id,member_id,permission,effect,reason) values ($1,$2,'logistics.voyages.change','deny','test')`, [org, member]);
  await assert.rejects(as(clerk, `update voyages set remarks='y' where id=$1`, [v]), /not authorised/);
});

test('lines of a receipt in approval or approved cannot be changed', async () => {
  const item = (await one(`insert into inventory_items(description, unit, qty) values ('Rebar','TON',10) returning id`)).id;
  const doc = (await as(clerk, `insert into stock_docs(doc_type, number, warehouse_id, project_id) values ('receipt','R-LOCK',$1,$2) returning id`, [wh, p])).rows[0].id;
  const mv = (await as(clerk, `insert into stock_moves(doc_id, inventory_item_id, warehouse_id, qty) values ($1,$2,$3,5) returning id`, [doc, item, wh])).rows[0].id;
  await as(clerk, `update stock_moves set qty=6 where id=$1`, [mv]);            // draft: fine
  await as(clerk, `update stock_docs set status='waiting' where id=$1`, [doc]);
  await assert.rejects(as(clerk, `update stock_moves set qty=7 where id=$1`, [mv]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(clerk, `delete from stock_moves where id=$1`, [mv]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(clerk, `insert into stock_moves(doc_id, inventory_item_id, warehouse_id, qty) values ($1,$2,$3,1)`, [doc, item, wh]), /cannot be changed|does not change|cannot be edited/i);
  await as(clerk, `update stock_docs set status='draft' where id=$1`, [doc]);    // refused: back to draft
  await as(clerk, `update stock_moves set qty=8 where id=$1`, [mv]);
});
