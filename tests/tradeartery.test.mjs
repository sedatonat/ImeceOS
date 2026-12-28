import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { parseDirectory, toRow, toShare, landline, patchFor, lookUp, directoryCountry, firmId, plan, hashOf, sendFirm, directoryMark } = await import('../src/lib/tradeartery.ts');

const js = `window.TEDARIK=${JSON.stringify({ u: ['Türkiye', 'Germany'], s: ['İstanbul', ''], kat: { elektrik: ['Elektrik', 'Electrical'] }, y: { 'eski-kablo': 'ornek-kablo' }, f: [
  ['ornek-kablo', 'Örnek Kablo', 'elektrik', 0, 0, 'Tuzla', 41, 29, 'a', 0, 'http://example.com', '+90 212 000 00 00', 'Kablo', 'Marka', 't', 0, 'Örnek Kablo A.Ş.', 'Sanayi Cad. 1', 'tr-marmara'],
  ['uzak-vana', 'Uzak Vana GmbH', 'elektrik', 1, 1]] })};\n`;
const dir = parseDirectory(js), [cable, valve] = dir.firms;

test('the directory file is read into firms; a short row has blanks', () => {
  assert.deepEqual(cable, { id: 'ornek-kablo', name: 'Örnek Kablo', category: 'elektrik', country: 'Türkiye', city: 'İstanbul', website: 'http://example.com', phone: '+90 212 000 00 00', materials: 'Kablo', brands: 'Marka', kinds: 't', legal_name: 'Örnek Kablo A.Ş.', address: 'Sanayi Cad. 1' });
  assert.equal(valve.phone, '');
  assert.deepEqual(parseDirectory('<html>').firms, []);
  assert.equal(toRow(cable).vendor_type, 'subcontractor');
  assert.deepEqual(toRow(cable).category_codes, ['ELEKTRIK']);
});

test('a firm is found by part of its name, without Turkish letters and with company suffixes', () => {
  for (const q of ['ornek kablo', 'KABLO', 'Örnek Kablo San. ve Tic. A.Ş.']) assert.equal(lookUp(dir.firms, q)[0]?.firm.id, 'ornek-kablo', q);
  assert.ok(lookUp(dir.firms, 'Örnek Kablo Ltd. Şti.')[0].same >= 0.88);
  assert.deepEqual(lookUp(dir.firms, 'Bambaşka İnşaat'), []);
  assert.deepEqual(lookUp(dir.firms, ' . '), []);
});

test('only public facts of a vendor are shared', () => {
  const s = toShare({ name: 'Yeni Vana', category_codes: ['MEKANIK'], country: 'TR', city: 'Bursa', phone: '0532 000 00 00', website: 'https://example.com', materials: 'Vana ad@example.com', tax_no: '1234567890', contact_name: 'Ad Soyad', email: 'ad@example.com', payment_terms: '30 gün', notes: 'gizli' });
  assert.deepEqual(s, { n: 'Yeni Vana', c: 'mekanik', u: 'Türkiye', s: 'Bursa', w: 'https://example.com', t: '', m: 'Vana', b: '', y: 's' });
  assert.equal(landline('+7 916 000 00 00'), false);
  assert.equal(landline('+90 212 000 00 00'), true);
});

test('country and id are written the way the directory writes them', () => {
  assert.deepEqual(['tr', 'Turkey', 'TÜRKİYE', 'Almanya', 'RU', 'Rusya', 'ABD', 'Irak', 'xx', ''].map(directoryCountry), ['Türkiye', 'Türkiye', 'Türkiye', 'Germany', 'Russia', 'Russia', 'USA', 'Iraq', null, null]);
  assert.equal(firmId('  Işık & Çağrı Vinç A.Ş. '), 'isik-cagri-vinc-a-s');
});

test('sync: new, changed, merged, removed and waiting firms', () => {
  const v = (o) => ({ status: 'candidate', source: 'tradeartery', source_hash: 'x', name: o.source_id, ...o });
  const have = [v({ id: 1, source_id: 'eski-kablo' }), v({ id: 2, source_id: 'yok' }), v({ id: 3, source_id: 'yeni', source_hash: null, status: 'active' }), ...Array.from({ length: 9 }, (_, i) => v({ id: 10 + i, source_id: `a${i}`, status: 'active' }))];
  const p = plan(dir, have);
  assert.deepEqual(p.add.map((r) => r.source_id), ['uzak-vana']);
  assert.deepEqual(p.change.map((c) => [c.own.id, c.patch.source_id]), [[1, 'ornek-kablo']]);
  assert.deepEqual(p.gone.map((x) => x.id), [2]);
  assert.deepEqual(p.waiting.map((x) => x.id), [3]);
  assert.equal(plan(dir, [v({ id: 1, source_id: 'ornek-kablo', source_hash: hashOf(cable) }), v({ id: 2, source_id: 'uzak-vana', source_hash: hashOf(valve) })]).change.length, 0);
  // both the old and the new record are here: the new one stays, the old candidate is closed
  const both = plan(dir, [...have, v({ id: 4, source_id: 'ornek-kablo', source_hash: hashOf(cable) })]);
  assert.equal(both.change.length, 0);
  assert.deepEqual(both.gone.map((x) => x.id), [1, 2]);
  // a broken, nearly empty list closes nothing
  assert.equal(plan(dir, Array.from({ length: 9 }, (_, i) => v({ id: i, source_id: `b${i}` }))).gone.length, 0);
  // a firm typed by hand earlier is tied to the directory by its name
  assert.equal(plan(dir, [{ id: 7, name: 'ÖRNEK KABLO', source: null, status: 'active' }]).linked, 1);
});

test('sync does not overwrite filled contact details nor erase them with blanks', () => {
  const row = { name: 'A', phone: '1', website: null, city: 'B', brands: 'C', category_codes: [] };
  assert.deepEqual(patchFor({ status: 'candidate', phone: '2' }, row), { name: 'A', city: 'B', brands: 'C' });
  assert.deepEqual(patchFor({ status: 'active' }, row), { brands: 'C' });
});

test('sending a firm: one new file, the answer is told apart', async () => {
  const real = globalThis.fetch, calls = [];
  process.env.TRADEARTERY_TOKEN = 'test';
  try {
    globalThis.fetch = async (url, init) => { calls.push([url, init]); return { ok: calls.length === 1, status: [201, 422, 401][calls.length - 1] }; };
    assert.deepEqual([await sendFirm('yeni-vana', { name: 'Yeni Vana', country: 'TR' }), await sendFirm('a', {}), await sendFirm('a', {})], ['sent', 'taken', 'failed']);
    assert.match(calls[0][0], /eklenen\/yeni-vana\.json$/);
    const body = JSON.parse(calls[0][1].body);
    assert.equal(JSON.parse(Buffer.from(body.content, 'base64').toString()).n, 'Yeni Vana');
    assert.equal(body.sha, undefined);
  } finally { globalThis.fetch = real; delete process.env.TRADEARTERY_TOKEN; }
});

test('the version mark of the list: read without the list itself; null when the site is away', async () => {
  const real = globalThis.fetch; let how;
  try {
    globalThis.fetch = async (_, init) => { how = init.method; return new Response(null, { headers: { etag: '"a1"' } }); };
    assert.equal(await directoryMark(), '"a1"'); assert.equal(how, 'HEAD');
    globalThis.fetch = async () => { throw new Error('away'); };
    assert.equal(await directoryMark(), null);
  } finally { globalThis.fetch = real; }
});
