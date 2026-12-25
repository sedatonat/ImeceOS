// Financing (0162): payment tables that add up, what an offer really costs in a year, what a bank can still give, and what comes next with a letter of credit.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { costOf, evenRise, freeFor, letterStep, loanState, planOf, readDues, roomOf, roomState, whole, yearlyCost, yearOf } = await import('../src/lib/financing.ts');
const base = { amount: 1_000_000, rate: 3, rate_per: 'month', plan: 'equal', every: 1, months: 12, grace: 0, tax_pct: 5, start_on: '2026-12-31' };
const sum = (l, k) => Math.round(l.reduce((a, d) => a + d[k], 0) * 100) / 100;

test('equal instalments: the same amount every month with the tax inside, and the principal adds up', () => {
  const p = planOf(base), totals = p.map(whole);
  assert.equal(p.length, 12); assert.equal(sum(p, 'principal'), 1_000_000); assert.ok(Math.max(...totals) - Math.min(...totals) < 0.1, String(totals));
  assert.deepEqual(p.slice(0, 3).map((d) => d.due_on), ['2027-01-31', '2027-02-28', '2027-03-31']); assert.equal(p[0].interest, 30000); assert.equal(p[0].tax, 1500);
});

test('the other plans: equal principal, interest only, one payment, months without principal, a yearly rate, no interest', () => {
  const p = planOf({ ...base, plan: 'principal', every: 3, rate: 12, rate_per: 'year' });
  assert.deepEqual(p.map((d) => [d.due_on, d.principal, d.interest]), [['2027-03-31', 250000, 30000], ['2027-06-30', 250000, 22500], ['2027-09-30', 250000, 15000], ['2027-12-31', 250000, 7500]]);
  assert.deepEqual(planOf({ ...base, plan: 'interest', every: 6 }).map((d) => [d.principal, d.interest]), [[0, 180000], [1000000, 180000]]);
  assert.deepEqual(planOf({ ...base, plan: 'end', months: 2 }), [{ due_on: '2027-02-28', principal: 1000000, interest: 60000, tax: 3000, fee: 0 }]);
  const g = planOf({ ...base, grace: 3 }); assert.deepEqual(g.slice(0, 3).map((d) => d.principal), [0, 0, 0]); assert.ok(g[3].principal > 0); assert.equal(sum(g, 'principal'), 1_000_000);
  assert.deepEqual(planOf({ ...base, rate: 0, months: 3 }).map((d) => d.principal), [333333.33, 333333.33, 333333.34]); assert.deepEqual(planOf({ ...base, amount: 0 }), []);
  assert.deepEqual(planOf({ ...base, plan: 'principal', every: 3, months: 7 }).map((d) => [d.due_on, d.interest > 0]), [['2027-03-31', true], ['2027-06-30', true], ['2027-07-31', true]], 'a shorter last period');
});

test('the yearly cost shows what a low rate with a high fee hides', () => {
  const plain = planOf({ ...base, tax_pct: 0 }), y = yearlyCost(1_000_000, base.start_on, plain);
  assert.ok(Math.abs(y - (1.03 ** 12 - 1) * 100) < 0.6, String(y));
  const cheap = planOf({ ...base, tax_pct: 0, rate: 2.8 }), fee = 40000;
  assert.ok(yearlyCost(1_000_000 - fee, base.start_on, cheap) > y, 'the lower rate is the dearer loan'); assert.equal(costOf(cheap, fee), Math.round((sum(cheap, 'interest') + fee) * 100) / 100);
  assert.equal(yearlyCost(0, base.start_on, plain), null); assert.equal(yearlyCost(1000, base.start_on, []), null);
  assert.equal(yearlyCost(1000, '2026-01-01', [{ due_on: '2027-01-01', principal: 1000, interest: 100, tax: 0, fee: 0 }]), 10); assert.equal(evenRise(42, 9), 30.3);
});

