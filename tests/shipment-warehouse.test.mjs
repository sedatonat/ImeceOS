// Shipment and warehouse additions (0110): warehouse flags, transfers, custody, project transfers, wall, rights.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const db = await freshDb();
const raw = async (sql, params) => (await db.query(sql, params)).rows;

async function user(name, role) {
  const [u] = await raw(`insert into auth.users(email) values ($1) returning id`, [`${name}@example.com`]);
  await raw(`insert into profiles(id, email, status, role) values ($1,$2,'active',$3) on conflict (id) do update set status='active', role=$3`, [u.id, `${name}@example.com`, role]);
  return u.id;
}
async function as(uid, sql, params) {
  await db.exec(`set test.uid = '${uid}'; set role authenticated`);
  try { return (await db.query(sql, params)).rows; }
  finally { await db.exec(`reset role; reset test.uid`); }
}

const admin = await user('wh-admin', 'admin');
const [{ id: project }] = await as(admin, `insert into projects(job_no, name) values ('J-1','Project one') returning id`);
const [{ id: other }] = await as(admin, `insert into projects(job_no, name) values ('J-2','Project two') returning id`);
const wh = async (code) => (await as(admin, `insert into warehouses(code, name) values ($1,$1) returning id`, [code]))[0].id;
const loc = async (w, code) => (await as(admin, `insert into locations(warehouse_id, code) values ($1,$2) returning id`, [w, code]))[0].id;
const a = await wh('A'), b = await wh('B');
const a1 = await loc(a, 'A-1'), b1 = await loc(b, 'B-1');

async function doc(type, w, extra = {}) {
  const [{ n }] = await raw(`select count(*)::int n from stock_docs`);
  const cols = { doc_type: type, number: `X-${n + 1}`, warehouse_id: w, project_id: project, ...extra };
  const k = Object.keys(cols);
  return (await as(admin, `insert into stock_docs(${k}) values (${k.map((_, i) => `$${i + 1}`)}) returning id`, k.map((x) => cols[x])))[0].id;
}
const move = (d, item, w, l, qty, more = {}) => {
  const cols = { doc_id: d, inventory_item_id: item, warehouse_id: w, location_id: l, qty, ...more };
  const k = Object.keys(cols);
  return as(admin, `insert into stock_moves(${k}) values (${k.map((_, i) => `$${i + 1}`)}) returning id`, k.map((x) => cols[x]));
};
/** A reserve with `qty` received into warehouse A with serial, section, lot and expiry. */
async function stocked(desc, qty = 10) {
  const [{ id }] = await as(admin, `insert into inventory_items(project_id, description, qty, unit) values ($1,$2,$3,'EA') returning id`, [project, desc, qty]);
  // An approved receipt as the approval chain would leave it (the chain itself is tested elsewhere).
  const d = await doc('receipt', a);
  await move(d, id, a, a1, qty, { serial_no: 'S-1', section: 'SEC', lot_no: 'LOT-1', expiry_date: '2031-05-01' });
  await raw(`set session_replication_role = replica`);
  await raw(`update stock_docs set status='approved' where id=$1`, [d]);
  await raw(`set session_replication_role = origin`);
  return id;
}
const balance = async (item, w) => Number((await raw(`select coalesce(sum(qty),0) q from stock_balance where inventory_item_id=$1 and warehouse_id=$2`, [item, w]))[0].q);

test('a transfer carries expiry date, serial, section and lot to the target warehouse', async () => {
  const item = await stocked('Pipe');
  await as(admin, `select * from complete_transfer($1, $2)`, [JSON.stringify({ from: a, to: b, by: 'keeper' }), JSON.stringify([{ item, location: a1, to_location: b1, qty: 4 }])]);
  const [m] = await raw(`select serial_no, section, lot_no, expiry_date::text e from stock_moves where inventory_item_id=$1 and warehouse_id=$2`, [item, b]);
  assert.deepEqual(m, { serial_no: 'S-1', section: 'SEC', lot_no: 'LOT-1', e: '2031-05-01' });
});

test('reorganization moves stock inside a warehouse and can change lot and expiry', async () => {
  const item = await stocked('Valve');
  const a2 = await loc(a, 'A-2');
  await as(admin, `select reorganize_stock($1)`, [JSON.stringify([{ item, warehouse: a, location: a1, to_location: a2, qty: 10, to_lot_no: 'LOT-2', to_expiry_date: '2032-01-01' }])]);
  const rows = await as(admin, `select location_id, lot_no, expiry_date::text e, qty::float q from v_stock_place where inventory_item_id=$1`, [item]);
  assert.deepEqual(rows, [{ location_id: a2, lot_no: 'LOT-2', e: '2032-01-01', q: 10 }]);
});

