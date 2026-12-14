// Pure calculations: weighted bid evaluation + TCO, committed cash outflow from POs.
import './load.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { evaluateBids, tco, financingCost, pickSettings, DEFAULT_EVAL } = await import('../src/lib/bid-eval.ts');
const { forecastPoOutflow, poSchedule, addMonth } = await import('../src/lib/po-cash-forecast.ts');

test('financing cost = price × advance % × months × annual rate / 12', () => {
  assert.equal(financingCost(1000, 30, 6, 24), 1000 * 0.3 * 6 * 0.24 / 12);
  assert.equal(financingCost(1000, 0, 6, 24), 0);
});

test('TCO adds freight, duty, installation, financing; deducts warranty credit; converts currency', () => {
  const t = tco({ vendor_id: 'a', price: 100, fx: 2, freight: 10, duty: 5, installation: 5, warranty_credit: 4, other_adjust: 1, advance_pct: 50, advance_months: 12 }, 10);
  assert.equal(t.price, 200);
  assert.equal(t.financing, 10);          // 200 × 0.5 × 12 × 0.10 / 12
  assert.equal(t.credit, 6);              // (4 − 1) × 2
  assert.equal(t.total, 200 + 20 + 10 + 10 + 10 - 6);
});

test('cheapest price is not always the best: TCO and weighted ranks differ and the gap is shown', () => {
  const rows = evaluateBids([
    { vendor_id: 'cheap', price: 100, fx: 1, freight: 30, tech_score: 70 },
    { vendor_id: 'good', price: 110, fx: 1, freight: 0, tech_score: 95 },
    { vendor_id: 'bad', price: 80, fx: 1, tech_score: 40 },               // below minimum score
    { vendor_id: 'rej', price: 70, fx: 1, tech_score: 90, tech_rejected: true },
  ], { technical_weight: 40, commercial_weight: 60, financing_rate_pct: 0, min_tech_score: 60 });
  const g = (id) => rows.find((r) => r.vendor_id === id);
  assert.equal(g('bad').gate, 'below_min');
  assert.equal(g('rej').gate, 'rejected');
  assert.equal(g('bad').rankTco, null);
  assert.equal(g('cheap').lowestPrice, true);
  assert.equal(g('good').rankTco, 1);
  assert.equal(g('good').rankWeighted, 1);
  assert.equal(g('good').commercial, 100);
  assert.equal(g('good').vsLowestPrice, -20);   // 110 vs 130
  assert.equal(g('cheap').rankTco, 2);
});

test('settings: RFQ row wins over company, built-in defaults fill gaps', () => {
  assert.deepEqual(pickSettings(null, null), DEFAULT_EVAL);
  assert.equal(pickSettings({ technical_weight: 70 }, { technical_weight: 20 }).technical_weight, 70);
  assert.equal(pickSettings(null, { financing_rate_pct: 30 }).financing_rate_pct, 30);
});

test('PO outflow: payment plan wins; otherwise advance at issue, balance at delivery, retention later', () => {
  assert.equal(poSchedule({ id: '1', project_id: 'p', currency: 'USD', total: 100, plan: [{ amount: 100, due_date: '2027-02-10' }] }).basis, 'plan');
  const s = poSchedule({ id: '1', project_id: 'p', currency: 'USD', total: 1000, advance_pct: 20, retention_pct: 10, issued: '2027-01-05', delivery: '2027-04-20' }, 12);
  assert.deepEqual(s.items, [{ month: '2027-01', amount: 200 }, { month: '2027-04', amount: 700 }, { month: '2028-04', amount: 100 }]);
  assert.equal(addMonth('2027-11', 3), '2028-02');
});

test('PO outflow: paid amount is deducted from the earliest items, overdue moves to this month, grouped by currency', () => {
  const rows = forecastPoOutflow([
    { id: '1', project_id: 'p', currency: 'USD', total: 1000, advance_pct: 20, issued: '2026-10-01', delivery: '2027-02-01', paid: 100 },
    { id: '2', project_id: 'p', currency: 'EUR', total: 50, plan: [{ amount: 50, due_date: null }] },
    { id: '3', project_id: 'p', currency: 'USD', total: 300, plan: [{ amount: 300, due_date: '2027-02-15' }] },
  ], { today: '2026-12' });
  assert.deepEqual(rows, [
    { project_id: 'p', currency: 'EUR', month: 'Undated', amount: 50 },
    { project_id: 'p', currency: 'USD', month: '2026-12', amount: 100 },
    { project_id: 'p', currency: 'USD', month: '2027-02', amount: 1100 },
  ]);
});
