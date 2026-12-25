// Forms left half filled (src/lib/half-forms.ts, components/HalfForms.tsx).
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { keep, offer, onlyInTab, readHalves, without } = await import('../src/lib/half-forms.ts');
const half = (over = {}) => ({ path: '/app/orders/new', sig: 'a|b|c', title: 'New order', at: 1000, fields: [[0, 'a', 'x']], ...over });

test('one draft per form, the newest first, never more than twenty', () => {
  let all = keep([], half());
  all = keep(all, half({ fields: [[0, 'a', 'y']], at: 2000 }));
  assert.deepEqual(all.map((h) => h.fields[0][2]), ['y']);
  for (let i = 0; i < 30; i++) all = keep(all, half({ sig: `s${i}` }));
  assert.equal(all.length, 20); assert.equal(all[0].sig, 's29');
});
test('a form that was emptied again is forgotten', () => assert.deepEqual(keep([half()], half({ fields: [[0, 'a', ' ']] })), []));
test('only the same form on the same page gets it back', () => {
  const all = [half()];
  assert.equal(offer(all, '/app/orders/new', ['a|b|c'])?.title, 'New order');
  assert.equal(offer(all, '/app/orders/new', ['a|b']), null);
  assert.equal(offer(all, '/app/rfq/new', ['a|b|c']), null);
  assert.deepEqual(without(all, half()), []);
});
test('after two days, or when the store is broken, nothing is offered', () => {
  const raw = JSON.stringify([half()]);
  assert.equal(readHalves(raw, 2000).length, 1);
  assert.equal(readHalves(raw, 1000 + 49 * 3600_000).length, 0);
  for (const bad of [null, '', '{', '{}', '[null, 3]']) assert.deepEqual(readHalves(bad, 0), []);
});
test('papers about people and pay do not outlive the tab', () => {
  for (const p of ['/app/hr', '/app/payroll/employees', '/admin/users', '/app/account']) assert.equal(onlyInTab(p), true, p);
  for (const p of ['/app/orders/new', '/app/hrx', '/app/site/daily']) assert.equal(onlyInTab(p), false, p);
});
