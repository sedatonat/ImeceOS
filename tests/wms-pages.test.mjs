// WMS pages: zones, shelf plan, search, count programme, pulse, and the two read functions of 0118.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshDb } from './db.mjs';

const W = await import('../src/lib/wms-pages.ts');
const NOW = '2026-12-23';
const item = (key, o) => ({ key, description: key, unit: 'EA', abc: 'A', price: 1, months: {}, ...o });
const place = (wh, key, o) => ({ wh, key, qty: 100, held: 0, usd: 1000, q90: 90, issued: null, counted: null, lead: null, shelves: [['A-01', 100]], ...o });
const rows = (places, items = [item('x'), item('y', { abc: 'B' }), item('z', { abc: 'C' })]) => W.stockRows({ items, places }).stock;

test('zones: cover uses the free quantity; without issues the material is idle', () => {
  assert.deepEqual(rows([place('1', 'x'), place('1', 'y', { qty: 20 }), place('1', 'z', { qty: 50 }), place('2', 'x', { q90: 0 })]).map((s) => [s.cover, s.zone]), [[100, 'excess'], [20, 'short'], [50, 'healthy'], [null, 'idle']]);
  assert.equal(rows([place('1', 'x', { qty: 30, held: 20 })])[0].zone, 'short', 'held stock does not count');
  assert.equal(rows([place('1', 'x', { qty: 20, lead: 10 })])[0].zone, 'healthy', 'the own purchase time counts');
});

test('plan: value is split over shelves, idle is a share of the value, stock without a shelf gets its own place', () => {
  const s = rows([place('1', 'x', { shelves: [['A-01', 75], [null, 25]] }), place('1', 'y', { q90: 0, usd: 750 })]);
  const v = W.bays(s, ['A-01', 'A-02'], 'value');
  assert.deepEqual(v.map((b) => [b.code, b.usd, b.rows.length]), [['A-01', 1500, 2], ['A-02', 0, 0], [null, 250, 1]]);
  assert.deepEqual(W.bays(s, ['A-01'], 'idle').map((b) => b.metric), [50, 0]);
  assert.equal(W.bays(rows([place('1', 'x', { usd: null, q90: 0 }), place('1', 'y', { usd: null })]), ['A-01'], 'idle')[0].metric, 50, 'without prices materials are counted');
});

test('search: words in any order, without Turkish letters', () => {
  assert.ok(W.matches('Çelik yangın kapısı', 'kapisi CELIK'));
  assert.ok(W.matches('Işıklı ikaz', 'isikli'));
  assert.ok(!W.matches('Çelik yangın kapısı', 'celik boru'));
});

test('counts: only due materials, warehouses in turn, never counted before counted', () => {
  const every = W.countEvery(null);
  const s = rows([place('1', 'x', { counted: '2026-11-01' }), place('1', 'y'), place('1', 'z', { counted: '2026-12-01' }), place('2', 'x')]);
  assert.deepEqual(W.countQueue(s, every, NOW).map((r) => r.id), ['1|x', '2|x', '1|y']);
  assert.deepEqual(W.countCell(s.filter((r) => r.wh === '1'), NOW), { n: 3, never: 1, days: 37 });
  assert.equal(W.countCell([s[1]], NOW).days, null);
  assert.deepEqual(W.workDays(NOW, 5), ['2026-12-24', '2026-12-25', '2026-12-28']);
});

test('pulse: transfers are neither in nor out; the average leaves out quiet days', () => {
  const m = (day, type, lines) => ({ id: day + type, number: '', day, type, wh: '1', to: null, lines, items: [], vendor: null, arrived: null, entered: null });
  const d = W.pulse([m(NOW, 'receipt', 4), m(NOW, 'withdrawal', 3), m(NOW, 'vendor_return', 1), m('2026-12-21', 'return', 2), m('2026-12-21', 'transfer', 9), m('2026-01-01', 'receipt', 99)], NOW, 3);
  assert.deepEqual(d.map((x) => [x.day, x.in, x.out]), [['2026-12-21', 2, 0], ['2026-12-22', 0, 0], [NOW, 4, 4]]);
  assert.equal(W.averageDay(d), 5);
});

