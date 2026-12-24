// Contracts and claims (0140): time limits from the contract, letters that stop the clock, verbal instructions, papers, disputes and reminders.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';

const lib = await import('../src/lib/claims.ts');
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
const admin = await user('admin', 'admin'), clerk = await user('clerk');
const org = (await one('select id from organizations')).id;
const today = (await one(`select (now() at time zone 'Europe/Istanbul')::date::text d`)).d, D = (n) => lib.addDays(today, n);
const project = async (no) => (await one(`insert into projects(job_no, name) values ($1, $1) returning id`, [no])).id;
const p1 = await project('30001'), p2 = await project('30002');
const contract = async (p, no, end) => (await one(`insert into fin_prime_contracts(project_id, number, title, client_name, start_date, end_date) values ($1,$2,$2,'Client',$3,$4) returning id`, [p, no, D(-300), end])).id;
const k1 = await contract(p1, 'PC-1', D(20)), k2 = await contract(p2, 'PC-2', D(200));
const dcOrg = (await one(`select id from dc_orgs limit 1`))?.id ?? (await one(`insert into dc_orgs(name, code) values ('We', 'WE') returning id`)).id;
const event = async (p, no, aware) => (await as(admin, `insert into fin_change_events(project_id, number, title, origin, aware_date) values ($1,$2,$2,'SITE',$3) returning id, notice_days, notice_due::text`, [p, no, aware]))[0];
const claim = async (id) => (await as(admin, `select step, due::text, notice_date::text, claim_status, submitted_on::text, evidence from v_ct_claims where id=$1`, [id]))[0];
let n = 0;
const mail = async (p, status, on = today) => (await one(`insert into dc_mail(project_id, number, mail_type, subject, from_user, from_org, status, sent_at, created_by) values ($1,$2,'LET','x',$3,$4,$5,$6::date + time '12:00',$3) returning id`, [p, `L-${++n}`, admin, dcOrg, status, on])).id;
const letter = (m, purpose, o) => as(admin, 'insert into ct_letters(mail_id, event_id, instruction_id, purpose) values ($1,$2,$3,$4)', [m, o.event ?? null, o.instruction ?? null, purpose]);
let e1, e2, i1;

test('a new event starts with the notice period of its contract', async () => {
  await as(admin, `insert into ct_terms(contract_id, form, notice_days, claim_days, answer_days, confirm_days) values ($1,'public',20,null,null,15)`, [k1]);
  await as(admin, `insert into ct_terms(contract_id, form, notice_days, claim_days, answer_days, confirm_days, silence_days, silence_means) values ($1,'fidic2017',28,84,42,1,7,'withdrawn')`, [k2]);
  assert.equal((await one('select project_id from ct_terms where contract_id=$1', [k2])).project_id, p2);
  e1 = await event(p1, 'CE-1', D(-5)); e2 = await event(p2, 'CE-2', D(-30));
  assert.deepEqual([e1.notice_days, e1.notice_due, e2.notice_days, e2.notice_due], [20, D(15), 28, D(-2)]);
  assert.deepEqual([(await claim(e1.id)).step, (await claim(e2.id)).due], ['notice', D(-2)]);
});

test('a draft changes nothing; when it is sent its place in the file moves on and the clock stops', async () => {
  const d = await mail(p2, 'draft'), s = await mail(p2, 'sent', D(-1));
  await letter(d, 'notice', { event: e2.id });
  assert.equal((await claim(e2.id)).step, 'notice');
  await as(admin, 'select ct_letter_moved($1,$2)', [d, s]);
  assert.deepEqual(await claim(e2.id), { step: 'detail', due: D(54), notice_date: D(-1), claim_status: 'notified', submitted_on: null, evidence: 0 });
  await assert.rejects(as(clerk, 'select ct_letter_moved($1,$2)', [d, s]), /Record not found/);
  await assert.rejects(letter(await mail(p1, 'sent'), 'detail', { event: e2.id }), /another project/);
  await letter(await mail(p2, 'sent'), 'detail', { event: e2.id });
  assert.deepEqual(await claim(e2.id), { step: 'answer', due: D(42), notice_date: D(-1), claim_status: 'submitted', submitted_on: today, evidence: 0 });
});

