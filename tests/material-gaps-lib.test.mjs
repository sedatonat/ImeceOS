// The figures of the material pages (0167): returns, buying together, material at subcontractors, concrete, fuel. No database.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const R = await import('../src/lib/returns.ts'), T = await import('../src/lib/together.ts'), H = await import('../src/lib/handed.ts'), C = await import('../src/lib/concrete-loss.ts'), F = await import('../src/lib/fuel.ts');
const { sameUnit } = await import('../src/lib/tender.ts');
const today = '2026-12-25';

const ret = (p = {}) => ({ on_day: '2026-12-05', po_open: false, owes: false, missing: 0, credit_by: null, again: null, again_by: null, credit_id: null, credit_status: null, closed_on: null, closed_how: null, came_on: null, ...p });
test('a return waits first for the money, then for the goods', () => {
  assert.deepEqual([{ owes: true, po_open: true, missing: 3 }, { credit_id: 'c', credit_status: 'matched' }, { credit_id: 'c', credit_status: 'approved' }, { po_open: true, missing: 3, again: 'yes' }, { po_open: true, missing: 3, again: 'no' }, { po_open: true, missing: 3 }, { missing: 3 }, { credit_id: 'c', credit_status: 'paid', closed_on: today }].map((p) => R.returnState(ret(p))),
    ['money', 'paper', 'use', 'goods', 'decide', 'decide', 'done', 'done'], 'a closed order waits for no goods');
  assert.deepEqual([R.returnLate(ret({ owes: true, credit_by: '2026-12-20' }), today), R.returnLate(ret({ owes: true }), today), R.returnLate(ret({ owes: true, on_day: '2026-12-22' }), today), R.returnLate(ret({ credit_id: 'c', credit_status: 'approved', credit_by: '2026-12-01' }), today)], [5, 13, 0, 0], 'without a day, a week to ask');
  assert.match(R.returnText(ret({ owes: true, credit_by: '2026-12-20' }), today), /20\.12\.2026.*5/);
});

const line = (id, project, country, qty, price, o = {}) => ({ line_id: id, project_id: project, job: project, country, code: 'A', item: 'Cabinet', unit: 'EA', qty, need_on: null, guess: 10, currency: 'TRY', rfq_id: null, best: price ? { line: id, vendor_id: 'v', vendor: 'V', price, currency: 'TRY' } : null, offers: price ? 1 : 0, ...o });
test('one price for all: only between the sites of one country, and only what somebody else got cheaper', () => {
  assert.deepEqual(T.bestOffer([{ line: 'l', vendor_id: 'a', vendor: 'A', price: 90, currency: 'TRY', round: 1 }, { line: 'l', vendor_id: 'a', vendor: 'A', price: 110, currency: 'TRY', round: 2 }, { line: 'l', vendor_id: 'b', vendor: 'B', price: 3, currency: 'EUR', round: 1 }], (c) => (c === 'EUR' ? 35 : 1)).best.vendor, 'B', 'the last word of every supplier counts');
  const g = T.gapsOf([line('1', 'S1', 'TR', 10, 100), line('2', 'S2', 'TR', 20, 120), line('3', 'S3', 'IQ', 5, 50)]); assert.equal(g.length, 1); assert.deepEqual([g[0].offer.line_id, g[0].amount, g[0].rows.map((r) => [r.line.line_id, r.less])], ['1', 400, [['2', 400]]]);
  const all = T.together([line('1', 'S1', 'TR', 10, 0), line('2', 'S2', 'TR', 20, 0), line('4', 'S1', 'TR', 1, 0, { code: 'B' }), line('5', 'S1', 'TR', 1, 0, { code: 'B' }), line('6', 'S1', 'TR', 1, 0, { code: 'C' }), line('7', 'S2', 'TR', 1, 0, { code: 'C', unit: 'M' })], () => 1);
  assert.deepEqual(all.map((t) => [t.code, t.sites, t.kind, t.worth]), [['A', ['S1', 'S2'], 'free', 300]], 'one site alone, or two units, is nothing to put together');
  assert.deepEqual([...T.firstPick([line('1', 'S1', 'TR', 1), line('2', 'S2', 'TR', 1), line('3', 'S3', 'IQ', 1)])], ['1', '2']);
});

