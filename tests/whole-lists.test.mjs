import test from 'node:test';
import assert from 'node:assert/strict';
import { ADDRESS, gentle, longFilters, PAGE, shared, watched, wholeLists } from '../src/lib/supabase/fetch.ts';

/** A stand-in for the database interface: `n` rows, at most 1,000 per answer, an error for a column it does not have. */
const server = (n, { id = true, counts = false } = {}) => {
  const all = Array.from({ length: n }, (_, i) => ({ ...(id ? { id: String(i).padStart(6, '0') } : {}), name: `row ${i % 7}`, at: i, tags: [i] })), asked = [];
  const f = async (input) => {
    const q = new URL(input).searchParams, order = (q.get('order') ?? '').split(',').filter(Boolean).map((x) => x.split('.')[0]);
    asked.push(q);
    if (order.some((k) => !(k in all[0]))) return new Response('{"code":"42703"}', { status: 400, headers: { 'content-type': 'application/json' } });
    const from = Number(q.get('offset') ?? 0), list = [...all].sort((a, b) => { for (const k of order) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1; return Math.random() - 0.5; }).slice(from, from + Math.min(PAGE, Number(q.get('limit') ?? PAGE)));
    return new Response(JSON.stringify(list), { headers: { 'content-type': 'application/json; charset=utf-8', 'content-range': `${list.length ? `${from}-${from + list.length - 1}` : '*'}/${counts ? n : '*'}` } });
  };
  return { f, asked };
};
const url = (rest = '') => `https://x.supabase.co/rest/v1/orders?select=*${rest}`;
const read = async (s, u, init) => { const r = await wholeLists(s.f)(u, init); return { rows: await r.json(), range: r.headers.get('content-range') }; };

test('a list that stops at 1,000 rows is read to its end, once each, in the order asked for', async () => {
  for (const n of [1000, 1001, 2345, 4000]) for (const counts of [false, true]) {
    const s = server(n, { counts }), { rows, range } = await read(s, url('&order=name.asc'));
    assert.equal(rows.length, n); assert.equal(new Set(rows.map((r) => r.id)).size, n, `${n} rows, each once`);
    assert.ok(rows.every((r, i) => !i || rows[i - 1].name <= r.name), 'the order the page asked for stays'); assert.ok(range.startsWith(`0-${n - 1}/`));
  }
});

test('a view without an id is put in order by its plain columns', async () => {
  const { rows } = await read(server(2345, { id: false }), url());
  assert.equal(new Set(rows.map((r) => r.at)).size, 2345);
});

test('short lists, limits, single records and paging of the caller cost no extra request', async () => {
  for (const [rest, init] of [['&limit=1000', {}], ['&offset=0&limit=1000', {}], ['', { headers: { range: '0-999' } }], ['', { method: 'HEAD' }]]) { const s = server(2345); await wholeLists(s.f)(url(rest), init); assert.equal(s.asked.length, 1, rest || JSON.stringify(init)); }
  const few = server(999); assert.equal((await read(few, url())).rows.length, 999); assert.equal(few.asked.length, 1);
  assert.equal((await read(server(4000), url('&limit=2500'))).rows.length, 2500, 'a limit above 1,000 is kept to');
});

test('when no order works the first rows are given as before', async () => {
  const s = server(2345), broken = { f: async (u) => (new URL(u).searchParams.has('order') ? new Response('{}', { status: 400 }) : s.f(u)) }, warn = console.warn; console.warn = () => {};
  try { assert.equal((await read(broken, url())).rows.length, PAGE); } finally { console.warn = warn; }
});

