// Material codes from malzemekodu.com: what is sent, what is kept of the answer.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { askForCode, codeStates, codesConnected, ownUnit } = await import('../src/lib/material-code.ts');

/** Runs `fn` with a stand-in for the site; returns the requests it received. */
async function withSite(status, body, fn) {
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, init) => { sent.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null }); if (status === 0) throw new Error('offline'); return new Response(JSON.stringify(body), { status }); };
  process.env.MALZEMEKODU_API_KEY = 'mk_test';
  try { await fn(); } finally { globalThis.fetch = real; delete process.env.MALZEMEKODU_API_KEY; }
  return sent;
}

test('only the material and the company name are sent; only code, name, unit and state are kept', async () => {
  const site = { status: 'ready', code: '6K6P6M8', title: 'Kablo, Mavi', unit: 'RO', state: 'pending', new: true, ignored: ['x'], category: 'EP223J', codes: ['J4JRM2T'] };
  let a;
  const [sent] = await withSite(200, site, async () => { a = await askForCode({ text: 'kablo mavi' }, 'Örnek AŞ'); });
  assert.deepEqual(sent.body, { text: 'kablo mavi', requester: 'Örnek AŞ' });
  assert.equal(sent.init.headers.Authorization, 'Bearer mk_test');
  assert.deepEqual(a, { status: 'ready', code: '6K6P6M8', title: 'Kablo, Mavi', unit: 'RL', approved: false, isNew: true, ignored: ['x'] });
});

test('questions come through, answers go back', async () => {
  await withSite(200, { status: 'question', need: 'details', title: 'Kablo', details: [{ name: 'Renk', example: 'Siyah', options: null, problem: null }] }, async () => {
    const a = await askForCode({ text: 'kablo' }, 'Örnek AŞ');
    assert.deepEqual(a.details, [{ name: 'Renk', example: 'Siyah', options: null, problem: null }]);
  });
  const [sent] = await withSite(200, { status: 'unknown' }, () => askForCode({ text: 'kablo', product: 'Güç kablosu', details: { Renk: 'mavi' }, confirm: true }, 'Örnek AŞ'));
  assert.deepEqual(sent.body, { text: 'kablo', requester: 'Örnek AŞ', product: 'Güç kablosu', details: { Renk: 'mavi' }, confirm: true });
});

test('a refusal, a strange answer and no connection end in a sentence, never in a code', async () => {
  for (const [status, body] of [[401, {}], [429, {}], [503, {}], [0, null], [200, { status: 'ready', code: '<b>' }], [200, {}]]) {
    await withSite(status, body, async () => { const a = await askForCode({ text: 'kablo' }, 'X'); assert.equal(a.status, 'failed'); assert.ok(a.message); });
  }
  assert.equal(codesConnected(), false);
  assert.equal((await askForCode({ text: 'kablo' }, 'X')).status, 'failed');
});

test('approval states', async () => {
  await withSite(200, { results: [{ code: 'A', state: 'approved' }, { code: 'B', state: 'pending' }, { code: 'C', state: 'rejected' }, { code: 'D', state: 'retired' }] }, async () => {
    assert.deepEqual([...(await codeStates(['A', 'B', 'C', 'D'])).states], [['A', 'approved'], ['B', 'draft'], ['C', 'closed'], ['D', 'closed']]);
  });
});

test('units', () => { assert.deepEqual(['TNE', 'L', 'M', null].map(ownUnit), ['TON', 'LT', 'M', null]); });
