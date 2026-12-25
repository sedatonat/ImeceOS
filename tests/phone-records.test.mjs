// Records made on the phone without a connection (0128): written once however often they are sent, with the person's own rights.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { freshDb } from './db.mjs';

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
const n = async (t, w = 'true') => (await one(`select count(*)::int n from ${t} where ${w}`)).n;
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
const admin = await user('admin', 'admin'), other = await user('other');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const project = (await one(`insert into projects(job_no,name,org_id) values ('PH','Phone',$1) returning id`, [org])).id;
const place = (await one(`insert into site_locations(project_id,code,name,org_id) values ($1,'B-3-C4','Kolon C4',$2) returning id`, [project, org])).id;
const wh = (await one(`insert into warehouses(code,name,org_id) values ('W1','Ana ambar',$1) returning id`, [org])).id;
const vendor = (await one(`insert into vendors(name,org_id) values ('Örnek Seramik',$1) returning id`, [org])).id;
const po = (await one(`insert into po(number,title,project_id,vendor_id,org_id,created_by) values ('PO-PH-1','Seramik',$1,$2,$3,$4) returning id`, [project, vendor, org, await user('buyer')])).id;
const line = (await one(`insert into po_lines(po_id,item_no,description,qty,unit,org_id) values ($1,1,'Seramik',48,'kutu',$2) returning id`, [po, org])).id;
const item = (await one(`insert into inventory_items(po_id,po_line_id,project_id,vendor_id,description,qty,unit,org_id) values ($1,$2,$3,$4,'Seramik 60x60',48,'kutu',$5) returning id`, [po, line, project, vendor, org])).id;
const send = async (uid, kind, data, id = randomUUID(), at = new Date().toISOString()) => (await as(uid, 'select field_submit($1,$2,$3,$4) r', [id, kind, data, at])).rows[0].r;

test('0128: the same record sent twice is written once and answers the same', async () => {
  const id = randomUUID(), data = { project, text: 'Kolonda pas payı eksik', location: place, severity: 'major' };
  const a = await send(admin, 'ncr', data, id), b = await send(admin, 'ncr', data, id);
  assert.deepEqual(a, b);
  assert.equal(await n('ncr'), 1);
  const r = await one('select title, location, severity, status, project_id from ncr');
  assert.deepEqual(r, { title: 'Kolonda pas payı eksik', location: 'B-3-C4 · Kolon C4', severity: 'major', status: 'draft', project_id: project });
  const path = `${org}/ncr/${a.record}/${id}-0.jpg`;
  await as(admin, 'select field_photo($1,$2,10)', [id, path]); await as(admin, 'select field_photo($1,$2,10)', [id, path]);
  assert.equal(await n('attachments'), 1);
  assert.equal(await n('ncr_entries', `kind='photo'`), 1);
  await assert.rejects(as(admin, 'select field_photo($1,$2,10)', [id, `${org}/ncr/${randomUUID()}/x.jpg`]), /Invalid file path/);
  await assert.rejects(as(other, 'select field_photo($1,$2,10)', [id, path]), /not found/);
});

test('0128: a second report for the same day is refused, then added to the first on request; crews are not doubled', async () => {
  const crews = [{ crew: 'Kalıp', trade: 'formwork', n: 24 }, { crew: 'Demir', trade: 'rebar', n: 0 }];
  await send(admin, 'daily', { project, text: 'Döşeme betonu', weather: 'Açık', crews });
  await assert.rejects(send(admin, 'daily', { project, text: 'Kolon', crews }), /already has a report/);
  const r = await send(admin, 'daily', { project, text: 'Kolon', crews, append: true });
  assert.equal(r.note, 'crews_kept');
  assert.equal((await one('select work_done from daily_reports')).work_done, 'Döşeme betonu\nKolon');
  assert.deepEqual((await db.query('select crew, headcount from timesheets')).rows, [{ crew: 'Kalıp', headcount: 24 }]);
  await db.query(`update daily_reports set status='submitted'`);
  await assert.rejects(send(admin, 'daily', { project, text: 'x', append: true }), /already been sent/);
});

