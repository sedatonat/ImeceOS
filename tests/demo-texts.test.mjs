// Demo free texts in the English interface: whole values only, and saving puts the stored text back.
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.mjs';

const { englishDemo, FORMS, localizeDemo, restore, localizedFetch } = await import('../src/lib/localize-names.ts');
const tr = await englishDemo();
const en = (value, key = 'description', table = '') => tr(value, key, table);

test('templates, composed titles, numbers and codes', () => {
  assert.equal(en('İSG Ekipman siparişi · Baret', 'title'), 'HSE equipment order · Hard hat');
  assert.equal(en('Demir Çelik talebi · B500C nervürlü demir Ø14-32', 'title'), 'Iron and steel request · B500C ribbed rebar Ø14-32');
  assert.equal(en('Ödeme · fatura FT-20002-200-PO-E100-00314 · Banka havalesi'), 'Payment · invoice FT-20002-200-PO-E100-00314 · Bank transfer');
  assert.equal(en('7 gündür güncellenmedi: 10001-PRC-44', 'title'), 'Not updated for 7 days: 10001-PRC-44');
  assert.match(en('Temel radye donatısı kontrolü devam etti; Kazı ve dolgu sıkıştırma takibi için hazırlık yapıldı. Sahada 304 kişi çalıştı.', 'work_done'), /continued; preparations .* 304 people worked on site\.$/);
  assert.equal(en('Kalıp, döşeme devam etti; Kablo tavası için hazırlık yapıldı. Sahada 297 kişi çalıştı.', 'work_done'), 'Formwork, slab continued; preparations were made for cable tray. 297 people worked on site.');
  assert.deepEqual([en('Boru yalıtımı', 'planned_tomorrow'), en('Hafif', 'wind'), en('Hafif', 'title')], ['Pipe insulation', 'Light', 'Hafif']);
  assert.equal(en('Yangın senaryosu revizyonu. Talep durumu ve süre etkisi kayıt altında.'), 'Fire scenario revision. Claim status and time impact are recorded.');
  assert.deepEqual([en('Erdem Coşar · Şantiye eğitim odası', 'note'), en('Meslek eğitim merkezi · Şantiye eğitim odası', 'note')], ['Erdem Coşar · Training room on site', 'Vocational training centre · Training room on site'], 'a trainer keeps his name');
});

test('figures inside a sentence follow the language, dates and codes stay', () => {
  assert.equal(en('Maliyet bütçeyi %11,8 aşabilir', 'title'), 'The cost may run 11.8% over the budget');
  assert.equal(en('Baraj çıkışı saniyede 2.500 m³ olursa', 'title'), 'If the dam releases 2,500 m³ a second');
  assert.equal(en('Boşaltma günü: 24.12.2026'), 'Unloading day: 24.12.2026');
});

test('texts the database writes when something is undone, closed, marked or refused', () => {
  const pairs = {
    'Ters kayıt: 2026-000123 · bordro ödemesi geri alındı': 'Reversal: 2026-000123 · payroll payment undone', 'Bordro 11.2026 · SGK ve işsizlik': 'Payroll 11.2026 · Social security and unemployment',
    '2025 yılı kapanış fişi (6 ve 7. sınıf → 590 / 591)': 'Closing entry of 2025 (classes 6 and 7 → 590 / 591)', 'SGK primleri 2026-11 ödemesi geri alındı': 'Social security premiums 2026-11 payment undone',
    'Verilen çek 0012345 · hesaba mahsuben': 'Cheque given 0012345 · on account', 'Çek 0012345 karşılıksız çıktı: imza farklı': 'Cheque 0012345 bounced: imza farklı', 'Senet 7 iade edildi: Hesapta karşılığı yok': 'Promissory note 7 returned: No funds in the account',
    'Belge eksik işaretlendi: Güzergâh etüdü': 'Document marked as missing: Route survey', 'Boşaltma günü: 24.12.2026': 'Unloading day: 24.12.2026', 'Sayım farkı · SAY-20001-0004': 'Count difference · SAY-20001-0004',
  };
  for (const [stored, shown] of Object.entries(pairs)) assert.equal(en(stored), shown);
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

test('documents to renew: the list is compared as it is shown, and the renewal is stored under the Turkish name', async () => {
  const { createClient } = await import('@supabase/supabase-js'), { documentsDue } = await import('../src/lib/hr-documents.ts');
  const rows = [{ employee_id: 'e1', name: 'İSG temel eğitimi', expires_on: '2026-12-01' }, { employee_id: 'e2', name: 'Kaynakçı sertifikası', expires_on: '2026-12-02' }], asked = [], sent = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'POST' && !String(url).includes('/rpc/')) { sent.push(...[JSON.parse(init.body)].flat()); return new Response(null, { status: 201 }); }
    if (String(url).includes('hr_document_watch')) asked.push(new URL(String(url)).searchParams.get('name'));
    return new Response(JSON.stringify(rows), { headers: { 'content-type': 'application/json' } });
  };
  try {
    const s = createClient('https://x.test', 'anon', { auth: { persistSession: false }, global: { fetch: localizedFetch(() => true) } });
    const due = (await documentsDue(s)).filter((d) => d.name === 'Basic HSE training');
    assert.deepEqual(due.map((d) => d.employee_id), ['e1']); assert.deepEqual(asked, [null], 'the database is not asked for the English name');
    await s.from('hr_certificates').insert(due.map((d) => ({ employee_id: d.employee_id, name: d.name })));
    assert.deepEqual(sent, [{ employee_id: 'e1', name: 'İSG temel eğitimi' }]);
  } finally { globalThis.fetch = real; }
});

