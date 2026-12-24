// Accounting core: debit = credit, closed periods, posted entries never change, one automatic entry per source,
// the organisation wall, and a trial balance that always ties.
import './load.mjs';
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
const rows = async (uid, sql, p) => (await as(uid, sql, p)).rows;
const val = async (uid, sql, p) => Object.values((await rows(uid, sql, p))[0] ?? {})[0];

const admin = await user('admin', 'admin');      // organisation admin: every accounting right
const clerk = await user('clerk');               // standard profile: no accounting right
const orgA = (await one('select org_id from org_members where user_id=$1', [admin])).org_id;
const acc = (code) => val(admin, 'select id from acc_accounts where code=$1', [code]);
const year = new Date().getFullYear();
const { todayIst } = await import('../src/lib/day.ts');
const today = todayIst();

const p = await val(clerk, `insert into projects(job_no,name) values ('A1','A') returning id`);
const v = await val(clerk, `insert into vendors(name, vendor_type) values ('Sub Co','subcontractor') returning id`);
const po = await val(clerk, `insert into po(project_id,vendor_id,title) values ($1,$2,'t') returning id`, [p, v]);
const bank = await val(admin, `insert into acc_cash_accounts(kind,name,is_default) values ('bank','Main bank',true) returning id`);

async function draft(uid, date, lines) {
  const j = await val(uid, `insert into acc_journals(entry_date, description) values ($1,'Test') returning id`, [date]);
  for (const [code, d, c] of lines) {
    await as(uid, `insert into acc_journal_lines(journal_id, account_id, debit, credit) values ($1,$2,$3,$4)`, [j, await acc(code), d, c]);
  }
  return j;
}

test('the chart, the rules, the profile and this year come with the organisation', async () => {
  assert.ok(Number(await val(admin, 'select count(*) from acc_accounts')) >= 60);
  assert.equal(await val(admin, `select count(*)::int from acc_periods p join acc_fiscal_years y on y.id=p.fiscal_year_id where y.year=$1`, [year]), 12);
  assert.equal(await val(admin, `select code from acc_accounts where id=(select account_id from acc_cash_accounts where id=$1)`, [bank]), '102.01');
  // The standard profile has no accounting right.
  assert.equal((await rows(clerk, 'select * from acc_journals')).length, 0);
  await assert.rejects(draft(clerk, today, [['100', 10, 0], ['600', 0, 10]]), /row-level security|not authorised/);
});

test('an unbalanced entry cannot be posted', async () => {
  const j = await draft(admin, today, [['100', 100, 0], ['600', 0, 90]]);
  await assert.rejects(as(admin, `update acc_journals set status='posted' where id=$1`, [j]), /unbalanced/);
  await assert.rejects(as(admin, `insert into acc_journals(description, status) values ('x','posted')`), /draft|row-level security/);
  await as(admin, `update acc_journal_lines set credit=100 where journal_id=$1 and credit>0`, [j]);
  await as(admin, `update acc_journals set status='posted' where id=$1`, [j]);
  assert.equal(await val(admin, 'select status from acc_journals where id=$1', [j]), 'posted');
  // A line with both or neither side is refused by the table itself.
  const k = await draft(admin, today, [['100', 5, 0]]);
  await assert.rejects(as(admin, `insert into acc_journal_lines(journal_id, account_id, debit, credit) values ($1,$2,5,5)`, [k, await acc('600')]), /check/);
  await assert.rejects(as(admin, `update acc_journals set status='posted' where id=$1`, [k]), /empty|unbalanced/);
});

