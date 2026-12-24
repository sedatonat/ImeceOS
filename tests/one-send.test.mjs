// A form on its way is not sent twice; once the answer is back it can be sent again.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';

const { guardSends } = await import('../src/lib/one-send.ts');

function page() {
  let submit, clock = 0;
  const timers = [], answers = [];
  const doc = { addEventListener: (_, f) => { submit = f; }, removeEventListener: () => { submit = undefined; } };
  const win = { fetch: () => new Promise((ok, no) => answers.push({ ok, no })), setTimeout: (f, ms) => timers.push({ at: clock + ms, f }) };
  const plain = win.fetch, stop = guardSends(doc, win);
  const wait = async (ms) => { clock += ms; for (const t of timers.splice(0)) (t.at <= clock ? t.f() : timers.push(t)); };
  const form = (method = 'post', action = '') => { const a = { action }; return { method, dataset: {}, getAttribute: (k) => a[k] ?? null, setAttribute: (k, v) => { a[k] = v; }, removeAttribute: (k) => { delete a[k]; } }; };
  /** true: the form went out */
  const press = (f) => { let stopped = false; submit({ target: f, preventDefault: () => { stopped = true; }, stopPropagation() {} }); return !stopped; };
  const act = () => win.fetch('', { method: 'POST', headers: { 'Next-Action': 'x' } }).catch(() => {});
  const answer = async (how = 'ok') => { answers.shift()[how](new Response(null)); await new Promise((r) => setImmediate(r)); };
  return { win, plain, stop, wait, form, press, act, answer };
}

test('a second tap is ignored until the answer is back, however long it takes', async () => {
  const p = page(), f = p.form();
  assert.equal(p.press(f), true);
  p.act();
  await p.wait(20_000);
  assert.equal(p.press(f), false, 'still on the way after 20 seconds');
  assert.equal(f.getAttribute('aria-busy'), 'true');
  await p.answer();
  assert.equal(p.press(f), false, 'the new page is just being drawn');
  await p.wait(600);
  assert.equal(f.getAttribute('aria-busy'), null);
  assert.equal(p.press(f), true, 'a corrected value can be saved at once');
});

test('a failed line frees the form too', async () => {
  const p = page(), f = p.form();
  p.press(f); p.act();
  await p.answer('no');
  await p.wait(600);
  assert.equal(p.press(f), true);
});

test('two forms are freed in the order of their answers', async () => {
  const p = page(), a = p.form(), b = p.form('get', 'javascript:throw 1');
  p.press(a); p.act(); p.press(b); p.act();
  await p.answer();
  await p.wait(600);
  assert.equal(p.press(a), true);
  assert.equal(p.press(b), false);
});

test('search forms and other requests are left alone', async () => {
  const p = page(), search = p.form('get'), f = p.form();
  assert.equal(p.press(search), true);
  assert.equal(p.press(search), true);
  p.press(f);
  p.win.fetch('/api/x', { method: 'POST' });
  await p.answer();
  await p.wait(600);
  assert.equal(p.press(f), false, 'only the answer of a saved form counts');
  await p.wait(6000);
  assert.equal(p.press(f), true, 'nothing went to our server: free again');
});

test('an answer that never comes does not lock the form for good', async () => {
  const p = page(), f = p.form();
  p.press(f); p.act();
  for (let i = 0; i < 9; i++) await p.wait(6000);
  assert.equal(p.press(f), false);
  await p.wait(6000);
  assert.equal(p.press(f), true);
});

test('leaving the page puts the plain fetch back', () => {
  const p = page();
  assert.notEqual(p.win.fetch, p.plain);
  p.stop();
  assert.equal(p.win.fetch, p.plain);
});
