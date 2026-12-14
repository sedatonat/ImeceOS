// Demo free texts in the English interface: whole values only, and saving puts the stored text back.
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';

const { englishDemo, localizeDemo, restore, localizedFetch } = await import('../src/lib/localize-names.ts');
const tr = await englishDemo();
const en = (value, key = 'description', table = '') => tr(value, key, table);

test('templates, composed titles, numbers and codes', () => {
  assert.equal(en('İSG Ekipman siparişi · Baret', 'title'), 'HSE equipment order · Hard hat');
  assert.equal(en('Demir Çelik talebi · B500C nervürlü demir Ø14-32', 'title'), 'Iron and steel request · B500C ribbed rebar Ø14-32');
  assert.equal(en('Ödeme · fatura FT-20002-200-PO-E100-00314 · Banka havalesi'), 'Payment · invoice FT-20002-200-PO-E100-00314 · Bank transfer');
  assert.equal(en('7 gündür güncellenmedi: 10001-PRC-44', 'title'), 'Not updated for 7 days: 10001-PRC-44');
  assert.match(en('Temel radye donatısı kontrolü devam etti; Kazı ve dolgu sıkıştırma takibi için hazırlık yapıldı. Sahada 304 kişi çalıştı.', 'work_done'), /continued; preparations .* 304 people worked on site\.$/);
  assert.equal(en('Yangın senaryosu revizyonu. Talep durumu ve süre etkisi kayıt altında.'), 'Fire scenario revision. Claim status and time impact are recorded.');
});

test('anything not wholly recognised stays as typed', () => {
  for (const s of ['Yarın sahaya gelin', 'İSG Ekipman siparişi · kırmızı olanlardan', 'Baret lazım', 'Uygun. Ama boyası dökülmüş.']) assert.equal(en(s), s);
  assert.equal(en('Baret', 'body', 'feedback'), 'Baret'); // real users write feedback
  assert.equal(en('Baret', 'first_name'), 'Baret');
  const json = JSON.stringify([{ vendors: { name: 'Baret' }, title: 'Baret' }]);
  assert.deepEqual(JSON.parse(localizeDemo(json, tr, new Map())), [{ vendors: { name: 'Baret' }, title: 'Hard hat' }]);
});

test('feedback: only the listed demo entries, whole values, and saving puts them back', async () => {
  const { FEEDBACK_EN } = await import('../src/locales/demo-feedback.ts');
  for (const i of [0, 1]) assert.equal(new Set(FEEDBACK_EN.map((p) => p[i])).size, FEEDBACK_EN.length); // unique both ways
  assert.ok(FEEDBACK_EN.every((p) => p.length === 2 && p[0] && p[1]));
  assert.equal(en('Tam Unicode.', 'body', 'feedback'), 'Full Unicode.');
  assert.equal(en('Tam Unicode. ', 'body', 'feedback'), 'Tam Unicode. ');
  assert.equal(en('Tam Unicode.', 'module', 'feedback'), 'Tam Unicode.');
  const shown = new Map();
  const out = JSON.parse(localizeDemo(JSON.stringify([{ title: 'Düşük öncelik.', release_note: 'Fiyat korunsun.' }]), tr, shown, 'feedback'));
  assert.deepEqual(out, [{ title: 'Low priority.', release_note: 'Keep the price.' }]);
  assert.deepEqual(restore(out, shown), [{ title: 'Düşük öncelik.', release_note: 'Fiyat korunsun.' }]);
});

test('a value saved as it was shown goes back to the stored text', () => {
  const shown = new Map();
  localizeDemo(JSON.stringify({ title: 'Malzeme bekleme', note: 'Ölçüm normal.' }), tr, shown);
  assert.deepEqual(restore({ p_title: 'Waiting for material', rows: [{ note: 'Reading normal.' }], other: 'Typed by the user' }, shown),
    { p_title: 'Malzeme bekleme', rows: [{ note: 'Ölçüm normal.' }], other: 'Typed by the user' });
});

test('the client reads English and writes the stored text, in any table and in RPC arguments', async () => {
  const sent = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (init?.method) sent.push(JSON.parse(init.body));
    const rows = String(url).includes('/mr?') ? [{ title: 'Saha talebi, iş programına göre' }] : [];
    return new Response(JSON.stringify(rows), { headers: { 'content-type': 'application/json' } });
  };
  try {
    let english = true;
    const f = localizedFetch(() => english);
    const [row] = await (await f('https://x.test/rest/v1/mr?select=title')).json();
    assert.equal(row.title, 'Site request, per the work programme');
    await f('https://x.test/rest/v1/po', { method: 'POST', body: JSON.stringify({ title: row.title }) });
    await f('https://x.test/rest/v1/rpc/save', { method: 'POST', body: JSON.stringify({ p_title: row.title }) });
    assert.deepEqual(sent, [{ title: 'Saha talebi, iş programına göre' }, { p_title: 'Saha talebi, iş programına göre' }]);
    english = false;
    const [turkish] = await (await f('https://x.test/rest/v1/mr?select=title')).json();
    assert.equal(turkish.title, 'Saha talebi, iş programına göre');
  } finally {
    globalThis.fetch = real;
  }
});