test('a posted entry never changes; it is corrected by a reversal', async () => {
  const j = await draft(admin, today, [['102.01', 50, 0], ['600', 0, 50]]);
  await as(admin, `update acc_journals set status='posted' where id=$1`, [j]);
  await assert.rejects(as(admin, `update acc_journals set description='changed' where id=$1`, [j]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(admin, `update acc_journal_lines set debit=60 where journal_id=$1 and debit>0`, [j]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(admin, `insert into acc_journal_lines(journal_id, account_id, debit) values ($1,$2,1)`, [j, await acc('100')]), /cannot be changed|does not change|cannot be edited/i);
  await assert.rejects(as(admin, `delete from acc_journal_lines where journal_id=$1`, [j]), /cannot be changed|does not change|cannot be edited/i);
  assert.equal((await as(admin, `delete from acc_journals where id=$1`, [j])).affectedRows, 0);
  const r = await val(admin, `select acc_reverse_journal($1, core_today(), 'wrong amount')`, [j]);
  assert.equal(await val(admin, 'select reversed_by from acc_journals where id=$1', [j]), r);
  const net = await val(admin, `select sum(debit-credit) from acc_journal_lines where journal_id in ($1,$2) and account_id=$3`, [j, r, await acc('102.01')]);
  assert.equal(Number(net), 0);
  await assert.rejects(as(admin, `select acc_reverse_journal($1)`, [j]), /already/);
  await assert.rejects(as(admin, `update acc_journals set reversed_by=null where id=$1`, [j]), /cannot be changed|does not change|cannot be edited/i);
});

test('nothing is written into a closed period; only the reopen right opens it, with a reason', async () => {
  await as(admin, 'select acc_open_year($1)', [year - 1]);
  const jan = `${year - 1}-01-15`;
  const per = await val(admin, `select id from acc_periods where start_date=$1`, [`${year - 1}-01-01`]);
  // An entry and a purchase invoice dated in January, written while it was open.
  const j = await draft(admin, jan, [['100', 10, 0], ['600', 0, 10]]);
  await as(admin, `update acc_journals set status='posted' where id=$1`, [j]);
  const inv = await val(clerk, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date,net_amount,vat_amount) values ($1,$2,$3,'OLD-1',$4,100,20) returning id`, [po, v, p, jan]);

  assert.equal((await as(clerk, `update acc_periods set status='closed' where id=$1`, [per])).affectedRows, 0);   // no right: row not even visible
  await as(admin, `update acc_periods set status='closed' where id=$1`, [per]);

  await assert.rejects(draft(admin, jan, [['100', 1, 0], ['600', 0, 1]]), /Period closed/);
  await assert.rejects(as(admin, `select acc_reverse_journal($1, $2)`, [j, jan]), /Period closed/);
  await assert.rejects(as(clerk, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date) values ($1,$2,$3,'OLD-2',$4)`, [po, v, p, jan]), /Period closed/);
  await assert.rejects(as(clerk, `update invoices set net_amount=1 where id=$1`, [inv]), /Period closed/);
  await assert.rejects(as(admin, `update invoices set status='approved' where id=$1`, [inv]), /Period closed/);   // its entry would land in January
  await assert.rejects(as(clerk, `insert into hakedis(po_id,period_no,period_end) values ($1,9,$2)`, [po, jan]), /Period closed/);
  await assert.rejects(as(admin, `insert into acc_receipts(kind,party_id,cash_account_id,received_on,amount) values ('on_account',(select id from acc_parties limit 1),$1,$2,5)`, [bank, jan]), /Period closed|row-level/);

  // A posted entry of the closed month is still corrected — by a reversal dated today.
  await as(admin, `select acc_reverse_journal($1, core_today(), 'late fix')`, [j]);

  // Reopening: the "close" right is not enough without a reason; the reopen right is needed.
  await as(admin, `insert into member_overrides(org_id, member_id, permission, effect, reason)
    select org_id, id, 'acc.period.reopen', 'deny', 'test' from org_members where user_id=$1`, [admin]);
  await assert.rejects(as(admin, `update acc_periods set status='open', reopen_reason='x' where id=$1`, [per]), /not authorised/);
  await db.query(`delete from member_overrides where permission='acc.period.reopen'`);
  await assert.rejects(as(admin, `update acc_periods set status='open' where id=$1`, [per]), /justification/);
  await as(admin, `update acc_periods set status='open', reopen_reason='late invoice' where id=$1`, [per]);
  await as(clerk, `update invoices set notes='ok' where id=$1`, [inv]);
});

