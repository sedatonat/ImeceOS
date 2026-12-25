// Fabrication, scaffolds and changed drawings (0163): what a piece waits for, whether a shop keeps its day, whether the crane can come, parts lists from Excel, the tag of a scaffold, what follows an old revision.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const F = await import('../src/lib/fabrication.ts'), S = await import('../src/lib/scaffolds.ts'), I = await import('../src/lib/impact.ts');
const today = '2026-12-25';

test('a piece waits for its next step; an unpainted one is ready after the inspection', () => {
  assert.deepEqual(['todo', 'cut', 'made', 'checked', 'coated', 'sent', 'site', 'set'].map((s) => F.waitOf(s, true)), ['begin', 'making', 'inspect', 'paint', 'ready', 'road', 'site', 'set']);
  assert.equal(F.waitOf('checked', false), 'ready');
  assert.deepEqual(F.stagesOf({ has_cut: false, has_coat: false }), ['todo', 'made', 'checked', 'sent', 'site', 'set']);
  assert.notEqual(F.stepName('made', 'precast'), F.stepName('made', 'steel'), 'concrete is cast');
});

test('a job is late, slow, standing still or in time', () => {
  const lot = { id: 'a', has_coat: true, closed_on: null, due_on: '2027-01-20' }, row = (stage, n, x = {}) => ({ lot_id: 'a', stage, n, kg: n * 100, fixes: 0, olds: 0, since: '2026-12-01', ...x });
  const s = F.lotSum(lot, [row('todo', 10), row('made', 4, { fixes: 1 }), row('checked', 3, { olds: 2 }), row('coated', 5), row('set', 8), { ...row('todo', 99), lot_id: 'b' }]);
  assert.deepEqual([s.n, s.kg, s.shop, s.unseen, s.fixes, s.olds], [30, 3000, 17, 14, 1, 2]);
  const pace = (n, first_on = '2026-11-01') => ({ lot_id: 'a', n, first_on });
  assert.equal(F.lastPiece(14, pace(28), today), '2027-01-08', 'one a day'); assert.equal(F.lastPiece(14, pace(7, '2026-12-22'), today), '2027-01-08', 'a shop that has just begun counts at least a week'); assert.equal(F.lastPiece(14, undefined, today), null);
  const state = (l, p) => { const r = F.lotState({ ...lot, ...l }, s, p, today); return [r.state, r.days]; };
  assert.deepEqual(state({}, pace(28)), ['ok', 26]); assert.deepEqual(state({}, pace(7)), ['slow', 30]); assert.deepEqual(state({}, undefined), ['still', 26]); assert.deepEqual(state({ due_on: '2027-06-01' }, undefined), ['ok', 158]);
  assert.deepEqual(state({ due_on: '2026-12-20' }, pace(28)), ['late', 5]); assert.deepEqual(state({ due_on: null }, pace(28)), ['open', 0]); assert.deepEqual(state({ closed_on: today }, pace(28)), ['closed', 0]);
  assert.equal(F.lotState(lot, F.lotSum(lot, []), undefined, today).state, 'empty'); assert.equal(F.lotState(lot, F.lotSum(lot, [row('sent', 3)]), undefined, today).state, 'done', 'what is on the road is no longer owed by the shop');
});

test('the crane works until it reaches the first missing piece', () => {
  const z = { zone_id: 'z', total: 10, set_n: 0, here_n: 10, row_n: 10, gap_id: null };
  assert.equal(F.verdict(undefined), 'empty'); assert.equal(F.verdict(z), 'go'); assert.equal(F.verdict({ ...z, set_n: 10, here_n: 0 }), 'done');
  assert.equal(F.verdict({ ...z, here_n: 6, row_n: 4, gap_id: 'p' }), 'part'); assert.equal(F.verdict({ ...z, here_n: 9, row_n: 0, gap_id: 'p' }), 'wait', 'nine of ten are there, the first one is not');
  assert.equal(F.missing({ ...z, set_n: 2, here_n: 5 }), 3); assert.equal(F.craneDays(9, 4), 2.5); assert.equal(F.craneDays(9, null), null); assert.equal(F.gapWait({ ...z, gap_stage: 'coated' }), 'ready'); assert.equal(F.tonnes(31549), 31.5);
});

