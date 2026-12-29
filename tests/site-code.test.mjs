// Full code and material label: what is kept from malzemekodu.com and what stands on the label.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { siteInfo } = await import('../src/lib/material-code.ts');
const { columnsOf } = await import('../src/lib/site-code.ts');
const { labelOf, labelCard, labelSheet, sheetChoices, FORMATS } = await import('../src/lib/material-label.ts');
const { code128 } = await import('../src/lib/code128.ts');
const { findItems } = await import('../src/lib/phone-codes.ts');

const answer = { code: 'HK2KT1F', category: { breakdown: 'AT21.01', nameTr: 'Taşlama makinesi', nameEn: 'Angle grinder' }, fullCodes: { SF: 'AT21.01-HK2KT1F/SF-0', IE: 'AT21.01-HK2KT1F/IE-5' }, labels: { SF: '438467136', IE: '126249082' },
  brands: [{ suffix: 'K7PX', brand: 'Makita', model: 'GA4534', labels: { SF: '275626806', IE: '251608548' }, fullCodes: { SF: 'AT21.01-HK2KT1F-K7PX/SF-8', IE: 'AT21.01-HK2KT1F-K7PX/IE-5' } }] };

async function site(status, body, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(body), { status });
  process.env.MALZEMEKODU_API_KEY = 'mk_test';
  try { return await fn(); } finally { globalThis.fetch = real; delete process.env.MALZEMEKODU_API_KEY; }
}

test('full codes, label numbers and brands are kept as the site gives them', async () => {
  const { info } = await site(200, answer, () => siteInfo('HK2KT1F'));
  const row = columnsOf(info);
  assert.equal(row.full_code, 'AT21.01-HK2KT1F/SF-0');
  assert.equal(row.label_numbers, '438467136 126249082 275626806 251608548');
  assert.equal(info.brands[0].name, 'Makita GA4534');
  assert.deepEqual(await site(404, {}, () => siteInfo('HK2KT1F')), { missing: true });
  assert.ok((await site(200, { ...answer, code: 'OTHER' }, () => siteInfo('HK2KT1F'))).error);
});

test('label: number with its last digit apart, brand and condition, sheet of pages', async () => {
  const { info } = await site(200, answer, () => siteInfo('HK2KT1F'));
  const label = labelOf('Avuç <taşlama>', info, 'IE', 'K7PX', 'INV 1');
  assert.equal(label.number, '251608548');
  const card = labelCard(label, FORMATS[0]);
  assert.match(card, /25160854<span class="digit">8</);
  assert.ok(card.includes('Makita GA4534') && card.includes('&#60;') && !card.includes('<taşlama>'));
  const sheet = labelSheet([label], { ...sheetChoices(new URLSearchParams('copies=9&format=a4-8')), keep: [], lang: 'tr' });
  assert.equal(sheet.match(/<section class="page">/g).length, 2);
  assert.equal(code128('251608548').reduce((a, b) => a + b, 0), 101);
});

test('phone: the QR address and the nine digits find the material', () => {
  const items = [{ id: 'a', no: 1, name: 'x', unit: null, open: 0, po: 'p', codes: ['HK2KT1F', '275626806'] }];
  for (const read of ['275626806', 'HTTPS://MALZEMEKODU.COM/275626806']) assert.equal(findItems(read, items).length, 1);
});