test('approving an invoice posts one entry: Dr cost + VAT / Cr supplier; never twice', async () => {
  const inv = await val(clerk, `insert into invoices(po_id,vendor_id,project_id,invoice_no,invoice_date,net_amount,vat_amount) values ($1,$2,$3,'F-1',core_today(),1000,200) returning id`, [po, v, p]);
  await as(clerk, `insert into invoice_lines(invoice_id,qty,unit_price,wps_code) values ($1,6,100,'W1'),($1,4,100,'W2')`, [inv]);
  await as(admin, `update invoices set status='approved' where id=$1`, [inv]);
  const js = await rows(admin, `select id from acc_journals where source_table='invoices' and source_id=$1`, [inv]);
  assert.equal(js.length, 1);
  const lines = await rows(admin, `select a.code, l.wps_code, l.debit::float d, l.credit::float c, l.party_id from acc_journal_lines l join acc_accounts a on a.id=l.account_id where journal_id=$1 order by a.code, l.wps_code`, [js[0].id]);
  assert.deepEqual(lines.map((l) => [l.code, l.wps_code, l.d, l.c]), [['191', null, 200, 0], ['320', null, 0, 1200], ['740', 'W1', 600, 0], ['740', 'W2', 400, 0]]);
  assert.ok(lines.find((l) => l.code === '320').party_id, 'supplier party opened automatically');

  // Again: the function returns the same entry; a second automatic entry is refused by the database.
  assert.equal((await one(`select acc__post_invoice($1) id`, [inv])).id, js[0].id);
  const missing = await rows(admin, 'select * from acc_post_missing()');
  assert.equal(missing.find((m) => m.source === 'invoices').posted, 0);
  await assert.rejects(db.query(`insert into acc_journals(org_id, description, kind, source_table, source_id) values ($1,'dup','auto','invoices',$2)`, [orgA, inv]), /duplicate|unique/);

  // Payment in two parts: Dr 320 / Cr bank; deleting one reverses its entry.
  await as(admin, `insert into fin_payments(invoice_id, amount, cash_account_id) values ($1, 700, $2)`, [inv, bank]);
  const pay2 = await val(admin, `insert into fin_payments(invoice_id, amount) values ($1, 500) returning id`, [inv]);
  const bal = async (code) => Number(await val(admin, `select coalesce(sum(debit-credit),0) from v_acc_lines where account_code=$1`, [code]));
  assert.equal(await bal('320'), 0);
  assert.ok((await bal('102.01')) <= -1200);
  await as(admin, `delete from fin_payments where id=$1`, [pay2]);
  assert.equal(await bal('320'), -500);
});

test('a subcontractor progress payment posts cost, VAT, retention and advance; payable matches the payment list', async () => {
  const line = await val(clerk, `insert into po_lines(po_id,item_no,description,qty,unit_price,wps_code) values ($1,1,'x',10,100,'W1') returning id`, [po]);
  const h = await val(clerk, `insert into hakedis(po_id,period_no,period_end,retention_pct,vat_pct,advance_deduction) values ($1,1,core_today(),5,20,50) returning id`, [po]);
  await as(clerk, `insert into hakedis_lines(hakedis_id,po_line_id,cum_qty) values ($1,$2,4)`, [h, line]);
  await as(admin, `update hakedis set status='approved' where id=$1`, [h]);
  const j = await val(admin, `select id from acc_journals where source_table='hakedis' and source_id=$1`, [h]);
  const by = Object.fromEntries((await rows(admin, `select a.code, sum(l.debit-l.credit)::float n from acc_journal_lines l join acc_accounts a on a.id=l.account_id where journal_id=$1 group by 1`, [j])).map((r) => [r.code, r.n]));
  const payable = Number(await val(admin, 'select payable from v_hakedis_payable where id=$1', [h]));
  assert.deepEqual(by, { '740': 400, '191': 80, '326': -20, '159': -50, '320': -payable });
});