const acc = (p = {}) => ({ unit: 'TON', given: 100, back: 0, last_slip: '2026-12-10', count_id: 'c', count_on: '2026-12-01', gap_qty: 0, decided: null, since: 0, closed_on: null, price: null, paid_price: 20, waste_pct: 3, work_unit: 'TON', ...p });
test('material at a subcontractor: what is asked of the storekeeper', () => {
  assert.deepEqual([acc({ count_id: null, count_on: null }), acc({ count_id: null, count_on: null, given: 0, last_slip: null }), acc({ gap_qty: 2 }), acc({ gap_qty: 2, decided: 'charged' }), acc({ since: 5 }), acc({ since: 5, count_on: '2026-11-15' }), acc({ count_on: '2026-11-15' }), acc({ gap_qty: 2, closed_on: today })].map((h) => H.handedState(h, today)),
    ['never', 'ok', 'missing', 'ok', 'ok', 'due', 'ok', 'closed'], 'without new material nothing has to be counted'); assert.deepEqual([H.unitPrice(acc()), H.unitPrice(acc({ price: 25 })), H.unitPrice(acc({ price: 0 }))], [20, 25, 0]);
  const l = H.handedLines({ given_qty: 100, back_qty: 0, left_qty: 5, scrap_qty: 1, need_qty: 82.4, work_qty: 80 }, acc()); assert.equal(l.reduce((a, x) => a + (x.minus ? -x.qty : x.qty), 0).toFixed(1), '11.6', 'the lines add up to what is missing'); assert.match(l.at(-1).text, /80\.00 TON .*3\.00%/);
});

const pour = (p = {}) => ({ id: 'p', project_id: 's', element: 'kolon', pour_date: '2026-12-20', drawing: 100, ordered: 105, came: 105, left: 0, invoiced: 105, why: null, ...p });
test('concrete: the loss against the limit of the element', () => {
  assert.deepEqual([pour({ came: null }), pour({ invoiced: 106 }), pour({ drawing: null }), pour(), pour({ why: 'spill' }), pour({ came: 102, invoiced: 102 }), pour({ came: 97, invoiced: 97 }), pour({ came: 110, left: 8, invoiced: 110 }), pour({ drawing: 5, came: 5.4, invoiced: null })].map((p) => C.pourState(p, 3)), ['ahead', 'bill', 'drawing', 'over', 'told', 'ok', 'short', 'ok', 'ok'], 'half a cubic metre is the last bucket');
  assert.deepEqual([C.lossOf(pour({ left: 2 })), C.beyond(pour(), 3), C.beyond(pour(), 8), C.limitOf(new Map([['kolon', 2]]), 'kolon'), C.limitOf(new Map(), 'grobeton'), C.limitOf(new Map(), 'something')], [3, 2, 0, 2, 10, 5]);
  assert.deepEqual(C.lossBy([pour(), pour({ came: 110 }), pour({ drawing: null }), pour({ element: 'temel', came: 101 })], (p) => p.element).map((g) => [g.key, g.pours, g.loss, g.pct]), [['kolon', 2, 15, 7.5], ['temel', 1, 1, 1]]);
  assert.deepEqual([C.gradeText('C16/20 grobeton'), C.gradeText('C35/45 XF3 S4'), C.gradeText(null)], ['C16/20 lean concrete', 'C35/45 XF3 S4', '']);
});

const m = (p = {}) => ({ litres: 1000, work_hours: 80, idle_hours: 0, norm: 12, idle_days: 0, idle_litres: 0, over_tank: 0, tank_lt: 200, biggest: 150, ...p }), tank = (p = {}) => ({ capacity: 10000, dip: 5000, dip_book: 5050, dip_on: '2026-12-22', ...p });
test('fuel: above the norm only beyond the tolerance, a tank only beyond the stick', () => {
  assert.deepEqual([F.overNorm(m()), F.overNorm(m({ litres: 1300 })), F.overNorm(m({ litres: 1300, work_hours: 7 })), F.overNorm(m({ norm: null, litres: 9000 }))], [0, 340, 0, 0]);
  assert.deepEqual([m(), m({ litres: 1300 }), m({ idle_days: 1, idle_litres: 50 }), m({ over_tank: 1 }), m({ norm: null }), m({ litres: 0 }), m({ norm: 0, litres: 0 }), m({ litres: 0, work_hours: 10 })].map(F.machineState), ['ok', 'over', 'idle', 'full', 'norm', 'blank', 'ok', 'ok']);
  assert.deepEqual([tank(), tank({ dip: 4800 }), tank({ dip: 5300 }), tank({ dip: null }), tank({ dip_on: '2026-12-10' }), tank({ dip: 4800, dip_on: '2026-12-10' })].map((t) => F.tankState(t, today)), ['ok', 'missing', 'more', 'never', 'due', 'missing']);
});

test('a price for another unit is not offered in a bid', () => {
  assert.deepEqual([['M2', 'm²'], ['m³', 'M3'], ['ton', 'TN'], [null, 'm²'], ['m²', 'm³'], ['adet', 'ton']].map(([a, b]) => sameUnit(a, b)), [true, true, true, true, false, false]);
});
