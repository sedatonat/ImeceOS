// Document workflows: starting one, the answer of a company that does not use the system, and the one reminder line of the morning (0156).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { freshDb } from './db.mjs';

// Next brings its own react; the engine needs nothing of it but `cache`.
globalThis.AsyncLocalStorage = AsyncLocalStorage;
registerHooks({
  resolve: (spec, ctx, next) => (spec === 'react' && ctx.parentURL?.includes('/src/') ? { url: 'test:react', shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url === 'test:react' ? { format: 'module', source: 'export const cache = (f) => f;', shortCircuit: true } : next(url, ctx)),
});
const { startWorkflow, submitDocSteps } = await import('../src/lib/dcc-wf.ts');
const { dbMessage } = await import('../src/lib/db-message.ts');
const { workUnitAsyncStorage } = (await import('next/dist/server/app-render/work-unit-async-storage.external.js')).default;

/** The calls of the Supabase client that the engine makes, over plain arrays. */
const DEFAULTS = { dc_reviews: { status: 'active' }, dc_review_steps: { status: 'pending' }, dc_review_tasks: { status: 'pending' } };
function store(tables) {
  const at = (row, path) => path.split('.').reduce((v, k) => v?.[k], row);
  const from = (name) => {
    const rows = (tables[name] ??= []), tests = [];
    let act = 'read', value;
    const run = () => {
      if (act === 'insert') { const add = [value].flat().map((v) => ({ id: randomUUID(), ...DEFAULTS[name], ...v })); rows.push(...add); return add; }
      const found = rows.filter((r) => tests.every((ok) => ok(r)));
      if (act === 'update') found.forEach((r) => Object.assign(r, value));
      return found;
    };
    const where = (ok) => { tests.push(ok); return q; }, write = (how) => (v) => { act = how; value = v; return q; }, first = async () => ({ data: run()[0] ?? null, error: null });
    const q = {
      select: () => q, order: () => q, limit: () => q, insert: write('insert'), upsert: write('insert'), update: write('update'), single: first, maybeSingle: first,
      eq: (k, v) => where((r) => at(r, k) === v), neq: (k, v) => where((r) => at(r, k) !== v), in: (k, v) => where((r) => v.includes(at(r, k))),
      then: (done) => { const data = run(); return done({ data, count: data.length, error: null }); },
    };
    return q;
  };
  return { from, rpc: async (fn, a) => ({ data: fn === 'notice_send' ? ((tables.notifications ??= []).push(...a.p), a.p) : 7, error: null }) };
}
const home = { id: 'home', code: 'HOM', name: 'Home', is_home: true }, firm = { id: 'firm', code: 'CON', name: 'Consultant', is_home: false };
const data = () => ({
  dc_orgs: [home, firm], teams: [{ code: 'EMPTY', name: 'Empty team' }], profiles: ['ada', 'bo'].map((id) => ({ id, status: 'active', role: 'user' })),
  dc_review_sets: [{ id: 'set', is_default: true, name: 'Standard', labels: [{ code: 'A', label: 'Approved' }, { code: 'C', label: 'Revise' }] }],
  dc_revisions: [{ id: 'rev', rev: '01', document_id: 'doc', dc_documents: { project_id: 'job', number: 'D-1', title: 'Plan', locked: false } }],
});
const as = (id, tables) => ({ supabase: store(tables), user: { id }, profile: { first_name: id }, org: home, role: 'member' });
const inRequest = (run, lang = 'en') => workUnitAsyncStorage.run({ type: 'request', headers: new Headers({ referer: 'https://x/app/dcc/workflows/new' }), cookies: { get: () => ({ value: lang }) } }, run);
const steps = (...who) => who.map((p, i) => ({ name: `Step ${i + 1}`, stage: i + 1, days: 5, participants: [p] }));

test('a step whose team has no member is refused before anything is written', async () => {
  const t = data();
  const error = await inRequest(() => startWorkflow(as('bo', t), { revs: ['rev'], steps: steps('u:ada', 't:EMPTY') }).catch((e) => e));
  assert.match(decodeURIComponent(error.digest).replaceAll('+', ' '), /No user found in step “Step 2”/);
  assert.deepEqual([t.dc_reviews, t.dc_review_docs, t.dc_wf_doc_steps].map((x) => x?.length ?? 0), [0, 0, 0]);
});

test('a company with nobody on the system answers through document control', async () => {
  const t = data();
  const w = await inRequest(() => startWorkflow(as('bo', t), { revs: ['rev'], steps: steps('u:ada', 'o:firm') }));
  const [own, theirs] = t.dc_wf_doc_steps;
  assert.deepEqual([own.status, own.assignees, theirs.status, theirs.assignees], ['in_progress', ['ada'], 'not_started', []]);
  await inRequest(() => submitDocSteps(as('ada', t), [{ id: own.id, outcome: 'A' }]));
  assert.equal(theirs.status, 'in_progress');
  assert.deepEqual(t.notifications.filter((n) => n.user_id === 'bo').map((n) => [n.title, n.link]), [[`Answer awaited from Consultant · ${w.number}`, `/app/dcc/workflows/${w.id}/review?step=${theirs.step_id}`]]);
  await inRequest(() => submitDocSteps(as('bo', t), [{ id: theirs.id, outcome: 'C', comment: 'Detail 3' }]));
  assert.deepEqual([t.dc_reviews[0].status, t.dc_reviews[0].outcome, t.dc_revisions[0].review_status, t.dc_revisions[0].review_code, theirs.completed_by], ['completed', 'C', 'reviewed', 'C', 'bo']);
});

test('decisions are stored together or not at all: a stored one always moves its document on', async () => {
  const t = data();
  t.dc_revisions.push({ id: 'rev2', rev: '01', document_id: 'doc2', dc_documents: { project_id: 'job', number: 'D-2', title: 'Section', locked: false } });
  await inRequest(() => startWorkflow(as('bo', t), { revs: ['rev', 'rev2'], steps: steps('u:ada', 'u:bo') }));
  const first = t.dc_wf_doc_steps.filter((d) => d.assignees.includes('ada')), next = t.dc_wf_doc_steps.filter((d) => d.assignees.includes('bo'));
  const error = await inRequest(() => submitDocSteps(as('ada', t), [{ id: first[0].id, outcome: 'A' }, { id: first[1].id, outcome: '' }]).catch((e) => e));
  assert.match(decodeURIComponent(error.digest).replaceAll('+', ' '), /Select a review outcome for every document/);
  assert.deepEqual([first, next].map((x) => x.map((d) => d.status)), [['in_progress', 'in_progress'], ['not_started', 'not_started']]);
  await inRequest(() => submitDocSteps(as('ada', t), first.map((d) => ({ id: d.id, outcome: 'A' }))));
  assert.deepEqual([first, next].map((x) => x.map((d) => d.status)), [['completed', 'completed'], ['in_progress', 'in_progress']]);
});

const db = await freshDb();
const one = async (sql, p) => (await db.query(sql, p)).rows[0];
const org = (await one('select id from organizations')).id;
const user = async (name) => {
  const { id } = await one('insert into auth.users(email) values ($1) returning id', [`${name}@example.com`]);
  await db.query(`insert into profiles(id, email, status) values ($1,$2,'active') on conflict (id) do update set status='active'`, [id, `${name}@example.com`]);
  return id;
};
const ada = await user('ada'), bo = await user('bo');
// The day is set by hand: the reminder looks at weekdays.
await db.exec(`create or replace function core_today() returns date language sql stable as $$ select current_setting('test.day')::date $$; set test.day = '2027-01-06'`);
const project = (await one(`insert into projects(org_id, job_no, name) values ($1,'P1','Project') returning id`, [org])).id;
const company = (await one('select id from dc_orgs where is_home')).id;
const doc = (await one(`insert into dc_documents(org_id, project_id, owner_org_id, number, title) values ($1,$2,$3,'D-1','Plan') returning id`, [org, project, company])).id;
const rev = (await one(`insert into dc_revisions(org_id, document_id, rev) values ($1,$2,'01') returning id`, [org, doc])).id;
const review = (await one(`insert into dc_reviews(org_id, project_id, number, title, initiator, initiator_org, status) values ($1,$2,'HOM-WF-1','Plan',$3,$4,'active') returning id`, [org, project, bo, company])).id;
const step = (await one(`insert into dc_review_steps(org_id, review_id, seq, name) values ($1,$2,1,'Check') returning id`, [org, review])).id;
await db.query(`insert into dc_wf_doc_steps(org_id, review_id, step_id, revision_id, status, assignees, date_due) values ($1,$2,$3,$4,'in_progress',$5,'2027-01-08')`, [org, review, step, rev, [ada]]);
/** One morning: how many lines were written, and to whom. */
const morning = async (day) => {
  await db.exec(`set test.day = '${day}'`);
  const n = (await one('select dc_remind() n')).n;
  await db.query(`update notifications set created_at = $1::date + time '09:00' where dedupe_key like 'dc:day:%' and dedupe_key like '%' || $1`, [day]);
  const { rows } = await db.query(`select user_id, title from notifications where dedupe_key like 'dc:day:%' and dedupe_key like '%' || $1 order by title`, [day]);
  return [n, ...rows.map((r) => `${r.user_id === ada ? 'ada' : 'bo'}: ${r.title}`)];
};

test('each person hears once, in one line, when a step comes near and when it is late; on Mondays about everything open', async () => {
  assert.deepEqual(await morning('2027-01-06'), [1, 'ada: Documents: 1 due within 2 days']);
  assert.equal((await one('select dc_remind() n')).n, 0, 'the same morning again');
  assert.deepEqual(await morning('2027-01-07'), [0]);
  assert.deepEqual(await morning('2027-01-09'), [2, 'ada: Documents: 1 late', 'bo: Documents: 1 without an answer']);
  assert.deepEqual(await morning('2027-01-11'), [2, 'ada: Documents: 1 late', 'bo: Documents: 1 without an answer']);
  assert.deepEqual(await morning('2027-01-12'), [0]);
  assert.equal(inRequest(() => dbMessage('Documents: 2 late, 1 without an answer'), 'tr'), 'Doküman: 2 gecikmiş, 1 için cevap gelmedi');
  await db.query(`update dc_wf_doc_steps set status = 'completed'`);
  assert.deepEqual(await morning('2027-01-18'), [0]);
});
