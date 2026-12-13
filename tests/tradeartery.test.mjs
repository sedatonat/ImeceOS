import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { parseIndex, parsePage, toRow, corporateEmail, landline, patchFor } = await import('../src/lib/tradeartery.ts');

const page = `<h1>Örnek</h1><dl class="kv"><dt>Ticari unvan</dt><dd>OOO &quot;ÖRNEK&quot;</dd><dt>Adres</dt><dd>Sanayi Cad. 1</dd></dl>
<div class="box contact"><h2>İletişim</h2><a href="http://example.com" rel="nofollow">example.com</a><a href="mailto:ad.soyad@example.com">ad.soyad@example.com</a><a href="mailto:info@example.com">info@example.com</a><a href="tel:+905320000000">+90 532 000 00 00</a><a href="tel:+902120000000">+90 212 000 00 00</a></div><p><a href="mailto:x@example.org">x</a></p>`;

test('directory page: only corporate contact details are taken', () => {
  assert.deepEqual(parsePage(page), { website: 'http://example.com', email: 'info@example.com', phone: '+90 212 000 00 00', legal_name: 'OOO "ÖRNEK"', address: 'Sanayi Cad. 1' });
  assert.equal(corporateEmail('ad.soyad@example.com'), null);
  assert.equal(landline('0532 000 00 00'), false);
  assert.equal(landline('+7 495 000 00 00'), true);
});

test('a list row is turned into a vendor record', () => {
  const [e] = parseIndex('window.TA_SUP=[{"i":"ornek","n":"Örnek","c":"elektrik","y":"Türkiye","t":"SubCon"}];');
  const r = toRow(e, parsePage(''));
  assert.equal(r.vendor_type, 'subcontractor');
  assert.deepEqual(r.category_codes, ['ELEKTRIK']);
  assert.equal(r.source_id, 'ornek');
  assert.equal(r.email, null);
});

test('sync does not overwrite filled contact details nor erase them with blanks', () => {
  const row = { name: 'A', email: 'info@example.com', phone: null, city: 'B', brands: 'C', category_codes: [] };
  assert.deepEqual(patchFor({ status: 'candidate', email: 'ad@example.com' }, row), { name: 'A', city: 'B', brands: 'C' });
  assert.deepEqual(patchFor({ status: 'active' }, row), { brands: 'C' });
});
