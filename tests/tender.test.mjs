// Tender and estimating (0141): who sees and changes what, the decision, the bill built on our own production, the hand-over and the reminders.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const lib = await import('../src/lib/tender.ts');
const { addDays } = await import('../src/lib/claims.ts');
const { TR } = await import('../src/locales/tr/index.ts');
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
const admin = await user('admin', 'admin'), site = await user('site'), estimator = await user('estimator');
const org = (await one('select id from organizations')).id;
const today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, D = (n) => addDays(today, n);
// "site" works on projects and knows nothing of tenders; "estimator" prices and prepares, but does not decide.
const PRICE = 'procurement.po_line.unit_price.view';
await db.query(`delete from profile_permissions where (permission like 'tender.%' or permission like 'maliyet.opportunities.%' or permission='${PRICE}') and profile_id in (select id from access_profiles where code='standard')`);
await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id = any($1)) and profile_id in (select id from access_profiles where code='org_admin')`, [[site, estimator]]);
const desk = (await one(`insert into access_profiles(org_id, code, name) values ($1,'desk','Estimating desk') returning id`, [org])).id;
for (const k of ['tender.tenders.view', 'tender.tenders.change', 'tender.prices.change', PRICE]) await db.query('insert into profile_permissions(org_id, profile_id, permission) values ($1,$2,$3)', [org, desk, k]);
await db.query('insert into member_profiles(org_id, member_id, profile_id) select org_id, id, $2 from org_members where user_id=$1', [estimator, desk]);
const allow = (...keys) => Promise.all(keys.map((k) => db.query(`insert into profile_permissions(org_id, profile_id, permission) select org_id, id, $2 from access_profiles where org_id=$1 and code='standard'`, [org, k])));
const p1 = (await one(`insert into projects(job_no, name) values ('40001','Bridge') returning id`)).id, p2 = (await one(`insert into projects(job_no, name) values ('40002','Road') returning id`)).id;
const tender = async (uid, title, o = {}) => (await as(uid, `insert into crm_tenders(title, client, stage, due_date, currency) values ($1,'A client',$2,$3,'TRY') returning id`, [title, o.stage ?? 'lead', o.due ?? D(30)]))[0].id;
const see = async (uid, id) => (await as(uid, 'select * from v_td_tenders where id=$1', [id]))[0];
let t1;

test('people without the permission do not see a tender; the estimator prepares it but cannot decide', async () => {
  t1 = await tender(estimator, 'Bridge over the river');
  await as(estimator, `insert into td_files(tender_id, kind, scores) values ($1,'public','{"payer":5}')`, [t1]);
  assert.equal(await see(site, t1), undefined);
  assert.deepEqual((await as(site, 'select 1 from td_files')).length, 0);
  await assert.rejects(as(site, `insert into crm_tenders(title, client) values ('x','y')`), /row-level security/);
  await assert.rejects(as(site, `insert into td_notes(tender_id, body) values ($1,'x')`, [t1]), /row-level security/);
  await assert.rejects(as(estimator, `update td_files set decision='go' where tender_id=$1`, [t1]), /not allowed to decide/);
  assert.deepEqual(((await as(estimator, `select core_my_rights('tender') r`))[0]).r, ['tender.prices.change', 'tender.tenders.change', 'tender.tenders.view']);
  assert.deepEqual((await as(site, `select core_my_rights('tender') r`))[0].r, []);
});

test('the stage follows the decision; "we do not bid" is not a lost job', async () => {
  await as(admin, `update td_files set decision='no_go', decision_note='No capacity' where tender_id=$1`, [t1]);
  let t = await see(admin, t1);
  assert.deepEqual([t.stage, t.decision, t.decided_by], ['declined', 'no_go', admin]);
  await as(admin, `update td_files set decision='open' where tender_id=$1`, [t1]);
  t = await see(admin, t1);
  assert.deepEqual([t.stage, t.decided_by, t.decided_on], ['lead', null, null]);
  await as(admin, `update td_files set decision='go' where tender_id=$1`, [t1]);
  assert.equal((await see(estimator, t1)).stage, 'preparing');
});

test('the list counts what is late and which of our papers end before the bid day', async () => {
  const paper = async (days) => (await one(`insert into ct_papers(org_id, kind, title, expires_on) values ($1,'permit',$2,$3) returning id`, [org, `Paper ${days}`, D(days)])).id;
  await as(estimator, `insert into td_tasks(tender_id, title, due_on, paper_id, status) values ($1,'A',$2,null,'open'), ($1,'B',$3,$4,'done'), ($1,'C',$3,$5,'open'), ($1,'D',$2,$4,'not_needed')`, [t1, D(-2), D(10), await paper(12), await paper(90)]);
  const t = await see(estimator, t1);
  assert.deepEqual([t.tasks, t.tasks_done, t.tasks_late, t.papers_lapsing], [3, 1, 1, 1]);
  assert.equal((await as(estimator, `select done_on::text d from td_tasks where tender_id=$1 and title='B'`, [t1]))[0].d, today);
  await as(estimator, `update td_tasks set status='open' where tender_id=$1 and title='B'`, [t1]);
  assert.equal((await as(estimator, `select done_on from td_tasks where tender_id=$1 and title='B'`, [t1]))[0].done_on, null);
});

test('the bill: closed to those who may not see prices, and its settings to those who do not price', async () => {
  await as(estimator, `update td_files set labour_rate=300, overhead_pct=10, risk_pct=5, profit_pct=8 where tender_id=$1`, [t1]);
  await as(estimator, `insert into td_items(tender_id, sort, code, section, description, unit, qty, work_code, labour_hours, material, machine, subcontract) values
    ($1,1,'1','A','Formwork','m2',100,'03',2,50,null,null), ($1,2,'2','A','Concrete','m3',40,'03',null,2000,100,null), ($1,3,'3','B','Paint','m2',10,null,null,null,null,80), ($1,4,'4','B','Doors','pcs',5,null,null,null,null,null)`, [t1]);
  const t = await see(estimator, t1);
  assert.deepEqual([t.items, t.unpriced, Number(t.direct)], [4, 1, 100 * 650 + 40 * 2100 + 800]);
  await allow('tender.tenders.view', 'tender.tenders.change');
  assert.equal((await as(site, 'select 1 from td_items')).length, 0, 'the permission alone does not open prices');
  assert.equal(await see(site, t1), undefined);
  await allow(PRICE);
  assert.equal((await as(site, 'select 1 from td_items')).length, 4);
  await assert.rejects(as(site, `insert into td_items(tender_id, description) values ($1,'x')`, [t1]), /row-level security/);
  await assert.rejects(as(site, 'update td_files set profit_pct=1 where tender_id=$1', [t1]), /not allowed to change the tender price/);
  await db.query(`delete from profile_permissions where (permission like 'tender.%' or permission='${PRICE}') and profile_id in (select id from access_profiles where code='standard')`);
});

test('our own production: hours of the crews divided by the quantity of the daily reports', async () => {
  const report = (await one(`insert into daily_reports(project_id, report_date) values ($1,$2) returning id`, [p2, D(-3)])).id;
  await db.query(`insert into daily_report_lines(report_id, category, description, qty, unit, wps_code) values ($1,'progress','Formwork',50,'m2','03'), ($1,'progress','Formwork',30,'m2','03.01'), ($1,'issue','Rain',null,null,null)`, [report]);
  await db.query(`insert into timesheets(project_id, work_date, crew, wps_code, headcount, hours) values ($1,$2,'A','03.01',10,9), ($1,$3,'A','03',10,8), ($1,$3,'A','04',10,8)`, [p2, D(-3), D(-2)]);
  const r = await as(admin, `select unit, qty, hours, per_unit from td_own_rates('03')`);
  assert.deepEqual(r.map((x) => [x.unit, Number(x.qty), Number(x.hours), Number(x.per_unit)]), [['m2', 80, 170, 2.125]]);
  assert.equal((await as(admin, `select 1 from td_own_rates('')`)).length, 0);
});

test('hand-over: only a won job, only once, never over an existing budget; the cost becomes the budget', async () => {
  await as(estimator, `insert into td_notes(tender_id, kind, body) values ($1,'assumption','Power is free of charge'), ($1,'promise','Opens in May')`, [t1]);
  await assert.rejects(as(admin, 'select td_hand_over($1,$2)', [t1, p1]), /Only a won tender/);
  await as(admin, `update crm_tenders set stage='won' where id=$1`, [t1]);
  await assert.rejects(as(estimator, 'select td_hand_over($1,$2)', [t1, p1]), /not authorised/);
  await assert.rejects(as(admin, 'update td_files set project_id=$2 where tender_id=$1', [t1, p1]), /its own button/);
  await db.query(`insert into budget_lines(org_id, project_id, wps_code, cost_code, description, original_amount, currency) values ($1,$2,'01','01','Old',1,'TRY')`, [org, p2]);
  await assert.rejects(as(admin, 'select td_hand_over($1,$2)', [t1, p2]), /already has a budget/);
  await db.query(`insert into work_items(code, name, org_id) values ('03','Structural works',null) on conflict (code) do update set name = excluded.name, org_id = null`);   // a standard work item, shared by all companies
  assert.equal((await as(admin, 'select td_hand_over($1,$2) n', [t1, p1]))[0].n, 6);
  assert.deepEqual((await db.query(`select distinct description from budget_lines where project_id=$1 and wps_code='03'`, [p1])).rows.map((x) => x.description), ['Structural works']);
  const b = Object.fromEntries((await db.query('select wps_code||cost_type||description k, original_amount v from budget_lines where project_id=$1', [p1])).rows.map((x) => [x.k, Number(x.v)]));
  const direct = 100 * 650 + 40 * 2100 + 800, sum = Object.values(b).reduce((a, x) => a + x, 0);
  assert.equal(Math.round(sum), Math.round(direct * 1.15), 'direct cost, general costs and risk; no profit');
  assert.deepEqual(Object.entries(b).filter(([k]) => /LAB|MAT|EQP|SUB/.test(k)).map(([k, v]) => [k.slice(0, 5), v]).sort(), [['00SUB', 800], ['03EQP', 4000], ['03LAB', 60000], ['03MAT', 85000]]);
  await assert.rejects(as(admin, 'select td_hand_over($1,$2)', [t1, p1]), /already been handed over/);
});

test('the site reads the assumptions without any right on tenders, and says so', async () => {
  const notes = await as(site, 'select id, body from td_notes where project_id=$1 order by body', [p1]);
  assert.deepEqual(notes.map((x) => x.body), ['Opens in May', 'Power is free of charge']);
  await as(site, 'select td_note_seen($1)', [notes[0].id]);
  assert.deepEqual(await one('select seen_by, seen_on::text d from td_notes where id=$1', [notes[0].id]), { seen_by: site, d: today });
  await as(estimator, `insert into td_notes(tender_id, kind, body) values ($1,'risk','Late flood')`, [t1]);
  assert.equal((await as(site, 'select 1 from td_notes where project_id=$1', [p1])).length, 3, 'a note written later reaches the site too');
  const t2 = await tender(admin, 'Road without a budget', { stage: 'won' });
  await as(admin, `insert into td_items(tender_id, description, qty, material) values ($1,'Asphalt',1,5)`, [t2]);
  assert.equal((await as(admin, 'select td_hand_over($1,$2,false) n', [t2, p2]))[0].n, 0);
  assert.equal((await one('select count(*)::int n from budget_lines where project_id=$1', [p2])).n, 1);
});

test('reminders go to the person in charge, once a day at most, and stop when the bid is in', async () => {
  const t = await tender(admin, 'Harbour', { stage: 'preparing', due: D(7) });
  await as(admin, 'insert into td_files(tender_id, lead_id, questions_by, valid_until) values ($1,$2,$3,$4)', [t, estimator, D(3), D(1)]);
  await as(admin, `insert into td_tasks(tender_id, title, due_on, owner_id) values ($1,'Bond',$2,$3), ($1,'Late one',$4,null), ($1,'Later',$5,$3)`, [t, today, site, D(-7), D(5)]);
  await db.query('select td_remind()'); await db.query('select td_remind()');
  const got = (await db.query(`select user_id, title from notifications where link=$1 order by title`, [`/app/tender/${t}`])).rows;
  assert.deepEqual(got.map((x) => [x.user_id === site ? 'site' : 'lead', x.title]), [['lead', 'Bid day in 7 days: Harbour'], ['lead', 'Last day for questions in 3 days: Harbour'], ['site', 'Tender task is due today: Bond · Harbour'], ['lead', 'Tender task is late: Late one · Harbour']]);
  await as(admin, `update crm_tenders set stage='submitted' where id=$1`, [t]);
  await db.query('delete from notifications'); await db.query('select td_remind()');
  assert.deepEqual((await db.query('select title from notifications where link=$1', [`/app/tender/${t}`])).rows.map((x) => x.title), ['Last day of our offer in 1 days: Harbour']);
});

test('another organisation sees nothing and gets the module of its own', async () => {
  const o = (await one(`insert into organizations(name) values ('Second') returning id`)).id;
  assert.equal((await one(`select count(*)::int n from access_profiles where org_id=$1 and code='tender_staff'`, [o])).n, 1);
  const boss = await user('boss');
  await db.query('delete from org_members where user_id=$1', [boss]);
  const m = (await one(`insert into org_members(org_id, user_id, status) values ($1,$2,'active') returning id`, [o, boss])).id;
  await db.query(`insert into member_profiles(org_id, member_id, profile_id) select $1, $2, id from access_profiles where org_id=$1 and code='org_admin'`, [o, m]);
  assert.equal((await as(boss, 'select current_org() o'))[0].o, o);
  for (const x of ['v_td_tenders', 'td_files', 'td_tasks', 'td_questions', 'td_notes', 'td_items']) assert.equal((await as(boss, `select 1 from ${x}`)).length, 0, x);
});

test('the score: heavy questions count most, one bad answer there stops a quick yes', () => {
  const all = (v) => Object.fromEntries(lib.QUESTIONS.map((q) => [q.k, v]));
  assert.deepEqual([lib.scoreOf({}).value, lib.scoreOf(all(5)).value, lib.scoreOf(all(1)).value, lib.scoreOf(all(3)).advice], [null, 100, 0, 'talk']);
  assert.equal(lib.scoreOf({ payer: 5, funds: 5 }).advice, null, 'two answers are not enough for a suggestion');
  assert.deepEqual([lib.scoreOf({ ...all(5), payer: 1 }).advice, lib.scoreOf({ ...all(5), payer: 1, funds: 1 }).advice, lib.scoreOf(all(4)).advice], ['talk', 'no_go', 'go']);
});

test('a bill copied from Excel: titles in either language, sections, and rows without a quantity', () => {
  const a = lib.parseBill('SIRA NO\tİŞİN CİNSİ\tBİRİM\tMİKTAR\n\tA. Toprak\t\t\n1\tKazı\tm3\t1.250,50\n2\tDolgu\tm3\t\n\tB. Beton\t\t\n3\tC30 beton\tm3\t80', 'tr');
  assert.deepEqual(a.items, [{ code: '1', section: 'A. Toprak', description: 'Kazı', unit: 'm3', qty: 1250.5 }, { code: '3', section: 'B. Beton', description: 'C30 beton', unit: 'm3', qty: 80 }]);
  assert.deepEqual(a.skipped, [{ line: 4, text: 'Dolgu' }]);
  const b = lib.parseBill('Quantity\tUNIT\tDESCRIPTION\tItem\n1,200.5\tm\tPipe DN200\tP-1', 'en');
  assert.deepEqual(b.items, [{ code: 'P-1', section: null, description: 'Pipe DN200', unit: 'm', qty: 1200.5 }]);
  assert.deepEqual(lib.parseBill('4.1\tİç kapı, ahşap\tadet\t12\t1.500,00', 'tr').items, [{ code: '4.1', section: null, description: 'İç kapı, ahşap', unit: 'adet', qty: 12 }]);
  assert.equal(lib.parseBill('hello', 'en').items.length, 0);
});

test('the printed bill adds up: the unit price is rounded before it is multiplied', () => {
  const r = { labour_rate: 300, overhead_pct: 10, risk_pct: 5, profit_pct: 8 }, item = (id, qty, o) => ({ id, sort: 0, code: null, section: null, description: id, unit: 'm', qty, work_code: null, labour_hours: null, material: null, machine: null, subcontract: null, source: null, source_note: null, ...o });
  const items = [item('a', 3, { labour_hours: 0.333 }), item('b', 1000, { material: 10 }), item('c', 7, {})];
  assert.equal(Math.round(lib.factorOf(r) * 1000) / 1000, 1.242);
  assert.deepEqual(lib.offerLine(items[0], r), { price: 124.08, amount: 372.24 });
  assert.equal(lib.offerTotal(items, r), 372.24 + 12420);
  const t = lib.totalsOf(items, r);
  assert.deepEqual([t.unpriced, Math.round(t.direct), Math.round(t.cost), Math.round(t.bid)], [1, 10300, 11845, 12792]);
  assert.deepEqual([...lib.heavyItems(items, r)], ['b']);
});

test('what past tenders teach, and every sentence of the module in both languages', async () => {
  const list = [['won', 'TR'], ['lost', 'TR'], ['lost', 'TR'], ['won', 'IQ'], ['declined', 'IQ'], ['lead', 'IQ']].map(([stage, country]) => ({ stage, country, amount: 100 }));
  assert.deepEqual(lib.winBy(list, (t) => t.country, (t) => t.amount), [{ key: 'TR', bids: 3, won: 1, pct: 33, value: 100 }, { key: 'IQ', bids: 1, won: 1, pct: 100, value: 100 }]);
  assert.deepEqual([lib.gapOf({ amount: 125, winner_amount: 100 }), lib.gapOf({ amount: 107, winner_amount: null })], [25, null]);
  assert.equal(lib.median([4, 1, 9, 2]), 3);
  const pub = lib.usualTasks('public'), priv = lib.usualTasks('private');
  assert.ok(pub.length > 10 && priv.length > 8 && pub.every((t) => t.before >= 1));
  assert.deepEqual([...lib.QUESTIONS.flatMap((q) => [q.q, q.low, q.high]), ...Object.values(lib.STAGE_NAME)].filter((k) => !(k in TR)), []);
});