test('a page sends only a few requests at a time, and a failed one gives its place back', async () => {
  let now = 0, most = 0; const f = gentle(async (u) => { now++; most = Math.max(most, now); await new Promise((r) => setTimeout(r, 2)); now--; if (u.endsWith('3')) throw new Error('lost'); return new Response(u); }, 4);
  const got = await Promise.allSettled(Array.from({ length: 25 }, (_, i) => f(`https://x/${i}`)));
  assert.equal(most, 4); assert.equal(got.filter((r) => r.status === 'rejected').length, 3); assert.equal(now, 0);
  assert.equal(await (await f('https://x/9')).text(), 'https://x/9');
});

test('a filter with many values is asked in parts: every row once, in order, up to the limit, and counted', async () => {
  const ids = Array.from({ length: 1500 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`), seen = [];
  const f = async (u, init) => { const q = new URL(u).searchParams, want = q.get('id').slice(4, -1).split(','); seen.push(u.length); const list = want.map((id) => ({ id, n: Number(id.slice(-4)) % 10 ? Number(id.slice(-4)) % 10 : null })); return new Response(init?.method === 'HEAD' ? null : JSON.stringify(list), { headers: { 'content-type': 'application/json', 'content-range': `0-${list.length - 1}/${/count=/.test(init?.headers?.prefer ?? '') ? list.length : '*'}` } }); };
  const at = (rest = '') => `https://x.supabase.co/rest/v1/cards?select=id,n&id=in.${encodeURIComponent(`(${ids.join(',')})`)}${rest}`, get = async (rest, init) => { const r = await longFilters(f)(at(rest), init); return { rows: init?.method === 'HEAD' ? [] : await r.json(), range: r.headers.get('content-range') }; };
  const plain = await get(); assert.equal(new Set(plain.rows.map((r) => r.id)).size, 1500); assert.ok(seen.length > 1 && seen.every((n) => n <= ADDRESS + 200), `parts of ${Math.max(...seen)} characters`);
  const up = (await get('&order=n.asc,id.asc')).rows; assert.equal(up[0].n, 1); assert.equal(up.at(-1).n, null, 'empty values last'); assert.ok(up.every((r, i) => !i || r.n === null || up[i - 1].n <= r.n));
  const down = (await get('&order=n.desc&limit=200')).rows; assert.equal(down.length, 200); assert.equal(down[0].n, null, 'empty values first when descending, as in the database');
  assert.equal((await get('', { method: 'HEAD', headers: { prefer: 'count=exact' } })).range, '*/1500');
  seen.length = 0; await longFilters(f)('https://x.supabase.co/rest/v1/cards?id=in.(a,b)'); assert.equal(seen.length, 1, 'a short address goes as it is');
});

test('the same question of one page goes out once; another question or a failed one goes out again', async () => {
  const asked = []; let status = 200;
  const f = shared(async (u, init) => { asked.push(u); return new Response(init?.method === 'HEAD' ? null : `answer ${asked.length}`, { status, headers: { 'content-range': '0-0/1' } }); }), text = async (...a) => (await f(...a)).text();
  assert.deepEqual(await Promise.all([text('https://x/a'), text('https://x/a'), text('https://x/b')]), ['answer 1', 'answer 1', 'answer 2']);
  assert.equal(await text('https://x/a', { headers: { range: '0-9' } }), 'answer 3'); assert.equal(await text('https://x/a', { method: 'POST', body: '{}' }), 'answer 4');
  assert.equal((await f('https://x/a', { method: 'HEAD' })).headers.get('content-range'), '0-0/1');
  status = 504; await text('https://x/c'); status = 200; assert.equal(await text('https://x/c'), 'answer 7', 'after a time-out it is asked again');
});

test('a reading that timed out or broke off is reported, a refused one is not', async () => {
  let lost = 0; const at = (status) => watched(async () => { if (!status) throw new Error('gone'); return new Response('{}', { status }); }, () => { lost++; });
  await at(200)('https://x'); await at(403)('https://x'); assert.equal(lost, 0);
  await at(500)('https://x'); await at(504)('https://x'); await assert.rejects(at(0)('https://x')); assert.equal(lost, 3);
});