test('a save from another request keeps the stored texts: the old row is read first', async () => {
  const real = globalThis.fetch;
  let calls = [], english = true, may = true;
  globalThis.fetch = async (url, init) => {
    const method = init?.method ?? 'GET', at = decodeURIComponent(String(url)).replace(/\+/g, ' ').replace('https://x.test/rest/v1/', '');
    if (!/^(projects|lg_project)\?/.test(at)) calls.push([method, at, init?.body && JSON.parse(init.body), new Headers(init?.headers).get('prefer')]);
    if (method === 'GET' && !may) return new Response('{}', { status: 403 });
    const rows = method !== 'GET' ? [] : at.startsWith('st_jobs?') ? [{ crew: 'Kalıp ve iskele ekibi', name: 'Beton dökümü' }] : at.startsWith('ct_terms?') ? [{ law: 'Alman hukuku' }] : at.startsWith('projects?') ? [{ name: 'Nehir Köprüsü', name_en: 'River Bridge' }] : [];
    return new Response(JSON.stringify(rows), { headers: { 'content-type': 'application/json' } });
  };
  // Each save has its own client, like a request on the server: it has not seen what the form showed.
  const save = async (url, method, body, prefer = 'return=representation') => { calls = []; await localizedFetch(() => english)(`https://x.test/rest/v1/${url}`, { method, headers: { prefer }, body: JSON.stringify(body) }); return calls; };
  try {
    let c = await save('st_jobs?id=eq.7&select=id', 'PATCH', { crew: 'Formwork and scaffolding crew', name: 'Typed by the user', hours: 2, is_active: true });
    assert.deepEqual(c[0], ['GET', 'st_jobs?id=eq.7&select=crew,name&limit=1000', undefined, null]);
    assert.deepEqual(c[1][2], { crew: 'Kalıp ve iskele ekibi', name: 'Typed by the user', hours: 2, is_active: true });
    c = await save('ct_terms?on_conflict=contract_id&select=contract_id', 'POST', { contract_id: 'a', law: 'German law', notice_days: 28 }, 'resolution=merge-duplicates,return=representation');
    assert.equal(c[0][1], 'ct_terms?contract_id=in.("a")&select=law&limit=1000');
    assert.deepEqual(c[1][2], { contract_id: 'a', law: 'Alman hukuku', notice_days: 28 });
    // Nothing is overwritten, nothing to look up: a new row, numbers only, the Turkish interface.
    assert.equal((await save('st_jobs?select=id', 'POST', { crew: 'Formwork and scaffolding crew' })).length, 1);
    assert.equal((await save('st_jobs?id=eq.7', 'PATCH', { hours: 3 })).length, 1);
    english = false;
    assert.equal((await save('st_jobs?id=eq.7', 'PATCH', { crew: 'Yeni ekip' })).length, 1);
    // A row that may not be read is saved as it was typed.
    english = true; may = false;
    assert.deepEqual((await save('st_jobs?id=eq.7', 'PATCH', { crew: 'Formwork and scaffolding crew' }))[1][2], { crew: 'Formwork and scaffolding crew' });
  } finally {
    globalThis.fetch = real;
  }
});