test('an effect that goes on asks for a monthly update, then for the final claim', async () => {
  await as(admin, 'update ct_claims set continuing=true where event_id=$1', [e2.id]);
  assert.equal((await claim(e2.id)).step, 'update');
  await letter(await mail(p2, 'sent'), 'update', { event: e2.id });
  await as(admin, 'update ct_claims set effects_end_on=$2 where event_id=$1', [e2.id, today]);
  const c = await claim(e2.id);
  assert.deepEqual([c.step, c.due], ['final', D(28)]);
  await letter(await mail(p2, 'sent'), 'final', { event: e2.id });
  assert.equal((await claim(e2.id)).step, 'answer');
  await as(admin, `update fin_change_events set claim_status='agreed' where id=$1`, [e2.id]);
  assert.equal((await claim(e2.id)).step, null);
});

test('a verbal instruction: number, day it must be in writing, silence after the letter', async () => {
  i1 = (await as(clerk, `insert into ct_instructions(project_id, given_on, given_by, instruction, affects_cost) values ($1,$2,'Engineer','Move the wall',true) returning id, number, confirm_due::text`, [p2, D(-1)]))[0];
  assert.match(i1.number, /^VI-\d{4}-0001$/);
  assert.equal(i1.confirm_due, today);
  await assert.rejects(as(clerk, `insert into ct_instructions(project_id, given_on, given_by, instruction) values ($1,$2,'E','x')`, [p2, D(2)]), /future/);
  await assert.rejects(as(clerk, `update ct_instructions set event_id=$2 where id=$1`, [i1.id, e1.id]), /another project/);
  assert.equal((await as(clerk, `delete from ct_instructions where id=$1 returning id`, [i1.id])).length, 0);
  await letter(await mail(p2, 'sent'), 'confirm', { instruction: i1.id });
  assert.deepEqual(await one('select status, confirmed_on::text, silence_due::text from ct_instructions where id=$1', [i1.id]), { status: 'sent', confirmed_on: today, silence_due: D(7) });
});

test('without the permissions nothing is written, and disputes are not even seen', async () => {
  await db.query(`delete from profile_permissions where permission like 'contracts.%' and profile_id in (select id from access_profiles where code='standard')`);
  await db.query(`delete from member_profiles where member_id in (select id from org_members where user_id=$1) and profile_id in (select id from access_profiles where code='org_admin')`, [clerk]);
  const c = (await as(admin, `insert into ct_cases(kind, other_party, subject, amount, next_on) values ('lawsuit','A company','Unpaid work',1000,$1) returning id, number`, [D(3)]))[0];
  assert.match(c.number, /^DV-\d{4}-001$/);
  await as(admin, `insert into ct_case_steps(case_id, happened_on, body) values ($1,$2,'Petition filed')`, [c.id, today]);
  await db.query(`insert into attachments(doc_type, doc_id, file_name, storage_path) values ('ct_case',$1,'a.pdf','x/a.pdf')`, [c.id]);
  assert.deepEqual([(await as(clerk, 'select 1 from ct_cases')).length, (await as(clerk, 'select 1 from ct_case_steps')).length, (await as(clerk, `select 1 from attachments where doc_type='ct_case'`)).length], [0, 0, 0]);
  assert.equal((await as(admin, `select 1 from attachments where doc_type='ct_case'`)).length, 1);
  await assert.rejects(as(clerk, `insert into ct_papers(kind, title) values ('permit','x')`), /row-level security/);
  await assert.rejects(as(clerk, `insert into ct_evidence(event_id, kind, label) values ($1,'other','x')`, [e1.id]), /row-level security/);
  await assert.rejects(as(clerk, `insert into attachments(doc_type, doc_id, file_name, storage_path) values ('ct_claim',$1,'b.pdf','x/b.pdf')`, [e1.id]), /row-level security/);
});

test('renewing a paper keeps the old one and needs a later end date', async () => {
  const p = (await as(admin, `insert into ct_papers(kind, title, ref_no, expires_on, amount, currency, consequence, owner_id) values ('insurance','All risk','P-1',$1,10,'TRY','No cover',$2) returning id`, [D(10), admin]))[0].id;
  await assert.rejects(as(admin, 'select ct_paper_renew($1,$2,$3,$4,$5)', [p, 'P-2', today, D(9), null]), /later than the old one/);
  const q = (await as(admin, 'select ct_paper_renew($1,$2,$3,$4,$5) id', [p, 'P-2', today, D(14), null]))[0].id;
  assert.deepEqual(await one('select status, ref_no, amount::float, consequence, renewed_from from ct_papers where id=$1', [q]), { status: 'active', ref_no: 'P-2', amount: 10, consequence: 'No cover', renewed_from: p });
  assert.equal((await one('select status from ct_papers where id=$1', [p])).status, 'renewed');
  await assert.rejects(as(admin, 'select ct_paper_renew($1,$2,$3,$4,$5)', [p, 'P-3', today, D(30), null]), /Record not found/);
});