test('0128: a short delivery opens a shortage record; an excess is not put on the order', async () => {
  const at = new Date(Date.now() - 2 * 864e5).toISOString();
  const s = await send(admin, 'receipt', { item, warehouse: wh, count: 40, expected: 48, open: 48, note: 'IRS-1' }, randomUUID(), at);
  assert.equal(s.note, 'short');
  assert.deepEqual(await one(`select d.status, m.qty::int, d.delivery_note_no, d.date_reason is not null reason from stock_docs d join stock_moves m on m.doc_id=d.id`), { status: 'draft', qty: 40, delivery_note_no: 'IRS-1', reason: true });
  await assert.rejects(send(admin, 'receipt', { item, warehouse: wh, count: 10, expected: 10, open: 48 }), /8 of this item is still open/);
  const o = await send(admin, 'receipt', { item, warehouse: wh, count: 10, expected: 10, open: 8 });
  assert.equal(o.note, 'over');
  assert.deepEqual((await db.query('select uosd_type t, qty::int q from uosd_items order by 1')).rows, [{ t: 'over', q: 2 }, { t: 'short', q: 8 }]);
  assert.equal((await one('select sum(qty)::int q from stock_moves')).q, 48);
  const id = randomUUID(), x = await send(admin, 'receipt', { item, warehouse: wh, count: 3, expected: 3, open: 0 }, id);
  assert.deepEqual([x.type, x.note], ['uosd', 'over'], 'nothing left on the order: only the excess is recorded');
  await as(admin, 'select field_photo($1,$2,10)', [id, `${org}/uosd/${x.record}/${id}-0.jpg`]);
});

test('0172: the phone offers the last report of a site, not the one of today and not an old one', async () => {
  const site = (await one(`insert into projects(job_no,name,org_id) values ('PL','Last report',$1) returning id`, [org])).id;
  const add = (ago, work, plan) => db.query(`insert into daily_reports(project_id,report_date,work_done,planned_tomorrow,org_id) values ($1,(now() at time zone 'Europe/Istanbul')::date - $2::int,$3,$4,$5)`, [site, ago, work, plan, org]);
  const last = async (uid) => (await as(uid, 'select field_start() r')).rows[0].r.last?.filter((x) => x.p === site).map((x) => [x.work, x.plan]) ?? [];
  await add(9, 'Too old', null);
  assert.deepEqual(await last(admin), []);
  await add(3, 'Older', 'Older plan'); await add(1, 'Slab poured', '  '); await add(0, 'Today', null);
  assert.deepEqual(await last(admin), [['Slab poured', null]]);
});

test('0128: a warehouse with its own list, a person without permission, and what the phone may keep', async () => {
  const start = (await as(admin, 'select field_start() r')).rows[0].r;
  assert.deepEqual([start.can.ncr, start.projects.some((p) => p.code === 'PH'), start.places[0].code, start.warehouses.filter((w) => w.id === wh).length, start.items.filter((i) => i.id === item).length], [true, true, 'B-3-C4', 1, 0]);
  assert.deepEqual(start.crews, [{ p: project, crew: 'Kalıp', trade: 'formwork', n: 24 }]);
  await db.query('insert into warehouse_users(warehouse_id,user_id,org_id) values ($1,$2,$3)', [wh, admin, org]);
  await db.query(`insert into profile_permissions(org_id,profile_id,permission) select distinct org_id, profile_id, 'warehouse.stock_docs.create' from profile_permissions on conflict do nothing`);
  assert.deepEqual((await as(other, 'select field_start() r')).rows[0].r.warehouses.filter((w) => w.id === wh), []);
  await assert.rejects(send(other, 'receipt', { item, warehouse: wh, count: 1, expected: 1 }), /not authorised for this warehouse/);
  await db.query('delete from profile_permissions');
  const none = (await as(other, 'select field_start() r')).rows[0].r;
  assert.deepEqual([none.can.daily, none.can.ncr, none.can.receipt, none.projects, none.items, none.last], [false, false, false, [], [], []]);
  const before = await n('ncr');
  await assert.rejects(send(other, 'ncr', { project, text: 'x', place: 'y' }), /not authorised/);
  await assert.rejects(send(other, 'receipt', { item, warehouse: wh, count: 1, expected: 1 }), /not authorised/);
  await assert.rejects(send(other, 'daily', { project, text: 'x' }), /not authorised/);
  assert.equal(await n('ncr'), before);
  assert.equal((await as(other, 'select * from field_submissions')).rows.length, 0);
});
