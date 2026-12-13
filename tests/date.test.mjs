import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { isoToText, textToIso } = await import('../src/lib/date-text.ts');

test('dates are written day.month.year and sent as ISO', () => {
  assert.equal(isoToText('1996-01-24'), '24.01.1996');
  assert.equal(textToIso('24.01.1996'), '1996-01-24');
  assert.equal(textToIso('4.1.26'), '2026-01-04');
  assert.equal(textToIso('24011996'), '1996-01-24');
  for (const bad of ['31.02.2026', '2026-01-24', '24/01/1996', 'abc', '']) assert.equal(textToIso(bad), '', bad);
});
