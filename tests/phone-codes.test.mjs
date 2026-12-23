// Labels and typed codes on the phone screen.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { findItems, findPlace, search } = await import('../src/lib/phone-codes.ts');
const places = [{ id: 'a', p: 'p', code: 'B-3', name: 'İnşaat odası', qr: '0123456789abcdef' }];
const items = [{ id: '1', no: 9110, name: 'Seramik', unit: 'kutu', open: 4, po: 'PO-1', codes: ['8690001'] }, { id: '2', no: 9111, name: 'Seramik', unit: 'kutu', open: 4, po: 'PO-2', codes: ['8690001'] }];

test('location labels, printed and older ones', () => {
  for (const raw of ['https://www.imeceos.app/q/0123456789abcdef', 'https://x/app/site/ncr/lok/0123456789abcdef', 'SOPS|LOC:0123456789abcdef', '0123456789abcdef']) assert.equal(findPlace(raw, places)?.id, 'a', raw);
  assert.equal(findPlace('SOPS|INV:9110|PO:1|L:1', places), null);
});
test('material labels name one item, a product barcode can be on two orders', () => {
  assert.deepEqual(findItems('SOPS|INV:9110|PO:PO-1|L:1', items).map((i) => i.id), ['1']);
  assert.deepEqual(findItems('8690001', items).map((i) => i.id), ['1', '2']);
  assert.deepEqual(findItems('SOPS|INV:911|PO:1', items), []);
});
test('search ignores Turkish letters', () => { assert.equal(search('insaat ODASI', places, (l) => l.name).length, 1); assert.deepEqual(search(' ', places, (l) => l.name), []); });