const db = await freshDb();
const as = async (role, uid, f) => {
  await db.query("select set_config('test.uid', $1, false)", [uid ?? '']);
  await db.exec(`set role ${role}`);
  try { return await f(); } finally { await db.exec('reset role'); await db.query("select set_config('test.uid', '', false)"); }
};

test('0118: signed-in users can read both functions, visitors cannot', async () => {
  const uid = (await db.query("insert into auth.users(email) values ('wms@example.com') returning id")).rows[0].id;
  await as('authenticated', uid, async () => {
    const { rows: [r] } = await db.query('select public.wms_stock() s, public.wms_moves() m');
    assert.deepEqual(Object.keys(r.s).sort(), ['items', 'places']);
    assert.deepEqual([r.s.places, r.m], [[], []]);
  });
  await as('anon', null, async () => {
    await assert.rejects(db.query('select public.wms_stock()'), /permission denied/);
    await assert.rejects(db.query('select public.wms_moves()'), /permission denied/);
  });
});

test('0118: receipt and issue give the right stock, shelf, use and day; a draft receipt and a declined issue do not count', async () => {
  const one = async (sql, p) => (await db.query(sql, p)).rows[0];
  const uid = (await one("insert into auth.users(email) values ('keeper@example.com') returning id")).id;
  await db.query("insert into profiles(id, email, status, role) values ($1, 'keeper@example.com', 'active', 'admin') on conflict (id) do update set status = 'active', role = 'admin'", [uid]);
  const org = (await one('select org_id from org_members where user_id = $1', [uid])).org_id;
  const prj = (await one("insert into projects(job_no, name, org_id) values ('W-1', 'Site', $1) returning id", [org])).id;
  const wh = (await one("insert into warehouses(project_id, code, name, org_id) values ($1, 'W1', 'Main', $2) returning id", [prj, org])).id;
  const loc = (await one("insert into locations(warehouse_id, code, org_id) values ($1, 'A-01', $2) returning id", [wh, org])).id;
  const inv = (await one("insert into inventory_items(inv_no, project_id, description, qty, unit, org_id) values (990001, $1, 'Cable', 100, 'M', $2) returning id", [prj, org])).id;
  const doc = async (type, number, status, qty) => {
    const id = (await one("insert into stock_docs(doc_type, number, project_id, doc_date, warehouse_id, status, org_id) values ($1, $2, $3, current_date, $4, 'draft', $5) returning id", [type, number, prj, wh, org])).id;
    await db.query('insert into stock_moves(doc_id, inventory_item_id, warehouse_id, location_id, qty, org_id) values ($1, $2, $3, $4, $5, $6)', [id, inv, wh, loc, qty, org]);
    if (status !== 'draft') await db.query('update stock_docs set status = $2 where id = $1', [id, status]);
  };
  await db.exec('set session_replication_role = replica'); // the approval steps are tested elsewhere
  await doc('receipt', 'R-1', 'approved', 100); await doc('withdrawal', 'W-1', 'approved', -10); await doc('withdrawal', 'W-2', 'declined', -5); await doc('receipt', 'R-2', 'draft', 7);
  await db.exec('set session_replication_role = origin');
  const { s, m } = await as('authenticated', uid, () => one('select public.wms_stock() s, public.wms_moves() m'));
  const p = s.places.find((x) => x.wh === wh);
  assert.deepEqual([p.qty, p.q90, p.held, p.shelves, p.counted], [90, 10, 0, [['A-01', 90]], null]);
  assert.deepEqual(Object.values(s.items.find((i) => i.key === p.key).months), [10]);
  assert.deepEqual(m.filter((x) => x.wh === wh).map((x) => [x.number, x.type, x.lines, x.items]), [['W-1', 'withdrawal', 1, ['Cable']], ['R-1', 'receipt', 1, ['Cable']]]);
});