test('client billing → sales invoice → partial and full collection', async () => {
  const k = await val(clerk, `insert into fin_prime_contracts(project_id,number,title,client_name,retention_pct,vat_pct,withholding_enabled,withholding_pct,vat_wh_enabled)
    values ($1,'PC-01','Main','Client X',5,20,true,3,true) returning id`, [p]);
  const sov = await val(clerk, `insert into fin_prime_sov(contract_id,code,description,amount) values ($1,'1','Work',1000) returning id`, [k]);
  const b = await val(clerk, `insert into fin_client_billings(contract_id,period_no,period_end,retention_pct,vat_pct) values ($1,1,core_today(),5,20) returning id`, [k]);
  await as(clerk, `insert into fin_client_billing_lines(billing_id,sov_id,cum_pct) values ($1,$2,40)`, [b, sov]);
  await assert.rejects(as(admin, 'select acc_invoice_from_billing($1)', [b]), /approved by the client/);
  await as(clerk, `update fin_client_billings set status='certified', certified_at=now() where id=$1`, [b]);
  await assert.rejects(as(clerk, 'select acc_invoice_from_billing($1)', [b]), /not authorised/);
  const s = await val(admin, 'select acc_invoice_from_billing($1)', [b]);
  assert.equal(await val(admin, 'select acc_invoice_from_billing($1)', [b]), s, 'one invoice per billing');
  const inv = (await rows(admin, 'select * from acc_sales_invoices where id=$1', [s]))[0];
  // 400 net, VAT 80 of which 32 withheld by the client, stopaj 12, retention 20 → 416 to collect.
  assert.deepEqual([inv.net_amount, inv.vat_amount, inv.vat_withheld, inv.withholding, inv.retention, inv.receivable].map(Number), [400, 80, 32, 12, 20, 416]);
  assert.equal(inv.status, 'issued');
  const by = Object.fromEntries((await rows(admin, `select account_code, sum(debit-credit)::float n from v_acc_lines where source_table='acc_sales_invoices' and source_id=$1 group by 1`, [s])).map((r) => [r.account_code, r.n]));
  assert.deepEqual(by, { '120': 416, '126': 20, '193': 12, '391': -48, '600': -400 });
  await assert.rejects(as(admin, `update acc_sales_invoices set net_amount=1 where id=$1`, [s]), /cannot be changed|does not change|cannot be edited/i);

  const party = inv.party_id;
  await assert.rejects(as(admin, `insert into acc_receipts(party_id,sales_invoice_id,cash_account_id,amount) values ($1,$2,$3,500)`, [party, s, bank]), /exceed/);
  const r1 = await val(admin, `insert into acc_receipts(party_id,sales_invoice_id,cash_account_id,amount) values ($1,$2,$3,300) returning id`, [party, s, bank]);
  assert.equal(await val(admin, 'select status from acc_sales_invoices where id=$1', [s]), 'issued');
  await as(admin, `insert into acc_receipts(party_id,sales_invoice_id,cash_account_id,amount) values ($1,$2,$3,116)`, [party, s, bank]);
  assert.equal(await val(admin, 'select status from acc_sales_invoices where id=$1', [s]), 'paid');
  assert.equal(await val(admin, 'select status from fin_client_billings where id=$1', [b]), 'paid');
  assert.equal(Number(await val(admin, `select coalesce(sum(debit-credit),0) from v_acc_lines where account_code='120' and party_id=$1`, [party])), 0);
  assert.equal((await rows(admin, `select * from v_acc_aging where doc_id=$1`, [s])).length, 0);
  // Cancelling a collection reopens the invoice and reverses its entry.
  await assert.rejects(as(admin, `update acc_receipts set amount=1 where id=$1`, [r1]), /cannot be changed|does not change|cannot be edited/i);
  await as(admin, `update acc_receipts set status='cancelled', cancel_reason='bounced' where id=$1`, [r1]);
  assert.equal(await val(admin, 'select status from acc_sales_invoices where id=$1', [s]), 'issued');
  assert.equal(Number(await val(admin, 'select open_amount from v_acc_aging where doc_id=$1', [s])), 300);
});

