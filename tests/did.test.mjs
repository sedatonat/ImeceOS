// The answer after a save: what the writes of an action did (src/lib/did.ts), and where it is shown (src/components/Answers.tsx).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { freshDb } from './db.mjs';
const { LOOKUPS, metRows, note, readDid, sayOf, sendsAction, writeOf } = await import('../src/lib/did.ts');

const root = new URL('../src/', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const files = readdirSync(root, { recursive: true }).filter((f) => /\.tsx?$/.test(f));
/** The tally after a row of writes, each `[table, answer]` or `[function, answer, true]`. */
const after = (...writes) => writes.reduce((d, [name, res, call = false]) => note(d, { name, call }, res), readDid(''));
const met = (rows) => ({ ok: true, rows }), no = (message, code = '42501') => ({ ok: false, code, message });
const save = { save: true }, press = { save: false };

test('only requests that change something are noted', () => {
  const u = 'https://x.example/rest/v1/';
  assert.equal(writeOf(`${u}projects?select=id`), null);
  assert.equal(writeOf('https://x.example/auth/v1/token', 'POST'), null);
  assert.equal(writeOf('https://x.example/storage/v1/object/files/a.pdf', 'POST'), null);
  assert.equal(writeOf(`${u}rpc/current_org`, 'POST'), null, 'a function that only looks something up');
  for (const [x, how] of [['rpc/audit_write', 'POST'], ['tm_history', 'POST'], ['notifications', 'POST'], ['push_subscriptions?id=eq.1', 'PATCH']]) assert.equal(writeOf(u + x, how), null, `${x} is written by the way`);
  assert.equal(writeOf(`${u}notifications?user_id=eq.1`, 'PATCH')?.name, 'notifications', 'marking my own notices as read is what the button is for');
  assert.deepEqual(writeOf(`${u}rpc/complete_transfer`, 'POST'), { name: 'complete_transfer', call: true, counted: false });
  assert.deepEqual(writeOf(`${u}projects`, 'POST'), { name: 'projects', call: false, counted: false });
  assert.deepEqual(writeOf(`${u}projects?id=eq.1`, 'patch'), { name: 'projects', call: false, counted: true });
  assert.deepEqual(writeOf(`${u}projects?id=eq.1`, 'DELETE'), { name: 'projects', call: false, counted: true });
  assert.deepEqual(['0-4/5', '*/0', '*/*', null].map(metRows), [5, 0, null, null]);
  assert.deepEqual(readDid('not json'), readDid(null));
});

test('what the person is told', () => {
  const say = (d, form = save, went = null) => sayOf(d, form, went);
  assert.deepEqual(say(after(['projects', met(1)])), { tone: 'ok', what: 'saved' });
  assert.deepEqual(say(after(['projects', met(1)]), press), { tone: 'ok', what: 'done' });
  assert.deepEqual(say(after(['complete_transfer', { ok: true }, true]), press), { tone: 'ok', what: 'done' });
  assert.deepEqual(say(after(['projects', met(0)])), { tone: 'warn', what: 'nothing' }, 'the row rules let the change pass without meeting a row');
  assert.deepEqual(say(after(['projects', met(0)], ['project_notes', met(2)])), { tone: 'ok', what: 'saved' }, 'clearing an empty list first is not a failure');
  assert.deepEqual(say(after(['projects', no('You may not.')])), { tone: 'danger', what: 'not', more: 'You may not.' });
  assert.deepEqual(say(after(['projects', met(1)], ['files', no('Too large.')])), { tone: 'warn', what: 'part', more: 'Too large.' });
  assert.deepEqual(say(after(['projects', no('again')], ['projects', met(1)])), { tone: 'ok', what: 'saved' }, 'the second try went through');
  assert.deepEqual(say(after(['projects', no('duplicate key', '23505')], ['notes', met(1)])), { tone: 'ok', what: 'saved' }, 'already there');
  assert.equal(say(after()), null, 'nothing was written: nothing to say');
});

test('a page the action leads to speaks for itself, unless nothing was changed', () => {
  const one = after(['projects', met(1)]), none = after(['projects', met(0)]), bad = after(['projects', no('You may not.')]);
  assert.equal(sayOf(one, save, '/app/projects?ok=Saved'), null);
  assert.equal(sayOf(bad, save, '/app/projects?hata=You+may+not.'), null);
  assert.equal(sayOf(bad, save, '/app/qaqc/tests?open=1&err=You+may+not.'), null);
  assert.deepEqual(sayOf(none, save, '/app/projects?ok=Saved'), { tone: 'warn', what: 'nothing' }, 'the action says "Saved" but no row was met');
  assert.equal(sayOf(none, save, '/app/projects/7'), null);
  assert.equal(sayOf(bad, save, '/app/projects/7')?.what, 'part');
  // back on the page the button was on: a closed panel or another selection does not show that something was saved
  assert.deepEqual(sayOf(one, save, '/app/projects?s=7#row', '/app/projects'), { tone: 'ok', what: 'saved' });
  assert.equal(sayOf(none, save, '/app/projects?s=7', '/app/projects')?.what, 'nothing');
  assert.equal(sayOf(one, save, '/app/projects?s=7&ok=Saved', '/app/projects'), null, 'said by the action itself');
  assert.equal(sayOf(one, save, '/app/projects/7', '/app/projects'), null);
  // no form was sent: a list reading itself again, a tick that saves by itself
  assert.equal(sayOf(one, null, null), null);
  assert.equal(sayOf(bad, null, null)?.what, 'not');
});

test('buttons that change something are heard inside a search form too', () => {
  const act = "javascript:throw new Error('A React form was unexpectedly submitted.')";
  const sent = (form, button) => sendsAction({ target: { getAttribute: (k) => form[k] ?? null }, submitter: button && { getAttribute: (k) => button[k] ?? null } });
  assert.equal(sent({ method: 'get' }), false);
  assert.equal(sent({ action: '/app/projects' }, {}), false);
  assert.equal(sent({}, { formaction: '/app/dcc/mail/new' }), false, 'a button that opens another page with the ticked rows');
  assert.equal(sent({ method: 'POST', action: '' }, {}), true, 'a form drawn by the server');
  assert.equal(sent({ action: act }), true, 'a form drawn in the browser');
  assert.equal(sent({ method: 'get' }, { formmethod: 'POST', formaction: '' }), true, 'lock or retire the ticked rows of a list, drawn by the server');
  assert.equal(sent({}, { formaction: act }), true, 'the same, drawn in the browser');
});

test('the list of functions that only look something up agrees with the database', async () => {
  const db = await freshDb();
  const kinds = new Map((await db.query("select proname, bool_or(provolatile = 'v') as writes from pg_proc where pronamespace = 'public'::regnamespace group by 1")).rows.map((r) => [r.proname, r.writes]));
  const called = new Set(files.map(read).filter((s) => /^'use server'/m.test(s)).flatMap((s) => [...s.matchAll(/\.rpc\(\s*'(\w+)'/g)].map((m) => m[1])));
  assert.ok(called.size > 50);
  assert.deepEqual([...called].filter((f) => kinds.get(f) === false && !LOOKUPS.has(f)), [], 'add these to LOOKUPS in src/lib/did.ts: they change nothing');
  assert.deepEqual([...LOOKUPS].filter((f) => kinds.get(f) !== false), [], 'these can change something, or are gone');
});

test('the installed Next still marks actions the way the answers read them', () => {
  const next = (f) => readFileSync(new URL(`../node_modules/next/dist/${f}`, import.meta.url), 'utf8');
  const headers = next('client/components/app-router-headers.js');
  assert.match(headers, /ACTION_HEADER = 'next-action'/);
  assert.doesNotMatch(headers.match(/FLIGHT_HEADERS = \[[^\]]*\]/)[0], /ACTION/, 'Next hides the headers of this list from the page; lib/supabase/noted.ts reads this one');
  assert.match(next('client/components/router-reducer/reducers/server-action-reducer.js'), /headers\.get\('x-action-redirect'\)/);
  assert.match(next('server/app-render/work-unit-async-storage.external.js'), /workUnitAsyncStorage/, 'lib/request.ts reads the cookies and headers of the request from this store');
});

test('answers are shown in one place, and at the top of every panel that lies over the page', () => {
  const own = files.filter((f) => /^app\/(app|admin|company)\//.test(f) && /(searchParams|sp)\??\.(hata|err|warn)\b(?!\s*===)/.test(read(f)));
  assert.deepEqual(own, [], 'the shell around these pages shows ?hata, ?err and ?warn');
  const panels = files.filter((f) => /role="dialog" aria-modal/.test(read(f)) && /fixed inset-y-0/.test(read(f)));
  assert.ok(panels.length > 0);
  for (const f of [...panels, 'components/ui.tsx']) assert.match(read(f), /<AnswerSlot \/>/, f);
});