test('warehouse flags: no withdrawal, and left out of stock totals', async () => {
  const item = await stocked('Cable');
  await as(admin, `update warehouses set withdrawal_allowed=false where id=$1`, [a]);
  const d = await doc('withdrawal', a);
  await assert.rejects(move(d, item, a, a1, -1), /Withdrawal is not allowed/);
  await as(admin, `update warehouses set withdrawal_allowed=true, include_in_stock_totals=false where id=$1`, [a]);
  const [s] = await as(admin, `select received::float r, in_stock::float s from inventory_summary where id=$1`, [item]);
  assert.deepEqual(s, { r: 10, s: 0 });
  await as(admin, `update warehouses set include_in_stock_totals=true where id=$1`, [a]);
});

test('custody passes from one person to another', async () => {
  const item = await stocked('Drill');
  const d = await doc('debit', a, { requested_by: 'Person A' });
  const [{ id: ref }] = await move(d, item, a, a1, -3);
  await assert.rejects(as(admin, `select * from debit_transfer($1,$2)`, [JSON.stringify({ from_user: 'Person X', to_user: 'Person B' }), JSON.stringify([{ ref, qty: 1 }])]), /does not belong/);
  await as(admin, `select * from debit_transfer($1,$2)`, [JSON.stringify({ from_user: 'Person A', to_user: 'Person B', issued_by: 'keeper' }), JSON.stringify([{ ref, qty: 3 }])]);
  assert.equal(await balance(item, a), 7);
  const [{ n }] = await raw(`select count(*)::int n from stock_docs where doc_type='debit' and requested_by='Person B'`);
  assert.equal(n, 1);
});

test('project transfer: accepted material gets a new reserve, rejected material comes back', async () => {
  const item = await stocked('Pump');
  const make = async () => (await as(admin, `select * from new_project_transfer($1,$2)`, [JSON.stringify({ from_project: project, to_project: other, warehouse: a, requested_by: 'R', issued_by: 'I' }), JSON.stringify([{ item, location: a1, qty: 4 }])]))[0];
  const first = await make();
  assert.equal(await balance(item, a), 6);
  await as(admin, `select decide_project_transfer($1,'accepted',$2,$3,null)`, [first.id, b, b1]);
  const [n] = await raw(`select i.project_id, s.in_stock::float s from project_transfer_items x join inventory_items i on i.id=x.new_item_id join inventory_summary s on s.id=i.id where x.transfer_id=$1`, [first.id]);
  assert.deepEqual(n, { project_id: other, s: 4 });
  await assert.rejects(as(admin, `select decide_project_transfer($1,'rejected',null,null,'x')`, [first.id]), /already been decided/);
  const second = await make();
  await as(admin, `select decide_project_transfer($1,'rejected',null,null,'not needed')`, [second.id]);
  assert.equal(await balance(item, a), 6);
  assert.equal((await as(admin, `select * from v_project_transfer_list`)).length, 2);
});

test('new shipment and voyage fields, and every list view can be read', async () => {
  const [s] = await as(admin, `insert into shipments(project_id, description) values ($1,'Load') returning id, creation_date`, [project]);
  assert.ok(s.creation_date);
  await as(admin, `insert into voyages(description, project_id, common_project_ids) values ('V',$1,$2)`, [project, [other]]);
  for (const v of ['v_shipment_list', 'v_voyage_list', 'v_waybill_list', 'v_logistics_invoice_list', 'v_stock_doc_list', 'v_stock_move_list', 'v_transfer_item_list', 'v_uosd_list', 'v_reserve_list', 'v_stock_place', 'inventory_items_r']) await as(admin, `select * from ${v} limit 1`);
  assert.ok((await as(admin, `select * from v_transfer_item_list`)).length);
});

test('tanks and project transfers: rights and organisation wall', async () => {
  await as(admin, `insert into liquid_tanks(name, warehouse_id, location_id, capacity, min_level) values ('Tank 1',$1,$2,1000,100)`, [a, a1]);
  const nobody = await user('wh-nobody', 'user');
  // Take the right away from the standard profile: the button's permission is what the database checks.
  await raw(`delete from profile_permissions pp using access_profiles p where p.id=pp.profile_id and p.code='standard' and pp.permission='warehouse.liquid_tanks.create'`);
  await assert.rejects(as(nobody, `insert into liquid_tanks(name, warehouse_id, location_id, capacity) values ('T2',$1,$2,10)`, [b, b1]));
  const outsider = await user('wh-outsider', 'user');
  await db.query('delete from org_members where user_id = $1', [outsider]);
  await as(admin, `select create_organization_for('B Co','wh-outsider@example.com')`);
  for (const t of ['liquid_tanks', 'project_transfers', 'project_transfer_items', 'v_reserve_list', 'v_stock_move_list']) assert.equal((await as(outsider, `select * from ${t}`)).length, 0, t);
});