test('the trial balance always ties, and the balance sheet balances', async () => {
  const tb = await rows(admin, `select sum(open_debit)::float od, sum(open_credit)::float oc, sum(debit)::float d, sum(credit)::float c,
    sum(close_debit)::float cd, sum(close_credit)::float cc from acc_trial_balance($1, core_today(), 2)`, [`${year}-01-01`]);
  assert.ok(tb[0].d > 0);
  assert.equal(tb[0].od.toFixed(2), tb[0].oc.toFixed(2));
  assert.equal(tb[0].d.toFixed(2), tb[0].c.toFixed(2));
  assert.equal(tb[0].cd.toFixed(2), tb[0].cc.toFixed(2));
  const l1 = await rows(admin, `select sum(close_debit - close_credit)::float n from acc_trial_balance('1990-01-01', core_today(), 1)`);
  assert.equal(l1[0].n.toFixed(2), '0.00');
  const bs = await rows(admin, `select side, sum(amount)::float n from acc_balance_sheet(core_today()) group by 1`);
  const side = Object.fromEntries(bs.map((r) => [r.side, r.n]));
  assert.equal(side.assets.toFixed(2), side.liabilities.toFixed(2));
  const led = await rows(admin, `select * from acc_ledger('102', null, $1, core_today())`, [`${year}-01-01`]);
  assert.equal(led[0].description, 'Devir');
  assert.equal(Number(led.at(-1).balance).toFixed(2), Number(await val(admin, `select sum(balance) from v_acc_cash_balances`)).toFixed(2));
});

test('a second organisation sees and reaches nothing of the first', async () => {
  const adminB = await user('admin_b');
  await db.query('delete from org_members where user_id = $1', [adminB]);
  await as(admin, `select create_organization_for('Other Co', 'admin_b@example.com')`);
  for (const t of ['acc_accounts', 'acc_journals', 'acc_journal_lines', 'acc_parties', 'acc_cash_accounts', 'acc_sales_invoices', 'acc_receipts', 'acc_periods']) {
    assert.equal(Number(await val(adminB, `select count(*) from ${t} where org_id=$1`, [orgA])), 0, t);
  }
  assert.ok(Number(await val(adminB, 'select count(*) from acc_accounts')) >= 60, 'own chart');
  assert.equal((await rows(adminB, `select * from acc_trial_balance('1990-01-01', core_today(), 1)`)).length, 0);
  const jA = await val(admin, `select id from acc_journals limit 1`);
  const accB = await val(adminB, `select id from acc_accounts where code='100'`);
  await assert.rejects(as(adminB, `insert into acc_journal_lines(journal_id, account_id, debit) values ($1,$2,1)`, [jA, accB]), /another organisation|foreign key|row-level/);
  const jB = await val(adminB, `insert into acc_journals(description) values ('B') returning id`);
  await assert.rejects(as(adminB, `insert into acc_journal_lines(journal_id, account_id, debit) values ($1,(select id from acc_accounts where org_id <> current_org() limit 1),1)`, [jB]), /null value|foreign key|another organisation/);
  await assert.rejects(as(adminB, 'select acc_reverse_journal($1)', [jA]), /not allowed/);
  await assert.rejects(as(adminB, `insert into acc_cash_accounts(name, account_id) values ('x', $1)`, [await acc('102')]), /foreign key|another organisation|row-level/);
});
