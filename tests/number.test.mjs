import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { parseMoney, parseNumber, numberInput } = await import('../src/lib/number.ts');

test('thousands separators are not read as decimals', () => {
  for (const [text, tr, en] of [['1250', 1250, 1250], ['1.250', 1250, 1.25], ['1,250', 1.25, 1250],
    ['1.234,56', 1234.56, 1234.56], ['1,234.56', 1234.56, 1234.56], ['1.000.000', 1000000, 1000000], ['12,5', 12.5, 12.5],
    ['12.5', 12.5, 12.5], ['-3,5', -3.5, -3.5], ['0.125', 0.125, 0.125]]) {
    assert.equal(parseNumber(text, 'tr'), tr, `${text} tr`);
    assert.equal(parseNumber(text, 'en'), en, `${text} en`);
  }
  assert.equal(parseNumber('', 'tr'), null);
  assert.ok(Number.isNaN(parseNumber('1.125', 'tr')));
  assert.ok(Number.isNaN(parseNumber('abc', 'tr')));
  assert.ok(Number.isNaN(parseNumber('1.23,4.5', 'tr')));
  assert.equal(parseNumber(numberInput(1.125), 'tr'), 1.125);
});

test('an amount of money never has three decimals', () => {
  for (const lang of ['tr', 'en']) for (const [text, n] of [['283.125', 283125], ['283,125', 283125], ['1.234.567', 1234567], ['1.250', 1250], ['1250', 1250], ['', null], ['abc', null], ['1.', 1], ['12,5', 12.5]]) assert.equal(parseMoney(text, lang), n, `${text} ${lang}`);
  assert.equal(parseMoney('1.234,56', 'tr'), 1234.56);
});

test('amounts in database messages follow the language', async () => {
  const { dbMessage } = await import('../src/lib/db-message.ts'), had = globalThis.document, m = 'More is given back than was paid (1,250,000)';
  assert.equal(dbMessage(m), m);
  globalThis.document = { documentElement: { lang: 'tr' } };
  try { assert.match(dbMessage(m), /1\.250\.000/); } finally { globalThis.document = had; }
});