test('saves through a database function read first what their form had shown', () => {
  for (const [file, fn] of [['reports/risks', 'rk_save'], ['reports/decisions', 'bd_ask'], ['reports/decisions', 'bd_meeting_save'], ['reports/decisions', 'bd_board_save'], ['cost/cheques', 'fin_cheque_edit'], ['cost/cash-weeks', 'fin_cash_move'],
    ['accounting/taxes', 'acc_tax_save'], ['equipment/rental-invoices', 'eq_rental_bill_save'], ['logistics/containers', 'lg_container_step'], ['projects/closing', 'pc_step'], ['site/result', 'st_day_save'], ['site/extra', 'st_ticket_save']]) {
    const s = readFileSync(new URL(`../src/app/app/${file}/actions.ts`, import.meta.url), 'utf8'), i = s.indexOf(`rpc('${fn}'`);
    assert.ok(i > 0, `${file}: ${fn}`);
    assert.match(s.slice(s.lastIndexOf('export async function', i), i), /await recall\(/, `${file}: ${fn}`);
  }
});

test('people, trades, blocks and notices of the demo records', () => {
  assert.equal(en('Meltem Uçarlı, sağlık yatırımları koordinatörü', 'asked_by'), 'Meltem Uçarlı, health investments coordinator');
  assert.equal(en('Çelik montajcısı', 'what'), 'Steel erector');
  assert.equal(en('Çelik montajcısı', 'title', 'hr_employees'), 'Çelik montajcısı'); // job titles stay: the server compares them
  assert.equal(en('Şantiye Şefi', 'title', 'hr_employees'), 'Şantiye Şefi');
  assert.equal(en('A blok temel kalıp planı', 'title'), 'Block A foundation formwork plan');
  assert.equal(en('C blok kırmızı oda', 'place'), 'C blok kırmızı oda');
});

test('a form that is saved through a database function keeps the stored texts too', async () => {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, init) => {
    const at = decodeURIComponent(String(url)).replace('https://x.test/rest/v1/', ''); if (!/^(projects|lg_project)\?/.test(at)) calls.push([init?.method ?? 'GET', at, init?.body && JSON.parse(init.body)]);
    return new Response(JSON.stringify(at.startsWith('ct_damages?') ? [{ id: 'd1', place: 'B blok', what: 'Beton dökümü' }] : []), { headers: { 'content-type': 'application/json' } });
  };
  const save = async (name, body) => { calls.length = 0; await localizedFetch(() => true)(`https://x.test/rest/v1/rpc/${name}`, { method: 'POST', body: JSON.stringify(body) }); return calls; };
  try {
    let c = await save('ct_damage_save', { p: { id: 'd1', place: 'Block B', what: 'Typed by the user' } });
    assert.deepEqual(c[0].slice(0, 2), ['GET', 'ct_damages?select=*&id=eq.d1']); assert.deepEqual(c[1][2], { p: { id: 'd1', place: 'B blok', what: 'Typed by the user' } });
    c = await save('ct_damage_save', { p: { id: null, place: 'Block B' } }); assert.equal(c.length, 1, 'a new record has shown nothing'); assert.deepEqual(c[0][2], { p: { id: null, place: 'Block B' } });
    assert.equal((await save('ct_damage_drop', { p_id: 'd1' })).length, 1, 'no form, no reading');
  } finally { globalThis.fetch = real; }
});

test('every function that writes typed texts over a record is known, or its action calls recall()', () => {
  const sql = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n'), body = new Map();
  for (const m of sql.matchAll(/create or replace function (?:public\.)?(\w+)\(([^)]*p jsonb[^)]*)\)[\s\S]*?\$\$([\s\S]*?)\$\$/gi)) body.set(m[1], m[3]);
  // A text of the form goes into an update of the row that has the id of the form
  const writes = (b) => [...b.matchAll(/\bupdate (?:public\.)?\w+(?: \w+)? set ([^;]*)/g)].some((u) => /(?:nullif\(|coalesce\()?btrim\(p->>'\w+'|= p->>'(?:title|name|note|what|why|place)'/.test(u[1])) && /p->>'id'|p->>'paper_id'|p_id/.test(b);
  const files = readdirSync('src/app', { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f)), missing = [];
  for (const f of files) { const t = readFileSync(`src/app/${f}`, 'utf8'); if (t.includes('recall(')) continue; for (const m of t.matchAll(/\.rpc\('(\w+)'/g)) if (body.has(m[1]) && writes(body.get(m[1])) && !FORMS[m[1]]) missing.push(`${m[1]} (${f})`); }
  assert.deepEqual([...new Set(missing)], [], 'add it to FORMS in src/lib/localize-names.ts');
});