test('the table of the bank is read with and without titles', () => {
  const a = readDues('Taksit No\tVade\tTaksit Tutarı\tAnapara\tFaiz\tBSMV\tKalan\n1\t15.01.2027\t1.310,00\t1.000,00\t295,24\t14,76\t2.000,00\n2\t15.02.2027\t1.310,00\t1.050,00\t247,62\t12,38\t950,00\nToplam\t\t2.620,00\t2.050,00\t542,86\t27,14\t');
  assert.deepEqual(a, { dues: [{ due_on: '2027-01-15', principal: 1000, interest: 295.24, tax: 14.76, fee: 0 }, { due_on: '2027-02-15', principal: 1050, interest: 247.62, tax: 12.38, fee: 0 }], skipped: 1 });
  assert.deepEqual(readDues('2;15.02.2027;500;10;1\n1;15.01.2027;500;20;2').dues, [{ due_on: '2027-01-15', principal: 500, interest: 20, tax: 2, fee: 0 }, { due_on: '2027-02-15', principal: 500, interest: 10, tax: 1, fee: 0 }]);
  assert.deepEqual(readDues('hello'), { dues: [], skipped: 1 });
});

const fx = (a, from, to) => (from === to ? a : from === 'USD' && to === 'TRY' ? a * 35 : from === 'TRY' && to === 'USD' ? a / 35 : null);
const limit = (kind, amount, o = {}) => ({ id: kind, bank_id: 'b', kind, currency: 'TRY', amount, valid_until: null, note: null, ...o });
const use = (kind, amount, currency = 'TRY', items = 1) => ({ bank_id: 'b', bank: null, kind, currency, amount, items });

test('what a bank can still give is never more than what is free of the whole', () => {
  const limits = [limit('all', 1000, { valid_until: '2027-02-28' }), limit('guarantee', 900), limit('loan', 400)], uses = [use('guarantee', 700), use('guarantee', 2, 'USD', 3), use('loan', 100)], r = roomOf(limits, uses, fx);
  assert.deepEqual(r.map((x) => [x.kind, x.used, x.free, x.items, x.capped]), [['all', 870, 130, 5, false], ['guarantee', 770, 130, 4, false], ['loan', 100, 130, 1, true]]);
  assert.deepEqual(r.map(roomState), ['ok', 'ok', 'ok']); assert.equal(r[1].until, '2027-02-28');
  assert.deepEqual(freeFor('loan', limits, uses, fx), { free: 130, currency: 'TRY', until: '2027-02-28' }); assert.equal(freeFor('lease', limits, uses, fx), null, 'this bank gives no leasing');
  assert.deepEqual(freeFor('lease', [limit('all', 1000)], uses, fx), { free: 130, currency: 'TRY', until: null }, 'one limit for everything');
  assert.deepEqual(roomOf([], [use('letter', 5, 'USD')], fx).map((x) => [x.kind, x.limit, x.used, x.free, x.currency, roomState(x)]), [['letter', null, 5, null, 'USD', 'open']]);
  assert.equal(roomState(roomOf([limit('loan', 100)], [use('loan', 120)], fx)[0]), 'over'); assert.equal(roomState(roomOf([limit('loan', 100)], [use('loan', 95)], fx)[0]), 'tight');
});

test('a loan over time: what is left, what is late, and the next twelve months', () => {
  const row = (no, due_on, o = {}) => ({ id: String(no), loan_id: 'l', no, due_on, principal: 100, interest: 10, tax: 1, fee: 0, paid_on: null, cash_account_id: null, invoice_id: null, journal_id: null, ...o });
  const dues = [row(3, '2027-01-15'), row(1, '2026-11-15', { paid_on: '2026-11-15' }), row(2, '2026-12-15'), row(4, '2028-03-15')], s = loanState(dues, '2026-12-25');
  assert.deepEqual([s.left, s.paid, s.n, s.next.no, s.late.map((d) => d.no), s.rest], [300, 1, 4, 2, [2], 333]);
  const y = yearOf(dues.filter((d) => !d.paid_on), '2026-12-25'); assert.deepEqual([y.months.length, y.months[0], y.months[1].principal, y.later], [12, { month: '2026-12-01', principal: 100, cost: 11 }, 100, 111]);
  assert.equal(yearOf([row(1, '2026-10-01')], '2026-12-25').months[0].principal, 100, 'late ones stand in the first month');
});