test('a parts list is read with Turkish or English titles, in kilograms or tonnes', () => {
  const a = F.parsePieces('Poz No\tAdet\tProfil\tAğırlık (kg)\tMontaj sırası\tBölge\nK-12\t2\tHEA 600\t2.490,5\t1\tAks 1-4\nToplam\t2\t\t4.981\t\t');
  assert.deepEqual(a, { rows: [{ mark: 'K-12', qty: 2, size: 'HEA 600', weight: 2490.5, seq: 1, zone: 'Aks 1-4' }], skipped: 1 });
  assert.deepEqual(F.parsePieces('Mark;Weight (t)\nU3-K1;31,5').rows, [{ mark: 'U3-K1', weight: 31500 }]);
  assert.deepEqual(F.parsePieces('K-1;1;Kolon;HEA 300;850').rows, [{ mark: 'K-1', qty: 1, name: 'Kolon', size: 'HEA 300', weight: 850 }], 'without titles');
  assert.match(F.parsePieces('Mark\tQty\nK-1\t1.5').error, /Row 2/); assert.ok(F.parsePieces('Profil\tAdet\nHEA 300\t2').error); assert.ok(F.parsePieces('').error);
});

test('a scaffold may be used until its check is late; every check that comes in time counts', () => {
  const x = { id: 's', status: 'in_use', next_on: '2026-12-28', every_days: 7, gone_on: null, kind: 'scaffold', strike_on: null, number: 'SK-1' };
  assert.deepEqual([x, { ...x, next_on: today }, { ...x, next_on: '2026-12-24' }, { ...x, status: 'closed', next_on: null }].map((y) => S.tagOf(y, today)), ['open', 'today', 'late', 'closed']);
  assert.deepEqual([{ ...x, number: 'SK-2' }, { ...x, next_on: '2026-12-20', number: 'SK-3' }, { ...x, status: 'closed', next_on: null, number: 'SK-4' }].sort(S.byNeed(today)).map((y) => y.number), ['SK-3', 'SK-4', 'SK-2']);
  assert.deepEqual(S.checksFor({ status: 'building', kind: 'shoring', strike_on: null }), ['release']); assert.ok(S.checksFor({ status: 'in_use', kind: 'shoring', strike_on: null }).includes('strike')); assert.ok(!S.checksFor({ ...x }).includes('strike'));
  for (const k of S.SKINDS) for (const c of ['weekly', 'strike']) for (const [code] of S.pointsOf(k, c)) assert.ok(S.pointName(k, c, code), `${k} ${code}`);
  const c = (on_day, ok = true) => ({ scaffold_id: 's', kind: 'weekly', on_day, ok, created_at: on_day });
  assert.deepEqual(S.inTime([x], [c('2026-12-01'), c('2026-12-08'), c('2026-12-17'), c('2026-12-21')], '2026-11-25', today), { n: 3, good: 2 }, 'one was two days late, the last one is not due yet');
  assert.deepEqual(S.inTime([x], [c('2026-12-01'), c('2026-12-02', false), c('2026-12-22')], '2026-11-25', today), { n: 1, good: 1 }, 'closed for weeks is not late');
});

test('a changed drawing asks for a look while somebody follows the old one', () => {
  const x = { prints: 0, pieces: 0, waiting: 5, orders: 0, requests: 0, checks: 0, firms: 0, works: 2, effect: null, released: true, on_day: today, number: 'A' };
  assert.equal(I.pending(x), false, 'pieces not begun and works follow the new one by themselves'); assert.equal(I.pending({ ...x, prints: 1 }), true); assert.equal(I.pending({ ...x, prints: 1, effect: 'told' }), false);
  assert.deepEqual([{ ...x, number: 'B', released: false, prints: 9 }, { ...x, number: 'C', prints: 1 }, { ...x, number: 'D', pieces: 4 }].sort(I.byWeight).map((y) => y.number), ['D', 'C', 'B']);
  assert.equal(I.traces({ ...x, prints: 2, orders: 1 }).length, 2);
});