test('every date in one list; the person in charge is reminded once', async () => {
  await as(admin, `insert into ct_claims(event_id, owner_id) values ($1,$2)`, [e1.id, clerk]);
  await as(admin, `update fin_change_events set aware_date=$2 where id=$1`, [e1.id, D(-6)]);      // notice due in 14 days
  await as(admin, `update ct_cases set owner_id=$1`, [admin]);
  const kinds = (await as(admin, 'select kind, step, due::text from ct_deadlines()')).map((r) => `${r.kind}:${r.step}:${lib.dayDiff(today, r.due)}`).sort();
  assert.deepEqual(kinds, ['case:lawsuit:3', 'claim:notice:14', 'contract:completion:20', 'contract:completion:200', 'instruction:silence:7', 'paper:insurance:14']);
  assert.ok(!(await as(clerk, 'select kind from ct_deadlines()')).some((r) => r.kind === 'case'));
  assert.equal((await one('select ct_remind() n')).n, 4);
  assert.equal((await one('select ct_remind() n')).n, 0);
  assert.equal((await one(`select count(*)::int n from notifications where user_id=$1 and title='Time limit in 14 days: CE-1'`, [clerk])).n, 1);
});

test('the day by day record of the site', async () => {
  await db.query(`insert into daily_reports(project_id, report_date, work_stopped_hours, delays, weather) values ($1,$2,6,'Rain','rain')`, [p1, D(-2)]);
  const days = await as(admin, 'select day::text, stopped::float, delays from ct_claim_days($1,$2,$3)', [e1.id, D(-3), D(-1)]);
  assert.deepEqual(days, [{ day: D(-3), stopped: null, delays: null }, { day: D(-2), stopped: 6, delays: 'Rain' }, { day: D(-1), stopped: null, delays: null }]);
  assert.equal(lib.lostDays(days), 0.6);
});

test('the phone records an instruction once, with its photo, only for those who may', async () => {
  const id = randomUUID(), at = new Date().toISOString(), data = { project: p2, who: 'Müşavir şefi', side: 'consultant', text: 'C aksındaki bölmeyi iki metre kaydırın', cost: true };
  const send = async (uid, d, x = randomUUID()) => (await as(uid, `select field_submit($1,'instruction',$2,$3) r`, [x, d, at]))[0].r;
  assert.equal((await as(admin, 'select field_start() r'))[0].r.can.instruction, true);
  assert.equal((await as(clerk, 'select field_start() r'))[0].r.can.instruction, false);
  const a = await send(admin, data, id), b = await send(admin, data, id);
  assert.deepEqual(a, b);
  assert.equal(a.type, 'ct_instruction');
  assert.deepEqual(await one('select given_role, affects_cost, affects_time, given_on::text, confirm_due::text from ct_instructions where id=$1', [a.record]), { given_role: 'consultant', affects_cost: true, affects_time: false, given_on: today, confirm_due: D(1) });
  await as(admin, 'select field_photo($1,$2,10)', [id, `${org}/ct_instruction/${a.record}/${id}-0.jpg`]);
  assert.equal((await one('select count(*)::int n from attachments where doc_id=$1', [a.record])).n, 1);
  await assert.rejects(send(admin, { ...data, who: ' ' }), /who gave the instruction/);
  await assert.rejects(send(clerk, data));
  await assert.rejects(as(admin, `select field_submit($1,'other','{}',$2)`, [randomUUID(), at]), /Unknown record type/);
  await db.query('delete from ct_instructions where id=$1', [a.record]);
});

test('an organisation opened later gets the same department profile', async () => {
  const o = (await one(`insert into organizations(name) values ('Second') returning id`)).id;
  assert.equal((await one(`select count(*)::int n from profile_permissions pp join access_profiles a on a.id=pp.profile_id where a.org_id=$1 and a.code='contracts_staff'`, [o])).n, 7);
});