test('a letter of credit says what comes next and until when', () => {
  const c = { id: 'c', amount: 1000, status: 'open', ship_by: '2027-01-20', valid_until: '2027-02-15', present_days: 21, pay_days: 90 }, draw = (o) => ({ id: 'd', letter_id: 'c', docs_on: '2027-01-10', amount: 400, pay_on: '2027-04-10', paid_on: null, ...o }), at = (x, draws, today) => { const s = letterStep(x, draws, today); return [s.step, s.on, s.left]; };
  assert.deepEqual(at({ ...c, status: 'asked' }, [], '2026-12-25'), ['ask', '2027-01-20', 1000]); assert.deepEqual(at(c, [], '2026-12-25'), ['ship', '2027-01-20', 1000]);
  assert.deepEqual(at(c, [], '2027-01-25'), ['present', '2027-02-10', 1000]); assert.deepEqual(at(c, [], '2027-02-12'), ['late', '2027-01-20', 1000]);
  assert.deepEqual(at(c, [draw()], '2027-01-25'), ['pay', '2027-04-10', 600]); assert.deepEqual(at(c, [draw({ paid_on: '2027-01-12' })], '2027-01-25'), ['late', '2027-01-20', 600]);
  assert.deepEqual(at(c, [draw({ amount: 995, paid_on: '2027-01-12' })], '2027-01-15'), ['close', '2027-02-15', 5]); assert.deepEqual(at(c, [], '2027-02-16'), ['close', '2027-02-15', 1000]); assert.deepEqual(at({ ...c, status: 'closed' }, [], '2027-02-16'), ['done', null, 0]);
});

test('the forecast kept on Mondays against what really moved', async () => {
  const { heldUp, worst } = await import('../src/lib/cash-check.ts');
  const today = '2026-12-25', shot = (taken_on, week, by, currency = 'TRY') => ({ taken_on, currency, weeks: [{ week, by }] }), did = (week, kind, amount, currency = 'TRY') => ({ week, kind, amount, currency });
  // Week of 14 December: kept on 7 December (a week before) and on 16 November (four weeks before); the running week is not finished and does not count
  const shots = [shot('2026-12-07', '2026-12-14', { clients: 90, next_billings: 10, suppliers: -40, usual: -10 }), shot('2026-11-16', '2026-12-14', { next_billings: 200, usual: -50 }), shot('2026-12-14', '2026-12-21', { clients: 999 }), shot('2026-12-07', '2026-12-14', { clients: 5 }, 'USD')];
  const moved = [did('2026-12-14', 'clients', 80), did('2026-12-14', 'suppliers', -45), did('2026-12-14', 'letters', -15), did('2026-12-07', 'clients', 500), did('2026-12-21', 'clients', 1)];
  const list = heldUp(shots, moved, 'TRY', today), of = (g) => list.find((c) => c.group === g);
  assert.deepEqual(of('clients').held[1], { weeks: 1, expected: 100, happened: 80, off: -20 }, 'only the week for which a forecast was kept is compared, on both sides');
  assert.deepEqual(of('clients').held[4], { weeks: 1, expected: 200, happened: 80, off: -60 });
  assert.deepEqual(of('buying').held[1], { weeks: 1, expected: -50, happened: -60, off: 20 }, 'an ordinary week of purchases and the invoices it turned into stand together');
  assert.equal(of('payroll'), undefined, 'a group without money on either side is left out'); assert.equal(worst(list, 4).group, 'clients');
  assert.equal(worst(heldUp([shot('2026-12-07', '2026-12-14', { taxes: -100 })], [did('2026-12-14', 'taxes', -103)], 'TRY', today), 1), null, 'three percent is no news');
  assert.deepEqual(heldUp([], [], 'TRY', today), []);
});
