// Pure calculations: 3-way-match tolerance, procurement float vs ROS, FX exposure.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { matchLine, pickTolerance, DEFAULT_TOLERANCE } = await import('../src/lib/match-tolerance.ts');
const { procFloat } = await import('../src/lib/proc-float.ts');
const { fxExposure } = await import('../src/lib/fx-exposure.ts');

test('default tolerance reproduces the old rule (price 1 %, invoiced <= received)', () => {
  const t = pickTolerance([]);
  assert.deepEqual(t, DEFAULT_TOLERANCE);
  assert.equal(matchLine({ po_price: 100, invoice_price: 101, received_qty: 5, invoiced_qty: 5 }, t).exception, false);
  assert.equal(matchLine({ po_price: 100, invoice_price: 101.5, received_qty: 5, invoiced_qty: 5 }, t).priceExc, true);
  assert.equal(matchLine({ po_price: 100, invoice_price: 100, received_qty: 5, invoiced_qty: 5.01 }, t).qtyExc, true);
});

test('price and quantity are separate; either one breaks the match; stricter of % and absolute applies', () => {
  const t = pickTolerance([{ scope: 'company', price_pct: 5, price_abs: 2, qty_pct: 10, qty_abs: null }]);
  assert.equal(matchLine({ po_price: 100, invoice_price: 103, received_qty: 10, invoiced_qty: 10 }, t).priceExc, true); // 3 > min(5, 2)
  const q = matchLine({ po_price: 100, invoice_price: 101, received_qty: 10, invoiced_qty: 11 }, t);
  assert.equal(q.exception, false);
  assert.equal(matchLine({ po_price: 100, invoice_price: 100, received_qty: 10, invoiced_qty: 11.5 }, t).qtyExc, true);
  const none = pickTolerance([{ scope: 'company', price_pct: null, price_abs: null, qty_pct: null, qty_abs: null }]);
  assert.equal(matchLine({ po_price: 100, invoice_price: 500, received_qty: 0, invoiced_qty: 9 }, none).exception, false);
});

test('category row wins over company row', () => {
  const rows = [{ scope: 'company', price_pct: 1, qty_pct: 0 }, { scope: 'category', category: 'service', price_pct: 10, qty_pct: 0 }];
  assert.equal(pickTolerance(rows, 'service').price_pct, 10);
  assert.equal(pickTolerance(rows, 'permanent').price_pct, 1);
});

test('procurement float', () => {
  const today = '2026-01-01';
  const a = procFloat({ ros: '2026-06-01', leadWeeks: 10, approvalWeeks: 2, inspectionWeeks: 1, today });
  assert.equal(a.latestOrder, '2026-03-02'); // 91 days before ROS
  assert.equal(a.expected, '2026-04-02');
  assert.equal(a.float, 60); assert.equal(a.lateVsRos, false); assert.equal(a.basis, 'not-ordered');
  const b = procFloat({ ros: '2026-02-01', leadWeeks: 4, orderDate: '2025-12-01', expectedDelivery: '2026-02-11', today });
  assert.equal(b.float, -10); assert.equal(b.lateVsRos, true); assert.equal(b.basis, 'forecast');
  const c = procFloat({ ros: '2026-02-01', leadWeeks: 2, orderDate: '2025-10-01', today });
  assert.equal(c.expected, today); assert.equal(c.float, 31);
  assert.equal(procFloat({ ros: null, leadWeeks: 4, today }).float, null);
  assert.equal(procFloat({ ros: '2026-02-01', leadWeeks: 4, delivered: true, today }).float, null);
});

test('fx exposure groups by project and currency with ±10 % sensitivity', () => {
  const rates = new Map([['EUR', 40], ['USD', 35]]);
  const r = fxExposure([
    { project: 'A', projectCur: 'EUR', currency: 'USD', open: 800 },
    { project: 'A', projectCur: 'EUR', currency: 'USD', open: 200 },
    { project: 'A', projectCur: 'EUR', currency: 'EUR', open: 100 },
    { project: 'A', projectCur: 'EUR', currency: 'GBP', open: 50 },
    { project: 'A', projectCur: 'EUR', currency: 'TRY', open: 0 },
  ], rates);
  assert.equal(r.length, 3);
  const usd = r.find((x) => x.currency === 'USD');
  assert.equal(usd.open, 1000); assert.equal(usd.inProject, 875); assert.equal(usd.up, 87.5); assert.equal(usd.down, -87.5);
  assert.equal(r.find((x) => x.currency === 'EUR').up, 0);
  assert.equal(r.find((x) => x.currency === 'GBP').missingRate, true);
});