test('stages, penalty, groups and loss texts', () => {
  const c = { id: 'x', project_id: 'p', number: 'CE-1', title: 't', status: 'open', aware_date: '2026-01-01', notice_due: '2026-01-29', notice_date: '2026-02-03', claim_status: 'notified', continuing: false, effects_end_on: null, submitted_on: null, last_update_on: null, final_on: null, answered_on: null, claim_days: 84, answer_days: 42, step: 'detail', due: '2026-03-26' };
  assert.deepEqual(lib.stagesOf(c, '2026-03-01').map((s) => s.state), ['done', 'late', 'current', 'todo', 'todo']);
  assert.deepEqual(lib.stagesOf(c, '2026-04-01')[2], { key: 'detail', label: 'Detailed claim', on: null, due: '2026-03-26', state: 'late' });
  assert.deepEqual(lib.penalty({ end: '2027-09-30', granted: 14, forecast: '2027-10-20', amount: 1000, ratePct: 0.1, capPct: 10 }), { end: '2027-10-14', days: 6, amount: 6, capped: false });
  assert.deepEqual(lib.penalty({ end: '2027-01-01', granted: 0, forecast: '2027-12-31', amount: 1000, ratePct: 0.1, capPct: 10 }), { end: '2027-01-01', days: 364, amount: 100, capped: true });
  const g = lib.groupDeadlines([{ kind: 'official', due: '2026-01-01' }, { kind: 'claim', due: '2025-12-01' }, { kind: 'claim', due: '2026-01-05' }, { kind: 'paper', due: '2026-01-15' }, { kind: 'bond', due: '2026-02-20' }], '2026-01-10');
  assert.deepEqual([g.late.map((d) => `${d.kind}${d.left}`), g.week.map((d) => d.left), g.month.map((d) => d.kind)], [['claim-5', 'claim-40', 'official-9'], [5], []]);
  assert.match(lib.lossOf({ kind: 'claim', step: 'notice' }, 'public'), /extra time/);
});

test('site days: the weekly rest day is not a missing report, "no delay" is not a trace, a clause is only its number', () => {
  const days = Array.from({ length: 28 }, (_, i) => { const day = lib.addDays('2026-11-02', i), w = new Date(`${day}T12:00:00Z`).getUTCDay(); return { day, report_id: w === 0 || i === 3 ? null : 'r' }; }); // 2 November 2026 is a Monday
  assert.deepEqual([...lib.restDays(days)], [0]);
  assert.deepEqual([...lib.restDays(days.map((d) => ({ ...d, report_id: null })))], [], 'no reports at all: nothing is a rest day');
  assert.deepEqual(['Gecikme yok.', 'No delay', '', null, 'Malzeme gecikti'].map(lib.saysDelay), [false, false, false, false, true]);
  assert.deepEqual(['Madde 14.3', 'Clause 20.2', ' 29 ', 'Sub-Clause 8.5'].map(lib.clauseNo), ['14.3', '20.2', '29', '8.5']);
});

test('letters: every sentence exists in both languages and carries the facts', () => {
  const src = readFileSync(new URL('../src/lib/claims.ts', import.meta.url), 'utf8');
  const keys = [...src.matchAll(/\b(?:t|tx)\((?:[^'()]*\? )?'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
  assert.ok(keys.length > 40);
  assert.deepEqual(keys.filter((k) => !(k in TR)), []);
  for (const o of [lib.FORMS, lib.KIND_NAME, lib.PAPER_KINDS, lib.CASE_KINDS, lib.CASE_STATUS, lib.CASE_STEPS, lib.GIVEN_BY, lib.INSTRUCTION_STATUS, lib.CLAIM_STATUS, lib.EVIDENCE, lib.STEP_NAME, lib.LETTER_NAME]) for (const v of Object.values(o)) if (!v.startsWith('FIDIC')) assert.ok(v in TR, v);
  const d = { number: 'CE-7', title: 'Flood', clause: '20.2', aware: '2026-01-05', days: 12, amount: '10 USD', evidence: [{ happened_on: '2026-01-06', label: 'Daily report' }], claimDue: '2026-03-30' };
  const en = lib.letterText('detail', d, 'en'), tr = lib.letterText('notice', d, 'tr');
  assert.match(en.body, /clause 20\.2[\s\S]*05\.01\.2026[\s\S]*12 days[\s\S]*10 USD[\s\S]*06\.01\.2026 · Daily report/);
  assert.match(tr.subject, /Flood \(CE-7\)$/);
  assert.match(tr.body, /30\.03\.2026/);
  const s = lib.letterText('confirm', { number: 'VI-1', title: '', given_on: '2026-01-05', given_by: 'The engineer', instruction: 'Move the wall', affects_cost: true, silence_days: 7, silence_means: 'withdrawn' }, 'en');
  assert.match(s.body, /“Move the wall”[\s\S]*extra payment[\s\S]*7 days, the instruction counts as withdrawn/);
});
