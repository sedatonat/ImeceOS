// Rental invoices against our own daily slips, minimum labour of a site and the social security of subcontractors (0148).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const { addDays } = await import('../src/lib/claims.ts');
const { addMonths } = await import('../src/lib/finance.ts');
const R = await import('../src/lib/rental-bills.ts');
const W = await import('../src/lib/labour.ts');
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
const admin = await user('admin', 'admin'), clerk = await user('clerk'), reader = await user('reader');
const org = (await one('select org_id from org_members where user_id=$1', [admin])).org_id, today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d;
const month = addMonths(today.slice(0, 7), -1), first = `${month}-01`, last = addDays(`${today.slice(0, 7)}-01`, -1), days = Number(last.slice(8));
const profile = async (uid, code, keys) => { await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id=$1)`, [uid]);
  const a = (await one('insert into access_profiles(org_id, code, name) values ($1,$2,$2) returning id', [org, code])).id; for (const k of keys) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3) on conflict do nothing', [org, a, k]);
  await db.query('insert into member_profiles(org_id, member_id, profile_id) select m.org_id, m.id, $2 from org_members m where m.user_id=$1', [uid, a]); };
await profile(clerk, 'clerk', ['equipment.rental_bills.change', 'payroll.declarations.view', 'payroll.declarations.change']); await profile(reader, 'reader', []);
const project = async (no, country) => (await one('insert into projects(job_no, name, org_id, country) values ($1,$1,$2,$3) returning id', [no, org, country])).id;
const site = await project('T1', 'TR'), other = await project('T2', 'TR'), abroad = await project('D1', 'DE');
const vendor = async (name, type = 'subcontractor') => (await one('insert into vendors(name, org_id, vendor_type) values ($1,$2,$3) returning id', [name, org, type])).id;
const crane = await vendor('Crane hire'), mason = await vendor('Mason firm');
const cls = (await one('select code, shift_hours::float8 h from eq_classes where org_id is null order by code limit 1'));
let n = 0;
async function rental({ rate = 3000, basis = 'MONTH', on = first, off = null, min = 0, vendor_id = crane, project_id = site } = {}) {
  n++;
  const asset = (await one(`insert into eq_assets(org_id, code, name, class_code) values ($1,$2,$2,$3) returning id`, [org, `M-${n}`, cls.code])).id;
  const id = (await one(`insert into eq_rentals(org_id, number, class_code, description, asset_id, vendor_id, project_id, rate, rate_basis, currency, on_hire, off_hire, min_days, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'EUR',$10,$11,$12,$13) returning id`,
    [org, `R-${n}`, cls.code, `Machine ${n}`, asset, vendor_id, project_id, rate, basis, on, off, min, off ? 'OFF_HIRED' : 'ON_HIRE'])).id;
  return { id, asset };
}
const slip = (asset, day, work, idle = 0, down = 0) => db.query('insert into eq_usage(org_id, asset_id, project_id, work_date, work_hours, standby_hours, breakdown_hours, source) values ($1,$2,$3,$4,$5,$6,$7,$8)', [org, asset, site, day, work, idle, down, 'MANUAL']);
const due = async (uid = clerk) => new Map((await as(uid, 'select rental_id, days, down_days::float8 down, extra_days, no_slip, due::float8 due from eq_rental_due($1)', [month])).map((d) => [d.rental_id, d]));
let bill = 0;
const save = async (uid, lines, p = {}) => (await as(uid, 'select eq_rental_bill_save($1) id', [JSON.stringify({ vendor: crane, period: month, invoice_no: `INV-${++bill}`, invoice_date: last, received_on: today, lines, ...p })]))[0].id;
const decide = async (uid, id, expect = null) => (await as(uid, 'select eq_rental_decide($1,$2) r', [id, expect]))[0].r;
const state = (id) => one('select b.status, b.objected::float8 objected, b.object_by::text object_by, i.status invoice, i.net_amount::float8 net, i.vat_amount::float8 vat, c.amount::float8 claim, c.status claim_status from eq_rental_bills b join invoices i on i.id=b.invoice_id left join vendor_claims c on c.id=b.claim_id where b.id=$1', [id]);

test('our own count: whole months, days on hire, breakdowns not paid, idle hours by their share, the minimum hire', async () => {
  const whole = await rental(), part = await rental({ off: `${month}-10` }), hours = await rental({ basis: 'HOUR', rate: 40 }), least = await rental({ basis: 'DAY', rate: 100, on: `${month}-05`, off: `${month}-08`, min: 10 }), late = await rental({ on: today });
  await slip(whole.asset, `${month}-03`, 0, 0, cls.h); await slip(hours.asset, `${month}-03`, 6, 2); await slip(hours.asset, `${month}-04`, 4);
  const d = await due();
  assert.equal(d.get(whole.id).due, Math.round(3000 * (days - 1) / days * 100) / 100, 'one day broken down'); assert.equal(d.get(whole.id).down, 1);
  assert.equal(d.get(part.id).due, Math.round(3000 * 10 / days * 100) / 100); assert.equal(d.get(hours.id).due, 40 * 11, 'ten hours of work and half of two idle hours');
  assert.equal(d.get(least.id).due, 1000, 'four days on site, ten are owed'); assert.equal(d.get(least.id).extra_days, 6); assert.equal(d.has(late.id), today.slice(0, 7) === month);
  assert.ok(d.get(part.id).no_slip >= 8, 'working days without a slip are counted'); assert.equal((await due(reader)).size, 0, 'nobody else sees the amounts');
  await assert.rejects(save(reader, [{ rental: whole.id, amount: 1 }]), /not authorised/); assert.equal((await as(reader, 'select * from eq_rental_bills')).length, 0);
});

test('an invoice is right, or objected with a claim; the invoice in Cost follows', async () => {
  const a = await rental({ rate: 1000 }), b = await rental({ rate: 2000, off: `${month}-15` }), count = Math.round(2000 * 15 / days * 100) / 100;
  const id = await save(clerk, [{ rental: a.id, amount: 1000 }, { rental: b.id, amount: 2000 }], { vat_pct: 20 }), over = Math.round((2000 - count) * 100) / 100;
  let s = await state(id); assert.deepEqual([s.status, s.invoice, s.net, s.vat, s.object_by], ['open', 'received', 3000, 600, addDays(today, 8)]);
  await assert.rejects(decide(clerk, id, 5), /count has changed/); assert.equal(await decide(clerk, id, over), 'objected');
  s = await state(id); assert.deepEqual([s.status, s.invoice, s.objected, s.claim, s.claim_status], ['objected', 'exception', over, over, 'open']);
  await assert.rejects(decide(clerk, id), /Open it again first/); await assert.rejects(save(clerk, [{ rental: a.id, amount: 1 }], { id }), /Open it again first/);
  await as(clerk, 'select eq_rental_reopen($1)', [id]); s = await state(id); assert.deepEqual([s.status, s.invoice, s.claim], ['open', 'received', null]); assert.equal((await one('select count(*)::int n from vendor_claims')).n, 0, 'the claim goes with it');
  await assert.rejects(save(clerk, [{ rental: a.id, amount: 1000 }, { rental: b.id, amount: 2000, accepted: over }], { id }), /Say why/);
  await save(clerk, [{ rental: a.id, amount: 1000 }, { rental: b.id, amount: 2000, accepted: over, reason: 'Transport' }], { id, invoice_no: 'INV-X', invoice_date: last });
  assert.equal(await decide(clerk, id, 0), 'agreed'); s = await state(id); assert.deepEqual([s.invoice, s.claim], ['matched', null]);
  await db.query(`update invoices set status='approved' where invoice_no='INV-X'`); await assert.rejects(as(clerk, 'select eq_rental_reopen($1)', [id]), /already approved/);
});

test('the same days are not paid twice, other mistakes on paper are refused', async () => {
  const a = await rental({ rate: 900 }), one1 = await save(clerk, [{ rental: a.id, amount: 900 }]), two = await save(clerk, [{ rental: a.id, amount: 900 }]);
  assert.equal(await decide(clerk, one1), 'agreed'); assert.equal(await decide(clerk, two), 'objected'); assert.equal((await state(two)).objected, 900);
  const foreign = await rental({ vendor_id: mason });
  await assert.rejects(save(clerk, [{ rental: foreign.id, amount: 5 }]), /Record not found/); await assert.rejects(save(clerk, []), /Choose the machines/); await assert.rejects(save(clerk, [{ rental: a.id, amount: 5 }], { received_on: addDays(last, -1) }), /before its own date/);
  await assert.rejects(save(clerk, [{ rental: a.id, amount: 0 }]), /Enter the amounts/); await assert.rejects(save(clerk, [{ rental: a.id, amount: 5 }], { invoice_no: 'INV-X' }), /already recorded|duplicate key/);
  const open = await save(clerk, [{ rental: a.id, amount: 5 }]); await as(clerk, 'select eq_rental_bill_drop($1)', [open]); assert.equal((await one('select count(*)::int n from eq_rental_bills where id=$1', [open])).n, 0);
  assert.equal((await one(`select count(*)::int n from invoices where vendor_id=$1`, [crane])).n, 3, 'the deleted one left Cost as well');
  assert.equal((await as(clerk, `update eq_rental_bills set status='open' returning id`)).length, 0, 'only the functions write'); await assert.rejects(as(clerk, `insert into eq_rental_bill_lines(bill_id, rental_id, amount) values ($1,$2,1)`, [two, foreign.id]), /row-level security/);
});

test('screen and database decide by the same rule', () => {
  assert.equal(R.tooMuch(100.5, 100), 0, 'less than one is rounding'); assert.equal(R.tooMuch(120, 100, 15), 5); assert.equal(R.tooMuch(50, -5), 50);
  const line = (o) => ({ bill_id: 'x', rental_id: 'r', amount: 100, accepted: 0, reason: null, due_amount: null, objected: 0, ...o }), b = (o, l) => ({ id: 'b1', period: '2026-11', status: 'open', received_on: '2026-12-02', created_at: 'a', lines: [line(l)], ...o });
  const early = b({ id: 'b0', received_on: '2026-12-01' }), me = b({});
  assert.equal(R.taken([early, me], 'r', '2026-11', me), 100); assert.equal(R.taken([early, me], 'r', '2026-11', early), 0, 'the earlier one is counted first');
  assert.equal(R.check(me, [{ rental_id: 'r', due: 100 }], [early, me])[0].over, 100); assert.equal(R.check(b({ status: 'objected' }, { due_amount: 80, objected: 20 }), [], [])[0].count, 80, 'a decided invoice keeps its count');
});

test('minimum labour: by the progress payments or by the building, against what we and the firms declared', async () => {
  const { id: contract } = await one(`insert into fin_prime_contracts(project_id, number, title, currency, org_id, start_date, end_date, status) values ($1,'C-1','Main','TRY',$2,'2025-03-01','2027-09-30','active') returning id`, [site, org]);
  const sov = (await one(`insert into fin_prime_sov(contract_id, code, description, amount, org_id) values ($1,'1','All works',1000000,$2) returning id`, [contract, org])).id;
  const pay = (await one(`insert into fin_client_billings(contract_id, period_no, period_end, status, org_id) values ($1,1,$2,'certified',$3) returning id`, [contract, last, org])).id;
  await db.query('insert into fin_client_billing_lines(billing_id, sov_id, cum_pct, org_id) values ($1,$2,40,$3)', [pay, sov, org]);
  const row = async (p) => (await as(clerk, 'select project_id, base_total::float8 base_total, base_now::float8 base_now, unit_cost::float8 unit_cost, need_total::float8 need_total, need_now::float8 need_now, own::float8 own, firms::float8 firms, premium_rate::float8 premium_rate from pr_labour_state()')).find((r) => r.project_id === p);
  assert.equal((await row(site)).need_now, null, 'nothing to compare before the ratio is known'); assert.equal(await row(abroad), undefined, 'only sites in Türkiye');
  await as(clerk, `insert into pr_sites(project_id, kind, ratio_code, ratio) values ($1,'contract','building',9)`, [site]);
  let r = await row(site); assert.deepEqual([r.base_total, r.base_now, r.need_total, r.need_now], [1000000, 400000, 67500, 27000], 'nine percent, less a quarter');
  await as(clerk, `insert into pr_sites(project_id, kind, ratio_code, ratio, area_m2, class, started_on, finished_on) values ($1,'building','building',9,1000,'III-B','2025-01-10','2026-06-30')`, [other]);
  r = await row(other); assert.equal(r.unit_cost, 18200, 'the years before the completion'); assert.equal(r.base_total, 18200000);
  await assert.rejects(as(clerk, `insert into pr_sites(project_id, kind, ratio) values ($1,'building',9)`, [abroad]), /check constraint/);
  await as(clerk, `insert into pr_declarations(project_id, vendor_id, period, people, days, base) values ($1,null,$3,10,300,20000), ($1,$2,$3,5,150,6000)`, [site, mason, month]);
  await assert.rejects(as(clerk, `insert into pr_declarations(project_id, period, people, days, base) values ($1,$2,1,30,1)`, [site, month]), /duplicate key/, 'one line of our own in a month');
  r = await row(site); assert.deepEqual([r.own, r.firms], [20000, 6000]); assert.equal(W.siteState(r, { finished_on: null, cleared_on: null }, today).state, 'close', 'a thousand short of 27,000');
  assert.equal((await as(reader, 'select * from pr_labour_state()')).length, 0); assert.equal((await as(reader, 'select * from pr_declarations')).length, 0); await assert.rejects(as(reader, `insert into pr_declarations(project_id, period, people, days, base) values ($1,'2026-01',1,1,1)`, [other]), /row-level security/);
});

test('our own line comes from payroll, by the site on the personnel card', async () => {
  await assert.rejects(as(clerk, 'select pr_take_own($1)', [month]), /no payroll/);
  const man = async (no, p) => (await one('insert into hr_employees(org_id, reg_no, first_name, last_name, start_date, project_id) values ($1,$2,$2,$2,$3,$4) returning id', [org, no, '2025-01-01', p])).id;
  const people = [await man('E1', other), await man('E2', other), await man('E3', null)], run = (await one('insert into pr_runs(org_id, period, created_by) values ($1,$2,$3) returning id', [org, month, admin])).id;
  for (const e of people) await db.query('insert into pr_lines(run_id, employee_id, org_id, days, sgk_base, sgk_employee, sgk_employer) values ($1,$2,$3,30,1000,140,200)', [run, e, org]);
  assert.equal((await as(clerk, 'select pr_take_own($1) n', [month]))[0].n, 1, 'the person without a site is not counted');
  const own = () => one('select people, days, base::float8 base, premium::float8 premium from pr_declarations where project_id=$1 and vendor_id is null and period=$2', [other, month]);
  assert.deepEqual(await own(), { people: 2, days: 60, base: 2000, premium: 680 });
  await db.query('update pr_declarations set paid_on=$1, people=9 where project_id=$2 and vendor_id is null', [today, other]); await as(clerk, 'select pr_take_own($1)', [month]); assert.equal((await own()).people, 9, 'a paid month is left alone');
});

test('who was on site and is not declared: seen in the list and before a payment', async () => {
  const two = addMonths(today.slice(0, 7), -2);
  assert.equal((await one('select pr_due_period() p')).p, two, 'the premium of last month is paid at the end of this one');
  await db.query(`insert into st_crews(org_id, project_id, crew, vendor_id) values ($1,$2,'Masons',$3)`, [org, site, mason]);
  for (const d of ['05', '06']) await db.query(`insert into timesheets(org_id, project_id, work_date, crew, headcount, hours) values ($1,$2,$3,'Masons',10,8)`, [org, site, `${two}-${d}`]);
  const m = (await as(clerk, 'select * from pr_firm_months($1)', [two])).find((x) => x.period === two); assert.deepEqual([m.vendor_id, m.days, m.people, m.man_days], [mason, 2, 10, 20], 'the firm of the crew is enough');
  await db.query(`insert into payment_doc_rules(org_id, kind, applies_to) values ($1,'sgk_month','all')`, [org]);
  const gap = async (p = site) => (await one('select payment_doc_state($1,$2,$3) d', [org, mason, p])).d.find((x) => x.kind === 'sgk_month')?.state;
  assert.equal(await gap(), 'missing'); assert.equal(await gap(other), undefined, 'not on that site, so nothing is asked');
  await as(clerk, `insert into pr_declarations(project_id, vendor_id, period, people, days, base) values ($1,$2,$3,10,20,9000)`, [site, mason, two]); assert.equal(await gap(), 'missing', 'declared, not paid');
  await as(clerk, `update pr_declarations set paid_on=$1 where vendor_id=$2 and period=$3`, [today, mason, two]); assert.equal(await gap(), 'ok');
});

test('the state of a month: due, late, too few people, unpaid', () => {
  const seen = { period: '2026-10', people: 20 }, d = (o) => ({ period: '2026-10', people: 20, paid_on: null, ...o });
  assert.equal(W.declareBy('2026-12', 26), '2027-01-26'); assert.equal(W.payBy('2027-01'), '2027-02-28');
  assert.equal(W.firmState(seen, undefined, '2026-11-26', 26), 'wait'); assert.equal(W.firmState(seen, undefined, '2026-11-27', 26), 'missing'); assert.equal(W.firmState(seen, d({}), '2026-11-28', 26), 'declared'); assert.equal(W.firmState(seen, d({}), '2026-12-01', 26), 'unpaid');
  assert.equal(W.firmState(seen, d({ paid_on: '2026-11-30' }), '2026-12-01', 26), 'ok'); assert.equal(W.firmState(seen, d({ people: 17, paid_on: '2026-11-30' }), '2026-12-01', 26), 'few'); assert.equal(W.firmState(undefined, undefined, '2026-12-01', 26), 'none');
  const r = { need_total: 100, need_now: 40, own: 60, firms: 0 };
  assert.equal(W.siteState(r, { finished_on: null, cleared_on: null }, '2026-12-01').state, 'enough'); assert.deepEqual(W.siteState(r, { finished_on: '2026-11-30', cleared_on: null }, '2026-12-01'), { state: 'short', need: 100, gap: 40 }, 'a finished job is measured as a whole');
  assert.equal(W.siteState({ ...r, own: 120 }, { finished_on: '2026-11-30', cleared_on: null }, '2026-12-01').state, 'letter'); assert.equal(W.siteState(r, { finished_on: '2026-11-30', cleared_on: '2026-12-01' }, '2026-12-01').state, 'cleared'); assert.equal(W.siteState(r, undefined, '2026-12-01').state, 'setup');
});

test('files of a declaration are seen by those who see the declaration', async () => {
  const { id } = await one('select id from pr_declarations where vendor_id=$1 limit 1', [mason]);
  const add = (uid, type, doc) => as(uid, `insert into attachments(doc_type, doc_id, file_name, storage_path, uploaded_by, org_id) values ($1,$2,'a.pdf',$5,$3,$4) returning id`, [type, doc, uid, org, `${org}/${type}/${doc}.pdf`]);
  await add(clerk, 'pr_declaration', id); assert.equal((await as(clerk, `select 1 from attachments where doc_type='pr_declaration'`)).length, 1); assert.equal((await as(reader, `select 1 from attachments where doc_type='pr_declaration'`)).length, 0);
  await assert.rejects(add(reader, 'pr_declaration', id), /row-level security/); await add(clerk, 'pr_site', site);
});
