// What was typed stays on the page after a save, also after a refused one (src/lib/form-stay.ts, src/lib/call-server.ts).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { clearForm, keepSent } = await import('../src/lib/form-stay.ts');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

function page() {
  const on = {}, doc = { addEventListener: (t, f, capture) => { assert.equal(capture, true, `${t} is heard before the form's own listeners`); on[t] = f; }, removeEventListener: (t, f) => { if (on[t] === f) delete on[t]; } };
  const stop = keepSent(doc);
  /** 'cleared' · 'kept'. A form that is kept must not hear the event either: the date box would go back to its first value. */
  const clear = (form) => { let held = false, heard = true; on.reset?.({ target: form, preventDefault: () => { held = true; }, stopPropagation: () => { heard = false; } }); assert.equal(held, !heard); return held ? 'kept' : 'cleared'; };
  const form = (action = '', method = 'post') => { const f = { getAttribute: (k) => ({ action, method })[k] ?? null, reset: () => { f.last = clear(f); } }; return f; };
  return { on, stop, form, clear, send: (f) => on.submit({ target: f }) };
}

test('a form is not cleared by the framework after it was sent', () => {
  const p = page(), f = p.form();
  p.send(f);
  assert.equal(p.clear(f), 'kept');
  assert.equal(p.clear(f), 'cleared', 'the reset button of the person still works');
  p.send(f);
  assert.equal(p.clear(f), 'kept', 'sent again');
  const drawn = p.form("javascript:throw new Error('A React form was unexpectedly submitted.')", 'get');
  p.send(drawn);
  assert.equal(p.clear(drawn), 'kept', 'a form drawn in the browser');
});

test('a search form and a form cleared on purpose are left alone', () => {
  const p = page(), search = p.form('/app/projects', 'get'), f = p.form();
  p.send(search);
  assert.equal(p.clear(search), 'cleared');
  p.send(f);
  clearForm(f);
  assert.equal(f.last, 'cleared', '`data-reset` after a save');
  p.stop();
  assert.deepEqual(p.on, {});
});

test('it is part of every page', () => {
  assert.match(read('src/app/layout.tsx'), /<FormStay \/>/);
});

// next.config.js puts src/lib/call-server.ts in the place of a file of the framework. When one of these fails after an upgrade of Next.js,
// save a form with an error in a browser and look whether the rows added on the page are still there.
test('the place in Next.js where a sent form comes back is still the same', () => {
  const next = (f) => read(`node_modules/next/dist/client/${f}`);
  assert.match(next('app-call-server.js'), /require\("\.\/sequential-call-server"\)/);
  assert.match(next('components/router-reducer/reducers/server-action-reducer.js'), /\.handled = true/);
  assert.match(read('next.config.js'), /next\/dist\/client\/app-call-server/);
});
