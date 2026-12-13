// Partial payments, closed projects, locked daily reports.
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
const p = (await as(clerk, `insert into projects(job_no,name) values ('A1','A') returning id`)).rows[0].id;
const v = (await as(clerk, `insert into vendors(name) values ('V') returning id`)).rows[0].id;
const po = (await as(clerk, `insert into po(project_id,vendor_id,title) values ($1,$2,'t') returning id`, [p, v])).rows[0].id;

test('an approved invoice is paid in parts and closes at zero', async () => {
  const inv = (await as(clerk, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date,net_amount,vat_amount) values ($1,$2,$3,'F1',current_date,100,20) returning id`, [po, v, p])).rows[0].id;
  const pay = (u, amount) => as(u, `insert into fin_payments(invoice_id, amount) values ($1,$2)`, [inv, amount]);
  await assert.rejects(pay(admin, 10), /approv/);
  await as(admin, `update invoices set status='approved' where id=$1`, [inv]);
  await assert.rejects(pay(clerk, 10), /row-level security/);
  await pay(admin, 50);
  assert.equal(Number((await as(admin, `select open_amount from v_payables where id=$1`, [inv])).rows[0].open_amount), 70);
  await assert.rejects(pay(admin, 71), /exceed/);
  await pay(admin, 70);
  assert.equal((await one('select status from invoices where id=$1', [inv])).status, 'paid');
});

test('progress payment payable follows the screen formula', async () => {
  const line = (await as(clerk, `insert into po_lines(po_id,item_no,description,qty,unit_price) values ($1,1,'x',10,100) returning id`, [po])).rows[0].id;
  const make = async (no, qty) => {
    const h = (await as(clerk, `insert into hakedis(po_id,period_no,period_end,retention_pct,vat_pct) values ($1,$2,current_date,5,20) returning id`, [po, no])).rows[0].id;
    await as(clerk, `insert into hakedis_lines(hakedis_id,po_line_id,cum_qty) values ($1,$2,$3)`, [h, line, qty]);
    return h;
  };
  await make(1, 4);   // 400 + 80 - 20 = 460
  await make(2, 10);  // 1000 + 200 - 50 = 1150, this period 690
  const rows = (await db.query('select payable from v_hakedis_payable order by period_no')).rows.map((r) => Number(r.payable));
  assert.deepEqual(rows, [460, 690]);
});

test('a closed project takes no new request; an approved daily report is locked', async () => {
  const r = (await as(clerk, `insert into daily_reports(project_id,report_date) values ($1,current_date) returning id`, [p])).rows[0].id;
  await assert.rejects(as(clerk, `update daily_reports set status='approved' where id=$1`, [r]), /author of the report cannot approve/);
  await as(admin, `update daily_reports set status='approved' where id=$1`, [r]);
  await assert.rejects(as(clerk, `update daily_reports set work_done='x' where id=$1`, [r]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(clerk, `insert into daily_report_lines(report_id,category,description) values ($1,'progress','x')`, [r]), /cannot be changed|does not change|cannot be edited/i);
  await as(admin, `update projects set is_active=false where id=$1`, [p]);
  await assert.rejects(as(clerk, `insert into mr(project_id,title) values ($1,'x')`, [p]), /Project closed/);
});
