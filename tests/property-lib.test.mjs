// Property: payment plans, giving money back, legal raise, order of the front of a building.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { capFor, facade, fiveYears, giveBack, makePlan, monthsLater, monthsUntil, nextRaise, saleStep, yearAhead, DEFAULTS } = await import('../src/lib/property.ts');

const sum = (r) => Math.round(r.reduce((a, x) => a + x.amount, 0) * 100) / 100;

test('a month later stays inside the month', () => {
  assert.equal(monthsLater('2027-01-31', 1), '2027-02-28'); assert.equal(monthsLater('2026-12-15', 1), '2027-01-15'); assert.equal(monthsLater('2028-02-29', 12), '2029-02-28');
});
test('a payment plan always adds up to the price', () => {
  for (const price of [7777777, 5123450.55, 990]) for (const a of [{ down: 100, months: 0, loan: 0, delivery: 0 }, { down: 30, months: 0, loan: 70, delivery: 0 }, { down: 40, months: 12, loan: 0, delivery: 0 }, { down: 30, months: 9, loan: 0, delivery: 10 }, { down: 0, months: 7, loan: 0, delivery: 0 }]) {
    const rows = makePlan({ price, signed: '2026-12-24', deliveryOn: '2027-09-30', ...a });
    assert.equal(sum(rows), price, `${price} ${JSON.stringify(a)}`); assert.ok(rows.every((r) => r.amount > 0)); assert.deepEqual([...rows].sort((x, y) => x.due_on.localeCompare(y.due_on)), rows);
  }
  const p = makePlan({ price: 8000000, signed: '2026-12-24', down: 30, months: 6, loan: 0, delivery: 10, deliveryOn: '2027-09-30' });
  assert.deepEqual([p.length, p[0].kind, p[0].amount, p[1].amount, p[7].kind, p[7].due_on], [8, 'down', 2400000, 800000, 'delivery', '2027-09-30']);
  assert.equal(makePlan({ price: 8000000, signed: '2026-12-24', down: 90, months: 0, loan: 0, delivery: 10, deliveryOn: null }).at(-1).kind, 'other', 'without a handover day the rest is one payment');
  assert.equal(monthsUntil('2026-12-24', '2027-09-30'), 9); assert.deepEqual(makePlan({ price: 0, signed: '2026-12-24', down: 30, months: 1, loan: 0, delivery: 0, deliveryOn: null }), []);
});
test('what goes back when a buyer gives up', () => {
  const o = { price: 10000000, received: 3000000, signed: '2026-04-20', prepaid: true, set: DEFAULTS };
  assert.deepEqual(giveBack({ ...o, on: '2026-05-04' }), { refund: 3000000, keep: 0, pct: 0, free: true });
  assert.equal(giveBack({ ...o, on: '2026-07-20' }).pct, 2); assert.equal(giveBack({ ...o, on: '2026-07-21' }).pct, 4); assert.equal(giveBack({ ...o, on: '2026-10-12' }).refund, 2600000); assert.equal(giveBack({ ...o, on: '2029-01-01' }).pct, 8);
  assert.equal(giveBack({ ...o, received: 100000, on: '2026-10-12' }).refund, 0, 'never more than was paid is kept'); assert.equal(giveBack({ ...o, prepaid: false, on: '2026-10-12' }).refund, 3000000);
});
test('the legal limit of a raise', () => {
  const rates = [{ country: 'TR', month: '2026-11-01', pct: 31.23 }, { country: 'TR', month: '2026-12-01', pct: 31.13 }, { country: 'DE', month: '2026-12-01', pct: 2 }];
  assert.deepEqual(capFor(rates, 'TR', '2026-12-20'), { pct: 31.13, month: '2026-12-01', exact: true }); assert.deepEqual(capFor(rates, 'TR', '2027-02-01'), { pct: 31.13, month: '2026-12-01', exact: false }); assert.equal(capFor(rates, 'RU', '2027-02-01'), null);
  assert.equal(nextRaise({ start_on: '2024-02-29', raised_on: null, raise_by: 'cpi', status: 'active' }), '2025-02-28'); assert.equal(nextRaise({ start_on: '2024-02-29', raised_on: null, raise_by: 'none', status: 'active' }), null);
  assert.equal(fiveYears({ start_on: '2021-01-01' }, '2026-01-01'), true); assert.equal(fiveYears({ start_on: '2021-01-02' }, '2026-01-01'), false);
});
test('where a sale stands', () => {
  const m = { total: 100, received: 100, late: 0 };
  assert.equal(saleStep({ status: 'active', deed_on: null }, m), 'deed_due'); assert.equal(saleStep({ status: 'active', deed_on: null }, { ...m, received: 60 }), 'paying'); assert.equal(saleStep({ status: 'active', deed_on: null }, { ...m, received: 60, late: 10 }), 'late');
  assert.equal(saleStep({ status: 'active', deed_on: '2026-01-01' }, { ...m, received: 60, late: 10 }), 'done'); assert.equal(saleStep({ status: 'cancelled', deed_on: null }, undefined), 'cancelled');
});
test('the front of a building and the year ahead', () => {
  const u = (block, floor, code) => ({ block, floor, code });
  assert.deepEqual(facade([u('B', 1, '2'), u('A', 1, '10'), u('A', 2, '11'), u('A', 1, '9')]).map((b) => [b.block, b.floors.map((f) => [f.floor, f.units.map((x) => x.code)])]), [['A', [[2, ['11']], [1, ['9', '10']]]], ['B', [[1, ['2']]]]]);
  const y = yearAhead([{ month: null, kind: 'sale', currency: 'TRY', amount: 5 }, { month: '2026-12-01', kind: 'sale', currency: 'TRY', amount: 7 }, { month: '2026-12-01', kind: 'lease', currency: 'TRY', amount: 2 }, { month: '2027-12-01', kind: 'sale', currency: 'TRY', amount: 9 }, { month: '2026-12-01', kind: 'sale', currency: 'EUR', amount: 100 }], 'TRY', '2026-12-24');
  assert.deepEqual([y.late, y.later, y.months.length, y.months[0], y.months[11].month], [5, 9, 12, { month: '2026-12-01', sale: 7, lease: 2 }, '2027-11-01']);
});
