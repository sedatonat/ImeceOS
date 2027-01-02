import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { amountOf, fileLang, notNumber, numberInput, parseMoney, parseNumber, parseSmall, plainNumber, unreadable } = await import('../src/lib/number.ts');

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
});

test('a stored value stands in the box as the reader writes it, and saving it again gives the same value', () => {
  assert.equal(numberInput(98.039, 'tr'), '98,039');
  assert.equal(numberInput(98.039, 'en'), '98.039');
  for (const lang of ['tr', 'en']) for (const n of [98.039, 1.125, 1250, 1250.5, 1250.125, 0.125, -3.125, 1000000, 0, 12.34567]) assert.equal(parseNumber(numberInput(n, lang), lang), n, `${n} ${lang}`);
  assert.equal(numberInput(null, 'tr'), '');
  assert.equal(numberInput(undefined, 'tr'), '');
  assert.equal(numberInput('1.250,5', 'tr'), '1.250,5', 'typed text stays as it was typed');
  for (const lang of ['tr', 'en']) for (const n of [12.125, 1250.5, 7]) assert.equal(parseNumber(plainNumber(n), lang), n, 'a saved filter reads the same in both languages');
});

test('a number with two meanings is refused with both of them', () => {
  const had = globalThis.document;
  try {
    globalThis.document = { documentElement: { lang: 'en' } };
    assert.equal(notNumber('27,016'), '"27,016" can mean 27016 or 27.016. Write the one you mean.');
    assert.equal(notNumber('12 a'), 'Not a number: "12 a". Example: 1250 or 1,250.5');
    globalThis.document = { documentElement: { lang: 'tr' } };
    assert.equal(notNumber('27.016'), '"27.016" hem 27016 hem 27,016 olabilir. Hangisiyse öyle yazın.');
  } finally { globalThis.document = had; }
});

test('an amount of money never has three decimals', () => {
  for (const lang of ['tr', 'en']) for (const [text, n] of [['283.125', 283125], ['283,125', 283125], ['1.234.567', 1234567], ['1.250', 1250], ['-1.250', -1250], ['1250', 1250], ['', null], ['abc', null], [undefined, null]]) assert.equal(parseMoney(text, lang), n, `${text} ${lang}`);
  assert.equal(parseMoney('1.234,56', 'tr'), 1234.56);
});

test('percentages, rates and sizes have no thousands', () => {
  for (const [text, n] of [['7.112', 7.112], ['7,112', 7.112], ['43.1250', 43.125], ['.5', 0.5], ['100', 100], ['1,200.00', 1200], ['1.250,5', 1250.5], ['', null], [undefined, null]]) assert.equal(parseSmall(text), n, String(text));
  for (const text of ['abc', '1,2,3']) assert.ok(Number.isNaN(parseSmall(text)), text);
});

test('a file is read the way its spreadsheet writes numbers', () => {
  assert.equal(fileLang('Code;Qty\nA1;12,125'), 'tr');
  assert.equal(fileLang('Code,Qty\nA1,"1,250.5"'), 'en');
  assert.equal(fileLang('Code\tQty\nA1\t12.5'), 'en', 'copied cells follow the reader, here English');
});

test('a form of the phone knows an amount it cannot read', () => {
  assert.equal(amountOf('1,250'), 1250);
  assert.equal(amountOf(98.039), 98.039);
  assert.equal(amountOf('12,125'), 0);
  assert.match(unreadable('5', '', undefined, '12,125'), /12,125/);
  assert.equal(unreadable('5', '', undefined, 98.039, '1,250'), '');
});
