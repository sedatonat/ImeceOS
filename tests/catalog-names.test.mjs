// Catalog texts stored in the database follow the interface language; records users type stay as typed.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';

const { localizeCatalog, localizedFetch } = await import('../src/lib/localize-names.ts');
const run = (value, lang, table) => JSON.parse(localizeCatalog(JSON.stringify(value), lang, table));

test('English users see seeded catalog values, including numbered ones', () => {
  assert.deepEqual(run([{ name: 'Genel giderler' }, { name: 'Kaba inşaat' }, { name: 'Şantiye ambarı 20007' }, { name: '20006 · Tasarım çizimi onayı' }, { name: 'Kule vinç periyodik bakım' }], 'en').map((r) => r.name),
    ['Overheads', 'Structural works', 'Site warehouse 20007', '20006 · Design drawing approval', 'Tower crane periodic maintenance']);
});

test('keys, codes, other columns and one-word titles are left alone', () => {
  const rows = [{ Ambar: 1, code: 'Ambar', status: 'Onay', subject: 'Genel giderler', title: 'Beton', note: 'Açık' }];
  assert.deepEqual(run(rows, 'en'), rows);
});

test('Turkish users see only what was seeded in English', () => {
  assert.deepEqual(run([{ name: 'On-time delivery' }, { name: 'Concrete' }], 'tr'), [{ name: 'Zamanında teslimat' }, { name: 'Concrete' }]);
});

test('nested rows, arrays and line lists', () => {
  assert.deepEqual(run({ wps_nodes: { name: 'Mekanik' }, checklist: ['Fren', 'Kova ve bağlantılar'], items: [{ k: 'check', t: 'Su testi yapıldı' }] }, 'en'),
    { wps_nodes: { name: 'Mechanical' }, checklist: ['Brake', 'Bucket and linkages'], items: [{ k: 'check', t: 'Water test done' }] });
  assert.equal(run({ checklist: 'Tekrar sayıldı\nSistemde transfer yapıldı' }, 'en').checklist, 'Recounted\nTransfer posted in the system');
});

test('"Açık" is weather only in the weather column, and saving turns it back', () => {
  assert.equal(run({ weather: 'Açık' }, 'en').weather, 'Sunny');
  assert.equal(run({ weather: 'Sunny' }, 'stored').weather, 'Açık');
});

test('an English user saving a catalog form keeps the Turkish value; other tables are not rewritten', async () => {
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (init?.body) sent.push(init.body); return new Response(null, { status: 204 }); }; // the old row is read before it is written
  try {
    const f = localizedFetch(() => true);
    await f('http://x/rest/v1/teams?code=eq.A', { method: 'PATCH', body: JSON.stringify({ name: 'Site warehouse 20001', department: 'Quality' }) });
    await f('http://x/rest/v1/po', { method: 'POST', body: JSON.stringify({ department: 'Quality' }) });
  } finally { globalThis.fetch = real; }
  assert.deepEqual(JSON.parse(sent[0]), { name: 'Şantiye ambarı 20001', department: 'Kalite' });
  assert.deepEqual(JSON.parse(sent[1]), { department: 'Quality' });
});
