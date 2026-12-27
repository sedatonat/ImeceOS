// Material codes from malzemekodu.com: what is sent, what is kept of the answer.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { codesFromSite, MAX_ASKED } = await import('../src/lib/material-sheet.ts');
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

/** The site as it answers a spreadsheet: `known` codes by state, answers by text. */
async function withSheetSite(states, answers, fn) {
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async (url, init) => {
    if (init.method !== 'POST') return Response.json({ results: new URL(url).searchParams.get('codes').split(',').filter((c) => states[c]).map((code) => ({ code, state: states[code] })) });
    const { text } = JSON.parse(init.body); asked.push(text);
    return Response.json(answers[text] ?? { status: 'unknown' });
  };
  process.env.MALZEMEKODU_API_KEY = 'mk_test';
  try { return { ...(await fn()), asked }; } finally { globalThis.fetch = real; delete process.env.MALZEMEKODU_API_KEY; }
}
const ready = (code, more) => ({ status: 'ready', code, title: `Ad ${code}`, unit: 'M', state: 'approved', new: false, ignored: [], ...more });

test('spreadsheet: codes in the list pass, codes of the site are confirmed, empty codes are filled', async () => {
  const r = await withSheetSite({ '6K6P6M8': 'approved', J4JRM2T: 'pending' }, { 'kablo 2,5 mavi': ready('7KM3TX7', { state: 'pending', ignored: ['acme'] }) }, () => codesFromSite([
    { code: 'CAB.OLD', description: 'Eski' }, { code: '6K6P6M8', description: 'A' }, { code: 'J4JRM2T', description: 'B' }, { description: 'kablo', size_info: '2,5', color: 'mavi', min_stock_qty: 5 },
  ], new Set(['CAB.OLD']), new Set(['M']), 'Örnek AŞ'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.rows.map((x) => [x.code, x.status]), [['CAB.OLD', undefined], ['6K6P6M8', 'approved'], ['J4JRM2T', 'draft'], ['7KM3TX7', 'draft']]);
  assert.deepEqual([r.rows[3].description, r.rows[3].unit, r.rows[3].min_stock_qty, r.leftOut.length], ['Ad 7KM3TX7', 'M', 5, 1]);
});

test('spreadsheet: a code from elsewhere stops the file before any new code is asked for', async () => {
  const r = await withSheetSite({ '6K6P6M8': 'retired' }, {}, () => codesFromSite([{ code: 'MY-1', description: 'A' }, { code: '6K6P6M8', description: 'B' }, { description: 'kablo' }], new Set(), new Set(), 'X'));
  assert.equal(r.errors.length, 2);
  assert.deepEqual(r.asked, []);
});

test('spreadsheet: open questions, the same material twice and too many rows are errors', async () => {
  const r = await withSheetSite({}, { a: { status: 'question', need: 'details', title: 'A', details: [{ name: 'Renk' }] }, b: ready('6K6P6M8'), c: ready('6K6P6M8') }, () => codesFromSite(['a', 'b', 'c', 'd'].map((description) => ({ description })), new Set(), new Set(), 'X'));
  assert.equal(r.errors.length, 3);
  assert.ok(r.errors.some((e) => e.includes('Renk')));
  const many = await withSheetSite({}, {}, () => codesFromSite(Array.from({ length: MAX_ASKED + 1 }, () => ({ description: 'x' })), new Set(), new Set(), 'X'));
  assert.deepEqual([many.errors.length, many.asked.length], [1, 0]);
});

test('no page writes a stock code that the site did not give', () => {
  const actions = readFileSync(new URL('../src/app/app/master-data/actions.ts', import.meta.url), 'utf8');
  assert.match(actions, /if \(m\.key === 'stok'\) \{\s*if \(!code\) fail\(/);
  const save = readFileSync(new URL('../src/app/app/master-data/code-actions.ts', import.meta.url), 'utf8');
  assert.ok(save.indexOf('codeStates([code])') > 0 && save.indexOf('codeStates([code])') < save.indexOf(".insert(row)"));
});

test('a list of materials: the exact code alone, otherwise the codes that fit, nothing where details disagree', async () => {
  const { matchLines } = await import('../src/lib/material-code.ts');
  const of = (item, codes, match = 'full', conflicts = []) => ({ match, results: [{ code: 'EP2226', reading: { item, conflicts, codes: { items: codes } } }] });
  const A = { code: '4E808FV', title: 'Kablo 3x2,5', unit: 'M' }, B = { code: 'MR4NRRM', title: 'Demir', unit: 'TNE' };
  let a;
  const [sent] = await withSite(200, { results: [of('4E808FV', [B, A]), of(null, [B, { code: '<b>', title: 'x' }]), of(null, [A], 'partial'), of(null, [A], 'full', ['x']), { match: 'none', results: [] }] }, async () => { a = await matchLines(['1', '2', '3', '4', '5']); });
  assert.equal(sent.url, 'https://malzemekodu.com/api/v1/match');
  assert.deepEqual(a.found.map((f) => [f.exact, f.codes.map((c) => c.code)]), [[true, ['4E808FV']], [false, ['MR4NRRM']], [false, []], [false, []], [false, []]]);
  assert.equal(a.found[1].codes[0].unit, 'TON');
  await withSite(429, {}, async () => assert.ok((await matchLines(['1'])).error));
  await withSite(200, { results: [] }, async () => assert.ok((await matchLines(['1'])).error));
});
